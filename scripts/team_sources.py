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
  nflverse   NFL            nflverse play-by-play (GitHub release, free) -> data/nflverse.json  (EPA per play, pass / rush EPA,
                            success rate, explosive plays, 3rd down, sacks, turnovers, TD drives; offense and defense)
  nba4       NBA            hoopR team box scores (GitHub, free) -> data/nba4.json  (offensive / defensive / net rating per
                            100 possessions, pace, four factors, net rating over the last 10)
  mls        MLS            American Soccer Analysis public API (free, no key) -> data/asa_mls.json  (xG for / against / difference
                            per game, shots, shot share, goals minus xG, points vs expected points)
Each source is independent: one failing keeps its old file and doesn't stop the others.
Team names are matched to ESPN's team list; anything unmatched is printed so the alias table can be fixed.
"""
import sys, os, re, json, csv, io, time, difflib, unicodedata, datetime as dt, urllib.request, urllib.parse

ROOT = sys.argv[1] if len(sys.argv) > 1 else '.'
# T-Rank answers GitHub's servers with 403 Forbidden (Dec 14 2026 run), so it is off by default; run it by name
# (`... team_sources.py . torvik`) if Bart Torvik allows it. College hoops goes to CollegeBasketballData instead (same key as CFBD).
ONLY = set(sys.argv[2:]) or {'moneypuck', 'cfbd', 'cbbd', 'nflverse', 'nba4', 'mls', 'ufcstats', 'pgastats'}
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

# ---------------------------------------------------------------- nflverse (NFL; Dec 14 2026: "add sources for the best team stats")
NFLV_ESPN = {'LA': 'LAR', 'WAS': 'WSH'}

def nflverse():
    """EPA / success rate / explosive plays from nflverse play-by-play (free, on GitHub, updated nightly in season).
    Garbage time left out the way most public EPA tables do it: 4th-quarter plays with win chance under 5% or over 95%."""
    import pandas as pd, tempfile
    now = dt.datetime.now(dt.timezone(dt.timedelta(hours=-6)))
    season = now.year if now.month >= 3 else now.year - 1
    tmp = os.path.join(tempfile.gettempdir(), f'pbp_{season}.parquet')
    req = urllib.request.Request(f'https://github.com/nflverse/nflverse-data/releases/download/pbp/play_by_play_{season}.parquet', headers={'User-Agent': UA})
    with urllib.request.urlopen(req, timeout=180) as r, open(tmp, 'wb') as f: f.write(r.read())
    cols = ['season_type', 'week', 'game_id', 'posteam', 'defteam', 'play_type', 'epa', 'success', 'pass', 'rush', 'yards_gained', 'wp', 'qtr',
            'down', 'first_down', 'touchdown', 'sack', 'interception', 'fumble_lost', 'drive', 'fixed_drive_result']
    P = pd.read_parquet(tmp, columns=cols)
    P = P[(P.season_type == 'REG') & P.play_type.isin(['pass', 'run']) & P.epa.notna() & P.posteam.notna()]
    P = P[~((P.qtr >= 4) & ((P.wp < .05) | (P.wp > .95)))]
    P['expl'] = ((P['pass'] == 1) & (P.yards_gained >= 20)) | ((P['rush'] == 1) & (P.yards_gained >= 10))
    P['to'] = (P.interception == 1) | (P.fumble_lost == 1)
    espn = {t['abbr']: t['id'] for t in espn_teams('football/nfl')}
    def side(g):
        pa, ru, d3 = g[g['pass'] == 1], g[g['rush'] == 1], g[g.down == 3]
        drives = g.groupby(['game_id', 'drive']).fixed_drive_result.first()
        return {'plays': int(len(g)), 'epa': rnd(g.epa.mean(), 3), 'sr': rnd(100 * g.success.mean()),
                'pass': rnd(pa.epa.mean(), 3), 'rush': rnd(ru.epa.mean(), 3), 'expl': rnd(100 * g.expl.mean()),
                'd3': rnd(100 * ((d3.first_down == 1) | (d3.touchdown == 1)).mean()) if len(d3) else None,
                'sack': rnd(100 * pa.sack.mean()) if len(pa) else None, 'to': rnd(100 * g.to.mean(), 2),
                'tdDrive': rnd(100 * (drives == 'Touchdown').mean()) if len(drives) else None}
    teams = {}
    for ab in sorted(P.posteam.unique()):
        tid = espn.get(NFLV_ESPN.get(ab, ab))
        if not tid: print('nflverse unmatched', ab); continue
        teams[tid] = {'abbr': NFLV_ESPN.get(ab, ab), 'gp': int(P[P.posteam == ab].game_id.nunique()),
                      'off': side(P[P.posteam == ab]), 'def': side(P[P.defteam == ab])}
    for k in teams: teams[k]['net'] = rnd(teams[k]['off']['epa'] - teams[k]['def']['epa'], 3)
    for side_, key, hi in (('off', 'epa', True), ('def', 'epa', False), ('off', 'pass', True), ('def', 'pass', False), ('off', 'rush', True), ('def', 'rush', False)):
        order = sorted(teams, key=lambda k: teams[k][side_][key] * (-1 if hi else 1))
        for i, k in enumerate(order): teams[k][side_][key + 'Rk'] = i + 1
    for i, k in enumerate(sorted(teams, key=lambda k: -teams[k]['net'])): teams[k]['netRk'] = i + 1
    wk = int(P.week.max()) if len(P) else 0
    print(f'nflverse {season}: {len(teams)} teams through week {wk}, {len(P)} plays')
    if len(teams) < 32: raise RuntimeError('fewer than 32 NFL teams; keeping the old file')
    write('nflverse.json', {'updated': NOW.isoformat(timespec='seconds'), 'season': season, 'through_week': wk,
                            'source': 'nflverse play-by-play', 'garbage': '4th-quarter plays at <5% or >95% win chance left out', 'teams': teams})

# ---------------------------------------------------------------- NBA four factors (hoopR team box scores; Dec 14 2026)
def nba4():
    """Possession-based ratings and Dean Oliver's four factors from hoopR's ESPN team box scores (free, on GitHub,
    updated daily). Regular season and NBA Cup games; All-Star and exhibitions are left out."""
    import pandas as pd
    now = dt.datetime.now(dt.timezone(dt.timedelta(hours=-6)))
    season = now.year + 1 if now.month >= 8 else now.year
    req = urllib.request.Request(f'https://raw.githubusercontent.com/sportsdataverse/hoopR-nba-data/main/nba/team_box/parquet/team_box_{season}.parquet', headers={'User-Agent': UA})
    with urllib.request.urlopen(req, timeout=120) as r: buf = io.BytesIO(r.read())
    T = pd.read_parquet(buf)
    T = T[T.season_type == 2]
    ids = {t['id'] for t in espn_teams('basketball/nba')}
    T = T[T.team_id.astype(str).isin(ids) & T.opponent_team_id.astype(str).isin(ids)].copy()
    T['poss'] = T.field_goals_attempted - T.offensive_rebounds + T.total_turnovers + 0.44 * T.free_throws_attempted
    O = T[['game_id', 'team_id', 'poss', 'team_score', 'field_goals_made', 'field_goals_attempted', 'three_point_field_goals_made',
           'free_throws_made', 'free_throws_attempted', 'offensive_rebounds', 'defensive_rebounds', 'total_turnovers']].rename(
        columns=lambda c: 'o_' + c if c not in ('game_id',) else c).rename(columns={'o_team_id': 'opponent_team_id'})
    T = T.merge(O, on=['game_id', 'opponent_team_id'], how='inner')
    T = T.sort_values('game_date')
    def agg(g):
        s = g.sum(numeric_only=True)
        poss = (s.poss + s.o_poss) / 2
        ortg, drtg = 100 * s.team_score / poss, 100 * s.o_team_score / poss
        return {'gp': int(len(g)), 'ortg': rnd(ortg), 'drtg': rnd(drtg), 'net': rnd(ortg - drtg), 'pace': rnd(poss / len(g)),
                'efg': rnd(100 * (s.field_goals_made + .5 * s.three_point_field_goals_made) / s.field_goals_attempted),
                'efgD': rnd(100 * (s.o_field_goals_made + .5 * s.o_three_point_field_goals_made) / s.o_field_goals_attempted),
                'tov': rnd(100 * s.total_turnovers / s.poss), 'tovD': rnd(100 * s.o_total_turnovers / s.o_poss),
                'orb': rnd(100 * s.offensive_rebounds / (s.offensive_rebounds + s.o_defensive_rebounds)),
                'orbD': rnd(100 * s.o_offensive_rebounds / (s.o_offensive_rebounds + s.defensive_rebounds)),
                'ftr': rnd(100 * s.free_throws_made / s.field_goals_attempted), 'ftrD': rnd(100 * s.o_free_throws_made / s.o_field_goals_attempted),
                'p3a': rnd(100 * s.three_point_field_goals_attempted / s.field_goals_attempted)}
    teams = {}
    for tid, g in T.groupby('team_id'):
        t = agg(g); t['abbr'] = g.team_abbreviation.iloc[-1]
        l10 = agg(g.tail(10)); t['net10'] = l10['net']
        teams[str(tid)] = t
    for key, hi in (('ortg', True), ('drtg', False), ('net', True), ('net10', True)):
        for i, k in enumerate(sorted(teams, key=lambda k: teams[k][key] * (-1 if hi else 1))): teams[k][key + 'Rk'] = i + 1
    print(f'nba four factors {season}: {len(teams)} teams, {T.game_id.nunique()} games')
    if len(teams) < 30: raise RuntimeError('fewer than 30 NBA teams; keeping the old file')
    write('nba4.json', {'updated': NOW.isoformat(timespec='seconds'), 'season': season, 'source': 'hoopR (ESPN box scores)', 'teams': teams})

# ---------------------------------------------------------------- American Soccer Analysis (MLS; Dec 14 2026)
def mls():
    """Team expected goals from American Soccer Analysis' public API (the one their app uses; free, no key).
    Regular season only. In the offseason (Dec - Feb) it shows the finished season."""
    now = dt.datetime.now(dt.timezone(dt.timedelta(hours=-6)))
    season = now.year if now.month >= 3 else now.year - 1
    base = 'https://app.americansocceranalysis.com/api/v1/mls'
    asa = json.loads(get(f'{base}/teams'))
    xg = json.loads(get(f'{base}/teams/xgoals?season_name={season}&stage_name=Regular%20Season'))
    if xg: print('asa xgoals fields', sorted(xg[0].keys()))
    names = {t['team_id']: t for t in asa}
    find = matcher(espn_teams('soccer/usa.1'), {'St. Louis City SC': 'St. Louis CITY SC', 'Minnesota United': 'Minnesota United FC',
                                               'Inter Miami': 'Inter Miami CF', 'LAFC': 'LAFC', 'Los Angeles FC': 'LAFC',
                                               'New York Red Bulls': 'Red Bull New York', 'NY Red Bulls': 'Red Bull New York'})
    def fld(r, *ks):
        for k in ks:
            if r.get(k) is not None: return num(r[k])
        return None
    teams, miss = {}, []
    for r in xg:
        t = names.get(r.get('team_id'), {})
        nm = t.get('team_name') or r.get('team_id')
        tid = None
        for cand in (t.get('team_name'), t.get('team_short_name'), t.get('team_abbreviation')):
            if cand:
                tid = find(cand)[0]
                if tid: break
        if not tid: miss.append(nm); continue
        gp = fld(r, 'count_games') or 0
        if not gp: continue
        pg = lambda v: None if v is None else rnd(v / gp, 2)
        xgf, xga = fld(r, 'xgoals_for'), fld(r, 'xgoals_against')
        gf, ga = fld(r, 'goals_for'), fld(r, 'goals_against')
        sf, sa = fld(r, 'shots_for'), fld(r, 'shots_against')
        teams[tid] = {'name': nm, 'abbr': t.get('team_abbreviation'), 'gp': int(gp),
                      'xgf': pg(xgf), 'xga': pg(xga), 'xgd': pg(fld(r, 'xgoal_difference') if fld(r, 'xgoal_difference') is not None else (xgf or 0) - (xga or 0)),
                      'gf': pg(gf), 'ga': pg(ga), 'sf': pg(sf), 'sa': pg(sa),
                      'tsr': rnd(100 * sf / (sf + sa)) if sf and sa else None,
                      'luck': pg(fld(r, 'goal_difference_minus_xgoal_difference')),
                      'ppg': pg(fld(r, 'points')), 'xppg': pg(fld(r, 'xpoints'))}
    for key, hi in (('xgd', True), ('xgf', True), ('xga', False)):
        vals = [k for k in teams if teams[k][key] is not None]
        for i, k in enumerate(sorted(vals, key=lambda k: teams[k][key] * (-1 if hi else 1))): teams[k][key + 'Rk'] = i + 1
    print(f'asa mls {season}: {len(xg)} teams, matched {len(teams)}, unmatched {miss}')
    if len(teams) < 25: raise RuntimeError('too few MLS teams matched; keeping the old file')
    write('asa_mls.json', {'updated': NOW.isoformat(timespec='seconds'), 'season': season, 'source': 'American Soccer Analysis',
                           'stage': 'Regular Season', 'teams': teams})

# ---------------------------------------------------------------- UFCStats (UFC fighters; Dec 14 2026: "UFC defensive stats")
def ufcstats():
    """Career strike / grappling numbers from UFCStats.com (the UFC's official stats site) for every fighter on the
    upcoming cards in data/ufc.json, keyed by ESPN athlete id: SLpM, SApM, striking accuracy and defense, takedowns,
    takedown accuracy and defense, submission attempts. These are raw career numbers (ESPN's on the cards are shrunk)."""
    path = os.path.join(DATA, 'ufcstats.json')
    U = json.load(open(os.path.join(DATA, 'ufc.json')))
    want = {}
    for ev in U.get('events', []):
        for f in ev.get('fights', []):
            if f.get('state') == 'post': continue
            for k in ('a', 'b'):
                x = f.get(k) or {}
                if x.get('id') and x.get('name'): want[str(x['id'])] = x['name']
    try: old = json.load(open(path))
    except Exception: old = {}
    if want and set(want) <= set(old.get('fighters', {})) and old.get('updated') and \
            (NOW - dt.datetime.fromisoformat(old['updated'])).total_seconds() < 6 * 3600 and os.environ.get('FORCE') != '1':
        print('ufcstats: same fighters, updated in the last 6 hours; skipped'); return
    BASE = 'https://www.ufcstats.com'
    links = {}   # normalized name -> fighter-details url, from the upcoming events' pages
    up = get(f'{BASE}/statistics/events/upcoming')
    # Dec 14 2026: UFCStats answers automated requests with a JavaScript "Checking your browser" bot check. We don't
    # work around bot checks: log it, keep the last file, and let the UFC cards use ESPN's numbers. Resumes on its own
    # if the site drops the check.
    if 'Checking your browser' in up or ('requires JavaScript' in up and 'event-details' not in up):
        print('ufcstats: the site is showing a bot check to automated requests; skipped (old file kept, cards use ESPN stats)')
        return
    evs = list(dict.fromkeys(re.findall(r'href="(https?://(?:www\.)?ufcstats\.com/event-details/[0-9a-f]+)"', up)))[:4]
    for u in evs:
        h = get(u); time.sleep(1)
        for href, nm in re.findall(r'href="(https?://(?:www\.)?ufcstats\.com/fighter-details/[0-9a-f]+)"[^>]*>\s*([^<]+?)\s*<', h):
            links.setdefault(norm(nm), href)
    print(f'ufcstats: upcoming page {len(up)} chars, {len(evs)} event pages, {len(links)} fighter links on them; first event {evs[:1]}')
    if not links: print('ufcstats: upcoming page starts:', re.sub(r'\s+', ' ', up[:400]))
    def lookup(name):
        k = norm(name)
        if k in links: return links[k]
        parts = name.split()
        q = urllib.parse.quote(parts[-1] if parts else name)   # not on the event pages: the site search, full-name match only
        try:
            h = get(f'{BASE}/statistics/fighters/search?query={q}'); time.sleep(1)
        except Exception: return None
        rows = re.findall(r'<tr class="b-statistics__table-row">(.*?)</tr>', h, re.S)
        for r in rows:
            a = re.findall(r'href="(https?://(?:www\.)?ufcstats\.com/fighter-details/[0-9a-f]+)"[^>]*>\s*([^<]*?)\s*<', r)
            if len(a) >= 2 and norm(a[0][1] + a[1][1]) == k: return a[0][0]
        return None
    lab = {'SLpM': 'slpm', 'Str. Acc.': 'acc', 'SApM': 'sapm', 'Str. Def': 'sdef', 'TD Avg.': 'td', 'TD Acc.': 'tdacc', 'TD Def.': 'tddef', 'Sub. Avg.': 'sub'}
    out, miss = {}, []
    for aid, name in want.items():
        u = lookup(name)
        if not u: miss.append(name); continue
        try: h = get(u); time.sleep(1)
        except Exception as e: miss.append(name + ' (page)'); continue
        st = {}
        for t, v in re.findall(r'<i class="b-list__box-item-title[^"]*">\s*([^<:]+?):?\s*</i>\s*([^<]+?)\s*</li>', h):
            t = t.strip().rstrip(':')
            if t in lab:
                st[lab[t]] = num(v.replace('%', '').strip())
        if not st: miss.append(name + ' (no stats)'); continue
        if st.get('slpm') is not None and st.get('sapm') is not None: st['diff'] = rnd(st['slpm'] - st['sapm'], 2)
        st['url'] = u
        out[aid] = st
    print(f'ufcstats: {len(want)} fighters on upcoming cards, found {len(out)}, missing {len(miss)}', miss[:20])
    if want and len(out) < 0.5 * len(want): raise RuntimeError('found fewer than half the fighters; keeping the old file')
    write('ufcstats.json', {'updated': NOW.isoformat(timespec='seconds'), 'source': 'UFCStats.com', 'fighters': out})

# ---------------------------------------------------------------- ESPN golf season stats (PGA field; Dec 14 2026)
def pgastats():
    """Season stats from ESPN's golf API for everyone in this week's field (data/pga/odds.json): driving distance and
    accuracy, greens in regulation, putts per GIR, sand saves, birdies per round, scoring average (with tour ranks)."""
    from concurrent.futures import ThreadPoolExecutor
    path = os.path.join(DATA, 'pga_stats.json')
    O = json.load(open(os.path.join(DATA, 'pga', 'odds.json')))
    ids = list((O.get('players') or {}).keys())
    try: old = json.load(open(path))
    except Exception: old = {}
    if old.get('event_id') == O.get('event_id') and old.get('updated') and \
            (NOW - dt.datetime.fromisoformat(old['updated'])).total_seconds() < 20 * 3600 and os.environ.get('FORCE') != '1':
        print('pga stats: same event, updated in the last 20 hours; skipped'); return
    now = dt.datetime.now(dt.timezone(dt.timedelta(hours=-6)))
    keys = {'yardsPerDrive': 'dist', 'driveAccuracyPct': 'fwy', 'greensInRegPct': 'gir', 'puttsGirAvg': 'pgir', 'savePct': 'sand',
            'birdiesPerRound': 'bird', 'scoringAverage': 'avg', 'adjustedScoringAverage': 'adj', 'tournamentsPlayed': 'ev',
            'cutsMade': 'cuts', 'topTenFinishes': 'top10', 'wins': 'wins'}
    def one(aid):
        for yr in (now.year + 1, now.year, now.year - 1):
            try: j = json.loads(get(f'https://sports.core.api.espn.com/v2/sports/golf/leagues/pga/seasons/{yr}/types/2/athletes/{aid}/statistics', tries=2))
            except Exception: continue
            st = {}
            for c in ((j.get('splits') or {}).get('categories') or []):
                for x in c.get('stats') or []:
                    k = keys.get(x.get('name'))
                    if k and x.get('value') is not None:
                        st[k] = rnd(x['value'], 3 if k == 'pgir' else 1)
                        if x.get('rank'): st[k + 'Rk'] = x['rank']
            if st.get('ev'): st['season'] = yr; return aid, st
        return aid, None
    out = {}
    with ThreadPoolExecutor(6) as ex:
        for aid, st in ex.map(one, ids):
            if st: out[aid] = st
    print(f"pga stats {O.get('event')}: field {len(ids)}, with ESPN season stats {len(out)}")
    if ids and len(out) < 0.3 * len(ids): raise RuntimeError('too few players with stats; keeping the old file')
    write('pga_stats.json', {'updated': NOW.isoformat(timespec='seconds'), 'event_id': O.get('event_id'), 'event': O.get('event'),
                             'source': 'ESPN', 'players': out})

if __name__ == '__main__':
    os.makedirs(DATA, exist_ok=True); bad = []
    for name, fn in (('torvik', torvik), ('moneypuck', moneypuck), ('cfbd', cfbd), ('cbbd', cbbd), ('nflverse', nflverse), ('nba4', nba4), ('mls', mls), ('ufcstats', ufcstats), ('pgastats', pgastats)):
        if name not in ONLY: continue
        try: fn()
        except Exception as e: bad.append(name); print(f'{name} FAILED: {type(e).__name__}: {e}')
    sys.exit(1 if bad else 0)
