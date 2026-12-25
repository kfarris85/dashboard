"""College baseball results from ESPN's daily scoreboards -> data/cbase/games_<year>.csv (Dec 24 2026).

    python3 -I scripts/cbase_history.py <repo> 2022 2023 ...

One row per finished game: teams, runs, innings, neutral site, conference game, rankings, and any betting line ESPN still shows.
"""
import csv, json, os, sys, time, urllib.request, datetime as dt
from concurrent.futures import ThreadPoolExecutor

URL = 'https://site.api.espn.com/apis/site/v2/sports/baseball/college-baseball/scoreboard?dates={}&limit=500'
COLS = ['id', 'date', 'type', 'neutral', 'conf', 'innings', 'away_id', 'away', 'away_name', 'away_rank', 'away_runs', 'home_id', 'home', 'home_name', 'home_rank', 'home_runs', 'line', 'total', 'note']


def get(url):
    for i in range(4):
        try:
            return json.loads(urllib.request.urlopen(urllib.request.Request(url, headers={'User-Agent': 'Mozilla/5.0'}), timeout=40).read())
        except Exception as e:
            err = e; time.sleep(2 * (i + 1))
    raise err


def parse(js):
    out = []
    for e in js.get('events') or []:
        c = (e.get('competitions') or [None])[0]
        if not c:
            continue
        st = c.get('status') or e.get('status') or {}; T = {x['homeAway']: x for x in c.get('competitors') or []}
        if not (st.get('type') or {}).get('completed') or set(T) != {'home', 'away'}:
            continue
        try:
            a, h = int(T['away']['score']), int(T['home']['score'])
        except (KeyError, TypeError, ValueError):
            continue
        o = (c.get('odds') or [None])[0] or {}; r = dict(id=e['id'], date=e['date'], type=(e.get('season') or {}).get('type'), neutral=int(bool(c.get('neutralSite'))),
            conf=int(bool(c.get('conferenceCompetition'))), innings=st.get('period'), away_runs=a, home_runs=h, line=o.get('details') or '', total=o.get('overUnder') or '',
            note=((c.get('notes') or [{}])[0] or {}).get('headline', ''))
        for s in ('away', 'home'):
            t = T[s]['team']; k = (T[s].get('curatedRank') or {}).get('current')
            r.update({s + '_id': t.get('id'), s: t.get('abbreviation') or '', s + '_name': t.get('shortDisplayName') or t.get('displayName') or '', s + '_rank': k if k and k <= 25 else ''})
        out.append(r)
    return out


def season(repo, y):
    d0 = dt.date(y, 2, 10); days = [(d0 + dt.timedelta(days=i)).strftime('%Y%m%d') for i in range((dt.date(y, 6, 30) - d0).days)]; rows = {}
    with ThreadPoolExecutor(6) as ex:
        for js in ex.map(lambda d: get(URL.format(d)), days):
            rows.update({r['id']: r for r in parse(js)})
    R = sorted(rows.values(), key=lambda r: (r['date'], r['id'])); d = os.path.join(repo, 'data', 'cbase'); os.makedirs(d, exist_ok=True)
    with open(os.path.join(d, f'games_{y}.csv'), 'w', newline='', encoding='utf-8') as f:
        w = csv.DictWriter(f, COLS); w.writeheader(); w.writerows(R)
    print(y, len(R), 'games', len({r['home_id'] for r in R}), 'home teams', sum(bool(r['line']) for r in R), 'with a line', sum(r['neutral'] for r in R), 'neutral', flush=True)


if __name__ == '__main__':
    for y in sys.argv[2:]:
        season(sys.argv[1], int(y))
