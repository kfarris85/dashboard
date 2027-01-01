"""Season Tracker sync for the Drive-run football models (Dec 12 2026; replaces the NFL and NCAA parts of the Claude
scheduled task "Season Tracker Sync"). NBA and college hoops already write their own rows (nba_daily.py, cbb_daily.py).

    python3 -I scripts/tracker_sync.py [--shadow]

Reads the last 10 days of Drive files (same sources and column rules as the Claude task), then upserts into the
"Sports Models — Season Tracker" Log tab: new key -> new row at an exact A:V range, existing key -> fill blank cells
only, never overwrite. --shadow writes nothing and compares what it would write with the rows already there.
  NFL:  "{SEASON} Week {N} Results" (Wednesday columns) + "{SEASON} Week {N} Picks ({Mon DD})" (totals, Vegas %),
        weekly report data.csv (O/U result), "NFL CLV Results (<date> Wed) data.csv" (CLV). Key NFL|<nflverse game_id>.
  NCAA: "{SEASON} CFB Week {N} Results data.csv" + "{SEASON} CFB Week {N} Picks ({Mon DD})" (totals), weekly report
        data.csv (spread side, O/U), "NCAAF CLV Results (<date>) data.csv" (Thursday files: side at pick, CLV).
"""
import os, sys, re, io, csv, json, glob, datetime as dt, urllib.request
from zoneinfo import ZoneInfo
from google.oauth2 import service_account
from google.auth.transport.requests import AuthorizedSession
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__))); import logcells      # Season Tracker numbers go in as numbers, not text

SHADOW = '--shadow' in sys.argv
NOW = dt.datetime.now(ZoneInfo('America/Chicago'))
SEASON = NOW.year if NOW.month >= 3 else NOW.year - 1
CUTOFF = (NOW - dt.timedelta(days=10)).astimezone(dt.timezone.utc).strftime('%Y-%m-%dT%H:%M:%SZ')
S = AuthorizedSession(service_account.Credentials.from_service_account_info(
    json.loads(os.environ['GOOGLE_SA_JSON']), scopes=['https://www.googleapis.com/auth/drive.readonly', 'https://www.googleapis.com/auth/spreadsheets']))
# Dec 27 2026: retry short Google outages (a 503 on the season tracker failed a publish run)
from requests.adapters import HTTPAdapter
from urllib3.util.retry import Retry
S.mount('https://', HTTPAdapter(max_retries=Retry(total=5, backoff_factor=2, status_forcelist=[429, 500, 502, 503, 504], allowed_methods=['GET'], raise_on_status=False)))
TRACKER = '1EZUyTMkSO98ZEse6VXqXLCoAlNa8GXXiZ48s-j_aGao'
F = {'nfl_picks': '1tMDXXQCmn09oB-xTy6r4bbZYFbQoN4DK', 'nfl_reports': '1uJ6EGqy7Fb5aUid_00_AdTlSsdbrfxXZ',
     'cfb_picks': '1hXyrZWt0QIPmmdXjPdoHDe5MYlghgqt_', 'cfb_reports': '1chsc7-SQD3F6jALH4QczTZxp6g_SSS8u', 'clv': '1nNgr2Cusif40YnDW7oR8pHVtMjeJGwC0'}
NICK = {'Cardinals': 'ARI', 'Falcons': 'ATL', 'Ravens': 'BAL', 'Bills': 'BUF', 'Panthers': 'CAR', 'Bears': 'CHI', 'Bengals': 'CIN', 'Browns': 'CLE',
        'Cowboys': 'DAL', 'Broncos': 'DEN', 'Lions': 'DET', 'Packers': 'GB', 'Texans': 'HOU', 'Colts': 'IND', 'Jaguars': 'JAX', 'Chiefs': 'KC',
        'Raiders': 'LV', 'Chargers': 'LAC', 'Rams': 'LA', 'Dolphins': 'MIA', 'Vikings': 'MIN', 'Patriots': 'NE', 'Saints': 'NO', 'Giants': 'NYG',
        'Jets': 'NYJ', 'Eagles': 'PHI', 'Steelers': 'PIT', '49ers': 'SF', 'Seahawks': 'SEA', 'Buccaneers': 'TB', 'Titans': 'TEN', 'Commanders': 'WAS'}
problems, notes = [], []


def log(*a): print(*a, flush=True)


def ls(folder, since=CUTOFF):
    out, tok = [], None
    while True:
        r = S.get('https://www.googleapis.com/drive/v3/files', params={'q': f"'{folder}' in parents and trashed=false and createdTime > '{since}'",
                  'pageSize': 1000, 'fields': 'nextPageToken,files(id,name,mimeType,createdTime)', 'pageToken': tok})
        r.raise_for_status(); j = r.json(); out += j.get('files', []); tok = j.get('nextPageToken')
        if not tok:
            return out


def newest(files, test):
    c = [f for f in files if test(f['name'])]
    return max(c, key=lambda f: f['createdTime']) if c else None


def sheet(fid):
    r = S.get(f'https://sheets.googleapis.com/v4/spreadsheets/{fid}/values/A1:AZ'); r.raise_for_status()
    v = r.json().get('values', [])
    return [dict(zip(v[0], row + [''] * (len(v[0]) - len(row)))) for row in v[1:] if any(str(x).strip() for x in row)] if v else []


def csvfile(fid):
    r = S.get(f'https://www.googleapis.com/drive/v3/files/{fid}', params={'alt': 'media'}); r.raise_for_status()
    return list(csv.DictReader(io.StringIO(r.content.decode('utf-8-sig'))))


def num(v):
    try:
        return float(str(v).replace('%', '').strip())
    except ValueError:
        return None


def fmt(v):   # numbers the way the Log has them (79, 59.3, 48.1)
    n = num(v)
    return '' if n is None else (str(int(n)) if n == int(n) else f'{n:g}')


def ou(lean, market, actual):
    m, a = num(market), num(actual)
    if lean not in ('Over', 'Under') or m is None or a is None:
        return ''
    return 'P' if a == m else '✓' if (a > m) == (lean == 'Over') else '✗'


# ---------------- NFL ----------------
REPO_NFL = os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), 'data', 'nfl')


def nfl_repo_rows(games, reports):
    """Dec 20 2026: weeks graded by the GitHub NFL Model (data/nfl/results/<season>_wk<NN>.csv), with its saved Wednesday
    picks (data/nfl/picks/...) for totals / Vegas % and its CLV results (data/nfl/clv/results_<date>_Wed.csv)."""
    out = {}
    clv = {}
    for p in glob.glob(os.path.join(REPO_NFL, 'clv', 'results_*_Wed.csv')):
        for x in csv.DictReader(open(p, encoding='utf-8')):
            clv[x['game_key']] = (x.get('clv_pts', ''), x.get('beat_close', ''))
    for p in sorted(glob.glob(os.path.join(REPO_NFL, 'results', f'{SEASON}_wk*.csv'))):
        wk = int(re.search(r'_wk(\d+)\.csv$', p).group(1))
        pp = os.path.join(REPO_NFL, 'picks', f'{SEASON}_wk{wk:02d}_wed.csv')
        cl = lambda n: str(n or '').replace(' *', '').strip()
        picks = {(cl(x['Away']), cl(x['Home'])): x for x in (csv.DictReader(open(pp, encoding='utf-8')) if os.path.exists(pp) else [])}
        rp = newest(reports, lambda n, wk=wk: n == f'{SEASON} NFL Week {wk} Report data.csv')
        rep = {x['game_id']: x for x in (csvfile(rp['id']) if rp else [])}
        for r in csv.DictReader(open(p, encoding='utf-8')):
            if r.get('Wed Win') not in ('✓', '✗', 'T'):
                continue
            g = next((x for x in games if x['game_id'] == r.get('Game ID')), None)
            if not g:
                problems.append(f"NFL repo week {wk}: no nflverse game {r.get('Game ID')}"); continue
            a, h = g['away_team'], g['home_team']
            p_ = picks.get((r['Away'], r['Home']), {})   # results and picks both use team nicknames
            sp = r.get('Wed Spread Pick', '')
            m = re.match(r'^(.*\S)\s+([+-]?\d+(?:\.\d+)?|PK|pk)$', sp.strip())
            sp = f"{NICK.get(m.group(1), m.group(1))} {m.group(2)}" if m else sp
            act = '' if not (g['away_score'] and g['home_score']) else str(int(float(g['away_score']) + float(g['home_score'])))
            lean = p_.get('Total Lean', '') if p_.get('Total Lean') in ('Over', 'Under') else ''
            x = rep.get(g['game_id'], {})
            our = x.get('lean_result_market', '') if x.get('lean_result_market') in ('✓', '✗', 'P') else ou(lean, p_.get('Market Total'), act)
            k = 'NFL|' + g['game_id']
            c = clv.get(g['game_id'], ('', ''))
            out[k] = [k, 'NFL', str(SEASON), g['gameday'], a, h, NICK.get(r['Wed Pick'].strip(), r['Wed Pick']), fmt(r.get('Wed Win %')),
                      fmt(p_.get('Vegas Win % (pick)')), r.get('Wed Best Pick', ''), f"{a} {int(float(g['away_score']))}–{h} {int(float(g['home_score']))}",
                      r['Wed Win'], sp, r.get('Wed ATS', ''), fmt(p_.get('Formula Total')), fmt(p_.get('Market Total')), act, lean, our,
                      fmt(c[0]) if c[0] != '' else '', c[1], f'{SEASON} Week {wk} Results']
    return out


def nfl_rows():
    files = ls(F['nfl_picks'], since=(NOW - dt.timedelta(days=24)).strftime('%Y-%m-%dT00:00:00Z'))   # picks sheets are older than results
    res = [f for f in files if re.fullmatch(rf'{SEASON} Week (\d+) Results', f['name']) and f['createdTime'] > CUTOFF]
    if not res and not glob.glob(os.path.join(REPO_NFL, 'results', f'{SEASON}_wk*.csv')):
        return {}
    games = list(csv.DictReader(io.StringIO(urllib.request.urlopen(urllib.request.Request(
        'https://github.com/nflverse/nflverse-data/releases/download/schedules/games.csv', headers={'User-Agent': 'Mozilla/5.0'}), timeout=60).read().decode())))
    reports = ls(F['nfl_reports']); clvf = ls(F['clv'])
    clv = {}
    for f in clvf:
        if re.fullmatch(r'NFL CLV Results \(\d{4}-\d{2}-\d{2} Wed\) data\.csv', f['name']):
            for x in csvfile(f['id']):
                clv[x['game_key']] = (x.get('clv_pts', ''), x.get('beat_close', ''))
    out = {}
    for f in res:
        wk = int(re.search(r'Week (\d+)', f['name']).group(1))
        pk = newest(files, lambda n, wk=wk: re.fullmatch(rf'{SEASON} Week {wk} Picks \([A-Z][a-z]{{2}} \d{{2}}\)', n) is not None)
        picks = {(p['Away'], p['Home']): p for p in (sheet(pk['id']) if pk else [])}
        rp = newest(reports, lambda n, wk=wk: n == f'{SEASON} NFL Week {wk} Report data.csv')
        rep = {x['game_id']: x for x in (csvfile(rp['id']) if rp else [])}
        for r in sheet(f['id']):
            if r.get('Wed Win') not in ('✓', '✗', 'T'):
                continue
            a, h = NICK.get(r['Away'].strip()), NICK.get(r['Home'].strip())
            g = next((x for x in games if x['season'] == str(SEASON) and int(x['week']) == wk and x['away_team'] == a and x['home_team'] == h), None)
            if not (a and h and g):
                problems.append(f"NFL week {wk}: no nflverse game for {r['Away']} @ {r['Home']}"); continue
            p = picks.get((r['Away'], r['Home']), {})
            sp = r.get('Wed Spread Pick', '')
            m = re.match(r'^(.*\S)\s+([+-]?\d+(?:\.\d+)?|PK|pk)$', sp.strip())
            sp = f"{NICK.get(m.group(1), m.group(1))} {m.group(2)}" if m else sp
            act = '' if not (g['away_score'] and g['home_score']) else str(int(float(g['away_score']) + float(g['home_score'])))
            lean = p.get('Total Lean', '') if p.get('Total Lean') in ('Over', 'Under') else ''
            x = rep.get(g['game_id'], {})
            our = x.get('lean_result_market', '') if x.get('lean_result_market') in ('✓', '✗', 'P') else ou(lean, p.get('Market Total'), act)
            k = 'NFL|' + g['game_id']
            c = clv.get(g['game_id'], ('', ''))
            out[k] = [k, 'NFL', str(SEASON), g['gameday'], a, h, NICK.get(r['Wed Pick'].strip(), r['Wed Pick']), fmt(r.get('Wed Win %')),
                      fmt(p.get('Vegas Win % (pick)')), r.get('Wed Best Pick', ''), f"{a} {int(float(g['away_score']))}–{h} {int(float(g['home_score']))}",
                      r['Wed Win'], sp, r.get('Wed ATS', ''), fmt(p.get('Formula Total')), fmt(p.get('Market Total')), act, lean, our,
                      fmt(c[0]) if c[0] != '' else '', c[1], f['name']]
    for k, v in nfl_repo_rows(games, reports).items():   # repo-graded weeks (the Drive sheets stop once the Claude task is off)
        out.setdefault(k, v)
    return out


# ---------------- NCAA football ----------------
REPO_CFB = os.path.join(os.path.dirname(REPO_NFL), 'cfb')


def cfb_rows():
    files = ls(F['cfb_picks'], since=(NOW - dt.timedelta(days=24)).strftime('%Y-%m-%dT00:00:00Z'))
    res = [f for f in files if re.fullmatch(rf'{SEASON} CFB Week (\d+) Results data\.csv', f['name']) and f['createdTime'] > CUTOFF]
    local = {int(m.group(1)): p for p in glob.glob(os.path.join(REPO_CFB, 'results', f'{SEASON}_wk*.csv')) for m in [re.search(r'_wk(\d+)\.csv$', p)]}
    lread = lambda p: list(csv.DictReader(open(p, encoding='utf-8')))
    if not res and not local:
        return {}
    reports = ls(F['cfb_reports']); clvf = ls(F['clv'])
    clv = {}
    for f in clvf:
        if re.fullmatch(r'NCAAF CLV Results \(\d{4}-\d{2}-\d{2}\) data\.csv', f['name']):   # Thursday files only (not "Sun open")
            for x in csvfile(f['id']):
                clv[x['game_key']] = x
    for p in glob.glob(os.path.join(REPO_CFB, 'clv', 'results_????-??-??.csv')):   # Thursday logs graded by the GitHub model
        for x in lread(p):
            clv[x['game_key']] = x
    out = {}
    # Dec 24 2026: weeks graded by the GitHub college football model (data/cfb/results) come first, then the Claude task's Drive files
    todo = [(wk, f'{SEASON} CFB Week {wk} Results data.csv', lread(p)) for wk, p in sorted(local.items())]
    todo += [(wk, f['name'], csvfile(f['id'])) for f in res for wk in [int(re.search(r'Week (\d+)', f['name']).group(1))] if wk not in local]
    for wk, fname, graded in todo:
        pk = newest(files, lambda n, wk=wk: re.fullmatch(rf'{SEASON} CFB Week {wk} Picks \([A-Z][a-z]{{2}} \d{{2}}\)', n) is not None)
        picks = {(p['Away'], p['Home']): p for p in (sheet(pk['id']) if pk else [])}
        lp = os.path.join(REPO_CFB, 'picks', f'{SEASON}_wk{wk:02d}.csv')
        if os.path.exists(lp):
            picks = {(p['away'], p['home']): {'Formula Total': p['formula_total'], 'Market Total': p['market_total'], 'Total Lean': p['total_lean']} for p in lread(lp)}
        rp = newest(reports, lambda n, wk=wk: n == f'{SEASON} NCAA Week {wk} Report data.csv')
        rep = {(x['game_date'], x['away'], x['home']): x for x in (csvfile(rp['id']) if rp else [])}
        for r in graded:
            if r.get('result') not in ('✓', '✗', 'T'):
                continue
            gk = f"{r['game_date']}_{r['away']}_{r['home']}"
            p = picks.get((r['away'], r['home']), {}); x = rep.get((r['game_date'], r['away'], r['home']), {}); c = clv.get(gk, {})
            sp = ''
            if c.get('side') and num(c.get('side_spread_at_pick')) is not None:
                n = num(c['side_spread_at_pick']); sp = f"{c['side']} {'+' if n > 0 else ''}{fmt(n)}" if n else f"{c['side']} PK"
            elif x.get('model_side') and x.get('model_side_line'):
                sp = f"{x['model_side']} {x['model_side_line']}"
            sc = re.findall(r'(\d+)', r.get('final', ''))
            act = str(int(sc[0]) + int(sc[1])) if len(sc) >= 2 else ''
            lean = p.get('Total Lean', '') if p.get('Total Lean') in ('Over', 'Under') else ''
            tr = {'W': '✓', 'L': '✗', 'P': 'P'}.get(x.get('total_result', ''), '') or ou(lean, p.get('Market Total'), act)
            k = 'NCAA|' + gk
            out[k] = [k, 'NCAA', str(SEASON), r['game_date'], r['away'], r['home'], r['pick'], fmt(100 * num(r['model_wp'])) if num(r.get('model_wp')) is not None else '',
                      fmt(100 * num(r['vegas_wp'])) if num(r.get('vegas_wp')) is not None else '', r.get('best_pick', ''), r.get('final', ''), r['result'],
                      sp, r.get('ats', ''), fmt(p.get('Formula Total')), fmt(p.get('Market Total')), act, lean, tr,
                      fmt(c.get('clv_pts')) if c.get('clv_pts') not in (None, '') else '', c.get('beat_close', ''), fname]
    return out


# ---------------- upsert ----------------
KEY_RE = re.compile(r'^(NBA|NCAAB|NCAA|NFL|MLB|NHL)\|')


def same(a, b):
    na, nb = num(a), num(b)
    return (abs(na - nb) < 0.051) if (na is not None and nb is not None) else str(a).strip() == str(b).strip()


def upsert(rows):
    base = f'https://sheets.googleapis.com/v4/spreadsheets/{TRACKER}'
    r = S.get(f'{base}/values/Log!A1:W'); r.raise_for_status()
    log_rows = r.json().get('values', [])
    keys = [row[0] for row in log_rows if row and str(row[0]).strip()]
    dupes = sorted({k for k in keys if keys.count(k) > 1})
    if dupes:
        raise RuntimeError(f'Log has {len(dupes)} duplicate key(s), e.g. {dupes[0]} — not writing')
    if any(len(row) > 1 and not str(row[0]).strip() and KEY_RE.match(str(row[1]).strip()) for row in log_rows):
        raise RuntimeError('Log has rows shifted one column right — not writing until they are repaired')
    where = {row[0]: i + 1 for i, row in enumerate(log_rows) if row and str(row[0]).strip()}
    appends, updates, diffs = [], [], []
    for k, v in rows.items():
        if k not in where:
            appends.append(v); continue
        cur = log_rows[where[k] - 1] + [''] * 22
        for ci, val in enumerate(v[:22]):
            if str(cur[ci]).strip() == '' and str(val).strip() != '':
                updates.append({'range': f'Log!{chr(65 + ci)}{where[k]}', 'values': [[str(val)]]})
            elif str(cur[ci]).strip() and str(val).strip() and not same(cur[ci], val):
                diffs.append(f'{k} col {chr(65 + ci)}: Log "{cur[ci]}" vs ours "{val}"')
    if SHADOW:
        return appends, updates, diffs
    if appends:
        first = len(log_rows) + 1; last = first + len(appends) - 1
        r = S.get(base, params={'fields': 'sheets.properties'}); r.raise_for_status()
        tab = next(x['properties'] for x in r.json()['sheets'] if x['properties']['title'] == 'Log')
        short = last - tab['gridProperties']['rowCount']
        if short > 0:
            S.post(f'{base}:batchUpdate', json={'requests': [{'appendDimension': {'sheetId': tab['sheetId'], 'dimension': 'ROWS', 'length': short}}]}).raise_for_status()
        r = S.get(f'{base}/values/Log!A{first}:W{last}'); r.raise_for_status()
        if r.json().get('values'):
            raise RuntimeError(f'Log rows {first}–{last} are not empty — not writing over them')
        S.put(f'{base}/values/Log!A{first}:V{last}', params={'valueInputOption': 'RAW'}, json={'values': logcells.rows([[str(x) for x in v] for v in appends])}).raise_for_status()
    if updates:
        S.post(f'{base}/values:batchUpdate', json={'valueInputOption': 'RAW', 'data': logcells.data(updates)}).raise_for_status()
    return appends, updates, diffs


def main():
    rows = {}
    for name, fn in (('NFL', nfl_rows), ('NCAA', cfb_rows)):
        try:
            r = fn(); rows.update(r); log(f'{name}: {len(r)} graded games in files from the last 10 days')
        except Exception as e:
            problems.append(f'{name}: {e}')
    if not rows:
        return log('nothing to sync')
    a, u, d = upsert(rows)
    log(f"{'[shadow] would add' if SHADOW else 'added'} {len(a)} rows, {'would fill' if SHADOW else 'filled'} {len(u)} blank cells; "
        f'{len(d)} cells where the Log already has a different value (left alone)')
    for x in (d[:15] if SHADOW else d[:5]):
        log('   ', x)
    if SHADOW:
        for v in a[:5]:
            log('   new:', v)


if __name__ == '__main__':
    try:
        main()
    except Exception as e:
        problems.append(str(e))
    if problems:
        log('PROBLEMS:\n- ' + '\n- '.join(problems))
        sys.exit(1)
