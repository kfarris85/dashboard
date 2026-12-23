"""Walk-forward backtest of the live college football model (cfb_next.py), 2013 on. Rebuilds everything from the public files.
    python3 scripts/cfb_backtest.py <data dir> <out dir> [--save-state]
Downloads any missing season files into <data dir>. Each season is predicted with ratings from earlier games and blend weights
fitted on earlier seasons only. Writes backtest_games.csv plus the four files the weekly PDF reads (backtest_summary, best_pick_tiers,
calibration, backtest_extra). --save-state rewrites data/watch/cfb_next_state.json (weights through the last full season).
To test a change: edit SPEC, or add a column to x in predict(), and compare the printed table with the one in PLAYBOOK.md."""
import json, math, os, sys, urllib.request
import numpy as np, pandas as pd
HERE = os.path.dirname(os.path.dirname(os.path.abspath(__file__))); sys.path.insert(0, os.path.join(HERE, 'scripts'))
import cfb_next as X
data, out = sys.argv[1], sys.argv[2]; os.makedirs(data, exist_ok=True); os.makedirs(out, exist_ok=True)
L = pd.read_csv(os.path.join(HERE, 'data', 'watch', 'cfb_lines.csv')); LAST = int(L.season.max()); SIG, VSIG = 15.253, 13.619
phi = np.vectorize(lambda v: .5 * (1 + math.erf(v / math.sqrt(2))))
for y in range(2012, LAST + 1):
    for n in ('cfb_schedule', 'cfb_team_talent', 'cfb_returning_production', 'player_box'):
        p = os.path.join(data, f'{n}_{y}.parquet')
        if not os.path.exists(p):
            try:
                urllib.request.urlretrieve(X.BASE.format(n, y, 'schedules' if n == 'cfb_schedule' else n), p)
            except Exception:
                pass
lines = lambda y: dict(zip(L[L.season == y].game_id.astype(int), L[L.season == y].close.astype(float)))
s = X.season_games(2012, {}, None, data); full = X.flags(s, []); fb = set(s[s.hf].home_id) | set(s[s.af].away_id); end = s.date.max() + pd.Timedelta(days=1)
pr = {t: (0. if t in fb else X.FCS) for t in set(s.home_id) | set(s.away_id)}
st = dict(season=2012, fbs_last=sorted(int(t) for t in fb), full_last=sorted(full), qb={}, weights=[.4, 0, .6, 1, 0, 2],
          ratings={k: {str(int(t)): float(v) for t, v in X.fit(s, end, pr, c['col'], 1e9, c['lam']).items()} for k, c in X.SPEC.items()})
rows = []
for y in range(2013, LAST + 1):
    s = X.season_games(y, lines(y), None, data); p = X.predict(st, s, set(s.game_id), local=data, strict=True); f = s.set_index('game_id')
    p['season'], p['slate'], p['hfa'] = y, p.game_id.map(f.slate), p.game_id.map(f.hfa); p['fbs2'] = p.game_id.map(f.hf & f.af); p['fbs'] = p.game_id.map(f.hf | f.af)
    rows.append(p); print(y, len(p), flush=True)
    if y < LAST or '--full' in sys.argv:
        st = X.end_state(st, y, lines(y), data)
d = pd.concat(rows, ignore_index=True); d = d[d.fbs & d.line.notna() & (d.final != 0)].reset_index(drop=True); A = np.array(d.x.tolist(), float); Y = d.final.values.astype(float)
def weights(t):
    m = A[t].std(0); Z = A[t] / m; return np.linalg.solve(Z.T @ Z + 20 * np.eye(A.shape[1]), Z.T @ Y[t]) / m
d['pred'] = np.nan; SHIFT = np.array([1, 1, 1, 0, 1, 0.])     # hfa sits inside x[0:3] and x[4]
for y in range(2015, LAST + 1):
    W = weights((d.season < y).values); q = (d.season == y).values; e = np.where(np.abs(A[q, 1]) > 1e-9, A[q, 4] / np.where(np.abs(A[q, 1]) > 1e-9, A[q, 1], 1), 0)
    h = d.hfa.values[q]; d.loc[q, 'pred'] = A[q] @ W - h * (W[0] + W[1] + W[2] + W[4] * e) + h      # one rating per team + the fixed home field, as build_ratings.py does it
if '--save-state' in sys.argv:
    st['weights'] = [round(float(w), 6) for w in weights((d.season < LAST).values)]; json.dump(st, open(os.path.join(HERE, 'data', 'watch', 'cfb_next_state.json'), 'w'), separators=(',', ':'))
d = d[d.pred.notna()].copy(); d['wk'] = d.groupby('season').slate.rank(method='dense').astype(int)
def grade(d, col):
    d = d.copy(); P, V = d[col], d.line; d['pick'] = P > 0; d['mwp'] = phi(P.abs() / SIG); vh = phi(V / VSIG); d['vwp'] = np.where(d.pick, vh, 1 - vh); d['agree'] = (P > 0) == (V > 0)
    d['ok'] = d.pick == (d.final > 0); d['vok'] = np.where(V == 0, np.nan, (V > 0) == (d.final > 0)); d['ats'] = np.where((d.final != V) & (P != V), (P > V) == (d.final > V), np.nan)
    d['err'], d['verr'], d['gap'], d['best'] = (P - d.final).abs(), (V - d.final).abs(), (P - V).abs(), d.agree & (d.vwp >= .7) & (d.mwp >= .6); return d
def summ(x):
    b, dis = x[x.best], x[~x.agree & (x.line != 0)]; big = x[x.gap >= 7]
    return dict(games=len(x), model_su=x.ok.mean(), vegas_su=x.vok.mean(), model_mae=x.err.mean(), vegas_mae=x.verr.mean(), ats=x.ats.mean(), best_n=len(b), best_hit=b.ok.mean(),
                dis_n=len(dis), dis_model=dis.ok.mean(), big_edge_ats=big.ats.mean(), big_edge_n=len(big))
for nm, c in (('NEW', 'pred'), ('OLD', 'live')):
    x = grade(d, c); T = {f'{a}-{b}': summ(x[x.season.between(a, b)]) for a, b in ((2015, 2020), (2021, LAST))}; print(nm); print(pd.DataFrame(T).T.round(3).to_string())
x = grade(d, 'pred'); o = x[x.season >= LAST - 1]; S = {f'Tune {LAST-3}-{str(LAST-2)[2:]}': x[x.season.between(LAST - 3, LAST - 2)], f'Holdout {LAST-1}': x[x.season == LAST - 1], f'{LAST} to date': x[x.season == LAST],
     'OOS weeks 1-4': o[o.wk <= 4], 'OOS weeks 5+': o[o.wk >= 5], 'OOS close (proj <= 7)': o[o.pred.abs() <= 7]}
r = pd.DataFrame({k: summ(v) for k, v in S.items()}).T; r.to_csv(f'{out}/backtest_summary.csv'); print(r.round(3).to_string())
sets = [('tune', x[x.season.between(LAST - 3, LAST - 2)]), (str(LAST - 1), x[x.season == LAST - 1]), (str(LAST), x[x.season == LAST])]
t = [dict(vegas_min=v, set=n, n=len(b), hit=b.ok.mean(), per_week=len(b) / z.groupby(['season', 'slate']).ngroups) for v in (.65, .7, .75, .8) for n, z in sets for b in [z[z.agree & (z.vwp >= v) & (z.mwp >= .6)]]]
pd.DataFrame(t).to_csv(f'{out}/best_pick_tiers.csv', index=False)
c = o.assign(bin=pd.cut(o.mwp, [.5, .6, .7, .8, .9, 1.0])).groupby('bin', observed=True).agg(n=('ok', 'size'), predicted=('mwp', 'mean'), actual=('ok', 'mean')); c.to_csv(f'{out}/calibration.csv'); print(c.round(3).to_string())
E_ = []
for n, z in sets + [(f'OOS {LAST-1}-{str(LAST)[2:]}', o)]:
    vf = z[np.maximum(z.vwp, 1 - z.vwp) >= .7]; f = z[z.fbs2]; k = f[f.line.abs() <= 14]
    E_.append(dict(set=n, vegas70_n=len(vf), vegas70_hit=vf.vok.mean(), best_n=int(z.best.sum()), best_hit=z[z.best].ok.mean(), fbs_n=len(f), fbs_model=f.ok.mean(), fbs_vegas=f.vok.mean(), comp_n=len(k), comp_model=k.ok.mean(), comp_vegas=k.vok.mean(), comp_ats=k.ats.mean()))
pd.DataFrame(E_).to_csv(f'{out}/backtest_extra.csv', index=False); print(pd.DataFrame(E_).round(3).to_string()); d.drop(columns='x').to_csv(f'{out}/backtest_games.csv', index=False)
