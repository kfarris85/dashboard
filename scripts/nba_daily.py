"""NBA daily model on GitHub Actions (built Dec 4, 2026 to replace the Claude scheduled task
"Daily NBA Model Briefing" once its shadow runs match).

usage: python3 -I scripts/nba_daily.py <repo dir> <hoopr-nba-data dir> [--shadow] [--run am|pm]

  1. model scripts from Drive ("scripts v2"), every file listed in MANIFEST.sha256 checked
  2. build_data.py on the hoopR NBA data (sparse clone made by the workflow)
  3. ESPN scoreboard (today + yesterday) and injuries straight from ESPN's API;
     the newest official NBA injury report PDF for today (read with pdfplumber)
  4. predict.py, exactly as the Claude task runs it
  5. formula total (the Nov 11, 2026 league-average formula, Step 4b of the Claude task)
  6. shadow: compare with the Claude run's "<SEASON> NBA Picks (<Mon DD>)" sheet and write nothing
     live:   write data/nba/picks/<date>.csv, power/<date>.csv, clv/picks_<date>.csv
Statistical model only - not betting advice.
"""
import sys, os, io, csv, json, math, time, hashlib, subprocess, tempfile, urllib.request
from datetime import datetime, timedelta
from zoneinfo import ZoneInfo
from google.oauth2 import service_account
from google.auth.transport.requests import AuthorizedSession

REPO = os.path.abspath(sys.argv[1])
HOOPR = os.path.abspath(sys.argv[2])
SHADOW = '--shadow' in sys.argv
CT, ET = ZoneInfo('America/Chicago'), ZoneInfo('America/New_York')
NOW = datetime.now(CT)
TODAY = NOW.date()
Y1 = TODAY - timedelta(days=1)
RUN = sys.argv[sys.argv.index('--run') + 1] if '--run' in sys.argv else ('am' if NOW.hour < 12 else 'pm')
SEASON = TODAY.year + 1 if TODAY.month >= 8 else TODAY.year
LABEL = f'{SEASON - 1}-{str(SEASON)[2:]}'
SUFFIX = ' early' if RUN == 'am' else ''
OUT = os.path.join(REPO, 'data', 'nba')
TMP = tempfile.mkdtemp(prefix='nba_')
SB = 'https://site.api.espn.com/apis/site/v2/sports/basketball/nba'
SCRIPTS_FOLDER, DAILY_PICKS = '1HYvK2owChhx_1RRxmdKQy1dLAnM58Tod', '1Y8OVacj2Le5uI5PbAOWrpRFp-BiEF5-V'
problems, notes = [], []

S = AuthorizedSession(service_account.Credentials.from_service_account_info(
    json.loads(os.environ['GOOGLE_SA_JSON']), scopes=['https://www.googleapis.com/auth/drive.readonly',
                                                      'https://www.googleapis.com/auth/spreadsheets.readonly']))
DRIVE = 'https://www.googleapis.com/drive/v3/files'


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
        if t.date() != TODAY:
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


def main():
    log(f'NBA model {LABEL} {TODAY} run={RUN} mode={"shadow" if SHADOW else "live"}')
    if not (TODAY.month >= 10 or TODAY.month <= 6):
        return log('offseason')
    if not SHADOW and os.environ.get('GITHUB_EVENT_NAME') == 'schedule' and \
            os.path.exists(os.path.join(OUT, 'picks', f'{TODAY}{SUFFIX.replace(" ", "_")}.csv')):
        return log('picks for this run already saved - nothing to do')
    data, out = os.path.join(TMP, 'data'), os.path.join(TMP, 'out')
    os.makedirs(data); os.makedirs(out)

    # ESPN first: no slate, no work
    for d, name in ((TODAY, 'sb_today.json'), (Y1, 'sb_yday.json')):
        j = get(f'{SB}/scoreboard?dates={d:%Y%m%d}')
        if j is None:
            raise RuntimeError(f'ESPN scoreboard {d} unreachable')
        json.dump(j, open(os.path.join(data, name), 'w'))
    sd = scripts()
    run(sys.executable, '-I', os.path.join(sd, 'scoreboard.py'), os.path.join(data, 'all_today.csv'), os.path.join(data, 'sb_today.json'))
    run(sys.executable, '-I', os.path.join(sd, 'scoreboard.py'), os.path.join(data, 'yday.csv'), os.path.join(data, 'sb_yday.json'))
    rows = list(csv.DictReader(open(os.path.join(data, 'all_today.csv'))))
    types = {e['id']: (e.get('season') or {}).get('type') for e in json.load(open(os.path.join(data, 'sb_today.json'))).get('events', [])}
    def in_slate(r):
        if r['status'] != 'STATUS_SCHEDULED' or types.get(r['game_id']) == 1:
            return False
        h = int(r['tip_ct'][11:13])
        return h < 16 if RUN == 'am' else h >= 16
    slate = [r for r in rows if in_slate(r)]
    log(f'slate ({RUN}): {len(slate)} of {len(rows)} games today')
    if not slate:
        return log('no games for this run - nothing to do')
    with open(os.path.join(data, 'upcoming.csv'), 'w', newline='') as f:
        w = csv.DictWriter(f, fieldnames=list(rows[0].keys())); w.writeheader(); w.writerows(slate)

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
    args = [sys.executable, '-I', os.path.join(sd, 'predict.py'), sd, data, os.path.join(data, 'upcoming.csv'),
            os.path.join(data, 'injuries_raw.json'), out, str(TODAY)] + ([off_csv] if off_csv else [])
    run(*args)

    import pandas as pd
    pk = pd.read_csv(os.path.join(out, 'picks.csv'), dtype={'game_id': str})
    up = pd.read_csv(os.path.join(data, 'upcoming.csv'), dtype={'game_id': str})
    ft = formula_totals([(r.game_id, r.away, r.home) for r in pk.itertuples()], os.path.join(data, 'yday.csv'))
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
                      'Total Lean': '' if f is None or m is None or f == m else ('Over' if f > m else 'Under')})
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
    def write(path, rows_, cols_):
        os.makedirs(os.path.dirname(path), exist_ok=True)
        with open(path, 'w', newline='') as f:
            w = csv.DictWriter(f, fieldnames=cols_); w.writeheader(); w.writerows(rows_)
    tag = f'{TODAY}{SUFFIX.replace(" ", "_")}'
    write(os.path.join(OUT, 'picks', f'{tag}.csv'), sheet, cols)
    pw = list(csv.DictReader(open(os.path.join(out, 'power.csv'))))
    write(os.path.join(OUT, 'power', f'{tag}.csv'), pw, list(pw[0].keys()))
    log(f'saved data/nba/picks/{tag}.csv and power; notes: ' + ' | '.join(notes))


if __name__ == '__main__':
    try:
        main()
    except Exception as e:
        problems.append(str(e))
    if problems:
        log('PROBLEMS:\n- ' + '\n- '.join(problems))
        topic = os.environ.get('NTFY_TOPIC')
        if topic and not SHADOW:
            try:
                urllib.request.urlopen(urllib.request.Request(f'https://ntfy.sh/{topic}', data=('\n'.join(problems)).encode(),
                                       headers={'Title': 'NBA model problem', 'Priority': 'high', 'Tags': 'warning'}), timeout=20)
            except Exception:
                pass
        sys.exit(1)
