"""MLB daily model on GitHub Actions (built Dec 31, 2026; replaces the Claude scheduled task "Daily MLB Model Briefing",
which had been off since the 2026 World Series).

    python3 -I scripts/mlb_daily.py <repo dir> <history dir> [--shadow] [--date YYYY-MM-DD [--save-to DIR]]

  1. model scripts from Drive ("MLB Daily Model/scripts"), size and md5 checked against Drive. Never stored in this repo.
  2. history: the four seasons before this one from Retrosheet (setup_history.sh; kept in the workflow's cache). A season
     Retrosheet hasn't posted yet comes from MLB's stats API instead.
  3. this season to yesterday from MLB's stats API: schedule + pitching in 2-day windows (the README's setting)
  4. today's games and probable starters from MLB, checked against ESPN's; lines from ESPN
  5. build_data.py and predict.py, exactly as the Claude task ran them, plus its runs-per-game formula total
  6. live: data/mlb/picks/<date>.csv, power/<date>.csv, clv/picks_<date>.csv; grades the last 5 days into results/ and
     clv/results_<date>.csv, keeps record.json, fills blank cells / adds rows in the Season Tracker
     shadow: writes nothing. --date replays a past day with only what was known that morning, then scores it;
             --save-to puts a replay's files in another folder (used to test the weekly report, scripts/mlb_report.py).
Statistical model only - not betting advice.
"""
import sys, os, re, csv, json, time, glob, hashlib, subprocess, tempfile, unicodedata, urllib.request, py_compile
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime, timedelta, date
from zoneinfo import ZoneInfo
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__))); import logcells      # Season Tracker numbers go in as numbers, not text

REPO, HIST = os.path.abspath(sys.argv[1]), os.path.abspath(sys.argv[2])
arg = lambda k: sys.argv[sys.argv.index(k) + 1] if k in sys.argv else None
CT, ET = ZoneInfo('America/Chicago'), ZoneInfo('America/New_York')
NOW = datetime.now(CT)
TODAY = date.fromisoformat(arg('--date')) if arg('--date') else NOW.date()
REPLAY = TODAY != NOW.date()
SHADOW = '--shadow' in sys.argv or REPLAY
Y1, YEAR = TODAY - timedelta(days=1), TODAY.year
SAVE_TO = arg('--save-to') if REPLAY else None
OUT = os.path.join(SAVE_TO or REPO, 'data', 'mlb')
TMP = tempfile.mkdtemp(prefix='mlb_')
API = 'https://statsapi.mlb.com/api/v1'
SB = 'https://site.api.espn.com/apis/site/v2/sports/baseball/mlb'
SCRIPTS_FOLDER, TRACKER = '1OOU3f844_gm8HHJWZaNvS2pmeHmqtgoo', '1EZUyTMkSO98ZEse6VXqXLCoAlNa8GXXiZ48s-j_aGao'
AUTO_RUN = os.environ.get('GITHUB_EVENT_NAME') == 'schedule' or (os.environ.get('GITHUB_EVENT_NAME') == 'workflow_dispatch' and os.environ.get('GITHUB_ACTOR') == 'github-actions[bot]')
TEAMS = {108: 'LAA', 109: 'AZ', 110: 'BAL', 111: 'BOS', 112: 'CHC', 113: 'CIN', 114: 'CLE', 115: 'COL', 116: 'DET', 117: 'HOU', 118: 'KC',
         119: 'LAD', 120: 'WSH', 121: 'NYM', 133: 'ATH', 134: 'PIT', 135: 'SD', 136: 'SEA', 137: 'SF', 138: 'STL', 139: 'TB', 140: 'TEX',
         141: 'TOR', 142: 'MIN', 143: 'PHI', 144: 'ATL', 145: 'CWS', 146: 'MIA', 147: 'NYY', 158: 'MIL'}     # the model's codes
ESPN = {'AZ': 'ARI', 'CWS': 'CHW'}                        # the site and the saved files use ESPN's codes
UNESPN = {'ARI': 'AZ', 'CHW': 'CWS', 'OAK': 'ATH', 'WAS': 'WSH'}
es = lambda t: ESPN.get(t, t)
FINAL = ('Final', 'Completed Early', 'Game Over')
OFF = ('Postponed', 'Cancelled', 'Canceled')
PCOL = ['Game ID', 'Game PK', 'Game', 'Game No', 'Date', 'Start (CT)', 'Away', 'Home', 'Away SP', 'Home SP', 'SP status', 'Proj Away', 'Proj Home',
        'Probable Winner', 'Win %', 'Confidence', 'Away ML', 'Home ML', 'Vegas Win % (pick)', 'Best Pick', 'Why', 'Formula Total', 'Market Total', 'Total Lean']
RES_COLS = ['Game ID', 'Game PK', 'Game No', 'Date', 'Away', 'Home', 'Pick', 'Win %', 'Vegas %', 'Best Pick', 'Final', 'Result', 'Spread Pick', 'ATS',
            'Formula Total', 'Market Total', 'Actual Total', 'Total Lean', 'O/U Result']
CLV_COLS = ['league', 'season', 'game_key', 'game_date', 'kickoff_ct', 'away', 'home', 'run', 'captured_at_ct', 'line_source', 'model_pick',
            'model_win_pct', 'best_pick', 'side', 'side_spread_at_pick', 'side_ml_at_pick', 'side_novig_at_pick', 'model_edge']
CLV_RES = CLV_COLS + ['close_source', 'side_spread_close', 'side_ml_close', 'side_novig_close', 'clv_pts', 'clv_prob', 'beat_close', 'final', 'side_result']
BANDS = [('50-54', 50, 55), ('55-59', 55, 60), ('60-64', 60, 65), ('65+', 65, 101)]
problems, notes = [], []


def log(*a):
    print(*a, flush=True)


def get(url, tries=4):
    for i in range(tries):
        try:
            with urllib.request.urlopen(urllib.request.Request(url, headers={'User-Agent': 'Mozilla/5.0 (mlb model)'}), timeout=60) as r:
                return json.loads(r.read())
        except Exception as e:
            if getattr(e, 'code', None) == 404:
                return None
            if i == tries - 1:
                raise RuntimeError(f'{url.split("?")[0]} unreachable: {e}')
            time.sleep(4 * (i + 1))


def num(v):
    try:
        v = str(v).strip().replace('%', '').replace('+', '')
        return None if v in ('', '—', 'nan', 'None') else float(v)
    except ValueError:
        return None


def novig(a, b):
    """vig-free chance of the side priced a"""
    a, b = num(a), num(b)
    if not a or not b:
        return None
    p = lambda o: -o / (-o + 100) if o < 0 else 100 / (o + 100)
    return p(a) / (p(a) + p(b))


def rows(p):
    return list(csv.DictReader(open(p, encoding='utf-8'))) if os.path.exists(p) else []


def write_csv(path, R, cols):
    os.makedirs(os.path.dirname(path), exist_ok=True)
    with open(path, 'w', newline='', encoding='utf-8') as f:
        w = csv.DictWriter(f, fieldnames=cols, extrasaction='ignore'); w.writeheader(); w.writerows(R)


def run(*cmd):
    log('$', ' '.join(os.path.basename(str(c)) if os.sep in str(c) else str(c) for c in cmd))
    r = subprocess.run([str(c) for c in cmd], capture_output=True, text=True)
    log('\n'.join([x for x in (r.stdout + r.stderr).strip().splitlines() if 'FutureWarning' not in x and 'warnings.warn' not in x][-14:]))
    if r.returncode:
        raise RuntimeError(f'{[os.path.basename(str(c)) for c in cmd if str(c).endswith((".py", ".sh"))][0]} failed: {(r.stdout + r.stderr).strip()[-400:]}')


# ---------- Google ----------
_S = None
def S():
    global _S
    if _S is None:
        from google.oauth2 import service_account
        from google.auth.transport.requests import AuthorizedSession
        from requests.adapters import HTTPAdapter
        from urllib3.util.retry import Retry
        _S = AuthorizedSession(service_account.Credentials.from_service_account_info(json.loads(os.environ['GOOGLE_SA_JSON']),
             scopes=['https://www.googleapis.com/auth/drive.readonly', 'https://www.googleapis.com/auth/spreadsheets']))
        _S.mount('https://', HTTPAdapter(max_retries=Retry(total=5, backoff_factor=2, status_forcelist=[429, 500, 502, 503, 504], allowed_methods=['GET'], raise_on_status=False)))
    return _S


def scripts():
    d = os.path.join(TMP, 'scripts'); os.makedirs(d); u = 'https://www.googleapis.com/drive/v3/files'
    r = S().get(u, params={'q': f"'{SCRIPTS_FOLDER}' in parents and trashed=false", 'pageSize': 200, 'fields': 'files(id,name,modifiedTime,size,md5Checksum)'})
    r.raise_for_status(); files = r.json()['files']
    for n in ('setup_history.sh', 'build_data.py', 'model.py', 'predict.py'):
        c = [f for f in files if f['name'] == n]
        if not c:
            raise RuntimeError(f'{n} is missing from the MLB scripts folder in Drive')
        f = max(c, key=lambda f: f['modifiedTime']); b = S().get(f"{u}/{f['id']}", params={'alt': 'media'}); b.raise_for_status()
        if len(b.content) != int(f['size']) or hashlib.md5(b.content).hexdigest() != f['md5Checksum']:
            raise RuntimeError(f"{n}: the download doesn't match Drive's checksum")
        open(os.path.join(d, n), 'wb').write(b.content)
        if n.endswith('.py'):
            py_compile.compile(os.path.join(d, n), doraise=True)
    log('scripts: 4 files, all match Drive'); return d


# ---------- data ----------
def sched(a, b, types='R'):
    j = get(f'{API}/schedule?sportId=1&gameTypes={types}&startDate={a}&endDate={b}&hydrate=probablePitcher')
    return j or {'dates': []}


def games_of(j):
    return [g for d in j.get('dates', []) for g in d['games']]


def pull_season(data, year, end):
    """A season from MLB's stats API in the files build_data.py reads. Returns its schedule."""
    s = get(f'{API}/seasons?sportId=1&season={year}')['seasons'][0]
    a, z = date.fromisoformat(s['regularSeasonStartDate']), min(end, date.fromisoformat(s['regularSeasonEndDate']))
    if z < a:
        return {'dates': []}
    J = sched(a, z); json.dump(J, open(os.path.join(data, f'sched_{year}_full.json'), 'w'))
    W = []; d = a
    while d <= z:
        W.append((d, min(d + timedelta(days=1), z))); d += timedelta(days=2)
    def one(w):
        j = get(f'{API}/stats?stats=byDateRange&group=pitching&gameType=R&season={year}&startDate={w[0]}&endDate={w[1]}&playerPool=ALL&limit=1000')
        sp = ((j or {}).get('stats') or [{}])[0].get('splits', [])
        json.dump(sp, open(os.path.join(data, f'p{year % 100}_{w[0]}_{w[1]}.json'), 'w')); return len(sp)
    with ThreadPoolExecutor(6) as ex:
        n = list(ex.map(one, W))
    if max(n) >= 1000:
        problems.append(f'{year}: a pitching window hit the 1,000-line limit, so some pitchers are missing')
    log(f'{year} from MLB: {len(games_of(J))} games scheduled {a} to {z}, {len(W)} pitching windows, {sum(n)} lines'); return J


def history(sd, data):
    """Retrosheet seasons. HIST is cached between runs, so the slow part (building Chadwick's tools) happens about once a season."""
    want = list(range(YEAR - 4, YEAR)); have = lambda y: os.path.exists(os.path.join(HIST, 'data', f'games_{y}.csv')) and os.path.getsize(os.path.join(HIST, 'data', f'games_{y}.csv')) > 1e5
    if not all(have(y) for y in want) or not glob.glob(os.path.join(HIST, 'dl', 'reg', 'data', 'people-*.csv')):
        run('bash', os.path.join(sd, 'setup_history.sh'), os.path.join(HIST, 'data'), os.path.join(HIST, 'dl'), ' '.join(map(str, want)))
    for y in want:
        if have(y):
            for k in ('games', 'daily'):
                os.symlink(os.path.join(HIST, 'data', f'{k}_{y}.csv'), os.path.join(data, f'{k}_{y}.csv'))
        else:
            notes.append(f'{y} came from the stats API (not in Retrosheet yet)'); pull_season(data, y, date(y, 12, 1))


norm = lambda s: re.sub(r'[^a-z]', '', unicodedata.normalize('NFKD', re.sub(r'\b(Jr|Sr|II|III)\b\.?', '', s or '')).encode('ascii', 'ignore').decode().lower())


def espn_day(d):
    """ESPN games on date d: id, teams in the model's codes, start, moneylines, total, listed starters."""
    out = []
    for e in (get(f'{SB}/scoreboard?dates={d:%Y%m%d}') or {}).get('events', []):
        c = e['competitions'][0]; T = {x['homeAway']: x for x in c['competitors']}; o = (c.get('odds') or [None])[0] or {}
        code = lambda s: UNESPN.get(T[s]['team']['abbreviation'], T[s]['team']['abbreviation'])
        sp = lambda s: next((((p.get('athlete') or {}).get('displayName') or '') for p in T[s].get('probables') or []), '')
        ml = lambda s: num((o.get(f'{s}TeamOdds') or {}).get('moneyLine')) or num((((o.get('moneyline') or {}).get(s) or {}).get('close') or {}).get('odds'))
        out.append(dict(id=str(e['id']), home=code('home'), away=code('away'), at=datetime.fromisoformat(e['date'].replace('Z', '+00:00')), home_sp=sp('home'), away_sp=sp('away'),
                        home_ml=ml('home'), away_ml=ml('away'), total=num(o.get('overUnder')), book=(o.get('provider') or {}).get('name') or ''))
    return out


def close_line(eid):
    pc = (((get(f'{SB}/summary?event={eid}') or {}).get('pickcenter')) or [None])[0]
    if not pc:
        return None
    return dict(book=(pc.get('provider') or {}).get('name') or 'DraftKings', home_ml=num((pc.get('homeTeamOdds') or {}).get('moneyLine')),
                away_ml=num((pc.get('awayTeamOdds') or {}).get('moneyLine')), total=num(pc.get('overUnder')), spread=num(pc.get('spread')))


def rotation(J):
    """{team: [(last start, id, name)]} from this season's games: used only when a club hasn't named a starter."""
    last = {}
    for g in games_of(J):
        if g['status']['detailedState'] in FINAL:
            for s in ('home', 'away'):
                t = g['teams'][s]; p = t.get('probablePitcher')
                if p:
                    k = (TEAMS.get(t['team']['id']), p['id']); last[k] = max(last.get(k, ('',)), (g['officialDate'], p['fullName']))
    R = {}
    for (t, pid), (d, n) in last.items():
        R.setdefault(t, []).append((d, pid, n))
    return R


def likely(R, team, taken):
    """Longest-rested arm who started in the last 9 days and has had at least four days off."""
    c = [x for x in R.get(team, []) if 5 <= (TODAY - date.fromisoformat(x[0])).days <= 9 and x[1] not in taken]
    return min(c) if c else None


def slate(J):
    G = [g for g in games_of(sched(TODAY, TODAY, 'R,F,D,L,W')) if g['officialDate'] == str(TODAY) and g['status']['detailedState'] not in OFF]
    if not REPLAY:
        late = [g for g in G if g['status'].get('abstractGameState') != 'Preview']
        if late:
            notes.append(f'{len(late)} game(s) had already started and were left out')
        G = [g for g in G if g not in late]
    if not G:
        return []
    E = espn_day(TODAY); R = rotation(J); out = []; taken = set()
    for g in sorted(G, key=lambda g: (g['gameDate'], g['gamePk'])):
        h, a = g['teams']['home'], g['teams']['away']; H, A = TEAMS.get(h['team']['id']), TEAMS.get(a['team']['id'])
        if not H or not A:
            notes.append(f"skipped {a['team'].get('name')} at {h['team'].get('name')} (teams not set)"); continue
        at = datetime.fromisoformat(g['gameDate'].replace('Z', '+00:00'))
        m = sorted((e for e in E if e['home'] == H and e['away'] == A and e['id'] not in taken), key=lambda e: abs(e['at'] - at)); e = m[0] if m else {}
        if e:
            taken.add(e['id'])
            if REPLAY:
                e = dict(e, **(close_line(e['id']) or {}))
        r = dict(pk=g['gamePk'], eid=e.get('id', ''), date=str(TODAY), home=H, away=A, gnum=g.get('gameNumber', 1) if g.get('doubleHeader', 'N') != 'N' else 1,
                 dh=g.get('doubleHeader', 'N') != 'N', at=at, tbd=(g['status'].get('startTimeTBD') or False), home_ml=e.get('home_ml'), away_ml=e.get('away_ml'), total=e.get('total'), book=e.get('book', ''))
        st = []
        for s, t, x in (('away', A, a), ('home', H, h)):
            p = x.get('probablePitcher'); k = ''
            if p:
                r[s + '_sp'], r[s + '_sp_name'] = p['id'], p['fullName']; en = e.get(s + '_sp', '')
                k = 'confirmed' if en and norm(en) == norm(p['fullName']) else f'MLB only, ESPN lists {en}' if en else 'MLB only'
            else:
                q = likely(R, t, [v for o in out for v in (o.get('home_sp'), o.get('away_sp'))])
                r[s + '_sp'], r[s + '_sp_name'] = (q[1], q[2]) if q else ('', ''); k = 'projected from rotation' if q else 'not announced'
            st.append(f'{es(t)} {k}')
        r['sp_status'] = 'Confirmed' if all(x.endswith('confirmed') for x in st) else '; '.join(st); r['label'] = f"{es(A)} @ {es(H)}" + (f" (G{r['gnum']})" if r['dh'] else ''); out.append(r)
    return out


def formula_totals(G):
    """The Claude task's Step 4b: runs per game for and against, this season blended with 20 games of last season."""
    def per(y):
        t = {}
        for g in G:
            if int(g['season']) == y:
                for tm, rs, ra in ((g['home'], g['hs'], g['as']), (g['away'], g['as'], g['hs'])):
                    x = t.setdefault(tm, [0, 0., 0.]); x[0] += 1; x[1] += float(rs); x[2] += float(ra)
        return t
    c, l = per(YEAR), per(YEAR - 1)
    def avg(t, i):
        n, cv = (c[t][0], c[t][i] / c[t][0]) if t in c else (0, 0); lv = l[t][i] / l[t][0] if t in l else None
        return (n * cv + 20 * lv) / (n + 20) if lv is not None else cv if n else None
    def total(a, h):
        v = [avg(h, 1), avg(a, 2), avg(a, 1), avg(h, 2)]
        return None if None in v else round(sum(v) / 2, 1)
    return total


# ---------- grading ----------
def final_scores(d, live=True):
    """{gamePk: (away, home) or None if called off}, and True when nothing is still to be played"""
    F, done = {}, True
    for g in games_of(sched(d, d, 'R,F,D,L,W')):
        s, t = g['status']['detailedState'], g['teams']
        if s in FINAL and 'score' in t['home'] and g['officialDate'] == str(d):
            F[str(g['gamePk'])] = (int(t['away']['score']), int(t['home']['score']))
        elif s in OFF or s.startswith('Suspended') or g['officialDate'] != str(d):
            F[str(g['gamePk'])] = None
        else:
            done = False
    return F, done


def grade(picks, F):
    out = []
    for p in picks:
        f = F.get(str(p['Game PK']))
        if not f or f[0] == f[1]:
            continue
        a, h = f; mt, lean = num(p['Market Total']), p['Total Lean']; t = a + h
        out.append(dict(p, **{'Pick': p['Probable Winner'], 'Vegas %': p['Vegas Win % (pick)'], 'Final': f"{p['Away']} {a}–{p['Home']} {h}",
                   'Result': '✓' if (h > a) == (p['Probable Winner'] == p['Home']) else '✗', 'Spread Pick': '', 'ATS': '', 'Actual Total': t,
                   'O/U Result': '' if mt is None or lean not in ('Over', 'Under') else 'P' if t == mt else '✓' if (t > mt) == (lean == 'Over') else '✗'}))
    return out


def clv_rows(P, captured, src):
    """The model's side against the market: the team it gives a better chance than the vig-free line does."""
    out = []
    for p in P:
        vh = novig(p['Home ML'], p['Away ML'])
        if vh is None:
            continue
        mh = float(p['Win %']) / 100 if p['Probable Winner'] == p['Home'] else 1 - float(p['Win %']) / 100
        if abs(mh - vh) < 1e-9:
            continue
        hm = mh > vh; v = vh if hm else 1 - vh; m = mh if hm else 1 - mh
        out.append({'league': 'MLB', 'season': p['Date'][:4], 'game_key': p['Game ID'] or p['Game PK'], 'game_date': p['Date'], 'kickoff_ct': p['Start (CT)'], 'away': p['Away'], 'home': p['Home'],
                    'captured_at_ct': captured, 'line_source': src, 'model_pick': p['Probable Winner'], 'model_win_pct': p['Win %'], 'best_pick': p['Best Pick'], 'side': p['Home'] if hm else p['Away'],
                    'side_ml_at_pick': p['Home ML'] if hm else p['Away ML'], 'side_novig_at_pick': round(100 * v, 1), 'model_edge': round(100 * (m - v), 1)})
    return out


def grade_clv(C, G):
    fin = {(g['Game ID'] or g['Game PK']): g for g in G}; out = []
    for r in C:
        g = fin.get(r['game_key'])
        if not g:
            continue
        won = g['Pick'] if g['Result'] == '✓' else (g['Away'] if g['Pick'] == g['Home'] else g['Home'])
        x = dict(r, final=g['Final'], side_result='✓' if won == r['side'] else '✗'); c = close_line(g['Game ID']) if g['Game ID'] else None
        if c and c['home_ml'] and c['away_ml']:
            hm = r['side'] == r['home']; v = novig(c['home_ml'], c['away_ml']); v = 100 * (v if hm else 1 - v); d = round(v - float(r['side_novig_at_pick']), 1)
            x.update(close_source=f"ESPN summary pickcenter ({c['book']})", side_ml_close=int(c['home_ml'] if hm else c['away_ml']), side_novig_close=round(v, 1), clv_prob=d, beat_close='✓' if d > 0 else '=' if d == 0 else '✗')
        out.append(x)
    return out


def ledger():
    """Season record, rebuilt from the saved files every run so it can't drift."""
    z = lambda: dict(n=0, beat=0, lost=0, flat=0, sum_clv_prob=0.0, side=[0, 0])
    L = dict(season=str(YEAR), dates=[], all=[0, 0], best=[0, 0], ou=[0, 0], bands={b[0]: [0, 0, 0.0] for b in BANDS}, last={}, clv=dict(z(), edge3=z()))
    for f in sorted(glob.glob(os.path.join(OUT, 'results', f'{YEAR}-*.csv'))):
        d = os.path.basename(f)[:10]; la, lb = [0, 0], [0, 0]
        for r in rows(f):
            i = int(r['Result'] != '✓'); la[i] += 1; lb[i] += r['Best Pick'] == '★'; w = float(r['Win %'])
            b = L['bands'][next(k for k, lo, hi in BANDS if lo <= w < hi)]; b[i] += 1; b[2] = round(b[2] + w, 1)
            if r['O/U Result'] in ('✓', '✗'):
                L['ou'][int(r['O/U Result'] == '✗')] += 1
        for k, v in (('all', la), ('best', lb)):
            L[k] = [L[k][0] + v[0], L[k][1] + v[1]]
        L['dates'].append(d); L['last'] = dict(label=d, all=la, best=lb)
    for f in glob.glob(os.path.join(OUT, 'clv', f'results_{YEAR}-*.csv')):
        for r in rows(f):
            if r['clv_prob'] == '':
                continue
            for c in [L['clv']] + ([L['clv']['edge3']] if float(r['model_edge']) >= 3 else []):
                c['n'] += 1; c[{'✓': 'beat', '✗': 'lost'}.get(r['beat_close'], 'flat')] += 1
                c['sum_clv_prob'] = round(c['sum_clv_prob'] + float(r['clv_prob']), 1); c['side'][int(r['side_result'] != '✓')] += 1
    json.dump(L, open(os.path.join(OUT, 'record.json'), 'w'), ensure_ascii=False, indent=1); return L


def tracker_upsert(graded, clv_done):
    """Season Tracker rules: new key -> new row in an exact, empty A:V range; existing key -> fill blank cells only."""
    base = f'https://sheets.googleapis.com/v4/spreadsheets/{TRACKER}'; R = {}; byid = {}
    for r in graded:
        k = f"MLB|{r['Date']}|{r['Away']}|{r['Home']}|{r['Game No'] or 1}"; byid[r['Game ID'] or r['Game PK']] = k; d = date.fromisoformat(r['Date'])
        R[k] = [k, 'MLB', r['Date'][:4], r['Date'], r['Away'], r['Home'], r['Pick'], r['Win %'], r['Vegas %'], r['Best Pick'], r['Final'], r['Result'], '', '', r['Formula Total'],
                r['Market Total'], r['Actual Total'], r['Total Lean'], r['O/U Result'], '', '', f"{d.year} MLB Results ({d:%b} {d.day:02d})"]
    for x in clv_done:
        k = byid.get(x['game_key'])
        if k and x.get('clv_prob') not in (None, ''):
            R[k][19], R[k][20] = x['clv_prob'], x['beat_close']
    if not R:
        return 0, 0
    r = S().get(f'{base}/values/Log!A1:W'); r.raise_for_status(); V = r.json().get('values', [])
    keys = [v[0] for v in V if v and str(v[0]).strip()]
    if len(keys) != len(set(keys)):
        raise RuntimeError('the Season Tracker Log has duplicate keys - not writing')
    if any(len(v) > 1 and not str(v[0]).strip() and re.match(r'^[A-Z]{2,6}\|\S+$', str(v[1]).strip()) for v in V):
        raise RuntimeError('the Season Tracker Log has rows shifted one column - not writing until the Sync task repairs them')
    at = {v[0]: i + 1 for i, v in enumerate(V) if v and str(v[0]).strip()}; new, upd = [], []
    for k, v in R.items():
        if k not in at:
            new.append([str(x) for x in v]); continue
        cur = V[at[k] - 1] + [''] * 22
        upd += [{'range': f'Log!{chr(65 + i)}{at[k]}', 'values': [[str(x)]]} for i, x in enumerate(v) if str(cur[i]).strip() == '' and str(x).strip() != '']
    if SHADOW:
        return len(new), len(upd)
    if new:
        a = len(V) + 1; z = a + len(new) - 1
        r = S().get(base, params={'fields': 'sheets.properties'}); r.raise_for_status(); tab = next(x['properties'] for x in r.json()['sheets'] if x['properties']['title'] == 'Log')
        if z > tab['gridProperties']['rowCount']:
            S().post(f'{base}:batchUpdate', json={'requests': [{'appendDimension': {'sheetId': tab['sheetId'], 'dimension': 'ROWS', 'length': z - tab['gridProperties']['rowCount']}}]}).raise_for_status()
        r = S().get(f'{base}/values/Log!A{a}:W{z}'); r.raise_for_status()
        if r.json().get('values'):
            raise RuntimeError(f'Season Tracker rows {a}-{z} are not empty - not writing over them')
        S().put(f'{base}/values/Log!A{a}:V{z}', params={'valueInputOption': 'RAW'}, json={'values': logcells.rows(new)}).raise_for_status()
    if upd:
        S().post(f'{base}/values:batchUpdate', json={'valueInputOption': 'RAW', 'data': logcells.data(upd)}).raise_for_status()
    return len(new), len(upd)


def grade_all():
    G, C = [], []
    for k in range(1, 6):
        d = TODAY - timedelta(days=k); P = rows(os.path.join(OUT, 'picks', f'{d}.csv')); rf = os.path.join(OUT, 'results', f'{d}.csv')
        if not P or os.path.exists(rf):
            continue
        F, done = final_scores(d)
        if not done and k < 5:
            notes.append(f'{d}: not every game is final - grading later'); continue
        g = grade(P, F); write_csv(rf, g, RES_COLS); G += rows(rf)
        c = grade_clv(rows(os.path.join(OUT, 'clv', f'picks_{d}.csv')), rows(rf)); write_csv(os.path.join(OUT, 'clv', f'results_{d}.csv'), c, CLV_RES); C += c
        log(f"graded {d}: {sum(r['Result'] == '✓' for r in g)}-{sum(r['Result'] == '✗' for r in g)}, {len(P) - len(g)} not played")
    if G:
        L = ledger(); log(f"season {L['all'][0]}-{L['all'][1]}, ★ {L['best'][0]}-{L['best'][1]}")
        a, u = tracker_upsert(G, C); log(f'Season Tracker: {a} rows added, {u} cells filled')


# ---------- main ----------
def predict(sd, data, out, J, U):
    with open(os.path.join(out, 'upcoming.csv'), 'w', newline='') as f:
        w = csv.DictWriter(f, ['date', 'label', 'home', 'away', 'home_sp', 'away_sp', 'home_sp_name', 'away_sp_name', 'sp_status', 'home_ml', 'away_ml'], extrasaction='ignore'); w.writeheader(); w.writerows(U)
    run(sys.executable, '-I', os.path.join(sd, 'build_data.py'), data, os.path.join(HIST, 'dl', 'reg', 'data'), os.path.join(HIST, 'dl', 'odds', 'mlb_odds_dataset.json'))
    G = rows(os.path.join(data, 'games.csv'))
    # the checks the Claude task did by hand
    built = sum(int(g['season']) == YEAR for g in G); real = len({g['gamePk'] for g in games_of(J) if g['status']['detailedState'] in FINAL and g['officialDate'] <= str(Y1)})
    if built != real:
        raise RuntimeError(f'{YEAR}: {real} finished games on the schedule but {built} in the model data')
    if max(g['date'] for g in G) >= str(TODAY):
        raise RuntimeError("the model data includes today's games")
    for y in range(YEAR - 4, YEAR):
        n = sum(int(g['season']) == y for g in G)
        if not 2400 <= n <= 2440:
            raise RuntimeError(f'{y} has {n} games in the history, expected about 2,430')
    run(sys.executable, '-I', os.path.join(sd, 'predict.py'), data, os.path.join(out, 'upcoming.csv'), out)
    return G, rows(os.path.join(out, 'picks.csv')), rows(os.path.join(out, 'power.csv'))


def sheet_of(U, P, W, total):
    rk = {r['team']: r['rank'] for r in W}; out = []
    for u, p in zip(U, P):
        assert (u['home'], u['away']) == (p['home'], p['away'])
        pick, other = p['pick'], p['away'] if p['pick'] == p['home'] else p['home']; sp = float(p['sp_diff']) * (1 if pick == p['home'] else -1); ft = total(u['away'], u['home']); mt = u['total']
        why = [f'power #{rk[pick]} vs #{rk[other]}', 'home field' if pick == p['home'] else 'on the road']
        if abs(sp) >= .15:
            s = 'home' if (sp > 0) == (pick == p['home']) else 'away'; why.append(f"starter edge {u[s + '_sp_name'] or es(u[s])} ({abs(sp):.1f} runs)")
        if u['sp_status'] != 'Confirmed':
            why.append('starters: ' + u['sp_status'])
        v = num(p['vegas_pick_pct']); iv = lambda x: '' if x is None else int(x)
        out.append({'Game ID': u['eid'], 'Game PK': u['pk'], 'Game': u['label'], 'Game No': u['gnum'], 'Date': u['date'], 'Start (CT)': 'TBD' if u['tbd'] else u['at'].astimezone(CT).strftime('%-I:%M %p'),
                    'Away': es(u['away']), 'Home': es(u['home']), 'Away SP': u['away_sp_name'], 'Home SP': u['home_sp_name'], 'SP status': u['sp_status'], 'Proj Away': round(float(p['proj_away_runs']), 1),
                    'Proj Home': round(float(p['proj_home_runs']), 1), 'Probable Winner': es(pick), 'Win %': round(100 * float(p['win_pct']), 1), 'Confidence': p['confidence'], 'Away ML': iv(u['away_ml']), 'Home ML': iv(u['home_ml']),
                    'Vegas Win % (pick)': '' if v is None else round(100 * v, 1), 'Best Pick': '★' if p['best_pick'] == 'True' else '', 'Why': '; '.join(why), 'Formula Total': '' if ft is None else ft,
                    'Market Total': '' if mt is None else mt, 'Total Lean': '' if ft is None or mt is None or ft == mt else 'Over' if ft > mt else 'Under'})
    return out


def check(P, n):
    if len(P) != n:
        problems.append(f'{n} games today but {len(P)} picks')
    for p in P:
        w, v, g = float(p['Win %']), num(p['Vegas Win % (pick)']), p['Game']
        if not 50 <= w <= 85:
            problems.append(f'{g}: win % {w} looks wrong')
        nv = novig(p['Home ML'], p['Away ML'])
        if nv is not None and abs((nv if p['Probable Winner'] == p['Home'] else 1 - nv) * 100 - v) > .11:
            problems.append(f"{g}: Vegas % doesn't match the moneylines")
        if p['Best Pick'] and (v is None or v < 64):
            problems.append(f'{g}: ★ without Vegas at 64%')
        if p['Formula Total'] != '' and not 5.5 <= p['Formula Total'] <= 13.5:
            problems.append(f"{g}: formula total {p['Formula Total']} looks wrong")
    if P and not any(p['Home ML'] != '' for p in P):
        problems.append('ESPN had no moneylines for any game')


def main():
    log(f'MLB model {TODAY} mode={"replay" if REPLAY else "shadow" if SHADOW else "live"}')
    if not 3 <= TODAY.month <= 11:
        return log('offseason')
    if not SHADOW:
        try:
            grade_all()
        except Exception as e:
            problems.append(f'grading failed: {e}')
        if AUTO_RUN and os.path.exists(os.path.join(OUT, 'picks', f'{TODAY}.csv')):
            return log("today's picks are already saved - nothing more to do")
    if not [g for g in games_of(sched(TODAY, TODAY, 'R,F,D,L,W')) if g['officialDate'] == str(TODAY)]:
        return log('no regular-season or playoff games today - nothing more to do')
    data, out = os.path.join(TMP, 'data'), os.path.join(TMP, 'out'); os.makedirs(data); os.makedirs(out)
    sd = scripts(); history(sd, data); J = pull_season(data, YEAR, Y1); captured = datetime.now(CT).strftime('%Y-%m-%d %H:%M'); U = slate(J)
    if not U:
        return log('no games left to price today')
    G, PR, W = predict(sd, data, out, J, U)
    if len(W) != 30:
        raise RuntimeError(f'expected 30 teams in the ratings, got {len(W)}')
    P = sheet_of(U, PR, W, formula_totals(G)); check(P, len(U)); src = f"ESPN {'close' if REPLAY else 'scoreboard'} ({next((u['book'] for u in U if u['book']), '')})"; C = clv_rows(P, captured, src)
    log(f"{len(P)} picks, {sum(p['Best Pick'] != '' for p in P)} ★, {sum(p['SP status'] == 'Confirmed' for p in P)} with both starters confirmed, {len(C)} with lines")
    for p in P:
        log(f"  {p['Start (CT)']:>8}  {p['Game']:<15} {p['Away SP']} / {p['Home SP']}: {p['Probable Winner']} {p['Win %']}% (Vegas {p['Vegas Win % (pick)']}) {p['Best Pick']} proj {p['Proj Away']}-{p['Proj Home']} total {p['Formula Total']}/{p['Market Total']} | {p['Why']}")
    log('top 5: ' + ', '.join(f"{r['team']} {r['power']} ({r['W']}-{r['L']})" for r in W[:5]))
    if REPLAY:
        F, done = final_scores(TODAY); g = grade([{k: str(v) for k, v in p.items()} for p in P], F); log(f"[replay] {sum(r['Result'] == '✓' for r in g)}-{sum(r['Result'] == '✗' for r in g)}, all final: {done}")
        c = grade_clv([{k: str(v) for k, v in r.items()} for r in C], g); log(f"[replay] CLV rows {len(c)}, example {c[0] if c else None}"); a, u = tracker_upsert(g, c); log(f'[replay] Season Tracker would get {a} new rows, {u} cells; nothing written')
        if SAVE_TO:
            write_csv(os.path.join(OUT, 'results', f'{TODAY}.csv'), g, RES_COLS); write_csv(os.path.join(OUT, 'clv', f'results_{TODAY}.csv'), c, CLV_RES)
    if SAVE_TO or not SHADOW:
        write_csv(os.path.join(OUT, 'picks', f'{TODAY}.csv'), P, PCOL); write_csv(os.path.join(OUT, 'clv', f'picks_{TODAY}.csv'), C, CLV_COLS)
        write_csv(os.path.join(OUT, 'power', f'{TODAY}.csv'), [dict(r, team=es(r['team'])) for r in W], list(W[0]))
        log(f'saved data/mlb/picks/{TODAY}.csv')
    if notes:
        log('notes: ' + ' | '.join(notes))


if __name__ == '__main__':
    try:
        main()
    except Exception as e:
        import traceback; traceback.print_exc(); problems.append(str(e))
    if problems:
        log('PROBLEMS:\n- ' + '\n- '.join(problems)); sys.exit(1)
