"""NFL weekly model on GitHub Actions (built Dec 16, 2026 to replace the Claude scheduled tasks
"Weekly NFL 25-Game Team Stats" (Wednesday) and "Saturday NFL Picks Update" once its shadow runs match).

usage: python3 -I scripts/nfl_weekly.py <repo dir> --run wed|sat [--shadow | --test] [--grade-week N]

  1. model scripts from Drive ("NFL Weekly Model" -> scripts): byte size must equal Drive's, every .py must compile
  2. nflverse data (play-by-play 2021-now, player stats, snaps, rosters, injuries, schedule with lines)
  3. starting QBs: the schedule's projected starter, unless ESPN lists him Out / Doubtful / on IR (then the
     team's QB with the most pass attempts this season who isn't); every change is printed and kept in
     qb_overrides*.json, and names must match the roster exactly (the Claude task's GUARD 2)
  4. teams.py -> players.py -> ratings_v2.py -> build.py exactly as the Claude task runs them, with its three guards
  5. workbook recalculated with LibreOffice, then report.py's 5-page PDF + page 6 (pick record by win % range)
     + page 7 (projected totals, the season PPG/PA formula)
  6. shadow: compare every game with the Claude task's saved picks sheet for the same week/run and write nothing
     except the run's files as a downloadable artifact
  7. live (Dec 20, 2026, scripts/nfl_live.py): grade last week (Wednesday run) + CLV logs, save the picks, the briefing PDF
     and workbook, the CLV log and record.json under data/nfl/. --test runs the live path into
     _nfl_run/data_nfl (not committed); --grade-week N re-grades week N and the CLV files of that week
     and compares them with the Claude task's Drive Results / CLV Results (test check)
  8. playoffs (Jan 1, 2027): weeks 19 Wild Card, 20 Divisional, 21 Conference Championships, 22 Super Bowl (no home edge). Same model;
     ratings stay on regular-season games. --auto (clock runs): the Saturday job runs in the evening in the regular season and in the
     morning in the playoffs, and a round more than 7 days off waits. --test --fake-playoffs makes a pretend Wild Card round out of
     the next regular-season games, so the whole path can be tried any week
Statistical model only - not betting advice.
"""
import sys, os, re, io, csv, json, time, glob, shutil, subprocess, tempfile, urllib.request, unicodedata, py_compile
from datetime import datetime, timedelta
from zoneinfo import ZoneInfo
import pandas as pd
from google.oauth2 import service_account
from google.auth.transport.requests import AuthorizedSession

REPO = os.path.abspath(sys.argv[1])
SHADOW = '--shadow' in sys.argv
TEST = '--test' in sys.argv
AUTO, FAKE = '--auto' in sys.argv, '--fake-playoffs' in sys.argv and '--test' in sys.argv
ROUND = {19: 'Wild Card', 20: 'Divisional Round', 21: 'Conference Championships', 22: 'Super Bowl'}
GRADE_WEEK = int(sys.argv[sys.argv.index('--grade-week') + 1]) if '--grade-week' in sys.argv else None
RUN = sys.argv[sys.argv.index('--run') + 1] if '--run' in sys.argv else ('sat' if datetime.now(ZoneInfo('America/Chicago')).weekday() == 5 else 'wed')
CT, ET = ZoneInfo('America/Chicago'), ZoneInfo('America/New_York')
NOW = datetime.now(CT)
TODAY = NOW.date()
SEASON = TODAY.year if TODAY.month >= 3 else TODAY.year - 1
TMP = tempfile.mkdtemp(prefix='nfl_')
DATA, OUT, SCR = (os.path.join(TMP, d) for d in ('data', 'out', 'scripts'))
for d in (DATA, OUT, SCR):
    os.makedirs(d)
ART = os.path.join(REPO, '_nfl_run')   # the run's files, uploaded as a workflow artifact (never committed)
os.makedirs(ART, exist_ok=True)
SCRIPTS_FOLDER, WEEKLY_PICKS = '1gQfHq7PGykw4b6qNyLY-NFHfZEM6MVar', '1tMDXXQCmn09oB-xTy6r4bbZYFbQoN4DK'
NAMES = ['model.py', 'teams.py', 'players.py', 'ratings_v2.py', 'build.py', 'report.py', 'model_v2.json', 'backtest_summary.json']
NFLV = 'https://github.com/nflverse/nflverse-data/releases/download'
ESPN = 'https://site.api.espn.com/apis/site/v2/sports/football/nfl'
ESPN2NFLV = {'WSH': 'WAS', 'LAR': 'LA'}
problems, notes = [], []

S = AuthorizedSession(service_account.Credentials.from_service_account_info(
    json.loads(os.environ['GOOGLE_SA_JSON']), scopes=['https://www.googleapis.com/auth/drive.readonly',
                                                      'https://www.googleapis.com/auth/spreadsheets.readonly']))
# Dec 27 2026: retry short Google outages (a 503 on the season tracker failed a publish run)
from requests.adapters import HTTPAdapter
from urllib3.util.retry import Retry
S.mount('https://', HTTPAdapter(max_retries=Retry(total=5, backoff_factor=2, status_forcelist=[429, 500, 502, 503, 504], allowed_methods=['GET'], raise_on_status=False)))
DRIVE = 'https://www.googleapis.com/drive/v3/files'


def log(*a):
    print(*a, flush=True)


def get(url, tries=3, binary=False):
    for i in range(tries):
        try:
            req = urllib.request.Request(url, headers={'User-Agent': 'Mozilla/5.0 (nfl model)'})
            with urllib.request.urlopen(req, timeout=120) as r:
                b = r.read()
                return b if binary else json.loads(b)
        except Exception as e:
            if getattr(e, 'code', None) in (403, 404):
                return None
            if i == tries - 1:
                raise
            time.sleep(5 * (i + 1))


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


def run(*cmd, cwd=None):
    log('$', ' '.join(str(c) for c in cmd))
    r = subprocess.run([str(c) for c in cmd], capture_output=True, text=True, cwd=cwd)
    tail = '\n'.join((r.stdout + r.stderr).strip().splitlines()[-15:])
    log(tail)
    if r.returncode:
        raise RuntimeError(f'{os.path.basename(str(cmd[2] if len(cmd) > 2 else cmd[0]))} failed: {tail[-500:]}')
    return r.stdout


def num(v):
    try:
        v = str(v).strip().replace('%', '').replace('+', '')
        return None if v in ('', '—', 'nan', 'None') else float(v)
    except ValueError:
        return None


def norm(n):
    n = unicodedata.normalize('NFKD', str(n)).encode('ascii', 'ignore').decode().lower()
    n = re.sub(r'[^a-z ]', '', n)
    return ' '.join(w for w in n.split() if w not in ('jr', 'sr', 'ii', 'iii', 'iv', 'v'))


# ---------- 1. scripts ----------
def fix_last_names():
    """Dec 23 2026: the briefing said "D. Jones for Jr." because the Drive scripts take the last word of a name. Patches the
    downloaded copies (Drive's stay as they are) so Michael Penix Jr. reads "Penix"."""
    ln = "def _ln(n):\n    w = [x for x in str(n).split() if x.strip('.').lower() not in ('jr', 'sr', 'ii', 'iii', 'iv', 'v')]\n    return w[-1] if w else str(n)\n"
    for n, anchor, pat, rep in (('report.py', 'nick = lambda full', r'str\((backup\[a\]\[1\]|q1?)\)\.split\(\)\[-1\]', r'_ln(\1)'),
                                ('build.py', 'SN = lambda t', r'str\(n\)\.split\(" "\)\[-1\]', '_ln(n)')):
        f = os.path.join(SCR, n); t = open(f, encoding='utf-8').read()
        new, k = re.subn(pat, rep, t)
        if not k or anchor not in new: log(f'{n}: last-name fix not applied (script changed)'); continue
        new = new.replace(anchor, ln + anchor, 1)
        try: compile(new, n, 'exec')
        except SyntaxError as e: log(f'{n}: last-name fix skipped ({e})'); continue
        open(f, 'w', encoding='utf-8').write(new)


def scripts():
    files = ls(SCRIPTS_FOLDER)
    for n in NAMES:
        f = newest(files, n)
        if not f:
            raise RuntimeError(f'{n} missing from the NFL scripts folder')
        open(os.path.join(SCR, n), 'wb').write(dl(f))   # dl() checks the byte size against Drive's
        if n.endswith('.py'):
            py_compile.compile(os.path.join(SCR, n), doraise=True)
    fix_last_names()
    for n in ('model_v2.json', 'backtest_summary.json'):
        shutil.copy(os.path.join(SCR, n), OUT)
    log(f'scripts: {len(NAMES)} files, sizes match Drive, all compile')


# ---------- 2. data ----------
def data():
    want = [('schedules', 'games.csv')]
    want += [('pbp', f'play_by_play_{y}.parquet') for y in range(2021, SEASON + 1)]
    for y in (SEASON - 2, SEASON - 1, SEASON):
        want += [('stats_player', f'stats_player_week_{y}.parquet'), ('snap_counts', f'snap_counts_{y}.parquet')]
    want += [('rosters', f'roster_{y}.parquet') for y in (SEASON - 2, SEASON - 1)]
    want += [('weekly_rosters', f'roster_weekly_{SEASON}.parquet'), ('injuries', f'injuries_{SEASON}.parquet')]
    for tag, name in want:
        b = get(f'{NFLV}/{tag}/{name}', binary=True)
        if not b:
            raise RuntimeError(f'nflverse {tag}/{name} could not be downloaded')
        open(os.path.join(DATA, name), 'wb').write(b)
    log(f'data: {len(want)} nflverse files')


# ---------- playoffs ----------
def fake_playoffs(G):
    """--fake-playoffs: week 16 becomes Week 18 (finished), the next 6 unplayed games become the Wild Card round, one at a neutral site."""
    G = G.copy(); S_ = (G.season == SEASON) & (G.game_type == 'REG'); nxt = G[S_ & G.result.isna() & G.spread_line.notna()].sort_values(['gameday', 'gametime']).index
    nxt = [i for i in nxt if kickoff_dt(G.loc[i]) > NOW][:6]
    if len(nxt) < 2:
        raise RuntimeError('--fake-playoffs needs upcoming games with lines')
    wk = int(G.loc[nxt[0], 'week']) - 1; G = G[~(S_ & (G.week > wk) & ~G.index.isin(nxt))].copy()
    G.loc[(G.season == SEASON) & (G.game_type == 'REG') & (G.week == wk), 'week'] = 18; G.loc[nxt, ['week', 'game_type']] = [19, 'WC']; G.loc[nxt[-1], 'location'] = 'Neutral'
    log(f'fake playoffs: week {wk} stands in for Week 18, {len(nxt)} games for the Wild Card round'); return G, wk


def playoff_round(G):
    """(week, G): the round to pick, or None, and the schedule with this season's playoff games labelled REG so every step treats a
    round as a week. The file the Drive scripts read gets only the round being picked, so ratings stay on the regular season."""
    post = (G.season == SEASON) & (G.game_type != 'REG') & (G.week > 18)
    nxt = G[post & G.result.isna()]; nxt = nxt[[kickoff_dt(g) > NOW for _, g in nxt.iterrows()]] if len(nxt) else nxt
    week = int(nxt.week.min()) if len(nxt) else None
    if week is None and not (post & (G.week == 22) & G.result.notna()).any() and not (post & G.result.isna()).any():
        problems.append('the regular season is over but the schedule feed has no next playoff round yet: no picks made, run this again later')
    for i in nxt[nxt.week == week].index if week else []:      # the feed normally projects starters; if not, the QB with the most of the last 4 starts
        for s in ('away', 'home'):
            if pd.isna(G.loc[i, s + '_qb_name']):
                q = G[(G.season == SEASON) & G.result.notna() & ((G.away_team == G.loc[i, s + '_team']) | (G.home_team == G.loc[i, s + '_team']))].sort_values('gameday').tail(4)
                q = [(r.home_qb_id, r.home_qb_name) if r.home_team == G.loc[i, s + '_team'] else (r.away_qb_id, r.away_qb_name) for _, r in q.iterrows()]
                b = max(q, key=q.count); G.loc[i, [s + '_qb_id', s + '_qb_name']] = list(b); notes.append(f"{G.loc[i, s + '_team']}: no starter in the schedule feed, using {b[1]}")
    out = G.copy(); G = G.copy(); G.loc[post, 'game_type'] = 'REG'
    out.loc[post & (out.week == week), 'game_type'] = 'REG'
    out.to_csv(os.path.join(DATA, 'games.csv'), index=False)
    first = min((kickoff_dt(g) for _, g in G[post & (G.week == week)].iterrows()), default=None) if week else None
    if first and AUTO and first - NOW > timedelta(days=7):
        log(f'{ROUND[week]} starts {first:%b %-d}: picks wait for that week'); week = None
    return week, G


def round_names():
    """The briefing says "Wild Card", not "Week 19" (patches the downloaded copy only)."""
    f = os.path.join(SCR, 'report.py'); t = open(f, encoding='utf-8').read(); a = re.search(r'^week = int\(re\.search.*$', t, re.M)
    if not a:
        log('report.py: round names not applied (script changed)'); return
    new = t.replace('Week {week}', '{WKL}').replace(a.group(0), a.group(0) + f'\nWKL = {ROUND!r}.get(week, "Week %d" % week)', 1)
    try: compile(new, 'report.py', 'exec')
    except SyntaxError as e: log(f'report.py: round names skipped ({e})'); return
    open(f, 'w', encoding='utf-8').write(new)


# ---------- 3. starting QBs ----------
def qb_check(G, week):
    """Projected starter = the schedule's, unless ESPN lists him Out/Doubtful/IR (Wednesday: also IR-type statuses)."""
    inj = get(f'{ESPN}/injuries') or {}
    out = {}   # (team, normalized name) -> status
    for blk in inj.get('injuries') or []:
        for it in blk.get('injuries') or []:
            a = it.get('athlete') or {}
            pos = ((a.get('position') or {}).get('abbreviation') or '').upper()
            if pos != 'QB':
                continue
            t = ((a.get('team') or {}).get('abbreviation') or (blk.get('team') or {}).get('abbreviation') or '').upper()
            out[(ESPN2NFLV.get(t, t), norm(a.get('displayName') or ''))] = it.get('status') or ''
    if not inj.get('injuries'):
        notes.append('ESPN injury feed empty or unreachable: starting QBs are the schedule\'s projections')
    log(f'ESPN injury list: {len(out)} QBs listed')
    R = pd.read_parquet(os.path.join(DATA, f'roster_weekly_{SEASON}.parquet'))
    R = R[(R.season == SEASON) & (R.position == 'QB')]
    R = R[R.week == R.week.max()]
    P = pd.read_parquet(os.path.join(DATA, f'stats_player_week_{SEASON}.parquet'))
    pcol = 'player_id' if 'player_id' in P.columns else 'gsis_id'
    att = P[P.season == SEASON].groupby(pcol)['attempts'].sum() if 'attempts' in P.columns else pd.Series(dtype=float)
    BAD = ('out', 'doubtful', 'injured reserve', 'ir', 'physically unable', 'suspension', 'reserve')
    by_name, notes_ = {}, {}
    wk = G[(G.season == SEASON) & (G.week == week) & (G.game_type == 'REG')]
    for _, g in wk.iterrows():
        if RUN == 'sat' and pd.notna(g.result):
            continue
        for team, qn in ((g.away_team, g.away_qb_name), (g.home_team, g.home_qb_name)):
            st = out.get((team, norm(qn)), '')
            if not st or not any(st.lower().startswith(b) for b in BAD):
                if st and st.lower() != 'active':
                    notes_[team] = f'{qn} listed {st} on ESPN; still the projected starter'
                continue
            cand = R[(R.team == team) & (R.full_name.map(norm) != norm(qn))].copy()
            cand = cand[~cand.full_name.map(lambda n: any(out.get((team, norm(n)), '').lower().startswith(b) for b in BAD))]
            if cand.empty:
                notes_[team] = f'{qn} listed {st} on ESPN, but no other active QB found; kept'
                continue
            cand['att'] = cand.gsis_id.map(att).fillna(0)
            pick = cand.sort_values('att', ascending=False).iloc[0]
            by_name[team] = pick.full_name
            notes_[team] = f'{qn} listed {st} on ESPN -> {pick.full_name} ({int(pick.att)} pass attempts this season)'
    json.dump(by_name, open(os.path.join(OUT, 'qb_overrides_by_name.json'), 'w'), indent=1)
    json.dump(notes_, open(os.path.join(OUT, 'qb_overrides.json'), 'w'), indent=1)
    for t, n in notes_.items():
        log(f'QB {t}: {n}')
    # GUARD 2: every override must be an exact roster name (ratings_v2.py silently ignores anything else)
    names = set(R.team + '|' + R.full_name)
    bad = [f'{t}: {n}' for t, n in by_name.items() if f'{t}|{n}' not in names]
    if bad:
        raise RuntimeError('QB override names not on the roster: ' + ', '.join(bad))
    return by_name, notes_


# ---------- 5. extra PDF pages ----------
def formula_totals(G, week):
    """Dec 16 2026, matched to the Claude task's numbers on Week 15 (16 of 16): current season = every completed game
    before this week (regular season + playoffs); last season = completed REGULAR-season games; avg = (n*cur + 4*last)/(n + 4)."""
    def tab(x):
        rows = []
        for _, r in x.iterrows():
            rows += [(r.away_team, r.away_score, r.home_score), (r.home_team, r.home_score, r.away_score)]
        d = pd.DataFrame(rows, columns=['t', 'pf', 'pa'])
        return d.groupby('t').agg(n=('pf', 'size'), pf=('pf', 'mean'), pa=('pa', 'mean'))
    cur = tab(G[(G.season == SEASON) & G.result.notna() & ((G.week < week) | (RUN == 'sat'))])   # Saturday: this week's finals count too (Claude Sat task rule)
    last = tab(G[(G.season == SEASON - 1) & G.result.notna() & (G.game_type == 'REG')])

    def blend(t):
        c = cur.loc[t] if t in cur.index else None
        l = last.loc[t] if t in last.index else None
        if c is None and l is None:
            return None
        if l is None:
            return c.pf, c.pa
        if c is None:
            return l.pf, l.pa
        n = c.n
        return (n * c.pf + 4 * l.pf) / (n + 4), (n * c.pa + 4 * l.pa) / (n + 4)
    res = {}
    for _, g in G[(G.season == SEASON) & (G.week == week) & (G.game_type == 'REG')].iterrows():
        a, h = blend(g.away_team), blend(g.home_team)
        if not a or not h:
            res[g.game_id] = None
            continue
        he, ae = (h[0] + a[1]) / 2, (a[0] + h[1]) / 2
        ft = round(he + ae, 1)
        mt = g.total_line if pd.notna(g.total_line) else None
        diff = None if mt is None else round(ft - mt, 1)
        res[g.game_id] = dict(apf=a[0], apa=a[1], hpf=h[0], hpa=h[1], ae=ae, he=he, ft=ft, mt=mt, diff=diff,
                              lean='—' if not diff else ('Over' if diff > 0 else 'Under'))
    return res


def upgraded_totals():
    """{game_id: total} for the coming week from scripts/nfl_totals.py."""
    sys.path.insert(0, os.path.dirname(os.path.abspath(__file__))); import nfl_totals as NT
    p = json.load(open(os.path.join(REPO, 'data', 'watch', 'nfl_totals_params.json')))
    return {r['id']: r['new'] for r in NT.predict(REPO, *NT.load(SEASON - NT.SPAN, SEASON), NOW, p)}


def saved_results():
    """Every saved (non-'rebuilt') '<SEASON> Week N Results' sheet -> rows with week number."""
    files = ls(WEEKLY_PICKS)
    out = []
    for f in files:
        m = re.match(rf'^{SEASON} Week (\d+) Results$', f['name'])
        if m and f['mimeType'].endswith('spreadsheet'):
            for r in sheet_rows(f['id']):
                r['_week'] = int(m.group(1)); out.append(r)
    return files, out


def picks_sheet(files, week, sat=False):
    pat = re.compile(rf'^{SEASON} Week {week} Picks — Saturday update \(' if sat else rf'^{SEASON} Week {week} Picks \(')
    c = [f for f in files if pat.match(f['name']) and 'preliminary' not in f['name'].lower() and f['mimeType'].endswith('spreadsheet')]
    return max(c, key=lambda f: f['createdTime']) if c else None


def wl(rows, col, best=None):
    sub = [r for r in rows if best is None or '★' in (r.get(best) or '')]
    return [sum(1 for r in sub if (r.get(col) or '').strip() == '✓'), sum(1 for r in sub if (r.get(col) or '').strip() == '✗')]


def record_into_ytd(res_rows, week):
    y = json.load(open(os.path.join(OUT, 'ytd.json')))
    if not res_rows:
        y['label'] = 'Saved picks graded from Wk 7 on'
    else:
        wks = sorted({r['_week'] for r in res_rows})
        a, b, s = wl(res_rows, 'Wed Win'), wl(res_rows, 'Wed Win', 'Wed Best Pick'), wl(res_rows, 'Wed ATS')
        first = wks[0]
        rb = [w for w in y.get('by_week', []) if w['week'] < first]
        rb_all = [sum(w['all'][0] for w in rb), sum(w['all'][1] for w in rb)]
        rb_best = [sum(w['best'][0] for w in rb), sum(w['best'][1] for w in rb)]
        lab = f"Saved Wed picks (Wk {first}–{wks[-1]}): Best Picks {b[0]}–{b[1]} · all {a[0]}–{a[1]}"
        if SEASON == 2026 and first == 7:   # the Claude task's fixed wording: rebuilt with the hindsight QBs it used then
            lab += " | Rebuilt Wks 1–6: Best Picks 19–9 · all 65–27 · backtest 77%"
        elif rb:
            lab += f" | Rebuilt Wks 1–{first - 1}: Best Picks {rb_best[0]}–{rb_best[1]} · all {rb_all[0]}–{rb_all[1]} · backtest 77%"
        y['label'] = lab
        y['saved'] = {'weeks': f'{first}–{wks[-1]}', 'all': a, 'best': b, 'ats': s}
    json.dump(y, open(os.path.join(OUT, 'ytd.json'), 'w'), indent=1)
    log('record:', y['label'])
    return y


def winpct_rows(res_rows, files):
    """(week, win %, ✓/✗, best) per graded saved Wednesday pick; win % from the Results sheet or that week's picks sheet."""
    cache, out = {}, []
    for r in res_rows:
        res = (r.get('Wed Win') or '').strip()
        if res not in ('✓', '✗'):
            continue
        wp = num(r.get('Wed Win %'))
        if wp is None:
            w = r['_week']
            if w not in cache:
                f = picks_sheet(files, w)
                cache[w] = {(x.get('Away', '').replace(' *', '').strip(), x.get('Home', '').replace(' *', '').strip()): num(x.get('Win %'))
                            for x in (sheet_rows(f['id']) if f else [])}
            wp = cache[w].get(((r.get('Away') or '').replace(' *', '').strip(), (r.get('Home') or '').replace(' *', '').strip()))
        if wp is None:
            continue
        if wp <= 1:
            wp *= 100
        out.append((r['_week'], wp, res == '✓', '★' in (r.get('Wed Best Pick') or '')))
    return out


def extra_pages(path, week, ft, G, wp_rows, ytd):
    from reportlab.lib.pagesizes import letter, landscape
    from reportlab.platypus import SimpleDocTemplate, Table, TableStyle, Paragraph, Spacer, PageBreak
    from reportlab.lib.styles import getSampleStyleSheet
    from reportlab.lib import colors
    ss = getSampleStyleSheet(); H = ss['Heading2']; P = ss['BodyText']; P.fontSize = 8; P.leading = 10
    ST = TableStyle([('BACKGROUND', (0, 0), (-1, 0), colors.HexColor('#1f2a44')), ('TEXTCOLOR', (0, 0), (-1, 0), colors.white),
                     ('FONTSIZE', (0, 0), (-1, -1), 9), ('GRID', (0, 0), (-1, -1), 0.4, colors.HexColor('#d1d5db')),
                     ('ALIGN', (1, 0), (-1, -1), 'CENTER'), ('ROWBACKGROUNDS', (0, 1), (-1, -1), [colors.white, colors.HexColor('#f3f4f6')])])
    bands = [('50–59%', 50, 60), ('60–69%', 60, 70), ('70–79%', 70, 80), ('80%+', 80, 101)]

    def row(lab, xs):
        if not xs:
            return [lab, '0', '—', '—', '—', '—']
        w = sum(1 for x in xs if x[2]); n = len(xs); hit = 100 * w / n; avg = sum(x[1] for x in xs) / n
        return [lab, str(n), f'{w}–{n - w}', f'{hit:.0f}%', f'{avg:.0f}%', f'{hit - avg:+.0f}']
    els = [Paragraph(f'Pick Record by Win % Range — {SEASON} saved picks', H)]
    if wp_rows:
        t = [['Win % range', 'Picks', 'W–L', 'Hit %', 'Avg model %', 'Gap (pts)']]
        t += [row(l, [x for x in wp_rows if lo <= x[1] < hi]) for l, lo, hi in bands]
        t += [row('All picks', wp_rows), row('Best Picks ★', [x for x in wp_rows if x[3]])]
        els += [Table(t, style=ST, colWidths=[110, 60, 70, 60, 80, 70]), Spacer(1, 12)]
        lw = max(x[0] for x in wp_rows)
        last = [x for x in wp_rows if x[0] == lw]
        t2 = [['Win % range', 'W–L']] + [[l, (lambda xs: f"{sum(1 for x in xs if x[2])}–{sum(1 for x in xs if not x[2])}" if xs else '—')(
            [x for x in last if lo <= x[1] < hi])] for l, lo, hi in bands]
        els += [Paragraph(f'Last week ({ROUND.get(lw, f'Week {lw}')})', ss['Heading3']), Table(t2, style=ST, colWidths=[110, 70])]
        saved = (ytd or {}).get('saved') or {}
        allw = [sum(1 for x in wp_rows if x[2]), sum(1 for x in wp_rows if not x[2])]
        if saved and saved.get('all') != allw:
            notes.append(f"pick record page counts {allw[0]}–{allw[1]} but the saved record is {saved['all'][0]}–{saved['all'][1]} (a pick with no win % found)")
    else:
        els.append(Paragraph('No graded saved picks yet this season.', P))
    els.append(Spacer(1, 10))
    els.append(Paragraph('Saved Wednesday picks from Week 7 on. Week 7 win %s used the pre-Oct 22 scale (1–4 pts higher). A well-calibrated '
                         'model wins about as often as its win % says; with 30+ picks in a range, a gap below −5 pts means the model is '
                         'overconfident there; small samples swing a lot.', P))
    els.append(PageBreak())
    els.append(Paragraph('Projected Totals (upgraded formula)', H))
    t = [['Kickoff', 'Game', 'Away PPG/PA', 'Home PPG/PA', 'Away exp', 'Home exp', 'Formula Total', 'Market', 'Diff', 'Lean']]
    wk = G[(G.season == SEASON) & (G.week == week) & (G.game_type == 'REG')].sort_values(['gameday', 'gametime'])
    for _, g in wk.iterrows():
        f = ft.get(g.game_id)
        k = kickoff(g)
        if not f:
            t.append([k, f'{g.away_team} @ {g.home_team}'] + ['—'] * 8); continue
        t.append([k, f'{g.away_team} @ {g.home_team}', f"{f['apf']:.1f} / {f['apa']:.1f}", f"{f['hpf']:.1f} / {f['hpa']:.1f}",
                  f"{f['ae']:.1f}", f"{f['he']:.1f}", f"{f['ft']:.1f}", '—' if f['mt'] is None else f"{f['mt']:g}",
                  '—' if f['diff'] is None else f"{f['diff']:+.1f}", f['lean']])
    els.append(Table(t, style=ST, repeatRows=1))
    els.append(Spacer(1, 8))
    els.append(Paragraph('Opponent-adjusted scoring, quarterbacks, pace, injuries and wind. PPG/PA and expected points are season averages, shown for reference, and do not '
                         'add up to the total. Backtest 2020–26: 10.5 pts average miss, market 10.3. No Over/Under lean: its sides did not win.', P))
    SimpleDocTemplate(path, pagesize=landscape(letter), leftMargin=36, rightMargin=36, topMargin=30, bottomMargin=30).build(els)


def kickoff(g):
    try:
        t = datetime.strptime(f'{g.gameday} {g.gametime}', '%Y-%m-%d %H:%M').replace(tzinfo=ET).astimezone(CT)
        return t.strftime('%a %-m/%-d %-I:%M %p')
    except Exception:
        return str(g.gameday)


def recalc(xlsx):
    """LibreOffice works out every formula; returns the path of the calculated copy (always the same path)."""
    lo = os.path.join(TMP, 'lo'); os.makedirs(os.path.join(lo, 'user'), exist_ok=True)
    open(os.path.join(lo, 'user', 'registrymodifications.xcu'), 'w').write(
        '<?xml version="1.0" encoding="UTF-8"?><oor:items xmlns:oor="http://openoffice.org/2001/registry" '
        'xmlns:xs="http://www.w3.org/2001/XMLSchema" xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance">'
        '<item oor:path="/org.openoffice.Office.Calc/Formula/Load"><prop oor:name="OOXMLRecalcMode" oor:op="fuse"><value>0</value></prop></item>'
        '</oor:items>')
    rc = os.path.join(TMP, 'recalc'); os.makedirs(rc, exist_ok=True)
    run('soffice', f'-env:UserInstallation=file://{lo}', '--headless', '--calc', '--convert-to', 'xlsx:Calc MS Excel 2007 XML', '--outdir', rc, xlsx)
    out = os.path.join(rc, os.path.basename(xlsx))
    from openpyxl import load_workbook
    errs = sum(1 for ws in load_workbook(out, data_only=True) for row in ws.iter_rows(values_only=True)
               for v in row if isinstance(v, str) and re.match(r'^#(REF|DIV/0|VALUE|NAME|N/A|NUM|NULL)', v))
    if errs:
        raise RuntimeError(f'{errs} formula errors after recalculation')
    return out


def upgraded(week, by_name):
    """{game id: home margin} from the upgraded model (nfl_next.py), with this run's starting QB changes."""
    import nfl_next as X
    p = json.load(open(os.path.join(REPO, 'data', 'watch', 'nfl_next_params.json'))); g = X.games(os.path.join(DATA, 'games.csv') if week > 18 else None)      # playoffs: this run's schedule, where the round counts as a week
    R = pd.read_parquet(os.path.join(DATA, f'roster_weekly_{SEASON}.parquet')); ids = {(X.FX.get(t, t), n): i for t, n, i in zip(R.team, R.full_name, R.gsis_id)}
    now = (g.season == SEASON) & (g.week == week)
    for t, n in by_name.items():
        t = X.FX.get(t, t)
        for side in ('home', 'away'):
            g.loc[now & (g[side + '_team'] == t), [side + '_qb_id', side + '_qb_name']] = [ids.get((t, n)), n]
    T, Q = X.load_pbp(range(SEASON - 6, SEASON + 1))
    return {r.game_id: float(r.margin) for r in X.predict(g, T, Q, SEASON, week, p).itertuples()}


def learned_margins(xlsx, xlsx_rc, G, week, by_name, use=None):
    """Self-learning (learn.py). Logs this model's margins next to the upgraded model's; when the upgraded one has earned the job, its
    margin goes into the workbook, and win %, spread pick, stars and the PDF all follow from it. Projected totals don't change."""
    sys.path.insert(0, os.path.dirname(os.path.abspath(__file__))); import learn, nfl_live
    from openpyxl import load_workbook
    use = use or learn.use(REPO, 'nfl'); ids, kick = {}, {}
    for _, g in G[(G.season == SEASON) & (G.week == week) & (G.game_type == 'REG')].iterrows():
        ids[(nfl_live.NAME.get(g.away_team), nfl_live.NAME.get(g.home_team))] = g.game_id
        try:
            kick[g.game_id] = datetime.strptime(f'{g.gameday} {g.gametime}', '%Y-%m-%d %H:%M').replace(tzinfo=ET).astimezone(CT).strftime('%Y-%m-%d %H:%M')
        except ValueError:
            pass       # no kickoff time yet
    calc = load_workbook(xlsx_rc, data_only=True)['Matchups']; col = {c.value: c.column for c in calc[7] if c.value}; rows = {}
    for r in range(8, calc.max_row + 1):
        if not calc.cell(r, 2).value:
            break
        k = ids.get(tuple(nfl_live.Live.clean(calc.cell(r, col[x]).value) for x in ('Away', 'Home')))      # drops the * on a backup QB's team
        if not k:
            problems.append(f"no schedule game for {calc.cell(r, col['Away']).value} @ {calc.cell(r, col['Home']).value}")
        else:
            rows[k] = (r, float(calc.cell(r, col['Proj Home']).value), float(calc.cell(r, col['Proj Away']).value))
    if not SHADOW and not TEST:
        f = os.path.join(REPO, 'data', 'nfl', 'both.json')
        try:
            both = json.load(open(f))
        except Exception:
            both = {}
        for k, (_, h, a) in rows.items():
            at = datetime.now(CT).strftime('%Y-%m-%d %H:%M')
            if k not in both and (k not in kick or at < kick[k]):       # Jan 2 2027: never after kickoff
                both[k] = dict(old=round(h - a, 2), logged=at, **({'kick': kick[k]} if k in kick else {}))
        json.dump(both, open(f, 'w'), indent=0)
    if use != 'new':
        return
    try:
        new = upgraded(week, by_name)
        if set(rows) - set(new):
            raise RuntimeError('no upgraded margin for ' + ', '.join(sorted(set(rows) - set(new))))
    except Exception as e:
        problems.append(f'picks use the OLD NFL model, the upgraded one failed: {e}'); return
    wb = load_workbook(xlsx); ws = wb['Matchups']
    for k, (r, h, a) in rows.items():
        t, m = h + a, new[k]
        ws.cell(r, col['Proj Home']).value = round((t + m) / 2, 3); ws.cell(r, col['Proj Away']).value = round((t - m) / 2, 3)
        w = ws.cell(r, col['Why']); why = re.split(r' ?Model (?:has it|likes) ', str(w.value or ''))[0]
        if (h - a >= 0) != (m >= 0):
            fav = nfl_live.Live.clean(calc.cell(r, col['Home' if m >= 0 else 'Away']).value); why = f'The upgraded model has the {fav} by {abs(m):.1f}.'
        w.value = why
    wb.save(xlsx); recalc(xlsx); log(f'upgraded NFL model used for {len(rows)} games')


# ---------- 6. picks from the recalculated workbook ----------
def picks_from_workbook(xlsx, ft, G, week):
    from openpyxl import load_workbook
    ws = load_workbook(xlsx, data_only=True)['Matchups']
    hdr = [c.value for c in ws[7]]
    wk = G[(G.season == SEASON) & (G.week == week) & (G.game_type == 'REG')].sort_values(['gameday', 'gametime'])
    rows = []
    for r in ws.iter_rows(min_row=8, values_only=True):
        if not r[1]:
            break
        d = dict(zip(hdr, r))
        rows.append(d)
    if len(rows) != len(wk):
        problems.append(f'workbook has {len(rows)} games, schedule has {len(wk)}')
    out = []
    for d, (_, g) in zip(rows, wk.iterrows()):
        f = ft.get(g.game_id) or {}
        pct = lambda v: '' if v is None else f'{round(float(v) * 100)}%'
        out.append({'Kickoff': str(d['Kickoff (CT)'] or '').replace('\n', ' '), 'Away': d['Away'], 'Home': d['Home'],
                    'Proj Away': round(float(d['Proj Away']), 1), 'Proj Home': round(float(d['Proj Home']), 1),
                    'Probable Winner': d['Probable Winner'], 'Win %': pct(d['Win %']), 'Confidence': d['Confidence'],
                    'Moneyline': str(d['Moneyline'] or '').replace('\n', ' / '), 'Vegas Win % (pick)': pct(d['Vegas Win % (pick)']),
                    'Spread': d['Spread'], 'Spread Pick': d['Spread Pick'], 'Cover %': pct(d['Cover %']),
                    'Model vs Vegas': d['Model vs Vegas'], 'Why': d['Why'],
                    'Formula Total': f.get('ft', ''), 'Market Total': f.get('mt', '') if f.get('mt') is not None else '', 'Total Lean': '', 'Total Model': 'upgraded' if f.get('up') else '',
                    '_gid': g.game_id, '_started': pd.notna(g.result) or kickoff_dt(g) <= NOW})
    return out


def kickoff_dt(g):
    try:
        return datetime.strptime(f'{g.gameday} {g.gametime}', '%Y-%m-%d %H:%M').replace(tzinfo=ET).astimezone(CT)
    except Exception:
        return NOW + timedelta(days=7)


def compare(mine, sheet_file, label):
    """Shadow check: every game against the Claude task's saved sheet."""
    if not sheet_file:
        notes.append(f'no Claude {label} sheet to compare with'); return None
    key = lambda a, h: (str(a).replace(' *', '').strip(), str(h).replace(' *', '').strip())   # ' *' marks a backup / changed QB
    theirs = {key(r.get('Away', ''), r.get('Home', '')): r for r in sheet_rows(sheet_file['id'])}
    log(f"\n=== shadow vs Claude: {sheet_file['name']} ===")
    n = same = 0; diffs = []
    for m in mine:
        t = theirs.get(key(m['Away'], m['Home']))
        if not t:
            continue
        n += 1; d = []
        if abs(m['Proj Away'] - (num(t.get('Proj Away')) or -99)) > 0.15 or abs(m['Proj Home'] - (num(t.get('Proj Home')) or -99)) > 0.15:
            d.append(f"proj {m['Proj Away']}-{m['Proj Home']} vs {t.get('Proj Away')}-{t.get('Proj Home')}")
        if str(m['Away']).strip() != str(t.get('Away', '')).strip() or str(m['Home']).strip() != str(t.get('Home', '')).strip():
            d.append(f"QB marks {m['Away']} @ {m['Home']} vs {t.get('Away')} @ {t.get('Home')}")
        for k in ('Probable Winner', 'Win %', 'Confidence', 'Spread Pick'):
            if str(m[k]).strip() != str(t.get(k, '')).strip():
                d.append(f"{k} {m[k]} vs {t.get(k)}")
        if num(t.get('Formula Total')) is not None and m['Formula Total'] != '' and abs(float(m['Formula Total']) - num(t.get('Formula Total'))) > 0.15:
            d.append(f"formula total {m['Formula Total']} vs {t.get('Formula Total')}")
        if d:
            diffs.append(f"{m['Away']} @ {m['Home']}: " + '; '.join(d))
        else:
            same += 1
        log(f"{m['Away']:>14} @ {m['Home']:<14} " + ('MATCH' if not d else '; '.join(d)))
    log(f'{same} of {n} games match')
    return dict(sheet=sheet_file['name'], games=n, match=same, diffs=diffs)


def test_compare(L, files, graded, clv_graded):
    """--grade-week check: the repo's grade against the Claude task's Drive Results sheet and CLV Results files."""
    if graded:
        f = next((f for f in files if f['name'] == f"{SEASON} Week {graded['week']} Results"), None)
        theirs = {(r['Away'].replace(' *', '').strip(), r['Home'].replace(' *', '').strip()): r for r in (sheet_rows(f['id']) if f else [])}
        log(f"\n=== grade check vs Drive '{f['name'] if f else 'none'}' ===")
        same = 0
        for r in graded['rows']:
            t = theirs.get((r['Away'], r['Home']), {})   # both use team nicknames
            d = [k for k in ('Wed Pick', 'Wed Win %', 'Wed Best Pick', 'Wed Win', 'Wed Spread Pick', 'Wed ATS', 'Sat Pick', 'Sat Win', 'Sat ATS')
                 if str(r[k]).strip() != str(t.get(k, '')).strip()]
            fin = (t.get('Final') or '').replace(' ', '')
            same += not d
            log(f"{r['Away']:>4} @ {r['Home']:<4} " + ('MATCH' if not d else '; '.join(f"{k} {r[k]!r} vs {t.get(k)!r}" for k in d)) + f"   ({r['Final']} / {fin})")
        log(f"{same} of {len(graded['rows'])} games match")
        summary_lines.append(f"grade check week {graded['week']}: {same} of {len(graded['rows'])} match")
    dn = {f['name']: f for f in L.drive_clv()}
    for tag, res, dres in clv_graded:
        f = dn.get(dres) if dres else dn.get(f"NFL CLV Results ({tag.replace('_', ' ')}) data.csv")
        if not f:
            log(f'CLV {tag}: no Drive results to compare'); continue
        theirs = {r['game_key']: r for r in L.drive_csv(f)}
        same, n = 0, 0
        log(f"\n=== CLV check vs Drive '{f['name']}' ===")
        for r in res:
            t = theirs.get(r['game_key'])
            if not t:
                continue
            n += 1
            d = [k for k in ('side_spread_close', 'clv_pts', 'beat_close', 'side_result') if num(r[k]) != num(t[k]) and str(r[k]) != str(t[k])]
            same += not d
            if d:
                log(f"{r['game_key']}: " + '; '.join(f"{k} {r[k]!r} vs {t[k]!r}" for k in d))
        log(f'{same} of {n} rows match')
        summary_lines.append(f"CLV check {tag}: {same} of {n} match")


summary_lines = []


def grade_last(G, week, fake=None):
    sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
    import nfl_live
    nfld = os.path.join(ART, 'data_nfl') if TEST else os.path.join(REPO, 'data', 'nfl')
    if TEST and os.path.isdir(os.path.join(REPO, 'data', 'nfl')) and not os.path.isdir(nfld):
        shutil.copytree(os.path.join(REPO, 'data', 'nfl'), nfld)
    if fake:      # the stand-in for Week 18 needs saved picks to grade
        for r in ('wed', 'sat'):
            p = os.path.join(nfld, 'picks', f'{SEASON}_wk{fake:02d}_{r}.csv')
            if os.path.exists(p):
                shutil.copy(p, p.replace(f'wk{fake:02d}', 'wk18'))
    L = nfl_live.Live(sys.modules[__name__], nfld, TEST); files = ls(WEEKLY_PICKS); graded, clv = None, []
    if RUN == 'wed' or GRADE_WEEK:
        graded = L.grade_week(G, files, week, force=bool(GRADE_WEEK))
        clv = L.grade_clv(G, force_week=GRADE_WEEK)
        if GRADE_WEEK:
            test_compare(L, files, graded, clv)
    return L, files, graded, clv


def main():
    log(f'NFL {RUN} run, {"shadow" if SHADOW else "test" if TEST else "live"}, {NOW:%Y-%m-%d %H:%M} CT, season {SEASON}')
    scripts()
    data()
    G = pd.read_csv(os.path.join(DATA, 'games.csv'))
    reg = G[(G.season == SEASON) & (G.game_type == 'REG')]
    left, fake = reg[reg.result.isna()], None
    if FAKE:
        G, fake = fake_playoffs(G); left = left.iloc[:0]
    post = left.empty
    # Saturday evening in the regular season, Saturday morning in the playoffs. Jan 1 2027: also the morning in a regular-season week with a
    # Saturday game (mid-December on): those kicked off before the evening update, so they never got one.
    satgames = not post and any(k.date() == TODAY and k > NOW for k in (kickoff_dt(g) for _, g in left[left.week == left.week.min()].iterrows()))
    if AUTO and RUN == 'sat' and not (satgames if NOW.hour < 15 and not post else post == (NOW.hour < 15)):
        log(f"the Saturday {'morning run is for the playoffs and weeks with a Saturday game' if NOW.hour < 15 else 'evening run is for the regular season'}: nothing to do"); return
    if post:
        week, G = playoff_round(G); left = G[(G.season == SEASON) & (G.week == week)]
        if week is None:
            if RUN == 'wed' and not SHADOW:      # no round to pick this week: still grade the last one (Week 18's too, if the feed is late)
                done = G[(G.season == SEASON) & (G.game_type == 'REG') & G.result.notna()]
                L, files, graded, _ = grade_last(G, int(done.week.max())); rows = L.results_rows(files)
                if graded:
                    L.record(rows, winpct_rows(rows, files), L.clv_summary())
            log('no playoff games to pick')
            if problems:
                raise SystemExit('PROBLEMS: ' + '; '.join(problems))
            return
        round_names()
    else:
        week = int(left.week.min())
    if RUN == 'sat' and all(kickoff_dt(g) <= NOW for _, g in left[left.week == week].iterrows()):
        log('every game this week has kicked off: nothing to update'); return
    log(f'week {week}' + (f' ({ROUND[week]})' if post else ''))
    by_name, qbnotes = qb_check(G, week)
    run(sys.executable, '-I', os.path.join(SCR, 'teams.py'), DATA, os.path.join(OUT, 'teams.csv'), os.path.join(OUT, 'team_games.csv'),
        f'{SEASON - 2},{SEASON - 1},{SEASON}')
    # GUARD 1: completed games with no play-by-play (this week's Thu/Sat games may legitimately lag)
    dropped = [x for x in open(os.path.join(OUT, 'teams_dropped.txt')).read().split(',') if x.strip()]
    earlier = [x for x in dropped if x.startswith(f'{SEASON}_') and int(x.split('_')[1]) < week]
    if earlier:
        raise RuntimeError('play-by-play missing for completed games: ' + ', '.join(earlier))
    run(sys.executable, '-I', os.path.join(SCR, 'players.py'), DATA, OUT)
    run(sys.executable, '-I', os.path.join(SCR, 'ratings_v2.py'), DATA, os.path.join(DATA, 'games.csv'), OUT, week,
        os.path.join(OUT, 'qb_overrides_by_name.json'))
    mv = pd.read_csv(os.path.join(OUT, 'matchups_v2.csv'))
    for t, n in by_name.items():   # GUARD 2b: the overrides actually took
        side = mv[(mv.game_id.str.contains(f'_{t}_') | mv.game_id.str.endswith(f'_{t}'))]
        if not side.empty and n not in set(side.away_starter) | set(side.home_starter):
            raise RuntimeError(f'QB override for {t} ({n}) did not reach matchups_v2.csv')
    live = json.load(open(os.path.join(OUT, 'model_v2_live.json')))
    if float(live.get('SD', 0)) < 15.5:   # GUARD 3
        raise RuntimeError(f"model_v2_live.json SD is {live.get('SD')}, expected >= 15.5 (old model_v2.json?)")
    L = graded = None; clv_graded = []
    if SHADOW:
        files, res_rows = saved_results()
    else:   # live / test: grade first, so the record and the win % page include last week (the Claude Wednesday task's order)
        L, files, graded, clv_graded = grade_last(G, GRADE_WEEK or week - 1, fake)
        res_rows = L.results_rows(files)
    ytd = record_into_ytd(res_rows, week)
    sfx = '_SatUpdate' if RUN == 'sat' else ''
    xlsx = os.path.join(OUT, f'NFL_Team_Stats_Last25_{TODAY:%Y-%m-%d}{sfx}.xlsx')
    long_asof = f"{NOW:%A, %B %-d, %Y}" + (f" ({NOW:%-I:%M %p} CT update — final Friday injury reports)" if RUN == 'sat' else '')
    short_asof = f"{NOW:%b %-d, %Y}" + (' (Sat update)' if RUN == 'sat' else '')
    run(sys.executable, '-I', os.path.join(SCR, 'build.py'), DATA, OUT, xlsx, long_asof, week, short_asof)
    # LibreOffice recalculation (the workbook is all formulas; openpyxl writes no cached values)
    xlsx_rc = recalc(xlsx)
    learned_margins(xlsx, xlsx_rc, G, week, by_name)
    shutil.copy(xlsx_rc, xlsx)
    report_asof = (f"Saturday update · final Friday injury reports · lines as of {NOW:%a %b %-d}" if RUN == 'sat'
                   else f"Through Week {min(week - 1, 18)} · lines as of {NOW:%a %b %-d}")
    pdf5 = os.path.join(OUT, 'report5.pdf')
    run(sys.executable, '-I', os.path.join(SCR, 'report.py'), xlsx, OUT, pdf5, report_asof)
    ft = formula_totals(G, week)
    try:                                 # Jan 1 2027: the upgraded total (scripts/nfl_totals.py: ratings, QBs, pace, injuries, wind); the average stays as the fallback
        new = upgraded_totals()
        for k, f in ft.items():
            if f:
                f['lean'] = '—'          # no total lean: no formula's sides have won
                if k in new:
                    f.update(ft=new[k], up=1); f['diff'] = None if f['mt'] is None else round(f['ft'] - f['mt'], 1)
        log(f"totals: upgraded formula on {sum(1 for f in ft.values() if f and f.get('up'))} of {len(ft)} games")
    except Exception as e:
        notes.append(f'upgraded totals failed, points average used ({str(e)[:160]})')
    wp_rows = winpct_rows(res_rows, files)
    extra = os.path.join(OUT, 'extra.pdf')
    extra_pages(extra, week, ft, G, wp_rows, ytd)
    from pypdf import PdfWriter, PdfReader
    pdf = os.path.join(OUT, f'NFL_Week{week}_Briefing_{TODAY:%Y-%m-%d}{sfx}.pdf')
    w_ = PdfWriter()
    for p in (pdf5, extra):
        for pg in PdfReader(p).pages:
            w_.add_page(pg)
    w_.write(pdf)
    npages = len(PdfReader(pdf).pages)
    if npages != 7:
        problems.append(f'briefing has {npages} pages, expected 7')
    picks = picks_from_workbook(xlsx, ft, G, week)
    if RUN == 'sat':
        picks = [p for p in picks if not p['_started']]
    cols = ['Kickoff', 'Away', 'Home', 'Proj Away', 'Proj Home', 'Probable Winner', 'Win %', 'Confidence', 'Moneyline',
            'Vegas Win % (pick)', 'Spread', 'Spread Pick', 'Cover %', 'Model vs Vegas', 'Why', 'Formula Total', 'Market Total', 'Total Lean', 'Total Model']
    pcsv = os.path.join(OUT, f'picks_{TODAY:%Y-%m-%d}_{RUN}.csv')
    with open(pcsv, 'w', newline='', encoding='utf-8') as fh:
        w = csv.DictWriter(fh, fieldnames=cols, extrasaction='ignore'); w.writeheader(); w.writerows(picks)
    for p in (pdf, xlsx, pcsv, os.path.join(OUT, 'qb_overrides.json'), os.path.join(OUT, 'ytd.json')):
        shutil.copy(p, ART)
    best = [f"{p['Probable Winner']} {p['Win %']}" for p in picks if '★' in str(p['Confidence'])]
    log(f"\nBest Picks: {', '.join(best) or 'none'}")
    summary = dict(run=RUN, week=week, games=len(picks), best=best, qb=qbnotes, problems=problems, notes=notes)
    if SHADOW:
        sheet = picks_sheet(files, week, sat=(RUN == 'sat'))
        summary['compare'] = compare(picks, sheet, 'Saturday update' if RUN == 'sat' else 'Wednesday')
        log('shadow run: nothing saved to the repo or Drive (files are in the run artifact)')
    else:
        sheet = picks_sheet(files, week, sat=(RUN == 'sat'))
        if sheet:   # the Claude task still ran (overlap week): informational only
            summary['compare'] = compare(picks, sheet, 'Saturday update' if RUN == 'sat' else 'Wednesday')
        wed_rows = L.saved_picks(files, week, 'wed')[0] if RUN == 'sat' else None
        saved = L.save_picks(picks, week, RUN, G, wed_rows)
        L.log_clv(saved, G, week, RUN)
        for p in (pdf, xlsx):
            shutil.copy(p, os.path.join(L.D, 'briefings', os.path.basename(p)))
        rec = L.record(res_rows, wp_rows, L.clv_summary())
        summary['record'] = rec
        log(L.clv_line(rec['clv'].get('Wed'), 'Wed picks'))
        log(f"live run: saved under {'_nfl_run/data_nfl (test, not committed)' if TEST else 'data/nfl'}")
        if TEST:   # show what a live run would commit (artifacts can't always be downloaded)
            for root, _, fs in sorted(os.walk(L.D)):
                for fn in sorted(fs):
                    fp = os.path.join(root, fn); rel = os.path.relpath(fp, L.D)
                    log(f'\n--- {rel} ({os.path.getsize(fp):,} bytes) ---')
                    if fn.endswith(('.csv', '.json')):
                        log(''.join(open(fp, encoding='utf-8').readlines()[:4 if fn.endswith('.csv') else 60]))
    json.dump(summary, open(os.path.join(ART, 'summary.json'), 'w'), indent=1, default=str)
    if os.environ.get('GITHUB_STEP_SUMMARY'):
        c = summary.get('compare') or {}
        with open(os.environ['GITHUB_STEP_SUMMARY'], 'a') as fh:
            fh.write(f"### NFL Week {week} {RUN} ({'shadow' if SHADOW else 'test' if TEST else 'live'})\n\n")
            if c:
                fh.write(f"vs Claude sheet **{c['sheet']}**: {c['match']} of {c['games']} games match\n\n")
                fh.writelines(f'- {d}\n' for d in c['diffs'])
            fh.write(f"\nBest Picks: {', '.join(best) or 'none'}\n\n")
            fh.writelines(f'- QB {t}: {n}\n' for t, n in qbnotes.items())
            fh.writelines(f'- note: {n}\n' for n in notes)
            fh.writelines(f'- PROBLEM: {n}\n' for n in problems)
            fh.writelines(f'- {n}\n' for n in summary_lines)
    for n in notes:
        log('note:', n)
    if problems:
        raise SystemExit('PROBLEMS: ' + '; '.join(problems))


if __name__ == '__main__':
    main()
