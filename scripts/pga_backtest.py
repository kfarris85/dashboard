"""Walk-forward backtest + tuning for pga_model.py.

    python3 -I scripts/pga_backtest.py <golfastr release dir> <out dir>

For each event, skills use only rounds played before it starts; the full field is simulated before round 1.
Tune on 2024 events, holdout 2025 and 2026 events (never used to pick settings).
Scored on: log loss of the winner, top-10 log loss, made-cut log loss, and calibration of top-10 / win odds.
"""
import sys, os, json, itertools
import numpy as np, pandas as pd
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import pga_model as M

REL, OUT = sys.argv[1], sys.argv[2]
os.makedirs(OUT, exist_ok=True)
R, SCHED = M.load_rounds(REL, range(2021, 2027))
EV = R.groupby('tournament_id').agg(start=('start', 'first'), name=('pos', 'size')).reset_index()
EV['name'] = EV.tournament_id.map(SCHED.set_index(SCHED.event_id.astype(str)).tournament_name)
EV['year'] = EV.start.dt.year


def outcomes(tid):
    r = R[R.tournament_id == tid]
    field = r[r['round'] == 1].player_id.unique()
    nr = r.groupby('player_id')['round'].max()
    pos = r.groupby('player_id').pos.first()
    made = nr >= 3 if nr.max() >= 3 else nr >= 1
    return field, pos, made


def run(years, fit_grid, sim_grid, n_sims=3000):
    rows = []
    evs = EV[EV.year.isin(years)].sort_values('start')
    for e in evs.itertuples():
        field, pos, made = outcomes(e.tournament_id)
        if len(field) < 20 or pos.min() != 1:
            continue
        for fp in fit_grid:
            sk, n = M.skills(R, e.start, dict(M.PARAMS, **fp))
            pl = [(pid, sk.get(pid, fp.get('prior', M.PARAMS['prior']))) for pid in field]
            for sp in sim_grid:
                P = dict(M.PARAMS, **fp, **sp)
                cut, nc = M.cut_rule(e.name, len(field))
                d = M.simulate(pl, P, n_sims=n_sims, cut=cut, no_cut=nc, rng=np.random.default_rng(int(e.tournament_id) % 10**6))
                d['won'] = d.player_id.map(lambda x: int(pos.get(x) == 1))
                d['t10'] = d.player_id.map(lambda x: int(made.get(x, False) and pos.get(x, 999) <= 10))
                d['mc'] = d.player_id.map(lambda x: int(made.get(x, False)))
                d['tid'] = e.tournament_id; d['year'] = e.year; d['nfield'] = len(field)
                d['known'] = d.player_id.map(lambda x: n.get(x, 0))
                for k, v in {**fp, **sp}.items():
                    d[k] = v
                rows.append(d)
    return pd.concat(rows, ignore_index=True)


def ll(p, y):
    p = np.clip(p, 1e-4, 1 - 1e-4)
    return float(-np.mean(y * np.log(p) + (1 - y) * np.log(1 - p)))


def score(df):
    win_ll = float(-np.mean(np.log(np.clip(df[df.won == 1].win, 1e-4, 1))))
    base_win = float(-np.mean(np.log(1 / df[df.won == 1].nfield)))
    t10 = ll(df.top10, df.t10); base_t10 = ll(np.full(len(df), df.t10.mean()), df.t10)
    mc = ll(df.cut, df.mc); base_mc = ll(np.full(len(df), df.mc.mean()), df.mc)
    return dict(events=int(df.tid.nunique()), win_logloss=round(win_ll, 3), win_logloss_equal_odds=round(base_win, 3),
                top10_logloss=round(t10, 4), top10_base=round(base_t10, 4), cut_logloss=round(mc, 4), cut_base=round(base_mc, 4),
                winner_avg_prob=round(100 * float(df[df.won == 1].win.mean()), 1))


fit_grid = [dict(half_life=180, k=k) for k in [2, 4]]
sim_grid = [dict(sigma=s, week_sd=w, stretch=x) for s, w, x in itertools.product([2.8, 3.0], [0.5], [1.0, 1.2, 1.4, 1.6])]
T = run([2024], fit_grid, sim_grid)
keys = ['half_life', 'k', 'sigma', 'week_sd', 'stretch']
res = pd.DataFrame([dict(zip(keys, g), **score(d)) for g, d in T.groupby(keys)])
res['obj'] = res.win_logloss / res.win_logloss_equal_odds + res.top10_logloss / res.top10_base
res = res.sort_values('obj')
print(res.head(8).to_string(index=False), flush=True)
b = res.iloc[0]
P = dict(M.PARAMS, half_life=float(b.half_life), k=float(b.k), sigma=float(b.sigma), week_sd=float(b.week_sd), stretch=float(b.stretch))
json.dump(P, open(os.path.join(OUT, 'pga_params.json'), 'w'), indent=1)

H = run([2025, 2026], [dict(half_life=P['half_life'], k=P['k'])], [dict(sigma=P['sigma'], week_sd=P['week_sd'], stretch=P['stretch'])], n_sims=10000)
cal = []
for col, y, bands in (('top10', 't10', [0, .05, .1, .2, .35, .5, 1.01]), ('win', 'won', [0, .01, .03, .07, .15, 1.01])):
    for lo, hi in zip(bands, bands[1:]):
        x = H[(H[col] >= lo) & (H[col] < hi)]
        if len(x):
            cal.append(dict(market=col, band=f'{100*lo:.0f}-{100*min(hi,1):.0f}%', n=len(x), predicted=round(100 * x[col].mean(), 1), actual=round(100 * x[y].mean(), 1)))
fav = H.loc[H.groupby('tid').win.idxmax()]
out = dict(params=P, tuned_on=[2024], holdout=[2025, 2026], holdout_all=score(H),
           by_year={str(y): score(H[H.year == y]) for y in (2025, 2026)}, calibration=cal,
           favorite_won=f'{int(fav.won.sum())} of {len(fav)} events', favorite_top10=f'{int(fav.t10.sum())} of {len(fav)}')
json.dump(out, open(os.path.join(OUT, 'pga_backtest.json'), 'w'), indent=1)
print(json.dumps(out, indent=1))
