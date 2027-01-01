"""Daily men's college basketball model run (GitHub Actions).

Replaces the Claude scheduled task "Daily NCAA Basketball Model". The model's code stays
in the owner's Drive ("NCAA Basketball Daily Model" -> scripts) and is downloaded and checked
against MANIFEST.sha256 on every run; it is never copied into this (public) repo.

Each run:
  1. today's slate + the last two days' finals from ESPN
  2. predict.py -> picks + power ratings
  3. double-checks (the ones the Claude task did by hand, done for every game):
     one row per upcoming game; every game's margin and win % recomputed from the power
     ratings (margin = home off - away off + away def - home def + home court, 0 at neutral;
     win % = Phi(margin / 10.7)); every ★ follows the rule (agrees with Vegas, Vegas >= 70,
     model >= 60); 300+ rated teams
  4. saves picks / power / line-movement log to data/cbb/ (a robot login can't create
     files in a personal Drive, so these live here now)
  5. grades yesterday (Results), grades the line-movement log against closing lines,
     updates the season ledger
  6. upserts graded games into the Season Tracker Log (same rules as Season Tracker Sync:
     new key -> append, existing key -> fill blank cells only, never overwrite)
  7. an email (scripts/notify.py) if something needs a look

usage: python3 -I scripts/cbb_daily.py <repo dir> [--shadow]
  --shadow  run steps 1-3, compare with the Claude run's picks file in Drive, write nothing
env: GOOGLE_SA_JSON, GH_TOKEN (for emails), DASH_URL
"""
import sys, os, re, io, csv, json, math, time, hashlib, subprocess, tempfile, urllib.request, urllib.parse
from datetime import datetime, timedelta, date
from zoneinfo import ZoneInfo
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__))); import logcells      # Season Tracker numbers go in as numbers, not text
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import totals_model as TM   # Dec 12 2026: pace x efficiency game totals
import market_layer as ML   # Dec 12 2026: ★ = value pick (model-vs-line gap rule from data/model_eval.json)
from google.oauth2 import service_account
from google.auth.transport.requests import AuthorizedSession

REPO = os.path.abspath(sys.argv[1] if len(sys.argv) > 1 else '.')
SHADOW = '--shadow' in sys.argv
CT = ZoneInfo('America/Chicago')
NOW = datetime.now(CT)
TODAY = NOW.date()
Y1, Y2 = TODAY - timedelta(days=1), TODAY - timedelta(days=2)
SEASON = TODAY.year + 1 if TODAY.month >= 8 else TODAY.year
LABEL = f'{SEASON - 1}-{str(SEASON)[2:]}'
OUT = os.path.join(REPO, 'data', 'cbb')
TMP = tempfile.mkdtemp(prefix='cbb_')
SB = 'https://site.api.espn.com/apis/site/v2/sports/basketball/mens-college-basketball'
DAILY_PICKS, SCRIPTS = '1P8oaadd8DTQcavJ_zEtN8biHso4bDMVZ', '1rdTY7B1p-srAPmahFR_dttjHOlHpTgFB'
CLV_FOLDER = '1nNgr2Cusif40YnDW7oR8pHVtMjeJGwC0'
TRACKER = '1EZUyTMkSO98ZEse6VXqXLCoAlNa8GXXiZ48s-j_aGao'
DASH = os.environ.get('DASH_URL', 'https://kfarris85.github.io/dashboard/')
problems, notes, warnings = [], [], []   # problems fail the run; warnings only send a phone heads-up

S = AuthorizedSession(service_account.Credentials.from_service_account_info(
    json.loads(os.environ['GOOGLE_SA_JSON']),
    scopes=['https://www.googleapis.com/auth/drive.readonly', 'https://www.googleapis.com/auth/spreadsheets']))
# Dec 27 2026: retry short Google outages (a 503 on the season tracker failed a publish run)
from requests.adapters import HTTPAdapter
from urllib3.util.retry import Retry
S.mount('https://', HTTPAdapter(max_retries=Retry(total=5, backoff_factor=2, status_forcelist=[429, 500, 502, 503, 504], allowed_methods=['GET'], raise_on_status=False)))
DRIVE = 'https://www.googleapis.com/drive/v3/files'


# automatic run: GitHub's schedule, or the Dashboard Clock (it starts jobs as github-actions[bot]); a run started by hand always runs
AUTO_RUN = os.environ.get('GITHUB_EVENT_NAME') == 'schedule' or (os.environ.get('GITHUB_EVENT_NAME') == 'workflow_dispatch' and os.environ.get('GITHUB_ACTOR') == 'github-actions[bot]')

def log(*a):
    print(*a, flush=True)


def mdd(d):
    return d.strftime('%b %d')


def fetch_json(url, tries=3):
    for i in range(tries):
        try:
            req = urllib.request.Request(url, headers={'User-Agent': 'Mozilla/5.0 (cbb model)'})
            with urllib.request.urlopen(req, timeout=60) as r:
                return json.load(r)
        except Exception as e:
            if getattr(e, 'code', None) == 404:
                return None
            if i == tries - 1:
                raise
            time.sleep(3 * (i + 1))


def fetch_file(url, path):
    req = urllib.request.Request(url, headers={'User-Agent': 'Mozilla/5.0 (cbb model)'})
    with urllib.request.urlopen(req, timeout=300) as r:
        open(path, 'wb').write(r.read())
    return path


def ls(folder):
    out, tok = [], None
    while True:
        p = {'q': f"'{folder}' in parents and trashed=false", 'pageSize': 1000,
             'fields': 'nextPageToken,files(id,name,mimeType,createdTime,size,webViewLink)'}
        if tok:
            p['pageToken'] = tok
        r = S.get(DRIVE, params=p); r.raise_for_status(); j = r.json()
        out += j.get('files', []); tok = j.get('nextPageToken')
        if not tok:
            return out


def newest(files, pred):
    c = [f for f in files if pred(f['name'])]
    return max(c, key=lambda f: f['createdTime']) if c else None


def dl(f):
    r = S.get(f"{DRIVE}/{f['id']}", params={'alt': 'media'}); r.raise_for_status()
    if f.get('size') and int(f['size']) != len(r.content):
        raise RuntimeError(f"{f['name']}: got {len(r.content)} bytes, Drive says {f['size']}")
    return r.content


def sheet_csv(fid):
    r = S.get(f'https://sheets.googleapis.com/v4/spreadsheets/{fid}/values/A1:AZ'); r.raise_for_status()
    v = r.json().get('values', [])
    return [dict(zip(v[0], row + [''] * (len(v[0]) - len(row)))) for row in v[1:]] if v else []


def read_csv_bytes(b):
    return list(csv.DictReader(io.StringIO(b.decode('utf-8-sig'))))


def write_csv(path, rows, cols):
    os.makedirs(os.path.dirname(path), exist_ok=True)
    with open(path, 'w', newline='') as f:
        w = csv.DictWriter(f, fieldnames=cols, extrasaction='ignore'); w.writeheader()
        for r in rows:
            w.writerow({c: ('' if r.get(c) is None else r.get(c)) for c in cols})


def num(v):
    try:
        v = str(v).strip().replace('%', '').replace('+', '')
        return None if v in ('', '—', 'nan', 'None') else float(v)
    except ValueError:
        return None


def phi(x):
    return 0.5 * (1 + math.erf(x / math.sqrt(2)))


def novig(a, b):
    f = lambda m: (100 / (m + 100)) if m > 0 else (-m / (-m + 100))
    try:
        x, y = f(float(a)), f(float(b))
        return x / (x + y)
    except Exception:
        return None




# ---------- repo-or-Drive lookups (Drive holds everything before the move) ----------
_drive = {}


def drive_files():
    if 'dp' not in _drive:
        _drive['dp'] = ls(DAILY_PICKS)
    return _drive['dp']


def picks_rows(d):
    p = os.path.join(OUT, 'picks', f'{d}.csv')
    if os.path.exists(p):
        return list(csv.DictReader(open(p)))
    f = newest(drive_files(), lambda n: n == f'{LABEL} CBB Picks ({mdd(d)}) data.csv')
    return read_csv_bytes(dl(f)) if f else None


def results_exist(d):
    if os.path.exists(os.path.join(OUT, 'results', f'{d}.csv')):
        return True
    return newest(drive_files(), lambda n: n == f'{LABEL} CBB Results ({mdd(d)})') is not None


# ================= 1-3: slate, predict, checks =================
def scoreboard(d):
    j = fetch_json(f'{SB}/scoreboard?groups=50&limit=400&dates={d.strftime("%Y%m%d")}')
    p = os.path.join(TMP, f'sb_{d}.json'); json.dump(j, open(p, 'w'))
    return j, p


def d1_only(sbt, pt):
    """Dec 24 2026: no picks on games against schools outside Division 1 (data/cbb_d1.json; everything stays if it can't be read)."""
    try:
        d1 = set(json.load(open(os.path.join(REPO, 'data', 'cbb_d1.json')))['teams'])
    except Exception:
        d1 = set()
    if len(d1) < 300:
        return
    ids = lambda e: [str(c['team']['id']) for c in e['competitions'][0]['competitors']]
    keep = [e for e in sbt.get('events', []) if all(i in d1 for i in ids(e))]
    log(f"Division 1 only: {len(sbt.get('events', [])) - len(keep)} games dropped"); sbt['events'] = keep; json.dump(sbt, open(pt, 'w'))


def model_run(sbt, pt, p1, p2, day=None, upgraded=True):
    if day is None:      # the night-before test keeps the slate it was registered with
        d1_only(sbt, pt)
    pre = [e for e in sbt.get('events', []) if ((e.get('status') or {}).get('type') or {}).get('state') == 'pre']
    sc = os.path.join(TMP, 'scripts'); os.makedirs(sc, exist_ok=True)
    files = ls(SCRIPTS)
    for n in ('model.py', 'predict.py', 'dashboard_json.py', 'params.json', 'MANIFEST.sha256'):
        f = newest(files, lambda x, n=n: x == n)
        if not f:
            raise RuntimeError(f'{n} missing from the model scripts folder')
        open(os.path.join(sc, n), 'wb').write(dl(f))   # dl() checks byte size against Drive
    man = dict((l.split()[1].lstrip('*'), l.split()[0]) for l in open(os.path.join(sc, 'MANIFEST.sha256')) if len(l.split()) == 2)
    for n in ('model.py', 'predict.py', 'params.json', 'dashboard_json.py'):
        if n in man and hashlib.sha256(open(os.path.join(sc, n), 'rb').read()).hexdigest() != man[n]:
            raise RuntimeError(f'{n} does not match MANIFEST.sha256 — not running a changed script')
    if not pre:
        log('no upcoming games today')
        return None
    data = os.path.join(TMP, 'data'); os.makedirs(data, exist_ok=True)
    for y in (SEASON, SEASON - 1, SEASON - 2):
        fetch_file(f'https://raw.githubusercontent.com/sportsdataverse/hoopR-mbb-data/main/mbb/schedules/parquet/mbb_schedule_{y}.parquet',
                   os.path.join(data, f'mbb_schedule_{y}.parquet'))
    out = os.path.join(TMP, 'out' if upgraded else 'out_old')
    env = {k: v for k, v in os.environ.items() if k != 'CBB_NET'}; pf, stock = os.path.join(sc, 'params.json'), None
    if upgraded:      # Dec 23 2026: upgraded ratings (scripts/next_models.py). If they can't be built the old model runs and the phone gets a warning.
        try:
            import next_models as NX
            net, n, nl = NX.cbb_net(REPO, NOW, day)
            if len(net) < 340:
                raise RuntimeError(f'only {len(net)} teams rated')
            import learn
            k = learn.stretch(REPO)          # Dec 24 2026: self-tuned size of the projected margins (data/learn/state.json); 1 = no change
            if k != 1:
                net = {t: round(v * k, 3) for t, v in net.items()}; log(f'self-tuned: ratings x{k:g}')
            env['CBB_NET'] = os.path.join(TMP, 'cbb_net.json'); json.dump(net, open(env['CBB_NET'], 'w'))
            log(f'upgraded ratings: {len(net)} teams from {n} games, {nl} with a closing line')
            stock, pf = pf, os.path.join(TMP, 'params_home.json')      # Dec 31 2026: home court by month (the checked Drive file stays as it is)
            pp = json.load(open(stock)); pp['HCA'] = NX.cbb_home(day or TODAY); json.dump(pp, open(pf, 'w')); log(f"home court {pp['HCA']} points")
        except Exception as e:
            warnings.append(f'Upgraded ratings unavailable, so today\'s picks use the OLD model: {e}')
    r = subprocess.run([sys.executable, '-I', os.path.join(sc, 'predict.py'), data, pf, (day or TODAY).isoformat(),
                        pt, out, p1, p2], capture_output=True, text=True, env=env)
    log(r.stdout[-800:])
    if r.returncode:
        raise RuntimeError('predict.py failed: ' + r.stderr[-500:])
    if stock:      # the old model's margins, for the side-by-side, keep its own 3.6 home court
        o2 = os.path.join(TMP, 'out_stock')
        q = subprocess.run([sys.executable, '-I', os.path.join(sc, 'predict.py'), data, stock, (day or TODAY).isoformat(), pt, o2, p1, p2],
                           capture_output=True, text=True, env={k: v for k, v in env.items() if k != 'CBB_NET'})
        if q.returncode:
            raise RuntimeError('predict.py (old model) failed: ' + q.stderr[-500:])
        os.replace(os.path.join(o2, 'old_margins.json'), os.path.join(out, 'old_margins.json'))
    picks = list(csv.DictReader(open(os.path.join(out, 'picks.csv'))))
    power = list(csv.DictReader(open(os.path.join(out, 'power.csv'))))
    check(picks, power, pre, json.load(open(pf)))
    return picks, power, out


def check(picks, power, pre, params):
    hca, sig = params.get('HCA', 3.6), params.get('SIGMA', 10.7)
    if len(power) < 300:
        raise RuntimeError(f'only {len(power)} rated teams')
    if len(picks) != len(pre):
        raise RuntimeError(f'{len(picks)} picks for {len(pre)} upcoming games')
    by_abbr = {}
    for t in power:
        by_abbr.setdefault(t['abbr'], []).append(t)
    bad, checked = [], 0
    for p in picks:
        h, a = by_abbr.get(p['Home']), by_abbr.get(p['Away'])
        if h and a and len(h) == 1 and len(a) == 1:   # abbreviations can repeat for tiny schools; skip those
            h, a = h[0], a[0]
            m = float(h['off']) - float(a['off']) + float(a['def']) - float(h['def']) + (0 if p['Neutral'] == 'Y' else hca)
            pm = float(p['Proj Home']) - float(p['Proj Away'])
            wp = phi(abs(m) / sig) * 100
            pick_home = m >= 0
            if abs(m - pm) > 0.35 or abs(wp - float(p['Win %'])) > 0.6 or (p['Probable Winner'] == p['Home']) != pick_home and abs(m) > 0.3:
                bad.append(f"{p['Away']}@{p['Home']}: recomputed {m:+.1f}/{wp:.1f}% vs sheet {pm:+.1f}/{p['Win %']}%")
            checked += 1
        v, w = num(p['Vegas Win % (pick)']), num(p['Win %'])
        rule = p['Agrees w/ Vegas'] == 'Yes' and v is not None and v >= 70 and w >= 60
        if rule != (p['Best Pick'] == '★'):
            bad.append(f"{p['Away']}@{p['Home']}: ★ flag doesn't follow the rule")
    # games vs non-D1 opponents (no power rating) can't be recomputed, so they don't count against the check
    rated = sum(1 for p in picks if p['Home'] in by_abbr and p['Away'] in by_abbr)
    log(f'double-check: {checked} of {rated} D1-vs-D1 games recomputed from power ratings '
        f'({len(picks) - rated} vs non-D1 skipped), {len(picks)} ★ rules checked, {len(bad)} problems')
    if checked < rated * 0.7:
        raise RuntimeError(f'could only recompute {checked} of {rated} D1-vs-D1 games')
    if bad:
        raise RuntimeError('model check failed: ' + '; '.join(bad[:4]))


# ================= 4b: line-movement (CLV) log =================
CLV_COLS = ['league', 'season', 'game_key', 'game_date', 'kickoff_ct', 'away', 'home', 'run', 'captured_at_ct', 'line_source', 'model_pick',
            'model_win_pct', 'best_pick', 'side', 'side_spread_at_pick', 'side_ml_at_pick', 'side_novig_at_pick', 'model_edge']
CLV_RES = CLV_COLS + ['close_source', 'side_spread_close', 'side_ml_close', 'side_novig_close', 'clv_pts', 'clv_prob', 'beat_close', 'final', 'side_result']


def clv_rows(picks, captured, run='am'):
    out = []
    for p in picks:
        sp = (p.get('Spread Pick') or '').strip()
        m = re.match(r'^(.*\S)\s+([+-]?\d+(?:\.\d+)?)$', sp)
        if not m:
            continue
        side, n = m.group(1), float(m.group(2))
        home = side == p['Home']
        ml_s, ml_o = (p['Home ML'], p['Away ML']) if home else (p['Away ML'], p['Home ML'])
        nvp = novig(ml_s, ml_o) if ml_s not in ('', None) and ml_o not in ('', None) else None
        ps, po = (float(p['Proj Home']), float(p['Proj Away'])) if home else (float(p['Proj Away']), float(p['Proj Home']))
        out.append({'league': 'NCAAB', 'season': LABEL, 'game_key': p['Game ID'], 'game_date': p['Date'], 'kickoff_ct': p['Tip (CT)'],
                    'away': p['Away'], 'home': p['Home'], 'run': run, 'captured_at_ct': captured, 'line_source': 'ESPN scoreboard',
                    'model_pick': p['Probable Winner'], 'model_win_pct': p['Win %'], 'best_pick': p['Best Pick'], 'side': side,
                    'side_spread_at_pick': f'{n:g}', 'side_ml_at_pick': ml_s, 'side_novig_at_pick': '' if nvp is None else round(nvp * 100, 1),
                    'model_edge': round(ps - po + n, 1)})
    return out


# ================= 5: grade yesterday =================
RES_COLS = ['Game ID', 'Date', 'Away', 'Home', 'Pick', 'Win %', 'Vegas %', 'Best Pick', 'Final', 'Result', 'Spread Pick', 'ATS',
            'Model Total', 'Market Total', 'Actual Total', 'Total Lean', 'O/U Result']


def finals(*paths):
    out = {}
    for p in paths:
        for e in (json.load(open(p)) or {}).get('events', []):
            st = (e.get('status') or {}).get('type') or {}
            if not st.get('completed'):
                continue
            c = (e.get('competitions') or [{}])[0]
            cs = {x.get('homeAway'): x for x in c.get('competitors', [])}
            if 'home' in cs and 'away' in cs:
                out[str(e['id'])] = (cs['away']['team'].get('abbreviation'), float(cs['away'].get('score') or 0),
                                     cs['home']['team'].get('abbreviation'), float(cs['home'].get('score') or 0))
    return out


def grade(picks, F):
    rows = []
    for p in picks:
        f = F.get(str(p['Game ID']))
        if not f:
            continue
        aa, as_, ha, hs = f
        if (aa, ha) == (p['Home'], p['Away']):   # Dec 18 audit: ESPN flipped home/away (neutral site) after the pick
            as_, hs = hs, as_
        win = p['Home'] if hs > as_ else p['Away']
        r = {'Game ID': p['Game ID'], 'Date': p['Date'], 'Away': p['Away'], 'Home': p['Home'], 'Pick': p['Probable Winner'],
             'Win %': p['Win %'], 'Vegas %': p.get('Vegas Win % (pick)', ''), 'Best Pick': p['Best Pick'],
             'Final': f"{p['Away']} {int(as_)}–{p['Home']} {int(hs)}", 'Result': '✓' if p['Probable Winner'] == win else '✗',
             'Spread Pick': p.get('Spread Pick', ''), 'ATS': '', 'Model Total': p.get('Model Total', ''), 'Market Total': p.get('Market Total', ''),
             'Actual Total': int(as_ + hs), 'Total Lean': p.get('Total Lean', ''), 'O/U Result': ''}
        m = re.match(r'^(.*\S)\s+([+-]?\d+(?:\.\d+)?)$', (p.get('Spread Pick') or '').strip())
        if m:
            my, op = (hs, as_) if m.group(1) == p['Home'] else (as_, hs)
            d = my + float(m.group(2)) - op
            r['ATS'] = '✓' if d > 0 else '✗' if d < 0 else 'P'
        mt, lean = num(p.get('Market Total')), (p.get('Total Lean') or '')
        if mt is not None and lean in ('Over', 'Under'):
            t = as_ + hs
            r['O/U Result'] = 'P' if t == mt else ('✓' if (t > mt) == (lean == 'Over') else '✗')
        rows.append(r)
    return rows


# ================= 5a/5b: ledger + CLV grading =================
BANDS = [('50-59', 50, 60), ('60-69', 60, 70), ('70-79', 70, 80), ('80-89', 80, 90), ('90+', 90, 101)]


def empty_ledger():
    z = lambda: {'n': 0, 'beat': 0, 'lost': 0, 'flat': 0, 'sum_clv_pts': 0, 'side': [0, 0]}
    c = z(); c['files'] = []; c['edge3'] = z()
    return {'season': LABEL, 'dates': [], 'all': [0, 0], 'best': [0, 0], 'ats': [0, 0], 'bands': {b[0]: [0, 0] for b in BANDS},
            'last': {}, 'clv': c}


def load_ledger():
    p = os.path.join(OUT, 'record.json')
    if os.path.exists(p):
        return json.load(open(p))
    f = newest(drive_files(), lambda n: n.startswith(f'{LABEL} CBB Record (') and n.endswith(' data.json'))
    return json.loads(dl(f)) if f else None


def add_results(L, rows, day):
    if day.isoformat() in L['dates']:
        return
    i = lambda ok: 0 if ok else 1
    day_all, day_best = [0, 0], [0, 0]
    for r in rows:
        ok = r['Result'] == '✓'
        L['all'][i(ok)] += 1; day_all[i(ok)] += 1
        if r['Best Pick'] == '★':
            L['best'][i(ok)] += 1; day_best[i(ok)] += 1
        if r['ATS'] in ('✓', '✗'):
            L['ats'][i(r['ATS'] == '✓')] += 1
        w = num(r['Win %']) or 0
        for b, lo, hi in BANDS:
            if lo <= w < hi:
                L['bands'][b][i(ok)] += 1
    L['dates'].append(day.isoformat()); L['dates'].sort()
    if not L.get('last') or day.isoformat() >= L.get('_lastday', ''):
        L['last'] = {'label': mdd(day), 'all': day_all, 'best': day_best}; L['_lastday'] = day.isoformat()


def tracker_close(gid):
    """Fallback closing spread from the dashboard's own 15-minute line log (data/lines.json): the last home spread
    recorded before tip. Used only when the pickcenter close is missing. Checked Dec 11 2026: pickcenter matched this
    log's last pre-tip line in 14 of 15 NBA and 75 of 92 college games, and where they differ pickcenter catches
    late moves the 15-minute log can miss, so pickcenter stays the primary close."""
    try:
        rec = (json.load(open(os.path.join(REPO, 'data', 'lines.json'))).get('games') or {}).get(f'cbb|{gid}')
        tip = datetime.fromisoformat(rec['date'].replace('Z', '+00:00')).timestamp()
        pre = [x for x in rec['s'] if x[1] is not None and x[0] < tip]
        return float(pre[-1][1]) if pre else None
    except Exception:
        return None


def close_line(gid):
    j = fetch_json(f'https://raw.githubusercontent.com/sportsdataverse/hoopR-mbb-raw/main/mbb/json/final/{gid}.json')
    src = 'hoopR-mbb-raw pickcenter'
    if not j or not j.get('pickcenter'):
        j = fetch_json(f'{SB}/summary?event={gid}'); src = 'ESPN summary pickcenter'
    pc = ((j or {}).get('pickcenter') or [None])[0]
    if not pc:
        return None
    hdr = (((j.get('header') or {}).get('competitions') or [{}])[0].get('competitors') or [])
    home = next((c['team']['abbreviation'] for c in hdr if c.get('homeAway') == 'home'), None)
    away = next((c['team']['abbreviation'] for c in hdr if c.get('homeAway') == 'away'), None)
    det = str(pc.get('details') or '')
    hs = None
    if re.match(r'^(EVEN|PK|PICK)', det, re.I):
        hs = 0.0
    else:
        m = re.match(r'^(.*\S)\s+([+-]?\d+(?:\.\d+)?)$', det)
        if m:
            hs = float(m.group(2)) if m.group(1) == home else (-float(m.group(2)) if m.group(1) == away else None)
    if hs is None and pc.get('spread') is not None:
        hs = float(pc['spread'])
    hml = ((pc.get('homeTeamOdds') or {}).get('moneyLine')); aml = ((pc.get('awayTeamOdds') or {}).get('moneyLine'))
    return {'src': src, 'home': home, 'away': away, 'hs': hs, 'hml': hml, 'aml': aml}


def bad_close(pick_n, close_n, novig_close):
    """Dec 31 2026 (the owner's OK): why this close can't be right, or ''. Spreads are for the picked side. Either it flips
    sides by 7+ points from the pick, or it contradicts its own moneyline (favored by 2+ but under 50% to win)."""
    if pick_n * close_n < 0 and abs(pick_n - close_n) >= 7:
        return 'flipped sides'
    if novig_close is not None and abs(close_n) >= 2 and (close_n < 0) == (novig_close < .5) and novig_close != .5:
        return 'contradicts the moneyline'
    return ''


def grade_clv(L, F, captured_files, ledger=True):
    """captured_files: {date: rows} of CLV picks logs from the last 4 days without results yet."""
    out = {}
    for d, rows in captured_files.items():
        if not all(str(r['game_key']) in F for r in rows):
            continue   # wait until that slate is all final
        res = []
        for r in rows:
            a_s, a_sc, h_s, h_sc = F[str(r['game_key'])]
            if (a_s, h_s) == (r['home'], r['away']):   # Dec 18 audit: ESPN flipped home/away after the pick
                a_sc, h_sc = h_sc, a_sc
            cl = close_line(r['game_key'])
            if cl and (cl.get('home'), cl.get('away')) == (r['away'], r['home']):
                cl = dict(cl, hs=None if cl['hs'] is None else -cl['hs'], hml=cl['aml'], aml=cl['hml'], home=cl['away'], away=cl['home'])
            if not (cl and cl.get('hs') is not None):   # no pickcenter close: fall back to the dashboard's line log
                tc = tracker_close(r['game_key'])
                if tc is not None:
                    cl = dict(cl or {'hml': None, 'aml': None}, hs=tc, src='dashboard line log (ESPN, last pre-tip)')
            x = dict(r)
            home_side = r['side'] == r['home']
            my, op = (h_sc, a_sc) if home_side else (a_sc, h_sc)
            pick_n = float(r['side_spread_at_pick'])
            dd = my + pick_n - op
            x['side_result'] = '✓' if dd > 0 else '✗' if dd < 0 else 'P'
            x['final'] = f"{r['away']} {int(a_sc)}–{r['home']} {int(h_sc)}"
            if cl and cl['hs'] is not None:
                sc = cl['hs'] if home_side else -cl['hs']
                ml_s, ml_o = (cl['hml'], cl['aml']) if home_side else (cl['aml'], cl['hml'])
                nvc = novig(ml_s, ml_o) if ml_s and ml_o else None
                why = bad_close(pick_n, sc, nvc) if ledger else ''   # the night-before test keeps its locked grading
                if why:   # left out of the line-movement log and the ledger
                    x['close_source'] = f'left out: close {sc:g} {why}'
                    log(f"CLV: {x['final']} left out, close {sc:g} {why}")
                    res.append(x)
                    continue
                x.update({'close_source': cl['src'], 'side_spread_close': f'{sc:g}', 'side_ml_close': ml_s or '',
                          'side_novig_close': '' if nvc is None else round(nvc * 100, 1)})
                clv = round(pick_n - sc, 1)
                x['clv_pts'] = clv
                x['clv_prob'] = '' if nvc is None or r['side_novig_at_pick'] in ('', None) else round(nvc * 100 - float(r['side_novig_at_pick']), 1)
                x['beat_close'] = '✓' if clv > 0 else '=' if clv == 0 else '✗'
            res.append(x)
        title = f'NCAAB CLV Results ({d}) data.csv'
        if ledger and title not in L['clv']['files']:
            for x in res:
                if x.get('clv_pts') in (None, ''):
                    continue
                for bucket in [L['clv']] + ([L['clv']['edge3']] if float(x['model_edge']) >= 3 else []):
                    bucket['n'] += 1
                    bucket['beat' if x['beat_close'] == '✓' else 'lost' if x['beat_close'] == '✗' else 'flat'] += 1
                    bucket['sum_clv_pts'] = round(bucket['sum_clv_pts'] + float(x['clv_pts']), 1)
                    if x['side_result'] in ('✓', '✗'):
                        bucket['side'][0 if x['side_result'] == '✓' else 1] += 1
            L['clv']['files'].append(title)
        out[d] = res
    return out


def clv_line(c):
    if not c.get('n'):
        return ''
    bl = c['beat'] + c['lost']
    v = 'too early to read' if c['n'] < 300 else ('possible edge — worth a closer look' if c['sum_clv_pts'] / c['n'] > 0.5 and bl and c['beat'] / bl >= .55 else 'no edge showing')
    return (f"CLV tracker: {c['n']} graded · beat close {100 * c['beat'] / bl:.0f}% · avg {c['sum_clv_pts'] / c['n']:+.2f} pts · "
            f"at our number {c['side'][0]}–{c['side'][1]} · {v}") if bl else ''


# ================= 6: Season Tracker Log upsert =================
KEY_RE = re.compile(r'^[A-Z]{2,6}\|\S+$')


def repair_shifted(log_rows):
    """Fix rows another writer pushed one column to the right (column A blank,
    the 'NCAAB|<id>' style key sitting in column B, data running through W).
    Moves each one back to A:V, clears W, and returns the corrected rows.
    log_rows must be read through column W or the Source cell is lost."""
    fixes = []
    for i, row in enumerate(log_rows):
        if len(row) > 1 and not str(row[0]).strip() and KEY_RE.match(str(row[1]).strip()):
            new = (list(row[1:]) + [''] * 22)[:22]
            log_rows[i] = new
            fixes.append({'range': f'Log!A{i + 1}:W{i + 1}', 'values': [[str(x) for x in new] + ['']]})
    if fixes:
        r = S.post(f'https://sheets.googleapis.com/v4/spreadsheets/{TRACKER}/values:batchUpdate',
                   json={'valueInputOption': 'RAW', 'data': logcells.data(fixes)})
        r.raise_for_status()
        notes.append(f'Season Tracker: repaired {len(fixes)} row(s) shifted one column right (rows '
                     f"{fixes[0]['range'].split('!A')[1].split(':')[0]}–{fixes[-1]['range'].split('!A')[1].split(':')[0]})")
    return log_rows


def write_new_rows(first, values):
    """Write new Log rows to an exact A:V range starting at row `first`.
    values:append is not used: its table detection can start a row in column B."""
    base = f'https://sheets.googleapis.com/v4/spreadsheets/{TRACKER}'
    last = first + len(values) - 1
    r = S.get(base, params={'fields': 'sheets.properties'}); r.raise_for_status()
    tab = next(x['properties'] for x in r.json()['sheets'] if x['properties']['title'] == 'Log')
    short = last - tab['gridProperties']['rowCount']
    if short > 0:
        r = S.post(f'{base}:batchUpdate', json={'requests': [{'appendDimension': {
            'sheetId': tab['sheetId'], 'dimension': 'ROWS', 'length': short}}]})
        if r.status_code == 403:
            raise RuntimeError('Season Tracker is shared as Viewer — share it with the bot as Editor so graded games reach the History tab')
        r.raise_for_status()
    r = S.get(f'{base}/values/Log!A{first}:W{last}'); r.raise_for_status()
    if r.json().get('values'):
        raise RuntimeError(f'Season Tracker rows {first}–{last} are not empty — not writing over them')
    r = S.put(f'{base}/values/Log!A{first}:V{last}', params={'valueInputOption': 'RAW'}, json={'values': logcells.rows(values)})
    if r.status_code == 403:
        raise RuntimeError('Season Tracker is shared as Viewer — share it with the bot as Editor so graded games reach the History tab')
    r.raise_for_status()


def tracker_upsert(results_by_day, clv_by_day):
    rows = {}
    for d, rs in results_by_day.items():
        src = f'{LABEL} CBB Results ({mdd(date.fromisoformat(d) if isinstance(d, str) else d)})'
        for r in rs:
            rows['NCAAB|' + str(r['Game ID'])] = ['NCAAB|' + str(r['Game ID']), 'NCAAB', LABEL, r['Date'], r['Away'], r['Home'], r['Pick'],
                                                  r['Win %'], r['Vegas %'], r['Best Pick'], r['Final'], r['Result'], r['Spread Pick'], r['ATS'],
                                                  r['Model Total'], r['Market Total'], r['Actual Total'], r['Total Lean'], r['O/U Result'], '', '', src]
    clv = {('NCAAB|' + str(x['game_key'])): (x.get('clv_pts', ''), x.get('beat_close', '')) for rs in clv_by_day.values() for x in rs}
    if not rows and not clv:
        return 0, 0
    r = S.get(f'https://sheets.googleapis.com/v4/spreadsheets/{TRACKER}/values/Log!A1:W'); r.raise_for_status()
    log_rows = r.json().get('values', [])
    log_rows = repair_shifted(log_rows)
    keys = [row[0] for row in log_rows if row and str(row[0]).strip()]
    dupes = sorted({k for k in keys if keys.count(k) > 1})
    if dupes:
        raise RuntimeError(f'Season Tracker Log has {len(dupes)} duplicate key(s), e.g. {dupes[0]} — not writing until they are removed')
    where = {row[0]: i + 1 for i, row in enumerate(log_rows) if row and str(row[0]).strip()}
    appends, updates = [], []
    for k, v in rows.items():
        if k in clv:
            v[19], v[20] = clv[k]
        if k not in where:
            appends.append([str(x) for x in v])
            continue
        cur = log_rows[where[k] - 1] + [''] * 22
        for ci, val in enumerate(v):   # fill blank cells only, never overwrite
            if str(cur[ci]).strip() == '' and str(val).strip() != '':
                updates.append({'range': f'Log!{chr(65 + ci)}{where[k]}', 'values': [[str(val)]]})
    for k, (c, b) in clv.items():
        if k in where and k not in rows:
            cur = log_rows[where[k] - 1] + [''] * 22
            for ci, val in ((19, c), (20, b)):
                if str(cur[ci]).strip() == '' and str(val).strip() != '':
                    updates.append({'range': f'Log!{chr(65 + ci)}{where[k]}', 'values': [[str(val)]]})
    if appends:
        write_new_rows(len(log_rows) + 1, appends)
    if updates:
        r = S.post(f'https://sheets.googleapis.com/v4/spreadsheets/{TRACKER}/values:batchUpdate', json={'valueInputOption': 'RAW', 'data': logcells.data(updates)})
        if r.status_code == 403:
            raise RuntimeError('Season Tracker is shared as Viewer — share it with the bot as Editor')
        r.raise_for_status()
    return len(appends), len(updates)


# ================= totals =================
def totals(sbt, picks, day=None, save=True):
    """Model Total. Jan 1 2027: the average of the pace model and the team-ratings total (scripts/ou_model.py), logged beside the pace model alone. No leans."""
    for p in picks:
        p['Total Lean'] = ''
    ids, pace = {}, {}
    try:
        for e in sbt.get('events', []):
            cs = {c.get('homeAway'): (c.get('team') or {}).get('id') for c in (e.get('competitions') or [{}])[0].get('competitors', [])}
            if cs.get('home') and cs.get('away'):
                ids[str(e['id'])] = (str(cs['home']), str(cs['away']))
        prm = TM.P['mbb']
        F = TM.fit(TM.load('mbb', SEASON, TMP), TODAY.isoformat(), **prm)
        n = 0
        for p in picks:
            t = TM.total(F, *ids[str(p['Game ID'])]) if F and str(p['Game ID']) in ids else None
            if t is None:
                continue
            p['Model Total'] = f'{t:.1f}'; pace[str(p['Game ID'])] = t; n += 1
        log(f'totals: pace model on {n} games')
    except Exception as e:   # the picks still go out
        warnings.append(f'pace totals failed: {e}')
    try:
        import ou_model
        new = ou_model.run(REPO, 'cbb', [dict(id=p['Game ID'], home_id=ids[str(p['Game ID'])][0], away_id=ids[str(p['Game ID'])][1], home=p['Home'], away=p['Away'], old=round(pace[str(p['Game ID'])], 1), line=p.get('Market Total'))
                                         for p in picks if str(p['Game ID']) in pace], day or TODAY, save=save)
        for p in picks:
            if str(p['Game ID']) in new:
                p['Model Total'] = f"{new[str(p['Game ID'])]:.1f}"
    except Exception as e:
        warnings.append(f'new totals formula failed, pace model used: {e}')


# ================= night-before run (Dec 12 2026) =================
EVE = '--eve' in sys.argv or ('--day' not in sys.argv and AUTO_RUN and NOW.hour >= 17)   # 5:41 PM and 8:41 PM runs


def early_picks(D):
    """Jan 1 2027 (the owner): tomorrow's picks from the live (upgraded) model for the site to show tonight -> data/cbb/eve/<date>.csv.
    Separate from the locked test below, and never graded: the 8 AM picks replace them. A problem here doesn't stop the test."""
    try:
        import learn
        sbt, pt = scoreboard(D); _, p1 = scoreboard(TODAY); _, p2 = scoreboard(Y1)
        d1_only(sbt, pt)
        res = model_run(sbt, pt, p1, p2, day=D, upgraded=learn.use(REPO, 'cbb') != 'old')
        rows = [p for p in res[0] if num(p['Vegas Win % (pick)']) is not None] if res else []
        log(f'early picks for {D}: {len(rows)} of {len(res[0]) if res else 0} games have a line')
        if not rows or SHADOW:
            return
        totals(sbt, rows, D, save=False)
        write_csv(os.path.join(OUT, 'eve', f'{D}.csv'), rows, list(rows[0].keys()))
    except Exception as e:
        warnings.append(f'early picks for {D} not saved: {e}')


def eve():
    """5:41 PM and 8:41 PM CT (Dec 12 2026 timing check: openers post ~3-5 PM CT and a third of the move toward the
    model is gone by 8 PM, so the first run goes right after they post; the 8:41 run adds only games whose line came
    later and keeps the 5:41 numbers): price TOMORROW's slate against the line ESPN shows tonight (usually the opener), log it to
    data/cbb/clv_eve/ (graded at the close by the morning run) and save tomorrow's early ★ (same gap rule) to
    data/cbb/early/<date>.json. The college model's line moves toward its side 57% of the time by the 8 AM
    pick, so the night-before number is where any edge would be largest. Publishes no picks file."""
    D = TODAY + timedelta(days=1)
    path = os.path.join(OUT, 'clv_eve', f'picks_{D}.csv')
    old = []
    if os.path.exists(path):
        try:
            old = list(csv.DictReader(open(path)))
        except Exception:
            old = []
    early_picks(D)
    if AUTO_RUN and old and NOW.hour < 19:
        return log(f'night-before log for {D} already saved - nothing to do')
    captured = NOW.strftime('%Y-%m-%d %H:%M')
    sbt, pt = scoreboard(D)
    _, p1 = scoreboard(TODAY)
    _, p2 = scoreboard(Y1)
    res = model_run(sbt, pt, p1, p2, day=D, upgraded=False)   # the test locked Dec 12 2026 stays on the model it started with
    if not res:
        return log(f'no games on {D}')
    picks = res[0]
    rows = clv_rows(picks, captured, run='eve')
    have = {r['game_key'] for r in old}
    new_rows = [r for r in rows if str(r['game_key']) not in have]
    log(f'night-before: {len(picks)} games on {D}, {len(rows)} with a line tonight, {len(new_rows)} new since the earlier run')
    if SHADOW:
        return
    if old and not new_rows:
        return log('no new lines since the earlier night-before run')
    write_csv(path, old + new_rows, CLV_COLS)
    new_ids = {str(r['game_key']) for r in new_rows}
    ev = ML.load_eval(os.path.join(REPO, 'data'))
    games = [{'away': p['Away'], 'home': p['Home'], 'win': p['Win %'], 'vegas': p['Vegas Win % (pick)'], 'line': p['Line'],
              'spreadPick': p['Spread Pick'], 'proj': [p['Proj Away'], p['Proj Home']], '_p': p} for p in picks]
    ML.apply('cbb', games, ev)
    early = [{'id': g['_p']['Game ID'], 'date': D.isoformat(), 'tip': g['_p']['Tip (CT)'], 'away': g['away'], 'home': g['home'],
              'side': g['value']['side'], 'gap': g['value']['gap'], 'line': g['line'], 'status': g['value']['status'], 'captured': captured}
             for g in games if g.get('best') and str(g['_p']['Game ID']) in new_ids]
    os.makedirs(os.path.join(OUT, 'early'), exist_ok=True)
    ep = os.path.join(OUT, 'early', f'{D}.json')
    kept = []
    if old and os.path.exists(ep):
        try:
            kept = json.load(open(ep)).get('games') or []
        except Exception:
            kept = []
    json.dump({'date': D.isoformat(), 'captured': captured, 'games': kept + early}, open(ep, 'w'), indent=1)
    log(f'early ★ for {D}: {len(early)} new, {len(kept) + len(early)} in all')


# ================= run =================
NEW_RUN = []      # the upgraded model's run, kept for grading when the old one makes the picks


def main():
    if EVE:
        return eve()
    if not (TODAY.month >= 11 or TODAY.month <= 3 or (TODAY.month == 4 and TODAY.day <= 10)):
        return log('offseason')
    if AUTO_RUN and os.path.exists(os.path.join(OUT, 'picks', f'{TODAY}.csv')):
        return log(f'picks for {TODAY} already saved by an earlier run today - nothing to do')
    captured = NOW.strftime('%Y-%m-%d %H:%M')
    sbt, pt = scoreboard(TODAY)
    _, p1 = scoreboard(Y1)
    _, p2 = scoreboard(Y2)
    try:
        res = model_run(sbt, pt, p1, p2)
        import learn
        if res and learn.use(REPO, 'cbb') == 'old':      # Dec 24 2026: rolled back by scripts/learn.py. The upgraded model still gets logged and graded.
            NEW_RUN.append(res); res = model_run(sbt, pt, p1, p2, upgraded=False); log('picks from the OLD model (self-learning rollback)')
    except Exception as e:   # a failed model check publishes no picks, but grading still runs
        problems.append(f'today\'s picks NOT published: {e}')
        res = None
    if SHADOW:
        if res:
            picks = res[0]
            f = newest(drive_files(), lambda n: n == f'{LABEL} CBB Picks ({mdd(TODAY)}) data.csv')
            if f:
                theirs = {r['Game ID']: r for r in read_csv_bytes(dl(f))}
                both = [p for p in picks if p['Game ID'] in theirs]
                same = [p for p in both if all(p[c] == theirs[p['Game ID']][c] for c in ('Proj Away', 'Proj Home', 'Probable Winner', 'Win %'))]
                log(f'[compare] Claude run had {len(theirs)} games, this run {len(picks)} (games already started drop off); '
                    f'{len(both)} in both; model numbers identical in {len(same)}')
                for p in [p for p in both if p not in same][:5]:
                    t = theirs[p['Game ID']]
                    log(f"   {p['Away']}@{p['Home']}: {t['Proj Away']}-{t['Proj Home']} {t['Win %']}% -> {p['Proj Away']}-{p['Proj Home']} {p['Win %']}%")
        return
    os.makedirs(OUT, exist_ok=True)
    best = []
    if res:
        picks, power, out = res
        # Totals (Dec 12 2026): the Drive model's total leaned 684-690 (49.8%), so its leans stay off. Model Total is now the
        # pace model averaged with the team-ratings total (Jan 1 2027, scripts/ou_model.py). No leans: no total formula's sides have won.
        totals(sbt, picks)
        cols = list(picks[0].keys()) if picks else []
        write_csv(os.path.join(OUT, 'picks', f'{TODAY}.csv'), picks, cols)
        write_csv(os.path.join(OUT, 'power', f'{TODAY}.csv'), power, list(power[0].keys()))
        if not any('OLD model' in w for w in warnings):
            import next_models as NX
            np_, _, nout = NEW_RUN[0] if NEW_RUN else (picks, power, out)      # the upgraded model's numbers, whichever one made the picks
            om = json.load(open(os.path.join(nout, 'old_margins.json')))
            NX.log_games(REPO, 'cbb', [dict(id=p['Game ID'], date=p['Date'], away=p['Away'], home=p['Home'], new=round(float(p['Proj Home']) - float(p['Proj Away']), 1), old=om.get(p['Game ID'], ''),
                                            line=-float(p['Home Spread'])) for p in np_ if num(p['Home Spread']) is not None], NOW)
        write_csv(os.path.join(OUT, 'clv', f'picks_{TODAY}.csv'), clv_rows(picks, captured), CLV_COLS)
        # Dec 12 2026: the phone alert follows the dashboard's ★ — a model-vs-line gap that has beaten the spread at the
        # pick-time number (rule in data/model_eval.json) — not the model's old high-confidence ★ (still in the CSV).
        ev = ML.load_eval(os.path.join(REPO, 'data'))
        games = [{'away': p['Away'], 'home': p['Home'], 'win': p['Win %'], 'vegas': p['Vegas Win % (pick)'], 'line': p['Line'],
                  'spreadPick': p['Spread Pick'], 'proj': [p['Proj Away'], p['Proj Home']], '_p': p} for p in picks]
        ML.apply('cbb', games, ev)
        best = [dict(g['_p'], _value=g['value']) for g in games if g.get('best')]
        rule = (ev.get('rules') or {}).get('cbb')
        log(f"saved {len(picks)} picks ({sum(p['Best Pick'] == '★' for p in picks)} old-rule ★, {len(best)} value ★)")
    F = finals(p1, p2)
    L = load_ledger() or empty_ledger()
    if TODAY.day == 1:
        notes.append('1st of the month: ledger kept incremental (repo results are the full record now)')
    graded = {}
    yp = picks_rows(Y1)
    if yp and not results_exist(Y1):
        g = grade(yp, F)
        if g:
            write_csv(os.path.join(OUT, 'results', f'{Y1}.csv'), g, RES_COLS)
            add_results(L, g, Y1); graded[Y1.isoformat()] = g
            log(f'graded {Y1}: {sum(r["Result"] == "✓" for r in g)}-{sum(r["Result"] == "✗" for r in g)}')
    # CLV logs from the last 4 days with no results file yet (repo first, then Drive)
    pending = {}
    clv_drive = None
    for k in range(1, 5):
        d = (TODAY - timedelta(days=k)).isoformat()
        if os.path.exists(os.path.join(OUT, 'clv', f'results_{d}.csv')):
            continue
        p = os.path.join(OUT, 'clv', f'picks_{d}.csv')
        if os.path.exists(p):
            pending[d] = list(csv.DictReader(open(p)))
            continue
        clv_drive = clv_drive if clv_drive is not None else ls(CLV_FOLDER)
        if newest(clv_drive, lambda n: n == f'NCAAB CLV Results ({d}) data.csv'):
            continue
        f = newest(clv_drive, lambda n: n == f'NCAAB CLV Picks ({d}) data.csv')
        if f:
            pending[d] = read_csv_bytes(dl(f))
    pend_eve = {}   # night-before logs (data/cbb/clv_eve/), graded the same way but kept out of the CLV ledger
    for k in range(1, 5):
        d = (TODAY - timedelta(days=k)).isoformat()
        pe = os.path.join(OUT, 'clv_eve', f'picks_{d}.csv')
        if os.path.exists(pe) and not os.path.exists(os.path.join(OUT, 'clv_eve', f'results_{d}.csv')):
            pend_eve[d] = list(csv.DictReader(open(pe)))
    # older slates' finals for CLV grading
    extra = [os.path.join(TMP, f'sb_{d}.json') for d in set(pending) | set(pend_eve) if d not in (Y1.isoformat(), Y2.isoformat())]
    for d in set(pending) | set(pend_eve):
        if d not in (Y1.isoformat(), Y2.isoformat()):
            scoreboard(date.fromisoformat(d))
    F2 = finals(p1, p2, *[x for x in extra if os.path.exists(x)])
    clv_done = grade_clv(L, F2, pending)
    for d, rs in clv_done.items():
        write_csv(os.path.join(OUT, 'clv', f'results_{d}.csv'), rs, CLV_RES)
    for d, rs in grade_clv(L, F2, pend_eve, ledger=False).items():
        write_csv(os.path.join(OUT, 'clv_eve', f'results_{d}.csv'), rs, CLV_RES)
        log(f"graded night-before log {d}: {sum(r['side_result'] == '✓' for r in rs)}-{sum(r['side_result'] == '✗' for r in rs)} at tonight's line")
    L.pop('_lastday', None)
    json.dump(L, open(os.path.join(OUT, 'record.json'), 'w'), ensure_ascii=False, indent=1)
    try:
        a, u = tracker_upsert(graded, clv_done)
        log(f'Season Tracker: {a} rows added, {u} cells filled')
    except Exception as e:
        # picks are already published and committed by now, so a tracker hiccup is a heads-up, not a failed run
        warnings.append(f'Season Tracker not updated: {e}')


try:
    main()
except Exception as e:
    problems.append(str(e))
for n in notes:
    log(n)
if warnings:
    log('WARNINGS:\n  ' + '\n  '.join(warnings))
    if not problems:
        import notify
        if not SHADOW:
            notify.email('College hoops picks need a look', 'Picks were published, with this note:\n\n' + '\n'.join(warnings)[:900])
if problems:
    problems += warnings
    log('PROBLEMS:\n  ' + '\n  '.join(problems))
    sys.exit(1)
