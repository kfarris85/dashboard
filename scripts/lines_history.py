"""One-off research pull (Dec 23 2026): closing lines for back-testing. Writes CSVs to <out dir>; the workflow keeps them on the
branch 'research-lines', not on the site.    python3 scripts/lines_history.py <out> <what> [first] [last]
what: cbb (CollegeBasketballData, ~6 calls a season) | nba nhl mlb (Action Network scoreboard, one call a day) | soccer (football-data.co.uk)"""
import csv, datetime as dt, json, os, statistics as st, sys, time, urllib.request
OUT, WHAT = sys.argv[1], sys.argv[2]; A, B = (int(sys.argv[3]), int(sys.argv[4])) if len(sys.argv) > 4 else (2014, 2027); os.makedirs(OUT, exist_ok=True)
def get(u, h=None, tries=3):
    for i in range(tries):
        try:
            return urllib.request.urlopen(urllib.request.Request(u, headers={'User-Agent': 'Mozilla/5.0', **(h or {})}), timeout=60).read()
        except Exception as e:
            if i == tries - 1: raise
            time.sleep(5 * (i + 1))
num = lambda v: float(v) if v not in (None, '') else None
def med(L, k):
    v = [num(x.get(k)) for x in L]; v = [x for x in v if x is not None]; return st.median(v) if v else ''
def save(name, rows):
    if rows:
        with open(os.path.join(OUT, name), 'w', newline='') as f:
            w = csv.DictWriter(f, list(rows[0])); w.writeheader(); w.writerows(rows)
    print(name, len(rows), flush=True)
if WHAT == 'cbb':
    H = {'Authorization': 'Bearer ' + os.environ['CFBD_API_KEY'], 'Accept': 'application/json'}
    for y in range(A, B + 1):
        R = {}
        for a, b in ((f'{y-1}-11-01', f'{y-1}-12-01'), (f'{y-1}-12-01', f'{y}-01-01'), (f'{y}-01-01', f'{y}-02-01'), (f'{y}-02-01', f'{y}-03-01'), (f'{y}-03-01', f'{y}-04-15')):
            if a > dt.date.today().isoformat(): continue
            j = json.loads(get(f'https://api.collegebasketballdata.com/lines?season={y}&startDateRange={a}T00:00:00Z&endDateRange={b}T12:00:00Z', H))
            if a.endswith('11-01'): print(y, len(j), json.dumps(j[:1])[:700])
            for g in j:
                L = g.get('lines') or []
                if L: R[g['gameId']] = dict(game_id=g['gameId'], start=g.get('startDate'), home_id=g.get('homeTeamId'), away_id=g.get('awayTeamId'), home=g.get('homeTeam'), away=g.get('awayTeam'),
                                            home_score=g.get('homeScore'), away_score=g.get('awayScore'), close=med(L, 'spread'), open=med(L, 'spreadOpen'), total=med(L, 'overUnder'), home_ml=med(L, 'homeMoneyline'), away_ml=med(L, 'awayMoneyline'), books=len(L))
            time.sleep(1)
        save(f'cbb_{y}.csv', list(R.values()))
elif WHAT == 'soccer':
    for s in range(A - 2000, B - 2000 + 1):
        try: open(os.path.join(OUT, f'epl_{2000+s}.csv'), 'wb').write(get(f'https://www.football-data.co.uk/mmz4281/{s-1:02d}{s:02d}/E0.csv'))
        except Exception as e: print(s, e)
    open(os.path.join(OUT, 'mls.csv'), 'wb').write(get('https://www.football-data.co.uk/new/USA.csv'))
else:
    M = {'nba': ((10, 15), (6, 25)), 'nhl': ((10, 1), (6, 30)), 'mlb': ((3, 20), (11, 5))}[WHAT]
    for y in range(A, B + 1):
        d, e = (dt.date(y, *M[0]), dt.date(y, *M[1])) if WHAT == 'mlb' else (dt.date(y - 1, *M[0]), dt.date(y, *M[1])); e = min(e, dt.date.today() - dt.timedelta(1)); R = {}; bad = 0
        while d <= e:
            try:
                j = json.loads(get(f'https://api.actionnetwork.com/web/v2/scoreboard/{WHAT}?bookIds=15,30,68,69,71,75,79,123&date={d:%Y%m%d}&periods=event', tries=2))
                for g in j.get('games') or []:
                    if g.get('status') != 'complete': continue
                    T = {t['id']: t for t in g.get('teams') or []}; b = g.get('boxscore') or {}; K = {k: [] for k in ('sp', 'hm', 'am', 'to')}
                    for m in (g.get('markets') or {}).values():
                        v = m.get('event') or {}
                        K['sp'] += [x['value'] for x in v.get('spread') or [] if x.get('side') == 'home' and x.get('value') is not None]
                        K['hm'] += [x['odds'] for x in v.get('moneyline') or [] if x.get('side') == 'home' and x.get('odds')]
                        K['am'] += [x['odds'] for x in v.get('moneyline') or [] if x.get('side') == 'away' and x.get('odds')]
                        K['to'] += [x['value'] for x in v.get('total') or [] if x.get('side') == 'over' and x.get('value') is not None]
                    q = lambda k: st.median_low(K[k]) if K[k] else ''
                    R[g['id']] = dict(id=g['id'], date=d.isoformat(), start=g.get('start_time'), type=g.get('type'), home=(T.get(g['home_team_id']) or {}).get('abbr'), away=(T.get(g['away_team_id']) or {}).get('abbr'),
                                      home_score=b.get('total_home_points'), away_score=b.get('total_away_points'), close=q('sp'), home_ml=q('hm'), away_ml=q('am'), total=q('to'), books=len(K['hm']))
            except Exception as x:
                bad += 1
                if bad < 4: print(d, x, flush=True)
                if bad > 40: break
            d += dt.timedelta(1); time.sleep(.35)
        save(f'{WHAT}_{y}.csv', list(R.values()))
