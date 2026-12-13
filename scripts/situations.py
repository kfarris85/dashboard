"""Situations scan (Dec 12 2026): does the model beat the line in any specific spot?

    python3 -I scripts/situations.py <repo dir>

Takes every graded pick in data/history.json, adds what's knowable before the game (spread side underdog/favorite,
home/road, spread size, side = the moneyline pick, rest days from the box-score caches, neutral site and ranked teams
from the college hoops pick files, the model's total gap and lean) and grades spreads and totals in each situation
against the -110 break-even (52.38%). About 60 situations are tested, so luck alone makes a few look good: a situation
is only PROVEN with n >= 100, z >= 2.33 (1% one-sided) and both halves of the season above break-even.
Writes data/situations.json only when the results change (no commit just for a new timestamp).
The Best bets tab shows the table and tags today's picks that match a proven situation.
"""
import sys, os, json, csv, glob, math, re, collections, datetime as dt

REPO = sys.argv[1] if len(sys.argv) > 1 else '.'
D = os.path.join(REPO, 'data')
BE = 110 / 210
HL = {'NCAAB': 'cbb', 'NCAA': 'cfb', 'NBA': 'nba', 'NFL': 'nfl', 'NHL': 'nhl', 'MLB': 'mlb'}
PROVEN_N, PROVEN_Z, MIN_N = 100, 2.33, 40

H = json.load(open(os.path.join(D, 'history.json')))['rows']
box, tg = {}, collections.defaultdict(list)
for lg in ['cbb', 'nba', 'nhl', 'nfl', 'cfb']:
    try:
        G = json.load(open(os.path.join(D, f'{lg}_box_cache.json')))['games']
    except Exception:
        continue
    for gid, g in G.items():
        try:
            d = dt.date(int(g['d'][:4]), int(g['d'][4:6]), int(g['d'][6:]))
        except Exception:
            continue
        ts = list(g['t'] if isinstance(g['t'], list) else g['t'].keys())
        box[(lg, gid)] = dict(d=d, t=ts, h=g.get('h'))
        for t in ts:
            tg[(lg, t)].append(d)
for k in tg:
    tg[k].sort()


def rest(lg, t, d):
    prev = [x for x in tg[(lg, t)] if x < d]
    return (d - prev[-1]).days - 1 if prev else None


cbbp = {}
for f in glob.glob(os.path.join(D, 'cbb', 'picks', '*.csv')):
    for r in csv.DictReader(open(f)):
        cbbp[r['Game ID']] = r
rows = []
for r in H:
    lg = HL.get(r['lg'])
    if not lg:
        continue
    gid = r['key'].split('|')[1]
    d = dt.date.fromisoformat(r['date'])
    x = dict(lg=lg, d=d, home=r['home'], away=r['away'], pick=r['pick'])
    m = re.match(r'^(.*\S)\s+([+-]?\d+(?:\.\d+)?)$', r.get('spreadPick') or '')
    if m and r.get('ats') in ('✓', '✗'):
        x.update(st=m.group(1), sn=float(m.group(2)), ats=r['ats'] == '✓')
    if r.get('ou') in ('✓', '✗') and r.get('fTotal') not in (None, '') and r.get('mTotal') not in (None, ''):
        x.update(tot=r['ou'] == '✓', lean=r.get('lean'), te=abs(float(r['fTotal']) - float(r['mTotal'])))
    b = box.get((lg, gid))
    if b and b['h'] and 'st' in x:
        hid = b['h']; aid = next((t for t in b['t'] if t != hid), None)
        me, op = (hid, aid) if x['st'] == r['home'] else (aid, hid)
        x['rme'] = rest(lg, me, b['d']) if me else None
        x['rop'] = rest(lg, op, b['d']) if op else None
    p = cbbp.get(gid)
    if p:
        x['neutral'] = p.get('Neutral') == 'Y'
        x['ranked'] = bool(p.get('Away Rank') or p.get('Home Rank'))
    rows.append(x)

# situations: (id, label, market, test). 'spec' lets the page match today's picks (rest/neutral/ranked can't be matched there)
S = []
def add(i, lab, mk, f, spec=None):
    S.append((i, lab, mk, f, spec))
add('ats_all', 'Every spread pick', 'ats', lambda x: True, {})
add('ats_dog', 'Spread side is the underdog', 'ats', lambda x: x['sn'] > 0, {'dog': 1})
add('ats_fav', 'Spread side is the favorite', 'ats', lambda x: x['sn'] < 0, {'dog': 0})
add('ats_home', 'Spread side is the home team', 'ats', lambda x: x['st'] == x['home'], {'home': 1})
add('ats_road', 'Spread side is the road team', 'ats', lambda x: x['st'] == x['away'], {'home': 0})
add('ats_homedog', 'Home underdog', 'ats', lambda x: x['st'] == x['home'] and x['sn'] > 0, {'home': 1, 'dog': 1})
add('ats_roaddog', 'Road underdog', 'ats', lambda x: x['st'] == x['away'] and x['sn'] > 0, {'home': 0, 'dog': 1})
add('ats_roadfav', 'Road favorite', 'ats', lambda x: x['st'] == x['away'] and x['sn'] < 0, {'home': 0, 'dog': 0})
add('ats_homefav', 'Home favorite', 'ats', lambda x: x['st'] == x['home'] and x['sn'] < 0, {'home': 1, 'dog': 0})
for lo, hi in [(0, 3), (3, 7), (7, 12), (12, 99)]:
    add(f'ats_sp{lo}', f'Spread {lo}–{hi if hi < 99 else "+"} pts', 'ats', (lambda lo, hi: lambda x: lo <= abs(x['sn']) < hi)(lo, hi), {'smin': lo, 'smax': hi})
add('ats_same', 'Spread side = the moneyline pick', 'ats', lambda x: x['st'] == x['pick'], {'same': 1})
add('ats_split', 'Spread side ≠ the moneyline pick', 'ats', lambda x: x['st'] != x['pick'], {'same': 0})
add('ats_restplus', 'Spread side has more rest', 'ats', lambda x: x.get('rme') is not None and x.get('rop') is not None and x['rme'] - x['rop'] >= 1)
add('ats_restminus', 'Spread side has less rest', 'ats', lambda x: x.get('rme') is not None and x.get('rop') is not None and x['rme'] - x['rop'] <= -1)
add('ats_oppb2b', 'Opponent on a back-to-back', 'ats', lambda x: x.get('rop') == 0)
add('ats_meb2b', 'Spread side on a back-to-back', 'ats', lambda x: x.get('rme') == 0)
add('ats_neutral', 'Neutral site (college hoops)', 'ats', lambda x: bool(x.get('neutral')))
add('ats_ranked', 'Ranked team playing (college hoops)', 'ats', lambda x: bool(x.get('ranked')))
add('tot_all', 'Every total lean', 'tot', lambda x: True, {})
add('tot_over', 'Leans Over', 'tot', lambda x: x['lean'] == 'Over', {'lean': 'Over'})
add('tot_under', 'Leans Under', 'tot', lambda x: x['lean'] == 'Under', {'lean': 'Under'})
for lo, hi in [(0, 3), (3, 6), (6, 10), (10, 99)]:
    rng = f'{lo}–{hi if hi < 99 else "+"}'
    add(f'tot_g{lo}', f'Model total {rng} pts off', 'tot', (lambda lo, hi: lambda x: lo <= x['te'] < hi)(lo, hi), {'gmin': lo, 'gmax': hi})
    add(f'tot_o{lo}', f'Over, model {rng} pts above', 'tot', (lambda lo, hi: lambda x: x['lean'] == 'Over' and lo <= x['te'] < hi)(lo, hi), {'lean': 'Over', 'gmin': lo, 'gmax': hi})
    add(f'tot_u{lo}', f'Under, model {rng} pts below', 'tot', (lambda lo, hi: lambda x: x['lean'] == 'Under' and lo <= x['te'] < hi)(lo, hi), {'lean': 'Under', 'gmin': lo, 'gmax': hi})

dates = sorted(x['d'] for x in rows)
mid = dates[len(dates) // 2] if dates else None
out = []
for lg in ['all', 'cbb', 'nba', 'nfl', 'cfb', 'nhl']:
    R = [x for x in rows if lg == 'all' or x['lg'] == lg]
    for sid, lab, mk, f, spec in S:
        xs = [x for x in R if mk in x and ('sn' in x or mk == 'tot') and f(x)]
        n = len(xs)
        if n < MIN_N:
            continue
        w = sum(x[mk] for x in xs)
        a = [x[mk] for x in xs if x['d'] < mid]; b = [x[mk] for x in xs if x['d'] >= mid]
        pa = sum(a) / len(a) if a else None; pb = sum(b) / len(b) if b else None
        z = (w / n - BE) / math.sqrt(BE * (1 - BE) / n)
        both = pa is not None and pb is not None and pa > BE and pb > BE
        status = 'proven' if n >= PROVEN_N and z >= PROVEN_Z and both else 'watch' if both and w / n > BE else ''
        out.append(dict(id=sid, lg=lg, label=lab, market=mk, n=n, w=w, pct=round(100 * w / n, 1), z=round(z, 2),
                        half1=None if pa is None else round(100 * pa, 1), n1=len(a), half2=None if pb is None else round(100 * pb, 1), n2=len(b),
                        status=status, spec=spec))

# ---- opening line (Dec 12 2026): the model's side vs the FIRST line we saw, graded there and at the close ----
# data/lines_archive keeps every game's line history; the model margin comes from the pick files (Proj Home - Proj Away).
arc = {}
for f in glob.glob(os.path.join(D, 'lines_archive', '*.json')):
    try:
        arc.update(json.load(open(f)))
    except Exception:
        pass
for k, g in (json.load(open(os.path.join(D, 'lines.json'))).get('games') or {}).items() if os.path.exists(os.path.join(D, 'lines.json')) else []:
    if k not in arc or len(g.get('s') or []) > len(arc[k].get('s') or []):
        arc[k] = g
finals = {}
for r in H:
    lg = HL.get(r['lg']); m = re.match(r'^(.+?)\s+(\d+)\s*[–-]\s*(.+?)\s+(\d+)$', r.get('final') or '')
    if lg and m:
        sc = {m.group(1): int(m.group(2)), m.group(3): int(m.group(4))}
        if r['home'] in sc and r['away'] in sc:
            finals[(lg, r['key'].split('|')[1])] = (sc[r['home']] - sc[r['away']], dt.date.fromisoformat(r['date']))
op_rows = []
for lg in ['cbb', 'nba']:
    mm = {}
    for f in sorted(glob.glob(os.path.join(D, lg, 'picks', '*.csv'))):
        for p in csv.DictReader(open(f)):
            try:
                mm[p['Game ID']] = float(p['Proj Home']) - float(p['Proj Away'])
            except Exception:
                pass
    for gid, mod in mm.items():
        g = arc.get(f'{lg}|{gid}'); fin = finals.get((lg, gid))
        if not g or not fin or not g.get('s'):
            continue
        try:
            start = dt.datetime.fromisoformat(str(g['date']).replace('Z', '+00:00')).timestamp()
        except Exception:
            continue
        pre = [x for x in g['s'] if x[0] < start and x[1] is not None]
        if not pre:
            continue
        op_rows.append(dict(lg=lg, mod=mod, op=pre[0][1], cl=pre[-1][1], margin=fin[0], d=fin[1]))


def cov(home_side, line, margin):
    v = margin + line if home_side else -(margin + line)
    return None if v == 0 else v > 0


opener = []
for lg in ['cbb', 'nba']:
    R = [x for x in op_rows if x['lg'] == lg]
    if not R:
        continue
    mid2 = sorted(x['d'] for x in R)[len(R) // 2]
    for gmin in [3, 4, 5]:
        xs = [x for x in R if abs(x['mod'] + x['op']) >= gmin]
        a = [(cov(x['mod'] + x['op'] > 0, x['op'], x['margin']), x['d']) for x in xs]; a = [t for t in a if t[0] is not None]
        c = [cov(x['mod'] + x['op'] > 0, x['cl'], x['margin']) for x in xs]; c = [t for t in c if t is not None]
        mv = [(-(x['cl'] - x['op']) if x['mod'] + x['op'] > 0 else (x['cl'] - x['op'])) for x in xs]
        if len(a) < 20:
            continue
        n = len(a); w = sum(t[0] for t in a); z = (w / n - BE) / math.sqrt(BE * (1 - BE) / n)
        h1 = [t[0] for t in a if t[1] < mid2]; h2 = [t[0] for t in a if t[1] >= mid2]
        p1 = sum(h1) / len(h1) if h1 else None; p2 = sum(h2) / len(h2) if h2 else None
        both = p1 is not None and p2 is not None and p1 > BE and p2 > BE
        tow, away = sum(v > 0 for v in mv), sum(v < 0 for v in mv)
        status = 'proven' if n >= PROVEN_N and z >= PROVEN_Z and both else 'watch' if both and w / n > BE else ''
        opener.append(dict(id=f'open_g{gmin}', lg=lg, label=f'Model side vs the opening line, {gmin}+ pts off', market='open', n=n, w=w,
                           pct=round(100 * w / n, 1), z=round(z, 2), half1=None if p1 is None else round(100 * p1, 1), half2=None if p2 is None else round(100 * p2, 1),
                           close_pct=round(100 * sum(c) / len(c), 1) if c else None, moved_toward=tow, moved_away=away,
                           avg_move=round(sum(mv) / len(mv), 2), status=status, spec=None))
out.extend(opener)
out.sort(key=lambda r: -r['z'])
res = {'tested': len(out), 'graded_picks': len(rows), 'split_date': str(mid), 'break_even': round(100 * BE, 2),
       'bar': f'at least {PROVEN_N} picks, a z of {PROVEN_Z} or more, and both halves of the season above break-even',
       'proven': [r for r in out if r['status'] == 'proven'], 'rows': out, 'opener': opener}
path = os.path.join(D, 'situations.json')
try:
    old = json.load(open(path)); old.pop('updated', None)
except Exception:
    old = None
if old == res:
    print('situations: unchanged')
else:
    res['updated'] = dt.datetime.now(dt.timezone.utc).isoformat(timespec='seconds')
    json.dump(res, open(path, 'w'), separators=(',', ':'), ensure_ascii=False)
    print(f"situations: {len(out)} tested, {len(res['proven'])} proven, {sum(r['status'] == 'watch' for r in out)} watching")
