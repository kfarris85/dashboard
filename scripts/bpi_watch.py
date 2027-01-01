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
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from bets import NFL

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
    return {'home_pct': round(h, 1), 'state': st, 'home': home, 'away': away, 'neutral': bool(comp.get('neutralSite'))}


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
        # Dec 13 2026: every pick, not just ★/✓, so the blend test (model vs ESPN vs market) has a real sample
        games = [g for g in (P.get(lg) or {}).get('games', []) if g.get('pick') and not g.get('early') and g.get('date') in keep]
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


ALT = {}


def alt_home_pct(lg, pr):
    """Home win % from a public rating, captured pregame like ESPN's (Dec 14 2026). College football: SP+ rating gap
    + 2.5 home field, SD 15.25 (the live NCAA model's game SD). College hoops: CollegeBasketballData adjusted net
    rating (pts per 100) times the two teams' average pace / 100, + 3 home court, SD 10.7 (the live CBB model's).
    Rough conversions, the same for every game, so the test compares like with like."""
    if lg not in ('cfb', 'cbb'):
        return None
    f = 'cfbd.json' if lg == 'cfb' else 'cbbd.json'
    if f not in ALT:
        ALT[f] = jload(os.path.join(DATA, f), {}).get('teams', {})
    T = ALT[f]
    H, A = T.get(str((pr.get('home') or {}).get('id'))), T.get(str((pr.get('away') or {}).get('id')))
    if not H or not A:
        return None
    try:
        if lg == 'cfb':
            m = H['sp']['rating'] - A['sp']['rating'] + (0 if pr.get('neutral') else 2.5); sd = 15.25
        else:
            pace = ((H.get('adjt') or 68) + (A.get('adjt') or 68)) / 2
            m = (H['net'] - A['net']) * pace / 100 + (0 if pr.get('neutral') else 3.0); sd = 10.7
    except (KeyError, TypeError):
        return None
    import math
    return round(100 * 0.5 * (1 + math.erf(m / sd / math.sqrt(2))), 1)


def row_for(lg, gid, g, pr):
    h = pr['home_pct']
    # which side of ESPN's game is the sheet's home team (neutral sites can be listed the other way round)
    flip = same(g['home'], pr['away']) and not same(g['home'], pr['home'])
    home_pct = 100 - h if flip else h
    pick_home = nrm(g.get('pick')) == nrm(g.get('home'))
    row = {'lg': lg, 'id': gid, 'date': g.get('date'), 'away': g.get('away'), 'home': g.get('home'), 'pick': g.get('pick'), 'followed': bool(g.get('followed')),
           'espn_pick_pct': round(home_pct if pick_home else 100 - home_pct, 1),
           'best': bool(g.get('bestOld')), 'value': bool(g.get('best') and g.get('value')),
           'at': NOW.astimezone(CT).isoformat(timespec='minutes')}
    alt = alt_home_pct(lg, pr)   # Dec 14 2026: SP+ (college football) / CBBD adjusted ratings (college hoops) as a third opinion
    if alt is not None:
        ah = 100 - alt if flip else alt
        row['alt_pick_pct'] = round(ah if pick_home else 100 - ah, 1)
        row['alt_src'] = 'SP+' if lg == 'cfb' else 'CBBD'
    for f, keys in (('model_pct', ('pm', 'win')), ('mkt_pct', ('mkt', 'vegas'))):   # Dec 13 2026: for the blend test
        v = next((g.get(x) for x in keys if g.get(x) is not None), None)
        try:
            row[f] = round(float(v), 1)
        except (TypeError, ValueError):
            pass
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


def blend_scores(rows):
    """Dec 13 2026: does mixing ESPN's number in beat the model alone? Log loss and Brier for the pick winning,
    on games with all three numbers captured pregame (not backfilled). Lower is better. Display only."""
    import math
    cand = {'market': lambda r: r['mkt_pct'], 'model': lambda r: r['model_pct'], 'espn': lambda r: r['espn_pick_pct'],
            'model+espn': lambda r: (r['model_pct'] + r['espn_pick_pct']) / 2,
            'market+espn': lambda r: (r['mkt_pct'] + r['espn_pick_pct']) / 2}
    def score(rs, C=None):
        C = C or cand
        out = {'n': len(rs)}
        if not rs:
            return out
        for name, f in C.items():
            ll = br = 0.0
            for r in rs:
                q = min(.99, max(.01, f(r) / 100)); y = 1.0 if r['su'] == '✓' else 0.0
                ll -= y * math.log(q) + (1 - y) * math.log(1 - q); br += (q - y) ** 2
            out[name] = {'logloss': round(ll / len(rs), 4), 'brier': round(br / len(rs), 4)}
        out['best'] = min(C, key=lambda k: out[k]['logloss'])
        return out
    ok = [r for r in rows if r.get('su') in ('✓', '✗') and not r.get('backfill')
          and all(r.get(f) is not None for f in ('model_pct', 'mkt_pct', 'espn_pick_pct'))]
    okA = [r for r in ok if r.get('alt_pick_pct') is not None]
    cand_alt = {**cand, 'rating': lambda r: r['alt_pick_pct'], 'model+rating': lambda r: (r['model_pct'] + r['alt_pick_pct']) / 2,
                'model+espn+rating': lambda r: (r['model_pct'] + r['espn_pick_pct'] + r['alt_pick_pct']) / 3}
    res = {'how': 'Win chance for the pick from the market, the model, ESPN (BPI/FPI), and 50/50 mixes. Log loss: lower is better. '
                  'Read it once a league has 300+ games; a mix that keeps beating "model" is a candidate for the monthly review.',
           'all': score(ok), 'by_lg': {}, 'rating': {}}
    for lg in sorted({r['lg'] for r in ok}):
        res['by_lg'][lg] = score([r for r in ok if r['lg'] == lg])
    for lg in sorted({r['lg'] for r in okA}):   # 'rating' = SP+ for college football, CBBD for college hoops
        res['rating'][lg] = score([r for r in okA if r['lg'] == lg], cand_alt)
    return res


def grade(log):
    H = jload(os.path.join(DATA, 'history.json'), {}).get('rows', [])
    by = {}
    nick = lambda r, s: NFL.get(r.get(s), r.get(s)) if r.get('lg') == 'NFL' else r.get(s)      # Jan 1 2027: picks say "Lions", history says "DET", so no NFL game was ever graded here
    for r in H:
        by[(r.get('lg'), r.get('date'), nrm(nick(r, 'away')), nrm(nick(r, 'home')))] = r
    best_a, best_d, val_a, val_d = [], [], [], []
    per = {}
    for k, row in log.items():
        h = by.get((HLG[row['lg']], row['date'], nrm(row['away']), nrm(row['home'])))
        if not h:
            continue
        row['su'] = h.get('result')
        if bool(h.get('followed')) != bool(row.get('followed')):      # logged before the pick moved to the Vegas favorite: grade the side in this row
            row['su'] = {'✓': '✗', '✗': '✓'}.get(row['su'], row['su'])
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
           'by_lg': {lg: {'agree': rec(v['a'], 'su'), 'disagree': rec(v['d'], 'su')} for lg, v in per.items()},
           'blend': blend_scores(list(log.values()))}
    print('best picks: agree', out['best']['agree'], 'disagree', out['best']['disagree'])
    print('value picks: agree', out['value']['agree'], 'disagree', out['value']['disagree'])
    b = out['blend']['all']; print('blend test:', b.get('n'), 'graded games', {k: v['logloss'] for k, v in b.items() if isinstance(v, dict)})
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
