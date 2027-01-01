"""Nightly extras for the dashboard (runs in GitHub Actions, workflow "Season Sim & Ratings").

    python3 -I scripts/season_sim.py <repo_root> [--offline <dir with cached sources>]

Writes (each step independent; a failure keeps that step's existing file):
  data/season_sim.json   remaining-season Monte Carlo (10,000 runs) from your model ratings
                         NFL: playoff / division / #1 seed odds   NBA: top-6 / play-in / #1 seed odds
                         College BB: conference regular-season title odds (ties count as a share)
  data/nfl_whatif.json   schedule, results, ratings and win chances for the what-if simulator (whatif.js)
  data/cbb_bracket.json  NCAA tournament odds by round. Until the real field is out it uses a
                         projected 64-team field (best team per conference + best at-large by rating,
                         S-curve seeding). Drop data/cbb_bracket_field.json (64 rows: region, seed, id)
                         in March to use the real bracket.
  data/ratings_hist.json daily power-rating history per team (backfilled from git history first run)
Statistical model output only, not betting advice.
"""
import sys, os, json, math, subprocess, datetime as dt, urllib.request, io
import numpy as np, pandas as pd

ROOT = sys.argv[1]
OFF = sys.argv[sys.argv.index("--offline") + 1] if "--offline" in sys.argv else None
D = os.path.join(ROOT, "data")
N_SIM = 10000
RNG = np.random.default_rng(20261201)
NOW = dt.datetime.now(dt.timezone(dt.timedelta(hours=-6)))
LOG = []
def log(*a): LOG.append(" ".join(str(x) for x in a)); print(*a, flush=True)
def jload(p, default=None):
    try: return json.load(open(p, encoding="utf-8"))
    except Exception: return default
def jsave(p, obj):
    tmp = p + ".tmp"; json.dump(obj, open(tmp, "w", encoding="utf-8"), separators=(",", ":")); os.replace(tmp, p)
def fetch(url, name):
    if OFF: return open(os.path.join(OFF, name), "rb").read()
    req = urllib.request.Request(url, headers={"User-Agent": "kfarris85-dashboard"})
    return urllib.request.urlopen(req, timeout=60).read()

# ----------------------------------------------------------------- NFL
NFL_DIV = {"AFC East": "BUF MIA NE NYJ", "AFC North": "BAL CIN CLE PIT", "AFC South": "HOU IND JAX TEN", "AFC West": "DEN KC LAC LV",
           "NFC East": "DAL NYG PHI WAS", "NFC North": "CHI DET GB MIN", "NFC South": "ATL CAR NO TB", "NFC West": "ARI LA SEA SF"}
NFL_HFA, NFL_SD = 2.1, 13.0

NFL_RUNS, _NFL = 100000, {}
STAKES = ((30, "Very high"), (15, "High"), (5, "Medium"), (0, "Low"))     # biggest swing, in points, of any team's odds

def nfl_runs(before=None, ratings=None):
    """100,000 seasons from the NFL ratings, seeded with the league's real tiebreakers (nfl_tiebreak.py, Dec 27 2026).
    The season odds and Who to root for read the same runs, so they always agree.
    before = N forgets every result from week N on (ratings = the ones to use), for the "change this week" column."""
    if before is None and _NFL: return _NFL
    sys.path.insert(0, os.path.join(os.path.abspath(ROOT), "scripts")); import nfl_tiebreak as tb
    n = NFL_RUNS if tb.FAST else 2000
    if not tb.FAST: log("numba is missing: only", n, "NFL runs")
    rng = np.random.default_rng(20261222)
    R = jload(os.path.join(D, "nfl_ranks.json"))["teams"]
    G = _NFL["G"].copy() if _NFL else pd.read_csv(io.BytesIO(fetch("https://github.com/nflverse/nflverse-data/releases/download/schedules/games.csv", "games.csv")))
    season = int(G[G.game_type == "REG"].season.max()); G = G[G.season == season].copy()
    if before is not None: G.loc[G.week >= before, ["home_score", "away_score"]] = np.nan
    g = G[G.game_type == "REG"].reset_index(drop=True); post = G[(G.game_type != "REG") & G.home_score.notna()]
    teams = sorted(R.keys()); ix = {t: i for i, t in enumerate(teams)}; dn = list(NFL_DIV)
    dv = {t: i for i, d in enumerate(dn) for t in NFL_DIV[d].split()}
    assert set(dv) == set(teams), "NFL team list changed"
    div = np.array([dv[t] for t in teams])
    rat = np.array([(ratings or {}).get(t, R[t]["rating"]) for t in teams], float)
    H = np.array([ix[t] for t in g.home_team]); A = np.array([ix[t] for t in g.away_team])
    todo = g.home_score.isna().values; L = np.flatnonzero(todo)
    mu = rat[H] - rat[A] + np.where(g.location.values == "Neutral", 0, NFL_HFA)
    p = 0.5 * (1 + np.vectorize(math.erf)(mu / NFL_SD / math.sqrt(2)))
    diff = (g.home_score - g.away_score).values; fixed = np.where(diff > 0, 1., np.where(diff < 0, 0., .5))
    hw = rng.random((n, len(L)), dtype=np.float32) < p[L]
    M = {k: np.zeros((n, len(teams)), bool) for k in ("playoff", "divWin", "seed1")}; wins = np.zeros(len(teams))
    known = tb.known_results(post, ix); reach = np.zeros((n, len(teams)), np.int8)
    wins = np.zeros(len(teams))
    for c0 in range(0, n, 10000):
        h = hw[c0:c0 + 10000]; res = np.tile(fixed, (len(h), 1)); res[:, L] = h
        sd = tb.seeds(H, A, res, div, div // 4, 3, 20261222 + c0); rows = c0 + np.arange(len(h))
        reach[c0:c0 + 10000] = tb.playoffs(sd, rat, NFL_HFA, NFL_SD, known, 5 + c0)
        for c in range(2):
            M["seed1"][rows, sd[:, c, 0]] = True
            for k in range(7):
                M["playoff"][rows, sd[:, c, k]] = True
                if k < 4: M["divWin"][rows, sd[:, c, k]] = True
        t = res.sum(axis=0); np.add.at(wins, H, t); np.add.at(wins, A, len(h) - t)
    assert (M["playoff"].sum(axis=1) == 14).all() and (M["divWin"].sum(axis=1) == 8).all()
    assert all((reach >= q).sum(axis=1).min() == (reach >= q).sum(axis=1).max() == m for q, m in ((1, 14), (2, 8), (3, 4), (4, 2), (5, 1)))
    w0 = np.zeros(len(teams)); dn_ = ~todo
    np.add.at(w0, H[dn_], fixed[dn_]); np.add.at(w0, A[dn_], 1 - fixed[dn_])
    X = dict(G=G, reach=reach, n=n, season=season, teams=teams, div={t: dn[dv[t]] for t in teams}, R=R, left=g.iloc[L].reset_index(drop=True), p=p[L], hw=hw, M=M, wins=wins / n, w0=w0)
    if before is None: _NFL.update(X)
    return X

NFL_NOTE = "Ratings = your NFL model power rating; home field 2.1; game SD 13. Ties use the NFL's tiebreakers through strength of schedule."

PATH = (("divRd", 2), ("confGm", 3), ("sb", 4), ("title", 5))     # odds to reach each round, then to win the Super Bowl

def nfl_path(X): return {t: dict(playoff=round(100 * float(X["M"]["playoff"][:, i].mean()), 1), **{k: round(100 * float((X["reach"][:, i] >= q).mean()), 1) for k, q in PATH}) for i, t in enumerate(X["teams"])}

def nfl_week_start(X):
    """odds as they stood before this week's games (last week's, until this week has a final), with that day's ratings"""
    G = X["G"]; done = G[G.home_score.notna()]
    if not len(done): return None
    wk = int(done.week.max()); day = str(G[G.week == wk].gameday.min())
    h = (jload(os.path.join(D, "ratings_hist.json"), {}) or {}).get("nfl") or {}
    r = {t: [x for x in v if x[0] <= day][-1][1] for t, v in h.items() if any(x[0] <= day for x in v)}
    if wk < 2 or len(r) != 32: return None
    return dict(week=wk, teams=nfl_path(nfl_runs(before=wk, ratings=r)))

def sim_nfl():
    X = nfl_runs(); M = X["M"]; now = nfl_path(X); was = None
    try: was = nfl_week_start(X)
    except Exception as e: log("nfl change this week skipped:", repr(e))
    res = [dict(team=t, div=X["div"][t], rating=X["R"][t]["rating"], w=float(X["w0"][i]), wins=round(float(X["wins"][i]), 1),
                **{k: round(100 * float(M[k][:, i].mean()), 1) for k in M if k != "playoff"}, **now[t], **({"chg": {k: round(now[t][k] - was["teams"][t][k], 1) for k in now[t]}} if was else {})) for i, t in enumerate(X["teams"])]
    return dict(season=X["season"], chgWeek=was and was["week"], gamesLeft=int(len(X["left"])), runs=X["n"], teams=sorted(res, key=lambda x: (-x["playoff"], -x["wins"])), note=NFL_NOTE)

def nfl_root():
    """Who to root for (Dec 22 2026): how much each game left in the next unplayed week moves every team's playoff, division
    and #1-seed odds: the odds in the runs where the home team wins vs the runs where the away team wins.
    stakes (Dec 27 2026) = the tag on the game cards, from the biggest single swing for any team (STAKES above)."""
    X = nfl_runs(); n, M, teams, left, hw = X["n"], X["M"], X["teams"], X["left"], X["hw"]
    if not len(left): return dict(week=None, games=[], base={})
    base = {t: {k: round(100 * float(M[k][:, i].mean()), 1) for k in M} for i, t in enumerate(teams)}
    wk = int(left.week.min()); out = []
    for j in np.flatnonzero(left.week.values == wk):
        x = left.iloc[j]; y = hw[:, j]; nh, na = int(y.sum()), int((~y).sum())
        if min(nh, na) < 500: continue
        fx = {}
        for k in M:
            a, b = M[k][y].mean(axis=0), M[k][~y].mean(axis=0)
            se = np.sqrt(a * (1 - a) / nh + b * (1 - b) / na)
            for i, t in enumerate(teams):
                if abs(a[i] - b[i]) >= max(0.01, 4 * se[i]): fx.setdefault(t, {})[k] = [round(100 * float(a[i]), 1), round(100 * float(b[i]), 1)]
        big = max((abs(v[0] - v[1]) for m in fx.values() for v in m.values()), default=0)
        out.append(dict(id=str(int(x.espn)) if pd.notna(x.espn) else None, date=str(x.gameday), time=str(x.gametime), home=x.home_team, away=x.away_team, pHome=round(100 * float(X["p"][j]), 1),
                        stakes=next(l for c, l in STAKES if big >= c), swing=round(big, 1), fx=fx))
    return dict(week=wk, games=out, base=base, runs=n, note="Odds if the home team wins, then if the away team wins. Ties in the standings use the NFL's tiebreakers.")

def nfl_whatif():
    """data/nfl_whatif.json for the what-if simulator (whatif.js): this season's schedule, results, ratings and win chances (Dec 27 2026)"""
    from zoneinfo import ZoneInfo
    X = nfl_runs(); teams = X["teams"]; ix = {t: i for i, t in enumerate(teams)}; dn = list(NFL_DIV); G = X["G"]; g = G[G.game_type == "REG"]
    post = G[(G.game_type != "REG") & G.home_score.notna()]; out = []
    for x in g.itertuples():
        h, a = ix[x.home_team], ix[x.away_team]; mu = X["R"][x.home_team]["rating"] - X["R"][x.away_team]["rating"] + (0 if x.location == "Neutral" else NFL_HFA)
        d = x.home_score - x.away_score; et = str(x.gametime) if ":" in str(x.gametime) else "13:00"
        out.append(dict(id=str(int(x.espn)) if pd.notna(x.espn) else str(x.game_id), w=int(x.week), d=str(x.gameday), t=dt.datetime.fromisoformat(f"{x.gameday}T{et}").replace(tzinfo=ZoneInfo("America/New_York")).isoformat(),
                        h=h, a=a, r=None if pd.isna(d) else 1 if d > 0 else 0 if d < 0 else .5, p=round(0.5 * (1 + math.erf(mu / NFL_SD / math.sqrt(2))), 4)))
    known = [[ix[h], ix[a]] if x > y else [ix[a], ix[h]] for h, a, x, y in zip(post.home_team, post.away_team, post.home_score, post.away_score)]
    return dict(season=X["season"], updated=NOW.isoformat(timespec="seconds"), teams=teams, div=[dn.index(X["div"][t]) for t in teams], rat=[X["R"][t]["rating"] for t in teams], hfa=NFL_HFA, sd=NFL_SD, games=out, known=known)

# ----------------------------------------------------------------- NBA
def catch_up(s, path, q=""):
    """Jan 1 2027: the schedule file posts last night's finals hours after this job runs, so the last three days' finals come from ESPN.
    Canceled games are dropped (they were being played out in the sims)."""
    s = s[~s.status_type_description.isin(["Canceled", "Forfeit"])].copy(); gid = s.game_id.astype(str); n = 0
    for back in (2, 1, 0):
        d = NOW.date() - dt.timedelta(back)
        try: ev = json.loads(fetch(f"https://site.api.espn.com/apis/site/v2/sports/{path}/scoreboard?limit=400&{q}&dates={d:%Y%m%d}", f"{path.split('/')[-1]}_{d:%Y%m%d}.json")).get("events") or []
        except Exception as e: log("  finals for", d, "not read:", e); continue
        for e in ev:
            c = e["competitions"][0]
            if not c["status"]["type"].get("completed"): continue
            i = s.index[(gid == str(e["id"])) & ~s.status_type_completed.astype(bool)]
            if not len(i): continue
            pts = {str(x["team"]["id"]): float(x.get("score") or 0) for x in c["competitors"]}
            h, a = str(s.at[i[0], "home_id"]), str(s.at[i[0], "away_id"])
            if h not in pts or a not in pts or pts[h] == pts[a]: continue
            s.loc[i, ["home_score", "away_score"]] = [pts[h], pts[a]]; s.loc[i, "status_type_completed"] = True; n += 1
    log(f"  {path.split('/')[-1]}: {n} finals added from ESPN"); return s

NBA_EAST = set("ATL BOS BKN CHA CHI CLE DET IND MIA MIL NY ORL PHI TOR WSH".split())
NBA_HCA, NBA_SD = 2.1, 12.5

def sim_nba():
    R = jload(os.path.join(D, "nba_ranks.json"))["teams"]
    url = "https://raw.githubusercontent.com/sportsdataverse/hoopR-nba-data/main/nba/schedules/parquet/nba_schedule_{y}.parquet"
    y = NOW.year + (1 if NOW.month >= 8 else 0)
    s = pd.read_parquet(io.BytesIO(fetch(url.format(y=y), f"nba_schedule_{y}.parquet")))
    s = catch_up(s[s.season_type == 2], "basketball/nba")
    day = s.game_date.astype(str); one = day.map(day.value_counts()) == 1      # the Cup final (the only game on its date, Dec 9-20) isn't in the standings
    s = s[~(one & (day.str[5:7] == "12") & day.str[8:10].astype(int).between(9, 20))]
    teams = sorted(R.keys()); ix = {t: i for i, t in enumerate(teams)}
    s = s[s.home_abbreviation.isin(ix) & s.away_abbreviation.isin(ix)]
    done = s[s.status_type_completed.astype(bool)]; left = s[~s.status_type_completed.astype(bool)]
    w0 = np.zeros(len(teams)); l0 = np.zeros(len(teams))
    for r in done.itertuples():
        h, a = ix[r.home_abbreviation], ix[r.away_abbreviation]
        if float(r.home_score) > float(r.away_score): w0[h] += 1; l0[a] += 1
        else: w0[a] += 1; l0[h] += 1
    rat = np.array([R[t]["power"] for t in teams], float)
    H = np.array([ix[t] for t in left.home_abbreviation]); A = np.array([ix[t] for t in left.away_abbreviation])
    neu = left.neutral_site.astype(bool).values
    mu = rat[H] - rat[A] + np.where(neu, 0, NBA_HCA)
    p_home = 0.5 * (1 + np.vectorize(math.erf)(mu / NBA_SD / math.sqrt(2)))
    W = np.tile(w0, (N_SIM, 1))
    for c0 in range(0, len(left), 200):
        sl = slice(c0, c0 + 200); hw = RNG.random((N_SIM, len(H[sl]))) < p_home[sl]
        np.add.at(W.T, H[sl], hw.T); np.add.at(W.T, A[sl], (~hw).T)
    W = W + RNG.random(W.shape) * 1e-3
    res = []
    stats = {t: dict(top6=0, playin=0, seed1=0) for t in teams}
    for east in (True, False):
        ci = np.array([ix[t] for t in teams if (t in NBA_EAST) == east])
        order = np.argsort(-W[:, ci], axis=1)
        for pos in range(10):
            cnt = np.bincount(order[:, pos], minlength=len(ci))
            for j, c in enumerate(ci):
                t = teams[c]
                if pos < 6: stats[t]["top6"] += cnt[j]
                else: stats[t]["playin"] += cnt[j]
                if pos == 0: stats[t]["seed1"] += cnt[j]
    meanW = W.mean(axis=0)
    for t in teams:
        i = ix[t]; st = stats[t]
        res.append(dict(team=t, conf="East" if t in NBA_EAST else "West", rating=R[t]["power"], w=int(w0[i]), l=int(l0[i]),
                        wins=round(float(meanW[i]), 1), top6=round(100 * st["top6"] / N_SIM, 1), playin=round(100 * st["playin"] / N_SIM, 1),
                        seed1=round(100 * st["seed1"] / N_SIM, 1)))
    return dict(season=f"{y-1}-{str(y)[2:]}", gamesLeft=int(len(left)), teams=sorted(res, key=lambda x: (x["conf"], -x["wins"])),
                note="Ratings = your NBA model season power; home court 2.1; game SD 12.5. Ties broken at random. Injuries/rest not projected.")

# ----------------------------------------------------------------- College basketball
CBB_SD, CBB_NEW = 10.7, -20.0
cbb_hca = lambda d: {10: 4.4, 11: 4.4, 12: 3.4}.get(int(str(d)[5:7]), 2.9)      # Dec 31 2026: by month, as in next_models.cbb_home

def cbb_schedule():
    y = NOW.year + (1 if NOW.month >= 8 else 0)
    url = f"https://raw.githubusercontent.com/sportsdataverse/hoopR-mbb-data/main/mbb/schedules/parquet/mbb_schedule_{y}.parquet"
    s = pd.read_parquet(io.BytesIO(fetch(url, f"mbb_schedule_{y}.parquet")))
    return y, catch_up(s[s.season_type == 2], "basketball/mens-college-basketball", "groups=50")

def sim_cbb():
    R = jload(os.path.join(D, "cbb_ranks.json"))["teams"]
    y, s = cbb_schedule()
    s["home_id"] = s.home_id.astype(str); s["away_id"] = s.away_id.astype(str)
    conf = s[s.conference_competition.astype(bool) & s.groups_short_name.notna()]
    name = {}
    for r in conf.itertuples(): name[r.home_id] = r.home_short_display_name or r.home_abbreviation; name[r.away_id] = r.away_short_display_name or r.away_abbreviation
    team_conf = {}
    for r in conf.itertuples(): team_conf[r.home_id] = r.groups_short_name; team_conf[r.away_id] = r.groups_short_name
    rating = lambda t: R[t]["rating"] if t in R else CBB_NEW
    out = []
    for cname, cg in conf.groupby("groups_short_name"):
        teams = sorted(set(cg.home_id) | set(cg.away_id)); ix = {t: i for i, t in enumerate(teams)}
        done = cg[cg.status_type_completed.astype(bool)]; left = cg[~cg.status_type_completed.astype(bool)]
        w0 = np.zeros(len(teams)); l0 = np.zeros(len(teams))
        for r in done.itertuples():
            h, a = ix[r.home_id], ix[r.away_id]
            if float(r.home_score) > float(r.away_score): w0[h] += 1; l0[a] += 1
            else: w0[a] += 1; l0[h] += 1
        W = np.tile(w0, (N_SIM, 1))
        if len(left):
            H = np.array([ix[t] for t in left.home_id]); A = np.array([ix[t] for t in left.away_id])
            mu = np.array([rating(h) - rating(a) for h, a in zip(left.home_id, left.away_id)]) + np.where(left.neutral_site.astype(bool).values, 0, [cbb_hca(d) for d in left.game_date])
            p = 0.5 * (1 + np.vectorize(math.erf)(mu / CBB_SD / math.sqrt(2)))
            hw = RNG.random((N_SIM, len(left))) < p
            np.add.at(W.T, H, hw.T); np.add.at(W.T, A, (~hw).T)
        best = W.max(axis=1, keepdims=True); tied = (W == best)
        share = (tied / tied.sum(axis=1, keepdims=True)).mean(axis=0)   # co-champions split the title
        outright = ((W == best) & (tied.sum(axis=1, keepdims=True) == 1)).mean(axis=0)
        anyt = tied.mean(axis=0)
        ng = cg.groupby("home_id").size().add(cg.groupby("away_id").size(), fill_value=0)
        for t in teams:
            i = ix[t]
            out.append(dict(id=t, team=name.get(t, t), conf=cname, rating=round(rating(t), 1), cw=int(w0[i]), cl=int(l0[i]),
                            confGames=int(ng.get(t, 0)), projW=round(float(W[:, i].mean()), 1), title=round(100 * float(anyt[i]), 1),
                            outright=round(100 * float(outright[i]), 1), share=round(100 * float(share[i]), 1)))
    df = pd.DataFrame(out)
    confs = []
    for cname, x in df.groupby("conf"):
        x = x.sort_values(["title", "projW"], ascending=False)
        confs.append(dict(conf=cname, teams=x.to_dict("records")))
    confs.sort(key=lambda c: -max(t["rating"] for t in c["teams"]))
    d1 = sorted({t["id"] for t in out})      # Dec 24 2026: every team with a conference schedule = Division 1; the site and the picks drop other games
    if len(d1) > 300: jsave(os.path.join(D, "cbb_d1.json"), dict(updated=NOW.isoformat(timespec="seconds"), teams=d1))
    return dict(season=f"{y-1}-{str(y)[2:]}", conferences=confs,
                note="Conference regular-season title odds (any share of first place; outright shown separately). Ratings = your model's net rating; home court 3.4 points in December, 2.9 from January; game SD 10.7.")

def finals(path, ids, d0, d1, q):
    """Jan 1 2027: finished games between teams in a bracket, {frozenset of two ids: {"win": id, id: score}}. ESPN takes one date per request."""
    out, ids, d = {}, set(map(str, ids)), d0
    while d <= min(d1, NOW.date()):
        for e in json.loads(fetch(f"https://site.api.espn.com/apis/site/v2/sports/{path}/scoreboard?limit=400&{q}&dates={d:%Y%m%d}", f"{path.split('/')[-1]}_{d:%Y%m%d}.json")).get("events") or []:
            c = e["competitions"][0]; k = [(str(x["team"]["id"]), x) for x in c["competitors"]]
            w = next((i for i, x in k if x.get("winner")), None)
            if c["status"]["type"].get("completed") and w and {i for i, _ in k} <= ids: out[frozenset(i for i, _ in k)] = dict({i: int(x.get("score") or 0) for i, x in k}, win=w)
        d += dt.timedelta(1)
    return out

def bracket_cbb(sim):
    R = jload(os.path.join(D, "cbb_ranks.json"))["teams"]
    field = jload(os.path.join(D, "cbb_bracket_field.json"))
    projected = not (field and len(field.get("teams", [])) == 64)
    regions = ["East", "West", "South", "Midwest"]
    if projected:
        auto = []
        for c in sim["conferences"]:
            top = max(c["teams"], key=lambda t: (t["title"], t["rating"]))
            if top["id"] in R: auto.append(top["id"])
        auto = sorted(set(auto), key=lambda t: -R[t]["rating"])
        pool = sorted([t for t in R if t not in auto], key=lambda t: -R[t]["rating"])
        # 64-team field: auto bids, then at-larges by rating (the weakest auto bids fill the 16 line, like the real bracket)
        n_at = 64 - len(auto); at = pool[:max(n_at, 0)]
        chosen = sorted(set(auto[:64]) | set(at), key=lambda t: -R[t]["rating"])[:64]
        teams = []
        for k, t in enumerate(chosen):
            seed = k // 4 + 1; rk = k % 4; reg = regions[rk] if seed % 2 == 1 else regions[3 - rk]   # S-curve snake
            teams.append(dict(id=t, seed=seed, region=reg))
    else:
        teams = field["teams"]
    order = [1, 16, 8, 9, 5, 12, 4, 13, 6, 11, 3, 14, 7, 10, 2, 15]
    slots = []
    for reg in regions:
        by = {t["seed"]: t for t in teams if t["region"] == reg}
        slots += [by[s] for s in order]
    ids = [t["id"] for t in slots]; rat = np.array([R.get(t, {"rating": CBB_NEW})["rating"] for t in ids], float)
    R0 = {} if projected else finals("basketball/mens-college-basketball", ids, dt.date(NOW.year, 3, 15), dt.date(NOW.year, 4, 12), "groups=100")   # real results so far
    at_ = {t: i for i, t in enumerate(ids)}; real = {(at_[x], at_[y]): at_[v["win"]] for k, v in R0.items() for x in k for y in k if x != y}
    alive = np.tile(np.arange(64), (N_SIM, 1)); reach = np.zeros((6, 64))
    for rnd in range(6):
        a, b = alive[:, 0::2], alive[:, 1::2]
        p = 0.5 * (1 + np.vectorize(math.erf)((rat[a] - rat[b]) / CBB_SD / math.sqrt(2)))
        for (x, y), w in real.items(): p = np.where((a == x) & (b == y), float(w == x), p)
        win = np.where(RNG.random(p.shape) < p, a, b)
        for r in range(win.shape[1]): reach[rnd] += np.bincount(win[:, r], minlength=64)
        alive = win
    reach /= N_SIM
    # model bracket: higher-rated team advances each game
    pick = list(range(64)); rounds, through = [], []
    for rnd in range(6):
        nxt = [pick[i] if rat[pick[i]] >= rat[pick[i + 1]] else pick[i + 1] for i in range(0, len(pick), 2)]
        rounds.append([ids[i] for i in nxt])
        pick = [real.get((pick[i], pick[i + 1]), nxt[i // 2]) for i in range(0, len(pick), 2)]      # a finished game sends the real winner on
        through.append([ids[i] for i in pick])
    name = {}
    for c in sim["conferences"]:
        for t in c["teams"]: name[t["id"]] = t["team"]
    rows = [dict(id=ids[i], team=name.get(ids[i], R.get(ids[i], {}).get("team", ids[i])), seed=slots[i]["seed"], region=slots[i]["region"],
                 rating=round(float(rat[i]), 1), r32=round(100 * reach[0, i], 1), s16=round(100 * reach[1, i], 1), e8=round(100 * reach[2, i], 1),
                 f4=round(100 * reach[3, i], 1), final=round(100 * reach[4, i], 1), champ=round(100 * reach[5, i], 1)) for i in range(64)]
    return dict(projected=projected, regions=regions, slots=ids, teams=rows, modelPicks=rounds, through=through, results=[dict(v) for v in R0.values()],
                note=("Projected field: best team per conference by title odds + best at-larges by rating, S-curve seeded (no First Four). "
                      "Replaced by the real bracket once data/cbb_bracket_field.json is added." if projected else "Official field.") +
                     " Neutral courts, game SD 10.7. Statistical estimate, not betting advice.")

# ----------------------------------------------------------------- College Football Playoff (12 teams)
CFB_SD, CFB_HFA = 15.25, 3.5   # Dec 13 2026: match the live NCAA model (params.json sigma 15.25, hfa_fbs 3.5 since Dec 1)

def cfp_bracket():
    """12-team CFP: seeds 1-4 get byes; first round 5v12, 6v11, 7v10, 8v9 at the higher seed (home edge);
    quarterfinals 1 v 8/9, 2 v 7/10, 3 v 6/11, 4 v 5/12; semis and final neutral.
    Projected field = top 12 by your rating until data/cfp_bracket_field.json (12 rows: seed, id) is added."""
    R = jload(os.path.join(D, "cfb_ranks.json"))["teams"]
    field = jload(os.path.join(D, "cfp_bracket_field.json"))
    projected = not (field and len(field.get("teams", [])) == 12)
    if projected:
        top = sorted(R, key=lambda t: -R[t]["rating"])[:12]
        seeds = {k + 1: t for k, t in enumerate(top)}
    else:
        seeds = {int(x["seed"]): str(x["id"]) for x in field["teams"]}
    rat = {s_: R.get(t, {"rating": 0.0})["rating"] for s_, t in seeds.items()}
    done = {}      # Jan 1 2027: finished games count as played (until then the odds kept giving knocked-out teams a chance)
    if not projected:
        y = NOW.year if NOW.month >= 7 else NOW.year - 1; num = {t: s_ for s_, t in seeds.items()}
        for k, v in finals("football/college-football", seeds.values(), dt.date(y, 12, 15), dt.date(y + 1, 1, 31), "groups=80").items(): done[frozenset(num[t] for t in k)] = num[v["win"]]
    def p_win(a, b, home_a=False):
        if frozenset((a, b)) in done: return float(done[frozenset((a, b))] == a)
        mu = rat[a] - rat[b] + (CFB_HFA if home_a else 0.0)
        return 0.5 * (1 + math.erf(mu / CFB_SD / math.sqrt(2)))
    reach = {s_: [0, 0, 0, 0] for s_ in seeds}   # QF, SF, final, title
    for _ in range(N_SIM):
        fr = {}
        for hi, lo in ((5, 12), (6, 11), (7, 10), (8, 9)):
            fr[hi] = hi if RNG.random() < p_win(hi, lo, True) else lo
        qf = [(1, fr[8]), (2, fr[7]), (3, fr[6]), (4, fr[5])]
        for a, b in qf: reach[a][0] += 1; reach[b][0] += 1
        sf = [a if RNG.random() < p_win(a, b) else b for a, b in qf]
        for x in sf: reach[x][1] += 1
        f1 = sf[0] if RNG.random() < p_win(sf[0], sf[3]) else sf[3]      # bracket: 1/8/9 side vs 4/5/12 side
        f2 = sf[1] if RNG.random() < p_win(sf[1], sf[2]) else sf[2]      # 2/7/10 side vs 3/6/11 side
        reach[f1][2] += 1; reach[f2][2] += 1
        reach[f1 if RNG.random() < p_win(f1, f2) else f2][3] += 1
    # model bracket: higher rating advances (first round with home edge)
    pk = lambda a, b, h=False: a if p_win(a, b, h) >= 0.5 else b
    fr = {hi: pk(hi, lo, True) for hi, lo in ((5, 12), (6, 11), (7, 10), (8, 9))}
    qf = [(1, fr[8]), (2, fr[7]), (3, fr[6]), (4, fr[5])]; sf = [pk(a, b) for a, b in qf]
    fin = [pk(sf[0], sf[3]), pk(sf[1], sf[2])]; champ = pk(*fin)
    rows = []
    for s_, t in sorted(seeds.items()):
        r = R.get(t, {})
        rows.append(dict(seed=s_, id=t, team=r.get("team", t), abbr=r.get("abbr", ""), rec=r.get("rec", ""), rating=r.get("rating"),
                         bye=s_ <= 4, qf=round(100 * reach[s_][0] / N_SIM, 1), sf=round(100 * reach[s_][1] / N_SIM, 1),
                         final=round(100 * reach[s_][2] / N_SIM, 1), champ=round(100 * reach[s_][3] / N_SIM, 1)))
    ids = lambda xs: [seeds[x] for x in xs]
    return dict(projected=projected, played=len(done), teams=rows, model=dict(firstRound=ids([fr[5], fr[6], fr[7], fr[8]]), quarterWin=ids(sf), final=ids(fin), champ=seeds[champ]),
                note=("Projected field: your model's top 12 by rating (the committee also guarantees the top 5 conference champions). "
                      "Replaced by the real bracket once data/cfp_bracket_field.json is added." if projected else "Official CFP field.") +
                     " First round at the higher seed (home edge 3.5), later rounds neutral, game SD 15.25." + (f" Includes {len(done)} finished playoff games." if done else "") + " Statistical estimate, not betting advice.")

# ----------------------------------------------------------------- ratings history
RANK_FILES = {"nfl": ("nfl_ranks.json", "rating", "power"), "nba": ("nba_ranks.json", "power", "rank"),
              "cfb": ("cfb_ranks.json", "rating", "rank"), "cbb": ("cbb_ranks.json", "rating", "rank")}

def snap(hist, lg, obj, day):
    f, rk, rnk = RANK_FILES[lg]; H = hist.setdefault(lg, {})
    for t, v in (obj.get("teams") or {}).items():
        if not isinstance(v, dict) or v.get(rk) is None: continue
        arr = H.setdefault(t, [])
        row = [day, round(float(v[rk]), 2), v.get(rnk)]
        if arr and arr[-1][0] == day: arr[-1] = row
        else: arr.append(row)

def ratings_history():
    p = os.path.join(D, "ratings_hist.json"); hist = jload(p, None)
    if hist is None:
        hist = {}
        for lg, (f, _, _) in RANK_FILES.items():   # one-time backfill from git history of the ranks files
            try:
                lines = subprocess.run(["git", "-C", ROOT, "log", "--format=%H %cI", "--", f"data/{f}"], capture_output=True, text=True, timeout=120).stdout.split("\n")
                for ln in reversed([x for x in lines if x.strip()]):
                    h, ts = ln.split()
                    try:
                        obj = json.loads(subprocess.run(["git", "-C", ROOT, "show", f"{h}:data/{f}"], capture_output=True, text=True, timeout=60).stdout)
                        snap(hist, lg, obj, ts[:10])
                    except Exception: pass
            except Exception as e: log("backfill", lg, e)
    day = NOW.strftime("%Y-%m-%d")
    for lg, (f, _, _) in RANK_FILES.items():
        obj = jload(os.path.join(D, f))
        if obj: snap(hist, lg, obj, day)
    for lg in [k for k, v in hist.items() if isinstance(v, dict)]:
        for t in hist[lg]: hist[lg][t] = sorted(hist[lg][t])[-200:]
    hist["updated"] = NOW.isoformat(timespec="seconds")
    jsave(p, hist); log("ratings history", {k: len(v) for k, v in hist.items() if isinstance(v, dict)})

# ----------------------------------------------------------------- main
if __name__ == "__main__":
    failed = []
    sim = jload(os.path.join(D, "season_sim.json"), {}) or {}
    for lg, fn in (("nfl", sim_nfl), ("nba", sim_nba), ("cbb", sim_cbb)):
        try: sim[lg] = fn(); log(lg, "sim ok")
        except Exception as e: failed.append(lg); log(lg, "sim FAILED (kept previous):", repr(e))
    try: sim["root"] = nfl_root(); log("root ok", len(sim["root"]["games"]))
    except Exception as e: failed.append("root"); sim.pop("root", None); log("root FAILED:", repr(e))   # old effects would be for games already played
    try: jsave(os.path.join(D, "nfl_whatif.json"), nfl_whatif()); log("what-if ok")
    except Exception as e: failed.append("whatif"); log("what-if FAILED:", repr(e))
    sim["updated"] = NOW.isoformat(timespec="seconds"); sim["runs"] = N_SIM
    jsave(os.path.join(D, "season_sim.json"), sim)
    try:
        if "cbb" in sim and "cbb" not in failed: jsave(os.path.join(D, "cbb_bracket.json"), dict(bracket_cbb(sim["cbb"]), updated=sim["updated"]))
        log("bracket ok")
    except Exception as e: failed.append("bracket"); log("bracket FAILED:", repr(e))
    try: jsave(os.path.join(D, "cfp_bracket.json"), dict(cfp_bracket(), updated=NOW.isoformat(timespec="seconds"))); log("cfp ok")
    except Exception as e: failed.append("cfp"); log("cfp FAILED:", repr(e))
    try: ratings_history()
    except Exception as e: failed.append("ratings"); log("ratings history FAILED:", repr(e))
    if failed: print("FAILED:", failed); sys.exit(1)
