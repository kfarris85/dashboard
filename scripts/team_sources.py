"""More team-stat sources for game details (Kyle, Dec 14 2026: "add all 3").

    python3 -I scripts/team_sources.py <repo dir> [torvik] [moneypuck] [cfbd]

  torvik     college hoops  barttorvik.com {season}_team_results.csv + {season}_fffinal.csv (bulk files the site
                            owner offers for download) -> data/torvik.json      (T-Rank, adj. offense / defense,
                            tempo, Barthag, WAB, four factors), keyed by ESPN team id
  moneypuck  NHL            moneypuck.com seasonSummary/{season}/regular/teams.csv (their download page; free for
                            non-commercial use, credit MoneyPuck.com) -> data/moneypuck.json  (xG%, 5v5 rates,
                            high-danger shots, PP / PK, goalie saves above expected), keyed by ESPN abbreviation
  cfbd       college FB     api.collegefootballdata.com (free key in the CFBD_API_KEY secret; 3 calls a run, once
                            a day) -> data/cfbd.json  (SP+, EPA per play, success rate, explosiveness, havoc,
                            points per scoring opportunity, field position), keyed by ESPN team id
Each source is independent: one failing keeps its old file and doesn't stop the others.
Team names are matched to ESPN's team list; anything unmatched is printed so the alias table can be fixed.
"""
import sys, os, re, json, csv, io, time, difflib, unicodedata, datetime as dt, urllib.request

ROOT = sys.argv[1] if len(sys.argv) > 1 else '.'
# T-Rank answers GitHub's servers with 403 Forbidden (Dec 14 2026 run), so it is off by default; run it by name
# (`... team_sources.py . torvik`) if Bart Torvik allows it. College hoops goes to CollegeBasketballData instead (same key as CFBD).
ONLY = set(sys.argv[2:]) or {'moneypuck', 'cfbd', 'cbbd'}
DATA = os.path.join(ROOT, 'data')
UA = 'Mozilla/5.0 (compatible; kfarris85-dashboard/1.0; +https://kfarris85.github.io/dashboard/)'
NOW = dt.datetime.now(dt.timezone.utc)

def get(url, headers=None, tries=3):
    err = None
    for i in range(tries):
        try:
            req = urllib.request.Request(url, headers={'User-Agent': UA, **(headers or {})})
            with urllib.request.urlopen(req, timeout=40) as r:
                return r.read().decode('utf-8', 'replace')
        except Exception as e:
            err = e; time.sleep(2 + 4 * i)
    raise err

def write(name, obj):
    path = os.path.join(DATA, name)
    try: old = json.load(open(path))
    except Exception: old = None
    if old is not None and json.dumps({**old, 'updated': None}, sort_keys=True) == json.dumps({**obj, 'updated': None}, sort_keys=True):
        print(f'{name}: no change'); return
    json.dump(obj, open(path, 'w'), indent=1, ensure_ascii=False); print(f'{name}: written')

def norm(s):
    s = unicodedata.normalize('NFD', str(s or '')).encode('ascii', 'ignore').decode().lower()
    s = s.replace('&', 'and')
    return re.sub(r'[^a-z0-9]', '', s)

def espn_teams(path):
    j = json.loads(get(f'https://site.api.espn.com/apis/site/v2/sports/{path}/teams?limit=1000'))
    out = []
    for t in j['sports'][0]['leagues'][0]['teams']:
        t = t['team']
        out.append({'id': str(t['id']), 'abbr': t.get('abbreviation', ''), 'loc': t.get('location', ''), 'name': t.get('displayName', ''),
                    'short': t.get('shortDisplayName', ''), 'nick': t.get('name', '') or t.get('nickname', '')})
    return out

def matcher(teams, alias):
    keys = {}
    for t in teams:
        for v in (t['loc'], t['short'], t['name'], t['name'].replace(t['nick'], '').strip() if t['nick'] else ''):
            k = norm(v)
            if k and k not in keys: keys[k] = t['id']
    def find(name):
        cands = [alias.get(name, name), name]
        n = name
        if n.startswith('St. '): cands.append('Saint ' + n[4:])
        cands.append(re.sub(r'\bSt\.?$', 'State', n)); cands.append(n.replace(' St. ', ' State '))
        cands.append(re.sub(r'\bSt\.', 'State', n)); cands.append(re.sub(r'\bSt\.', 'Saint', n))
        for c in cands:
            k = norm(c)
            if k in keys: return keys[k], 'exact'
        close = difflib.get_close_matches(norm(cands[0]), keys.keys(), n=1, cutoff=0.88)
        if close: return keys[close[0]], 'fuzzy:' + close[0]
        return None, None
    return find

def num(v):
    try: return float(v)
    except Exception: return None

def rnd(v, d=1):
    return None if v is None else round(v, d)

# ---------------------------------------------------------------- T-Rank (college basketball)
TV_ALIAS = {
    'Connecticut': 'UConn', 'Mississippi': 'Ole Miss', 'UMKC': 'Kansas City', 'LIU': 'Long Island University',
    'Illinois Chicago': 'UIC', 'Cal Baptist': 'California Baptist', 'SIU Edwardsville': 'SIUE', 'USC Upstate': 'South Carolina Upstate',
    'Massachusetts': 'UMass', 'Hawaii': "Hawai'i", 'Nicholls St.': 'Nicholls', 'Southeastern Louisiana': 'SE Louisiana',
    'McNeese St.': 'McNeese', 'Grambling St.': 'Grambling', 'Sam Houston St.': 'Sam Houston', 'Albany': 'UAlbany', 'Seattle': 'Seattle U',
    'Louisiana Lafayette': 'Louisiana', 'Louisiana Monroe': 'UL Monroe', 'Tennessee Martin': 'UT Martin', 'Nebraska Omaha': 'Omaha',
    'Texas A&M Corpus Chris': 'Texas A&M-Corpus Christi', 'Arkansas Pine Bluff': 'Arkansas-Pine Bluff', 'Bethune Cookman': 'Bethune-Cookman',
    'Gardner Webb': 'Gardner-Webb', 'IU Indy': 'IU Indianapolis', 'Queens': 'Queens University', 'Miami FL': 'Miami', 'Miami OH': 'Miami (OH)',
    'Loyola MD': 'Loyola Maryland', 'Loyola Chicago': 'Loyola Chicago', 'N.C. State': 'NC State', 'Southeast Missouri St.': 'Southeast Missouri State',
    'Mississippi Valley St.': 'Mississippi Valley State', 'Saint Francis': 'Saint Francis', 'St. Francis PA': 'Saint Francis',
    'Purdue Fort Wayne': 'Purdue Fort Wayne', 'Detroit Mercy': 'Detroit Mercy', 'UT Rio Grande Valley': 'UT Rio Grande Valley',
    'Texas A&M Commerce': 'East Texas A&M', 'Cal St. Fullerton': 'Cal State Fullerton', 'Cal St. Northridge': 'Cal State Northridge',
    'Cal St. Bakersfield': 'Cal State Bakersfield', 'Penn': 'Pennsylvania', 'FIU': 'Florida International', 'Charleston': 'Charleston',
    'College of Charleston': 'Charleston', 'Southern Miss': 'Southern Miss', 'Kansas City': 'Kansas City', 'Central Connecticut': 'Central Connecticut',
    'Saint Mary\'s': "Saint Mary's", 'Mount St. Mary\'s': "Mount St. Mary's", 'St. Thomas': 'St. Thomas-Minnesota', 'Utah Tech': 'Utah Tech',
    'UMass Lowell': 'UMass Lowell', 'Maryland Eastern Shore': 'Maryland Eastern Shore', 'Little Rock': 'Little Rock', 'UNC Greensboro': 'UNC Greensboro',
}

def torvik():
    now = dt.datetime.now(dt.timezone(dt.timedelta(hours=-6)))
    season = now.year + 1 if now.month >= 10 else now.year
    res = list(csv.reader(io.StringIO(get(f'https://barttorvik.com/{season}_team_results.csv'))))
    H = res[0]; rows = res[1:]
    col = {h: i for i, h in reversed(list(enumerate(H)))}   # first occurrence wins for repeated names
    try: ff = list(csv.reader(io.StringIO(get(f'https://barttorvik.com/{season}_fffinal.csv'))))[1:]
    except Exception as e: print('four factors file:', type(e).__name__); ff = []
    ffm = {r[0]: r for r in ff if r}
    find = matcher(espn_teams('basketball/mens-college-basketball'), TV_ALIAS)
    teams, unmatched, fuzzy = {}, [], []
    for r in rows:
        if len(r) < 10: continue
        name = r[1]; tid, how = find(name)
        if not tid: unmatched.append(name); continue
        if how != 'exact': fuzzy.append(f'{name} -> {how}')
        f = ffm.get(name)
        t = {'name': name, 'rank': int(num(r[0]) or 0), 'conf': r[2], 'record': r[3],
             'adjoe': rnd(num(r[4])), 'adjoeRk': int(num(r[5]) or 0), 'adjde': rnd(num(r[6])), 'adjdeRk': int(num(r[7]) or 0),
             'barthag': rnd(num(r[8]), 3), 'adjt': rnd(num(r[col['adjt']])) if 'adjt' in col else None,
             'wab': rnd(num(r[col['WAB']]), 1) if 'WAB' in col else None}
        if f and len(f) >= 20:
            t['ff'] = {'efg': rnd(num(f[1])), 'efgD': rnd(num(f[3])), 'ftr': rnd(num(f[5])), 'ftrD': rnd(num(f[7])), 'orb': rnd(num(f[9])),
                       'orbD': rnd(num(f[11])), 'tov': rnd(num(f[13])), 'tovD': rnd(num(f[15])), 'p3': rnd(num(f[17])), 'p3D': rnd(num(f[19]))}
        teams[tid] = t
    print(f'torvik {season}: {len(rows)} teams, matched {len(teams)}, fuzzy {len(fuzzy)}, unmatched {len(unmatched)}')
    for x in fuzzy: print('   fuzzy', x)
    for x in unmatched: print('   unmatched', x)
    if len(teams) < 300: raise RuntimeError('too few T-Rank teams matched; keeping the old file')
    write('torvik.json', {'updated': NOW.isoformat(timespec='seconds'), 'season': season, 'source': 'barttorvik.com (T-Rank)', 'teams': teams})

# ---------------------------------------------------------------- MoneyPuck (NHL)
MP_ESPN = {'NJD': 'NJ', 'SJS': 'SJ', 'LAK': 'LA', 'TBL': 'TB'}

def moneypuck():
    now = dt.datetime.now(dt.timezone(dt.timedelta(hours=-6)))
    season = now.year if now.month >= 9 else now.year - 1
    rows = list(csv.DictReader(io.StringIO(get(f'https://moneypuck.com/moneypuck/playerData/seasonSummary/{season}/regular/teams.csv'))))
    by = {}
    for r in rows: by.setdefault(r['team'], {})[r['situation']] = r
    teams = {}
    for ab, S in by.items():
        A, E, PP, PK = S.get('all'), S.get('5on5'), S.get('5on4'), S.get('4on5')
        if not A or not E: continue
        f = lambda R, k: num(R.get(k)) if R else None
        share = lambda R, kf, ka: rnd(100 * f(R, kf) / (f(R, kf) + f(R, ka))) if R and f(R, kf) is not None and f(R, ka) is not None and (f(R, kf) + f(R, ka)) else None
        per60 = lambda R, k: (f(R, k) / f(R, 'iceTime') * 3600) if R and f(R, k) is not None and f(R, 'iceTime') else None
        t = {'gp': int(f(A, 'games_played') or 0),
             'xgPct': share(A, 'xGoalsFor', 'xGoalsAgainst'), 'xgPct5': share(E, 'xGoalsFor', 'xGoalsAgainst'),
             'cfPct5': share(E, 'shotAttemptsFor', 'shotAttemptsAgainst'),
             'xgf60': rnd(per60(E, 'xGoalsFor'), 2), 'xga60': rnd(per60(E, 'xGoalsAgainst'), 2),
             'hdf60': rnd(per60(E, 'highDangerShotsFor'), 1), 'hda60': rnd(per60(E, 'highDangerShotsAgainst'), 1),
             'ppxg60': rnd(per60(PP, 'xGoalsFor'), 2), 'pkxga60': rnd(per60(PK, 'xGoalsAgainst'), 2),
             'gsax': rnd((f(A, 'xGoalsAgainst') or 0) - (f(A, 'goalsAgainst') or 0), 1),
             'fin': rnd((f(A, 'goalsFor') or 0) - (f(A, 'xGoalsFor') or 0), 1)}
        teams[MP_ESPN.get(ab, ab)] = t
        if ab == 'UTA': teams['UTAH'] = t
    print(f'moneypuck {season}: {len(teams)} teams')
    if len(teams) < 30: raise RuntimeError('too few MoneyPuck teams; keeping the old file')
    write('moneypuck.json', {'updated': NOW.isoformat(timespec='seconds'), 'season': season, 'source': 'MoneyPuck.com', 'teams': teams})

# ---------------------------------------------------------------- CollegeFootballData (college football)
def cfbd():
    key = os.environ.get('CFBD_API_KEY', '').strip()
    if not key: print('cfbd: no CFBD_API_KEY secret yet; skipped'); return
    path = os.path.join(DATA, 'cfbd.json')
    try:
        old = json.load(open(path))
        if (NOW - dt.datetime.fromisoformat(old['updated'])).total_seconds() < 20 * 3600 and os.environ.get('FORCE') != '1':
            print('cfbd: updated in the last 20 hours; skipped (free tier is 1,000 calls a month)'); return
    except Exception: pass
    now = dt.datetime.now(dt.timezone(dt.timedelta(hours=-6)))
    season = now.year if now.month >= 8 else now.year - 1
    H = {'Authorization': 'Bearer ' + key, 'Accept': 'application/json'}
    api = lambda p: json.loads(get('https://api.collegefootballdata.com' + p, H))
    adv = api(f'/stats/season/advanced?year={season}&excludeGarbageTime=true')
    sp = api(f'/ratings/sp?year={season}')
    fbs = api(f'/teams/fbs?year={season}')
    espn = espn_teams('football/college-football'); eid = {t['id'] for t in espn}
    find = matcher(espn, {})
    ids = {}
    for t in fbs:
        sid = str(t.get('id', ''))
        ids[t['school']] = sid if sid in eid else (find(t['school'])[0] or '')
    def tid(school):
        return ids.get(school) or find(school)[0]
    teams = {}
    def g(d, *ks):
        for k in ks: d = d.get(k) if isinstance(d, dict) else None
        return d
    rk = lambda vals, hi=True: {k: i + 1 for i, (k, v) in enumerate(sorted([(k, v) for k, v in vals.items() if v is not None], key=lambda kv: -kv[1] if hi else kv[1]))}
    for a in adv:
        t = tid(a['team'])
        if not t: continue
        o, d = a.get('offense') or {}, a.get('defense') or {}
        teams[t] = {'school': a['team'], 'conf': a.get('conference'),
                    'off': {'ppa': rnd(g(o, 'ppa'), 3), 'sr': rnd((g(o, 'successRate') or 0) * 100), 'expl': rnd(g(o, 'explosiveness'), 3),
                            'ppo': rnd(g(o, 'pointsPerOpportunity'), 2), 'start': rnd(g(o, 'fieldPosition', 'averageStart')),
                            'havoc': rnd((g(o, 'havoc', 'total') or 0) * 100), 'rush': rnd(g(o, 'rushingPlays', 'ppa'), 3), 'pass': rnd(g(o, 'passingPlays', 'ppa'), 3)},
                    'def': {'ppa': rnd(g(d, 'ppa'), 3), 'sr': rnd((g(d, 'successRate') or 0) * 100), 'expl': rnd(g(d, 'explosiveness'), 3),
                            'ppo': rnd(g(d, 'pointsPerOpportunity'), 2), 'start': rnd(g(d, 'fieldPosition', 'averageStart')),
                            'havoc': rnd((g(d, 'havoc', 'total') or 0) * 100), 'rush': rnd(g(d, 'rushingPlays', 'ppa'), 3), 'pass': rnd(g(d, 'passingPlays', 'ppa'), 3)}}
    for s in sp:
        t = tid(s.get('team', ''))
        if not t or t not in teams: continue
        teams[t]['sp'] = {'rating': rnd(s.get('rating')), 'rank': s.get('ranking'), 'off': rnd(g(s, 'offense', 'rating')), 'offRk': g(s, 'offense', 'ranking'),
                          'def': rnd(g(s, 'defense', 'rating')), 'defRk': g(s, 'defense', 'ranking'), 'st': rnd(g(s, 'specialTeams', 'rating'))}
    for side, hi in (('off', True), ('def', False)):
        r = rk({k: v[side]['ppa'] for k, v in teams.items()}, hi)
        for k, n in r.items(): teams[k][side]['ppaRk'] = n
    miss = [a['team'] for a in adv if not tid(a['team'])]
    print(f'cfbd {season}: advanced {len(adv)}, SP+ {len(sp)}, matched {len(teams)}, unmatched {len(miss)}', miss[:20])
    if len(teams) < 100: raise RuntimeError('too few CFBD teams matched; keeping the old file')
    write('cfbd.json', {'updated': NOW.isoformat(timespec='seconds'), 'season': season, 'source': 'CollegeFootballData.com', 'teams': teams})

# ---------------------------------------------------------------- CollegeBasketballData (college hoops; same key as CFBD)
def shape(x, d=0):
    if isinstance(x, dict): return {k: shape(v, d + 1) for k, v in list(x.items())[:40]} if d < 3 else '{..}'
    if isinstance(x, list): return [shape(x[0], d + 1)] if x else []
    return type(x).__name__

def cbbd():
    key = os.environ.get('CFBD_API_KEY', '').strip()
    if not key: print('cbbd: no key; skipped'); return
    now = dt.datetime.now(dt.timezone(dt.timedelta(hours=-6)))
    season = now.year + 1 if now.month >= 10 else now.year
    H = {'Authorization': 'Bearer ' + key, 'Accept': 'application/json'}
    api = lambda p: json.loads(get('https://api.collegebasketballdata.com' + p, H))
    rat = api(f'/ratings/adjusted?season={season}')
    print('cbbd ratings', len(rat), json.dumps(shape(rat[:1]))[:900])
    st = api(f'/stats/team/season?season={season}')
    ffs = (st[0].get('teamStats') or {}).get('fourFactors') if st else None
    print('cbbd fourFactors keys', list((ffs or {}).keys()), '3pt keys', list(((st[0].get('teamStats') or {}).get('threePointFieldGoals') or {}).keys()) if st else None)
    def pick(ff, *pats):
        for k, v in (ff or {}).items():
            if any(re.search(p, k, re.I) for p in pats) and isinstance(v, (int, float)): return v
        return None
    pct = lambda v: None if v is None else rnd(v * 100 if v <= 1.5 else v)
    find = matcher(espn_teams('basketball/mens-college-basketball'), TV_ALIAS)
    stats = {}
    for x in st:
        if x.get('seasonLabel') and 'post' in str(x.get('seasonLabel')).lower(): continue
        stats[x['team']] = x
    teams, miss = {}, []
    for r in rat:
        tid, how = find(r['team'])
        if not tid: miss.append(r['team']); continue
        rk = r.get('rankings') or {}
        t = {'name': r['team'], 'conf': r.get('conference'), 'rank': rk.get('net'), 'net': rnd(r.get('netRating')),
             'adjoe': rnd(r.get('offensiveRating')), 'adjoeRk': rk.get('offense'), 'adjde': rnd(r.get('defensiveRating')), 'adjdeRk': rk.get('defense')}
        x = stats.get(r['team'])
        if x:
            T, O = x.get('teamStats') or {}, x.get('opponentStats') or {}
            f, g = T.get('fourFactors') or {}, O.get('fourFactors') or {}
            t.update({'record': f"{x.get('wins', 0)}-{x.get('losses', 0)}", 'adjt': rnd(x.get('pace'))})
            t['ff'] = {'efg': pct(pick(f, r'effective')), 'efgD': pct(pick(g, r'effective')), 'tov': pct(pick(f, r'turnover')), 'tovD': pct(pick(g, r'turnover')),
                       'orb': pct(pick(f, r'offensiveRebound')), 'orbD': pct(pick(g, r'offensiveRebound')), 'ftr': pct(pick(f, r'freeThrowRate', r'ftRate')),
                       'p3': pct(pick(T.get('threePointFieldGoals') or {}, r'pct', r'percent'))}
        teams[tid] = t
    print(f'cbbd {season}: ratings {len(rat)}, matched {len(teams)}, unmatched {len(miss)}', miss[:30])
    if len(teams) < 300: raise RuntimeError('too few CBBD teams matched; keeping the old file')
    write('cbbd.json', {'updated': NOW.isoformat(timespec='seconds'), 'season': season, 'source': 'CollegeBasketballData.com', 'teams': teams})

if __name__ == '__main__':
    os.makedirs(DATA, exist_ok=True); bad = []
    for name, fn in (('torvik', torvik), ('moneypuck', moneypuck), ('cfbd', cfbd), ('cbbd', cbbd)):
        if name not in ONLY: continue
        try: fn()
        except Exception as e: bad.append(name); print(f'{name} FAILED: {type(e).__name__}: {e}')
    sys.exit(1 if bad else 0)
