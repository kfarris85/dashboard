"""Game totals from team ratings (Jan 1 2027): NBA, college basketball, college football.

    total = league average + home team's rating + road team's rating

A team's rating is how many points its games run above or below average, adjusted for opponents, recent games counting more and
last season carried over in part. Two sets of ratings are mixed: one on final scores, one on the closing over/unders of the SAME
past games. Tonight's line is never used, so this stays the model's own number. It is closer than the formulas it replaces and
still not as close as the market, and its sides did not win: no lean is published from it.

Walk-forward test, settings picked on earlier seasons (average miss; new / average of points scored and allowed / market):
  NBA 2025-26 on, 1,622 games   14.84 / 15.25 / 14.35
  CBB 2022-23 on, 21,324 games  13.20 / 13.57 / 12.97   (ties the pace model, scripts/totals_model.py, so CBB uses the average of the
      two: weight picked on 2021-22 to 2023-24, then 13.47 on the next two seasons against 13.52 for either one alone; market 13.24)
  CFB 2026, 677 games           12.72 / 12.84 / 12.23   (one season; the 50/50 mix was not tuned)

data/<sport>/totals.csv      every final with its closing total (ESPN), kept current by each picks run
data/<sport>/totals_log.csv  each game's new total beside the old formula's and the market's, graded
    python3 scripts/ou_model.py --seed <nba|cbb|cfb> <first day> <last day>   fill a stretch of games
    python3 scripts/ou_model.py --test
"""
import concurrent.futures as cf, csv, datetime as dt, json, os, sys, time, urllib.request
import numpy as np

ESPN = 'https://site.api.espn.com/apis/site/v2/sports/'
# scores / lines = (half-life in days, shrink, share of last season kept); w = weight on the lines ratings; keep = seasons on file
P = dict(nba=dict(path='basketball/nba', q=('',), scores=(25, 3, .5), lines=(25 / 3, .375, .1), w=.8, keep=3, past=[14.84, 15.25, 14.35], n=1622, span='2025–26 on', name='NBA totals (over/under)'),
         cbb=dict(path='basketball/mens-college-basketball', q=('&groups=50&limit=500',), scores=(120, 5, .2), lines=(10, .25, .2), w=.7, keep=2, old=.5, past=[13.47, 13.52, 13.24], n=9007, span='2024–25 and 2025–26', name='College hoops totals (over/under)'),
         cfb=dict(path='football/college-football', q=('&groups=80&limit=300', '&groups=81&limit=300'), scores=(60, 8, .7), lines=(40, .4, .1), w=.5, keep=3, past=[12.72, 12.84, 12.23], n=677, span='2026', name='College football totals (over/under)'))
COLS = ['id', 'season', 'date', 'home', 'away', 'hs', 'as', 'total']
LOG = ['id', 'date', 'away', 'home', 'new', 'old', 'line', 'result']
MIN_GAMES = 3       # both teams need this many games this season, as in the test; before that the old formula stands


def season_of(lg, d):
    return d.year + (d.month >= 8) - (lg == 'cfb')


def get(u):
    for i in range(3):
        try:
            return json.load(urllib.request.urlopen(urllib.request.Request(ESPN + u, headers={'User-Agent': 'Mozilla/5.0'}), timeout=25))
        except Exception:
            if i == 2:
                raise
            time.sleep(1 + 2 * i)


def read(f):
    return list(csv.DictReader(open(f, encoding='utf-8'))) if os.path.exists(f) else []


def write(f, cols, rows):
    os.makedirs(os.path.dirname(f), exist_ok=True)
    with open(f + '.t', 'w', newline='', encoding='utf-8') as h:
        w = csv.DictWriter(h, cols, extrasaction='ignore'); w.writeheader(); w.writerows(rows)
    os.replace(f + '.t', f)


def num(v):
    try:
        v = float(v)
        return v if v == v else None
    except (TypeError, ValueError):
        return None


def finals(lg, d):
    """Finished games on ESPN's schedule day d. Preseason, all-star and exhibition teams are left out."""
    out = {}
    for q in P[lg]['q']:
        for e in get(f"{P[lg]['path']}/scoreboard?dates={d:%Y%m%d}{q}").get('events', []):
            c = (e.get('competitions') or [{}])[0]; t = {x.get('homeAway'): x for x in c.get('competitors', [])}; ty = (e.get('status') or {}).get('type') or {}
            if not ty.get('completed') or ty.get('name') in ('STATUS_CANCELED', 'STATUS_POSTPONED', 'STATUS_FORFEIT') or (e.get('season') or {}).get('type') == 1 or set(t) != {'home', 'away'}:
                continue
            h, a, hs, as_ = t['home']['team'].get('id'), t['away']['team'].get('id'), num(t['home'].get('score')), num(t['away'].get('score'))
            if not h or not a or not hs and not as_ or (lg == 'nba' and max(int(h), int(a)) > 30):
                continue
            out[str(e['id'])] = {'id': str(e['id']), 'season': season_of(lg, d), 'date': d.isoformat(), 'home': h, 'away': a, 'hs': f'{hs:g}', 'as': f'{as_:g}', 'total': ''}
    return out


def closing(lg, gid):
    """ESPN's closing over/under for a finished game, '' if it never had one."""
    for x in get(f"{P[lg]['path']}/summary?event={gid}").get('pickcenter') or []:
        v = num(x.get('overUnder'))
        if v and v > 20:
            return f'{v:g}'
    return ''


def update(repo, lg, before, first=None, secs=150):
    """Add finals up to the day before `before`, with their closing totals. A failed day is retried by the next run (4 days back)."""
    f = os.path.join(repo, 'data', lg, 'totals.csv'); R = {r['id']: r for r in read(f)}; last = before - dt.timedelta(1); t0 = time.time()
    a = first or max((dt.date.fromisoformat(r['date']) for r in R.values()), default=before - dt.timedelta(5)) - dt.timedelta(3); bad = []
    def safe(fn, *x):
        if time.time() - t0 > secs:
            bad.append(x); return None
        try:
            return fn(*x)
        except Exception as e:
            bad.append((x, str(e)[:80])); return None
    with cf.ThreadPoolExecutor(6) as ex:
        for got in ex.map(lambda d: safe(finals, lg, d), [a + dt.timedelta(i) for i in range((last - a).days + 1)]):
            for k, r in (got or {}).items():
                R[k] = dict(r, total=R.get(k, r)['total'])
        need = [k for k, r in R.items() if not r['total'] and r['date'] >= a.isoformat()]
        for k, v in zip(need, ex.map(lambda k: safe(closing, lg, k), need)):
            R[k]['total'] = v or ''
    s0 = season_of(lg, last) - P[lg]['keep'] + 1; rows = sorted((r for r in R.values() if int(r['season']) >= s0), key=lambda r: (r['date'], r['id']))
    write(f, COLS, rows)
    print(f"{lg} totals file: {len(rows)} games to {rows[-1]['date'] if rows else '-'}, {sum(bool(r['total']) for r in rows)} with a closing total" + (f', {len(bad)} lookups failed: {bad[:2]}' if bad else ''), flush=True)
    return rows


def ratings(rows, day, season_of_day, y, H, lam, carry):
    """(league average, {team: rating}) as of `day`, from the games before it. A game's weight halves every H days inside a
    season (the break between seasons doesn't count); each new season keeps `carry` of what was left at the end of the last one."""
    g = [(dt.date.fromisoformat(r['date']), int(r['season']), r['home'], r['away'], v) for r in rows if (v := y(r)) is not None and r['date'] < day.isoformat()]
    if len(g) < 2:
        return None
    a, z = {}, {}                                 # first and last day of each season
    for r in rows:
        if r['date'] < day.isoformat():
            q, d = int(r['season']), dt.date.fromisoformat(r['date']); a[q] = min(a.get(q, d), d); z[q] = max(z.get(q, d), d)
    a.setdefault(season_of_day, day); z[season_of_day] = day; S = sorted(a); T = {t: i + 1 for i, t in enumerate(sorted({x for r in g for x in r[2:4]}))}; n = len(T) + 1
    later = {q: (sum((z[x] - a[x]).days for x in S if x > q), sum(x > q for x in S)) for q in S}      # season days, and season changes, since season q
    A, b = np.zeros((n, n)), np.zeros(n)
    for d, s, h, aw, v in g:
        w = .5 ** (((z[s] - d).days + later[s][0]) / H) * carry ** later[s][1]; ix = [0, T[h], T[aw]]; A[np.ix_(ix, ix)] += w; b[ix] += w * v
    x = np.linalg.solve(A + np.diag(np.r_[1e-6, np.full(n - 1, float(lam))]), b)
    return x[0], {t: x[i] for t, i in T.items()}


def predict(rows, lg, games, day):
    """{game id: total} for games = [(id, home team id, away team id)] on `day`."""
    p = P[lg]; s = str(season_of(lg, day)); n = {}
    for r in rows:
        if str(r['season']) == s and r['date'] < day.isoformat():
            for t in (r['home'], r['away']):
                n[t] = n.get(t, 0) + 1
    S = ratings(rows, day, int(s), lambda r: float(r['hs']) + float(r['as']), *p['scores']); L = ratings(rows, day, int(s), lambda r: num(r['total']), *p['lines']); out = {}
    for gid, h, a in games:
        h, a = str(h), str(a)
        if not S or not L or min(n.get(h, 0), n.get(a, 0)) < MIN_GAMES or h not in L[1] or a not in L[1]:
            continue
        out[str(gid)] = round(float(p['w'] * (L[0] + L[1][h] + L[1][a]) + (1 - p['w']) * (S[0] + S[1][h] + S[1][a])), 1)
    return out


def run(repo, lg, games, day, save=True):
    """One picks run: refresh the finals, price the games, log new beside old. games = [dict(id, home_id, away_id, home, away, old, line)]
    -> {id: new total}. A game keeps its old number when the new one can't be worked out. save=False (test and early runs) doesn't log."""
    rows = update(repo, lg, day); new = predict(rows, lg, [(g['id'], g['home_id'], g['away_id']) for g in games], day); f = os.path.join(repo, 'data', lg, 'totals_log.csv')
    mix = P[lg].get('old')             # college basketball: averaged with the pace model
    if mix:
        new = {str(g['id']): round((1 - mix) * new[str(g['id'])] + mix * num(g['old']), 1) for g in games if str(g['id']) in new and num(g.get('old')) is not None}
    O = {r['id']: r for r in read(f)}; R = {r['id']: r for r in rows}
    if save:
        for g in games:
            k = str(g['id'])
            if k in new and num(g.get('old')) is not None and num(g.get('line')) is not None and not (O.get(k) or {}).get('result') and k not in R:
                O[k] = dict(id=k, date=str(g.get('date') or day), away=g['away'], home=g['home'], new=new[k], old=g['old'], line=g['line'], result='')
        for k, r in O.items():
            if not r['result'] and k in R:
                r['result'] = f"{float(R[k]['hs']) + float(R[k]['as']):g}"
        write(f, LOG, sorted(O.values(), key=lambda r: (r['date'], r['id'])))
    print(f'{lg} totals: {len(new)} of {len(games)} games on the ratings formula', flush=True); return new


def summary(repo):
    """Rows for the "Upgraded models vs the old ones" panel."""
    out = []
    for lg, p in P.items():
        x = [r for r in read(os.path.join(repo, 'data', lg, 'totals_log.csv')) if r['result']]; a = lambda k: round(sum(abs(float(r[k]) - float(r['result'])) for r in x) / len(x), 2) if x else None
        out.append(dict(id=lg + '_totals', live=1, name=p['name'], unit='pts', past=p['past'], past_n=p['n'], span=p['span'], n=len(x), now=[a('new'), a('old'), a('line')]))
    return out


if __name__ == '__main__':
    here = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
    if sys.argv[1:2] == ['--seed']:
        a, b = (dt.date.fromisoformat(x) for x in sys.argv[3:5]); update(sys.argv[5] if len(sys.argv) > 5 else here, sys.argv[2], b + dt.timedelta(1), a, 3000)

    if sys.argv[1:2] == ['--test']:
        D = dt.date; rnd = np.random.default_rng(3); T = {str(i): float(x) for i, x in enumerate(rnd.normal(0, 6, 12), 1)}; rows = []
        for i in range(900):
            h, a = (str(x) for x in rnd.choice(12, 2, replace=False) + 1); v = 220 + T[h] + T[a]; s = 2026 if i < 500 else 2027
            rows.append({'id': str(i), 'season': s, 'date': (D(2025, 10, 25) + dt.timedelta(i // 5) if i < 500 else D(2026, 10, 20) + dt.timedelta((i - 500) // 5)).isoformat(), 'home': h, 'away': a,
                         'hs': round(v / 2 + rnd.normal(0, 8)), 'as': round(v / 2 + rnd.normal(0, 8)), 'total': round(2 * v + rnd.normal(0, 2)) / 2})
        day = D(2027, 1, 8); G = [(f'{h}-{a}', str(h), str(a)) for h in range(1, 13) for a in range(1, 13) if h != a]; out = predict(rows, 'nba', G, day)
        e = np.mean([abs(out[k] - 220 - T[h] - T[a]) for k, h, a in G]); assert len(out) == len(G) and e < 1.5, e                                  # finds the true ratings
        assert predict(rows + [dict(rows[-1], id='x', date='2027-01-08', hs=400, total=400)], 'nba', G, day) == out                         # never sees the day being priced
        assert predict(rows, 'nba', [('q', '1', '99')], day) == {} and predict(rows[:500], 'nba', G, D(2026, 10, 20)) == {}                  # new team, first day: the old formula stands
        assert season_of('nba', D(2027, 1, 1)) == 2027 and season_of('cfb', D(2027, 1, 1)) == 2026 and season_of('cfb', D(2026, 9, 1)) == 2026
        import tempfile
        with tempfile.TemporaryDirectory() as t:
            update = lambda *_, **k: rows
            g = dict(id='1-2', home_id='1', away_id='2', home='A', away='B', old=200, line=225.5)
            assert run(t, 'cbb', [g], day)['1-2'] == round((predict(rows, 'cbb', [('1-2', '1', '2')], day)['1-2'] + 200) / 2, 1) and run(t, 'cbb', [dict(g, old=None)], day) == {}
            assert run(t, 'nba', [g, dict(g, id='899')], day, save=False) and not os.path.exists(os.path.join(t, 'data', 'nba', 'totals_log.csv'))
            run(t, 'nba', [g, dict(g, id='899')], day); L = read(os.path.join(t, 'data', 'nba', 'totals_log.csv')); assert [r['id'] for r in L] == ['1-2'] and not L[0]['result']     # a finished game is never logged
            rows.append(dict(rows[-1], id='1-2', hs=110, **{'as': 115})); run(t, 'nba', [], day); assert read(os.path.join(t, 'data', 'nba', 'totals_log.csv'))[0]['result'] == '225'
            x = [s for s in summary(t) if s['id'] == 'nba_totals'][0]; assert x['n'] == 1 and x['now'][1] == 25.0 and x['now'][2] == .5, x
        print('ou_model ok')
