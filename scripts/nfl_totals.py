"""Upgraded NFL game totals, running next to the simple points formula (Dec 26 2026). TEST ONLY: no stars, no leans, doesn't touch the picks.

The formula (nfl_weekly.formula_totals) averages points scored and allowed. This one starts from an opponent-adjusted scoring rating
and adds pace, EPA per play, the starting quarterbacks, regulars who are out, wind, roof and division games. Every rating is rebuilt
from public nflverse files on each run, using only earlier weeks, so there is no state to carry over from season to season.

    python3 scripts/nfl_totals.py --backtest [--save]    2016 on, each season predicted with weights fitted on earlier seasons only
    python3 scripts/nfl_totals.py --test                 offline checks

live(repo, W, now) is called by watch.py. It logs every game from Wednesday on, updates the numbers until kickoff, then grades them:
data/watch/nfl_totals.csv (new / old / line = last run before kickoff; new_first / line_first = when first logged).
Weights: data/watch/nfl_totals_params.json. Refit with --backtest --save, normally each August."""
import csv, datetime as dt, io, json, math, os, re, sys, urllib.error, urllib.request
import numpy as np, pandas as pd

FX = {'STL': 'LA', 'OAK': 'LV', 'SD': 'LAC', 'LAR': 'LA', 'WSH': 'WAS'}
GAMES = 'https://raw.githubusercontent.com/nflverse/nfldata/master/data/games.csv'
REL = 'https://github.com/nflverse/nflverse-data/releases/download/{0}/{0}_{1}{2}.csv'
SPAN = 6                                   # seasons of history a live run loads
QN, QMU, QHL, QK = 800, -.15, 500, 4       # quarterback: plays of a below-average prior, its EPA, half-life in days, games of last season's average
BINS = [4, 7, 10, 14]
OFF, DEF = {'T', 'G', 'C', 'OL', 'OT', 'OG', 'WR', 'TE', 'RB', 'FB', 'HB'}, {'DE', 'DT', 'NT', 'DL', 'LB', 'OLB', 'ILB', 'MLB', 'CB', 'S', 'FS', 'SS', 'DB'}
OUT = {'out', 'injured reserve', 'ir', 'doubtful', 'suspension', 'physically unable to perform', 'non-football injury'}
XY = dict(ARI=(33.53, -112.26), ATL=(33.76, -84.4), BAL=(39.28, -76.62), BUF=(42.77, -78.79), CAR=(35.23, -80.85), CHI=(41.86, -87.62), CIN=(39.1, -84.52), CLE=(41.51, -81.7),
          DAL=(32.75, -97.09), DEN=(39.74, -105.02), DET=(42.34, -83.05), GB=(44.5, -88.06), HOU=(29.68, -95.41), IND=(39.76, -86.16), JAX=(30.32, -81.64), KC=(39.05, -94.48),
          LA=(33.95, -118.34), LAC=(33.95, -118.34), LV=(36.09, -115.18), MIA=(25.96, -80.24), MIN=(44.97, -93.26), NE=(42.09, -71.26), NO=(29.95, -90.08), NYG=(40.81, -74.07),
          NYJ=(40.81, -74.07), PHI=(39.9, -75.17), PIT=(40.45, -80.02), SEA=(47.6, -122.33), SF=(37.4, -121.97), TB=(27.98, -82.5), TEN=(36.17, -86.77), WAS=(38.91, -76.86))
COLS = ['id', 'date', 'away', 'home', 'logged', 'updated', 'new_first', 'line_first', 'new', 'old', 'line', 'wind', 'away_qb', 'home_qb', 'result', 'new_miss', 'old_miss', 'line_miss', 'under_odds']
nm = lambda s: re.sub(r'[^a-z]', '', re.sub(r'\b(jr|sr|ii|iii|iv|v)\b\.?', '', str(s).lower()))


def get(url):
    return urllib.request.urlopen(urllib.request.Request(url, headers={'User-Agent': 'Mozilla/5.0 (nfl totals)'}), timeout=180).read()


def cached(url, cache):
    if not cache:
        return io.BytesIO(get(url))
    f = os.path.join(cache, url.rsplit('/', 1)[1])
    if not os.path.exists(f):
        open(f, 'wb').write(get(url))
    return f


def load(first, last, cache=None):
    """games, team weeks, quarterback weeks, snap counts for the seasons first..last"""
    g = pd.read_csv(cached(GAMES, cache), low_memory=False); g = g[g.season.between(first, last)].copy()
    for c in ('home_team', 'away_team'):
        g[c] = g[c].replace(FX)
    g['d'] = pd.to_datetime(g.gameday); g = g.sort_values(['season', 'week', 'gameday', 'game_id']).reset_index(drop=True)
    T, P, S = [], [], []
    for y in range(first, last + 1):
        try:
            t = pd.read_csv(cached(REL.format('stats_team', 'week_', y), cache), low_memory=False)
        except urllib.error.HTTPError as e:
            if e.code == 404 and y == last:        # the new season's file isn't up before Week 1
                continue
            raise
        T.append(t)
        P.append(pd.read_csv(cached(REL.format('stats_player', 'week_', y), cache), low_memory=False,
                             usecols=['player_id', 'season', 'week', 'team', 'position', 'attempts', 'sacks_suffered', 'carries', 'passing_epa', 'rushing_epa']))
        if y >= 2013:
            S.append(pd.read_csv(cached(REL.format('snap_counts', '', y), cache), low_memory=False))
    t = pd.concat(T); t['team'] = t.team.replace(FX); pl = t.attempts + t.sacks_suffered + t.carries
    t = t.assign(pl=pl, e=(t.passing_epa.fillna(0) + t.rushing_epa.fillna(0)) / pl).drop_duplicates(['season', 'week', 'team'])
    t = {(a, b, c): (p, e) for a, b, c, p, e in zip(t.season, t.week, t.team, t.pl, t.e) if p > 0}
    p = pd.concat(P).fillna(dict(attempts=0, sacks_suffered=0, carries=0, passing_epa=0, rushing_epa=0)); p = p[(p.position == 'QB') | (p.attempts >= 5)]; p['team'] = p.team.replace(FX)
    q = {(a, b, c, d): (x, e) for a, b, c, d, x, e in zip(p.season, p.week, p.team, p.player_id, p.attempts + p.sacks_suffered + p.carries, p.passing_epa + p.rushing_epa)}
    sn = {}
    if S:
        s = pd.concat(S); s['team'] = s.team.replace(FX); pos = s.position.astype(str).str.split('/').str[0]; s['g'] = np.where(pos.isin(OFF), 0, np.where(pos.isin(DEF), 1, -1)); s = s[s.g >= 0]
        s['sh'] = np.where(s.g == 0, s.offense_pct, s.defense_pct).astype(float); s['id'] = s.pfr_player_id.fillna(s.player)
        sn = {k: list(zip(x.id, x.g, x.sh, x.player.map(nm))) for k, x in s.groupby(['season', 'week', 'team'])}
    return g, t, q, sn


def ridge(g, y, lam):
    """Home + away rating before each week, from earlier weeks of the season on top of 55-60% of last season's rating."""
    lam, keep = lam; out = np.zeros(len(g)); prev = {}
    for s in g.season.unique():
        ix = np.where(g.season.values == s)[0]; w = g.week.values[ix]; H, A, v = g.home_team.values[ix], g.away_team.values[ix], y[ix]
        tm = sorted(set(H) | set(A)); ti = {t: i for i, t in enumerate(tm)}; n = len(tm); h, a = np.array([ti[t] for t in H]), np.array([ti[t] for t in A]); p = np.array([keep * prev.get(t, 0.) for t in tm])

        def fit(q):
            q = q[~np.isnan(v[q])]
            if len(q) < 5:
                return p
            M = np.zeros((n + 1, n + 1)); hh, aa = h[q], a[q]
            np.add.at(M, (hh, hh), 1); np.add.at(M, (aa, aa), 1); np.add.at(M, (hh, aa), 1); np.add.at(M, (aa, hh), 1); np.add.at(M[:, n], hh, 1); np.add.at(M[:, n], aa, 1); M[n, :n] = M[:n, n]; M[n, n] = len(q) + 1e-6
            r = v[q] - p[hh] - p[aa]; b = np.zeros(n + 1); np.add.at(b, hh, r); np.add.at(b, aa, r); b[n] = r.sum(); M[np.arange(n), np.arange(n)] += lam
            return np.linalg.solve(M, b)[:n] + p
        for k in np.unique(w):
            q = np.where(w == k)[0]; r = fit(np.where(w < k)[0]); out[ix[q]] = r[h[q]] + r[a[q]]
        r = fit(np.arange(len(ix))); prev = dict(zip(tm, r - r.mean()))
    return out


def features(g, t, q, sn, out_now=None, wind_now=None):
    """One row per game, inputs known before kickoff. out_now: {team: names listed out} and wind_now: {game_id: mph} for games not played yet."""
    n = len(g); S, W, H, A = g.season.values, g.week.values, g.home_team.values, g.away_team.values; tot = (g.home_score + g.away_score).values.astype(float); done = ~np.isnan(tot)
    both = lambda i: np.array([np.nan if not d or (s, w, h) not in t or (s, w, a) not in t else t[(s, w, h)][i] + t[(s, w, a)][i] for s, w, h, a, d in zip(S, W, H, A, done)])
    sc, pace, epa = ridge(g, tot, (8, .6)), ridge(g, both(0), (8, .55)), ridge(g, both(1), (8, .55))
    gp = np.zeros(n); cnt = {}; qc, ql = np.zeros(n), np.zeros(n); inj = np.zeros((n, 2)); Q, mem = {}, {}; use, hist, last, cur = {}, {}, {}, None

    def val(k, d):
        e = Q.get(k)
        if e is None:
            return QMU
        z = .5 ** ((d - e[2]).days / QHL); return (e[1] * z + QMU * QN) / (e[0] * z + QN)
    for i, (s, w, h, a, d) in enumerate(zip(S, W, H, A, g.d)):
        if s != cur:
            cur, cnt, use, hist, last = s, {}, {}, {}, {}; mem = {k: [.7 * QK * v[0] / v[1], .7 * QK] for k, v in mem.items() if v[1]}
        gp[i] = min(cnt.get(h, 0), cnt.get(a, 0))
        for tm, qb in ((h, g.home_qb_id.values[i]), (a, g.away_qb_id.values[i])):
            M = mem.setdefault(tm, [0, 0]); x = val(qb, d) if isinstance(qb, str) else (M[0] / M[1] if M[1] else QMU); ql[i] += x; qc[i] += x - (M[0] / M[1] if M[1] else x)
            U, B, L = use.setdefault(tm, {}), sn.get((s, w, tm)), hist.setdefault(tm, [])
            if B is not None:
                here = {b[0] for b in B}; gone = lambda k, u: k not in here
            elif out_now is not None and not done[i]:
                # not played yet: a regular is out if he's listed out, or missed the last game and isn't listed as active again
                gone = lambda k, u: u[3] in out_now.get(tm, {}).get('out', ()) or (u[4] < cnt.get(tm, 0) and u[3] not in out_now.get(tm, {}).get('ok', ()))
            else:
                gone = None
            if gone is not None:
                v = np.zeros(2)
                for k, u in U.items():
                    if last.get(k) == tm and u[1] >= .4 and u[2] >= 2 and gone(k, u):
                        v[u[0]] += u[1]
                inj[i] += v - (np.mean(L, axis=0) if L else v)
            if not done[i]:
                continue
            M[0] += x; M[1] += 1; pq = q.get((s, w, tm, qb))
            if pq:
                e = Q.get(qb, (0., 0., d)); z = .5 ** ((d - e[2]).days / QHL); Q[qb] = (e[0] * z + pq[0], e[1] * z + pq[1], d)
            cnt[tm] = cnt.get(tm, 0) + 1
            if B is not None:
                L.append(v)
                for k, gr, sh, name in B:
                    last[k] = tm; z = U.get(k); U[k] = (gr, sh if z is None else .6 * z[1] + .4 * sh, 1 if z is None else z[2] + 1, name, cnt[tm])
    roof = g.roof.astype(str); openair = roof.isin(['outdoors', 'open']) | (roof.eq('nan') & g.location.eq('Neutral')); wind = g.wind.values.astype(float).copy()     # no roof listed = a retractable one, usually shut
    if wind_now:
        wind = np.array([wind_now.get(k, x) if np.isnan(x) else x for k, x in zip(g.game_id, wind)], float)
    b = np.digitize(gp, BINS); X = np.column_stack([np.where(b == k, sc, 0) for k in range(5)] + [np.where(openair, np.where(np.isnan(wind), 8, wind) / 10, 0), ~openair, g.div_game.fillna(0), pace, epa, qc, ql, inj[:, 0], inj[:, 1], np.ones(n)])
    return pd.DataFrame(dict(id=g.game_id, season=S, week=W, gp=gp, tot=tot, line=g.total_line, wind=np.where(openair, wind, np.nan))), X.astype(float)


def weights(f, X, y):
    """Weights fitted on seasons before y (recent ones count more), plus 80% of how far off the last two seasons were."""
    tr = (f.gp >= 1) & f.tot.notna() & (f.season >= 2002) & (f.season < y); w = .88 ** ((y - 1 - f.season[tr]) / 2.); A = X[tr] * w.values[:, None]; T = f.tot.values[tr]
    c = np.linalg.solve(A.T @ A + 1e-6 * len(A) * np.eye(X.shape[1]), A.T @ (T * w.values)); r = tr & (f.season >= y - 2); return c, .8 * float((f.tot.values[r] - X[r] @ c).mean())


def formula(g):
    """The simple formula in nfl_weekly.formula_totals, for every game: (n * this season + 4 * last regular season) / (n + 4)."""
    r = g[g.home_score.notna()]; L = pd.concat([r[['season', 'week', 'game_type', 'home_team', 'home_score', 'away_score']].set_axis(['s', 'w', 'k', 't', 'f', 'a'], axis=1),
                                               r[['season', 'week', 'game_type', 'away_team', 'away_score', 'home_score']].set_axis(['s', 'w', 'k', 't', 'f', 'a'], axis=1)])
    last = {k: (x.f.mean(), x.a.mean()) for k, x in L[L.k == 'REG'].groupby(['s', 't'])}; by = {k: x[['w', 'f', 'a']].values for k, x in L.groupby(['s', 't'])}

    def bl(s, w, t):
        c = by.get((s, t)); c = c[c[:, 0] < w] if c is not None else np.zeros((0, 3)); l = last.get((s - 1, t)); n = len(c)
        if not n and not l:
            return None
        return (c[:, 1].mean(), c[:, 2].mean()) if not l else ((c[:, 1].sum() + 4 * l[0]) / (n + 4), (c[:, 2].sum() + 4 * l[1]) / (n + 4))
    out = []
    for s, w, h, a in zip(g.season, g.week, g.home_team, g.away_team):
        x, y = bl(s, w, h), bl(s, w, a); out.append(np.nan if not x or not y else round((x[0] + y[1]) / 2 + (y[0] + x[1]) / 2, 1))
    return np.array(out, float)


def forecast(g, now):
    """{game_id: wind mph at kickoff} for open-air games in the next 7 days (Open-Meteo). A miss just means the usual 8 mph."""
    out = {}
    for r in g.itertuples():
        if str(r.roof) not in ('outdoors', 'open') or r.location == 'Neutral' or r.home_team not in XY or (r.d.date() - now.date()).days > 7:
            continue
        try:
            la, lo = XY[r.home_team]; j = json.loads(get(f'https://api.open-meteo.com/v1/forecast?latitude={la}&longitude={lo}&hourly=wind_speed_10m&wind_speed_unit=mph&timezone=America%2FNew_York&start_date={r.gameday}&end_date={r.gameday}'))
            out[r.game_id] = float(j['hourly']['wind_speed_10m'][min(23, int(str(r.gametime)[:2]) + (int(str(r.gametime)[3:5]) >= 30))])
        except Exception as e:
            print('wind', r.game_id, 'failed:', e)
    return out


def listed(repo):
    """{team: {'out': names, 'ok': names}} from data/injuries.json (ESPN)"""
    T = {}
    try:
        for p in json.load(open(os.path.join(repo, 'data', 'injuries.json'), encoding='utf-8'))['nfl']['players'].values():
            t = T.setdefault(FX.get(p['team'], p['team']), dict(out=set(), ok=set())); t['out' if str(p['status']).lower() in OUT else 'ok'].add(nm(p['name']))
    except Exception as e:
        print('injury list failed:', e)
    return T


def predict(repo, g, t, q, sn, now, p):
    """-> rows for the next week that still has games: id, new total, old total, line, wind, starters"""
    s = g.season.max(); left = g[(g.season == s) & g.home_score.isna()]
    if left.empty:
        return []
    wk = left[left.week == left.week.min()]; wind = forecast(wk, now); f, X = features(g, t, q, sn, listed(repo), wind); new = X @ np.array(p['coef']) + p['shift']; old = formula(g); out = []
    for i in wk.index:
        r = g.loc[i]
        if f.gp[i] < 1:
            continue
        out.append(dict(id=r.game_id, date=r.gameday, time=str(r.gametime), away=r.away_team, home=r.home_team, new=round(float(new[i]), 1), old=old[i], line=r.total_line,
                        wind='' if np.isnan(f.wind[i]) else round(float(f.wind[i])), away_qb=r.away_qb_name, home_qb=r.home_qb_name, under_odds='' if pd.isna(r.get('under_odds')) else f"{r.under_odds:g}"))
    return out


def read(f):
    return list(csv.DictReader(open(f, encoding='utf-8'))) if os.path.exists(f) else []


def live(repo, W, now, loader=load):
    """Log, refresh and grade. now: Central time."""
    F = os.path.join(W, 'nfl_totals.csv'); rows = {r['id']: r for r in read(F)}; season = now.year if now.month >= 3 else now.year - 1; todo = any(not r['result'] for r in rows.values())
    if now.month in range(3, 9) and not todo:
        return list(rows.values())
    p = json.load(open(os.path.join(W, 'nfl_totals_params.json')))
    if now.weekday() not in (2, 3, 4, 5, 6, 0) and not todo:
        return list(rows.values())
    g, t, q, sn = loader(season - SPAN, season); et = (now + dt.timedelta(hours=1)); clock = (et.date().isoformat(), et.strftime('%H:%M')); stamp = now.strftime('%Y-%m-%d %H:%M'); n = 0
    if now.weekday() != 1:         # Tuesday: grading only, the week isn't over in the feeds
        for r in predict(repo, g, t, q, sn, now, p):
            if (r['date'], r.pop('time')) <= clock or (dt.date.fromisoformat(r['date']) - et.date()).days > 6 or not r['line'] == r['line'] or not r['old'] == r['old']:
                continue
            o = rows.get(r['id']); r = {k: str(v) for k, v in r.items()}; n += o is None
            rows[r['id']] = dict(dict(logged=stamp, new_first=r['new'], line_first=r['line']) if o is None else o, **r, updated=stamp, result='', new_miss='', old_miss='', line_miss='')
    G = {a: h + b for a, h, b in zip(g.game_id, g.home_score, g.away_score)}
    for k, r in rows.items():
        if not r['result'] and G.get(k) == G.get(k) and G.get(k) is not None:
            r['result'] = f'{G[k]:g}'
            for c in ('new', 'old', 'line'):
                r[c + '_miss'] = round(abs(float(r[c]) - G[k]), 1)
    R = sorted(rows.values(), key=lambda r: (r['date'], r['id']))
    with open(F, 'w', newline='', encoding='utf-8') as h:
        w = csv.DictWriter(h, COLS); w.writeheader(); w.writerows(R)
    print(f'nfl totals: {n} logged, {sum(1 for r in R if r["result"])} graded', flush=True); return R


def summary(W):
    """A row for the "Upgraded models vs the old ones" panel."""
    b = json.load(open(os.path.join(W, 'nfl_totals_params.json')))['backtest']; x = [r for r in read(os.path.join(W, 'nfl_totals.csv')) if r['result']]; a = lambda k: round(sum(float(r[k]) for r in x) / len(x), 2) if x else None
    return dict(id='nfl_totals', live=1, name='NFL totals (over/under)', unit='pts', past=[b['new'], b['old'], b['line']], past_n=b['games'], span=b['span'], n=len(x), now=[a('new_miss'), a('old_miss'), a('line_miss')])


def backtest(save, cache, repo):
    last = dt.date.today().year if dt.date.today().month >= 3 else dt.date.today().year - 1; g, t, q, sn = load(1999, last, cache); f, X = features(g, t, q, sn); f['old'] = formula(g); f['new'] = np.nan
    for y in range(2016, last + 1):
        c, s = weights(f, X, y); k = (f.season == y).values; f.loc[k, 'new'] = X[k] @ c + s
    z = f[(f.season >= 2016) & (f.gp >= 1) & f.tot.notna() & f.line.notna() & f.old.notna()]; miss = lambda d, c: (d[c] - d.tot).abs().mean()
    for lab, d in [(str(y), z[z.season == y]) for y in range(2016, last + 1)] + [('2016 on', z), ('2020 on', z[z.season >= 2020])]:
        r = np.sign(d.new - d.line) * np.sign(d.tot - d.line); ro = np.sign(d.old - d.line) * np.sign(d.tot - d.line)
        print(f'{lab:8s} {len(d):5d} games | miss new {miss(d, "new"):.2f} old {miss(d, "old"):.2f} line {miss(d, "line"):.2f} | O/U new {(r > 0).sum()}-{(r < 0).sum()} old {(ro > 0).sum()}-{(ro < 0).sum()}')
    d = z[z.season >= 2020]; c, s = weights(f, X, last + 1 if g[(g.season == last) & g.home_score.isna()].empty else last)
    P = dict(built=dt.date.today().isoformat(), fit='2002 to %d' % (last if g[(g.season == last) & g.home_score.isna()].empty else last - 1), coef=[round(float(v), 6) for v in c], shift=round(s, 4),
             backtest=dict(new=round(miss(d, 'new'), 2), old=round(miss(d, 'old'), 2), line=round(miss(d, 'line'), 2), games=len(d), span=f'2020–{str(last)[2:]}'))
    if save:
        json.dump(P, open(os.path.join(repo, 'data', 'watch', 'nfl_totals_params.json'), 'w'), ensure_ascii=False, indent=1)
    print(json.dumps(P, ensure_ascii=False)); return g, t, q, sn, f, X, P


def selftest(repo):
    """Small made-up season: later results can't change earlier projections, the formula matches by hand, logging and grading work."""
    import tempfile, shutil
    rng = np.random.default_rng(1); T = list(XY)[:8]; R = []
    for y in (2024, 2025):
        for w in range(1, 9):
            o = list(rng.permutation(T))
            for i in range(0, 8, 2):
                R.append(dict(game_id=f'{y}_{w:02d}_{o[i+1]}_{o[i]}', season=y, week=w, game_type='REG', gameday=str(dt.date(y, 9, 7) + dt.timedelta(7 * w)), gametime='13:00', home_team=o[i], away_team=o[i + 1], home_score=float(rng.integers(3, 40)),
                              away_score=float(rng.integers(3, 40)), total_line=44.5, div_game=0, roof='outdoors', wind=np.nan, location='Home', home_qb_id='q' + o[i], away_qb_id='q' + o[i + 1], home_qb_name='H', away_qb_name='A'))
    g = pd.DataFrame(R); g['d'] = pd.to_datetime(g.gameday); t = {(r.season, r.week, x): (60 + rng.integers(0, 10), rng.normal(0, .1)) for r in g.itertuples() for x in (r.home_team, r.away_team)}
    q = {(s, w, x, 'q' + x): (35, rng.normal(0, 8)) for s, w, x in t}; sn = {k: [(k[2] + str(i), i % 2, .9, k[2].lower() + 'abcdefgh'[i]) for i in range(8) if rng.random() > .15] for k in t}
    f, X = features(g, t, q, sn); cut = ((g.season == 2025) & (g.week >= 5)).values; h = g.copy(); h.loc[cut, ['home_score', 'away_score']] = np.nan; early = lambda d: {k: v for k, v in d.items() if k[:2] < (2025, 5)}
    f2, X2 = features(h, early(t), early(q), early(sn)); wk = ((g.season == 2025) & (g.week == 5)).values; same = [c for c in range(X.shape[1]) if c not in (12, 13)]     # who is out comes from the injury list, not the box score
    assert np.allclose(X[~cut], X2[~cut]) and np.allclose(X[wk][:, same], X2[wk][:, same]), 'a later result changed an earlier projection'
    r = g[wk].iloc[0]; P = lambda s, w, x: [(a, b) for a, b in [(z.home_score, z.away_score) if z.home_team == x else (z.away_score, z.home_score) for z in g[(g.season == s) & (g.week < w) & ((g.home_team == x) | (g.away_team == x))].itertuples()]]
    bl = lambda x: [(sum(a[i] for a in P(2025, 5, x)) + 4 * np.mean([a[i] for a in P(2024, 99, x)])) / 8 for i in (0, 1)]; a, b = bl(r.home_team), bl(r.away_team)
    assert abs(formula(g)[g.index[wk][0]] - round((a[0] + b[1]) / 2 + (b[0] + a[1]) / 2, 1)) < .11, 'formula'
    W = tempfile.mkdtemp(); shutil.copy(os.path.join(repo, 'data', 'watch', 'nfl_totals_params.json'), W); keep = globals()['forecast']; globals()['forecast'] = lambda *_: {}
    try:
        now = dt.datetime(2025, 10, 10, 9, 0); A = live(repo, W, now, lambda *_: (h, early(t), early(q), early(sn))); assert len(A) == 4 and not any(x['result'] for x in A), 'logging'
        first = A[0]['new']; B = live(repo, W, dt.datetime(2025, 10, 14, 9, 0), lambda *_: (g, t, q, sn)); x = B[0]
        assert all(z['result'] for z in B) and x['new'] == first and abs(float(x['new_miss']) - abs(float(x['new']) - float(x['result']))) < .06, 'grading'
        s = summary(W); assert s['n'] == 4 and None not in s['now'] and len(s['past']) == 3, 'summary'
        C = live(repo, W, dt.datetime(2025, 10, 12, 12, 30), lambda *_: (h, early(t), early(q), early(sn))); assert C[0]['updated'] != '2025-10-12 12:30', 'a game that kicked off was changed'
    finally:
        globals()['forecast'] = keep; shutil.rmtree(W)
    print('ok')


if __name__ == '__main__':
    here = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
    if '--backtest' in sys.argv:
        backtest('--save' in sys.argv, os.environ.get('NFL_CACHE'), here)
    if '--test' in sys.argv:
        selftest(here)
