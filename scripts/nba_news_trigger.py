"""NBA news trigger (Dec 13 2026): re-price tonight's games as soon as a rotation player's status changes,
instead of waiting for the fixed 5:47 PM CT late run.

    python3 -I scripts/nba_news_trigger.py <repo dir> [--dry-run]

Runs inside "Live Lines & Alerts" (every 15 min), right after live_tracker.py has refreshed data/injuries.json.
Between the 3:07 PM CT picks and the last tip-off it compares the injury statuses of players on teams that
haven't tipped yet with the statuses it saw last time (data/nba/news_state.json). If a rotation player
(20+ minutes a game over his last 10 games, from data/nba_box_cache.json) changed status - ruled out,
upgraded, or dropped off the list - it starts the NBA Model workflow with run=late and force=true.

That run is DISPLAY ONLY (data/nba/late/<date>.json, like the 5:47 PM run but it locks nothing): the saved picks stay the graded
picks and the CLV log is untouched. At most one re-price every 20 minutes; changes that arrive in between are
picked up by the next one. Statistical model only - not betting advice.
"""
import sys, os, json, csv, time, subprocess, datetime as dt
from zoneinfo import ZoneInfo

REPO = os.path.abspath(sys.argv[1]) if len(sys.argv) > 1 and not sys.argv[1].startswith('-') else '.'
DRY = '--dry-run' in sys.argv
CT = ZoneInfo('America/Chicago')
NOW = dt.datetime.now(CT)
TODAY = NOW.date()
D = os.path.join(REPO, 'data')
STATE = os.path.join(D, 'nba', 'news_state.json')
PICKS = os.path.join(D, 'nba', 'picks', f'{TODAY}.csv')   # the 3:07 PM run's file (games tipping 4 PM CT or later)
MIN_MPG, LAST_N, GAP_MIN = 20.0, 10, 20
START = NOW.replace(hour=15, minute=20, second=0, microsecond=0)   # after the 3:07 PM picks are saved


def log(*a): print('[nba news]', *a, flush=True)


def jload(p, dflt):
    try:
        return json.load(open(p))
    except Exception:
        return dflt


def tip_dt(s):   # "7:30 PM" -> today's datetime in CT
    try:
        t = dt.datetime.strptime(s.strip(), '%I:%M %p')
        return NOW.replace(hour=t.hour, minute=t.minute, second=0, microsecond=0)
    except Exception:
        return None


def rotation(box):
    """{(teamId, name): minutes per game over the last LAST_N games} for players at MIN_MPG+, plus name-only keys."""
    names, games = box.get('names', {}), box.get('games', {})
    mins = {}
    for gid, g in sorted(games.items(), key=lambda kv: kv[1].get('d', ''), reverse=True):
        for tid, t in (g.get('t') or {}).items():
            for row in t.get('p', []):
                if not row or row[2] is None:
                    continue
                lst = mins.setdefault((str(tid), names.get(str(row[0]), '')), [])
                if len(lst) < LAST_N:
                    lst.append(float(row[2]))
    rot = {}
    for (tid, nm), lst in mins.items():
        if nm and lst and sum(lst) / len(lst) >= MIN_MPG:
            rot[(tid, nm)] = rot[('', nm)] = round(sum(lst) / len(lst), 1)
    return rot


def dispatch():
    if DRY:
        return log('dry run: would start nba.yml run=late force=true') or True
    for i in range(3):
        r = subprocess.run(['gh', 'workflow', 'run', 'nba.yml', '--ref', os.environ.get('GITHUB_REF_NAME', 'main'),
                            '-f', 'mode=live', '-f', 'run=late', '-f', 'force=true'], capture_output=True, text=True)
        if r.returncode == 0:
            return True
        log('dispatch failed:', (r.stderr or r.stdout).strip()[:200]); time.sleep(5 * (i + 1))
    return False


def main():
    if not (TODAY.month >= 10 or TODAY.month <= 6):
        return log('offseason')
    if not os.path.exists(PICKS):
        return log('no 3 PM picks yet today - nothing to watch')
    if NOW < START:
        return log('before 3:20 PM CT - the 3 PM picks already used this news')
    games = [r for r in csv.DictReader(open(PICKS))]
    teams = {}   # abbr -> tip time, games that haven't tipped
    for r in games:
        t = tip_dt(r.get('Tip (CT)', ''))
        if t and t > NOW:
            teams[r['Away']] = teams[r['Home']] = t
    if not teams:
        return log('every game has tipped - done for the day')
    inj = (jload(os.path.join(D, 'injuries.json'), {}).get('nba') or {}).get('players', {})
    cur = {k: v['status'] for k, v in inj.items() if v.get('team') in teams}
    tid = {k: str(v.get('teamId', '')) for k, v in inj.items()}
    st = jload(STATE, {})
    if st.get('date') != str(TODAY):   # first look after the picks: this is the baseline the picks were made on
        st = {'date': str(TODAY), 'seen': cur, 'tid': tid, 'last_trigger': 0, 'triggers': []}
        if not DRY:
            os.makedirs(os.path.dirname(STATE), exist_ok=True); json.dump(st, open(STATE, 'w'), indent=1)
        return log(f'baseline saved: {len(cur)} listed players on {len(teams)} teams still to tip')
    seen, rot = st.get('seen', {}), rotation(jload(os.path.join(D, 'nba_box_cache.json'), {}))
    changes = []
    for k in set(seen) | set(cur):
        team, name = k.split('|', 1)
        if team not in teams:
            continue
        a, b = seen.get(k), cur.get(k)
        if a == b:
            continue
        mpg = rot.get((st.get('tid', {}).get(k) or tid.get(k, ''), name)) or rot.get(('', name))
        if mpg:
            changes.append(f"{team} {name} ({mpg:.0f} mpg): {a or 'not listed'} -> {b or 'off the list'}")
    st['seen'] = {**{k: v for k, v in seen.items() if k.split('|', 1)[0] not in teams}, **cur}
    st.setdefault('tid', {}).update(tid)
    if not changes:
        log('no rotation-player status changes')
    elif time.time() - st.get('last_trigger', 0) < GAP_MIN * 60:
        st['pending'] = sorted(set(st.get('pending', [])) | set(changes))
        log(f'{len(changes)} change(s), re-priced under {GAP_MIN} min ago - next run picks them up:', '; '.join(changes))
    else:
        changes = sorted(set(st.pop('pending', [])) | set(changes))
        log('re-pricing for:', '; '.join(changes))
        if dispatch():
            st['last_trigger'] = int(time.time())
            st['triggers'].append({'at': NOW.strftime('%H:%M'), 'why': changes})
        else:
            st['pending'] = changes   # try again next run
    if st.get('pending') and time.time() - st.get('last_trigger', 0) >= GAP_MIN * 60 and not changes:
        log('re-pricing for held changes:', '; '.join(st['pending']))
        if dispatch():
            st['last_trigger'] = int(time.time()); st['triggers'].append({'at': NOW.strftime('%H:%M'), 'why': st.pop('pending')})
    if not DRY:
        json.dump(st, open(STATE, 'w'), indent=1)


if __name__ == '__main__':
    try:
        main()
    except Exception as e:   # never fail the live job over this
        log('FAILED:', repr(e)[:300])
