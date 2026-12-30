"""Kalshi against the sportsbook line, from the git history of data/kalshi.json and data/lines.json (Dec 29 2026).

    git fetch --shallow-since=2026-12-04 origin main      (the clone is shallow by default)
    python3 -I scripts/research/kalshi_vs_book.py build <repo> <out dir>     -> snaps.csv (no results), finals.csv, unmatched.txt
    python3 -I scripts/research/kalshi_vs_book.py results <repo> <out dir> <nflverse games.csv> <cfbfastR cfb_schedule.parquet>   -> results.csv
    python3 -I scripts/research/kalshi_vs_book.py test  <out dir> <first day> <last day> [min gap]
    python3 -I scripts/research/kalshi_vs_book.py follow <out dir> 2026-12-30 <last day>     (planned test, one look: see RESEARCH.md)

One row per saved version per game, before the start only. All margins are HOME margins (book -3.5 is +3.5)."""
import bisect, csv, datetime as dt, json, os, re, subprocess, sys, unicodedata
from zoneinfo import ZoneInfo
ET = ZoneInfo('America/New_York')
FIX = (('state', 'st'), ('saint', 'st'), ('university', ''), ('&', ''), ('mount', 'mt'))


def norm(s):
    s = unicodedata.normalize('NFKD', s or '').encode('ascii', 'ignore').decode().lower()
    for a, b in FIX: s = s.replace(a, b)
    return re.sub(r'[^a-z0-9]', '', s)


def versions(repo, path):
    log = subprocess.run(['git', '-C', repo, 'log', '--format=%H %ct', 'origin/main', '--', path], capture_output=True, text=True, check=True).stdout.split('\n')
    rows = [l.split() for l in log if l][::-1]
    p = subprocess.Popen(['git', '-C', repo, 'cat-file', '--batch'], stdin=subprocess.PIPE, stdout=subprocess.PIPE)
    for h, t in rows:
        p.stdin.write(f'{h}:{path}\n'.encode()); p.stdin.flush()
        head = p.stdout.readline().split()
        if head[-1] == b'missing': continue
        b = p.stdout.read(int(head[2])); p.stdout.read(1)
        try: yield int(t), json.loads(b)
        except ValueError: continue


def ts(s): return int(dt.datetime.fromisoformat(s.replace('Z', '+00:00')).timestamp())


def build(repo, out):
    G, F, seen = {}, {}, []                       # every game: latest start time and the line series; finals; times the book feed was read
    for t, d in versions(repo, 'data/lines.json'):
        seen.append(ts(d['updated']) if d.get('updated') else t)
        for k, g in (d.get('games') or {}).items():
            if g.get('date'):
                o = G.setdefault(k, dict(series={}))
                o.update(home=g['home'], away=g['away'], hn=[norm(x) for x in g.get('hn', [])], an=[norm(x) for x in g.get('an', [])], start=ts(g['date']), nt=g.get('nt', 0))
                for a, sp, tt in g.get('s') or []: o['series'][a] = (sp, tt)
            if g.get('state') == 'post' and g.get('f') and g['f'][0] is not None: F[k] = g['f']
    seen.sort(); idx = {}
    for k, g in G.items():
        g['t'] = sorted(g['series']); d = dt.datetime.fromtimestamp(g['start'], ET).date().isoformat()
        idx.setdefault((k.split('|')[0], d), []).append(k)
    W = csv.writer(open(f'{out}/snaps.csv', 'w', newline='')); miss, hit = {}, set()
    W.writerow('game league day start t home away nt book booktot booktime ph ca ch kx kp kt ktp'.split())
    cache = {}
    for t0, d in versions(repo, 'data/kalshi.json'):
        t = ts(d['updated'])
        i = bisect.bisect_right(seen, t + 300)
        if not i or t - seen[i - 1] > 2400: continue      # book feed not read within 40 minutes: skip
        for lg in ('nba', 'nfl', 'cfb', 'cbb'):
            for g in d['games'].get(lg) or []:
                key = (lg, g['d'], g['a']['n'], g['h']['n'], g['a']['c'], g['h']['c'])
                if key not in cache:
                    a, h, got = {norm(g['a']['n']), norm(g['a']['c'])}, {norm(g['h']['n']), norm(g['h']['c'])}, None
                    c = []
                    for k in idx.get((lg, g['d']), []):
                        o = G[k]; H, A = set(o['hn']) | {norm(o['home'])}, set(o['an']) | {norm(o['away'])}
                        if a & A and h & H: c.append((k, 1))
                        elif a & H and h & A: c.append((k, -1))
                    cache[key] = c[0] if len(c) == 1 else None
                    if not cache[key]: miss[key] = len(c)
                if not cache[key]: continue
                k, sg = cache[key]; o = G[k]; hit.add(k)
                if t >= o['start'] - 300: continue
                j = bisect.bisect_right(o['t'], t + 300)
                if not j: continue
                sp, tot = o['series'][o['t'][j - 1]]
                ph, ca, ch = g.get('ph'), g.get('ca'), g.get('ch')
                if sg < 0: ph, ca, ch = g.get('pa'), ch, ca
                kx = kp = ''
                if g.get('sp'):                    # P(home margin > kx) = kp
                    home = (g['sp']['c'] == g['h']['c']) == (sg > 0)
                    if g['sp']['c'] not in (g['h']['c'], g['a']['c']): pass
                    elif home: kx, kp = g['sp']['x'], g['sp']['p']
                    else: kx, kp = -g['sp']['x'], round(100 - g['sp']['p'], 1)
                T = g.get('tot') or {}
                W.writerow([k, lg, g['d'], o['start'], t, o['home'], o['away'], o['nt'], '' if sp is None else -sp, '' if tot is None else tot, o['t'][j - 1],
                            ph if ph is not None else '', ca or '', ch or '', kx, kp, T.get('x', ''), T.get('p', '')])
    w = csv.writer(open(f'{out}/finals.csv', 'w', newline='')); w.writerow(['game', 'hs', 'as'])
    w.writerows([k, *f] for k, f in F.items())
    open(f'{out}/unmatched.txt', 'w').write('\n'.join(f'{n} {k}' for k, n in sorted(miss.items())))
    print(f'book games {len(G)}, matched {len(hit)}, finals {len(F)}, Kalshi listings not matched {len(miss)}')


SD = dict(sp=dict(nba=13.0, cbb=11.1, nfl=12.4, cfb=15.1), tot=dict(nba=18.0, cbb=16.3, nfl=12.9, cfb=16.0))   # results around the closing line, from the playbook's average misses


def load(out, a, b):
    """Long table: one row per market (spread, total) per saved version. Reversed lines are dropped."""
    import numpy as np, pandas as pd
    from scipy.stats import norm as N
    d = pd.read_csv(f'{out}/snaps.csv'); d = d[(d.day >= a) & (d.day <= b) & (d.start - d.t >= 900)]
    sd = d.league.map(SD['sp']); q = d.ph / 100
    rev = (d.book.abs() >= 2) & ((N.cdf(-d.book / sd) - q).abs() < (N.cdf(d.book / sd) - q).abs())
    print(f'reversed book lines dropped: {d[rev].game.nunique()} games'); d = d[~rev]; L = []
    for m, bk, x, p in (('sp', 'book', 'kx', 'kp'), ('tot', 'booktot', 'kt', 'ktp')):
        z = d[['game', 'league', 'day', 'start', 't', 'booktime']].copy(); z['mkt'] = m; z['sd'] = d.league.map(SD[m]); z['book'], z['x'], z['p'] = d[bk], d[x], d[p]; L.append(z)
    z = pd.concat(L).dropna(); z['imp'] = z.x + z.sd * N.ppf(z.p / 100); z['gap'] = 100 * N.cdf((z.book - z.x) / z.sd) - z.p
    r = pd.read_csv(f'{out}/results.csv').drop_duplicates('game').set_index('game')
    z['y'] = np.where(z.mkt == 'sp', z.game.map(r.hs - r['as']), z.game.map(r.hs + r['as'])); z['hrs'] = (z.start - z.t) / 3600
    return z.dropna(subset=['y']).sort_values(['game', 'mkt', 't'])


def cl(v, g):
    """mean and t, clustered by game"""
    import numpy as np
    n, m = len(v), v.mean(); e = (v - m).groupby(g).sum(); return m, m / (np.sqrt((e ** 2).sum()) / n) if n > 1 else float('nan')


def bets(z, G, delay=0, half=1.0):
    """First version with a gap of G cents or more; back the book's side at Kalshi mid + half cents + taker fee. delay=1 pays the next saved price."""
    import numpy as np
    from scipy.stats import norm as N
    k = z[z.gap.abs() >= G].drop_duplicates(['game', 'mkt']); last = z.drop_duplicates(['game', 'mkt'], keep='last').set_index(['game', 'mkt'])
    if delay:
        rows = []
        for r in k.itertuples():
            n = z[(z.game == r.game) & (z.mkt == r.mkt) & (z.t > r.t)].head(1)
            if len(n) and n.x.iloc[0] == r.x: rows.append((r.Index, n.p.iloc[0]))
        k = k.loc[[i for i, _ in rows]].copy() if k.index.is_unique else k.reset_index(drop=True)
        k['p'] = [p for _, p in rows]
    k = k.copy(); s = np.sign(k.gap); k['side'] = s; k['cost'] = np.where(s > 0, k.p, 100 - k.p) + half; k['fee'] = 7 * k.cost / 100 * (1 - k.cost / 100)
    k['won'] = np.where(s > 0, k.y > k.x, k.y < k.x); k['pl'] = 100 * k.won - k.cost - k.fee; k['roi'] = k.pl / (k.cost + k.fee)
    e = last.loc[list(zip(k.game, k.mkt))]; c = 100 * N.cdf((e['imp'].values - k.x) / k.sd); k['clv'] = np.where(s > 0, c - k.p, k.p - c); k['clvnet'] = k.clv - half - k.fee
    k['ktook'] = s * (e['imp'].values - k['imp']); k['btook'] = -s * (e['book'].values - k.book); k['gpts'] = (k.book - k['imp']).abs()
    return k


def show(k, name):
    if not len(k): return print(f'{name}: none')
    m, t = cl(k.pl, k.game); c, tc = cl(k.clvnet, k.game)
    print(f'{name}: {int(k.won.sum())}-{int((~k.won).sum())}, return {100 * k.pl.sum() / (k.cost + k.fee).sum():+.1f}%, {m:+.2f}c a contract, z {t:.2f} | closing price beat cost by {k.clv.mean():+.2f}c before, {c:+.2f}c after costs (t {tc:.1f}) | gap {k.gpts.mean():.2f} pts, Kalshi closed {k.ktook.mean():.2f}, book closed {k.btook.mean():.2f}')


def miss(z):
    k = z[z.hrs >= 1].drop_duplicates(['game', 'mkt'], keep='last')
    for m in ('sp', 'tot'):
        for lo in (0, 1):
            q = k[(k.mkt == m) & ((k.book - k['imp']).abs() >= lo)]; a, b = (q.y - q.book).abs(), (q.y - q['imp']).abs()
            if len(q) > 2: d, t = cl(a - b, q.game); print(f'  miss 1h out, {m}, {lo}+ pts apart: {len(q)} games, book {a.mean():.3f}, Kalshi {b.mean():.3f} (book minus Kalshi {d:+.3f}, t {t:.1f})')


def results(repo, out, nfl, cfb):
    import pandas as pd
    R = {}
    for r in json.load(open(f'{repo}/data/history.json'))['rows']:
        m = re.match(r'^(.+) (\d+)[–-](.+) (\d+)$', r.get('final') or '') if r['lg'] in ('NBA', 'NCAAB') else None
        if m and m[1] == r['away'] and m[3] == r['home']: R[('cbb' if r['lg'] == 'NCAAB' else 'nba') + '|' + r['key'].split('|')[1]] = (int(m[4]), int(m[2]))
    g = pd.read_csv(nfl); g = g[(g.season >= 2026) & g.home_score.notna() & g.espn.notna()]
    R.update({f'nfl|{int(e)}': (int(h), int(a)) for e, h, a in zip(g.espn, g.home_score, g.away_score)})
    c = pd.read_parquet(cfb); c = c[c.home_score.notna()]
    R.update({f'cfb|{int(i)}': (int(float(h)), int(float(a))) for i, h, a in zip(c.game_id, c.home_score, c.away_score) if float(h) + float(a) > 0})
    for r in csv.DictReader(open(f'{out}/finals.csv')): R.setdefault(r['game'], (int(float(r['hs'])), int(float(r['as']))))
    csv.writer(open(f'{out}/results.csv', 'w', newline='')).writerows([('game', 'hs', 'as')] + [(k, *v) for k, v in R.items()]); print(len(R), 'results')


def follow(z, G=4):
    """Kalshi leads, the book follows: at the first gap of G cents, back Kalshi's side at the BOOK line in the next saved version, -110."""
    import numpy as np, pandas as pd
    B = []
    for r in z[z.gap.abs() >= G].drop_duplicates(['game', 'mkt']).itertuples():
        n = z[(z.game == r.game) & (z.mkt == r.mkt) & (z.t > r.t)]
        if not len(n) or n.t.iloc[0] - r.t > 2400: continue
        s = np.sign(r.imp - r.book); m = s * (r.y - n.book.iloc[0])
        B.append(dict(game=r.game, mkt=r.mkt, league=r.league, day=r.day, pl=100 / 110 if m > 0 else -1. if m < 0 else 0., clv=s * (n.book.iloc[-1] - n.book.iloc[0])))
    k = pd.DataFrame(B); say = lambda q, n: print(f'{n}: {(q.pl > 0).sum()}-{(q.pl < 0).sum()}-{(q.pl == 0).sum()}, return {100 * q.pl.mean():+.1f}%, z {cl(q.pl, q.game)[1]:.2f}, line moved {q.clv.mean():+.2f} pts its way')
    say(k, 'all'); [say(q, f'  {i}') for c in ('mkt', 'league') for i, q in k.groupby(c)]
    h = sorted(k.day)[len(k) // 2]; say(k[k.day < h], f'  before {h}'); say(k[k.day >= h], f'  {h} on')


if __name__ == '__main__':
    if sys.argv[1] == 'build': build(sys.argv[2], sys.argv[3])
    elif sys.argv[1] == 'results': results(*sys.argv[2:6])
    elif sys.argv[1] == 'follow': follow(load(*sys.argv[2:5]))
    else:
        z = load(*sys.argv[2:5]); print(z.game.nunique(), 'games')
        if len(sys.argv) > 5:
            G = float(sys.argv[5]); k = bets(z, G); show(k, f'gap {G}+')
            for c in ('mkt', 'league'): [show(q, f'  {i}') for i, q in k.groupby(c)]
            k['wk'] = k.day.map(lambda x: x < '2026-12-23'); [show(q, '  before Dec 23' if i else '  Dec 23 on') for i, q in k.groupby('wk')]
            show(bets(z.reset_index(drop=True), G, delay=1), '  paid the next saved price'); miss(z)
        else:
            for G in (3, 4, 5, 6): show(bets(z, G), f'gap {G}+')
            miss(z)
