"""PGA Tour model on GitHub Actions (Dec 5, 2026). No Claude, no Drive files.

usage: python3 -I scripts/pga_daily.py <repo dir> <golfastr release dir>

  1. player skills from the golfastr hole-by-hole files (full fields, refreshed daily) with data/pga/params.json
  2. this week's ESPN golf scoreboard: the field, and during the event every player's score and holes played
  3. simulates what's left of the tournament 10,000 times -> win / top 5 / top 10 / top 20 / make-cut %
  4. data/pga/odds.json for the dashboard; the first run before round 1 is kept as data/pga/pre/<event>.json
     and graded once the event is final -> data/pga/results.csv
Statistical model only - not betting advice.
"""
import sys, os, csv, json, time, urllib.request
from datetime import datetime
from zoneinfo import ZoneInfo
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import numpy as np, pandas as pd
import pga_model as M

REPO, REL = os.path.abspath(sys.argv[1]), os.path.abspath(sys.argv[2])
CT = ZoneInfo('America/Chicago'); NOW = datetime.now(CT)
OUT = os.path.join(REPO, 'data', 'pga')
SB = 'https://site.api.espn.com/apis/site/v2/sports/golf/pga/scoreboard'
problems = []


def log(*a):
    print(*a, flush=True)


def get(url):
    for i in range(3):
        try:
            req = urllib.request.Request(url + ('&' if '?' in url else '?') + f'_={int(time.time())}', headers={'User-Agent': 'Mozilla/5.0 (pga model)'})
            with urllib.request.urlopen(req, timeout=40) as r:
                return json.loads(r.read())
        except Exception:
            if i == 2:
                raise
            time.sleep(5)


def topar(v):
    if v is None:
        return None
    v = str(v).strip()
    if v.upper() == 'E':
        return 0.0
    try:
        return float(v.replace('+', ''))
    except ValueError:
        return None


def field(ev):
    c = (ev.get('competitions') or [{}])[0]
    per = int((c.get('status') or {}).get('period') or 1)
    # the EVENT status says whether the tournament is over; the competition status only covers the current round
    state = (((ev.get('status') or {}).get('type') or {}).get('state')) or ((c.get('status') or {}).get('type') or {}).get('state')
    out = []
    for x in c.get('competitors', []):
        ls = x.get('linescores') or []
        holes = sum(len(l.get('linescores') or []) for l in ls)
        has_r3 = any(int(l.get('period') or 0) >= 3 for l in ls)
        sc = topar(x.get('score'))
        missed = state != 'pre' and per >= 3 and not has_r3
        out.append(dict(pid=str(x.get('id')), name=(x.get('athlete') or {}).get('displayName', ''), done=sc or 0.0,
                        holes=holes, out=sc is None and holes > 0 or missed))
    return out, per, state


def grade(pre_path, ev):
    pre = json.load(open(pre_path))
    c = (ev.get('competitions') or [{}])[0]
    rows = []
    # Dec 18 2026 audit: rank by rounds completed first, then score to par. Ranking on score alone put a player who
    # missed the cut at +2 (36 holes) ahead of everyone who finished worse than +2 over 72.
    def rounds(x):
        return sum(1 for l in (x.get('linescores') or []) if l.get('value') is not None or str(l.get('displayValue') or '').strip() not in ('', '-', '--'))
    key = {str(x['id']): (-rounds(x), topar(x.get('score'))) for x in c.get('competitors', []) if topar(x.get('score')) is not None}
    for pid, o in pre['players'].items():
        k = key.get(pid)
        pos = None if k is None else 1 + sum(1 for v in key.values() if v < k)
        rows.append([pre['event_id'], pre['event'], pre['start'], pid, o['name'], o['win'], o['top10'], o['cut'], '' if pos is None else pos])
    f = os.path.join(OUT, 'results.csv'); new = not os.path.exists(f)
    with open(f, 'a', newline='') as fh:
        w = csv.writer(fh)
        if new:
            w.writerow(['event_id', 'event', 'start', 'player_id', 'player', 'pre_win', 'pre_top10', 'pre_cut', 'finish'])
        w.writerows(rows)
    pre['graded'] = True; json.dump(pre, open(pre_path, 'w'), indent=0, ensure_ascii=False)
    log(f"graded {pre['event']}: {len(rows)} players")


def main():
    P = json.load(open(os.path.join(OUT, 'params.json')))
    sb = get(SB)
    evs = sb.get('events') or []
    if not evs:
        return log('no PGA Tour event this week')
    ev = evs[0]; eid = str(ev['id']); name = ev.get('name', '')
    os.makedirs(os.path.join(OUT, 'pre'), exist_ok=True)
    pre_path = os.path.join(OUT, 'pre', f'{eid}.json')
    pl, per, state = field(ev)
    if state == 'post':
        if os.path.exists(pre_path) and not json.load(open(pre_path)).get('graded'):
            grade(pre_path, ev)
        return log(f'{name} is final')
    if len(pl) < 10:
        return log(f'{name}: field not posted yet ({len(pl)} players)')
    R, _ = M.load_rounds(REL, range(NOW.year - 2, NOW.year + 1))
    start = pd.Timestamp(ev.get('date')).tz_convert(None).normalize()
    sk, nr = M.skills(R, start, P)
    last = R.date.max().date()
    if (NOW.date() - last).days > 21:
        problems.append(f'golfastr data looks stale (latest round {last})')
    for x in pl:
        x['skill'] = sk.get(x['pid'], P['prior'])
    cut, no_cut = M.cut_rule(name, len(pl))
    if state == 'pre' or all(x['holes'] == 0 for x in pl):
        d = M.simulate([(x['pid'], x['skill']) for x in pl], P, n_sims=20000, cut=cut, no_cut=no_cut)
    else:
        d = M.simulate_live(pl, P, n_sims=20000, cut=cut, no_cut=no_cut or per >= 3)
    nm = {x['pid']: x['name'] for x in pl}
    rank = {pid: i + 1 for i, pid in enumerate(sorted(sk, key=lambda k: -sk[k]))}
    players = {r.player_id: {'name': nm.get(r.player_id, ''), 'win': round(100 * r.win, 1), 'top5': round(100 * r.top5, 1),
                             'top10': round(100 * r.top10, 1), 'top20': round(100 * r.top20, 1), 'cut': round(100 * r.cut, 1),
                             'skill': round(float(r.skill), 2), 'rounds': int(nr.get(r.player_id, 0)), 'rank': rank.get(r.player_id)}
               for r in d.itertuples()}
    if abs(sum(v['win'] for v in players.values()) - 100) > 1.5:
        problems.append('win odds do not add up to 100%')
    out = {'event_id': eid, 'event': name, 'start': str(start.date()), 'updated': NOW.isoformat(timespec='seconds'),
           'live': state == 'in' and any(x['holes'] for x in pl), 'round': per, 'cut': None if no_cut else cut,
           'through': str(last), 'players': players}
    json.dump(out, open(os.path.join(OUT, 'odds.json'), 'w'), indent=0, ensure_ascii=False)
    if not os.path.exists(pre_path) and not out['live']:
        json.dump(out, open(pre_path, 'w'), indent=0, ensure_ascii=False)
    top = sorted(players.values(), key=lambda v: -v['win'])[:5]
    log(f"{name}: {len(players)} players, live={out['live']} round {per}; " + ', '.join(f"{v['name']} {v['win']}%" for v in top))


if __name__ == '__main__':
    try:
        main()
    except Exception as e:
        problems.append(f'{type(e).__name__}: {e}')
    if problems:
        log('PROBLEMS:\n- ' + '\n- '.join(problems))
        sys.exit(1)
