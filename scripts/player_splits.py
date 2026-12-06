"""Daily data for the Player props tab (GitHub Actions workflow "Player Splits").

    python3 -I scripts/player_splits.py <repo_root> [--league nba|nfl|cfb|cbb|nhl] [--max-new N]

For each league (NBA, NFL, college football and men's college basketball) it reads every finished regular-season game's ESPN box score once
(parsed games are kept in data/<lg>_box_cache.json, so later runs only fetch new games) and writes:

  data/<lg>_dvp.json     Defense vs position: what each team allows per game to each position
                         (NBA: G / F / C; NFL: QB / RB / WR / TE), with a rank (1 = allows the least).
  data/<lg>_played.json  Who played each game, per team, plus a small player index (name, position,
                         team, games, average minutes or touches). The dashboard uses it for
                         with/without-teammate splits.

College: CFB reads FBS games (ESPN groups=80, regular season + bowls); CBB reads Division I games
(groups=50) day by day. Their caches feed the Streak Board, which builds its college props from them.
Every step is independent and never blanks an existing file. Statistical info, not betting advice.
"""
import sys, os, json, time, datetime as dt, urllib.request

ROOT = sys.argv[1]; D = os.path.join(ROOT, "data")
ONLY = sys.argv[sys.argv.index("--league") + 1] if "--league" in sys.argv else None
MAX_NEW = int(sys.argv[sys.argv.index("--max-new") + 1]) if "--max-new" in sys.argv else 600
API = "https://site.api.espn.com/apis/site/v2/sports/"
NOW = dt.datetime.now(dt.timezone.utc)
CT = dt.timezone(dt.timedelta(hours=-6))

def log(*a): print(*a, flush=True)
def jload(p, d=None):
    try: return json.load(open(p, encoding="utf-8"))
    except Exception: return d
def jsave(p, o):
    tmp = p + ".tmp"; json.dump(o, open(tmp, "w", encoding="utf-8"), separators=(",", ":")); os.replace(tmp, p)
def get(url):
    for i in range(3):
        try:
            req = urllib.request.Request(url, headers={"User-Agent": "Mozilla/5.0 kfarris85-dashboard"})
            return json.loads(urllib.request.urlopen(req, timeout=25).read())
        except Exception:
            if i == 2: raise
            time.sleep(2 + 3 * i)
def num(v):
    try: return float(str(v).replace(",", ""))
    except Exception: return None
def made(v):  # "8-18" -> 8
    try: return float(str(v).split("-")[0])
    except Exception: return None

# ------------------------------------------------------------------ schedules (finished games only)
def home_id(e):
    """ESPN team id of the home side (for home/away splits on the Streak Board)."""
    for c in ((e.get("competitions") or [{}])[0].get("competitors") or []):
        if c.get("homeAway") == "home": return str((c.get("team") or {}).get("id") or c.get("id") or "")
    return ""

def nba_games(cache):
    """Every finished NBA regular-season game, day by day from the first one we know about."""
    out = []
    start = dt.date(NOW.year if NOW.month >= 10 else NOW.year - 1, 10, 15)
    day, end = start, NOW.astimezone(CT).date()
    while day <= end:
        ds = day.strftime("%Y%m%d")
        try:
            sb = get(f"{API}basketball/nba/scoreboard?dates={ds}")
            for e in sb.get("events", []) or []:
                st = ((e.get("status") or {}).get("type") or {})
                if st.get("completed") and ((e.get("season") or {}).get("type") in (2, None)):
                    out.append((str(e["id"]), ds, home_id(e)))
        except Exception as ex: log("nba scoreboard", ds, "failed:", repr(ex)[:100])
        day += dt.timedelta(days=1)
    return out

def cbb_games(cache):
    """Finished D-I men's games, day by day. Only re-checks from 3 days before the newest cached game."""
    out = []
    season0 = dt.date(NOW.year if NOW.month >= 8 else NOW.year - 1, 11, 1)
    known = [g.get("d") for g in (cache.get("games") or {}).values() if g.get("d")]
    start = season0
    if known and all("h" in g for g in (cache.get("games") or {}).values()):
        k = max(known); start = max(season0, dt.date(int(k[:4]), int(k[4:6]), int(k[6:8])) - dt.timedelta(days=3))
    day, end = start, NOW.astimezone(CT).date()
    while day <= end:
        ds = day.strftime("%Y%m%d")
        try:
            sb = get(f"{API}basketball/mens-college-basketball/scoreboard?dates={ds}&groups=50&limit=400")
            for e in sb.get("events", []) or []:
                st = ((e.get("status") or {}).get("type") or {})
                if st.get("completed") and ((e.get("season") or {}).get("type") in (2, 3, None)):
                    out.append((str(e["id"]), ds, home_id(e)))
        except Exception as ex: log("cbb scoreboard", ds, "failed:", repr(ex)[:100])
        day += dt.timedelta(days=1)
    return out

def cfb_games(cache):
    """Finished FBS games: regular-season weeks plus the bowl/playoff slate."""
    out, seen = [], set()
    for st_, wk in [(2, w) for w in range(1, 17)] + [(3, 1)]:
        try:
            sb = get(f"{API}football/college-football/scoreboard?groups=80&seasontype={st_}&week={wk}&limit=300")
            for e in sb.get("events", []) or []:
                st = ((e.get("status") or {}).get("type") or {})
                if st.get("completed") and str(e["id"]) not in seen:
                    seen.add(str(e["id"])); out.append((str(e["id"]), (e.get("date") or "")[:10].replace("-", ""), home_id(e)))
        except Exception as ex: log("cfb scoreboard", st_, wk, "failed:", repr(ex)[:100])
    return out

def nfl_games(cache):
    out = []
    for wk in range(1, 19):
        try:
            sb = get(f"{API}football/nfl/scoreboard?seasontype=2&week={wk}")
            for e in sb.get("events", []) or []:
                st = ((e.get("status") or {}).get("type") or {})
                if st.get("completed"): out.append((str(e["id"]), (e.get("date") or "")[:10].replace("-", ""), home_id(e)))
        except Exception as ex: log("nfl scoreboard week", wk, "failed:", repr(ex)[:100])
    return out

# ------------------------------------------------------------------ box scores -> compact per-game records
def parse_nba(js):
    """{teamId: {"opp": oppId, "p": [[aid, pos, min, pts, reb, ast, 3pm, stl, blk], ...], "dnp": [aid,...]}}"""
    teams = {}
    blocks = ((js.get("boxscore") or {}).get("players")) or []
    for b in blocks:
        tid = str((b.get("team") or {}).get("id") or "")
        st = (b.get("statistics") or [{}])[0]; keys = st.get("keys") or []
        ix = {k: i for i, k in enumerate(keys)}
        rows, dnp = [], []
        for a in st.get("athletes") or []:
            ath = a.get("athlete") or {}; aid = str(ath.get("id") or "")
            if not aid: continue
            pos = ((ath.get("position") or {}).get("abbreviation")) or ""
            s = a.get("stats") or []
            mins = num(s[ix["minutes"]]) if "minutes" in ix and len(s) > ix["minutes"] else None
            if a.get("didNotPlay") or not s or not mins:
                dnp.append(aid); continue
            g = lambda k, f=num: (f(s[ix[k]]) if k in ix and len(s) > ix[k] else None)
            rows.append([aid, pos, mins, g("points"), g("rebounds"), g("assists"),
                         g("threePointFieldGoalsMade-threePointFieldGoalsAttempted", made), g("steals"), g("blocks")])
        teams[tid] = {"p": rows, "dnp": dnp}
    ids = list(teams)
    if len(ids) == 2: teams[ids[0]]["opp"], teams[ids[1]]["opp"] = ids[1], ids[0]
    return teams

def toi(v):
    try:
        m, sec = str(v).split(":"); return round(int(m) + int(sec) / 60, 1)
    except Exception: return None

def parse_nhl(js):
    """{teamId: {"opp": oppId, "p": [[aid, pos, toi, goals, assists, shots, saves, ga, blocked, hits], ...], "dnp": [...]}}
    Skaters come in 'forwards' / 'defenses' groups, goalies in 'goalies'. Shots = shots on goal (ESPN 'shotsTotal')."""
    teams = {}
    for b in ((js.get("boxscore") or {}).get("players")) or []:
        tid = str((b.get("team") or {}).get("id") or "")
        rows, dnp, seen = [], [], set()
        for st in b.get("statistics") or []:
            ix = {k: i for i, k in enumerate(st.get("keys") or [])}
            goalie = (st.get("name") or "").lower().startswith("goal") or "saves" in ix
            for a in st.get("athletes") or []:
                ath = a.get("athlete") or {}; aid = str(ath.get("id") or "")
                if not aid or aid in seen: continue
                seen.add(aid)
                sv = a.get("stats") or []
                g = lambda k, f=num: (f(sv[ix[k]]) if k in ix and len(sv) > ix[k] else None)
                t = g("timeOnIce", toi)
                if a.get("didNotPlay") or not sv or not t:
                    dnp.append(aid); continue
                pos = ((ath.get("position") or {}).get("abbreviation")) or ("G" if goalie else "")
                if goalie:
                    rows.append([aid, "G", t, g("goals") or 0, g("assists") or 0, 0, g("saves"), g("goalsAgainst"), 0, 0])
                else:
                    rows.append([aid, pos, t, g("goals"), g("assists"), g("shotsTotal"), 0, 0, g("blockedShots"), g("hits")])
        teams[tid] = {"p": rows, "dnp": dnp}
    ids = list(teams)
    if len(ids) == 2: teams[ids[0]]["opp"], teams[ids[1]]["opp"] = ids[1], ids[0]
    return teams

def nhl_games(cache):
    """Finished NHL games day by day since Oct 1; re-checks from 3 days before the newest cached game."""
    out = []
    season0 = dt.date(NOW.year if NOW.month >= 8 else NOW.year - 1, 10, 1)
    known = [g.get("d") for g in (cache.get("games") or {}).values() if g.get("d")]
    start = season0
    if known and all("h" in g for g in (cache.get("games") or {}).values()):
        k = max(known); start = max(season0, dt.date(int(k[:4]), int(k[4:6]), int(k[6:8])) - dt.timedelta(days=3))
    day, end = start, NOW.astimezone(CT).date()
    while day <= end:
        ds = day.strftime("%Y%m%d")
        try:
            sb = get(f"{API}hockey/nhl/scoreboard?dates={ds}")
            for e in sb.get("events", []) or []:
                st = ((e.get("status") or {}).get("type") or {})
                if st.get("completed") and ((e.get("season") or {}).get("type") in (2, 3, None)):
                    out.append((str(e["id"]), ds, home_id(e)))
        except Exception as ex: log("nhl scoreboard", ds, "failed:", repr(ex)[:100])
        day += dt.timedelta(days=1)
    return out

def parse_nfl(js, pos_of):
    """{teamId: {"opp": oppId, "p": [[aid, pos, cmp, pass_yds, pass_td, car, rush_yds, rush_td, rec, rec_yds, rec_td, tgt], ...]}}"""
    teams = {}
    for b in ((js.get("boxscore") or {}).get("players")) or []:
        tid = str((b.get("team") or {}).get("id") or "")
        acc = {}
        for cat in b.get("statistics") or []:
            name = cat.get("name"); keys = cat.get("keys") or []; ix = {k: i for i, k in enumerate(keys)}
            if name not in ("passing", "rushing", "receiving"): continue
            for a in cat.get("athletes") or []:
                aid = str((a.get("athlete") or {}).get("id") or ""); s = a.get("stats") or []
                if not aid: continue
                r = acc.setdefault(aid, [aid, pos_of.get(aid, ""), 0, 0, 0, 0, 0, 0, 0, 0, 0, 0])
                g = lambda k, f=num: (f(s[ix[k]]) if k in ix and len(s) > ix[k] else None) or 0
                if name == "passing":
                    r[2] += g("completions/passingAttempts", lambda v: float(str(v).split("/")[0]) if "/" in str(v) else num(v))
                    r[3] += g("passingYards"); r[4] += g("passingTouchdowns")
                elif name == "rushing":
                    r[5] += g("rushingAttempts"); r[6] += g("rushingYards"); r[7] += g("rushingTouchdowns")
                else:
                    r[8] += g("receptions"); r[9] += g("receivingYards"); r[10] += g("receivingTouchdowns"); r[11] += g("receivingTargets")
        teams[tid] = {"p": list(acc.values()), "dnp": []}
    ids = list(teams)
    if len(ids) == 2: teams[ids[0]]["opp"], teams[ids[1]]["opp"] = ids[1], ids[0]
    return teams

def nfl_positions():
    pos = {}
    try:
        tl = get(f"{API}football/nfl/teams")
        tids = [t["team"]["id"] for t in tl["sports"][0]["leagues"][0]["teams"]]
    except Exception as ex:
        log("nfl teams failed:", repr(ex)[:100]); return pos
    for tid in tids:
        try:
            r = get(f"{API}football/nfl/teams/{tid}/roster")
            for grp in r.get("athletes") or []:
                for a in grp.get("items") or []:
                    p = ((a.get("position") or {}).get("abbreviation")) or ""
                    if a.get("id"): pos[str(a["id"])] = p
        except Exception as ex: log("nfl roster", tid, "failed:", repr(ex)[:80])
    return pos

def team_positions(path, tids):
    pos = {}
    for tid in tids:
        try:
            r = get(f"{API}{path}/teams/{tid}/roster")
            for grp in r.get("athletes") or []:
                items = grp.get("items") if isinstance(grp, dict) and "items" in grp else [grp]
                for a in items or []:
                    p = ((a.get("position") or {}).get("abbreviation")) or ""
                    if a.get("id") and p: pos[str(a["id"])] = p
        except Exception as ex: log(path, "roster", tid, "failed:", repr(ex)[:80])
    return pos

# ------------------------------------------------------------------ outputs
NBA_BUCKET = lambda p: "C" if p.upper() in ("C", "FC") else ("G" if p.upper() in ("G", "PG", "SG", "GF") else ("F" if p.upper() in ("F", "SF", "PF") else None))
NFL_BUCKET = lambda p: p.upper() if p.upper() in ("QB", "RB", "WR", "TE") else ("RB" if p.upper() == "FB" else None)
NHL_BUCKET = lambda p: "D" if p.upper() == "D" else ("G" if p.upper() == "G" else ("F" if p.upper() in ("C", "LW", "RW", "F", "W") else None))
NHL_CATS = {"goals": (3, "goals"), "ast": (4, "assists"), "sog": (5, "shots on goal"), "saves": (6, "saves")}
NBA_CATS = {"pts": (3, "points"), "reb": (4, "rebounds"), "ast": (5, "assists"), "tpm": (6, "3-pointers made"), "stl": (7, "steals"), "blk": (8, "blocks")}
NFL_CATS = {"cmp": (2, "completions"), "pass_yds": (3, "pass yards"), "pass_td": (4, "pass TDs"), "car": (5, "carries"), "rush_yds": (6, "rush yards"),
            "rush_td": (7, "rush TDs"), "rec": (8, "receptions"), "rec_yds": (9, "receiving yards"), "rec_td": (10, "receiving TDs"), "tgt": (11, "targets")}

def build_dvp(lg, games, bucket, cats, buckets):
    agg = {}  # defending team -> bucket -> cat -> [sum], games
    for gid, g in games.items():
        for tid, t in g["t"].items():
            opp = t.get("opp")
            if not opp: continue
            d = agg.setdefault(opp, {"g": 0, "b": {b: {c: 0.0 for c in cats} for b in buckets}})
            d["g"] += 1
            for row in t["p"]:
                b = bucket(row[1] or "")
                if not b: continue
                for c, (i, _) in cats.items():
                    if row[i] is not None: d["b"][b][c] += row[i]
    teams = {}
    for tid, d in agg.items():
        if d["g"] < 3: continue
        teams[tid] = {"gp": d["g"], **{b: {c: {"v": round(d["b"][b][c] / d["g"], 2)} for c in cats} for b in buckets}}
    for b in buckets:
        for c in cats:
            order = sorted(teams, key=lambda t: teams[t][b][c]["v"])
            for r, t in enumerate(order, 1): teams[t][b][c]["rank"] = r
            vals = [teams[t][b][c]["v"] for t in teams]
            lgavg = round(sum(vals) / len(vals), 2) if vals else None
            for t in teams: teams[t][b][c]["lg"] = lgavg
    return {"updated": NOW.isoformat(timespec="seconds"), "league": lg, "n": len(teams), "buckets": buckets,
            "cats": {c: l for c, (_, l) in cats.items()}, "note": "Allowed per game to players at each position. rank 1 = allows the least.",
            "teams": teams}

def build_played(lg, games, mincol):
    """games -> {gid: {d, t: {teamId: [aid,...]}}} plus a player index for names / roles."""
    out, idx = {}, {}
    for gid, g in games.items():
        out[gid] = {"d": g["d"], "t": {tid: [r[0] for r in t["p"]] for tid, t in g["t"].items()}}
        for tid, t in g["t"].items():
            for r in t["p"]:
                e = idx.setdefault(r[0], {"n": "", "p": r[1] or "", "t": tid, "g": 0, "m": 0.0})
                e["g"] += 1; e["m"] += (r[mincol] or 0); e["t"] = tid
                if r[1]: e["p"] = r[1]
    return out, idx

PATHS = {"nhl": "hockey/nhl", "nba": "basketball/nba", "nfl": "football/nfl", "cbb": "basketball/mens-college-basketball", "cfb": "football/college-football"}
BB = ("nba", "cbb")

def run(lg):
    cache_p = os.path.join(D, f"{lg}_box_cache.json"); cache = jload(cache_p, {}) or {}
    games = cache.get("games", {}); names = cache.get("names", {}); posc = cache.get("pos", {})
    sched = {"nba": nba_games, "nfl": nfl_games, "cbb": cbb_games, "cfb": cfb_games, "nhl": nhl_games}[lg](cache)
    pos_of = nfl_positions() if lg == "nfl" else dict(posc)
    for gid, d, h in sched:   # home team id, used for home/away splits (backfills older games)
        if gid in games and h and games[gid].get("h") != h: games[gid]["h"] = h
    hid = {gid: h for gid, d, h in sched}
    new = [(gid, d) for gid, d, h in sched if gid not in games][:MAX_NEW]
    log(f"{lg}: {len(sched)} finished games, {len(new)} new to read")
    path = PATHS[lg]
    for k, (gid, d) in enumerate(new):
        try:
            js = get(f"{API}{path}/summary?event={gid}")
            t = parse_nhl(js) if lg == "nhl" else parse_nba(js) if lg in BB else parse_nfl(js, pos_of)
            if len(t) == 2:
                games[gid] = {"d": d, "t": t, **({"h": hid[gid]} if hid.get(gid) else {})}
                for b in ((js.get("boxscore") or {}).get("players")) or []:
                    for st in b.get("statistics") or []:
                        for a in st.get("athletes") or []:
                            ath = a.get("athlete") or {}
                            if ath.get("id") and ath.get("displayName"): names[str(ath["id"])] = ath["displayName"]
                            p = ((ath.get("position") or {}).get("abbreviation")) or ""
                            if lg == "cfb" and ath.get("id") and p: pos_of[str(ath["id"])] = p
        except Exception as ex: log(lg, "summary", gid, "failed:", repr(ex)[:100])
        if k % 50 == 49: log(f"  {k+1}/{len(new)}"); jsave(cache_p, {"games": games, "names": names, "pos": pos_of if lg == "cfb" else {}})
    if lg == "cfb":  # rosters only for teams that still have players without a position
        tried = set(cache.get("rt") or [])  # each team's roster is read once a week at most (FCS rosters often have no positions)
        if cache.get("rtd") != NOW.strftime("%G%V"): tried = set()
        need = {tid for g in games.values() for tid, t in g["t"].items() for r in t["p"] if not (r[1] or pos_of.get(r[0]))} - tried
        if need: log(f"cfb: reading {len(need)} rosters for positions"); pos_of.update(team_positions(path, sorted(need)))
        cache["rt"] = sorted(tried | need); cache["rtd"] = NOW.strftime("%G%V")
    if lg in ("nfl", "cfb") and pos_of:  # fill positions for players read before the roster was known
        for g in games.values():
            for t in g["t"].values():
                for r in t["p"]:
                    if not r[1] and r[0] in pos_of: r[1] = pos_of[r[0]]
    extra = {"pos": pos_of, "rt": cache.get("rt", []), "rtd": cache.get("rtd", "")} if lg == "cfb" else {}
    jsave(cache_p, {"games": games, "names": names, **extra, "updated": NOW.isoformat(timespec="seconds")})
    if not games: log(lg, "no games, outputs left as they were"); return
    if lg == "nhl": dvp = build_dvp(lg, games, NHL_BUCKET, NHL_CATS, ["F", "D", "G"]); mincol = 2
    elif lg in BB: dvp = build_dvp(lg, games, NBA_BUCKET, NBA_CATS, ["G", "F", "C"]); mincol = 2
    else: dvp = build_dvp(lg, games, NFL_BUCKET, NFL_CATS, ["QB", "RB", "WR", "TE"]); mincol = None
    jsave(os.path.join(D, f"{lg}_dvp.json"), dvp)
    played, idx = build_played(lg, games, mincol if mincol is not None else 5)
    if lg not in BB and lg != "nhl":  # touches instead of minutes: carries + targets
        for e in idx.values(): e["m"] = 0.0
        for g in games.values():
            for t in g["t"].values():
                for r in t["p"]: idx[r[0]]["m"] += (r[5] or 0) + (r[11] or 0)  # carries + targets
    for aid, e in idx.items():
        e["n"] = names.get(aid, ""); e["m"] = round(e["m"] / max(1, e["g"]), 1)
    jsave(os.path.join(D, f"{lg}_played.json"), {"updated": NOW.isoformat(timespec="seconds"), "league": lg,
          "role": "avg minutes" if lg in BB or lg == "nhl" else "avg carries + targets", "games": played, "players": idx})
    log(f"{lg}: dvp for {dvp['n']} teams, {len(played)} games, {len(idx)} players")

if __name__ == "__main__":
    failed = []
    for lg in ("nba", "nfl", "cfb", "cbb", "nhl"):
        if ONLY and lg != ONLY: continue
        try: run(lg)
        except Exception as e: failed.append(lg); log(lg, "FAILED", repr(e))
    if failed: print("FAILED:", failed); sys.exit(1)
