"""NBA daily model on GitHub Actions (built Dec 4, 2026 to replace the Claude scheduled task
"Daily NBA Model Briefing" once its shadow runs match).

usage: python3 -I scripts/nba_daily.py <repo dir> <hoopr-nba-data dir> [--shadow] [--run am|pm|late|eve]

  1. model scripts from Drive ("scripts v2"), every file listed in MANIFEST.sha256 checked
  2. build_data.py on the hoopR NBA data (sparse clone made by the workflow)
  3. ESPN scoreboard (today + yesterday) and injuries straight from ESPN's API;
     the newest official NBA injury report PDF for today (read with pdfplumber)
  4. predict.py, exactly as the Claude task runs it
  5. formula total (the Nov 11, 2026 league-average formula, Step 4b of the Claude task)
  6. shadow: compare with the Claude run's "<SEASON> NBA Picks (<Mon DD>)" sheet and write nothing
     live:   write data/nba/picks/<date>[_early].csv, power/<date>[_early].csv, clv/picks_<date>[_early].csv
  7. live, every run (went live Dec 5, 2026, replacing the Claude task): grade every past slate in the
     last 5 days with no Results yet (repo picks, or the Claude task's Drive sheets for Dec 5 and earlier)
     -> data/nba/results/<date>.csv; grade line-movement logs against hoopR-nba-raw closing lines
     -> data/nba/clv/results_<tag>.csv; season ledger data/nba/record.json (seeded from the Claude
     task's last "NBA Record" ledger in Drive); upsert graded games into the Season Tracker Log;
Statistical model only - not betting advice.
"""
import sys, os, io, csv, json, time, hashlib, subprocess, tempfile, urllib.request
from datetime import datetime, timedelta
from zoneinfo import ZoneInfo
from google.oauth2 import service_account
from google.auth.transport.requests import AuthorizedSession
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__))); import logcells      # Season Tracker numbers go in as numbers, not text

REPO = os.path.abspath(sys.argv[1])
HOOPR = os.path.abspath(sys.argv[2])
SHADOW = '--shadow' in sys.argv
CT, ET = ZoneInfo('America/Chicago'), ZoneInfo('America/New_York')
NOW = datetime.now(CT)
RUN = sys.argv[sys.argv.index('--run') + 1] if '--run' in sys.argv else ('am' if NOW.hour < 12 else 'eve' if NOW.hour >= 20 else 'late' if NOW.hour >= 17 else 'pm')
# 'eve' (Jan 1 2027, the owner): 9:07 PM CT, TOMORROW's games against tonight's line -> data/nba/eve/<date>.csv. The site shows them as early
# picks until the real ones replace them. Never graded as picks; the line test is data/nba/clv_eve/. The 10 AM run refreshes the evening games.
TODAY = NOW.date() + timedelta(days=1 if RUN == 'eve' else 0)      # the day being priced
Y1 = TODAY - timedelta(days=1)
# 'late' (Dec 12 2026, 5:47 PM CT): re-prices tonight's games that haven't tipped with the newest injury news and official
# report (data/nba/late/<date>.json). Since Jan 1 2027 (the owner) that run also LOCKS the graded picks for games that haven't tipped; the 3 PM
# version is kept in data/nba/three_pm/. A news-triggered re-price (--force) is still display only.
SEASON = TODAY.year + 1 if TODAY.month >= 8 else TODAY.year
LABEL = f'{SEASON - 1}-{str(SEASON)[2:]}'
SUFFIX = ' early' if RUN == 'am' else ''
OUT = os.path.join(REPO, 'data', 'nba')
TMP = tempfile.mkdtemp(prefix='nba_')
SB = 'https://site.api.espn.com/apis/site/v2/sports/basketball/nba'
SCRIPTS_FOLDER, DAILY_PICKS = '1HYvK2owChhx_1RRxmdKQy1dLAnM58Tod', '1Y8OVacj2Le5uI5PbAOWrpRFp-BiEF5-V'
CLV_FOLDER, TRACKER = '1nNgr2Cusif40YnDW7oR8pHVtMjeJGwC0', '1EZUyTMkSO98ZEse6VXqXLCoAlNa8GXXiZ48s-j_aGao'
problems, notes, warnings = [], [], []   # problems fail the run; warnings only go in the phone summary

S = AuthorizedSession(service_account.Credentials.from_service_account_info(
    json.loads(os.environ['GOOGLE_SA_JSON']), scopes=['https://www.googleapis.com/auth/drive.readonly',
                                                      'https://www.googleapis.com/auth/spreadsheets']))
# Dec 27 2026: retry short Google outages (a 503 on the season tracker failed a publish run)
from requests.adapters import HTTPAdapter
from urllib3.util.retry import Retry
S.mount('https://', HTTPAdapter(max_retries=Retry(total=5, backoff_factor=2, status_forcelist=[429, 500, 502, 503, 504], allowed_methods=['GET'], raise_on_status=False)))
DRIVE = 'https://www.googleapis.com/drive/v3/files'


# automatic run: GitHub's schedule, or the Dashboard Clock (it starts jobs as github-actions[bot]); a run started by hand always runs
AUTO_RUN = os.environ.get('GITHUB_EVENT_NAME') == 'schedule' or (os.environ.get('GITHUB_EVENT_NAME') == 'workflow_dispatch' and os.environ.get('GITHUB_ACTOR') == 'github-actions[bot]')
FORCE = '--force' in sys.argv   # Dec 13 2026: news-triggered late re-price (scripts/nba_news_trigger.py) re-runs even if today's late file exists

def log(*a):
    print(*a, flush=True)


def get(url, tries=3, binary=False):
    for i in range(tries):
        try:
            req = urllib.request.Request(url, headers={'User-Agent': 'Mozilla/5.0 (nba model)'})
            with urllib.request.urlopen(req, timeout=60) as r:
                b = r.read()
                return b if binary else json.loads(b)
        except Exception as e:
            if getattr(e, 'code', None) in (403, 404):
                return None
            if i == tries - 1:
                raise
            time.sleep(3 * (i + 1))


def ls(folder):
    out, tok = [], None
    while True:
        p = {'q': f"'{folder}' in parents and trashed=false", 'pageSize': 1000,
             'fields': 'nextPageToken,files(id,name,mimeType,createdTime,modifiedTime,size,webViewLink)'}
        if tok:
            p['pageToken'] = tok
        r = S.get(DRIVE, params=p); r.raise_for_status(); j = r.json()
        out += j.get('files', []); tok = j.get('nextPageToken')
        if not tok:
            return out


def newest(files, name):
    c = [f for f in files if f['name'] == name]
    return max(c, key=lambda f: f.get('modifiedTime') or f['createdTime']) if c else None


def dl(f):
    r = S.get(f"{DRIVE}/{f['id']}", params={'alt': 'media'}); r.raise_for_status()
    if f.get('size') and int(f['size']) != len(r.content):
        raise RuntimeError(f"{f['name']}: got {len(r.content)} bytes, Drive says {f['size']}")
    return r.content


def sheet_rows(fid):
    r = S.get(f'https://sheets.googleapis.com/v4/spreadsheets/{fid}/values/A1:AZ'); r.raise_for_status()
    v = r.json().get('values', [])
    return [dict(zip(v[0], row + [''] * (len(v[0]) - len(row)))) for row in v[1:]] if v else []


def run(*cmd):
    log('$', ' '.join(str(c) for c in cmd))
    r = subprocess.run([str(c) for c in cmd], capture_output=True, text=True)
    tail = '\n'.join((r.stdout + r.stderr).strip().splitlines()[-12:])
    log(tail)
    if r.returncode:
        raise RuntimeError(f'{os.path.basename(str(cmd[2]))} failed: {tail[-400:]}')
    return r.stdout


def num(v):
    try:
        v = str(v).strip().replace('%', '').replace('+', '')
        return None if v in ('', '—', 'nan', 'None') else float(v)
    except ValueError:
        return None


# ---------- 1. scripts ----------
def scripts():
    d = os.path.join(TMP, 'scripts'); os.makedirs(d)
    files = ls(SCRIPTS_FOLDER)
    man = newest(files, 'MANIFEST.sha256')
    if not man:
        raise RuntimeError('MANIFEST.sha256 missing from scripts v2')
    mtxt = dl(man).decode()
    open(os.path.join(d, 'MANIFEST.sha256'), 'w').write(mtxt)
    names = [l.split()[-1].lstrip('*') for l in mtxt.splitlines() if l.strip()]
    for n in names:
        f = newest(files, n)
        if not f:
            raise RuntimeError(f'{n} is in MANIFEST.sha256 but not in scripts v2')
        open(os.path.join(d, n), 'wb').write(dl(f))
    bad = []
    for l in mtxt.splitlines():
        if l.strip():
            h, n = l.split()[0], l.split()[-1].lstrip('*')
            if hashlib.sha256(open(os.path.join(d, n), 'rb').read()).hexdigest() != h:
                bad.append(n)
    if bad:
        raise RuntimeError('checksum mismatch: ' + ', '.join(bad))
    log(f'scripts: {len(names)} files, all match MANIFEST.sha256')
    return d


# ---------- 3. live feeds ----------
def official_report(data):
    """Newest official injury report for today. URLs are predictable (every 15 min, Eastern time)."""
    t = datetime.now(ET).replace(second=0, microsecond=0)
    t -= timedelta(minutes=t.minute % 15)
    for _ in range(4 * 14):
        if t.date() != NOW.astimezone(ET).date():      # the evening reports already list tomorrow's games
            break
        url = f"https://ak-static.cms.nba.com/referee/injury/Injury-Report_{t:%Y-%m-%d}_{t:%I}_{t:%M}{t:%p}.pdf"
        b = get(url, binary=True)
        if b and b[:4] == b'%PDF':
            pdf = os.path.join(data, 'official_inj.pdf'); open(pdf, 'wb').write(b)
            log('official report:', url.rsplit('/', 1)[1])
            return pdf, url
        t -= timedelta(minutes=15)
    return None, None


def pdf_to_md(pdf, md):
    """Pipe-table lines in the shape official_injury.py reads (same shape as Firecrawl's PDF markdown)."""
    import pdfplumber
    head = ['Game Date', 'Game Time', 'Matchup', 'Team', 'Player Name', 'Current Status', 'Reason']
    out, cols = [], None
    with pdfplumber.open(pdf) as doc:
        for pg in doc.pages:
            lines = {}
            for w in pg.extract_words(x_tolerance=1):
                lines.setdefault(round(w['top'] / 3), []).append(w)
            for k in sorted(lines):
                ws = sorted(lines[k], key=lambda w: w['x0'])
                if ' '.join(w['text'] for w in ws).startswith('Game Date'):
                    xs = []
                    for h in head:
                        c = [w for w in ws if w['text'] == h.split()[0] and all(w['x0'] > x + 1 for x in xs)]
                        xs.append(c[0]['x0'] if c else (xs[-1] + 1 if xs else 0))
                    cols = xs
                    continue
                if not cols:
                    continue
                cells = [''] * len(cols)
                for w in ws:
                    i = max([j for j in range(len(cols)) if w['x0'] >= cols[j] - 3] or [0])
                    cells[i] = (cells[i] + ' ' + w['text']).strip()
                if any(cells):
                    out.append('| ' + ' | '.join(cells) + ' |')
    open(md, 'w').write('\n'.join(out) + '\n')
    return len(out)


# ---------- 5. formula total (Step 4b, revised Nov 11, 2026) ----------
def formula_totals(games, yday_csv):
    import pandas as pd
    def season(y):
        f = os.path.join(HOOPR, 'nba', 'schedules', 'parquet', f'nba_schedule_{y}.parquet')
        if not os.path.exists(f):
            return pd.DataFrame(columns=['game_id', 'home', 'away', 'hs', 'as_'])
        s = pd.read_parquet(f, columns=['game_id', 'season_type', 'status_type_completed', 'home_abbreviation',
                                        'away_abbreviation', 'home_score', 'away_score', 'game_date'])
        s = s[(s.status_type_completed == True) & (s.season_type != 1)]
        s = s[pd.to_datetime(s.game_date).dt.date < TODAY]
        return pd.DataFrame({'game_id': s.game_id.astype(str), 'home': s.home_abbreviation, 'away': s.away_abbreviation,
                             'hs': s.home_score.astype(float), 'as_': s.away_score.astype(float)})
    cur, last = season(SEASON), season(SEASON - 1)
    if yday_csv and os.path.exists(yday_csv):    # the repo lags a day: add last night's finals
        y = pd.read_csv(yday_csv, dtype={'game_id': str})
        y = y[(y.status == 'STATUS_FINAL') & ~y.game_id.isin(cur.game_id)]
        cur = pd.concat([cur, pd.DataFrame({'game_id': y.game_id, 'home': y.home, 'away': y.away,
                                            'hs': y.home_score.astype(float), 'as_': y.away_score.astype(float)})])
    def team_stats(g):
        t = pd.concat([pd.DataFrame({'t': g.home, 'pf': g.hs, 'pa': g.as_}), pd.DataFrame({'t': g.away, 'pf': g.as_, 'pa': g.hs})])
        return t.groupby('t').agg(pf=('pf', 'mean'), pa=('pa', 'mean'), n=('pf', 'size')), (t.pf.mean() if len(t) else None), len(t)
    tc, lg_c, N = team_stats(cur)
    tl, lg_l, _ = team_stats(last)
    L = lg_l if not N else (N * lg_c + 50 * lg_l) / (N + 50)
    def eff(team):
        n = int(tc.n[team]) if team in tc.index else 0
        has_l = team in tl.index
        if not n and not has_l:
            return None
        off_c = tc.pf[team] - lg_c if n else 0; def_c = tc.pa[team] - lg_c if n else 0
        off_l = tl.pf[team] - lg_l if has_l else 0; def_l = tl.pa[team] - lg_l if has_l else 0
        if n and has_l:
            return (n * off_c + 8 * off_l) / (n + 8), (n * def_c + 8 * def_l) / (n + 8)
        return (off_c, def_c) if n else (off_l, def_l)
    out = {}
    for gid, away, home in games:
        a, h = eff(away), eff(home)
        if a and h:
            out[gid] = round((L + 0.8 * (h[0] + a[1])) + (L + 0.8 * (a[0] + h[1])), 1)
    log(f'formula totals: league level {L:.1f} ({N} team-games this season)')
    return out


# ---------- 7. grading, CLV, ledger, Season Tracker (live only) ----------
import re
RES_COLS = ['Game ID', 'Date', 'Away', 'Home', 'Pick', 'Win %', 'Vegas %', 'Best Pick', 'Final', 'Result', 'Spread Pick', 'ATS',
            'Formula Total', 'Market Total', 'Actual Total', 'Total Lean', 'O/U Result']
CLV_COLS = ['league', 'season', 'game_key', 'game_date', 'kickoff_ct', 'away', 'home', 'run', 'captured_at_ct', 'line_source', 'model_pick',
            'model_win_pct', 'best_pick', 'side', 'side_spread_at_pick', 'side_ml_at_pick', 'side_novig_at_pick', 'model_edge']
CLV_RES = CLV_COLS + ['close_source', 'side_spread_close', 'side_ml_close', 'side_novig_close', 'clv_pts', 'clv_prob', 'beat_close', 'final', 'side_result']
BANDS = [('50-59', 50, 60), ('60-69', 60, 70), ('70-79', 70, 80), ('80+', 80, 101)]
mdd = lambda d: f"{d:%b} {d.day:02d}"
_drive = {}


def drive(folder):
    if folder not in _drive:
        _drive[folder] = ls(folder)
    return _drive[folder]


def write_csv(path, rows_, cols_):
    os.makedirs(os.path.dirname(path), exist_ok=True)
    with open(path, 'w', newline='') as f:
        w = csv.DictWriter(f, fieldnames=cols_, extrasaction='ignore'); w.writeheader(); w.writerows(rows_)


def novig(a, b):
    a, b = num(a), num(b)
    if a is None or b is None:
        return None
    p = lambda o: -o / (-o + 100) if o < 0 else 100 / (o + 100)
    return p(a) / (p(a) + p(b))


def picks_for(d):
    """All saved picks for slate date d: repo files first, else the Claude task's Drive sheets (Dec 5 and earlier).
    Later files win per Game ID (the afternoon sheet over the early one)."""
    by = {}
    srcs = [os.path.join(OUT, 'picks', f'{d}_early.csv'), os.path.join(OUT, 'picks', f'{d}.csv')]
    if any(os.path.exists(x) for x in srcs):
        for x in srcs:
            if os.path.exists(x):
                for r in csv.DictReader(open(x)):
                    by[r['Game ID']] = r
        return list(by.values())
    names = {f'{LABEL} NBA Picks ({mdd(d)} early)', f'{LABEL} NBA Picks ({mdd(d)})'}
    for f in sorted([f for f in drive(DAILY_PICKS) if f['name'] in names], key=lambda f: f['createdTime']):
        for r in sheet_rows(f['id']):
            if str(r.get('Game ID', '')).strip():
                by[str(r['Game ID']).strip()] = r
    return list(by.values())


def graded_already(d):
    return os.path.exists(os.path.join(OUT, 'results', f'{d}.csv')) or \
        any(f['name'] == f'{LABEL} NBA Results ({mdd(d)})' for f in drive(DAILY_PICKS))


def finals_for(d):
    j = get(f'{SB}/scoreboard?dates={d:%Y%m%d}') or {}
    out, done = {}, True
    for e in j.get('events', []):
        st = (e.get('status') or {}).get('type') or {}
        if (e.get('season') or {}).get('type') == 1:
            continue
        if not st.get('completed'):
            if st.get('name') not in ('STATUS_POSTPONED', 'STATUS_CANCELED'):
                done = False
            continue
        c = (e.get('competitions') or [{}])[0]
        cs = {x.get('homeAway'): x for x in c.get('competitors', [])}
        out[str(e['id'])] = (float(cs['away'].get('score') or 0), float(cs['home'].get('score') or 0),
                             (cs['away'].get('team') or {}).get('abbreviation'), (cs['home'].get('team') or {}).get('abbreviation'))
    return out, done


def oriented(f, away, home):
    """(away score, home score) in the picks file's orientation. Dec 18 audit: ESPN can flip home/away on a
    neutral-site game (NBA Cup final, international games) after the picks are made."""
    a, h = f[0], f[1]
    return (h, a) if len(f) > 2 and (f[2], f[3]) == (home, away) else (a, h)


def grade(picks, F):
    rows = []
    for p in picks:
        f = F.get(str(p['Game ID']))
        if not f:
            continue
        as_, hs = oriented(f, p['Away'], p['Home'])
        win = p['Home'] if hs > as_ else p['Away']
        r = {'Game ID': p['Game ID'], 'Date': p['Date'], 'Away': p['Away'], 'Home': p['Home'], 'Pick': p['Probable Winner'],
             'Win %': p['Win %'], 'Vegas %': p.get('Vegas Win % (pick)', ''), 'Best Pick': p.get('Best Pick', ''),
             'Final': f"{p['Away']} {int(as_)}–{p['Home']} {int(hs)}", 'Result': '✓' if p['Probable Winner'] == win else '✗',
             'Spread Pick': p.get('Spread Pick', ''), 'ATS': '', 'Formula Total': p.get('Formula Total', ''),
             'Market Total': p.get('Market Total', ''), 'Actual Total': int(as_ + hs), 'Total Lean': p.get('Total Lean', ''), 'O/U Result': ''}
        m = re.match(r'^(.*\S)\s+([+-]?\d+(?:\.\d+)?)$', (p.get('Spread Pick') or '').strip())
        if m and m.group(1) in (p['Home'], p['Away']):
            my, op = (hs, as_) if m.group(1) == p['Home'] else (as_, hs)
            dd = my + float(m.group(2)) - op
            r['ATS'] = '✓' if dd > 0 else '✗' if dd < 0 else 'P'
        mt, lean = num(p.get('Market Total')), (p.get('Total Lean') or '')
        if mt is not None and lean in ('Over', 'Under'):
            t = as_ + hs
            r['O/U Result'] = 'P' if t == mt else ('✓' if (t > mt) == (lean == 'Over') else '✗')
        rows.append(r)
    return rows


def empty_ledger():
    z = lambda: {'n': 0, 'beat': 0, 'lost': 0, 'flat': 0, 'sum_clv_pts': 0, 'side': [0, 0]}
    c = z(); c['files'] = []; c['edge2'] = z()
    return {'season': LABEL, 'dates': [], 'all': [0, 0], 'best': [0, 0], 'bands': {b[0]: [0, 0, 0] for b in BANDS}, 'last': {}, 'clv': c}


def load_ledger():
    p = os.path.join(OUT, 'record.json')
    if os.path.exists(p):
        return json.load(open(p))
    c = [f for f in drive(DAILY_PICKS) if f['name'].startswith(f'{LABEL} NBA Record (') and f['name'].endswith(' data.json')]
    if c:
        f = max(c, key=lambda f: f['createdTime'])
        notes.append(f'ledger seeded from Drive "{f["name"]}"')
        return json.loads(dl(f))
    return empty_ledger()


def add_results(L, rows, d):
    if d.isoformat() in L['dates']:
        return
    i = lambda ok: 0 if ok else 1
    la, lb, lbands = [0, 0], [0, 0], {b[0]: [0, 0] for b in BANDS}
    for r in rows:
        ok = r['Result'] == '✓'
        L['all'][i(ok)] += 1; la[i(ok)] += 1
        if r['Best Pick'] == '★':
            L['best'][i(ok)] += 1; lb[i(ok)] += 1
        w = num(r['Win %']) or 0
        for b, lo, hi in BANDS:
            if lo <= w < hi:
                L['bands'][b][i(ok)] += 1; L['bands'][b][2] = round(L['bands'][b][2] + w, 1); lbands[b][i(ok)] += 1
    L['dates'].append(d.isoformat()); L['dates'].sort()
    if d.isoformat() == L['dates'][-1]:
        L['last'] = {'label': mdd(d), 'all': la, 'best': lb, 'bands': lbands}


def tracker_close(gid):
    """Fallback closing spread from the dashboard's own 15-minute line log (data/lines.json): the last home spread
    recorded before tip. Used only when the pickcenter close is missing. Checked Dec 11 2026: pickcenter matched this
    log's last pre-tip line in 14 of 15 NBA and 75 of 92 college games, and where they differ pickcenter catches
    late moves the 15-minute log can miss, so pickcenter stays the primary close."""
    try:
        rec = (json.load(open(os.path.join(REPO, 'data', 'lines.json'))).get('games') or {}).get(f'nba|{gid}')
        tip = datetime.fromisoformat(rec['date'].replace('Z', '+00:00')).timestamp()
        pre = [x for x in rec['s'] if x[1] is not None and x[0] < tip]
        return float(pre[-1][1]) if pre else None
    except Exception:
        return None


def close_line(gid):
    j = get(f'https://raw.githubusercontent.com/sportsdataverse/hoopR-nba-raw/main/nba/json/final/{gid}.json')
    src = 'hoopR-nba-raw pickcenter'
    if not j or not j.get('pickcenter'):
        j = get(f'{SB}/summary?event={gid}'); src = 'ESPN summary pickcenter'
    pc = ((j or {}).get('pickcenter') or [None])[0]
    if not pc:
        return None
    hdr = (((j.get('header') or {}).get('competitions') or [{}])[0].get('competitors') or [])
    home = next((c['team']['abbreviation'] for c in hdr if c.get('homeAway') == 'home'), None)
    away = next((c['team']['abbreviation'] for c in hdr if c.get('homeAway') == 'away'), None)
    det, hs = str(pc.get('details') or ''), None
    if re.match(r'^(EVEN|PK|PICK)', det, re.I):
        hs = 0.0
    else:
        m = re.match(r'^(.*\S)\s+([+-]?\d+(?:\.\d+)?)$', det)
        if m:
            hs = float(m.group(2)) if m.group(1) == home else (-float(m.group(2)) if m.group(1) == away else None)
    if hs is None and pc.get('spread') is not None:
        hs = float(pc['spread'])
    prov = ((pc.get('provider') or {}).get('name')) or 'DraftKings'
    return {'src': f'{src} ({prov})', 'home': home, 'away': away, 'hs': hs, 'hml': (pc.get('homeTeamOdds') or {}).get('moneyLine'),
            'aml': (pc.get('awayTeamOdds') or {}).get('moneyLine')}


def clv_rows(sheet, captured, run_tag):
    out = []
    for p in sheet:
        m = re.match(r'^(.*\S)\s+([+-]?\d+(?:\.\d+)?)$', (p.get('Spread Pick') or '').strip())
        if not m or m.group(1) not in (p['Home'], p['Away']):
            continue
        home = m.group(1) == p['Home']
        hsp = num(p['Home Spread'])
        if hsp is None:
            continue
        n = hsp if home else -hsp
        ml_s, ml_o = (p['Home ML'], p['Away ML']) if home else (p['Away ML'], p['Home ML'])
        nv = novig(ml_s, ml_o)
        ps, po = (float(p['Proj Home']), float(p['Proj Away'])) if home else (float(p['Proj Away']), float(p['Proj Home']))
        out.append({'league': 'NBA', 'season': LABEL, 'game_key': p['Game ID'], 'game_date': p['Date'], 'kickoff_ct': p['Tip (CT)'],
                    'away': p['Away'], 'home': p['Home'], 'run': run_tag, 'captured_at_ct': captured, 'line_source': 'ESPN scoreboard',
                    'model_pick': p['Probable Winner'], 'model_win_pct': p['Win %'], 'best_pick': p['Best Pick'], 'side': m.group(1),
                    'side_spread_at_pick': f'{n:g}', 'side_ml_at_pick': ml_s, 'side_novig_at_pick': '' if nv is None else round(nv * 100, 1),
                    'model_edge': round(ps - po + n, 1)})
    return out


def grade_clv(L, tag, rows, F, key='clv', prefix='NBA CLV Results'):
    res = []
    for r in rows:
        a_sc, h_sc = oriented(F[str(r['game_key'])], r['away'], r['home'])
        x = dict(r)
        home_side = r['side'] == r['home']
        my, op = (h_sc, a_sc) if home_side else (a_sc, h_sc)
        pick_n = float(r['side_spread_at_pick'])
        dd = my + pick_n - op
        x['side_result'] = '✓' if dd > 0 else '✗' if dd < 0 else 'P'
        x['final'] = f"{r['away']} {int(a_sc)}–{r['home']} {int(h_sc)}"
        cl = close_line(r['game_key'])
        if cl and (cl.get('home'), cl.get('away')) == (r['away'], r['home']):   # ESPN flipped home/away after the pick
            cl = dict(cl, hs=None if cl['hs'] is None else -cl['hs'], hml=cl['aml'], aml=cl['hml'], home=cl['away'], away=cl['home'])
        if not (cl and cl.get('hs') is not None):   # no pickcenter close: fall back to the dashboard's line log
            tc = tracker_close(r['game_key'])
            if tc is not None:
                cl = dict(cl or {'hml': None, 'aml': None}, hs=tc, src='dashboard line log (ESPN, last pre-tip)')
        if cl and cl['hs'] is not None:
            sc = cl['hs'] if home_side else -cl['hs']
            ml_s, ml_o = (cl['hml'], cl['aml']) if home_side else (cl['aml'], cl['hml'])
            nvc = novig(ml_s, ml_o)
            clv = round(pick_n - sc, 1)
            x.update({'close_source': cl['src'], 'side_spread_close': f'{sc:g}', 'side_ml_close': ml_s or '',
                      'side_novig_close': '' if nvc is None else round(nvc * 100, 1), 'clv_pts': clv,
                      'clv_prob': '' if nvc is None or r.get('side_novig_at_pick') in ('', None) else round(nvc * 100 - float(r['side_novig_at_pick']), 1),
                      'beat_close': '✓' if clv > 0 else '=' if clv == 0 else '✗'})
        res.append(x)
    title = f'{prefix} ({tag.replace("_", " ")}) data.csv'
    if key not in L:
        z = lambda: {'n': 0, 'beat': 0, 'lost': 0, 'flat': 0, 'sum_clv_pts': 0, 'side': [0, 0]}
        L[key] = dict(z(), files=[], edge2=z())
    if title not in L[key]['files']:
        for x in res:
            if x.get('clv_pts') in (None, ''):
                continue
            for bucket in [L[key]] + ([L[key]['edge2']] if float(x['model_edge']) >= 2 else []):
                bucket['n'] += 1
                bucket['beat' if x['beat_close'] == '✓' else 'lost' if x['beat_close'] == '✗' else 'flat'] += 1
                bucket['sum_clv_pts'] = round(bucket['sum_clv_pts'] + float(x['clv_pts']), 1)
                if x['side_result'] in ('✓', '✗'):
                    bucket['side'][0 if x['side_result'] == '✓' else 1] += 1
        L[key]['files'].append(title)
    return res


def clv_line(c):
    bl = c['beat'] + c['lost']
    if not c.get('n') or not bl:
        return 'CLV tracker: nothing graded yet'
    v = 'too early to read' if c['n'] < 300 else ('possible edge — worth a closer look' if c['sum_clv_pts'] / c['n'] > 0.5 and c['beat'] / bl >= .55 else 'no edge showing')
    return f"CLV: {c['n']} graded · beat close {100 * c['beat'] / bl:.0f}% · avg {c['sum_clv_pts'] / c['n']:+.2f} pts · at our number {c['side'][0]}–{c['side'][1]} · {v}"


KEY_RE = re.compile(r'^[A-Z]{2,6}\|\S+$')


def tracker_upsert(results_by_day, clv_rows_):
    """Same rules as the Season Tracker Sync task: new key -> new row written to an exact A:V range,
    existing key -> fill blank cells only, never overwrite."""
    base = f'https://sheets.googleapis.com/v4/spreadsheets/{TRACKER}'
    rows = {}
    for d, rs in results_by_day.items():
        src = f'{LABEL} NBA Results ({mdd(d)})'
        for r in rs:
            k = 'NBA|' + str(r['Game ID'])
            rows[k] = [k, 'NBA', LABEL, r['Date'], r['Away'], r['Home'], r['Pick'], r['Win %'], r['Vegas %'], r['Best Pick'], r['Final'],
                       r['Result'], r['Spread Pick'], r['ATS'], r['Formula Total'], r['Market Total'], r['Actual Total'], r['Total Lean'],
                       r['O/U Result'], '', '', src]
    clv = {'NBA|' + str(x['game_key']): (x.get('clv_pts', ''), x.get('beat_close', '')) for x in clv_rows_}
    if not rows and not clv:
        return 0, 0
    r = S.get(f'{base}/values/Log!A1:W'); r.raise_for_status()
    log_rows = r.json().get('values', [])
    keys = [row[0] for row in log_rows if row and str(row[0]).strip()]
    dupes = sorted({k for k in keys if keys.count(k) > 1})
    if dupes:
        raise RuntimeError(f'Season Tracker Log has {len(dupes)} duplicate key(s), e.g. {dupes[0]} — not writing')
    if any(len(row) > 1 and not str(row[0]).strip() and KEY_RE.match(str(row[1]).strip()) for row in log_rows):
        raise RuntimeError('Season Tracker Log has rows shifted one column right — the Sync task repairs those; not writing until then')
    where = {row[0]: i + 1 for i, row in enumerate(log_rows) if row and str(row[0]).strip()}
    appends, updates = [], []
    for k, v in rows.items():
        if k in clv:
            v[19], v[20] = clv[k]
        if k not in where:
            appends.append([str(x) for x in v]); continue
        cur = log_rows[where[k] - 1] + [''] * 22
        for ci, val in enumerate(v):
            if str(cur[ci]).strip() == '' and str(val).strip() != '':
                updates.append({'range': f'Log!{chr(65 + ci)}{where[k]}', 'values': [[str(val)]]})
    for k, (c, b) in clv.items():
        if k in where and k not in rows:
            cur = log_rows[where[k] - 1] + [''] * 22
            for ci, val in ((19, c), (20, b)):
                if str(cur[ci]).strip() == '' and str(val).strip() != '':
                    updates.append({'range': f'Log!{chr(65 + ci)}{where[k]}', 'values': [[str(val)]]})
    if appends:
        first = len(log_rows) + 1; last = first + len(appends) - 1
        r = S.get(base, params={'fields': 'sheets.properties'}); r.raise_for_status()
        tab = next(x['properties'] for x in r.json()['sheets'] if x['properties']['title'] == 'Log')
        short = last - tab['gridProperties']['rowCount']
        if short > 0:
            S.post(f'{base}:batchUpdate', json={'requests': [{'appendDimension': {'sheetId': tab['sheetId'], 'dimension': 'ROWS', 'length': short}}]}).raise_for_status()
        r = S.get(f'{base}/values/Log!A{first}:W{last}'); r.raise_for_status()
        if r.json().get('values'):
            raise RuntimeError(f'Season Tracker rows {first}–{last} are not empty — not writing over them')
        S.put(f'{base}/values/Log!A{first}:V{last}', params={'valueInputOption': 'RAW'}, json={'values': logcells.rows(appends)}).raise_for_status()
    if updates:
        S.post(f'{base}/values:batchUpdate', json={'valueInputOption': 'RAW', 'data': logcells.data(updates)}).raise_for_status()
    return len(appends), len(updates)


def grade_all():
    """Every live run: grade finished slates (last 5 days), grade CLV logs, update ledger + Season Tracker."""
    L = load_ledger()
    graded, clv_done = {}, []
    finals = {}
    for k in range(1, 6):
        d = TODAY - timedelta(days=k)
        if d.isoformat() in L['dates'] or graded_already(d):
            continue
        picks = picks_for(d)
        if not picks:
            continue
        F, done = finals_for(d); finals[d] = F
        g = grade(picks, F)
        if not g or not done:
            notes.append(f'{d}: not all games final yet — grading later'); continue
        write_csv(os.path.join(OUT, 'results', f'{d}.csv'), g, RES_COLS)
        add_results(L, g, d); graded[d] = g
        log(f'graded {d}: {sum(r["Result"] == "✓" for r in g)}-{sum(r["Result"] == "✗" for r in g)}')
    # CLV logs: repo first, then the Claude task's Drive files (Dec 5 and earlier)
    for k in range(1, 6):
        d = TODAY - timedelta(days=k)
        for tag in (f'{d}_early', f'{d}'):
            if os.path.exists(os.path.join(OUT, 'clv', f'results_{tag}.csv')):
                continue
            title = tag.replace('_', ' ')
            if any(f['name'] == f'NBA CLV Results ({title}) data.csv' for f in drive(CLV_FOLDER)):
                continue
            p = os.path.join(OUT, 'clv', f'picks_{tag}.csv')
            if os.path.exists(p):
                rows = list(csv.DictReader(open(p)))
            else:
                f = newest(drive(CLV_FOLDER), f'NBA CLV Picks ({title}) data.csv')
                if not f:
                    continue
                rows = list(csv.DictReader(io.StringIO(dl(f).decode('utf-8-sig'))))
            if not rows:
                continue
            if d not in finals:
                finals[d] = finals_for(d)[0]
            if not all(str(r['game_key']) in finals[d] for r in rows):
                continue
            res = grade_clv(L, tag, rows, finals[d])
            write_csv(os.path.join(OUT, 'clv', f'results_{tag}.csv'), res, CLV_RES)
            clv_done += res
            log(f'CLV graded {tag}: {len(res)} rows')
    # Morning-line log (Dec 12 2026): every game priced at ~10 AM against the morning line, graded the same way into its
    # own ledger (record.json "clv_am"). Lines have most of a day to move, so this is the cleaner test of the model.
    for k in range(1, 6):
        d = TODAY - timedelta(days=k)
        p = os.path.join(OUT, 'clv_am', f'picks_{d}.csv')
        if not os.path.exists(p) or os.path.exists(os.path.join(OUT, 'clv_am', f'results_{d}.csv')):
            continue
        rows = list(csv.DictReader(open(p)))
        if d not in finals:
            finals[d] = finals_for(d)[0]
        if not rows or not all(str(r['game_key']) in finals[d] for r in rows):
            continue
        res = grade_clv(L, str(d), rows, finals[d], key='clv_am', prefix='NBA AM CLV Results')
        write_csv(os.path.join(OUT, 'clv_am', f'results_{d}.csv'), res, CLV_RES)
        log(f'morning-line CLV graded {d}: {len(res)} rows')
    for k in range(1, 6):      # night-before line test (Jan 1 2027), graded the same way in its own ledger
        d = TODAY - timedelta(days=k)
        p = os.path.join(OUT, 'clv_eve', f'picks_{d}.csv')
        if not os.path.exists(p) or os.path.exists(os.path.join(OUT, 'clv_eve', f'results_{d}.csv')):
            continue
        rows = list(csv.DictReader(open(p)))
        if d not in finals:
            finals[d] = finals_for(d)[0]
        if not rows or not all(str(r['game_key']) in finals[d] for r in rows):
            continue
        res = grade_clv(L, str(d), rows, finals[d], key='clv_eve', prefix='NBA Night-before CLV Results')
        write_csv(os.path.join(OUT, 'clv_eve', f'results_{d}.csv'), res, CLV_RES)
        log(f'night-before CLV graded {d}: {len(res)} rows')
    os.makedirs(OUT, exist_ok=True)
    json.dump(L, open(os.path.join(OUT, 'record.json'), 'w'), ensure_ascii=False, indent=1)
    try:
        a, u = tracker_upsert(graded, clv_done)
        log(f'Season Tracker: {a} rows added, {u} cells filled')
    except Exception as e:
        warnings.append(f'Season Tracker not updated: {e}')
    return L


def save_eve(sheet):
    """Early picks: games with a Vegas price only. Shown on the site until the real pick is saved; never graded as a pick."""
    rows = [s for s in sheet if num(s['Vegas Win % (pick)']) is not None]
    log(f'early picks for {TODAY}: {len(rows)} of {len(sheet)} games have a line: ' + ', '.join(f"{s['Away']}@{s['Home']} {s['Probable Winner']} {s['Win %']}%" for s in rows))
    if SHADOW or not rows:
        return
    p = os.path.join(OUT, 'eve', f'{TODAY}.csv')
    new = {str(s['Game ID']) for s in rows}
    old = [r for r in csv.DictReader(open(p)) if r['Game ID'] not in new] if os.path.exists(p) else []
    write_csv(p, old + rows, list(rows[0].keys()))


def lock_late(sheet, now=None):
    """Jan 1 2027 (the owner): the 5:47 PM price is the graded pick for every game that hasn't tipped and has a Vegas price.
    Replaces those rows in data/nba/picks/<date>.csv and the line log data/nba/clv/picks_<date>.csv. -> the game ids locked."""
    import shutil
    now = now or datetime.now(CT); pf, cf = os.path.join(OUT, 'picks', f'{TODAY}.csv'), os.path.join(OUT, 'clv', f'picks_{TODAY}.csv')
    if not os.path.exists(pf):
        return []
    old = list(csv.DictReader(open(pf))); ids = {r['Game ID'] for r in old}
    tip = lambda s: datetime.strptime(f"{s['Date']} {s['Tip (CT)']}", '%Y-%m-%d %I:%M %p').replace(tzinfo=CT)
    new = {str(s['Game ID']): s for s in sheet if str(s['Game ID']) in ids and num(s['Vegas Win % (pick)']) is not None and tip(s) > now}
    if not new:
        return []
    keep = os.path.join(OUT, 'three_pm', f'{TODAY}.csv'); os.makedirs(os.path.dirname(keep), exist_ok=True)
    if not os.path.exists(keep):
        shutil.copy(pf, keep)
    write_csv(pf, [new.get(r['Game ID'], r) for r in old], list(old[0].keys()))
    if os.path.exists(cf):
        c = {str(x['game_key']): x for x in clv_rows(list(new.values()), now.strftime('%Y-%m-%d %H:%M'), 'late')}
        write_csv(cf, [c.get(str(x['game_key']), x) for x in csv.DictReader(open(cf))], CLV_COLS)
    return sorted(new)


def late_update(sheet, path):
    """What changed since the saved picks (late scratches, the newest official report). The 5:47 PM run then locks it in, see lock_late."""
    old = {r['Game ID']: r for r in picks_for(TODAY) or []}
    games, flips = {}, []
    for s in sheet:
        o = old.get(str(s['Game ID']))
        win, was = float(s['Win %']), None
        if o:
            ow = float(o['Win %'])
            was = {'winner': o['Probable Winner'], 'win': ow}
            same = o['Probable Winner'] == s['Probable Winner']
            moved = win - ow if same else win - (100 - ow)   # change in the 3 PM pick's chance, from its side
            if not same:
                flips.append(f"{s['Away']} @ {s['Home']}: now {s['Probable Winner']} {win:.0f}% (3 PM: {o['Probable Winner']} {ow:.0f}%)")
        games[str(s['Game ID'])] = {'winner': s['Probable Winner'], 'win': win, 'proj': [s['Proj Away'], s['Proj Home']],
                                    'spread_pick': s['Spread Pick'], 'why': s['Why'], 'was': was,
                                    'moved': None if not o else round(moved, 1)}
    upd = NOW.strftime('%Y-%m-%d %H:%M')
    if SHADOW:
        return log(f'[late] {len(games)} games re-priced; flips: {flips or "none"}')
    os.makedirs(os.path.dirname(path), exist_ok=True)
    locked = [] if FORCE else lock_late(sheet)
    for k in games:
        games[k]['locked'] = k in locked
    json.dump({'date': str(TODAY), 'updated': upd, 'by': 'news' if FORCE else 'clock', 'notes': notes, 'games': games}, open(path, 'w'), indent=1)
    big = [g for g in games.values() if g['moved'] is not None and abs(g['moved']) >= 5]
    log(f'late update: {len(locked)} picks locked, {len(games)} games re-priced, {len(big)} moved 5+ pts, {len(flips)} flipped')


def main():
    log(f'NBA model {LABEL} {TODAY} run={RUN} mode={"shadow" if SHADOW else "live"}')
    if not (TODAY.month >= 10 or TODAY.month <= 6):
        return log('offseason')
    late_path = os.path.join(OUT, 'late', f'{TODAY}.json')
    if RUN == 'late' and AUTO_RUN and not FORCE and os.path.exists(late_path) and \
            (json.load(open(late_path)).get('by') != 'news'):   # a news re-price earlier tonight doesn't cancel the 5:47 PM run
        return log('late update already saved - nothing to do')
    if RUN != 'late' and not SHADOW and AUTO_RUN and \
            os.path.exists(os.path.join(OUT, 'picks', f'{TODAY}{SUFFIX.replace(" ", "_")}.csv')):
        return log('picks for this run already saved - nothing to do')
    data, out = os.path.join(TMP, 'data'), os.path.join(TMP, 'out')
    os.makedirs(data); os.makedirs(out)
    L = None
    if not SHADOW and RUN not in ('late', 'eve'):
        try:
            L = grade_all()
        except Exception as e:
            problems.append(f'grading failed: {e}')

    # ESPN first: no slate, no work
    for d, name in ((TODAY, 'sb_today.json'), (Y1, 'sb_yday.json')):
        j = get(f'{SB}/scoreboard?dates={d:%Y%m%d}')
        if j is None:
            raise RuntimeError(f'ESPN scoreboard {d} unreachable')
        json.dump(j, open(os.path.join(data, name), 'w'))
    # scoreboard.py crashes on a day with no games (Dec 9 2026 was an off night), so only run it on real slates
    def has_games(name): return bool(json.load(open(os.path.join(data, name))).get('events'))
    if not has_games('sb_today.json'):
        return log('no NBA games today - nothing more to do')
    sd = scripts()
    run(sys.executable, '-I', os.path.join(sd, 'scoreboard.py'), os.path.join(data, 'all_today.csv'), os.path.join(data, 'sb_today.json'))
    if has_games('sb_yday.json'):   # yday.csv is optional (formula_totals adds last night's finals when it exists)
        run(sys.executable, '-I', os.path.join(sd, 'scoreboard.py'), os.path.join(data, 'yday.csv'), os.path.join(data, 'sb_yday.json'))
    rows = list(csv.DictReader(open(os.path.join(data, 'all_today.csv'))))
    types = {e['id']: (e.get('season') or {}).get('type') for e in json.load(open(os.path.join(data, 'sb_today.json'))).get('events', [])}
    def in_slate(r):
        if r['status'] != 'STATUS_SCHEDULED' or types.get(r['game_id']) == 1:
            return False
        if RUN == 'eve':
            return True
        h = int(r['tip_ct'][11:13])
        return h < 16 if RUN == 'am' else h >= 16
    slate = [r for r in rows if in_slate(r)]
    log(f'slate ({RUN}): {len(slate)} of {len(rows)} games today')
    # Morning run (Dec 12 2026): also price the evening games against the morning line for the morning CLV log
    # (data/nba/clv_am/). Their published picks still come from the afternoon run, after the injury reports.
    am_path = os.path.join(OUT, 'clv_am', f'picks_{TODAY}.csv')
    morning = [r for r in rows if r['status'] == 'STATUS_SCHEDULED' and types.get(r['game_id']) != 1] \
        if RUN == 'am' and not SHADOW and not os.path.exists(am_path) else []
    if not slate and not morning:
        return log('no games for this run - nothing more to do')
    priced = morning or slate
    with open(os.path.join(data, 'upcoming.csv'), 'w', newline='') as f:
        w = csv.DictWriter(f, fieldnames=list(rows[0].keys())); w.writeheader(); w.writerows(priced)

    inj = get(f'{SB}/injuries')
    if not inj:
        raise RuntimeError('ESPN injuries unreachable')
    json.dump(inj, open(os.path.join(data, 'injuries_raw.json'), 'w'))
    off_csv = None
    try:
        pdf, url = official_report(data)
        if pdf and pdf_to_md(pdf, os.path.join(data, 'official_inj.md')):
            run(sys.executable, '-I', os.path.join(sd, 'official_injury.py'), os.path.join(data, 'official_inj.md'),
                os.path.join(data, 'official_inj.csv'), str(TODAY))
            off_csv = os.path.join(data, 'official_inj.csv')
            notes.append('official report ' + url.rsplit('_', 2)[-2] + ':' + url.rsplit('_', 1)[-1][:-4] + ' ET')
        else:
            notes.append('official injury report not found - ESPN feed only')
    except Exception as e:
        notes.append(f'official injury report skipped ({e})')

    run(sys.executable, '-I', os.path.join(sd, 'build_data.py'), os.path.join(HOOPR, 'nba'), data, 2016, SEASON)
    os.environ['NBA_LINES'] = os.path.join(REPO, 'data', 'watch')   # Dec 23 2026: turns on the upgraded model inside predict.py
    args = [sys.executable, '-I', os.path.join(sd, 'predict.py'), sd, data, os.path.join(data, 'upcoming.csv'),
            os.path.join(data, 'injuries_raw.json'), out, str(TODAY)] + ([off_csv] if off_csv else [])
    run(*args)
    upgraded = json.load(open(os.path.join(out, 'model_info.json'))).get('model') == 'upgraded'
    new_out = out; sys.path.insert(0, os.path.dirname(os.path.abspath(__file__))); import learn
    if RUN not in ('late', 'eve'):       # Dec 31 2026: strength from each team's last lineup, for the opening-line paper test (nba_open.py). Never stops the picks.
        try:
            run(sys.executable, '-I', os.path.join(os.path.dirname(os.path.abspath(__file__)), 'nba_open.py'), sd, data, os.path.join(REPO, 'data', 'watch'),
                os.path.join(data if SHADOW else OUT, 'open.json'), str(TODAY))
        except Exception as e:
            notes.append(f'opening-line test ratings not refreshed ({str(e)[:160]})')
    if upgraded and learn.use(REPO, 'nba') == 'old':      # Dec 24 2026: rolled back by scripts/learn.py. The upgraded run above still gets logged and graded.
        os.environ.pop('NBA_LINES'); out = out.rstrip('/') + '_old'; os.makedirs(out, exist_ok=True)
        args[args.index(new_out)] = out; run(*args); log('picks from the OLD model (self-learning rollback)')
    if not upgraded:
        problems.append('The upgraded NBA model could not run, so these picks use the OLD model (see WARNING in the log)')

    import pandas as pd
    pk = pd.read_csv(os.path.join(out, 'picks.csv'), dtype={'game_id': str})
    up = pd.read_csv(os.path.join(data, 'upcoming.csv'), dtype={'game_id': str})
    ft = formula_totals([(r.game_id, r.away, r.home) for r in pk.itertuples()], os.path.join(data, 'yday.csv'))
    try:                                 # Jan 1 2027: team-ratings total (scripts/ou_model.py); the old formula stays as the fallback and is logged beside it
        import ou_model
        ids = {}
        for e in json.load(open(os.path.join(data, 'sb_today.json'))).get('events', []):
            t = {c.get('homeAway'): (c.get('team') or {}).get('id') for c in (e.get('competitions') or [{}])[0].get('competitors', [])}
            if t.get('home') and t.get('away'):
                ids[str(e['id'])] = (t['home'], t['away'])
        mkt = {r.game_id: '' if pd.isna(r.total) else float(r.total) for r in up.itertuples()}
        ft = dict(ft, **ou_model.run(REPO, 'nba', [dict(id=r.game_id, home_id=ids[r.game_id][0], away_id=ids[r.game_id][1], home=r.home, away=r.away, old=ft.get(r.game_id), line=mkt.get(r.game_id))
                                                   for r in pk.itertuples() if r.game_id in ids], TODAY, save=not SHADOW and RUN != 'eve'))
    except Exception as e:
        notes.append(f'new totals formula failed, old formula used ({str(e)[:160]})')
    fm = lambda x: '' if pd.isna(x) else (f'+{int(x)}' if x > 0 else str(int(x)))
    fs = lambda x: '' if pd.isna(x) else (f'+{x:g}' if x > 0 else f'{x:g}')
    nz = lambda x: '' if pd.isna(x) else x
    sheet = []
    for r in pk.itertuples():
        m = up.loc[up.game_id == r.game_id, 'total']
        m = None if m.empty or pd.isna(m.iloc[0]) else float(m.iloc[0])
        f = ft.get(r.game_id)
        sheet.append({'Game ID': r.game_id, 'Date': r.date, 'Tip (CT)': pd.Timestamp(r.tip_ct).strftime('%-I:%M %p'),
                      'Away': r.away, 'Home': r.home, 'Proj Away': r.proj_away, 'Proj Home': r.proj_home,
                      'Probable Winner': r.winner, 'Win %': r.win_pct, 'Confidence': r.conf,
                      'Away ML': fm(r.away_ml), 'Home ML': fm(r.home_ml), 'Home Spread': fs(r.spread),
                      'Vegas Win % (pick)': nz(r.vegas_pick_pct), 'Best Pick': '★' if r.best else '',
                      'Spread Pick': nz(r.spread_pick), 'Cover %': nz(r.cover_pct), 'Why': r.why,
                      'Formula Total': '' if f is None else f, 'Market Total': '' if m is None else m,
                      'Total Lean': ''})   # lean switched off Dec 11 2026: O/U 154-177 (46.5%), formula runs +2.3 over the
                                           # market and stayed 40-43% even with that bias removed. Formula Total still shows.
    if RUN == 'late':
        return late_update(sheet, late_path)
    if RUN == 'eve':
        save_eve(sheet)
        pe = os.path.join(OUT, 'clv_eve', f'picks_{TODAY}.csv')
        if not SHADOW and not os.path.exists(pe):      # the first price of the night is the test; a second run doesn't change it
            cr = clv_rows(sheet, NOW.strftime('%Y-%m-%d %H:%M'), 'eve')
            if cr:
                write_csv(pe, cr, CLV_COLS)
        return log('notes: ' + ' | '.join(notes))
    if morning:
        captured = datetime.fromtimestamp(os.path.getmtime(os.path.join(data, 'sb_today.json')), CT).strftime('%Y-%m-%d %H:%M')
        am = clv_rows(sheet, captured, 'am')
        write_csv(am_path, am, CLV_COLS)
        log(f'morning-line log: {len(am)} games saved to data/nba/clv_am/picks_{TODAY}.csv')
        ids = {r['game_id'] for r in slate}
        save_eve([x for x in sheet if str(x['Game ID']) not in ids])   # Jan 1 2027: tonight's games show these until the 3 PM picks
        sheet = [x for x in sheet if str(x['Game ID']) in ids]   # publish only this run's (early) games
        if not sheet:
            return log('no early games to publish - morning log only')
    best = [s for s in sheet if s['Best Pick']]
    log(f'{len(sheet)} picks, {len(best)} ★: ' + ', '.join(f"{s['Probable Winner']} {s['Win %']}%" for s in best))

    # sanity checks (the same ones the Claude task does by hand)
    for s in sheet:
        if not (180 <= (s['Formula Total'] or 220) <= 270):
            problems.append(f"formula total looks wrong: {s['Away']}@{s['Home']} {s['Formula Total']}")
        v = num(s['Vegas Win % (pick)'])
        if s['Best Pick'] and (v is None or v < 70):
            problems.append(f"★ without Vegas ≥ 70%: {s['Away']}@{s['Home']}")
    if len(sheet) != len(slate):
        notes.append(f'{len(slate) - len(sheet)} slate game(s) not priced')

    if SHADOW:
        files = ls(DAILY_PICKS)
        title = f'{LABEL} NBA Picks ({TODAY:%b %d}{SUFFIX})'
        c = [f for f in files if f['name'] == title]
        if not c:
            log(f'[compare] no "{title}" sheet from the Claude run yet')
        else:
            theirs = {r['Game ID']: r for r in sheet_rows(max(c, key=lambda f: f['createdTime'])['id'])}
            both = [s for s in sheet if s['Game ID'] in theirs]
            keys = ('Proj Away', 'Proj Home', 'Probable Winner', 'Win %', 'Best Pick', 'Formula Total')
            same = [s for s in both if all(str(s[k]) == str(theirs[s['Game ID']].get(k, '')) for k in keys[:5])]
            log(f'[compare] Claude sheet {len(theirs)} games, this run {len(sheet)}; {len(both)} in both; '
                f'identical picks/projections in {len(same)}')
            for s in both:
                t = theirs[s['Game ID']]
                d = [f'{k} {t.get(k, "")}→{s[k]}' for k in keys if str(s[k]) != str(t.get(k, ''))]
                if d:
                    log(f"   {s['Away']}@{s['Home']}: " + '; '.join(d))
        log('notes: ' + ' | '.join(notes))
        return

    cols = list(sheet[0].keys())
    tag = f'{TODAY}{SUFFIX.replace(" ", "_")}'
    write_csv(os.path.join(OUT, 'picks', f'{tag}.csv'), sheet, cols)
    if upgraded:      # new model beside the old one, graded by the Watch List
        sys.path.insert(0, os.path.dirname(os.path.abspath(__file__))); import next_models as NX
        ids = {str(s['Game ID']) for s in sheet}
        NX.log_games(REPO, 'nba', [dict(id=r.game_id, date=r.date, away=r.away, home=r.home, new=r.margin, old=r.margin_old, line=-r.spread) for r in pd.read_csv(os.path.join(new_out, 'picks.csv'), dtype={'game_id': str}).itertuples() if r.game_id in ids and pd.notna(r.spread)], NOW)
    pw = list(csv.DictReader(open(os.path.join(out, 'power.csv'))))
    write_csv(os.path.join(OUT, 'power', f'{tag}.csv'), pw, list(pw[0].keys()))
    captured = datetime.fromtimestamp(os.path.getmtime(os.path.join(data, 'sb_today.json')), CT).strftime('%Y-%m-%d %H:%M')
    cr = clv_rows(sheet, captured, 'early' if RUN == 'am' else 'pm')
    write_csv(os.path.join(OUT, 'clv', f'picks_{tag}.csv'), cr, CLV_COLS)
    log(f'saved data/nba/picks/{tag}.csv, power, CLV log ({len(cr)} rows); notes: ' + ' | '.join(notes))


if __name__ == '__main__':
    try:
        main()
    except Exception as e:
        problems.append(str(e))
    if problems:
        log('PROBLEMS:\n- ' + '\n- '.join(problems))
        sys.exit(1)
