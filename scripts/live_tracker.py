"""Every-15-minutes extras for the dashboard (GitHub Actions workflow "Live Lines & Alerts").

    python3 -I scripts/live_tracker.py <repo_root> [--offline <dir of saved ESPN json>]

1. Line tracker  -> data/lines.json: spread (home) + total snapshots per game from ESPN scoreboards,
                    stored only when the number changes. Window: games from 2 days ago to 7 days ahead.
2. Stale picks   -> data/injuries.json: ESPN injury lists per league with the time each player's
                    current status was first seen; data/pick_seen.json: when each model pick first appeared.
                    The dashboard flags a pick when a player turned Out/Doubtful after the pick was made.
Every step is independent and never blanks an existing file. Statistical info, not betting advice.
"""
import sys, os, json, re, time, datetime as dt, urllib.request

ROOT = sys.argv[1]; D = os.path.join(ROOT, "data")
OFF = sys.argv[sys.argv.index("--offline") + 1] if "--offline" in sys.argv else None
API = "https://site.api.espn.com/apis/site/v2/sports/"
LG = {"nfl": ("football/nfl", {}), "cfb": ("football/college-football", {"groups": "80", "limit": "400"}),
      "nba": ("basketball/nba", {}), "cbb": ("basketball/mens-college-basketball", {"groups": "50", "limit": "400"}),
      "mlb": ("baseball/mlb", {})}
DAILY = {"nba", "cbb", "mlb"}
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
def opener(odds):
    """ESPN's opening [home spread, total] when the feed has it (Dec 26 2026)."""
    def n(*path):
        x = odds
        for k in path: x = (x or {}).get(k) if isinstance(x, dict) else None
        m = re.search(r"[+-]?\d+(?:\.\d+)?", str(x if x is not None else ""))
        return float(m.group(0)) if m else (0.0 if re.match(r"^(EVEN|PK|PICK)", str(x or ""), re.I) else None)
    o = [n("pointSpread", "home", "open", "line"), n("total", "over", "open", "line")]
    return o if o != [None, None] else None

def next_week(js):
    """(season type, week) after the one ESPN's football scoreboard is showing, or None. Lines for next week's NFL games are
    up while this week is still being played; the default scoreboard only flips to them on Tuesday night (Dec 26 2026)."""
    w, t = ((js.get("week") or {}).get("number"), (js.get("season") or {}).get("type"))
    if not w or t not in (2, 3): return None
    last = 18 if t == 2 else 5
    return (t, w + 1) if w < last else ((3, 1) if t == 2 else None)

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
                        hs=home.get("score"), as_=away.get("score"), details=odds.get("details"), ou=odds.get("overUnder"),
                        neutral=bool(c.get("neutralSite")), open=opener(odds)))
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
                js = get(u, name)
                if lg == "nfl" and name.endswith("_week.json") and next_week(js):
                    t, w = next_week(js); urls.append((f"{API}{path}/scoreboard?seasontype={t}&week={w}", "nfl_next.json"))
                for e in parse_events(js): games[f"{lg}|{e['id']}"] = dict(e, lg=lg)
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
        if k in G and g["completed"] and "f" not in G[k]:   # final score, so early_lines.py can grade (Dec 26 2026)
            try: G[k]["f"] = [int(g["hs"]), int(g["as_"])]
            except Exception: pass
        if hs is None and ou is None: continue
        if g["state"] == "post": continue
        rec = G.setdefault(k, dict(home=g["home"], away=g["away"], hn=g.get("home_names", []), an=g.get("away_names", []), date=g["date"], s=[]))
        rec["state"] = g["state"]; rec.update(date=g["date"], nt=int(g["neutral"]), ids=[g["home_id"], g["away_id"]])
        if g["open"] and "o" not in rec: rec["o"] = g["open"]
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
            if pk.get("early"): continue      # the clock starts when the real pick is saved
            k = pick_key(lg, pk)
            if k not in seen: seen[k] = TS; n += 1
    seen = {k: v for k, v in seen.items() if k.split("|")[-1] >= cutoff}
    S.update(seen=seen, updated=NOW.isoformat(timespec="seconds")); jsave(p, S); log("pick_seen: %d new" % n)
    return P, seen

if __name__ == "__main__":
    failed = []
    try: games = scoreboards()
    except Exception as e: games = {}; failed.append("scoreboards"); log("scoreboards FAILED", repr(e))
    try:
        if games: update_lines(games)
    except Exception as e: failed.append("lines"); log("lines FAILED", repr(e))
    try: update_injuries()
    except Exception as e: failed.append("injuries"); log("injuries FAILED", repr(e))
    try: update_pick_seen()
    except Exception as e: failed.append("pick_seen"); log("pick_seen FAILED", repr(e))
    if failed: print("FAILED:", failed); sys.exit(1)
