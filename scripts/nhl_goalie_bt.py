"""Does adding the starting goalie help? Same walk-forward as nhl_backtest.py, tuned params, goalie on/off.
    python3 -I scripts/nhl_goalie_bt.py <data dir> <out dir>"""
import sys, os, json, itertools
import numpy as np, pandas as pd
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import nhl_model as M
DATA, OUT = sys.argv[1], sys.argv[2]
P = json.load(open(os.path.join(OUT, 'nhl_params.json')))
G = M.load(DATA, range(2017, 2027)); GB = M.load_goalies(DATA, range(2016, 2027))
st = GB[GB.starter == True].groupby(['game_id', 'team_abbrev']).player_id.first().to_dict()
def run(seasons, combos):
    rows = []
    for s in seasons:
        g = G[G.season == s]; d = g.date.min()
        while d <= g.date.max():
            wk = g[(g.date >= d) & (g.date < d + pd.Timedelta(days=7))]
            if len(wk):
                R = M.fit(G, d, P)
                for k in sorted({c[0] for c in combos}):
                    rates, lg = M.goalie_ratings(GB, d, k)
                    base = M.team_goalie_base(GB, d, rates, lg, int(P['half_life'] * 2))
                    for r in wk.itertuples():
                        e = M.expected(R, r.home, r.away)
                        if not e: continue
                        hs, as_ = st.get((r.game_id, r.home)), st.get((r.game_id, r.away))
                        for (kk, gam) in combos:
                            if kk != k: continue
                            fh = M.goalie_factor(rates.get(hs, lg) if hs else None, base.get(r.home), gam)   # home goalie -> away goals
                            fa = M.goalie_factor(rates.get(as_, lg) if as_ else None, base.get(r.away), gam)
                            pr = M.probs(e[0] * fa, e[1] * fh, P['ot_k'])
                            rows.append((k, gam, s, pr['win'], r.home_win))
            d += pd.Timedelta(days=7)
    df = pd.DataFrame(rows, columns=['k', 'gamma', 'season', 'p', 'y'])
    def sc(x):
        p = x.p.clip(.01, .99); return pd.Series(dict(n=len(x), acc=round(100 * np.mean((p > .5) == (x.y == 1)), 2),
                                                       logloss=round(-np.mean(x.y * np.log(p) + (1 - x.y) * np.log(1 - p)), 4)))
    return df.groupby(['k', 'gamma']).apply(sc).reset_index(), df
combos = list(itertools.product([500, 1500, 4000], [0.0, 0.5, 1.0]))
t, _ = run([2023, 2024], combos); print('TUNE\n', t.sort_values('logloss').to_string(index=False))
b = t.sort_values('logloss').iloc[0]
h, hd = run([2025, 2026], [(b.k, 0.0), (b.k, b.gamma)])
print('HOLDOUT\n', h.to_string(index=False))
for s in (2025, 2026):
    x = hd[hd.season == s]
    print(s, x.groupby('gamma').apply(lambda z: round(100 * np.mean((z.p > .5) == (z.y == 1)), 2)).to_dict())
json.dump(dict(goalie_k=float(b.k), goalie_gamma=float(b.gamma), tune=t.to_dict('records'), holdout=h.to_dict('records')),
          open(os.path.join(OUT, 'nhl_goalie_bt.json'), 'w'), indent=1)
