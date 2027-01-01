"""Kalshi's price at pick time as the anchor for the live hoops and NBA models, instead of the book line (Dec 31 2026).

Needs snaps.csv and finals.csv from: kalshi_vs_book.py build <repo> <out dir>   (fetch history first, see that file)
    python3 -I scripts/research/kalshi_morning.py tune <repo> <out dir>     Dec 5-17 only
    python3 -I scripts/research/kalshi_morning.py held <repo> <out dir> <cell=form:weight> ...   Dec 18-29, one look
Tuned settings used Dec 31: cbb-sp=0,K,0 cbb-tot=0,A,0 nba-sp=0,A,.4 nba-tot=.3,K,.3 (B book, K Kalshi, A average; weights are the model share).
Everything is taken from the last saved version at or before the minute the picks were logged (hoops about 8:11 AM CT, NBA about 3:07 PM CT)."""
import csv, datetime as dt, glob, json, os, re, sys
from zoneinfo import ZoneInfo
import numpy as np, pandas as pd
from scipy.stats import norm as N
CT = ZoneInfo('America/Chicago')
SD = dict(sp=dict(nba=13.0, cbb=11.1), tot=dict(nba=18.0, cbb=16.3))
CELLS = [('cbb', 'sp'), ('cbb', 'tot'), ('nba', 'sp'), ('nba', 'tot')]
W = [round(.1 * i, 1) for i in range(11)]
num = lambda x: float(x) if x not in ('', None) else np.nan


def table(repo, out, a, b):
    d = pd.read_csv(f'{out}/snaps.csv'); d = d[d.league.isin(['nba', 'cbb'])]; s = d.league.map(SD['sp']); q = d.ph / 100
    d = d[~((d.book.abs() >= 2) & ((N.cdf(-d.book / s) - q).abs() < (N.cdf(d.book / s) - q).abs()))]      # reversed book lines
    by = {k: g.sort_values('t') for k, g in d.groupby('game')}
    fin = {}
    for r in json.load(open(f'{repo}/data/history.json'))['rows']:
        m = re.match(r'^(.+) (\d+)[–-](.+) (\d+)$', r.get('final') or '')
        if r['lg'] in ('NBA', 'NCAAB') and m and m[1] == r['away'] and m[3] == r['home']: fin[('cbb' if r['lg'] == 'NCAAB' else 'nba') + '|' + r['key'].split('|')[1]] = (int(m[4]), int(m[2]))
    for r in csv.DictReader(open(f'{out}/finals.csv')): fin.setdefault(r['game'], (float(r['hs']), float(r['as'])))
    R, why = {}, {}
    for lg in ('cbb', 'nba'):
        for f in sorted(glob.glob(f'{repo}/data/{lg}/clv/picks_*.csv')):
            day = f[-14:-4] if 'early' not in f else f[-20:-10]
            if not a <= day <= b: continue
            cap = {r['game_key']: r['captured_at_ct'] for r in csv.DictReader(open(f))}
            p = f.replace('/clv/picks_', '/picks/')
            if not os.path.exists(p): continue
            for r in csv.DictReader(open(p)):
                k, no = f"{lg}|{r['Game ID']}", lambda x: why.__setitem__((lg, x), why.get((lg, x), 0) + 1)
                if r['Game ID'] not in cap: no('no log time'); continue
                if k not in by: no('no Kalshi match'); continue
                if k not in fin: no('no final'); continue
                t = dt.datetime.strptime(cap[r['Game ID']], '%Y-%m-%d %H:%M').replace(tzinfo=CT).timestamp() + 59
                g = by[k]; n = g[g.t <= t]; e = g.iloc[-1]
                if not len(n) or t - n.t.iloc[-1] > 7200 or t > g.start.iloc[0]: no('no price within 2 hours before'); continue
                n = n.iloc[-1]; hs, as_ = fin[k]; pm = num(r['Proj Home']) - num(r['Proj Away']); pt = num(r.get('Model Total') or r.get('Formula Total'))
                for m, y, M, bk, x, pr in (('sp', hs - as_, pm, 'book', 'kx', 'kp'), ('tot', hs + as_, pt, 'booktot', 'kt', 'ktp')):
                    if np.isnan(n[x]) or np.isnan(n[bk]) or np.isnan(M) or not 15 <= n[pr] <= 85: no(m + ': a number is missing or off balance'); continue
                    R[k, m] = dict(game=k, lg=lg, mkt=m, day=day, y=y, M=M, B=n[bk], K=n[x] + SD[m][lg] * N.ppf(n[pr] / 100), C=e[bk])
    print('left out:', why); z = pd.DataFrame(R.values()); z['A'] = (z.B + z.K) / 2; return z


def t_(v, g=None):
    v = v.dropna(); e = (v - v.mean()) if g is None else (v - v.mean()).groupby(g.loc[v.index]).sum()
    return v.mean(), v.mean() / (np.sqrt((e ** 2).sum()) / len(v))


err = lambda q, L, w: (q.y - (w * q.M + (1 - w) * q[L])).abs()
if __name__ == '__main__':
    tune = sys.argv[1] == 'tune'; z = table(sys.argv[2], sys.argv[3], *(('2026-12-05', '2026-12-17') if tune else ('2026-12-18', '2026-12-29')))
    pick = dict(x.split('=') for x in sys.argv[4:]); P = []
    for lg, m in CELLS:
        q = z[(z.lg == lg) & (z.mkt == m)]; print(f'{lg} {m}: {len(q)} games, {(q.K - q.B).abs().mean():.2f} pts apart; miss model {err(q, "M", 1).mean():.3f}, book {err(q, "B", 0).mean():.3f}, Kalshi {err(q, "K", 0).mean():.3f}, last book line {(q.y - q.C).abs().mean():.3f}')
        if tune:
            for L in 'BKA': print('   ', L, ' '.join(f'{err(q, L, w).mean():.3f}' for w in W))
        else:                                   # cell=book weight,form,weight
            wb, L, w = pick[f'{lg}-{m}'].split(','); q = q.copy(); q['live'], q['old'], q['new'] = err(q, 'M', 1), err(q, 'B', float(wb)), err(q, L, float(w)); P.append(q)
            print('    live %.3f, model with book %.3f, model with Kalshi %.3f' % (q.live.mean(), q.old.mean(), q.new.mean()), '| gain over book blend %+.3f, t %.1f' % t_(q.old - q.new))
        v = (q.C - q.B).abs() - (q.C - q.K).abs(); print('    distance to the last book line: book %.3f, Kalshi %.3f, t %.1f' % ((q.C - q.B).abs().mean(), (q.C - q.K).abs().mean(), t_(v)[1]))
    if P:
        q = pd.concat(P, ignore_index=True)
        for n, r in (('ALL', q), ('Dec 18-23', q[q.day < '2026-12-24']), ('Dec 24-29', q[q.day >= '2026-12-24'])):
            print(f'{n}: {r.game.nunique()} games, {len(r)} numbers, live {r.live.mean():.3f}, book blend {r.old.mean():.3f}, Kalshi blend {r.new.mean():.3f} | over book blend %+.3f t %.1f' % t_(r.old - r.new, r.game), '| over live %+.3f t %.1f' % t_(r.live - r.new, r.game))
