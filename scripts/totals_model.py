"""Pace x efficiency game totals (Dec 12 2026), from hoopR team box scores.

Each team gets an offense and defense rating (log points per possession) and a pace rating (log possessions),
fit by weighted ridge regression on every game in the last year, recent games weighted more (half-life H days).
Total = expected possessions x (home pts/poss + away pts/poss).

Tested walk-forward on 2026-27 college games with a market total (params tuned on 2025-26 only):
  mean miss  13.28 pts   (old formula 13.53, market 12.95)
  lean when |model - market| >= 6:  151-104 (59.2%);  old formula at the same gap: 50.6%
The edge is thin and sensitive to the settings (49-61% across nearby ones) and came mostly in November,
so it's shown as a 'testing' lean and graded like any other. NBA lost to the market at every gap (43-48%) -> not used.
"""
import math, os, sys, urllib.request
import numpy as np, pandas as pd, scipy.sparse as sp, scipy.sparse.linalg as spl

P = {'mbb': dict(H=60, lam=8, lamp=2, gap=6,
                 url='https://raw.githubusercontent.com/sportsdataverse/hoopR-mbb-data/main/mbb/team_box/parquet/team_box_{y}.parquet')}


def games(paths):
    out = []
    for f in paths:
        d = pd.read_parquet(f)
        if 'season_type' in d:
            d = d[d.season_type.isin([2, 3])]
        to = d.turnovers.fillna(d.total_turnovers) if 'total_turnovers' in d else d.turnovers
        d = d.assign(poss=d.field_goals_attempted - d.offensive_rebounds + to + 0.44 * d.free_throws_attempted)
        h = d[d.team_home_away == 'home'].set_index('game_id'); a = d[d.team_home_away == 'away'].set_index('game_id')
        j = h.join(a, lsuffix='_h', rsuffix='_a', how='inner')
        g = pd.DataFrame({'gid': j.index.astype(str), 'date': pd.to_datetime(j.game_date_h),
                          'h': j.team_id_h.astype(str), 'a': j.team_id_a.astype(str),
                          'ph': j.team_score_h.astype(float), 'pa': j.team_score_a.astype(float),
                          'poss': (j.poss_h + j.poss_a) / 2})
        out.append(g[(g.ph > 0) & (g.pa > 0) & (g.poss > 40)])
    return pd.concat(out).drop_duplicates('gid').sort_values('date').reset_index(drop=True)


def fit(G, asof, H, lam, lamp, **_):
    asof = pd.Timestamp(asof)
    g = G[(G.date < asof) & (G.date >= asof - pd.Timedelta(days=int(H * 6)))]
    if len(g) < 30:
        return None
    teams = sorted(set(g.h) | set(g.a)); ix = {t: i for i, t in enumerate(teams)}; n = len(teams)
    w = 0.5 ** ((asof - g.date).dt.days.values / H)
    hi, ai = g.h.map(ix).values, g.a.map(ix).values
    m = len(g); r = np.arange(m); z, o = np.zeros(m, int), np.ones(m)
    X = sp.csr_matrix((np.concatenate([o, o, o, -o, o, o, -o]),
                       (np.concatenate([r, r, r, r, m + r, m + r, m + r]),
                        np.concatenate([z, z + 1, 2 + hi, 2 + n + ai, z, 2 + ai, 2 + n + hi]))), shape=(2 * m, 2 + 2 * n))
    y = np.concatenate([np.log(g.ph.values / g.poss.values), np.log(g.pa.values / g.poss.values)])
    W = sp.diags(np.concatenate([w, w]))
    beta = spl.spsolve((X.T @ W @ X + sp.diags(np.array([1e-9, 1e-9] + [lam] * (2 * n)))).tocsc(), X.T @ (W @ y))
    Xp = sp.csr_matrix((np.concatenate([o, o, o]), (np.concatenate([r, r, r]), np.concatenate([z, 1 + hi, 1 + ai]))), shape=(m, 1 + n))
    Wp = sp.diags(w)
    bp = spl.spsolve((Xp.T @ Wp @ Xp + sp.diags(np.array([1e-9] + [lamp] * n))).tocsc(), Xp.T @ (Wp @ np.log(g.poss.values)))
    return ix, n, beta, bp


def total(F, home_id, away_id):
    """Projected total, or None if either team has no games in the window."""
    ix, n, b, bp = F
    h, a = ix.get(str(home_id)), ix.get(str(away_id))
    if h is None or a is None:
        return None
    poss = math.exp(bp[0] + bp[1 + h] + bp[1 + a])
    return poss * (math.exp(b[0] + b[1] + b[2 + h] - b[2 + n + a]) + math.exp(b[0] + b[2 + a] - b[2 + n + h]))


def lean(model_total, market_total, gap):
    if model_total is None or market_total is None or abs(model_total - market_total) < gap:
        return ''
    return 'Over' if model_total > market_total else 'Under'


def load(lg, season, tmp):
    """Download this season's and last season's box scores (season = ending year, e.g. 2027 for 2026-27)."""
    paths = []
    for y in (season - 1, season):
        f = os.path.join(tmp, f'{lg}_tb_{y}.parquet')
        if not os.path.exists(f):
            req = urllib.request.Request(P[lg]['url'].format(y=y), headers={'User-Agent': 'Mozilla/5.0'})
            open(f, 'wb').write(urllib.request.urlopen(req, timeout=60).read())
        paths.append(f)
    return games(paths)


if __name__ == '__main__' and '--test' in sys.argv:
    # check against the walk-forward backtest's numbers (files in argv[2])
    d = sys.argv[2]
    G = games([os.path.join(d, f'mbb_tb_{y}.parquet') for y in (2026, 2027)])
    F = fit(G, '2026-12-05', **P['mbb'])
    g = G[G.date == '2026-12-05'].head(5)
    for r in g.itertuples():
        print(r.gid, round(total(F, r.h, r.a), 1), r.ph + r.pa)
    assert lean(150, 143.5, 6) == 'Over' and lean(140, 143.5, 6) == '' and lean(137, 143.5, 6) == 'Under' and lean(None, 140, 6) == ''
    print('ok')
