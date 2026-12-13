"""Keep every game's line history after it leaves data/lines.json (Dec 12 2026).

    python3 -I scripts/lines_archive.py <repo dir>

data/lines.json drops a game once it's final, but the opening number is where the college hoops model's edge seems to
live (the line moves toward it 72% of the time when it's 3+ pts off), so scripts/situations.py needs the full history:
opener, every change, close. Games that started 6+ hours ago are merged into data/lines_archive/<YYYY-MM>.json
(the longest series seen wins). Runs inside Live Lines & Alerts, so it rides that commit.
"""
import sys, os, json, datetime as dt

REPO = sys.argv[1] if len(sys.argv) > 1 else '.'
D = os.path.join(REPO, 'data')
try:
    cur = json.load(open(os.path.join(D, 'lines.json'))).get('games') or {}
except Exception:
    cur = {}
now = dt.datetime.now(dt.timezone.utc)
by_month = {}
for k, g in cur.items():
    try:
        start = dt.datetime.fromisoformat(str(g.get('date')).replace('Z', '+00:00'))
    except Exception:
        continue
    if (now - start).total_seconds() < 6 * 3600 or not g.get('s'):
        continue
    by_month.setdefault(start.strftime('%Y-%m'), {})[k] = {'home': g.get('home'), 'away': g.get('away'), 'date': g.get('date'), 's': g['s']}
os.makedirs(os.path.join(D, 'lines_archive'), exist_ok=True)
added = 0
for m, games in by_month.items():
    p = os.path.join(D, 'lines_archive', f'{m}.json')
    try:
        arc = json.load(open(p))
    except Exception:
        arc = {}
    ch = False
    for k, g in games.items():
        if k not in arc or len(g['s']) > len(arc[k].get('s') or []):
            arc[k] = g; ch = True; added += 1
    if ch:
        json.dump(arc, open(p, 'w'), separators=(',', ':'))
print(f'lines archive: {added} games added or updated')
