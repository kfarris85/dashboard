"""NFL, NBA and MLB playoff brackets for Home (runs nightly in GitHub Actions, workflow "Season Sim & Ratings").

    python3 -I scripts/brackets.py <repo_root> [--offline <dir>]

Writes data/brackets.json. One entry per league:
  mode "projected"  during the season: ESPN's official seeds as if the season ended today
  mode "live"       the playoffs are on: real results, later rounds projected
  mode "final"      the finished bracket; it stays up until the next season is far enough along
NFL and NBA games not played yet advance the side the model rates higher (ratings from nfl_ranks / nba_ranks). MLB has no
team rating, so the better record advances. A league that fails keeps its old entry. College football and college
basketball are built in the page from cfp_bracket.json and cbb_bracket.json. Dec 22 2026.
"""
import sys, os, json, math, datetime as dt, urllib.request

ROOT = sys.argv[1]
OFF = sys.argv[sys.argv.index("--offline") + 1] if "--offline" in sys.argv else None
D = os.path.join(ROOT, "data")
NOW = dt.datetime.now(dt.timezone(dt.timedelta(hours=-6)))
V2, SITE = "https://site.api.espn.com/apis/v2/sports/", "https://site.api.espn.com/apis/site/v2/sports/"

def jload(p):
    try: return json.load(open(p, encoding="utf-8"))
    except Exception: return None
def fetch(url, name):
    if OFF: return json.load(open(os.path.join(OFF, name + ".json"), encoding="utf-8"))
    req = urllib.request.Request(url, headers={"User-Agent": "Mozilla/5.0 (kfarris85-dashboard)"})
    return json.loads(urllib.request.urlopen(req, timeout=60).read())
phi = lambda z: 0.5 * (1 + math.erf(z / math.sqrt(2)))

def standings(path, name):
    """{conference abbreviation: [teams in seed order]}, season year"""
    j = fetch(V2 + path + "/standings", name); out, yr = {}, None
    def entries(n):
        yield from ((n.get("standings") or {}).get("entries") or [])
        for c in n.get("children") or []: yield from entries(c)
    for c in j.get("children") or []:
        rows = []
        yr = yr or (c.get("standings") or {}).get("season")
        for e in entries(c):
            t = e["team"]; s = {x.get("name"): x for x in e.get("stats") or []}
            num = lambda k: float((s.get(k) or {}).get("value") or 0)
            rows.append(dict(id=str(t["id"]), abbr=t.get("abbreviation", ""), name=t.get("shortDisplayName") or t.get("name", ""), full=t.get("displayName", ""),
                             logo=((t.get("logos") or [{}])[0]).get("href", ""), seed=int(num("playoffSeed")), w=int(num("wins")), l=int(num("losses")), t=int(num("ties")),
                             pct=num("winPercent"), cl=(s.get("clincher") or {}).get("displayValue") or ""))
        out[c.get("abbreviation") or c.get("name")] = sorted(rows, key=lambda r: r["seed"] or 99)
    return out, yr

def build(conf, first, later, prob, real, hi_home):
    """Play the bracket through. conf: {name: {seed: team}}; first(seeds): list of (hi, lo) seed pairs, lo None = bye;
    later: per round, how one conference's winners pair up; real(a, b): {sa, sb, w, st} for two team ids, or None."""
    P = {t["id"]: t for s in conf.values() for t in s.values()}
    hits = [0]
    def game(a, b, pa, pb, c, final=False):
        r = real(a, b) if a and b else None; p = prob(P[a], P[b], final)
        g = dict(c=c, t=[a, b], proj=[pa, pb], p=None if p is None else round(100 * p), pick=0 if hi_home(P[a], P[b], p) else 1, w=None)
        if r:
            hits[0] += 1; g.update(s=[r["sa"], r["sb"]], w=r["w"], st=r.get("st", ""))
        i = g["w"] if g["w"] is not None else g["pick"]
        return g, [a, b][i], g["w"] is None
    rounds, alive = [], {}
    r0 = []
    for c, s in conf.items():
        alive[c] = []
        for hi, lo in first:
            a = s[hi]["id"]
            if lo is None: r0.append(dict(c=c, t=[a, None], bye=True)); alive[c].append((a, False)); continue
            opts = [s[lo]["id"]] + [t["id"] for k, t in s.items() if k > 6 and k != lo] if lo > 6 else [s[lo]["id"]]   # NBA: the play-in can change who has the 7 and 8 spots
            b = next((o for o in opts if real(a, o)), opts[0])
            g, w, pj = game(a, b, False, False, c); r0.append(g); alive[c].append((w, pj))
    rounds.append(r0)
    for pair in later:
        gs = []
        for c in conf:
            nxt = []
            for (a, pa), (b, pb) in pair(alive[c], P):
                if P[a]["seed"] > P[b]["seed"]: (a, pa), (b, pb) = (b, pb), (a, pa)
                g, w, pj = game(a, b, pa, pb, c); gs.append(g); nxt.append((w, pj))
            alive[c] = nxt
        rounds.append(gs)
    (a, pa), (b, pb) = [alive[c][0] for c in conf]
    g, w, pj = game(a, b, pa, pb, "", True); rounds.append([g])
    used = {x for r in rounds for m in r for x in m["t"] if x}
    keep = ("abbr", "name", "logo", "seed", "w", "l", "t", "cl")
    return rounds, {k: {f: P[k][f] for f in keep} for k in used}, w, pj, hits[0]

fold = lambda al, P: [(al[i], al[i + 1]) for i in range(0, len(al), 2)]          # neighbors meet
def reseed(al, P):                                                                 # NFL: top seed left plays the lowest
    s = sorted(al, key=lambda x: P[x[0]]["seed"]); return [(s[i], s[-1 - i]) for i in range(len(s) // 2)]

def done(rounds, names, teams, champ, proj, hits, season, note, over):
    mode = "final" if not proj else "live" if hits or over else "projected"
    return dict(season=season, mode=mode, rounds=[dict(name=n, games=g) for n, g in zip(names, rounds)], teams=teams, champ=champ, note=note)

def nfl():
    conf, yr = standings("football/nfl", "nfl_standings")
    gp = [t["w"] + t["l"] + t["t"] for s in conf.values() for t in s]
    if min(gp) < 3: return None
    R = jload(os.path.join(D, "nfl_ranks.json"))["teams"]; V = {"LAR": "LA", "WSH": "WAS"}
    rt = lambda t: R.get(V.get(t["abbr"], t["abbr"]), {}).get("rating", 0)
    res, over = {}, min(gp) >= 17
    if over:
        for wk in (1, 2, 3, 5):   # 4 = Pro Bowl
            for e in fetch(SITE + f"football/nfl/scoreboard?seasontype=3&week={wk}&dates={yr}", f"nfl_post_{wk}").get("events") or []:
                c = e["competitions"][0]; k = c["competitors"]; st = c["status"]["type"]
                if st.get("state") == "pre": continue
                res[frozenset(x["team"]["id"] for x in k)] = ({x["team"]["id"]: int(x.get("score") or 0) for x in k}, next((x["team"]["id"] for x in k if x.get("winner")), None), st.get("shortDetail", ""))
    def real(a, b):
        r = res.get(frozenset((a, b))); return r and dict(sa=r[0][a], sb=r[0][b], w=None if r[1] is None else 0 if r[1] == a else 1, st=r[2])
    prob = lambda a, b, fin: phi((rt(a) - rt(b) + (0 if fin else 2.1)) / 13)
    out = build({c: {t["seed"]: t for t in s} for c, s in conf.items()}, [(1, None), (4, 5), (3, 6), (2, 7)], [reseed, reseed], prob, real, lambda a, b, p: p >= .5)
    return done(out[0], ["Wild card", "Divisional", "Conference", "Super Bowl"], *out[1:], yr, "The higher seed hosts. After each round the top seed left plays the lowest.", over)

def series(p1, p0, n=7):
    """chance the side with home court wins a best-of-7 (home for games 1, 2, 5, 7)"""
    st = {(0, 0): 1.0}; need = n // 2 + 1; tot = 0.0
    for h in (1, 1, 0, 0, 1, 0, 1):
        q, nx = (p1 if h else p0), {}
        for (a, b), pr in st.items():
            for k, x in (((a + 1, b), q), ((a, b + 1), 1 - q)):
                if k[0] == need: tot += pr * x
                elif k[1] < need: nx[k] = nx.get(k, 0) + pr * x
        st = nx
    return tot

def nba():
    conf, yr = standings("basketball/nba", "nba_standings")
    gp = [t["w"] + t["l"] for s in conf.values() for t in s]
    if min(gp) < 10: return None
    R = jload(os.path.join(D, "nba_ranks.json"))["teams"]; rt = lambda t: R.get(t["abbr"], {}).get("power", 0)
    wins, over = {}, min(gp) >= 82
    if over:   # playoff games one day at a time (ESPN refuses a date range); the play-in is left out by its note
        d, end = dt.date(yr, 4, 14), min(NOW.date(), dt.date(yr, 6, 30))
        while d <= end:
            for e in fetch(SITE + f"basketball/nba/scoreboard?dates={d:%Y%m%d}", f"nba_{d:%Y%m%d}").get("events") or []:
                c = e["competitions"][0]; hd = " ".join(n.get("headline", "") for n in c.get("notes") or [])
                if not c["status"]["type"].get("completed") or "play-in" in hd.lower(): continue
                k = [x["team"]["id"] for x in c["competitors"]]; w = next((x["team"]["id"] for x in c["competitors"] if x.get("winner")), None)
                m = wins.setdefault(frozenset(k), {i: 0 for i in k}); m[w] = m.get(w, 0) + 1
            d += dt.timedelta(1)
    prob = lambda a, b, fin: (lambda x: series(phi((x + 2.1) / 12.5), phi((x - 2.1) / 12.5)) if not fin or a["pct"] >= b["pct"] else 1 - series(phi((-x + 2.1) / 12.5), phi((-x - 2.1) / 12.5)))(rt(a) - rt(b))
    out = build({c: {t["seed"]: t for t in s if t["seed"] <= 10} for c, s in conf.items()}, [(1, 8), (4, 5), (3, 6), (2, 7)], [fold, fold], prob, tally(wins, 4), lambda a, b, p: p >= .5)
    return done(out[0], ["First round", "Semifinals", "Conf. finals", "NBA Finals"], *out[1:], f"{yr-1}-{str(yr)[2:]}", "Seeds 7 through 10 go through the play-in first.", over)

def tally(wins, *need):
    def real(a, b):
        m = wins.get(frozenset((a, b)))
        if not m: return None
        n = need[0] if isinstance(need[0], int) else need[0](a, b); w = 0 if m[a] >= n else 1 if m[b] >= n else None
        return dict(sa=m[a], sb=m[b], w=w, st="Final" if w is not None else "Series")
    return real

def mlb():
    conf, yr = standings("baseball/mlb", "mlb_standings")
    gp = [t["w"] + t["l"] for s in conf.values() for t in s]
    if min(gp) < 20: return None
    ids = {t["full"]: t["id"] for s in conf.values() for t in s}; wins, need, over = {}, {}, min(gp) >= 158 and NOW.month >= 10 or NOW.month < 3
    if over:
        for sr in fetch(f"https://statsapi.mlb.com/api/v1/schedule/postseason/series?season={yr}", "mlb_post").get("series") or []:
            for g in sr.get("games") or []:
                k = [ids.get(g["teams"][x]["team"]["name"]) for x in ("away", "home")]
                if None in k or g["status"].get("abstractGameState") != "Final" or g["teams"]["home"].get("score") is None: continue
                w = k[0] if g["teams"]["away"].get("isWinner") else k[1] if g["teams"]["home"].get("isWinner") else None
                if w: m = wins.setdefault(frozenset(k), {i: 0 for i in k}); m[w] += 1; need[frozenset(k)] = {"F": 2, "D": 3}.get(sr["series"]["gameType"], 4)
    out = build({c: {t["seed"]: t for t in s if t["seed"] <= 6} for c, s in conf.items()}, [(4, 5), (3, 6)],
                [lambda al, P: [((next(k for k, t in P.items() if t["seed"] == n and t["cf"] == P[al[0][0]]["cf"]), False), al[i]) for i, n in enumerate((1, 2))], fold],
                lambda a, b, fin: None, tally(wins, lambda a, b: need[frozenset((a, b))]), lambda a, b, p: a["pct"] >= b["pct"]) if [t.update(cf=c) for c, s in conf.items() for t in s] else None
    return done(out[0], ["Wild card", "Division", "League", "World Series"], *out[1:], yr, "Series scores. Seeds 1 and 2 in each league skip the wild card round.", over)

if __name__ == "__main__":
    p = os.path.join(D, "brackets.json"); out = jload(p) or {}; bad = []
    for lg, fn in (("nfl", nfl), ("nba", nba), ("mlb", mlb)):
        try:
            b = fn()
            if b: out[lg] = b
            print(lg, "ok" if b else "too early in the season, kept", b and b["mode"], b and b["teams"][b["champ"]]["abbr"])
        except Exception as e: bad.append(lg); print(lg, "FAILED (kept previous):", repr(e))
    out["updated"] = NOW.isoformat(timespec="seconds")
    json.dump(out, open(p + ".tmp", "w", encoding="utf-8"), separators=(",", ":")); os.replace(p + ".tmp", p)
    if bad: sys.exit(1)
