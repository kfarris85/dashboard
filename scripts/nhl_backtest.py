"""Walk-forward backtest + tuning for nhl_model.py.

    python3 -I scripts/nhl_backtest.py <fastRhockey-nhl-data dir> <out dir>

Ratings are refit every 7 days using only games played before that day, then every game that week is priced.
Tune seasons 2022-23 and 2023-24 (labels 2023, 2024); holdout 2024-25 and 2025-26 (2025, 2026), never used to pick
settings. Writes nhl_params.json (tuned settings) and nhl_backtest.json (holdout numbers, calibration by win % band).
"""
import sys, os, json, math, itertools
import numpy as np, pandas as pd
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import nhl_model as M

DATA, OUT = sys.argv[1], sys.argv[2]
os.makedirs(OUT, exist_ok=True)
G = M.load(DATA, range(2017, 2027))
TUNE, HOLD = [2023, 2024], [2025, 2026]


def walk(season, fitp, ws, otks):
    g = G[(G.season == season)]
    start = g.date.min(); end = g.date.max()
    rows = []
    d = start
    while d <= end:
        wk = g[(g.date >= d) & (g.date < d + pd.Timedelta(days=7))]
        if len(wk):
            R = M.fit(G, d, dict(fitp, w_goals=1.0, ot_k=0.6))
            for W in ws:
                R['p'] = dict(fitp, w_goals=W)
                for r in wk.itertuples():
                    e = M.expected(R, r.home, r.away)
                    if not e:
                        continue
                    for k in otks:
                        pr = M.probs(e[0], e[1], k)
                        rows.append((W, k, r.game_id, r.season, r.date, r.home, r.away, pr['win'], e[0], e[1], r.home_win,
                                     r.home_score + r.away_score, r.home_score - r.away_score, r.game_type))
        d += pd.Timedelta(days=7)
    return pd.DataFrame(rows, columns=['W', 'otk', 'gid', 'season', 'date', 'home', 'away', 'p', 'eh', 'ea', 'y', 'tot', 'margin', 'type'])


def score(df):
    p = df.p.clip(0.01, 0.99); y = df.y
    ll = -np.mean(y * np.log(p) + (1 - y) * np.log(1 - p))
    acc = np.mean((p > 0.5) == (y == 1))
    return dict(n=len(df), acc=round(100 * acc, 2), logloss=round(ll, 4), brier=round(np.mean((p - y) ** 2), 4),
                tot_mae=round(np.mean(np.abs(df.eh + df.ea - df.tot)), 3))


grid_fit = [dict(half_life=h, ridge=a) for h, a in itertools.product([60, 120, 200], [2, 6, 15])]
WS, OTK = [0.3, 0.5, 0.7, 1.0], [0.4, 0.8]
res = []
for fp in grid_fit:
    df = pd.concat([walk(s, fp, WS, OTK) for s in TUNE])
    for (W, k), d in df.groupby(['W', 'otk']):
        res.append(dict(fp, w_goals=W, ot_k=k, **score(d)))
    print(fp, 'done', flush=True)
res = pd.DataFrame(res).sort_values('logloss')
print(res.head(10).to_string(index=False))
best = res.iloc[0]
P = dict(half_life=float(best.half_life), ridge=float(best.ridge), w_goals=float(best.w_goals), ot_k=float(best.ot_k))
json.dump(P, open(os.path.join(OUT, 'nhl_params.json'), 'w'), indent=1)

fitp = dict(half_life=P['half_life'], ridge=P['ridge'])
H = pd.concat([walk(s, fitp, [P['w_goals']], [P['ot_k']]) for s in HOLD])
H['pick_p'] = np.maximum(H.p, 1 - H.p); H['hit'] = ((H.p > 0.5) == (H.y == 1)).astype(int)
bands = []
for lo, hi in [(50, 55), (55, 60), (60, 65), (65, 70), (70, 101)]:
    b = H[(H.pick_p * 100 >= lo) & (H.pick_p * 100 < hi)]
    if len(b):
        bands.append(dict(band=f'{lo}-{min(hi, 100) - (1 if hi < 101 else 0)}', n=len(b), hit=round(100 * b.hit.mean(), 1), avg=round(100 * b.pick_p.mean(), 1)))
base_home = round(100 * H.y.mean(), 2)
out = dict(params=P, tuned_on=TUNE, holdout=HOLD, holdout_all=score(H),
           by_season={str(s): score(H[H.season == s]) for s in HOLD}, bands=bands,
           baseline_home_team_pct=base_home, regular_season_only=score(H[H.type == 'R']))
json.dump(out, open(os.path.join(OUT, 'nhl_backtest.json'), 'w'), indent=1, default=str)
H.to_csv(os.path.join(OUT, 'nhl_holdout_games.csv'), index=False)
print(json.dumps(out, indent=1, default=str))
