"""Early lines: every upcoming game priced within 15 minutes of its line posting (Dec 26 2026).

    python3 -I scripts/early_lines.py <repo dir> [--offline <dir of saved ESPN json>] [--test]

The full models run at fixed times (NFL Wednesday, NBA 10 AM and 3 PM, hoops 8 AM), hours or days after the lines open. This runs inside
Live Lines & Alerts, right after live_tracker.py, and prices each new line from the models' newest saved ratings:
  nfl  data/early/nfl.json (early_nfl.py: upgraded margin + total, this week and next); playoffs: data/nfl_ranks.json
  cfb  data/cfb_ranks.json       cbb  data/cbb/power/<newest>.csv (net)       nba  data/nba/power/<newest>.csv (power_now)
  nhl  data/nhl/power.json, win chance only, moneylines read from ESPN here (they aren't in lines.json)
Checked Dec 26 2026 against the full models' own projections: hoops 0.14 pts apart on average (951 games), bowls 0.03 (15), NBA 1.1 (123,
late lineup news), NHL within 2 points of win chance.

  data/early/log.csv     one row per game. The first price (line, projection, side) is written once and never changed; close and result are filled later.
  data/early/board.json  what the Best bets page shows: upcoming games with the line now, plus the graded record.
CLV here = points the line moved toward the model's side after the first price (NHL: percentage points of win chance).
Tracking only: no stars, no picks, no phone alerts, and it feeds no other record. Statistical output, not betting advice.
"""
import csv, datetime as dt, glob, json, math, os, re, sys, urllib.request
from zoneinfo import ZoneInfo

CT = ZoneInfo('America/Chicago')
HOME = {'nfl': 2.1, 'cfb': 3.5, 'nba': 2.1, 'cbb': 3.6}
MAX_AGE = {'nfl': 9, 'cfb': 12, 'nba': 8, 'cbb': 8, 'nhl': 7}     # days; older ratings are not used
NEWS_GAP = {'nfl': 7, 'nba': 7, 'cfb': 8, 'nhl': 12}              # a gap this big is usually a quarterback / star / roster story the ratings can't see
COLS = ['id', 'lg', 'start', 'away', 'home', 'neutral', 'priced', 'first_line', 'open_line', 'first_total', 'proj', 'proj_total', 'side', 'side_num', 'gap',
        'close', 'close_total', 'clv', 'final', 'result']
# Replay of the archived lines, Dec 2 to 25 2026: newest ratings on file before the first line showed up, 3+ points apart.
PAST = {'cbb': dict(n=346, toward=173, away=82, clv=.66, w=178, l=168), 'nba': dict(n=23, toward=5, away=7, clv=-.17, w=14, l=9)}


def jload(p, d=None):
    try:
        return json.load(open(p, encoding='utf-8'))
    except Exception:
        return d


def read(p):
    return list(csv.DictReader(open(p, encoding='utf-8'))) if os.path.exists(p) else []


def num(v):
    try:
        x = float(v)
        return x if math.isfinite(x) else None
    except (TypeError, ValueError):
        return None


# ---------------------------------------------------------------- ratings
def ratings(repo, now):
    """-> {league: dict(asof, by id, by abbr) or None when missing or too old}"""
    D = os.path.join(repo, 'data'); R = {}
    def fresh(lg, day):
        try:
            return (now.date() - dt.date.fromisoformat(str(day)[:10])).days <= MAX_AGE[lg]
        except ValueError:
            return False
    j = jload(os.path.join(D, 'early', 'nfl.json'), {}); R['nfl_games'] = j if j and fresh('nfl', j.get('updated')) else {}
    if j and dt.datetime.fromisoformat(j.get('updated') or '2000-01-01T00:00-06:00') < now - dt.timedelta(days=4):
        R['nfl_games'] = {}
    j = jload(os.path.join(D, 'nfl_ranks.json'), {}); R['nfl'] = dict(asof=j['through'], t={k: v['rating'] for k, v in j['teams'].items()}) if j and fresh('nfl', j.get('through')) else None
    j = jload(os.path.join(D, 'cfb_ranks.json'), {}); R['cfb'] = dict(asof=j['through'], t={k: v['rating'] for k, v in j['teams'].items()}) if j and fresh('cfb', j.get('through')) else None
    for lg, key, col in (('cbb', 'id', 'net'), ('nba', 'team', 'power_now')):
        fs = [f for f in sorted(glob.glob(os.path.join(D, lg, 'power', '*.csv'))) if re.match(r'\d{4}-\d\d-\d\d', os.path.basename(f))]; R[lg] = None
        if fs:
            f = max(fs, key=lambda x: (os.path.basename(x)[:10], '_early' not in x)); day = os.path.basename(f)[:10]; t = {r[key]: num(r[col]) for r in read(f)}
            if fresh(lg, day) and len(t) >= 25:
                R[lg] = dict(asof=day, t={k: v for k, v in t.items() if v is not None})
    j = jload(os.path.join(D, 'nhl', 'power.json'), {}); R['nhl'] = dict(asof=j['asof'], t={k: v['net'] for k, v in j['teams'].items()}) if j and fresh('nhl', j.get('asof')) else None
    return R


NFL_AB = {'WSH': 'WAS', 'LAR': 'LA'}
NHL_AB = {'TB': 'TBL', 'SJ': 'SJS', 'LA': 'LAK', 'NJ': 'NJD', 'UTAH': 'UTA'}


def ct_month(s):
    try:
        return dt.datetime.fromisoformat(str(s).replace('Z', '+00:00')).astimezone(CT).month
    except ValueError:
        return 0


def project(lg, gid, g, R):
    """-> dict(m = home margin, t = total or None, src, note) or None"""
    if lg == 'nfl' and gid in (R['nfl_games'].get('games') or {}):
        x = R['nfl_games']['games'][gid]; note = []
        if x.get('qb_out'):
            note.append(' and '.join(x['qb_out']) + ' listed out')
        return dict(m=x['margin'], t=x.get('total'), src='model', note='; '.join(note))
    T = R.get(lg)
    if not T:
        return None
    ids = g.get('ids') or ['', '']
    if lg in ('cbb', 'cfb'):
        h, a = T['t'].get(ids[0]), T['t'].get(ids[1])
    else:
        ab = NFL_AB if lg == 'nfl' else {}
        h, a = T['t'].get(ab.get(g['home'], g['home'])), T['t'].get(ab.get(g['away'], g['away']))
    if h is None or a is None:
        return None
    hc = HOME[lg]
    if lg == 'cbb':      # Dec 31 2026: by month, like the daily model (next_models.cbb_home)
        m = ct_month(g.get('date')); hc = 4.4 if m in (10, 11) else 3.4 if m == 12 else 2.9 if m else hc
    return dict(m=round(h - a + (0 if g.get('nt') else hc), 1), t=None, src='ratings', note='')


# ---------------------------------------------------------------- hockey (moneyline)
def nhl_games(now, get):
    out = {}
    for k in (-1, 0, 1, 2):
        d = (now + dt.timedelta(days=k)).strftime('%Y%m%d')
        try:
            js = get(f'https://site.api.espn.com/apis/site/v2/sports/hockey/nhl/scoreboard?dates={d}', f'nhl_{d}.json')
        except FileNotFoundError:
            continue
        for e in js.get('events') or []:
            c = (e.get('competitions') or [{}])[0]; s = {x.get('homeAway'): x for x in c.get('competitors') or []}
            if len(s) < 2 or (e.get('season') or {}).get('type') == 1:
                continue
            o = ((c.get('odds') or [{}])[0] or {}).get('moneyline') or {}; st = (e.get('status') or {}).get('type') or {}
            ab = lambda w: (s[w].get('team') or {}).get('abbreviation') or ''
            out[str(e['id'])] = dict(home=ab('home'), away=ab('away'), date=e['date'], nt=int(bool(c.get('neutralSite'))), state=st.get('state'), done=bool(st.get('completed')),
                                     score=(num(s['home'].get('score')), num(s['away'].get('score'))), now=novig(o, 'close'), open=novig(o, 'open'), total=num(((c.get('odds') or [{}])[0] or {}).get('overUnder')))
    return out


def novig(o, when):
    """Home win chance (%) with the vig taken out, or None."""
    p = []
    for w in ('home', 'away'):
        v = ((o.get(w) or {}).get(when) or {}).get('odds'); x = 100.0 if str(v).upper() in ('EVEN', 'EV') else num(v)
        if x is None or abs(x) < 100:
            return None
        p.append(100 / (x + 100) if x > 0 else -x / (100 - x))
    return round(100 * p[0] / sum(p), 1)


def nhl_win(g, R, G):
    """Home win chance from the saved ratings; same back-to-back step as the live model (next_models.nhl_win)."""
    T = R.get('nhl')
    if not T:
        return None
    h, a = (T['t'].get(NHL_AB.get(g[w], g[w])) for w in ('home', 'away'))
    if h is None or a is None:
        return None
    day = lambda x: dt.datetime.fromisoformat(x['date'].replace('Z', '+00:00')).astimezone(CT).date()
    eve = day(g) - dt.timedelta(days=1); tired = {t for x in G.values() if day(x) == eve for t in (x['home'], x['away'])}
    q = .7101 * (h - a) + (0 if g['nt'] else .1324)          # fitted to the live model's own win % (33 games, Dec 2026)
    return round(100 / (1 + math.exp(-q)), 1)


# ---------------------------------------------------------------- the run
def side_of(lg, line, m, g):
    """line = home spread (or home win % for NHL). -> side, its number, gap (points toward that side)"""
    if lg == 'nhl':
        d = m - line
        return (g['home'], line, round(d, 1)) if d >= 0 else (g['away'], round(100 - line, 1), round(-d, 1))
    d = m + line
    return (g['home'], line, round(d, 1)) if d >= 0 else (g['away'], -line, round(-d, 1))


def run(repo, now, get, nhl=True):
    E = os.path.join(repo, 'data', 'early'); os.makedirs(E, exist_ok=True); R = ratings(repo, now); ts = now.timestamp()
    L = (jload(os.path.join(repo, 'data', 'lines.json'), {}) or {}).get('games') or {}
    log = {r['lg'] + '|' + r['id']: r for r in read(os.path.join(E, 'log.csv'))}; board = []; when = lambda s: dt.datetime.fromisoformat(s.replace('Z', '+00:00')).timestamp()
    stamp = now.strftime('%Y-%m-%d %H:%M'); prev = {b['lg'] + '|' + b['id']: b for b in (jload(os.path.join(E, 'board.json'), {}) or {}).get('games') or []}
    known = bool(log)                # the very first run prices lines that were already up: none of those are new
    H = {}
    if nhl and now.month not in (7, 8, 9):
        try:
            H = nhl_games(now, get)
        except Exception as ex:
            print('nhl feed failed:', repr(ex)[:120])
    items = [(k.split('|')[0], k.split('|')[1], g) for k, g in L.items() if k.split('|')[0] in HOME] + [('nhl', i, g) for i, g in H.items()]
    new = graded = 0
    for lg, gid, g in items:
        k = lg + '|' + gid; start = when(g['date']); r = log.get(k)
        if lg == 'nhl':
            line, tot, opn, m = g['now'], g.get('total'), g['open'], nhl_win(g, R, H); p = None if m is None else dict(m=m, t=None, src='ratings', note='')
            fin = g['score'] if g['done'] and None not in g['score'] else None
        else:
            s = [x for x in g.get('s') or [] if x[0] < start]; line = next((x[1] for x in reversed(s) if x[1] is not None), None); tot = next((x[2] for x in reversed(s) if x[2] is not None), None)
            opn = (g.get('o') or [None])[0]; p = project(lg, gid, g, R); fin = g.get('f')
        if start > ts and g.get('state', 'pre') == 'pre' and line is not None and p:
            if r is None:
                sd, n, gap = side_of(lg, line, p['m'], g)
                r = log[k] = {c: '' for c in COLS}; new += 1
                r.update(id=gid, lg=lg, start=g['date'], away=g['away'], home=g['home'], neutral=g.get('nt') or '', priced=stamp, first_line=line, open_line='' if opn is None else opn,
                         first_total='' if tot is None else tot, proj=p['m'], proj_total='' if p['t'] is None else p['t'], side=sd, side_num=n, gap=gap)
            r['start'] = g['date']; sd, n, gap = side_of(lg, line, p['m'], g)
            b = dict(id=gid, lg=lg, start=g['date'], away=g['away'], home=g['home'], line=line, first=num(r['first_line']), open=opn, priced=r['priced'], proj=p['m'], side=sd, num=n, gap=gap,
                     total=tot, proj_total=p['t'], src=p['src'], note=p['note'])
            # moved toward (+) or away from (-) today's side since the first price
            f = num(r['first_line']); b['moved'] = 0 if f is None else round((line - f if sd == g['home'] else f - line) * (1 if lg == 'nhl' else -1), 1)
            seen = g['s'][0][0] if g.get('s') else dt.datetime.strptime(r['priced'], '%Y-%m-%d %H:%M').replace(tzinfo=CT).timestamp()
            if known and ts - seen < 6 * 3600 and (opn is None or opn == line or line == b['first'] and lg == 'nhl'):
                b['fresh'] = 1                                     # posted in the last 6 hours and still at its first number
            if gap >= NEWS_GAP.get(lg, 99):
                b['news'] = 1
            board.append(b)
        if r and not r['result'] and start <= ts:
            if line is not None and lg != 'nhl':
                r['close'] = line; r['close_total'] = '' if tot is None else tot
            elif lg == 'nhl' and not r['close'] and k in prev:
                r['close_total'] = '' if prev[k].get('total') is None else prev[k]['total']     # Dec 27 2026: closing totals for totals_watch.py
                r['close'] = prev[k]['line']                       # ESPN drops the pregame price after puck drop: keep the last one shown
            if fin and r['close'] != '':
                c, f, home = num(r['close']), num(r['first_line']), r['side'] == r['home']; mv = (c - f if home else f - c) * (1 if lg == 'nhl' else -1)
                d = (fin[0] - fin[1]) * (1 if home else -1) + (0 if lg == 'nhl' else num(r['side_num']))
                r.update(clv=round(mv, 1), final=f'{int(fin[1])}-{int(fin[0])}', result='P' if d == 0 else '✓' if d > 0 else '✗'); graded += 1
    rows = sorted(log.values(), key=lambda r: (r['start'], r['lg'], r['id']))
    with open(os.path.join(E, 'log.csv'), 'w', newline='', encoding='utf-8') as h:
        w = csv.DictWriter(h, COLS); w.writeheader(); w.writerows(rows)
    board.sort(key=lambda b: (b['start'], b['id']))
    J = dict(updated=now.isoformat(timespec='minutes'), games=board, record=record(rows), past=PAST,
             ratings={lg: (R['nfl_games'].get('through') if lg == 'nfl' and R['nfl_games'] else (R[lg] or {}).get('asof')) for lg in ('nfl', 'cfb', 'nba', 'cbb', 'nhl')})
    f = os.path.join(E, 'board.json'); json.dump(J, open(f + '.tmp', 'w', encoding='utf-8'), ensure_ascii=False, separators=(',', ':')); os.replace(f + '.tmp', f)
    print(f'early lines: {len(board)} upcoming, {new} newly priced, {graded} graded'); return J, rows


def record(rows):
    """Per league, all first prices and those 3+ points off (NHL: 5+ points of win chance)."""
    out = {}
    for lg in ('nfl', 'cfb', 'nba', 'cbb', 'nhl'):
        x = [r for r in rows if r['lg'] == lg and r['result'] and num(r['clv']) is not None]
        for lab, need in (('all', 0), ('big', 5 if lg == 'nhl' else 3)):
            y = [r for r in x if num(r['gap']) >= need]
            if y:
                c = [num(r['clv']) for r in y]
                out.setdefault(lg, {})[lab] = dict(n=len(y), clv=round(sum(c) / len(c), 2), toward=sum(v > 0 for v in c), away=sum(v < 0 for v in c), w=sum(r['result'] == '✓' for r in y), l=sum(r['result'] == '✗' for r in y))
    return out


def web(url, name):
    for i in range(3):
        try:
            return json.load(urllib.request.urlopen(urllib.request.Request(url, headers={'User-Agent': 'Mozilla/5.0 kfarris85-dashboard'}), timeout=20))
        except Exception:
            if i == 2:
                raise


def selftest():
    import tempfile, shutil
    t = tempfile.mkdtemp(); D = os.path.join(t, 'data'); T0 = dt.datetime(2026, 12, 26, 12, 0, tzinfo=CT); s0 = int(T0.timestamp()) - 60
    for d in ('early', 'nhl', 'nba/power', 'cbb/power'):
        os.makedirs(os.path.join(D, d))
    J = lambda f, o: json.dump(o, open(os.path.join(D, f), 'w'))
    J('nfl_ranks.json', dict(through='2026-12-24', teams={'WAS': dict(rating=3), 'KC': dict(rating=5)})); J('cfb_ranks.json', dict(through='2026-12-01', teams={}))
    J('nhl/power.json', dict(asof='2026-12-24', teams={'TBL': dict(net=.5), 'BOS': dict(net=0)}))
    J('early/nfl.json', dict(updated='2026-12-26T09:10-06:00', through='2026-12-24', games={'2': dict(margin=6.0, total=44.0, qb_out=['X'])}))
    open(os.path.join(D, 'cbb/power/2026-12-26.csv'), 'w').write('id,net\n' + ''.join(f'{i},{i}\n' for i in range(40)))
    game = lambda s, start='2026-12-28T01:00Z', **k: dict(home='KC', away='WSH', date=start, state='pre', s=s, ids=['30', '20'], nt=0, **k)
    J('lines.json', dict(games={'nfl|1': game([[s0, -1.0, 44]]), 'nfl|2': game([[s0, -2.5, 44]], o=[-1, 45]), 'cbb|3': dict(game([[s0, -10, 140]]), nt=1), 'cfb|4': game([[s0, -3, 40]]), 'nfl|5': game([[s0, None, 44]])}))
    ml = lambda h, a, st='pre', sc=(0, 0): dict(events=[dict(id='9', date='2026-12-27T00:00Z', season=dict(type=2), status=dict(type=dict(state=st, completed=st == 'post')), competitions=[dict(
        competitors=[dict(homeAway='home', score=sc[0], team=dict(abbreviation='TB')), dict(homeAway='away', score=sc[1], team=dict(abbreviation='BOS'))],
        odds=[dict(moneyline=dict(home=dict(close=dict(odds=h)), away=dict(close=dict(odds=a))))] if h else [None])])])
    def feed(js):
        def g(u, n):
            if n != 'nhl_20261226.json': raise FileNotFoundError(n)
            return js
        return g
    j, rows = run(t, T0, feed(ml('-110', '-110'))); B = {b['lg'] + b['id']: b for b in j['games']}
    assert set(B) == {'nfl1', 'nfl2', 'cbb3', 'nhl9'}, set(B)                                    # stale cfb ratings and a missing spread are skipped
    assert (B['nfl1']['proj'], B['nfl1']['side'], B['nfl1']['gap']) == (4.1, 'KC', 3.1)          # ratings: 5 - 3 + 2.1, WSH -> WAS
    assert (B['nfl2']['proj'], B['nfl2']['gap'], B['nfl2']['proj_total'], B['nfl2']['note']) == (6.0, 3.5, 44.0, 'X listed out')
    assert (B['cbb3']['proj'], B['cbb3']['side'], B['cbb3']['num'], B['cbb3']['gap']) == (10, 'KC', -10, 0)   # neutral: no home edge
    assert B['nhl9']['line'] == 50 and B['nhl9']['proj'] == 62.0 and B['nhl9']['side'] == 'TB', B['nhl9']
    L = jload(os.path.join(D, 'lines.json')); L['games']['nfl|1']['s'].append([s0 + 3600, -3.0, 45]); J('lines.json', L)
    j, rows = run(t, T0 + dt.timedelta(hours=2), feed(ml('-150', '+130'))); b = {b['lg'] + b['id']: b for b in j['games']}['nfl1']
    r = {r['lg'] + r['id']: r for r in rows}['nfl1']; assert str(r['first_line']) == '-1.0' and b['line'] == -3 and b['moved'] == 2 and b['gap'] == 1.1, (r, b)   # first price never changes
    L['games']['nfl|1']['s'].append([s0 + 200000, -20, 45]); L['games']['nfl|1'].update(state='post', f=[24, 20]); J('lines.json', L)       # in-game line must be ignored
    j, rows = run(t, dt.datetime(2026, 12, 27, 6, tzinfo=CT), feed(ml(None, None, 'post', (2, 3)))); h = {r['lg'] + r['id']: r for r in rows}['nhl9']
    assert h['result'] == '✗' and h['close'] == 58.0 and h['clv'] == 8.0 and h['final'] == '3-2', h      # -150/+130 = 58.0%, last price before the puck dropped
    j, rows = run(t, dt.datetime(2026, 12, 28, 6, tzinfo=CT), feed(ml(None, None))); x = {r['lg'] + r['id']: r for r in rows}['nfl1']
    assert (x['close'], x['clv'], x['result'], x['final']) == (-3.0, 2.0, '✓', '20-24'), x
    assert j['record']['nfl']['big'] == dict(n=1, clv=2.0, toward=1, away=0, w=1, l=0) and j['record']['nhl']['big']['l'] == 1, j['record']
    shutil.rmtree(t); print('early_lines self-test ok')


if __name__ == '__main__':
    if '--test' in sys.argv:
        selftest(); sys.exit()
    OFF = sys.argv[sys.argv.index('--offline') + 1] if '--offline' in sys.argv else None
    run(sys.argv[1], dt.datetime.now(CT), (lambda u, n: json.load(open(os.path.join(OFF, n)))) if OFF else web)
