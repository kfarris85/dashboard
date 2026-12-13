#!/usr/bin/env python3
"""Second opinion (Dec 12 2026): does ESPN's own model (BPI for hoops, FPI for football) agreeing with
ours make our picks better?

Each run captures ESPN's pregame win % for every ★ value pick and ✓ best pick that hasn't started yet
(data/bpi/log.json), then grades the log against data/history.json:

  ✓ best picks (straight up):  "agree" = ESPN also has the picked team as the favorite.
  ★ value picks (spread):      "agree" = ESPN gives the value side a better chance than the market does
                                (i.e. ESPN also thinks the line is wrong in the same direction).

data/bpi/summary.json holds agree vs disagree records. If the agree side keeps winning more, it becomes
a filter on the dashboard. Display only: nothing here changes a pick.

Usage: python3 scripts/bpi_watch.py [repo_dir] [--backfill DAYS]
  --backfill looks up finished games from the last DAYS days (NBA and college hoops picks carry ESPN ids).
"""
import sys, os, re, json, time, urllib.request
from datetime import datetime, timedelta, timezone
from concurrent.futures import ThreadPoolExecutor

args = [a for a in sys.argv[1:]]
REPO = args[0] if args and not args[0].startswith('-') else '.'
BACKFILL = int(args[args.index('--backfill') + 1]) if '--backfill' in args else 0
DATA = os.path.join(REPO, 'data')
LOG = os.path.join(DATA, 'bpi', 'log.json')
SUM = os.path.join(DATA, 'bpi', 'summary.json')
CT = timezone(timedelta(hours=-6))
NOW = datetime.now(timezone.utc)
UA = {'User-Agent': 'Mozilla/5.0 (model-dashboard second opinion)'}
PATH = {'nba': 'basketball/nba', 'cbb': 'basketball/mens-college-basketball',
        'nfl': 'football/nfl', 'cfb': 'football/college-football'}
HLG = {'nba': 'NBA', 'cbb': 'NCAAB', 'nfl': 'NFL', 'cfb': 'NCAA'}      # history.json league names
BE = 0.5238


def get(url, tries=3):
    for i in range(tries):
        try:
            with urllib.request.urlopen(urllib.request.Request(url, headers=UA), timeout=25) as r:
                return json.load(r)
        except Exception as e:
            if i == tries - 1:
                print('  fetch failed', url[-80:], repr(e)[:100])
                return None
            time.sleep(2 + 3 * i)


def jload(p, d):
    try:
        return json.load(open(p))
    except Exception:
        return d


nrm = lambda s: re.sub(r'[^a-z0-9]', '', str(s or '').lower().replace('*', ''))


def same(a, t):
    k = nrm(a)
    return bool(k) and any(nrm(t.get(f)) == k for f in ('abbreviation', 'displayName', 'shortDisplayName', 'name', 'location'))


def predictor(lg, gid):
    js = get(f"https://site.api.espn.com/apis/site/v2/sports/{PATH[lg]}/summary?event={gid}")
    if not js:
        return None
    pr = js.get('predictor') or {}
    try:
        h = float((pr.get('homeTeam') or {}).get('gameProjection'))
    except (TypeError, ValueError):
        return None
    comp = (((js.get('header') or {}).get('competitions')) or [{}])[0]
    st = (((comp.get('status') or {}).get('type')) or {}).get('state')
    cs = comp.get('competitors') or []
    home = next((c.get('team') or {} for c in cs if c.get('homeAway') == 'home'), {})
    away = next((c.get('team') or {} for c in cs if c.get('homeAway') == 'away'), {})
    return {'home_pct': round(h, 1), 'state': st, 'home': home, 'away': away}


def scoreboard_ids(lg, dates):
    """ESPN ids for football picks (the football sheets have no ESPN id)."""
    evs = []
    for d in sorted(dates):
        q = f"dates={d.replace('-', '')}" + ('&groups=80&limit=300' if lg == 'cfb' else '')
        js = get(f"https://site.api.espn.com/apis/site/v2/sports/{PATH[lg]}/scoreboard?{q}") or {}
        for ev in js.get('events', []) or []:
            c = (ev.get('competitions') or [{}])[0]
            cs = c.get('competitors') or []
            h = next((x.get('team') or {} for x in cs if x.get('homeAway') == 'home'), {})
            a = next((x.get('team') or {} for x in cs if x.get('homeAway') == 'away'), {})
            evs.append((str(ev.get('id')), a, h))
    return evs


def side_team(txt):
    m = re.match(r'^(.*\S)\s+[+-]?\d+(?:\.\d+)?$', str(txt or '').strip())
    return m.group(1) if m else None


def capture(log):
    P = jload(os.path.join(DATA, 'picks.json'), {}).get('leagues', {})
    today = NOW.astimezone(CT).date()
    keep = {(today + timedelta(days=i)).isoformat() for i in (-1, 0, 1, 2)}
    jobs = []
    for lg in PATH:
        games = [g for g in (P.get(lg) or {}).get('games', []) if (g.get('best') or g.get('bestOld')) and g.get('date') in keep]
        if not games:
            continue
        evs = None
        for g in games:
            gid = g.get('id')
            if not gid:
                if evs is None:
                    evs = scoreboard_ids(lg, {x['date'] for x in games})
                hit = next((e for e in evs if same(g['away'], e[1]) and same(g['home'], e[2])), None) \
                    or next((e for e in evs if same(g['away'], e[2]) and same(g['home'], e[1])), None)
                gid = hit and hit[0]
            if gid:
                jobs.append((lg, str(gid), g))
    print(f'{len(jobs)} picks to check')

    def one(job):
        lg, gid, g = job
        return job, predictor(lg, gid)
    n = 0
    with ThreadPoolExecutor(6) as ex:
        for (lg, gid, g), pr in ex.map(one, jobs):
            if not pr or pr['state'] != 'pre':
                continue                     # only pregame numbers count
            k = f'{lg}|{gid}'
            row = row_for(lg, gid, g, pr)
            if row:
                log[k] = row
                n += 1
    print(f'captured {n} pregame ESPN projections')


def row_for(lg, gid, g, pr):
    h = pr['home_pct']
    # which side of ESPN's game is the sheet's home team (neutral sites can be listed the other way round)
    flip = same(g['home'], pr['away']) and not same(g['home'], pr['home'])
    home_pct = 100 - h if flip else h
    pick_home = nrm(g.get('pick')) == nrm(g.get('home'))
    row = {'lg': lg, 'id': gid, 'date': g.get('date'), 'away': g.get('away'), 'home': g.get('home'), 'pick': g.get('pick'),
           'espn_pick_pct': round(home_pct if pick_home else 100 - home_pct, 1),
           'best': bool(g.get('bestOld')), 'value': bool(g.get('best') and g.get('value')),
           'at': NOW.astimezone(CT).isoformat(timespec='minutes')}
    if row['value']:
        vt = side_team(g['value'].get('side'))
        mkt = g.get('mkt', g.get('vegas'))
        try:
            mkt = float(mkt)
        except (TypeError, ValueError):
            mkt = None
        if vt and mkt is not None:
            v_is_pick = nrm(vt) == nrm(g.get('pick'))
            row['value_side'] = g['value'].get('side')
            row['espn_value_pct'] = row['espn_pick_pct'] if v_is_pick else round(100 - row['espn_pick_pct'], 1)
            row['mkt_value_pct'] = round(mkt if v_is_pick else 100 - mkt, 1)
    return row


def backfill(log, days):
    H = jload(os.path.join(DATA, 'history.json'), {}).get('rows', [])
    lo = (NOW.astimezone(CT).date() - timedelta(days=days)).isoformat()
    inv = {v: k for k, v in HLG.items()}
    jobs = []
    for r in H:
        lg = inv.get(r.get('lg'))
        if lg not in ('nba', 'cbb') or r.get('date', '') < lo or not (r.get('bestOld') or r.get('best')):
            continue
        gid = str(r.get('key', '')).split('|')[-1]
        if not gid.isdigit() or f'{lg}|{gid}' in log:
            continue
        jobs.append((lg, gid, r))
    print(f'backfill: {len(jobs)} finished picks from the last {days} days')

    def one(job):
        lg, gid, r = job
        return job, predictor(lg, gid)
    n = 0
    with ThreadPoolExecutor(8) as ex:
        for (lg, gid, r), pr in ex.map(one, jobs):
            if not pr:
                continue
            g = {'away': r['away'], 'home': r['home'], 'pick': r['pick'], 'date': r['date'],
                 'bestOld': r.get('bestOld', r.get('best')), 'best': False}
            row = row_for(lg, gid, g, pr)
            row['backfill'] = True
            log[f'{lg}|{gid}'] = row
            n += 1
    print(f'backfill: {n} with an ESPN projection')


def rec(rows, field):
    w = sum(1 for r in rows if r.get(field) == '✓')
    l = sum(1 for r in rows if r.get(field) == '✗')
    return {'w': w, 'l': l, 'pct': round(100 * w / (w + l), 1) if w + l else None}


def grade(log):
    H = jload(os.path.join(DATA, 'history.json'), {}).get('rows', [])
    by = {}
    for r in H:
        by[(r.get('lg'), r.get('date'), nrm(r.get('away')), nrm(r.get('home')))] = r
    best_a, best_d, val_a, val_d = [], [], [], []
    per = {}
    for k, row in log.items():
        h = by.get((HLG[row['lg']], row['date'], nrm(row['away']), nrm(row['home'])))
        if not h:
            continue
        row['su'] = h.get('result')
        row['ats'] = h.get('ats')
        if row.get('best') and row['su'] in ('✓', '✗'):
            agree = row['espn_pick_pct'] > 50
            (best_a if agree else best_d).append(row)
            per.setdefault(row['lg'], {'a': [], 'd': []})['a' if agree else 'd'].append(row)
        if row.get('value') and row.get('espn_value_pct') is not None and row['ats'] in ('✓', '✗'):
            (val_a if row['espn_value_pct'] > row['mkt_value_pct'] else val_d).append(row)
    out = {'updated': NOW.astimezone(CT).isoformat(timespec='seconds'),
           'how': 'ESPN pregame win % (BPI/FPI) captured before each game. Best picks: agree = ESPN has the same favorite '
                  '(graded straight up). Value picks: agree = ESPN gives the value side a better chance than the market '
                  '(graded against the spread, 52.4% breaks even).',
           'logged': len(log),
           'best': {'agree': rec(best_a, 'su'), 'disagree': rec(best_d, 'su')},
           'value': {'agree': rec(val_a, 'ats'), 'disagree': rec(val_d, 'ats')},
           'by_lg': {lg: {'agree': rec(v['a'], 'su'), 'disagree': rec(v['d'], 'su')} for lg, v in per.items()}}
    print('best picks: agree', out['best']['agree'], 'disagree', out['best']['disagree'])
    print('value picks: agree', out['value']['agree'], 'disagree', out['value']['disagree'])
    return out


def main():
    log = jload(LOG, {}).get('rows', {}) if os.path.exists(LOG) else {}
    if BACKFILL:
        backfill(log, BACKFILL)
    capture(log)
    # keep ~120 days
    lo = (NOW.astimezone(CT).date() - timedelta(days=120)).isoformat()
    log = {k: v for k, v in log.items() if str(v.get('date', '')) >= lo}
    summ = grade(log)
    os.makedirs(os.path.dirname(LOG), exist_ok=True)
    json.dump({'updated': summ['updated'], 'rows': log}, open(LOG, 'w'), separators=(',', ':'))
    json.dump(summ, open(SUM, 'w'), indent=1)


if __name__ == '__main__':
    main()
