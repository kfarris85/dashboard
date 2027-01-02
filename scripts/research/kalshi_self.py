"""Kalshi against itself: does its winner price disagree with its own spread price, and which side is right? (Jan 1 2027)
Needs snaps.csv and results.csv from kalshi_vs_book.py (build, then results).

    python3 -I scripts/research/kalshi_self.py tune <out dir>                       Dec 5-20, every setting
    python3 -I scripts/research/kalshi_self.py test <out dir> <win|spread> <gap> <first day> <last day>

The link between the two prices is fitted on Dec 5-20 PRICES only, by league: probit(win) = a + b * line + c * probit(spread price).
win = trust the spread, buy the winner contract that looks cheap (saved ask, else mid + 0.7c). spread = trust the winner price, buy the spread at mid + 1c."""
import sys
import numpy as np, pandas as pd
from scipy.stats import norm as N
END = '2026-12-20'


def load(out):
    d = pd.read_csv(f'{out}/snaps.csv').dropna(subset=['ph', 'kx', 'kp']); d = d[(d.start - d.t >= 900) & d.ph.between(10, 90) & d.kp.between(20, 80)].copy()
    r = pd.read_csv(f'{out}/results.csv').drop_duplicates('game').set_index('game'); d['y'] = d.game.map(r.hs - r['as']); d['fair'] = np.nan
    for lg, q in d.groupby('league'):
        X = lambda f: np.c_[np.ones(len(f)), f.kx, N.ppf(f.kp / 100)]
        t = q[q.day <= END]; w = 1 / t.groupby('game').t.transform('size') ** .5
        c = np.linalg.lstsq(X(t) * w.values[:, None], N.ppf(t.ph / 100) * w.values, rcond=None)[0]; d.loc[q.index, 'fair'] = 100 * N.cdf(X(q) @ c)
    d['gap'] = d.ph - d.fair                                  # + : the winner market likes the home team more than the spread market does
    return d.dropna(subset=['y']).query('y != 0').sort_values(['game', 't'])


def bets(d, how, G, delay=0):
    k = d[d.gap.abs() >= G].drop_duplicates('game').copy()
    if delay:
        m = d.merge(k[['game', 't', 'gap', 'kx']].rename(columns=dict(t='t0', gap='g0', kx='x0')), on='game'); m = m[m.t > m.t0].drop_duplicates('game')
        if how == 'spread': m = m[m.kx == m.x0]
        m['gap'] = m.g0; k = m
    last = d.drop_duplicates('game', keep='last').set_index('game'); s = np.sign(k.gap)
    if how == 'win':                                          # gap + : home winner contract dear, buy the away side
        ask = np.where(s > 0, k.ca, k.ch); mid = np.where(s > 0, 100 - k.ph, k.ph); k['cost'] = np.where(np.isnan(ask), mid + .7, ask); k['won'] = np.where(s > 0, k.y < 0, k.y > 0)
        e = k.game.map(last.ph); k['clv'] = np.where(s > 0, 100 - e, e) - mid
    else:                                                     # gap + : the spread is too low on the home team, buy home to cover
        mid = np.where(s > 0, k.kp, 100 - k.kp); k['cost'] = mid + 1; k['won'] = np.where(s > 0, k.y > k.kx, k.y < k.kx)
        sd = k.league.map(dict(nba=13., cbb=11.1, nfl=12.4, cfb=15.1)); i = k.game.map(last.kx) + sd * N.ppf(k.game.map(last.kp) / 100); c = 100 * N.cdf((i - k.kx) / sd); k['clv'] = np.where(s > 0, c, 100 - c) - mid
    k['fee'] = 7 * k.cost / 100 * (1 - k.cost / 100); k['pl'] = 100 * k.won - k.cost - k.fee; k['mid'] = mid
    return k


def say(k, n):
    if len(k) < 2: return print(f'{n}: {len(k)} bets')
    z = k.pl.mean() / (k.pl.std() / len(k) ** .5)
    print(f'{n}: {k.won.sum()}-{(~k.won).sum()}, return {100 * k.pl.sum() / (k.cost + k.fee).sum():+.1f}%, {k.pl.mean():+.2f}c each, z {z:.2f} | paid {k.cost.mean():.1f} + fee {k.fee.mean():.1f}, at mid with no fee {(100 * k.won - k.mid).mean():+.1f}c | price moved {k.clv.mean():+.2f}c its way (t {k.clv.mean() / (k.clv.std() / len(k) ** .5):.1f})')


def miss(d):
    k = d[d.start - d.t >= 3600].drop_duplicates('game', keep='last'); w = k.y > 0; L = lambda p: -np.where(w, np.log(p / 100), np.log(1 - p / 100)); a, b = L(k.ph), L(k.fair)
    for n, m in (('all', k.gap.abs() >= 0), ('2+ apart', k.gap.abs() >= 2)):
        e = (a - b)[m]; print(f'  an hour out, {n}: {m.sum()} games, log loss winner price {a[m].mean():.4f}, from the spread {b[m].mean():.4f}, halfway {L((k.ph + k.fair) / 2)[m].mean():.4f} (t {e.mean() / (e.std() / len(e) ** .5):.2f}, + means spread better)')


if __name__ == '__main__':
    d = load(sys.argv[2])
    if sys.argv[1] == 'tune':
        d = d[d.day <= END]; print(d.game.nunique(), 'games')
        for h in ('win', 'spread'): [say(bets(d, h, G), f'{h} {G}+') for G in (2, 3, 4, 5)]
        miss(d)
    else:
        h, G, a, b = sys.argv[3], float(sys.argv[4]), *sys.argv[5:7]; d = d[(d.day >= a) & (d.day <= b)]; print(d.game.nunique(), 'games'); k = bets(d, h, G); say(k, 'held out')
        for c, v in (('league', k.league), ('day', np.where(k.day < '2026-12-26', 'to Dec 25', 'Dec 26 on')), ('ask', np.where(k.ca.notna(), 'real ask', 'mid + 0.7'))): [say(q, f'  {i}') for i, q in k.groupby(v)]
        say(bets(d, h, G, 1), '  paid the next saved price'); miss(d)
