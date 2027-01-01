"""Fantasy tab data (Dec 16, 2026). Runs after player_splits.py in the "Player Splits" workflow.

    python3 -I scripts/fantasy_build.py <repo_root>

Reads the box-score caches player_splits.py keeps (data/<lg>_box_cache.json) and writes, for NFL, NBA and MLB:

  data/fantasy_<lg>.json
    cols     names of the per-game columns in each player's "G" log
    teams    {teamId: abbreviation}
    players  {espnAthleteId: {n name, t teamId, p position, g games, avg/l3/l5 fantasy points,
              u/u3 usage (season / last 3), G per-game log [[MMDD, oppId, fpts, stat...], ...]}}
    dvp      {teamId: {pos: [fantasy points allowed per game, rank]}}  rank 1 = allows the least
    lg       {pos: league average allowed per game}

Default scoring (used until a league is connected, then the league's own points win):
  NFL  half-PPR: 0.04/pass yd, 4/pass TD, 0.1/rush or rec yd, 6/rush or rec TD, 0.5/catch.
       ESPN's box cache has no interceptions, fumbles or 2-pt conversions, so those aren't counted.
  NBA  pts + 1.2 reb + 1.5 ast + 3 stl + 3 blk + 0.5 3PM (no turnovers in the cache).
  MLB  hitters R + H + 3 HR + RBI + BB - K; pitchers 1/out + K - 2 ER - H (no wins, saves or walks allowed).
Stats only. Never blanks an existing file.
"""
import sys, os, json, datetime as dt, urllib.request

ROOT = sys.argv[1]; D = os.path.join(ROOT, "data")
NOW = dt.datetime.now(dt.timezone.utc)
API = "https://site.api.espn.com/apis/site/v2/sports/"
PATHS = {"nfl": "football/nfl", "nba": "basketball/nba", "mlb": "baseball/mlb"}

def log(*a): print(*a, flush=True)
def jload(p, d=None):
    try:
        with open(p) as f: return json.load(f)
    except Exception: return d
def jsave(p, o):
    tmp = p + ".tmp"
    with open(tmp, "w") as f: json.dump(o, f, separators=(",", ":"))
    os.replace(tmp, p)
def n(v):
    try: return float(v or 0)
    except Exception: return 0.0
def r1(v): return round(v, 1)

# ---- per-league column layout (input rows from player_splits.py) and scoring
# nfl row: [aid, pos, cmp, pass_yds, pass_td, car, rush_yds, rush_td, rec, rec_yds, rec_td, tgt]
# nba row: [aid, pos, min, pts, reb, ast, 3pm, stl, blk]
# mlb row: [aid, pos, ab, h, r, rbi, hr, bb, k, outs, pk, er, ha, pitches]
def fp_nfl(r): return 0.04*n(r[3]) + 4*n(r[4]) + 0.1*n(r[6]) + 6*n(r[7]) + 0.5*n(r[8]) + 0.1*n(r[9]) + 6*n(r[10])
def fp_nba(r): return n(r[3]) + 1.2*n(r[4]) + 1.5*n(r[5]) + 3*n(r[7]) + 3*n(r[8]) + 0.5*n(r[6])
def fp_mlb(r):
    bat = n(r[4]) + n(r[3]) + 3*n(r[6]) + n(r[5]) + n(r[7]) - n(r[8])
    pit = n(r[9]) + n(r[10]) - 2*n(r[11]) - n(r[12])
    return bat + pit

def pos_nfl(p): return {"QB": "QB", "RB": "RB", "FB": "RB", "WR": "WR", "TE": "TE"}.get((p or "").upper())
def pos_nba(p):
    p = (p or "").upper()
    return "C" if p.startswith("C") else "G" if p.endswith("G") or p == "G" else "F" if "F" in p else None
def pos_mlb(r):
    p = (r[1] or "").upper()
    if p == "SP": return "SP"
    if p == "RP": return None            # no saves/holds in the cache, so relievers aren't scored
    return "B" if n(r[2]) or n(r[7]) else None

CFG = {
    "nfl": dict(fp=fp_nfl, pos=lambda r: pos_nfl(r[1]), cols=["d", "opp", "fp", "cmp", "py", "ptd", "car", "ry", "rtd", "rec", "rcy", "rctd", "tgt"],
                stat=lambda r: [r[2], r[3], r[4], r[5], r[6], r[7], r[8], r[9], r[10], r[11]],
                use=lambda r, p: n(r[2]) if p == "QB" else n(r[5]) + n(r[11]), keep=99, min_g=1),
    "nba": dict(fp=fp_nba, pos=lambda r: pos_nba(r[1]), cols=["d", "opp", "fp", "min", "pts", "reb", "ast", "tpm", "stl", "blk"],
                stat=lambda r: [r[2], r[3], r[4], r[5], r[6], r[7], r[8]],
                use=lambda r, p: n(r[2]), keep=99, min_g=3),
    "mlb": dict(fp=fp_mlb, pos=pos_mlb, cols=["d", "opp", "fp", "ab", "h", "r", "rbi", "hr", "bb", "k", "outs", "pk", "er", "ha"],
                stat=lambda r: [r[2], r[3], r[4], r[5], r[6], r[7], r[8], r[9], r[10], r[11], r[12]],
                use=lambda r, p: n(r[9]) if p == "SP" else n(r[2]), keep=15, min_g=20),
}

# ESPN team ids (stable); the live team list replaces these whenever ESPN is reachable
FALLBACK = {
    "nba": dict(zip(map(str, range(1, 31)), "ATL BOS NO CHI CLE DAL DEN DET GS HOU IND LAC LAL MIA MIL MIN BKN NY ORL PHI PHX POR SAC SA OKC UTAH WSH TOR MEM CHA".split())),
    "mlb": dict(zip(map(str, range(1, 31)), "BAL BOS LAA CHW CLE DET KC MIL MIN NYY ATH SEA TEX TOR ATL CHC CIN HOU LAD WSH NYM PHI PIT STL SD SF COL MIA ARI TB".split())),
}

def teams_for(lg, old):
    """teamId -> abbreviation: ESPN's team list (Actions can reach ESPN), else the old file, else injuries.json."""
    out = dict(FALLBACK.get(lg, {})); out.update(old or {})
    try:
        req = urllib.request.Request(f"{API}{PATHS[lg]}/teams", headers={"User-Agent": "Mozilla/5.0 GameCenter"})
        with urllib.request.urlopen(req, timeout=20) as r: js = json.load(r)
        for t in js["sports"][0]["leagues"][0]["teams"]:
            t = t["team"]; out[str(t["id"])] = t.get("abbreviation") or out.get(str(t["id"]), "")
    except Exception as ex:
        log(lg, "team list not reachable, keeping saved abbreviations:", repr(ex)[:80])
    inj = (jload(os.path.join(D, "injuries.json"), {}) or {}).get(lg) or {}
    for p in (inj.get("players") or {}).values():
        if p.get("teamId") and p.get("team") and str(p["teamId"]) not in out: out[str(p["teamId"])] = p["team"]
    return out

def season_games(lg, games):
    if lg == "mlb":
        s0 = f"{NOW.year if NOW.month >= 3 else NOW.year - 1}0315"
    elif lg == "nba":
        s0 = f"{NOW.year if NOW.month >= 8 else NOW.year - 1}1015"
    else:
        s0 = f"{NOW.year if NOW.month >= 3 else NOW.year - 1}0901"
    gs = {k: g for k, g in games.items() if g.get("d", "") >= s0}
    if lg == "mlb" and not gs: gs = games          # winter: show last season
    return gs

def traded(lg, P, names):
    """{player id: new team id}. Jan 1 2027: a box score keeps a man on his old team until he plays for the new one (Anthony Davis read
    Washington after the trade to Golden State). The injury list knows first: its only entry for that name is on another team and newer
    than his last game. Football needs the same position too (two Justin Jeffersons). Same rule as the Streak Board and War Room."""
    feed, box, out = {}, {}, {}
    for v in (((jload(os.path.join(D, "injuries.json"), {}) or {}).get(lg) or {}).get("players") or {}).values(): feed.setdefault(v.get("name"), []).append(v)
    for aid in P: box.setdefault(names.get(aid), []).append(aid)
    for name, f in feed.items():
        q = box.get(name) or []
        if len(f) != 1 or len(q) != 1: continue
        v, e = f[0], P[q[0]]; last = dt.datetime.strptime(e["d"], "%Y%m%d").replace(hour=12, tzinfo=dt.timezone.utc).timestamp()
        if v.get("teamId") and str(v["teamId"]) != e["t"] and (v.get("since") or 0) > last and (lg != "nfl" or pos_nfl(v.get("pos")) == e["p"]): out[q[0]] = str(v["teamId"])
    return out

def build(lg):
    cache = jload(os.path.join(D, f"{lg}_box_cache.json"), {}) or {}
    games = season_games(lg, cache.get("games") or {}); names = cache.get("names") or {}
    if not games: log(lg, "no games in the box cache, file left as it was"); return
    c = CFG[lg]; outp = os.path.join(D, f"fantasy_{lg}.json"); old = jload(outp, {}) or {}
    P = {}                                   # aid -> dict
    allowed = {}                             # (oppTeamId, pos) -> [sum per game list]
    for gid, g in sorted(games.items(), key=lambda kv: kv[1].get("d", "")):
        d = g.get("d", ""); md = int(d[4:8]) if len(d) == 8 else 0
        t = g.get("t") or {}
        for tid, side in t.items():
            opp = str(side.get("opp") or "")
            pos_tot = {}
            for r in side.get("p") or []:
                p = c["pos"](r)
                if not p: continue
                fp = c["fp"](r)
                e = P.setdefault(r[0], {"t": tid, "p": p, "G": [], "U": [], "d": d})
                if d >= e["d"]: e["t"], e["d"] = tid, d
                if lg == "mlb" and p == "SP": e["p"] = "SP"
                e["G"].append([md, opp, r1(fp)] + [r1(n(x)) if isinstance(x, float) and x % 1 else int(n(x)) for x in c["stat"](r)])
                e["U"].append(c["use"](r, p))
                pos_tot[p] = pos_tot.get(p, 0.0) + fp
            for p, v in pos_tot.items(): allowed.setdefault((opp, p), []).append(v)
    for aid, t in traded(lg, P, names).items(): log(lg, "moved:", names.get(aid), P[aid]["t"], "->", t); P[aid]["t"] = t
    players = {}
    for aid, e in P.items():
        G = e["G"]
        if len(G) < c["min_g"]: continue
        fps = [x[2] for x in G]; U = e["U"]
        avg = lambda a: r1(sum(a) / len(a)) if a else 0
        players[aid] = {"n": names.get(aid, ""), "t": e["t"], "p": e["p"], "g": len(G), "avg": avg(fps), "l3": avg(fps[-3:]), "l5": avg(fps[-5:]),
                        "u": avg(U), "u3": avg(U[-3:]), "G": G[-c["keep"]:]}
    # defense vs position in fantasy points
    pos_set = sorted({p for (_, p) in allowed})
    dvp, lgavg = {}, {}
    for p in pos_set:
        rows = [(tid, sum(v) / len(v)) for (tid, pp), v in allowed.items() if pp == p and tid and len(v) >= 2]
        if not rows: continue
        lgavg[p] = r1(sum(v for _, v in rows) / len(rows))
        for rank, (tid, v) in enumerate(sorted(rows, key=lambda x: x[1]), 1):
            dvp.setdefault(tid, {})[p] = [r1(v), rank]
    out = {"updated": NOW.isoformat(timespec="seconds"), "league": lg, "cols": c["cols"], "nteams": len(dvp),
           "scoring": {"nfl": "Half-PPR (no INT/fumbles in the box data)", "nba": "Pts + 1.2 Reb + 1.5 Ast + 3 Stl + 3 Blk + 0.5 3PM",
                       "mlb": "Hitters R+H+3·HR+RBI+BB−K · SP 1/out + K − 2·ER − H"}[lg],
           "teams": teams_for(lg, old.get("teams")), "players": players, "dvp": dvp, "lg": lgavg}
    jsave(outp, out)
    log(f"{lg}: {len(players)} players, dvp for {len(dvp)} teams, {os.path.getsize(outp)//1024} KB")

if __name__ == "__main__":
    bad = []
    for lg in ("nfl", "nba", "mlb"):
        try: build(lg)
        except Exception as ex: bad.append(lg); log(lg, "FAILED", repr(ex))
    if bad: sys.exit(1)
