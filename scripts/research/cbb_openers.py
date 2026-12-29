"""College hoops openers (Dec 28 2026). Rebuilds the live model walk-forward and bets it at the opening spread.

    python3 -I scripts/research/cbb_openers.py build <research-lines dir> <hoopR parquet dir> <out.csv>
    python3 -I scripts/research/cbb_openers.py test  <out.csv> <season> [season ...]

line numbers are HOME MARGINS (home -3.5 is +3.5). proj uses ratings from games finished two days or more before tip-off, because
the opener is up the evening before; proj_live uses everything through the day before, like the live 8 AM run."""
import json, math, os, sys
import numpy as np, pandas as pd
HERE = os.path.dirname(os.path.abspath(__file__)); sys.path.insert(0, os.path.dirname(HERE))
import next_models as nm
W = os.path.join(os.path.dirname(os.path.dirname(HERE)), 'data', 'watch')
POWER = {'2', '4', '7', '8', '23'}      # ACC, Big East, Big Ten, Big 12, SEC (ESPN conference ids)
MID = {'3', '44', '62', '26', '21', '18', '29'}   # Atlantic 10, Mountain West, American, West Coast, Missouri Valley ...


def build(lines, hb, out):
    st = json.load(open(os.path.join(W, 'cbb_next_state.json'))); mp = json.load(open(os.path.join(W, 'cbb_teams.json')))
    P = dict(lm=(30, .8, .85, .05), sc=(1000, 5., .85, .5)); prior = dict(lm={}, sc={}); res = []
    for y in range(2019, 2028):
        s = pd.read_parquet(f'{hb}/mbb_schedule_{y}.parquet'); g = nm.cbb_games(y, s, pd.read_parquet(f'{hb}/team_box_{y}.parquet'))
        L = pd.read_csv(f'{lines}/cbb_{y}.csv', dtype={'home_id': str, 'away_id': str}); K = {}
        L['d'] = pd.to_datetime(L.start, utc=True).dt.tz_convert('America/New_York').dt.date.astype(str)
        for r in L.itertuples():
            h, a = mp.get(r.home_id), mp.get(r.away_id)
            if not h or not a or r.close != r.close: continue
            K[f'{r.d}_{h}_{a}'] = dict(line=-r.close, bad=int(nm.bad_line(-r.close, r.home_ml, r.away_ml)), open=-r.open if r.open == r.open else np.nan, ml=int(nm.num(r.home_ml) is not None), books=r.books)
        z = []
        for r in g.itertuples():
            q = None
            for dd in (0, 1, -1):
                d = (r.date + pd.Timedelta(days=dd)).date().isoformat()
                for h, a, sg in ((r.home_id, r.away_id, 1), (r.away_id, r.home_id, -1)):
                    if q is None and f'{d}_{h}_{a}' in K: k = K[f'{d}_{h}_{a}']; q = (sg * k['line'], k['bad'], sg * k['open'], k['ml'], k['books'])
            z.append(q or (np.nan,) * 5)
        g[['close', 'bad', 'open', 'ml', 'books']] = z
        g = nm.cbb_targets(g, {i: c for i, c, b in zip(g.id, g.close, g.bad) if c == c and not b}, st['lg3'])
        for side in ('home', 'away'):
            col = f'{side}_conference_id'
            g[side[0] + 'conf'] = g.id.map(dict(zip(s.game_id.astype(str), s[col].astype(str).str.replace('.0', '', regex=False)))) if col in s else ''
        d = g[g.done].copy(); c = st['coef']; days = sorted(d.date.unique()); R = {}
        def rate(t):
            if t not in R:
                x = d[d.date < t]; R[t] = [nm.cbb_ratings(x, k, prior[k], *P[k], t) for k in ('lm', 'sc')] + [set(x.home_id) | set(x.away_id)]
            return R[t]
        def proj(r, t):
            a, b, seen = rate(t); h, w = r.home_id, r.away_id
            if any(k not in a or k not in b for k in (h, w)): return np.nan
            return c[0] * (a[h] - a[w]) + c[1] * (b[h] - b[w]) + (0 if r.neutral else 3.6)
        if y >= 2021:
            d['proj'] = [proj(r, r.date - pd.Timedelta(days=1)) for r in d.itertuples()]; d['proj_live'] = [proj(r, r.date) for r in d.itertuples()]
            res.append(d.assign(season=y))
        end = d.date.max(); n = pd.concat([d.home_id, d.away_id]).value_counts(); new = {}
        for k in ('lm', 'sc'):
            new[k] = {t: v for t, v in nm.cbb_ratings(d, k, prior[k], *P[k], end).items() if n.get(t, 0) >= 10}
        prior = new
        if y == st['season']:
            for k in ('lm', 'sc'):
                t = sorted(set(new[k]) & set(st[k])); print('saved state', y, k, 'teams', len(t), 'spread of the difference', round(float(np.std([new[k][i] - st[k][i] for i in t])), 3))
        print(y, len(d), 'with close', d.close.notna().sum(), 'open', d.open.notna().sum(), flush=True)
    r = pd.concat(res); r[['season', 'id', 'date', 'start', 'home', 'away', 'hconf', 'aconf', 'neutral', 'margin', 'open', 'close', 'bad', 'ml', 'books', 'proj', 'proj_live']].to_csv(out, index=False)


def clean(d):
    """drop games with a number the feed got wrong: close against the moneyline, an opener that is the mirror image of the close, or
    (added after the Dec 28 2026 held-out run) spread and moneyline both on the wrong team: 22 neutral-site games, 20-2 for the model"""
    mirror = (d.open * d.close < 0) & ((d.open - d.close).abs() >= 4)
    turned = ((d.proj + d.close).abs() < (d.proj - d.close).abs()) & (d.close.abs() >= 5) & (d.proj.abs() >= 3)
    return d[(d.bad == 0) & ~mirror & ~turned & ((d.open - d.close).abs() <= 8)]


def tier(r):
    p = (r.hconf in POWER) + (r.aconf in POWER)
    if p: return 'power team in it'
    return 'mid' if (r.hconf in MID) or (r.aconf in MID) else 'small conf only'


def bets(d, gap, col='proj', at='open'):
    e = d[col] - d[at]; b = d[e.abs() >= gap].copy(); e = e[b.index] if b.index.is_unique else None; s = np.sign(e)
    b['r'] = np.sign(s * (b.margin - b[at])); b['clv'] = s * (b.close - b.open); return b


def line(b):
    w, l = int((b.r > 0).sum()), int((b.r < 0).sum()); n = w + l
    if not n: return 'none'
    z = (w / n - 11 / 21) / math.sqrt((11 / 21) * (10 / 21) / n)
    mv = b.clv[b.clv != 0]
    return f'{w}-{l} ({w/n:.1%}) ROI {(w - 1.1*l)/(1.1*n):+.1%} z {z:+.2f} | CLV {b.clv.mean():+.2f}, moved its way {(mv > 0).mean():.0%} of {len(mv)}'


def test(f, seasons):
    a = pd.read_csv(f, dtype={'hconf': str, 'aconf': str, 'id': str}).reset_index(drop=True); a = a[a.season.isin(seasons)].dropna(subset=['open', 'close', 'proj', 'margin'])
    d = clean(a).copy(); d['tier'] = [tier(r) for r in d.itertuples()]
    print('games', len(a), 'clean', len(d)); print('miss: proj', round((d.margin - d.proj).abs().mean(), 3), 'live', round((d.margin - d.proj_live).abs().mean(), 3), 'open', round((d.margin - d.open).abs().mean(), 3), 'close', round((d.margin - d.close).abs().mean(), 3))
    for g in (2, 3, 4, 5, 6): print('gap', g, line(bets(d, g)))
    for g in (3, 5):
        b = bets(d, g)
        for t, x in b.groupby('tier'): print('gap', g, t, line(x))
        for t, x in b.groupby('season'): print('gap', g, t, line(x))
        for t, x in b.groupby(np.where(b.date.str[5:7] == '11', 'Nov', 'Dec on')): print('gap', g, t, line(x))
        for t, x in b.groupby('neutral'): print('gap', g, 'neutral', t, line(x))
        print('gap', g, 'uncleaned', line(bets(a, g))); print('gap', g, 'live ratings', line(bets(d, g, 'proj_live'))); print('gap', g, 'at the close', line(bets(d, g, at='close')))


if __name__ == '__main__':
    build(*sys.argv[2:5]) if sys.argv[1] == 'build' else test(sys.argv[2], [int(x) for x in sys.argv[3:]])
