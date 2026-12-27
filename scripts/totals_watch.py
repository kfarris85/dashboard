"""Closing-line value and records for game totals (Dec 27 2026). Tracking only: no leans, no stars, changes no pick.

    python3 -I scripts/totals_watch.py <repo>          print the table
    python3 -I scripts/totals_watch.py --test          offline checks

Side = over when the model's saved total is above the market total saved with it, under when below, whether or not the model shows a lean.
Hockey uses the lean itself: it comes from the chance of going over, which can differ from the average when the two are close.
CLV = points the total then moved toward that side, from the pick-time number to the last one before the start.
O/U = that side graded at the pick-time number. Nothing is stored here: it is rebuilt from files that are never rewritten:
  nba, cbb, cfb  data/history.json (pick-time totals), closing totals from data/lines.json + data/lines_archive/
  nfl            data/watch/nfl_totals.csv (the upgraded projection when first logged, against the total then)
  nhl            data/nhl/picks/*.csv + data/nhl/results/*.csv, closing totals from data/early/log.csv (kept since Dec 27 2026)
watch.py puts the result in data/watch/summary.json ("totals")."""
import csv, datetime as dt, glob, json, math, os, re, sys
BE = 110 / 210
BIG = dict(nfl=4, cfb=6, nba=6, cbb=6, nhl=.5)       # a "big" gap between the model's total and the market's
LG = dict(NBA='nba', NCAAB='cbb', NCAA='cfb')


def num(v):
    try:
        x = float(v); return x if math.isfinite(x) else None
    except (TypeError, ValueError):
        return None


def read(f):
    return list(csv.DictReader(open(f, encoding='utf-8-sig'))) if os.path.exists(f) else []


def closing(D):
    """{'nba|<game id>': last total posted before the start}, finished or started games only. College football also by
    'cfb|<date CT>|<away abbr>|<home abbr>', because its record is kept by team name and not by game id"""
    G = {}
    for f in sorted(glob.glob(os.path.join(D, 'lines_archive', '*.json'))) + [os.path.join(D, 'lines.json')]:
        try:
            j = json.load(open(f, encoding='utf-8'))
        except Exception:
            continue
        for k, g in (j.get('games') or j).items():
            if not isinstance(g, dict) or not g.get('s') or not g.get('date'):
                continue
            t0 = dt.datetime.fromisoformat(g['date'].replace('Z', '+00:00')).timestamp(); t = [x[2] for x in g['s'] if x[0] < t0 and len(x) > 2 and x[2] is not None]
            if t and t0 < dt.datetime.now(dt.timezone.utc).timestamp():
                G[k] = float(t[-1])
                if k.startswith('cfb|'):
                    G[f"cfb|{dt.datetime.fromtimestamp(t0, dt.timezone(dt.timedelta(hours=-6))).date()}|{g['away']}|{g['home']}"] = float(t[-1])
    return G


def rows(repo):
    """-> dicts: lg, id, date, proj, line (pick time), close or None, result or None"""
    D = os.path.join(repo, 'data'); C = closing(D); out = []
    for r in json.load(open(os.path.join(D, 'history.json'), encoding='utf-8'))['rows']:
        lg = LG.get(r['lg']); p, m = num(r.get('fTotal')), num(r.get('mTotal'))
        if lg and p is not None and m:
            i = str(r['key']).split('|')[-1]; f = re.match(r'(\S+) \d+\W+(\S+) \d+$', str(r.get('final') or '')) if lg == 'cfb' else None
            if f:
                i = f"{r['date']}|{f[1]}|{f[2]}"
            out.append(dict(lg=lg, id=i, date=r['date'], proj=p, line=m, close=C.get(f'{lg}|{i}'), result=num(r.get('aTotal'))))
    for r in read(os.path.join(D, 'watch', 'nfl_totals.csv')):
        p, m, f = num(r['new_first']), num(r['line_first']), num(r['result'])
        if p is not None and m and f is not None:            # 'line' is the closing number only once the game is over
            out.append(dict(lg='nfl', id=r['id'], date=r['date'], proj=p, line=m, close=num(r['line']), result=f))
    E = {r['id']: num(r.get('close_total')) for r in read(os.path.join(D, 'early', 'log.csv')) if r['lg'] == 'nhl' and r.get('result')}
    P = {r['Game ID']: r for f in sorted(glob.glob(os.path.join(D, 'nhl', 'picks', '*.csv'))) for r in read(f)}
    for f in sorted(glob.glob(os.path.join(D, 'nhl', 'results', '*.csv'))):
        for r in read(f):
            q = P.get(r['Game ID'], r); p, m = num(q.get('Model Total')), num(q.get('Market Total'))
            if p is not None and m:
                out.append(dict(lg='nhl', id=r['Game ID'], date=r['Date'], proj=p, line=m, close=E.get(r['Game ID']), result=num(r.get('Actual Total')), side={'Over': 1, 'Under': -1}.get(q.get('Total Lean'))))
    return list({(r['lg'], r['id']): r for r in out}.values())


def stats(R):
    s = lambda r: r.get('side') or (r['proj'] > r['line']) - (r['proj'] < r['line']); R = [r for r in R if s(r)]
    c = [(r['close'] - r['line']) * s(r) for r in R if r['close'] is not None]; g = [(r['result'] - r['line']) * s(r) for r in R if r['result'] is not None]
    w, l = sum(x > 0 for x in g), sum(x < 0 for x in g); n = w + l; f, a = sum(x > 0 for x in c), sum(x < 0 for x in c)
    return dict(n=len(c), toward=f, away=a, flat=len(c) - f - a, clv=round(sum(c) / len(c), 2) if c else None, z=round((f - a) / math.sqrt(f + a), 2) if f + a else None,
                w=w, l=l, pct=round(100 * w / n, 1) if n else None, zbe=round((w / n - BE) / math.sqrt(BE * (1 - BE) / n), 2) if n else None)


def summary(repo):
    R = rows(repo); out = []
    for lg in ('nfl', 'cfb', 'nba', 'cbb', 'nhl'):
        x = [r for r in R if r['lg'] == lg]
        if x:
            out.append(dict(lg=lg, gap=BIG[lg], all=stats(x), big=stats([r for r in x if abs(r['proj'] - r['line']) >= BIG[lg]])))
    return out


def selftest():
    r = lambda p, m, c, f: dict(proj=p, line=m, close=c, result=f)
    s = stats([r(150, 145, 147, 146), r(140, 145, 146, 139), r(150, 145, None, 145), r(145, 145, 150, 160), r(150, 145, 145, 100)])
    assert (s['n'], s['toward'], s['away'], s['flat'], s['clv']) == (3, 1, 1, 1, .33), s      # +2, -1, 0; no close and no side are left out
    assert (s['w'], s['l'], s['pct']) == (2, 1, 66.7), s                                       # the 145 landing on 145 is a push
    print('totals_watch self-test ok')


if __name__ == '__main__':
    if '--test' in sys.argv:
        selftest(); sys.exit()
    for x in summary(sys.argv[1]):
        print(x['lg'], '\n   all', x['all'], f"\n   {x['gap']}+ off", x['big'])
