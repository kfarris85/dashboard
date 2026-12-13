"""Every-15-minutes extras for the dashboard (GitHub Actions workflow "Live Lines & Alerts").

    python3 -I scripts/live_tracker.py <repo_root> [--offline <dir of saved ESPN json>] [--no-alerts]

1. Line tracker  -> data/lines.json: spread (home) + total snapshots per game from ESPN scoreboards,
                    stored only when the number changes. Window: games from 2 days ago to 7 days ahead.
2. Stale picks   -> data/injuries.json: ESPN injury lists per league with the time each player's
                    current status was first seen; data/pick_seen.json: when each model pick first appeared.
                    The dashboard flags a pick when a player turned Out/Doubtful after the pick was made.
3. Phone alerts  (ntfy, NTFY_TOPIC env; same app/topic as the college hoops alerts), each sent once:
                    - line moved 1.5+ pts toward a ★ pick since it was first seen
                    - player on a ★ pick's team turned Out/Doubtful after the pick (NFL/CFB: QB/RB/WR/TE only)
                    - upset watch: a live ★ pick's win probability (ESPN) drops below 30%
                    - ★ pick goes final (win/loss)
                    - upset alert: any model pick where a 7+ pt underdog gets >40% from the model
                      and the line moves 1+ pt toward the underdog (Dec 4 2026)
                    - new ★ picks posted after the morning digest, in one alert (Dec 4 2026)
Every step is independent and never blanks an existing file. Statistical info, not betting advice.
"""
import sys, os, json, re, math, time, datetime as dt, urllib.request

ROOT = sys.argv[1]; D = os.path.join(ROOT, "data")
OFF = sys.argv[sys.argv.index("--offline") + 1] if "--offline" in sys.argv else None
NO_ALERTS = "--no-alerts" in sys.argv
API = "https://site.api.espn.com/apis/site/v2/sports/"
LG = {"nfl": ("football/nfl", {}), "cfb": ("football/college-football", {"groups": "80", "limit": "400"}),
      "nba": ("basketball/nba", {}), "cbb": ("basketball/mens-college-basketball", {"groups": "50", "limit": "400"}),
      "mlb": ("baseball/mlb", {})}
DAILY = {"nba", "cbb", "mlb"}
KEY_POS = {"QB", "RB", "WR", "TE"}
NOW = dt.datetime.now(dt.timezone.utc)
TS = int(NOW.timestamp())
LOGS = []
def log(*a): LOGS.append(" ".join(map(str, a))); print(*a, flush=True)
def jload(p, d=None):
    try: return json.load(open(p, encoding="utf-8"))
    except Exception: return d
def jsave(p, o):
    tmp = p + ".tmp"; json.dump(o, open(tmp, "w", encoding="utf-8"), separators=(",", ":")); os.replace(tmp, p)
def get(url, name):
    if OFF:
        f = os.path.join(OFF, name)
        if not os.path.exists(f): raise FileNotFoundError(name)
        return json.load(open(f, encoding="utf-8"))
    for i in range(3):
        try:
            req = urllib.request.Request(url, headers={"User-Agent": "Mozilla/5.0 kfarris85-dashboard"})
            return json.loads(urllib.request.urlopen(req, timeout=20).read())
        except Exception as e:
            if i == 2: raise
            time.sleep(2 + 3 * i)
def qs(d): return "&".join(f"{k}={v}" for k, v in d.items())

# ---------------------------------------------------------------- ESPN parsing (mirrors the dashboard's own parser)
def parse_events(js):
    out = []
    for ev in js.get("events", []) or []:
        c = (ev.get("competitions") or [{}])[0]; cs = c.get("competitors") or []
        home = next((x for x in cs if x.get("homeAway") == "home"), None); away = next((x for x in cs if x.get("homeAway") == "away"), None)
        if not home or not away: continue
        st = ((ev.get("status") or {}).get("type") or {})
        odds = (c.get("odds") or [{}])[0] or {}
        ab = lambda x: ((x.get("team") or {}).get("abbreviation") or "")
        nm = lambda x: [v for v in [(x.get("team") or {}).get(k) for k in ("abbreviation", "displayName", "shortDisplayName", "name", "location")] if v]
        out.append(dict(id=str(ev.get("id")), date=ev.get("date"), state=st.get("state"), completed=bool(st.get("completed")),
                        home=ab(home), away=ab(away), home_names=nm(home), away_names=nm(away), home_id=str((home.get("team") or {}).get("id", "")), away_id=str((away.get("team") or {}).get("id", "")),
                        hs=home.get("score"), as_=away.get("score"), details=odds.get("details"), ou=odds.get("overUnder")))
    return out

def home_spread(details, home, away):
    """ESPN odds text 'KC -3.5' -> home team's spread (negative = home favored). 'EVEN' -> 0."""
    t = str(details or "").strip()
    if not t: return None
    if re.match(r"^(EVEN|PK|PICK)", t, re.I): return 0.0
    m = re.match(r"^(.*\S)\s+([+-]?\d+(?:\.\d+)?)$", t)
    if not m: return None
    team, n = m.group(1), float(m.group(2))
    if team == home: return n
    if team == away: return -n
    return None

def scoreboards():
    games = {}
    days = [(NOW + dt.timedelta(days=k)).astimezone(dt.timezone(dt.timedelta(hours=-6))).strftime("%Y%m%d") for k in range(-1, 3)]
    for lg, (path, extra) in LG.items():
        urls = []
        if lg in DAILY: urls = [(f"{API}{path}/scoreboard?{qs(dict(extra, dates=d))}", f"{lg}_{d}.json") for d in days]
        else: urls = [(f"{API}{path}/scoreboard?{qs(extra)}" if extra else f"{API}{path}/scoreboard", f"{lg}_week.json")]
        for u, name in urls:
            try:
                for e in parse_events(get(u, name)): games[f"{lg}|{e['id']}"] = dict(e, lg=lg)
            except FileNotFoundError: pass
            except Exception as ex: log("scoreboard", lg, name, "failed:", repr(ex)[:120])
    return games

# ---------------------------------------------------------------- 1. lines
def update_lines(games):
    p = os.path.join(D, "lines.json"); L = jload(p, {}) or {}; G = L.get("games", {})
    added = 0
    for k, g in games.items():
        hs = home_spread(g["details"], g["home"], g["away"])
        try: ou = float(g["ou"]) if g["ou"] not in (None, "") else None
        except Exception: ou = None
        if k in G: G[k]["state"] = g["state"]   # keep the state current even when no new snapshot is added (was stuck on "pre")
        if hs is None and ou is None: continue
        if g["state"] == "post": continue
        rec = G.setdefault(k, dict(home=g["home"], away=g["away"], hn=g.get("home_names", []), an=g.get("away_names", []), date=g["date"], s=[]))
        rec["state"] = g["state"]
        last = rec["s"][-1] if rec["s"] else None
        if not last or last[1] != hs or last[2] != ou:
            rec["s"].append([TS, hs, ou]); added += 1
    cutoff = (NOW - dt.timedelta(days=3)).isoformat()
    G = {k: v for k, v in G.items() if str(v.get("date", "")) >= cutoff[:10]}
    L.update(games=G, updated=NOW.isoformat(timespec="seconds")); jsave(p, L); log("lines: +%d snapshots, %d games" % (added, len(G)))
    return G

# ---------------------------------------------------------------- 2. injuries + pick first-seen
def parse_injuries(js):
    out = {}
    for t in js.get("injuries", []) or []:
        team = t.get("team") or {}
        abbr = team.get("abbreviation") or t.get("abbreviation") or t.get("displayName") or ""
        tid = str(team.get("id") or t.get("id") or "")
        for i in t.get("injuries", []) or []:
            a = i.get("athlete") or {}
            name = a.get("displayName") or a.get("shortName") or ""
            if not name: continue
            ta = ((a.get("team") or {}).get("abbreviation")) or abbr
            pos = ((a.get("position") or {}).get("abbreviation")) or ""
            status = i.get("status") or ((i.get("type") or {}).get("description")) or ""
            out[f"{ta}|{name}"] = dict(team=ta, teamId=tid, name=name, pos=pos, status=status)
    return out

def update_injuries():
    p = os.path.join(D, "injuries.json"); J = jload(p, {}) or {}; changed = []
    for lg in ("nfl", "cfb", "nba", "cbb"):
        try: cur = parse_injuries(get(f"{API}{LG[lg][0]}/injuries", f"{lg}_injuries.json"))
        except FileNotFoundError: continue
        except Exception as e: log("injuries", lg, "failed:", repr(e)[:120]); continue
        if not cur and J.get(lg): log("injuries", lg, "empty response, kept previous"); continue
        old = (J.get(lg) or {}).get("players", {}); new = {}
        for k, v in cur.items():
            o = old.get(k)
            since = o["since"] if o and o.get("status") == v["status"] else TS
            new[k] = dict(v, since=since)
            if not o or o.get("status") != v["status"]: changed.append((lg, new[k]))
        J[lg] = dict(players=new, updated=TS)
    J["updated"] = NOW.isoformat(timespec="seconds"); jsave(p, J); log("injuries: %d status changes" % len(changed))
    return J

def pick_key(lg, p): return f"{lg}|{p.get('id') or ''}|{p.get('away')}|{p.get('home')}|{p.get('date')}"

def update_pick_seen():
    P = (jload(os.path.join(D, "picks.json"), {}) or {}).get("leagues", {})
    p = os.path.join(D, "pick_seen.json"); S = jload(p, {}) or {}; seen = S.get("seen", {})
    cutoff = (NOW - dt.timedelta(days=10)).strftime("%Y-%m-%d"); n = 0
    for lg, b in P.items():
        for pk in (b or {}).get("games", []) or []:
            k = pick_key(lg, pk)
            if k not in seen: seen[k] = TS; n += 1
    seen = {k: v for k, v in seen.items() if k.split("|")[-1] >= cutoff}
    S.update(seen=seen, updated=NOW.isoformat(timespec="seconds")); jsave(p, S); log("pick_seen: %d new" % n)
    return P, seen

# ---------------------------------------------------------------- 3. alerts
def norm(s): return re.sub(r"[^a-z0-9]", "", str(s or "").lower())
def match_game(lg, pk, games):
    if pk.get("id") and f"{lg}|{pk['id']}" in games: return games[f"{lg}|{pk['id']}"]
    a, h = norm(pk.get("away")), norm(pk.get("home"))
    for k, g in games.items():
        if g["lg"] == lg and a in {norm(x) for x in g.get("away_names", [g["away"]])} and h in {norm(x) for x in g.get("home_names", [g["home"]])}: return g
    return None
def side_of(name, g):
    n = norm(name)
    if n in {norm(x) for x in g.get("home_names", [g["home"]])}: return "home"
    if n in {norm(x) for x in g.get("away_names", [g["away"]])}: return "away"
    return None

def ntfy(title, body, tags, prio="default", click=None):
    """click = where tapping the alert goes: a page ('stars', 'hist') or a game ('cbb|401917566|20261212')."""
    topic = os.environ.get("NTFY_TOPIC")
    base = os.environ.get("DASH_URL", "https://kfarris85.github.io/dashboard/")
    url = base
    if click:
        parts = click.split("|")
        url = base + (f"?lg={parts[0]}&g={parts[1]}&d={parts[2]}" if len(parts) == 3 else f"?lg={parts[0]}")
    if NO_ALERTS or not topic or OFF: log("ALERT (not sent):", title, "|", body, "|", url); return True
    req = urllib.request.Request(f"https://ntfy.sh/{topic}", data=body.encode("utf-8"), method="POST",
                                 headers={"Title": title.encode("ascii", "ignore").decode(), "Tags": tags, "Priority": prio, "Click": url})
    try: urllib.request.urlopen(req, timeout=20); return True
    except Exception as e: log("ntfy failed", e); return False

def live_wp(lg, gid):
    try: js = get(f"{API}{LG[lg][0]}/summary?event={gid}", f"{lg}_summary_{gid}.json")
    except Exception: return None
    wp = js.get("winprobability") or []
    if not wp: return None
    try: return float(wp[-1].get("homeWinPercentage"))
    except Exception: return None

def alerts(P, seen, lines, games, inj):
    sp = os.path.join(D, "alerts_state.json"); st = jload(sp, {}) or {}; sent = st.setdefault("sent", {})
    def once(key, title, body, tags, prio="default", click=None):
        if key in sent: return
        if ntfy(title, body, tags, prio, click): sent[key] = TS
    HLG = {"nfl": "NFL", "cfb": "CFB", "nba": "NBA", "cbb": "CBB", "mlb": "MLB"}
    for lg, b in P.items():
        for pk in (b or {}).get("games", []) or []:
            if not pk.get("best"): continue
            g = match_game(lg, pk, games)
            if not g: continue
            k = pick_key(lg, pk); tag = f"{HLG.get(lg, lg)} {pk.get('away')} @ {pk.get('home')}"
            # line movement toward the pick: Dec 12 2026, no separate ping any more - the 45-minute pregame ping
            # shows the current line against the "good down to" number instead.
            rec = lines.get(f"{lg}|{g['id']}")
            if False and rec and g["state"] == "pre":
                ss = [s for s in rec["s"] if s[1] is not None and s[0] >= seen.get(k, 0) - 3600] or [s for s in rec["s"] if s[1] is not None]
                if len(ss) >= 2:
                    side = side_of(pk.get("pick"), g)
                    mv = ss[-1][1] - ss[0][1]; toward = -mv if side == "home" else mv
                    if side and toward >= 1.5:
                        once(f"mv|{k}", f"Line moving toward {pk.get('pick')} ★", f"{tag}: home spread {ss[0][1]:+g} → {ss[-1][1]:+g} ({toward:.1f} pts toward the model's pick).", "chart_with_upwards_trend")
            # stale pick: key player status changed after the pick appeared
            if g["state"] == "pre" and lg in inj:
                for v in inj[lg]["players"].values():
                    if v["team"] not in (g["home"], g["away"]): continue
                    if not re.search(r"out|doubtful|injured reserve", v["status"], re.I): continue
                    if lg in ("nfl", "cfb") and v["pos"].upper() not in KEY_POS: continue
                    if v["since"] <= seen.get(k, TS): continue
                    once(f"inj|{k}|{v['name']}|{v['status']}", f"⚠ Pick may be stale: {pk.get('pick')} ★",
                         f"{tag}: {v['name']} ({v['team']} {v['pos']}) now {v['status']}, after the pick was made.", "warning", "high",
                         f"{lg}|{g['id']}|{dday(g)}")
            # upset watch: Dec 12 2026, off (a live sweat, nothing to act on)
            if False and g["state"] == "in":
                h = live_wp(lg, g["id"]); side = side_of(pk.get("pick"), g)
                if h is not None and side:
                    pw = h if side == "home" else 1 - h
                    if pw < 0.30: once(f"up|{k}", f"Upset watch: {pk.get('pick')} ★ at {round(100*pw)}%",
                                       f"{tag}: {g['away']} {g['as_']} – {g['home']} {g['hs']}. ESPN live win probability {round(100*pw)}% for the pick.", "rotating_light", "high")
            # final
            recent = False
            try: recent = (NOW - dt.datetime.fromisoformat(str(g["date"]).replace("Z", "+00:00"))).total_seconds() < 18 * 3600
            except Exception: pass
            if False and g["state"] == "post" and g["completed"] and recent:   # Dec 12 2026: finals go in the nightly wrap
                try:
                    hs, as_ = float(g["hs"]), float(g["as_"]); side = side_of(pk.get("pick"), g)
                    if side:
                        won = (hs > as_) if side == "home" else (as_ > hs)
                        once(f"fin|{k}", f"{'✅' if won else '❌'} {pk.get('pick')} ★ {'won' if won else 'lost'}",
                             f"{tag}: final {g['away']} {g['as_']} – {g['home']} {g['hs']}.", "white_check_mark" if won else "x", "low")
                except Exception: pass
    # Dec 4 2026 - upset alert (any model pick, not just ★): before the game, the model gives a
    # 7+ point underdog over a 40% chance AND the spread has moved 1+ point toward the underdog
    # since the pick appeared. Same rule as the dashboard's "Upset pick / Upset watch" note.
    for lg, b in P.items():
        for pk in (b or {}).get("games", []) or []:
            try:
                g = match_game(lg, pk, games)
                if not g or g["state"] != "pre" or pk.get("win") in (None, ""): continue
                rec = lines.get(f"{lg}|{g['id']}")
                if not rec: continue
                k = pick_key(lg, pk)
                ss = [s for s in rec["s"] if s[1] is not None and s[0] >= seen.get(k, 0) - 3600] or [s for s in rec["s"] if s[1] is not None]
                if len(ss) < 2: continue
                first, now = ss[0][1], ss[-1][1]          # home spread: negative = home favored
                # the underdog must still be the underdog: a sign flip is ESPN swapping home/away
                # (neutral sites), not a real 20-point move
                if first == 0 or now == 0 or (first > 0) != (now > 0): continue
                dog = "home" if first > 0 else "away"
                pts = abs(first)
                if pts < 7: continue
                toward = (first - now) if dog == "home" else (now - first)   # + = underdog getting fewer points
                side = side_of(pk.get("pick"), g)
                if not side: continue
                win = float(pk["win"]) if side == dog else 100 - float(pk["win"])
                if win <= 40 or toward < 1: continue
                if side != dog: continue        # Dec 12 2026: only when the underdog IS the model's pick
                team = g[dog]; tag = f"{HLG.get(lg, lg)} {pk.get('away')} @ {pk.get('home')}"
                once(f"dog|{k}", f"Upset alert: {team} +{pts:g} ({round(win)}%)",
                     f"{tag}: the model gives {team} a {round(win)}% chance as a {pts:g}-pt underdog, and the line has moved "
                     f"{toward:.1f} toward them ({first:+g} -> {now:+g} home). " + ("It's the model's pick." if side == dog else f"Model still picks {pk.get('pick')}, but closer than Vegas."),
                     "dog", "high" if side == dog else "default", f"{lg}|{g['id']}|{dday(g)}")
            except Exception as e: log("upset alert skipped:", repr(e)[:120])
    digest(P, lines, games, inj, seen, st)
    new_stars(P, seen, st, sent)
    pregame(P, lines, games, st, sent)
    wrap(P, games, st)
    st["sent"] = {k: v for k, v in sent.items() if v >= TS - 14 * 86400}
    st["updated"] = NOW.isoformat(timespec="seconds"); jsave(sp, st)

CT = dt.timezone(dt.timedelta(hours=-6))
def dday(g):
    try: return dt.datetime.fromisoformat(str(g["date"]).replace("Z", "+00:00")).astimezone(CT).strftime("%Y%m%d")
    except Exception: return NOW.astimezone(CT).strftime("%Y%m%d")

def side_line(txt):
    m = re.match(r"^(.*\S)\s+([+-]?\d+(?:\.\d+)?)$", str(txt or "").strip())
    return (m.group(1), float(m.group(2))) if m else (None, None)

def good_to(pk):
    """Dec 12 2026: the worst number still worth taking for a ★ value pick (the rule's gap still clears)."""
    v = pk.get("value") or {}
    team, n = side_line(v.get("side"))
    if team is None or v.get("gap") is None: return None
    worst = math.ceil(2 * (n - (float(v["gap"]) - float(v.get("min") or 5))) - 1e-9) / 2
    return team, n, worst

def total_lean(lg, pk):
    """College hoops total leans the dashboard shows (pace model 6+ pts off the total): (side, total, good-to)."""
    try: f, t = float(pk.get("fTotal")), float(pk.get("total"))
    except (TypeError, ValueError): return None
    if lg != "cbb" or abs(f - t) < 6: return None
    if f > t: return "Over", t, math.floor(2 * (f - 6) + 1e-9) / 2
    return "Under", t, math.ceil(2 * (f + 6) - 1e-9) / 2

def fmt_n(x): return f"{x:+g}" if x else "PK"

def tip(g):
    try: return dt.datetime.fromisoformat(str(g["date"]).replace("Z", "+00:00")).astimezone(CT).strftime("%-I:%M %p")
    except Exception: return ""

def cur_side_line(lines, lg, g, team):
    """The value side's current spread from the 15-minute line log."""
    rec = lines.get(f"{lg}|{g['id']}") or {}
    ss = [x for x in rec.get("s", []) if x[1] is not None]
    side = side_of(team, g)
    if not ss or not side: return None
    return ss[-1][1] if side == "home" else -ss[-1][1]

def digest(P, lines, games, inj, seen, st):
    """Morning digest, once a day on the first run between 10:30 and 1pm Central (after the morning picks publish).
    Dec 12 2026: the one morning message - ★ value picks with their good-down-to numbers, college total leans,
    the top ✓ best picks, line moves and stale-pick warnings. Tapping it opens Today's best."""
    now = NOW.astimezone(CT); day = now.strftime("%Y-%m-%d")
    if st.get("digest") == day or not (now.hour * 60 + now.minute >= 630 and now.hour < 13): return
    HLG = {"nfl": "NFL", "cfb": "CFB", "nba": "NBA", "cbb": "CBB", "mlb": "MLB", "nhl": "NHL"}
    upto = (now + dt.timedelta(days=3)).strftime("%Y-%m-%d") if now.weekday() in (2, 3) else day   # Wed/Thu: include the weekend's football
    stars, leans, best, moves, stale = [], [], [], [], []
    for lg, b in P.items():
        for pk in (b or {}).get("games", []) or []:
            if not (day <= str(pk.get("date", "")) <= upto): continue
            g = match_game(lg, pk, games)
            if pk.get("best"):
                gt = good_to(pk)
                stars.append(f"{HLG.get(lg, lg)} {(pk.get('value') or {}).get('side') or pk.get('pick')}"
                             + (f" (good to {fmt_n(gt[2])})" if gt else "") + (f" {tip(g)}" if g else ""))
            tl = total_lean(lg, pk)
            if tl: leans.append(f"{HLG.get(lg, lg)} {tl[0]} {tl[1]:g} (good to {tl[2]:g}) {pk.get('away')}@{pk.get('home')}")
            if pk.get("bestOld"):
                try: best.append((float(pk.get("win") or 0), f"{pk.get('pick')} {pk.get('win')}%"))
                except ValueError: pass
            if not g or not pk.get("best"): continue
            rec = lines.get(f"{lg}|{g['id']}"); side = side_of(pk.get("pick"), g)
            ss = [x for x in (rec or {}).get("s", []) if x[1] is not None]
            if side and len(ss) >= 2:
                tw = (ss[0][1] - ss[-1][1]) if side == "home" else (ss[-1][1] - ss[0][1])
                if abs(tw) >= 1: moves.append(f"{pk.get('pick')} {'+' if tw > 0 else '-'}{abs(tw):.1f} {'toward' if tw > 0 else 'against'}")
            for v in (inj.get(lg) or {}).get("players", {}).values():
                if v["team"] in (g["home"], g["away"]) and re.search(r"out|doubtful", v["status"], re.I) and v["since"] > seen.get(pick_key(lg, pk), TS) \
                   and (lg not in ("nfl", "cfb") or v["pos"].upper() in KEY_POS):
                    stale.append(f"{v['name']} ({v['team']}) {v['status']}")
    if not stars and not leans: return          # quiet day: no ping (same rule as before: only days with something to play)
    best.sort(reverse=True)
    body = ""
    if stars: body += "★ " + "\n★ ".join(stars[:10]) + (f"\n+{len(stars)-10} more ★" if len(stars) > 10 else "")
    if leans: body += ("\n" if body else "") + "Totals: " + "; ".join(leans[:4]) + (f" +{len(leans)-4} more" if len(leans) > 4 else "")
    if best: body += f"\n✓ Best picks ({len(best)}): " + ", ".join(x[1] for x in best[:5])
    if moves: body += "\nLines: " + "; ".join(moves[:6])
    if stale: body += "\n⚠ After the pick: " + "; ".join(stale[:4])
    title = f"Today · {len(stars)} ★ value" + (f" · {len(leans)} total leans" if leans else "") + f" · {now.strftime('%a %b %-d')}"
    if ntfy(title, body, "sunrise", click="stars"): st["digest"] = day; st["digest_ts"] = TS

def pregame(P, lines, games, st, sent):
    """Dec 12 2026: one ping ~30-45 min before ★ value picks and college total leans start, with the current
    number against the good-down-to number (still good / PASS). Games starting together share one ping."""
    HLG = {"nfl": "NFL", "cfb": "CFB", "nba": "NBA", "cbb": "CBB", "mlb": "MLB", "nhl": "NHL"}
    soon = []
    for lg, b in P.items():
        for pk in (b or {}).get("games", []) or []:
            tl = total_lean(lg, pk)
            if not pk.get("best") and not tl: continue
            g = match_game(lg, pk, games)
            if not g or g["state"] != "pre": continue
            try: start = dt.datetime.fromisoformat(str(g["date"]).replace("Z", "+00:00"))
            except Exception: continue
            mins = (start - NOW).total_seconds() / 60
            k = pick_key(lg, pk)
            if not (0 < mins <= 45) or f"pre|{k}" in sent: continue
            if pk.get("best"):
                gt = good_to(pk)
                cur = cur_side_line(lines, lg, g, gt[0]) if gt else None
                verdict = "" if cur is None or not gt else (" → still good" if cur >= gt[2] else f" → PASS, past {fmt_n(gt[2])}")
                soon.append((start, lg, g, k, f"★ {HLG.get(lg, lg)} {(pk.get('value') or {}).get('side')}"
                             + (f" · now {fmt_n(cur)}" if cur is not None and gt else "") + (f" · good to {fmt_n(gt[2])}" if gt else "") + verdict + f" · {tip(g)}"))
            else:
                rec = lines.get(f"{lg}|{g['id']}") or {}
                ss = [x for x in rec.get("s", []) if len(x) > 2 and x[2] is not None]
                cur = ss[-1][2] if ss else None
                ok = None if cur is None else (cur <= tl[2] if tl[0] == "Over" else cur >= tl[2])
                soon.append((start, lg, g, k, f"{HLG.get(lg, lg)} {tl[0]} {tl[1]:g} ({pk.get('away')}@{pk.get('home')})"
                             + (f" · now {cur:g}" if cur is not None else "") + f" · good to {tl[2]:g}"
                             + ("" if ok is None else " → still good" if ok else " → PASS") + f" · {tip(g)}"))
    if not soon: return
    soon.sort(key=lambda x: x[0])
    first = soon[0]
    click = f"{first[1]}|{first[2]['id']}|{dday(first[2])}" if len(soon) == 1 else "stars"
    title = "Starting soon: " + (soon[0][4].split(" · ")[0] if len(soon) == 1 else f"{len(soon)} plays")
    if ntfy(title, "\n".join(x[4] for x in soon[:8]), "alarm_clock", click=click):
        for x in soon: sent[f"pre|{x[3]}"] = TS

def wrap(P, games, st):
    """Dec 12 2026: one nightly results ping instead of one per game - ★ value picks against the spread at the pick's
    number, ✓ best picks straight up, college total leans. Sent once everything is final, or at 11:30 PM."""
    now = NOW.astimezone(CT); day = now.strftime("%Y-%m-%d")
    if st.get("wrap") == day or now.hour < 21: return
    val = [0, 0, 0]; bst = [0, 0]; tot = [0, 0, 0]; pending = 0; lines_out = []
    for lg, b in P.items():
        for pk in (b or {}).get("games", []) or []:
            if str(pk.get("date", "")) != day: continue
            tl = total_lean(lg, pk)
            if not (pk.get("best") or pk.get("bestOld") or tl): continue
            g = match_game(lg, pk, games)
            if not g: continue
            if g["state"] != "post":
                pending += 1; continue
            try: hs, as_ = float(g["hs"]), float(g["as_"])
            except (TypeError, ValueError): continue
            if pk.get("bestOld"):
                side = side_of(pk.get("pick"), g)
                if side: bst[0 if ((hs > as_) if side == "home" else (as_ > hs)) else 1] += 1
            if pk.get("best"):
                team, n = side_line((pk.get("value") or {}).get("side"))
                side = side_of(team, g) if team else None
                if side:
                    m = (hs - as_ if side == "home" else as_ - hs) + n
                    val[0 if m > 0 else 1 if m < 0 else 2] += 1
                    lines_out.append(f"{'✅' if m > 0 else '❌' if m < 0 else '➖'} {team} {fmt_n(n)} ({g['away']} {g['as_']}-{g['home']} {g['hs']})")
            if tl:
                m = (hs + as_ - tl[1]) if tl[0] == "Over" else (tl[1] - hs - as_)
                tot[0 if m > 0 else 1 if m < 0 else 2] += 1
    if not (sum(val) + sum(bst) + sum(tot)): return
    if pending and not (now.hour == 23 and now.minute >= 30): return
    rec = lambda r: f"{r[0]}-{r[1]}" + (f"-{r[2]}" if len(r) > 2 and r[2] else "")
    title = f"Tonight: ★ {rec(val)} ATS · ✓ {rec(bst)}" if sum(val) else f"Tonight: ✓ best picks {rec(bst)}"
    body = "\n".join(lines_out[:10])
    if sum(tot): body += ("\n" if body else "") + f"Total leans {rec(tot)}"
    if pending: body += f"\n{pending} still going"
    if ntfy(title, body or "All final.", "checkered_flag", "low", click="hist"): st["wrap"] = day

def new_stars(P, seen, st, sent):
    """Dec 4 2026: one alert when new ★ picks post after the morning digest (the digest already lists
    everything posted before it). If no digest went out today, picks first seen after 1pm Central count."""
    now = NOW.astimezone(CT); day = now.strftime("%Y-%m-%d")
    if st.get("digest") == day: since = st.get("digest_ts", TS)
    elif now.hour >= 13: since = int(now.replace(hour=13, minute=0, second=0, microsecond=0).timestamp())
    else: return
    HLG = {"nfl": "NFL", "cfb": "CFB", "nba": "NBA", "cbb": "CBB", "mlb": "MLB"}
    fresh = []
    for lg, b in P.items():
        for pk in (b or {}).get("games", []) or []:
            if not pk.get("best") or str(pk.get("date", "")) < day: continue
            k = pick_key(lg, pk)
            if seen.get(k, 0) <= since or f"new|{k}" in sent: continue
            fresh.append((lg, pk, k))
    if not fresh: return
    body = "\n".join(f"★ {HLG.get(lg, lg)} {pk.get('pick')} {pk.get('win')}% ({pk.get('away')} @ {pk.get('home')}, {pk.get('date')})" for lg, pk, _ in fresh[:10])
    if len(fresh) > 10: body += f"\n+{len(fresh) - 10} more"
    if ntfy(f"{len(fresh)} new ★ pick{'s' if len(fresh) != 1 else ''} posted", body, "star", click="stars"):
        for _, _, k in fresh: sent[f"new|{k}"] = TS

if __name__ == "__main__":
    failed = []
    try: games = scoreboards()
    except Exception as e: games = {}; failed.append("scoreboards"); log("scoreboards FAILED", repr(e))
    lines = {}
    try: lines = update_lines(games) if games else (jload(os.path.join(D, "lines.json"), {}) or {}).get("games", {})
    except Exception as e: failed.append("lines"); log("lines FAILED", repr(e))
    inj = {}
    try: inj = update_injuries()
    except Exception as e: failed.append("injuries"); log("injuries FAILED", repr(e))
    try:
        P, seen = update_pick_seen()
        alerts(P, seen, lines, games, inj)
    except Exception as e: failed.append("alerts"); log("alerts FAILED", repr(e))
    if failed: print("FAILED:", failed); sys.exit(1)
