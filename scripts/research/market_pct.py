"""Can the Vegas % and the NFL win % be read better? Closing lines, accuracy only, no bets (Jan 2 2027; results in RESEARCH.md).

    git archive origin/research-lines | tar -x -C <lines dir>       (git fetch --depth 1 origin research-lines:refs/remotes/origin/research-lines)
    games.csv = https://raw.githubusercontent.com/nflverse/nfldata/master/data/games.csv
    python3 scripts/research/market_pct.py vig   <lines dir> <games.csv>     other ways to take the vig out, every league
    python3 scripts/research/market_pct.py combo <lines dir> <games.csv>     spread and moneyline together, hoops and NFL
    python3 scripts/research/market_pct.py nfl   <games.csv> <out.csv>       win % SD for the upgraded model (downloads play-by-play; <out.csv> is reused if it exists)

Tuned on seasons to 2023, held out 2024 on; nfl refits each season on the ones before. Needs numpy, pandas, pyarrow."""
import glob, json, os, re, sys
from statistics import NormalDist
import numpy as np, pandas as pd
np.seterr(all='ignore')
REPO = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
N = np.vectorize(NormalDist().cdf)
imp = lambda m: np.where(m < 0, -m / (100 - m), 100 / (100 + m))      # chance in an American price, vig included
L, S = lambda p: np.log(p / (1 - p)), lambda z: 1 / (1 + np.exp(-z))
ll = lambda p, y: -np.log(np.clip(np.where(y == 1, p, 1 - p), 1e-4, 1))
clip = lambda p: np.clip(p, .001, .999)


def load(lg, lines, games):
    """s season, h and a moneylines, y home won, line home margin the spread expects. Ties and preseason out."""
    if lg == 'nfl':
        g = pd.read_csv(games, low_memory=False)
        g = g[g.home_moneyline.notna() & g.away_moneyline.notna() & g.result.notna() & (g.result != 0)]
        d = pd.DataFrame(dict(s=g.season, h=g.home_moneyline, a=g.away_moneyline, y=(g.result > 0).astype(int), line=g.spread_line))
    else:
        d = pd.concat([pd.read_csv(f).assign(s=int(re.search(r'_(\d{4})\.csv$', f)[1])) for f in sorted(glob.glob(os.path.join(lines, lg + '_*.csv')))])
        if 'type' in d: d = d[d['type'] != 'pre']
        d = d[d.home_ml.notna() & d.away_ml.notna() & (d.home_score != d.away_score) & (d.home_score + d.away_score > 0)]
        d = pd.DataFrame(dict(s=d.s, h=d.home_ml, a=d.away_ml, y=(d.home_score > d.away_score).astype(int), line=-d.close))
    d = d[(abs(d.h) >= 100) & (abs(d.a) >= 100)].astype(dict(h=float, a=float)).reset_index(drop=True)
    d['x'], d['z'] = imp(d.h.values), imp(d.a.values); r = d.x + d.z
    d['prop'] = d.x / r; d['equal'] = clip(d.x - (r - 1) / 2)
    return d[(r > 1) & (r < 1.15)].reset_index(drop=True)


def power(x, y):
    lo, hi = np.full(len(x), .5), np.full(len(x), 3.)
    for _ in range(50):
        m = (lo + hi) / 2; big = x ** m + y ** m > 1; lo = np.where(big, m, lo); hi = np.where(big, hi, m)
    return x ** lo / (x ** lo + y ** lo)


def fit(X, y):
    b = np.zeros(X.shape[1])
    for _ in range(30):
        p = S(X @ b); b += np.linalg.solve((X * (p * (1 - p))[:, None]).T @ X, X.T @ (y - p))
    return b


def show(d, base, P):
    s, w, H = d.s.values, d.y.values, d.s.values >= 2024
    t = lambda g: 0. if len(g) < 2 or g.std() == 0 else g.mean() / g.std(ddof=1) * len(g) ** .5
    for n, p in P.items():
        g = ll(P[base], w) - ll(p, w)
        print(f'  {n:20s} held-out log loss {ll(p, w)[H].mean():.5f} gain {g[H].mean():+.5f} t {t(g[H]):+.2f} | tuning t {t(g[~H]):+.2f} | '
              + ' '.join(f'{u}:{g[s == u].mean():+.5f}' for u in np.unique(s[H])))


def vig(lines, games):
    for lg in ('nfl', 'nba', 'cbb', 'nhl', 'mlb'):
        d = load(lg, lines, games); T = d.s.values <= 2023; w = d.y.values; p = d['prop'].values
        P = {'proportional (live)': p, 'equal split': d['equal'].values, 'power': power(d.x.values, d.z.values)}
        if T.any():
            b = min(np.arange(.8, 1.4, .005), key=lambda k: ll(S(k * L(p)), w)[T].mean()); P[f'stretch x{b:.3f}'] = S(b * L(p))
        print(f'\n{lg}: tuning {T.sum()}, held out {(~T).sum()}'); show(d, 'proportional (live)', P)


def combo(lines, games):
    for lg, sd0, base in (('cbb', 10.7, 'spread'), ('nfl', 13., 'moneyline, usual')):
        d = load(lg, lines, games); d = d[d.line.notna()]
        d = d[~(((d['prop'] - .5) * d.line < 0) & (abs(d.line) >= 2.5))].reset_index(drop=True)      # spread and moneyline on opposite teams: feed error
        T = d.s.values <= 2023; w = d.y.values; sp = lambda q: clip(N(d.line.values / q))
        sd = min(np.arange(9, 16.01, .1), key=lambda q: ll(sp(q), w)[T].mean())
        X = np.c_[L(sp(sd0)), L(d['equal'].values)]; b = fit(X[T], w[T])
        print(f'\n{lg}: tuning {T.sum()}, held out {(~T).sum()}, spread SD {sd0}, weights spread {b[0]:.3f} moneyline {b[1]:.3f}')
        show(d, base, {'spread': sp(sd0), 'moneyline, usual': d['prop'].values, 'moneyline, equal': d['equal'].values, f'spread, SD {sd:.1f}': sp(sd), 'both': S(X @ b)})


def nfl(games, out):
    if not os.path.exists(out):
        sys.path.insert(0, os.path.join(REPO, 'scripts')); import nfl_next as X
        p = json.load(open(os.path.join(REPO, 'data', 'watch', 'nfl_next_params.json'))); TT, Q = X.load_pbp(range(2009, 2027)); g = X.games(games)
        R = [X.predict(g, TT, Q, s, k, p).assign(season=s) for s in range(2013, 2027) for k in sorted(g[(g.season == s) & g.result.notna()].week.unique())]
        pd.concat(R).merge(g[['game_id', 'result']], on='game_id').to_csv(out, index=False)
    d = pd.read_csv(out); d = d[d.result.notna()]; z = d[d.season >= 2020]
    print(f'miss 2020 on: model {abs(z.margin - z.result).mean():.3f}, line {abs(z.line - z.result).mean():.3f}, {len(z)} games')
    d = d[d.result != 0]; w = (d.result > 0).astype(int).values; s = d.season.values; m = d.margin.values
    A = {k: ll(clip(N(m / k)), w) for k in np.arange(10, 18.01, .25)}; base = A[15.5]; new = base.copy(); sd = {}
    for y in range(2020, 2027):
        sd[y] = float(min(A, key=lambda k: A[k][s < y].mean())); new[s == y] = A[sd[y]][s == y]
    H = s >= 2020; g = (base - new)[H]
    print('SD picked', sd); print(f'{H.sum()} games: log loss 15.5 {base[H].mean():.5f}, refit {new[H].mean():.5f}, gain {g.mean():+.5f}, t {g.mean() / g.std(ddof=1) * len(g) ** .5:+.2f}')
    print({int(y): round(float((base - new)[s == y].mean()), 4) for y in sd})


if __name__ == '__main__':
    if len(sys.argv) != 4 or sys.argv[1] not in ('vig', 'combo', 'nfl'): sys.exit(__doc__)
    globals()[sys.argv[1]](*sys.argv[2:])
