"""Dashboard data publish (GitHub Actions) — replaces the Claude task "Dashboard Data Publish".

Reads the owner's model output from Google Drive / Sheets with the dashboard-bot service
account and writes the dashboard's data files:
  data/history.json   Season Tracker Log (once a day, after the 4:41 PM sync)
  data/picks.json     current picks for nfl / cfb / nba / cbb / mlb
  data/nfl_ranks.json NFL model rankings (re-run with the model's own scripts)
  data/nba_ranks.json NBA power file -> rankings
  data/cfb_ranks.json CFB model ratings (re-run with the model's own scripts)
  data/cbb_ranks.json college hoops ratings (via the model's dashboard_json.py)

Same rules as the Claude task: never edit Drive; use model scripts as-is; skip steps
whose inputs haven't changed; never rewrite a file whose content only differs by
timestamp; each step independent; every sanity check the task did is coded below and
a failed check keeps the existing file and fails the run (GitHub emails).

usage: python3 -I scripts/publish_data.py <repo dir> [--shadow]
  --shadow  build everything and print how it compares to the repo's files; write nothing
env:   GOOGLE_SA_JSON, FORCE_ALL=1 (ignore once-a-day / day-of-week rules)
NOTE:  this repo is public, so its Actions logs are too. Log counts and comparisons,
       never Drive file contents beyond what the dashboard already publishes.
"""
import sys, os, re, io, csv, json, glob, shutil, hashlib, subprocess, tempfile, time, urllib.request
from datetime import datetime, timedelta, date
from zoneinfo import ZoneInfo
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import market_layer as ML   # Dec 12 2026: market-anchored win %, ★ = value pick
from google.oauth2 import service_account
from google.auth.transport.requests import AuthorizedSession

REPO = os.path.abspath(sys.argv[1] if len(sys.argv) > 1 else '.')
SHADOW = '--shadow' in sys.argv
FORCE = os.environ.get('FORCE_ALL') == '1'
DATA = os.path.join(REPO, 'data')
CT = ZoneInfo('America/Chicago')
NOW = datetime.now(CT)
TODAY, YDAY = NOW.date(), NOW.date() - timedelta(days=1)
TMP = tempfile.mkdtemp(prefix='publish_')
MON = {m: i for i, m in enumerate(['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'], 1)}

info = json.loads(os.environ['GOOGLE_SA_JSON'])
S = AuthorizedSession(service_account.Credentials.from_service_account_info(
    info, scopes=['https://www.googleapis.com/auth/drive.readonly', 'https://www.googleapis.com/auth/spreadsheets.readonly']))
# Dec 27 2026: retry short Google outages (a 503 on the season tracker failed a publish run)
from requests.adapters import HTTPAdapter
from urllib3.util.retry import Retry
S.mount('https://', HTTPAdapter(max_retries=Retry(total=5, backoff_factor=2, status_forcelist=[429, 500, 502, 503, 504], allowed_methods=['GET'], raise_on_status=False)))
DRIVE = 'https://www.googleapis.com/drive/v3/files'
problems, written, notes = [], [], []


def log(*a):
    print(*a, flush=True)


# ---------------- Google helpers ----------------
def ls(folder):
    out, tok = [], None
    while True:
        p = {'q': f"'{folder}' in parents and trashed=false", 'pageSize': 1000,
             'fields': 'nextPageToken,files(id,name,mimeType,createdTime,modifiedTime,size,webViewLink)'}
        if tok:
            p['pageToken'] = tok
        r = S.get(DRIVE, params=p); r.raise_for_status(); j = r.json()
        out += j.get('files', [])
        tok = j.get('nextPageToken')
        if not tok:
            return out


def newest(files, pred):
    c = [f for f in files if pred(f['name'])]
    return max(c, key=lambda f: f['createdTime']) if c else None


def download(f, path=None):
    r = S.get(f"{DRIVE}/{f['id']}", params={'alt': 'media'}); r.raise_for_status()
    if path:
        open(path, 'wb').write(r.content)
        if f.get('size') and int(f['size']) != len(r.content):
            raise RuntimeError(f"{f['name']}: downloaded {len(r.content)} bytes, Drive says {f['size']}")
        return path
    return r.content


def sheet_rows(fid, rng='A1:AZ'):
    r = S.get(f'https://sheets.googleapis.com/v4/spreadsheets/{fid}/values/{rng}'); r.raise_for_status()
    vals = r.json().get('values', [])
    if not vals:
        return []
    hdr = vals[0]
    return [dict(zip(hdr, row + [''] * (len(hdr) - len(row)))) for row in vals[1:] if any(c.strip() for c in row)]


def fetch(url, path, tries=3):
    for i in range(tries):
        try:
            req = urllib.request.Request(url, headers={'User-Agent': 'Mozilla/5.0 (dashboard publish)'})
            with urllib.request.urlopen(req, timeout=300) as r:
                open(path, 'wb').write(r.read())
            return path
        except Exception:
            if i == tries - 1:
                raise
            time.sleep(5 * (i + 1))


def run(*args, env=None, cwd=None):
    r = subprocess.run(args, capture_output=True, text=True, env={**os.environ, **(env or {})}, cwd=cwd)
    log((r.stdout or '')[-1200:])
    if r.returncode:
        raise RuntimeError(f'{os.path.basename(str(args[1] if args[0] in (sys.executable, "bash") else args[0]))} failed: {(r.stderr or "")[-600:]}')


# ---------------- value helpers ----------------
def num(v):
    v = str(v if v is not None else '').strip().replace('%', '').replace('+', '').replace(',', '')
    if v in ('', '—', '-', 'nan', 'None'):
        return None
    try:
        x = float(v)
        return int(x) if x == int(x) else x
    except ValueError:
        return None


def txt(v):
    v = str(v or '').strip()
    return None if v in ('', '—', '-') else v


def put(d, k, v):
    if v is not None and v != '':
        d[k] = v


def title_date(title, year_hint):
    m = re.search(r'\((\w{3}) (\d{1,2})', title)
    if not m or m.group(1) not in MON:
        return None
    y = year_hint
    d = date(y, MON[m.group(1)], int(m.group(2)))
    if (d - TODAY).days > 200:
        d = d.replace(year=y - 1)
    elif (TODAY - d).days > 200:
        d = d.replace(year=y + 1)
    return d


def read_json(name):
    try:
        return json.load(open(os.path.join(DATA, name)))
    except Exception:
        return None


def step(name, fn):
    try:
        fn()
    except Exception as e:
        problems.append(f'{name}: {e}')
        log(f'!! {name} failed: {e}')


def emit(name, obj, same_as_existing):
    """Write data/<name> unless the meaningful content equals the existing file's."""
    old = read_json(name)
    if old is not None and same_as_existing(old, obj):
        log(f'{name}: unchanged')
        return
    if SHADOW:
        written.append(name)
        log(f'{name}: WOULD UPDATE (shadow)')
        if old is not None and isinstance(obj.get('teams'), dict):
            ot, nt = old.get('teams', {}), obj['teams']
            dif = [k for k in set(ot) | set(nt) if ot.get(k) != nt.get(k)]
            log(f'   {len(dif)} of {len(nt)} teams differ; through {old.get("through", old.get("asof"))} -> {obj.get("through", obj.get("asof"))}')
            for k in dif[:3]:
                log(f'   {k}: {json.dumps(ot.get(k))[:160]} -> {json.dumps(nt.get(k))[:160]}')
        if old is not None and isinstance(obj.get('rows'), list):
            orr, nr = old.get('rows', []), obj['rows']
            ok = {r['key']: r for r in orr}; nk = {r['key']: r for r in nr}
            log(f'   rows {len(orr)} -> {len(nr)}; same keys {len(set(ok) & set(nk))}; changed {sum(1 for k in ok if k in nk and ok[k] != nk[k])}; order same {[r["key"] for r in orr] == [r["key"] for r in nr][:len(orr)]}')
            for k in [k for k in ok if k in nk and ok[k] != nk[k]][:3]:
                log(f'   {k}: ' + json.dumps({f: (ok[k].get(f), nk[k].get(f)) for f in ok[k] if ok[k].get(f) != nk[k].get(f)}, ensure_ascii=False)[:300])
        return
    json.dump(obj, open(os.path.join(DATA, name), 'w'), ensure_ascii=False, separators=(',', ':'))
    written.append(name)
    log(f'{name}: updated')


def stamp():
    return NOW.isoformat(timespec='seconds')


# ================= STEP 1: history =================
SEASON_TRACKER = '1EZUyTMkSO98ZEse6VXqXLCoAlNa8GXXiZ48s-j_aGao'


FINAL_RE = re.compile(r'^(.+?)\s+(\d+)\s*[–-]\s*(.+?)\s+(\d+)$')
SIDE_RE = re.compile(r'^(.+?)\s+([-+]?\d+(?:\.\d+)?|PK)$')


def regrade(r):
    """Dec 18 2026 audit: re-grade ATS and O/U from the final score instead of trusting the Log cell. The old graders
    paired the picks sheet's home team with ESPN's home score, and ESPN sometimes flips home/away on neutral-site games
    after the picks are made (e.g. Oregon State vs San Francisco, Nov 24), which inverted those grades. Returns the
    fields changed. The straight-up result is left alone: it was checked against every final and is right."""
    m = FINAL_RE.match(str(r.get('final') or '').strip())
    if not m:
        return []
    n1, s1, n2, s2 = m.group(1), int(m.group(2)), m.group(3), int(m.group(4))
    if s1 == s2:
        return []
    if (n1, n2) == (r['away'], r['home']):
        a, h = s1, s2
    elif (n1, n2) == (r['home'], r['away']):
        a, h = s2, s1
    else:   # final written in abbreviations (college football): take the order the straight-up result agrees with
        ok = [(x, y) for x, y in ((s1, s2), (s2, s1)) if r.get('result') in ('✓', '✗')
              and ((r['home'] if y > x else r['away']) == r['pick']) == (r['result'] == '✓')]
        if len(ok) != 1:
            return []
        a, h = ok[0]
    out = []
    sm = SIDE_RE.match(str(r.get('spreadPick') or '').strip())
    if sm and r.get('ats') in ('✓', '✗', 'P'):
        t, v = sm.group(1), (0.0 if sm.group(2) == 'PK' else float(sm.group(2)))
        mine = a if t == r['away'] else h if t == r['home'] else (s1 if t == n1 else s2 if t == n2 else None)
        if mine is not None:
            d = mine + v - (a + h - mine)
            g = '✓' if d > 0 else '✗' if d < 0 else 'P'
            if g != r['ats']:
                out.append(('ats', r['ats'], g)); r['ats'] = g
    lean, mt = str(r.get('lean') or '').strip(), r.get('mTotal')
    if r.get('ou') in ('✓', '✗', 'P') and lean in ('Over', 'Under') and mt is not None:
        t = a + h
        g = 'P' if t == mt else ('✓' if (t > mt) == (lean == 'Over') else '✗')
        if g != r['ou']:
            out.append(('ou', r['ou'], g)); r['ou'] = g
    return out


def history():
    old = read_json('history.json')
    up = None
    try:
        up = datetime.fromisoformat(old['updated']) if old else None
    except Exception:
        pass
    # twice a day: 11 AM, once the NBA and college hoops jobs have graded last night (Jan 1 2027), and after the ~4:51 PM football sync
    slots = [s for s in (NOW.replace(hour=11, minute=0, second=0, microsecond=0), NOW.replace(hour=16, minute=55, second=0, microsecond=0)) if NOW >= s]
    due = up is None or (slots and up < slots[-1]) or (NOW - up) > timedelta(hours=26)
    if not (due or FORCE or SHADOW):
        return log('history: not due (11 AM and ~5 PM CT), skip')
    vals, start = [], 1
    while True:
        r = S.get(f'https://sheets.googleapis.com/v4/spreadsheets/{SEASON_TRACKER}/values/Log!A{start}:V{start + 1999}')
        r.raise_for_status()
        block = r.json().get('values', [])
        if not block:
            break
        vals += block
        if len(block) < 2000:
            break
        start += 2000
    # Fixed A–V column order (the Log's header row is not reliably row 1). Skip a header row if one is present.
    COLS = ['Key', 'League', 'Season', 'Date', 'Away', 'Home', 'Pick', 'Model %', 'Vegas %', 'Best Pick', 'Final', 'Result',
            'Spread Pick', 'ATS', 'Formula Total', 'Market Total', 'Actual Total', 'Total Lean', 'O/U Result', 'CLV', 'Beat Close', 'Source']
    ix = {h: i for i, h in enumerate(COLS)}
    if not any(row and row[0].strip() == 'Key' for row in vals):
        notes.append('Season Tracker Log has no header row (read by fixed column order)')
    g = lambda row, h: (row[ix[h]] if ix.get(h) is not None and ix[h] < len(row) else '')
    rows, kept = [], 0
    VL = read_json('value_log.json') or {}   # ★ value picks logged at pick time by the market layer (from Dec 12 2026)
    lgmap = {'NCAA': 'cfb', 'NCAAB': 'cbb', 'NBA': 'nba', 'NFL': 'nfl', 'MLB': 'mlb'}
    for row in vals:
        if not row or row[0].strip() == 'Key' or not g(row, 'Key').strip() or not g(row, 'Result').strip():
            continue
        kept += 1
        rows.append({'key': g(row, 'Key'), 'lg': g(row, 'League'), 'season': g(row, 'Season'), 'date': g(row, 'Date'),
                     'away': g(row, 'Away'), 'home': g(row, 'Home'), 'pick': g(row, 'Pick'), 'win': num(g(row, 'Model %')),
                     'vegas': num(g(row, 'Vegas %')), 'bestOld': g(row, 'Best Pick').strip() == '★',
                     'best': g(row, 'Date') >= ML.CUTOVER and (g(row, 'Key') in VL or ML.alt_key(lgmap.get(g(row, 'League'), g(row, 'League').lower()), g(row, 'Date'), g(row, 'Away'), g(row, 'Home')) in VL),
                     'final': g(row, 'Final'),
                     'result': g(row, 'Result').strip(), 'spreadPick': g(row, 'Spread Pick'), 'ats': g(row, 'ATS').strip(),
                     'fTotal': num(g(row, 'Formula Total')), 'mTotal': num(g(row, 'Market Total')), 'aTotal': num(g(row, 'Actual Total')),
                     'lean': g(row, 'Total Lean'), 'ou': g(row, 'O/U Result').strip(), 'clv': num(g(row, 'CLV')), 'beat': g(row, 'Beat Close').strip()})
    fixed = [(r['key'], f) for r in rows for f in regrade(r)]
    if fixed:
        log(f'history: re-graded {len(fixed)} cells from the final score (Season Tracker Log differs): ' +
            ', '.join(f"{k} {c} {a}->{b}" for k, (c, a, b) in fixed[:25]))
    # checks the Claude task made
    if len(rows) < kept:
        raise RuntimeError('lost rows converting the Log')
    for r in rows:
        if not all(r.get(k) not in (None, '') for k in ('date', 'away', 'home', 'pick', 'result')):
            raise RuntimeError(f'row {r["key"]} missing date/away/home/pick/result')
    was = [r for r in (old or {}).get('rows', []) if r.get('lg') != 'CBASE']      # college baseball is added below, not from the tracker
    if len(rows) < len(was):
        raise RuntimeError(f'Log has {len(rows)} graded rows, fewer than the {len(was)} already published')
    for f in sorted(glob.glob(os.path.join(DATA, 'cbase', 'results', '*.csv'))):
        for r in csv.DictReader(open(f, encoding='utf-8')):
            rows.append({'key': f"CBASE|{r['Game ID']}", 'lg': 'CBASE', 'season': r['Date'][:4], 'date': r['Date'], 'away': r['Away'], 'home': r['Home'], 'pick': r['Pick'], 'win': num(r['Win %']), 'vegas': num(r['Vegas %']),
                         'bestOld': False, 'best': False, 'final': r['Final'], 'result': r['Result'], 'spreadPick': '', 'ats': '', 'fTotal': num(r['Total']), 'mTotal': None, 'aTotal': num(r['Actual Total']), 'lean': '', 'ou': '', 'clv': None, 'beat': ''})
    fl = ML.follow_history(rows, dict(lgmap, NHL='nhl'))   # Dec 24 2026: games where the pick shown was the Vegas favorite
    if fl:
        log(f'history: {fl} picks graded as the Vegas favorite')
    emit('history.json', {'updated': stamp(), 'source': 'Season Tracker Log', 'rows': rows},
         lambda o, n: o.get('rows') == n['rows'])


# ================= STEP 2: picks =================
picks = {}


def nfl_date(kick, created):
    m = re.search(r'(\d{1,2})/(\d{1,2})', kick or '')
    if not m:
        return None
    cy = int(created[:4])
    d = date(cy, int(m.group(1)), int(m.group(2)))
    if (date.fromisoformat(created[:10]) - d).days > 180:
        d = d.replace(year=cy + 1)
    return d


def nfl_game(r, created):
    d = nfl_date(r.get('Kickoff'), created)
    conf = r.get('Confidence', '')
    g = {'date': d.isoformat() if d else None, 'away': r['Away'].replace(' *', '').strip(), 'home': r['Home'].replace(' *', '').strip(),
         'pick': r['Probable Winner'].strip(), 'win': num(r['Win %']), 'conf': conf.replace('★', '').strip(), 'best': '★' in conf,
         'vegas': num(r.get('Vegas Win % (pick)'))}
    put(g, 'line', txt(r.get('Spread')))
    put(g, 'spreadPick', txt(r.get('Spread Pick')))
    put(g, 'cover', num(r.get('Cover %')))
    g['agrees'] = 'DISAGREE' not in (r.get('Model vs Vegas') or '').upper()
    pa, ph = num(r.get('Proj Away')), num(r.get('Proj Home'))
    if pa is not None and ph is not None:
        g['proj'] = [pa, ph]
    put(g, 'why', txt(r.get('Why')))
    put(g, 'fTotal', num(r.get('Formula Total'))); put(g, 'total', num(r.get('Market Total'))); put(g, 'lean', txt(r.get('Total Lean')))
    if r.get('Total Model') == 'upgraded':
        g['wxIn'] = True        # Jan 1 2027: the upgraded NFL total already counts the wind, so the page doesn't adjust it again
    return g


def keep_date(g):
    return g.get('date') and g['date'] >= YDAY.isoformat()


def nfl_repo():
    """Dec 20 2026: the NFL model runs on GitHub ("NFL Model", scripts/nfl_weekly.py live mode) and saves picks to
    data/nfl/picks/<season>_wk<NN>_wed.csv (+ _sat.csv). Returns (season, week, games) for the newest week, or None."""
    pdir = os.path.join(DATA, 'nfl', 'picks')
    wk = []
    for p in glob.glob(os.path.join(pdir, '*_wk*_wed.csv')) + glob.glob(os.path.join(pdir, '*_wk*_sat.csv')):
        m = re.search(r'(\d{4})_wk(\d+)_(wed|sat)\.csv$', p)
        if m:
            wk.append((int(m.group(1)), int(m.group(2))))
    if not wk:
        return None
    s, w = max(wk)
    games = {}
    for run in ('wed', 'sat'):   # Saturday rows replace Wednesday's for games not yet kicked off
        p = os.path.join(pdir, f'{s}_wk{w:02d}_{run}.csv')
        if os.path.exists(p):
            for r in csv.DictReader(open(p, encoding='utf-8')):
                g = nfl_game(r, f'{s}-09-01')
                if r.get('Date'):
                    g['date'] = r['Date'][:10]
                games[(g['away'], g['home'])] = g
    return s, w, games


def pk_nfl():
    if not (NOW.month >= 9 or NOW.month <= 2):
        picks['nfl'] = {'sheet': '', 'url': '', 'games': []}; return
    repo = nfl_repo()
    files = [f for f in ls('1tMDXXQCmn09oB-xTy6r4bbZYFbQoN4DK') if f['mimeType'].endswith('spreadsheet')]
    pat = re.compile(r'^(\d{4}) Week (\d+) Picks( — Saturday update)? \(')
    cand = [(f, pat.match(f['name'])) for f in files]
    cand = [(f, m) for f, m in cand if m and 'preliminary' not in f['name'].lower() and 'Results' not in f['name']]
    dwk = max(((int(m.group(1)), int(m.group(2))) for _, m in cand), default=None)
    if repo and (dwk is None or (repo[0], repo[1]) >= dwk):
        s, w, games = repo
        picks['nfl'] = {'sheet': f'{s} Week {w} Picks (GitHub NFL Model)', 'url': 'https://github.com/kfarris85/dashboard/tree/main/data/nfl/picks',
                        'games': [g for g in games.values() if keep_date(g)]}
        return
    if not cand:
        picks['nfl'] = {'sheet': '', 'url': '', 'games': []}; return
    wk = dwk
    wed = [f for f, m in cand if (int(m.group(1)), int(m.group(2))) == wk and not m.group(3)]
    sat = [f for f, m in cand if (int(m.group(1)), int(m.group(2))) == wk and m.group(3)]
    base = max(wed or sat, key=lambda f: f['createdTime'])
    games = {(g['away'], g['home']): g for g in (nfl_game(r, base['createdTime']) for r in sheet_rows(base['id']))}
    if sat and wed:
        s = max(sat, key=lambda f: f['createdTime'])
        for g in (nfl_game(r, s['createdTime']) for r in sheet_rows(s['id'])):
            games[(g['away'], g['home'])] = g
    picks['nfl'] = {'sheet': base['name'], 'url': base['webViewLink'], 'games': [g for g in games.values() if keep_date(g)]}


def LBL_NBA():
    y = TODAY.year + 1 if TODAY.month >= 8 else TODAY.year
    return f'{y - 1}-{str(y)[2:]}'


def nba_game(r):
    gid = str(r['Game ID']).strip()
    hs = num(r.get('Home Spread'))
    line = None
    if hs is not None:
        line = f"{r['Home']} {hs:g}" if hs <= 0 else f"{r['Away']} -{hs:g}"
        line = line.replace(' 0', ' PK') if hs == 0 else line
    conf = r.get('Confidence', '')
    g = {'id': gid, 'date': r.get('Date'), 'away': r['Away'], 'home': r['Home'], 'pick': r['Probable Winner'],
         'win': num(r['Win %']), 'conf': conf.replace('★', '').strip(), 'best': '★' in (r.get('Best Pick', '') + conf),
         'vegas': num(r.get('Vegas Win % (pick)'))}
    put(g, 'kalshi', num(r.get('Kalshi Win % (pick)')))
    put(g, 'line', line)
    put(g, 'spreadPick', txt(r.get('Spread Pick'))); put(g, 'cover', num(r.get('Cover %')))
    g['agrees'] = not str(r.get('Disagrees with Vegas', '')).strip().lower().startswith(('y', 'true', '✓', 'disagree'))
    pa, ph = num(r.get('Proj Away')), num(r.get('Proj Home'))
    if pa is not None and ph is not None:
        g['proj'] = [pa, ph]
    put(g, 'fTotal', num(r.get('Formula Total'))); put(g, 'total', num(r.get('Market Total'))); put(g, 'lean', txt(r.get('Total Lean')))
    put(g, 'why', txt(r.get('Why')))
    return g


def pk_nba():
    if not (NOW.month >= 10 or NOW.month <= 6):
        picks['nba'] = {'sheet': '', 'url': '', 'games': []}; return
    # Since Dec 5, 2026 the NBA model runs on GitHub ("NBA Model") and saves picks to data/nba/picks/
    # (<date>_early.csv, then <date>.csv). Older days fall back to the Claude task's Drive sheets.
    pdir = os.path.join(DATA, 'nba', 'picks')
    repo = []
    for d in (YDAY, TODAY):
        for suf in ('_early', ''):
            p = os.path.join(pdir, f'{d}{suf}.csv')
            if os.path.exists(p):
                repo.append((p, f"{LBL_NBA()} NBA Picks ({d:%b} {d.day:02d}{' early' if suf else ''})"))
    files = [f for f in ls('1Y8OVacj2Le5uI5PbAOWrpRFp-BiEF5-V') if f['mimeType'].endswith('spreadsheet') and re.search(r' NBA Picks \(', f['name'])]
    have = {title_date(t, TODAY.year) for _, t in repo}
    want = [f for f in files if title_date(f['name'], TODAY.year) in (TODAY, YDAY) and title_date(f['name'], TODAY.year) not in have]
    want.sort(key=lambda f: f['createdTime'])
    srcs = [(lambda f=f: sheet_rows(f['id'])) for f in want] + [(lambda p=p: list(csv.DictReader(open(p)))) for p, _ in repo]
    byid = {}
    for rows_of in srcs:  # oldest first, newest file's row wins
        for r in rows_of():
            gid = str(r.get('Game ID', '')).strip()
            if not gid:
                continue
            byid[gid] = nba_game(r)
    if repo:
        name = repo[-1][1]; url = 'https://github.com/kfarris85/dashboard/tree/main/data/nba/picks'
    else:
        latest = want[-1] if want else (max(files, key=lambda f: f['createdTime']) if files else None)  # task kept the newest sheet's title even with no games
        name, url = (latest['name'], latest['webViewLink']) if latest else ('', '')
    picks['nba'] = {'sheet': name, 'url': url, 'games': [g for g in byid.values() if keep_date(g)]}


def cfb_repo(suf=''):
    """Dec 24 2026: the college football model's own saved picks, data/cfb/picks/<season>_wk<NN>[_upd].csv (scripts/cfb_live.py).
    Returns (season, week, rows in the Drive sheet's column names) for the newest week, or None."""
    wk = [(int(m.group(1)), int(m.group(2)), p) for p in glob.glob(os.path.join(DATA, 'cfb', 'picks', f'*{suf}.csv'))
          for m in [re.search(rf'(\d{{4}})_wk(\d+){suf}\.csv$', p)] if m]
    if not wk:
        return None
    s, w, p = max(wk); P = lambda v: '' if v in ('', None) else round(100 * float(v), 1)
    return s, w, [{'Date': r['game_date'], 'Kickoff': r['kickoff'], 'Away': r['away'], 'Home': r['home'], 'Pick': r['pick'], 'Model Win %': P(r['model_wp']),
                   'Vegas Win % (pick)': P(r['vegas_wp']), 'Line': r['line'], 'Proj Margin': r['proj_margin'], 'Confidence': r['confidence'],
                   'Agrees w/ Vegas': 'No' if r['agree'] == 'False' else 'Yes', 'Best Pick': '★' if r['best_pick'] == 'True' else '', 'Why': r['why'],
                   'Formula Total': r['formula_total'], 'Market Total': r['market_total']} for r in csv.DictReader(open(p, encoding='utf-8'))]


def pk_cfb():
    if not (NOW.month >= 8 or NOW.month == 1):
        picks['cfb'] = {'sheet': '', 'url': '', 'games': []}; return
    files = ls('1hXyrZWt0QIPmmdXjPdoHDe5MYlghgqt_')
    pat = re.compile(r'^(\d{4}) CFB Week (\d+) Picks \((\w{3} \d{1,2})\)$')
    sh = newest([f for f in files if f['mimeType'].endswith('spreadsheet')], lambda n: bool(pat.match(n)))
    repo, upd = cfb_repo(), cfb_repo('_upd')
    if sh and repo and tuple(map(int, pat.match(sh['name']).group(1, 2))) > repo[:2]:
        repo = None     # Drive has a later week
    if not sh and not repo:
        picks['cfb'] = {'sheet': '', 'url': '', 'games': []}; return
    cur = repo[:2] if repo else tuple(map(int, pat.match(sh['name']).group(1, 2)))
    if repo:
        sh = {'name': f'{cur[0]} CFB Week {cur[1]} Picks (GitHub model)', 'webViewLink': 'https://github.com/kfarris85/dashboard/tree/main/data/cfb/picks', 'createdTime': NOW.isoformat()}
    rows = repo[2] if repo else sheet_rows(sh['id'])
    if upd and upd[:2] == cur:      # re-priced games replace the saved ones on the site; the saved ones are still graded
        new = {(r['Away'], r['Home']): r for r in upd[2]}
        rows = [new.get((r['Away'], r['Home']), r) for r in rows]
    dates = {(r['Away'], r['Home']): r['Date'] for r in rows if r.get('Date')}
    dc = None if repo else newest(files, lambda n: n == sh['name'] + ' data.csv')
    if dc:
        for r in csv.DictReader(io.StringIO(download(dc).decode('utf-8-sig'))):
            dates.setdefault((r['away'], r['home']), r['game_date'])
    sd = date.fromisoformat(sh['createdTime'][:10])
    wd = {'Mon': 0, 'Tue': 1, 'Wed': 2, 'Thu': 3, 'Fri': 4, 'Sat': 5, 'Sun': 6}
    out = []
    for r in rows:
        d = dates.get((r['Away'], r['Home']))
        if not d:  # fall back: kickoff weekday -> next such date after the sheet date
            m = re.search(r'(Mon|Tue|Wed|Thu|Fri|Sat|Sun)', r.get('Kickoff', ''))
            if m:
                dd = sd + timedelta(days=(wd[m.group(1)] - sd.weekday()) % 7 or 7)
                d = dd.isoformat()
        g = {'date': d, 'away': r['Away'], 'home': r['Home'], 'pick': r['Pick'], 'win': num(r['Model Win %']),
             'conf': (r.get('Confidence') or '').replace('★', '').strip(), 'best': '★' in (r.get('Best Pick') or ''),
             'vegas': num(r.get('Vegas Win % (pick)'))}
        put(g, 'line', txt(r.get('Line')))
        g['agrees'] = (r.get('Agrees w/ Vegas') or '').strip().lower() not in ('no', 'false')
        put(g, 'margin', num(r.get('Proj Margin')))
        put(g, 'fTotal', num(r.get('Formula Total'))); put(g, 'total', num(r.get('Market Total')))
        # no Over/Under lean on the dashboard (Dec 11 2026): CFB totals leans were 38-61 (38.4%) and the formula total
        # missed by 12.8 pts vs the market's 11.9. The sheet still has it; the card shows the two totals only.
        put(g, 'why', txt(r.get('Why')))
        # Dec 18 2026: the CFB sheet has no Proj Away/Home, so build the projected score from the model margin and a total.
        # Total = the market total when posted (it beat the formula total, 11.9 vs 12.8 pts off), else the formula total.
        T, mg = g.get('total') if g.get('total') is not None else g.get('fTotal'), g.get('margin')
        if T is not None and mg is not None:
            hi, lo = max(0.0, (T + mg) / 2), max(0.0, (T - mg) / 2)    # margin is the pick's edge
            ph = hi if g['pick'] == g['home'] else lo
            pa = lo if g['pick'] == g['home'] else hi
            g['proj'] = [round(pa, 1), round(ph, 1)]
        out.append(g)
    picks['cfb'] = {'sheet': sh['name'], 'url': sh['webViewLink'], 'games': [g for g in out if keep_date(g)]}


def pk_mlb():
    if not (3 <= NOW.month <= 11):
        picks['mlb'] = {'sheet': '', 'url': '', 'games': []}; return
    files = [f for f in ls('1hcBhJsNAe0mm3QOCxSduk8gXFksoeefs') if f['mimeType'].endswith('spreadsheet')
             and re.search(r'(MLB|World Series) Picks \(', f['name'])]
    # From the 2027 season the model runs on GitHub ("MLB Model") and saves data/mlb/picks/<date>.csv; a day with no file falls back to Drive.
    repo = [(d, p) for d in (YDAY, TODAY) for p in [os.path.join(DATA, 'mlb', 'picks', f'{d}.csv')] if os.path.exists(p)]
    want = sorted([f for f in files if title_date(f['name'], TODAY.year) in {TODAY, YDAY} - {d for d, _ in repo}], key=lambda f: f['createdTime'])
    games = {}
    for rows_of in [(lambda f=f: sheet_rows(f['id'])) for f in want] + [(lambda p=p: list(csv.DictReader(open(p, encoding='utf-8')))) for _, p in repo]:
        for r in rows_of():
            conf = r.get('Confidence', '')
            g = {'date': r.get('Date'), 'away': r['Away'], 'home': r['Home'], 'pick': r['Probable Winner'], 'win': num(r['Win %']),
                 'conf': conf.replace('★', '').strip(), 'best': '★' in (r.get('Best Pick', '') + conf), 'vegas': num(r.get('Vegas Win % (pick)')),
                 'agrees': True}
            if r.get('Game ID'):        # ESPN's id: keeps both games of a doubleheader apart
                g['id'] = str(r['Game ID'])
            pa, ph = num(r.get('Proj Away')), num(r.get('Proj Home'))
            if pa is not None and ph is not None:
                g['proj'] = [pa, ph]
            put(g, 'fTotal', num(r.get('Formula Total'))); put(g, 'total', num(r.get('Market Total'))); put(g, 'lean', txt(r.get('Total Lean')))
            put(g, 'why', txt(r.get('Why')))
            games[g.get('id') or (g['date'], g['away'], g['home'])] = g
    last = repo[-1][0] if repo else None
    picks['mlb'] = {'sheet': f'{last.year} MLB Picks ({last:%b} {last.day:02d})' if last else want[-1]['name'] if want else '',
                    'url': 'https://github.com/kfarris85/dashboard/tree/main/data/mlb/picks' if last else want[-1]['webViewLink'] if want else '',
                    'games': [g for g in games.values() if keep_date(g)]}


# ================= STEP 2e: college basketball (picks block + ranks) =================
def cbb():
    if not (NOW.month >= 11 or NOW.month <= 3 or (NOW.month == 4 and NOW.day <= 10)):
        picks['cbb'] = {'sheet': '', 'url': '', 'games': []}; return
    # The GitHub "College Basketball Model" saves to data/cbb/ now; Drive holds the days before the move.
    season = TODAY.year + 1 if TODAY.month >= 8 else TODAY.year
    label = f'{season - 1}-{str(season)[2:]}'
    repo_cbb = os.path.join(DATA, 'cbb')
    files = ls('1P8oaadd8DTQcavJ_zEtN8biHso4bDMVZ')
    d = os.path.join(TMP, 'cbb'); os.makedirs(d)

    def day_picks(dd):
        rp = os.path.join(repo_cbb, 'picks', f'{dd}.csv')
        if os.path.exists(rp):
            return rp
        f = newest(files, lambda n: n == f'{label} CBB Picks ({dd.strftime("%b %d")}) data.csv')
        return download(f, os.path.join(d, f'picks_{dd}.csv')) if f else None
    days = [(dd, day_picks(dd)) for dd in (YDAY, TODAY)]
    days = [(dd, p) for dd, p in days if p]
    if not days:
        picks['cbb'] = {'sheet': '', 'url': '', 'games': []}
        return log('cbb: no picks files for today/yesterday')
    last = days[-1][0]
    repo_power = sorted(os.listdir(os.path.join(repo_cbb, 'power'))) if os.path.isdir(os.path.join(repo_cbb, 'power')) else []
    if repo_power:
        power_path, pdate = os.path.join(repo_cbb, 'power', repo_power[-1]), date.fromisoformat(repo_power[-1][:10])
    else:
        power = newest(files, lambda n: ' CBB Power (' in n and n.endswith(' data.csv'))
        power_path, pdate = download(power, os.path.join(d, 'power.csv')), title_date(power['name'], TODAY.year)
    if os.path.exists(os.path.join(repo_cbb, 'picks', f'{last}.csv')):
        title = f'{label} CBB Picks ({last.strftime("%b %d")})'
        url = f'https://github.com/kfarris85/dashboard/blob/main/data/cbb/picks/{last}.csv'
    else:
        readable = newest([f for f in files if f['mimeType'].endswith('spreadsheet')], lambda n: ' CBB Picks (' in n)
        title, url = readable['name'], readable['webViewLink']
    conv = newest(ls('1rdTY7B1p-srAPmahFR_dttjHOlHpTgFB'), lambda n: n == 'dashboard_json.py')
    download(conv, os.path.join(d, 'dashboard_json.py'))   # byte size checked against Drive in download()
    args = [sys.executable, '-I', os.path.join(d, 'dashboard_json.py'), os.path.join(d, 'out'), title, url, pdate.isoformat(), power_path]
    args += [p for _, p in days]
    os.makedirs(os.path.join(d, 'out'))
    run(*args)
    block = json.load(open(os.path.join(d, 'out', 'cbb_block.json')))
    ranks = json.load(open(os.path.join(d, 'out', 'cbb_ranks.json')))
    for g in block.get('games', []):
        if not all(g.get(k) not in (None, '') for k in ('id', 'date', 'away', 'home', 'pick', 'win')):
            raise RuntimeError(f'cbb game missing a field: {g.get("id")}')
    if len(ranks.get('teams', {})) < 300:
        raise RuntimeError(f'cbb_ranks has only {len(ranks.get("teams", {}))} teams')
    d1 = set((read_json('cbb_d1.json') or {}).get('teams') or [])
    if len(d1) > 300:      # Dec 24 2026: ranks count Division 1 only
        T = {k: v for k, v in ranks['teams'].items() if k in d1}
        for f in ('rank', 'offRank', 'defRank'):
            for i, v in enumerate(sorted((v for v in T.values() if v.get(f) is not None), key=lambda v: v[f])):
                v[f] = i + 1
        ranks['teams'] = T; ranks['n'] = len(T)
    picks['cbb'] = block
    eve = [p for dd in (TODAY, TODAY + timedelta(days=1)) for p in [os.path.join(repo_cbb, 'eve', f'{dd}.csv')] if os.path.exists(p)]
    if eve:      # the same converter on tonight's early picks; a problem there never blocks the real ones
        try:
            o2 = os.path.join(d, 'out_eve'); os.makedirs(o2)
            run(sys.executable, '-I', os.path.join(d, 'dashboard_json.py'), o2, title, url, pdate.isoformat(), power_path, *eve)
            EARLY['cbb'] = json.load(open(os.path.join(o2, 'cbb_block.json')))['games']
        except Exception as e:
            notes.append(f'cbb early picks skipped: {e}')
    emit('cbb_ranks.json', ranks, lambda o, n: o.get('teams') == n.get('teams'))


# ================= STEP 2b: NFL ranks =================
def nfl_ranks():
    if not (NOW.month >= 9 or NOW.month <= 2):
        return log('nfl_ranks: offseason')
    d = os.path.join(TMP, 'nfl'); data = os.path.join(d, 'data'); sc = os.path.join(d, 'scripts'); out = os.path.join(d, 'out')
    for p in (data, sc, out):
        os.makedirs(p)
    REL = 'https://github.com/nflverse/nflverse-data/releases/download'
    fetch(f'{REL}/schedules/games.csv', os.path.join(data, 'games.csv'))
    cur = TODAY.year if NOW.month >= 3 else TODAY.year - 1
    gm = [r for r in csv.DictReader(open(os.path.join(data, 'games.csv'))) if r['season'] == str(cur)]
    played = [r['gameday'] for r in gm if r.get('home_score') not in ('', 'NA', None)]
    old = read_json('nfl_ranks.json')
    # rebuild when a game finished after the last build (a build made mid-gameday counts as stale)
    def kick(r):
        try:
            return datetime.fromisoformat(f"{r['gameday']}T{r.get('gametime') or '12:00'}").replace(tzinfo=ZoneInfo('America/New_York'))
        except Exception:
            return None
    ends = [k + timedelta(hours=4) for k in (kick(r) for r in gm if r.get('home_score') not in ('', 'NA', None)) if k]
    try:
        built = datetime.fromisoformat(old['updated']) if old else None
    except Exception:
        built = None
    if old and ends and built and built >= max(ends) and not FORCE:
        return log('nfl_ranks: no games finished since last build, skip')
    files = ls('1gQfHq7PGykw4b6qNyLY-NFHfZEM6MVar')
    for n in ('teams.py', 'model.py', 'ratings_v2.py', 'model_v2.json'):
        f = newest(files, lambda x, n=n: x == n)
        if not f:
            raise RuntimeError(f'{n} not found in NFL scripts')
        download(f, os.path.join(sc, n))
    for n in ('teams.py', 'model.py', 'ratings_v2.py'):
        run(sys.executable, '-m', 'py_compile', os.path.join(sc, n))
    shutil.copy(os.path.join(sc, 'model_v2.json'), os.path.join(out, 'model_v2.json'))
    years = re.search(r'YEARS\s*=\s*(.+)', open(os.path.join(sc, 'model.py')).read())
    yrs = eval(years.group(1), {'range': range, 'list': list}) if years else range(cur - 5, cur + 1)
    for y in yrs:
        fetch(f'{REL}/pbp/play_by_play_{y}.parquet', os.path.join(data, f'play_by_play_{y}.parquet'))
    fetch(f'{REL}/weekly_rosters/roster_weekly_{cur}.parquet', os.path.join(data, f'roster_weekly_{cur}.parquet'))
    reg = [r for r in gm if r['game_type'] == 'REG']
    unplayed = [int(r['week']) for r in reg if r.get('home_score') in ('', 'NA', None)]
    wk = min(unplayed) if unplayed else max(int(r['week']) for r in reg)
    run(sys.executable, '-I', os.path.join(sc, 'teams.py'), data, os.path.join(out, 'teams.csv'), os.path.join(out, 'team_games.csv'),
        f'{cur - 2},{cur - 1},{cur}', cwd=sc)
    run(sys.executable, '-I', os.path.join(sc, 'ratings_v2.py'), data, os.path.join(data, 'games.csv'), out, str(wk), cwd=sc)
    T = list(csv.DictReader(open(os.path.join(out, 'teams.csv'))))
    abbr = 'team' if 'team' in T[0] else next(k for k in T[0] if k.lower() in ('abbr', 'posteam', 'team_abbr'))
    rk = lambda key, rev: {t[abbr]: i + 1 for i, t in enumerate(sorted(T, key=lambda t: float(t[key]), reverse=rev))}
    pw, of, df = rk('AdjNet', True), rk('AdjO_epa', True), rk('AdjD_epa', False)
    teams = {t[abbr]: {'power': pw[t[abbr]], 'rating': round(float(t['AdjNet']), 1), 'off': of[t[abbr]], 'offEpa': round(float(t['AdjO_epa']), 3),
                       'def': df[t[abbr]], 'defEpa': round(float(t['AdjD_epa']), 3), 'ppg': round(float(t['PPG']), 1),
                       'papg': round(float(t['PAPG']), 1), 'g': int(float(t['G']))} for t in T}
    if len(teams) != 32:
        raise RuntimeError(f'expected 32 NFL teams, got {len(teams)}')
    through = max(r['gameday'] for r in gm if r.get('home_score') not in ('', 'NA', None))
    emit('nfl_ranks.json', {'updated': stamp(), 'through': through, 'week': wk, 'source': 'NFL Weekly Model v2 (teams.py + ratings_v2.py)',
                            'n': 32, 'teams': teams}, lambda o, n: o.get('teams') == n['teams'])
    nfl_power_check(teams)


TEAMNICK = {'ARI': 'Cardinals', 'ATL': 'Falcons', 'BAL': 'Ravens', 'BUF': 'Bills', 'CAR': 'Panthers', 'CHI': 'Bears', 'CIN': 'Bengals',
            'CLE': 'Browns', 'DAL': 'Cowboys', 'DEN': 'Broncos', 'DET': 'Lions', 'GB': 'Packers', 'HOU': 'Texans', 'IND': 'Colts',
            'JAX': 'Jaguars', 'KC': 'Chiefs', 'LA': 'Rams', 'LAC': 'Chargers', 'LV': 'Raiders', 'MIA': 'Dolphins', 'MIN': 'Vikings',
            'NE': 'Patriots', 'NO': 'Saints', 'NYG': 'Giants', 'NYJ': 'Jets', 'PHI': 'Eagles', 'PIT': 'Steelers', 'SEA': 'Seahawks',
            'SF': '49ers', 'TB': 'Buccaneers', 'TEN': 'Titans', 'WAS': 'Commanders'}


def nfl_power_check(teams):
    """Compare our power ranks to the '#N in Power Rank' numbers in the newest picks sheet's Why text."""
    by_nick = {TEAMNICK.get(k, k): v['power'] for k, v in teams.items()}
    quoted, diffs = 0, []
    for g in picks.get('nfl', {}).get('games', []):
        m = re.match(r'(.+?) (?:are|is) #(\d+) in Power Rank vs #(\d+)', g.get('why', ''))
        if not m:
            continue
        other = g['away'] if g['pick'] == g['home'] else g['home']
        for team, n in ((g['pick'], int(m.group(2))), (other, int(m.group(3)))):
            if team in by_nick:
                quoted += 1
                diffs.append(abs(by_nick[team] - n))
    if quoted:
        close = sum(1 for x in diffs if x <= 3)
        log(f'nfl power check: {close}/{quoted} within 3 places of the picks sheet')
        if close < quoted * 0.6:
            raise RuntimeError(f'NFL power ranks disagree with the picks sheet ({close}/{quoted} within 3) — check before trusting')


# ================= STEP 2c: NBA ranks =================
def cup_final(asof):
    """[{winner: 'w', loser: 'l'}] for the NBA Cup final if it has been played: the only game on its date between Dec 9 and 20."""
    y = asof.year if asof.month >= 7 else asof.year - 1; out = []
    for d in range(9, 21):
        p = os.path.join(DATA, 'nba', 'results', f'{y}-12-{d:02d}.csv')
        r = list(csv.DictReader(open(p, encoding='utf-8'))) if os.path.exists(p) else []
        m = re.match(r'^(\S+) (\d+)–(\S+) (\d+)$', r[0]['Final']) if len(r) == 1 else None
        if m and date(y, 12, d) < asof:
            a, h = (m[1], int(m[2])), (m[3], int(m[4])); w, l = (a, h) if a[1] > h[1] else (h, a); out.append({w[0]: 'w', l[0]: 'l'})
    return out if len(out) == 1 else []


def nba_ranks():
    if not (NOW.month >= 10 or NOW.month <= 6):
        return log('nba_ranks: offseason')
    pdir = os.path.join(DATA, 'nba', 'power')
    local = sorted((x for x in os.listdir(pdir) if x.endswith('.csv')), key=lambda x: (x[:10], '_early' not in x)) if os.path.isdir(pdir) else []
    if local:   # GitHub NBA Model (Dec 5, 2026 on). Jan 1 2027: the day's full file beats "<date>_early.csv" (a plain sort put the early one last)
        lf = local[-1]; asof = date.fromisoformat(lf[:10])
        f = {'name': f'data/nba/power/{lf}', '_local': os.path.join(pdir, lf)}
    else:
        files = ls('1Y8OVacj2Le5uI5PbAOWrpRFp-BiEF5-V')
        f = newest(files, lambda n: ' NBA Power (' in n and n.endswith(' data.csv'))
        if not f:
            return log('nba_ranks: no power file yet')
        asof = title_date(f['name'], TODAY.year)
    old = read_json('nba_ranks.json')
    if old and old.get('asof', '') > asof.isoformat() and not FORCE:     # same day: rebuild, the full file can follow the early one; emit() skips it when nothing changed
        return log('nba_ranks: power file not newer, skip')
    rows = list(csv.DictReader(open(f['_local']) if '_local' in f else io.StringIO(download(f).decode('utf-8-sig'))))
    fl = lambda v, d=1: None if v in ('', None, 'nan') else round(float(v), d)
    iv = lambda v: None if v in ('', None, 'nan') else int(float(v))
    now_rank = {r['team']: i + 1 for i, r in enumerate(sorted(rows, key=lambda r: float(r['power_now']), reverse=True))}
    teams = {r['team']: {'rank': int(float(r['rank'])), 'power': fl(r['power']), 'powerNow': fl(r['power_now']), 'nowRank': now_rank[r['team']],
                         'form': fl(r.get('U')), 'w': iv(r.get('w')), 'l': iv(r.get('l')), 'pdiff': fl(r.get('pdiff')), 'rankChg': iv(r.get('rank_chg'))}
             for r in rows}
    for gm in cup_final(asof):     # Jan 1 2027: the NBA leaves the Cup final out of the standings (Boston read 26-8, officially 25-8)
        for side, k in gm.items():
            if side in teams and teams[side].get(k):
                teams[side][k] -= 1
    rd = os.path.join(DATA, 'nba', 'results')      # Jan 1 2027: the power file is made before that day's games, so records ran a day behind until the afternoon
    for n in sorted(os.listdir(rd)) if os.path.isdir(rd) else []:
        if not re.match(r'^\d{4}-\d\d-\d\d\.csv$', n) or n[:10] < asof.isoformat():
            continue
        fin = list(csv.DictReader(open(os.path.join(rd, n), encoding='utf-8')))
        if len(fin) == 1 and '12-09' <= n[5:10] <= '12-20':
            continue                               # the Cup final
        for r in fin:
            m = re.match(r'^(\S+) (\d+)–(\S+) (\d+)', r['Final'])
            if m and m[1] in teams and m[3] in teams:
                hw = int(m[4]) > int(m[2]); teams[m[3]]['w' if hw else 'l'] += 1; teams[m[1]]['l' if hw else 'w'] += 1
    if len(teams) != 30:
        raise RuntimeError(f'expected 30 NBA teams, got {len(teams)}')
    top = min(teams.values(), key=lambda t: t['rank'])
    if top['power'] != max(t['power'] for t in teams.values()):
        raise RuntimeError('NBA rank 1 does not have the highest power')
    emit('nba_ranks.json', {'updated': stamp(), 'asof': asof.isoformat(), 'file': f['name'], 'source': 'NBA Daily Model v2 (predict.py power.csv)',
                            'n': len(teams), 'teams': teams}, lambda o, n: o.get('teams') == n['teams'] and o.get('asof') == n['asof'])


# ================= STEP 2d: CFB ranks =================
def cfb_ranks():
    if not (NOW.month >= 9 or NOW.month == 1 or (NOW.month == 8 and NOW.day >= 20)):
        return log('cfb_ranks: offseason')
    old = read_json('cfb_ranks.json')
    stale = not old or (TODAY - date.fromisoformat(old.get('through', '2000-01-01'))).days > 8
    if NOW.strftime('%a') not in ('Sun', 'Mon', 'Tue') and not stale and not FORCE:
        return log('cfb_ranks: not a run day, skip')
    season = TODAY.year if NOW.month >= 3 else TODAY.year - 1
    d = os.path.join(TMP, 'cfb'); sc, mf, dat, out = (os.path.join(d, x) for x in ('scripts', 'mf', 'data', 'out'))
    for p in (sc, mf, dat, out):
        os.makedirs(p)
    files = ls('1iwyJB3FGrwlnXjjyGumx-eTHkZh48mbn')
    for n in ('model.py', 'teams.py', 'build_ratings.py', 'fetch_data.sh', 'MANIFEST.sha256'):
        f = newest(files, lambda x, n=n: x == n)
        if not f:
            raise RuntimeError(f'{n} missing from CFB scripts')
        download(f, os.path.join(sc, n))
    man = {}
    for line in open(os.path.join(sc, 'MANIFEST.sha256')):
        p = line.split()
        if len(p) == 2:
            man[p[1].lstrip('*')] = p[0]
    for n in ('model.py', 'teams.py', 'build_ratings.py', 'fetch_data.sh'):
        if n in man and hashlib.sha256(open(os.path.join(sc, n), 'rb').read()).hexdigest() != man[n]:
            raise RuntimeError(f'{n} does not match MANIFEST.sha256')
    pj = newest(ls('10BV3urulJ_KV2E0FfVsaBTbaUj8XzjxC'), lambda x: x == 'params.json')
    download(pj, os.path.join(mf, 'params.json'))
    run('bash', os.path.join(sc, 'fetch_data.sh'), dat, str(season - 4), str(season), cwd=sc)
    run(sys.executable, '-I', os.path.join(sc, 'build_ratings.py'), dat, out, str(season), os.path.join(mf, 'params.json'),
        env={'CFB_DATA': dat}, cwd=sc)
    st = json.load(open(os.path.join(out, 'state.json')))
    through = str(st.get('data_through'))[:10]
    if old and old.get('through') == through and not FORCE:
        return log('cfb_ranks: no new games, keep')
    R = list(csv.DictReader(open(os.path.join(out, 'ratings.csv'))))
    teams = {str(r['id']): {'rank': int(float(r['rank'])), 'rating': round(float(r['rating']), 1), 'team': r['team'], 'abbr': r['abbr'], 'rec': r['rec']} for r in R}
    if len(teams) < 120:
        raise RuntimeError(f'only {len(teams)} CFB teams')
    # task's cross-check: top teams vs the "(#N)" ranks quoted in the newest picks sheet
    by_name = {v['team']: v['rank'] for v in teams.values()}
    q = [(m.group(1), int(m.group(2))) for g in picks.get('cfb', {}).get('games', []) for m in re.finditer(r'([A-Z][\w&.\' ()-]+?) \(#(\d+)\)', g.get('why', ''))]
    q = [(t, n) for t, n in q if t in by_name and n <= 25]
    if q:
        close = sum(1 for t, n in q if abs(by_name[t] - n) <= 5)
        log(f'cfb rank check: {close}/{len(q)} top-25 quotes within 5 places')
        if close < len(q) * 0.6:
            raise RuntimeError('CFB ranks disagree with the picks sheet — not written')
    emit('cfb_ranks.json', {'updated': stamp(), 'through': through, 'source': 'NCAA Football Weekly Model (build_ratings.py)', 'n': len(teams), 'teams': teams},
         lambda o, n: o.get('teams') == n['teams'])


# ================= early picks (Jan 1 2027) =================
# Tomorrow's games priced the night before (data/<league>/eve/<date>: NBA 9:07 PM CT, hockey 9:17, college basketball 5:41 and 8:41), plus
# tonight's NBA games from the 10 AM run. They fill in only where the real pick isn't saved yet and carry 'early': true: no ★, never graded,
# and the jobs that log picks (bets.py, bpi_watch.py, live_tracker.py, value_log) skip them.
EARLY = {}


def add_early():
    days = (TODAY, TODAY + timedelta(days=1))
    for lg in ('nba', 'nhl'):
        EARLY[lg] = []
        for dd in days:
            p = os.path.join(DATA, lg, 'eve', f"{dd}.{'csv' if lg == 'nba' else 'json'}")
            if os.path.exists(p):
                EARLY[lg] += [nba_game(r) for r in csv.DictReader(open(p, encoding='utf-8'))] if lg == 'nba' else json.load(open(p))
    for lg, games in EARLY.items():
        b = new_picks['leagues'].get(lg)
        if not b or not isinstance(b.get('games'), list):
            continue
        have = {str(g.get('id')) for g in b['games'] if not g.get('early')}
        new = [dict(g, early=True, best=False) for g in games if str(g['id']) not in have and g.get('date') in [str(x) for x in days]
               and all(g.get(k) not in (None, '') for k in ('date', 'away', 'home', 'pick', 'win'))]
        b['games'] = [g for g in b['games'] if not g.get('early')] + new
        if new:
            log(f'{lg}: {len(new)} early picks')


# ================= run =================
step('history', history)
for name, fn in (('NFL picks', pk_nfl), ('NBA picks', pk_nba), ('CFB picks', pk_cfb), ('MLB picks', pk_mlb), ('CBB', cbb)):
    step(name, fn)
existing = read_json('picks.json') or {'leagues': {}}
for lg in ('nfl', 'cfb', 'nba', 'cbb', 'mlb'):  # a failed league keeps what's published
    if lg not in picks:
        picks[lg] = existing['leagues'].get(lg, {'sheet': '', 'url': '', 'games': []})
    for g in picks[lg].get('games', []):
        if not all(g.get(k) not in (None, '') for k in ('date', 'away', 'home', 'pick', 'win')):
            problems.append(f'{lg}: a game is missing date/away/home/pick/win ({g.get("away")} @ {g.get("home")}) — kept published picks')
            picks[lg] = existing['leagues'].get(lg, picks[lg])
            break
new_picks = {'updated': stamp(), 'leagues': {k: picks[k] for k in ('nfl', 'cfb', 'nba', 'cbb', 'mlb')}}
# NHL (Dec 5 2026): built entirely on GitHub by the "NHL Model" workflow -> data/nhl/block.json
nhl = read_json(os.path.join('nhl', 'block.json'))
if nhl and isinstance(nhl.get('games'), list):
    new_picks['leagues']['nhl'] = {k: nhl[k] for k in ('sheet', 'url', 'games')}
elif existing['leagues'].get('nhl'):
    new_picks['leagues']['nhl'] = existing['leagues']['nhl']
# College baseball (Dec 24 2026): "College Baseball Model" workflow -> data/cbase/block.json
cbase = read_json(os.path.join('cbase', 'block.json'))
if cbase and isinstance(cbase.get('games'), list):
    new_picks['leagues']['cbase'] = {k: cbase[k] for k in ('sheet', 'url', 'games')}
elif existing['leagues'].get('cbase'):
    new_picks['leagues']['cbase'] = existing['leagues']['cbase']
# Premier League + MLS (Dec 16 2026): built on GitHub by the "Soccer Models" workflow -> data/soccer/<lg>/block.json
for _lg in ('epl', 'mls'):
    _b = read_json(os.path.join('soccer', _lg, 'block.json'))
    if _b and isinstance(_b.get('games'), list):
        new_picks['leagues'][_lg] = {k: _b[k] for k in ('sheet', 'url', 'games')}
    elif existing['leagues'].get(_lg):
        new_picks['leagues'][_lg] = existing['leagues'][_lg]

step('early picks', add_early)

if SHADOW:  # side-by-side report against what the Claude task published
    for lg in new_picks['leagues']:
        a, b = existing['leagues'].get(lg, {}), new_picks['leagues'][lg]
        ka = {(g.get('id') or (g['date'], g['away'], g['home'])): g for g in a.get('games', [])}
        kb = {(g.get('id') or (g['date'], g['away'], g['home'])): g for g in b.get('games', [])}
        same = sum(1 for k in ka if k in kb and ka[k] == kb[k])
        log(f'[compare] {lg}: published {len(ka)} games / built {len(kb)}; identical {same}; sheet {"same" if a.get("sheet") == b.get("sheet") else repr(a.get("sheet")) + " vs " + repr(b.get("sheet"))}')
        for k in list(ka)[:40]:
            if k in kb and ka[k] != kb[k]:
                diff = {f: (ka[k].get(f), kb[k].get(f)) for f in set(ka[k]) | set(kb[k]) if ka[k].get(f) != kb[k].get(f)}
                log(f'   differs {k}: ' + json.dumps(diff, ensure_ascii=False)[:400])
        for k in [k for k in ka if k not in kb][:5]:
            log(f'   only published: {k}')
        for k in [k for k in kb if k not in ka][:5]:
            log(f'   only built: {k}')

step('NFL ranks', nfl_ranks)
step('NBA ranks', nba_ranks)
step('CFB ranks', cfb_ranks)


# ================= STEP 3: market layer (Dec 12 2026) =================
# Every graded game says the market's win % beats the models' (data/model_eval.json). Each pick's win % is now the
# market's no-vig % moved toward the model by the league's fitted weight, and ★ marks only a model-vs-line gap that
# has paid at the pick-time number. The model's own % (pm) and old ★ (bestOld) stay in the file.
# Dec 18 2026 (the owner's weakness review #1): the model's win % adds nothing over the market, but its picks beat the
# closing line (college hoops 427-323, z 3.8). The ★ now follows the line-move signal: the pre-registered night-before
# alert (data/cbb/clv_eve/picks_<date>.csv, rule eve_g3 = model 3+ pts off the night-before number, locked Dec 12,
# graded at that number in data/situations.json).
# Dec 23 2026 (the owner): no ★ until that log clears the shared bar (150+ graded, 95% confidence: market_layer.clears_bar).
# It was 68-70 when this shipped. Picks are still logged and graded every night, so the pre-registered test carries on.
EVE_MIN = 3.0
def eve_record():
    import csv as _csv, glob as _glob
    w = l = 0
    for f in _glob.glob(os.path.join(DATA, 'cbb', 'clv_eve', 'results_*.csv')):
        for r in _csv.DictReader(open(f, encoding='utf-8')):
            try:
                if float(r.get('model_edge') or 'nan') >= EVE_MIN:
                    w += r.get('side_result') == '✓'; l += r.get('side_result') == '✗'
            except ValueError:
                pass
    return w, l

def line_alerts(games):
    import csv as _csv
    w, l = eve_record()
    if not ML.clears_bar(w, l):
        log(f'line alerts: no ★ (night-before rule is {w}-{l}; needs {ML.STAR_MIN_N}+ graded and 95% confidence)')
        return
    by = {}
    for g in games:
        d = str(g.get('date') or '')[:10]
        if d and d not in by:
            f = os.path.join(DATA, 'cbb', 'clv_eve', f'picks_{d}.csv')
            by[d] = {r['game_key']: r for r in _csv.DictReader(open(f))} if os.path.exists(f) else {}
    n = 0
    for g in games:
        r = by.get(str(g.get('date') or '')[:10], {}).get(str(g.get('id') or ''))
        if not r: continue
        try: edge, sp = float(r.get('model_edge') or 'nan'), float(r.get('side_spread_at_pick') or 'nan')
        except ValueError: continue
        if not (edge >= EVE_MIN) or sp != sp: continue
        side = f"{r['side']} {'PK' if sp == 0 else ('+' if sp > 0 else '') + format(sp, 'g')}"
        g['best'] = True
        g['value'] = {'side': side, 'gap': round(edge, 1), 'status': 'proven', 'min': EVE_MIN, 'kind': 'alert',
                      'at': r.get('captured_at_ct', ''), 'rule': 'eve_g3'}
        n += 1
    log(f'line alerts: {n} college hoops ★ from the night-before log')

def market_layer():
    if not SHADOW:
        run(sys.executable, '-I', os.path.join(REPO, 'scripts', 'model_eval.py'), REPO)
    ev = ML.load_eval(DATA)
    vlog = read_json('value_log.json') or {}
    n0 = len(vlog)
    for lg, block in new_picks['leagues'].items():
        ML.apply(lg, block.get('games', []), ev)
        if lg == 'cbb':
            line_alerts(block.get('games', []))
        fl = ML.follow(lg, block.get('games', []))
        if fl:
            log(f'{lg}: {fl} picks follow the Vegas favorite')
        for g in block.get('games', []):
            if g.get('early') and (g.get('value') or {}).get('kind') != 'alert':      # the college line alert is made for the night-before number
                g['best'] = False; g.pop('value', None)
        ML.log_values(vlog, lg, [g for g in block.get('games', []) if not g.get('early')], TODAY.isoformat(), stamp())
    stars = sum(g.get('best', False) for b in new_picks['leagues'].values() for g in b.get('games', []))
    log(f'market layer: weights {json.dumps({k: v.get("w_use") for k, v in ev.get("leagues", {}).items()})}; '
        f'rules {json.dumps(ev.get("rules", {}))}; {stars} value ★ on the board, {len(vlog) - n0} newly logged')
    if len(vlog) != n0:
        emit('value_log.json', vlog, lambda o, n: o == n)


step('market layer', market_layer)
emit('picks.json', new_picks, lambda o, n: o.get('leagues') == n['leagues'])

log('\nUPDATED: ' + (', '.join(written) or 'nothing'))
for n in notes:
    log(n)
if problems:
    log('PROBLEMS:\n  ' + '\n  '.join(problems))
    sys.exit(1)
