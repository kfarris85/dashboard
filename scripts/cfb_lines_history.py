"""One-off research pull (Dec 23 2026): college football opening and closing spreads, 2013 on, from CollegeFootballData.
    CFBD_API_KEY=... python3 -I scripts/cfb_lines_history.py <out.csv> [first] [last]      two calls per season
One row per game: median closing and opening home spread across books. Used to test and run the upgraded CFB model."""
import csv, json, os, statistics as st, sys, time, urllib.request
out, a, b = sys.argv[1], int(sys.argv[2]) if len(sys.argv) > 2 else 2013, int(sys.argv[3]) if len(sys.argv) > 3 else 2026
rows = {}
if os.path.exists(out):
    rows = {r['game_id']: r for r in csv.DictReader(open(out))}
def num(v):
    try: return float(v)
    except (TypeError, ValueError): return None
for y in range(a, b + 1):
    for t in ('regular', 'postseason'):
        req = urllib.request.Request(f'https://api.collegefootballdata.com/lines?year={y}&seasonType={t}',
                                     headers={'Authorization': 'Bearer ' + os.environ['CFBD_API_KEY'], 'Accept': 'application/json'})
        n = 0
        for g in json.load(urllib.request.urlopen(req, timeout=90)):
            L = g.get('lines') or []
            c = [x for x in (num(l.get('spread')) for l in L) if x is not None]; o = [x for x in (num(l.get('spreadOpen')) for l in L) if x is not None]
            if c:
                rows[str(g['id'])] = dict(game_id=g['id'], season=y, close=st.median(c), open=st.median(o) if o else '', books=len(c), home_id=g.get('homeTeamId', ''), away_id=g.get('awayTeamId', '')); n += 1
        print(y, t, n, flush=True); time.sleep(1)
with open(out, 'w', newline='') as f:
    w = csv.DictWriter(f, ['game_id', 'season', 'close', 'open', 'books', 'home_id', 'away_id']); w.writeheader(); w.writerows(sorted(rows.values(), key=lambda r: int(r['game_id'])))
