"""College football weekly model on GitHub (Dec 18 2026, the owner's weakness review #3). SHADOW MODE.

    GOOGLE_SA_JSON=... python3 -I scripts/cfb_weekly.py <repo_root> [--compare-only]

Same model as the Claude task "Weekly NCAA Football Model": downloads the owner's scripts from Drive
("NCAA Football Weekly Model" / scripts, newest of each name, sizes + MANIFEST.sha256 checked) and params.json
(model files), the cfbfastR-cfb-data season files (fetch_data.sh), adds ESPN finals the feed hasn't caught up on,
prices every FBS game on ESPN's scoreboard for the next 7 days (bowls and CFP included), then checks every game
against the Claude task's newest "{SEASON} CFB Week N Picks (...) data.csv": same pick, margin within 0.15,
win % within 0.2 pts. Finals after that sheet was made are left out of the comparison run so both see the same games.
Dec 23 2026: build_ratings.py now runs the upgraded model; a fallback to the old one fails this run (phone alert).
Shadow only: writes nothing to Drive or the site; files go to _cfb_run/ (workflow artifact).
Dec 18: 15 of 15 games identical (pick, margin, win %). Dec 24: 15 of 15 again.

Live mode (Dec 24 2026, scripts/cfb_live.py):  --live | --test   with --run thu | sun | reprice
  thu      grade last week, price every FBS game through Wednesday, log lines, PDF, record, phone summary
  sun      price the coming week at the opening lines and log them; phone list of games 7+ pts off
  reprice  this week's games that haven't kicked off, at current lines (after a CFP round, say); the original picks stay the graded ones
  --test   the same into _cfb_run/data_cfb, nothing committed or sent, plus a check against what the Claude tasks saved in Drive
"""
import sys, os, re, csv, json, time, shutil, hashlib, subprocess, tempfile, urllib.request, py_compile
from datetime import datetime, timedelta, timezone
from zoneinfo import ZoneInfo
from google.oauth2 import service_account
from google.auth.transport.requests import AuthorizedSession

REPO = os.path.abspath(sys.argv[1])
TEST = '--test' in sys.argv; LIVE = '--live' in sys.argv or TEST
CT = ZoneInfo('America/Chicago'); NOW = datetime.now(CT); TODAY = NOW.date()
SEASON = TODAY.year if TODAY.month >= 3 else TODAY.year - 1
RUN = sys.argv[sys.argv.index('--run') + 1] if '--run' in sys.argv else 'sun' if TODAY.weekday() == 6 else 'thu'
TMP = tempfile.mkdtemp(prefix='cfb_'); DATA, OUT, SCR = (os.path.join(TMP, d) for d in ('data', 'out', 'scripts'))
for d in (DATA, OUT, SCR): os.makedirs(d)
ART = os.path.join(REPO, '_cfb_run'); os.makedirs(ART, exist_ok=True)
SCRIPTS_FOLDER, MODEL_FILES, WEEKLY_PICKS = '1iwyJB3FGrwlnXjjyGumx-eTHkZh48mbn', '10BV3urulJ_KV2E0FfVsaBTbaUj8XzjxC', '1hXyrZWt0QIPmmdXjPdoHDe5MYlghgqt_'
NAMES = ['model.py', 'teams.py', 'build_ratings.py', 'picks.py', 'fetch_data.sh'] + (['grade.py', 'players.py', 'report.py'] if LIVE else [])
ESPN = 'https://site.api.espn.com/apis/site/v2/sports/football/college-football/scoreboard?groups=80&limit=400&dates='
S = AuthorizedSession(service_account.Credentials.from_service_account_info(
    json.loads(os.environ['GOOGLE_SA_JSON']), scopes=['https://www.googleapis.com/auth/drive.readonly']))
# Dec 27 2026: retry short Google outages (a 503 on the season tracker failed a publish run)
from requests.adapters import HTTPAdapter
from urllib3.util.retry import Retry
S.mount('https://', HTTPAdapter(max_retries=Retry(total=5, backoff_factor=2, status_forcelist=[429, 500, 502, 503, 504], allowed_methods=['GET'], raise_on_status=False)))
DRIVE = 'https://www.googleapis.com/drive/v3/files'
log = lambda *a: print(*a, flush=True)

def ls(folder):
    out, tok = [], None
    while True:
        p = {'q': f"'{folder}' in parents and trashed=false", 'pageSize': 1000, 'fields': 'nextPageToken,files(id,name,createdTime,modifiedTime,size)'}
        if tok: p['pageToken'] = tok
        r = S.get(DRIVE, params=p); r.raise_for_status(); j = r.json(); out += j.get('files', []); tok = j.get('nextPageToken')
        if not tok: return out

def newest(files, name):
    c = [f for f in files if f['name'] == name]
    return max(c, key=lambda f: f.get('modifiedTime') or f['createdTime']) if c else None

def dl(f):
    r = S.get(f"{DRIVE}/{f['id']}", params={'alt': 'media'}); r.raise_for_status()
    if f.get('size') and int(f['size']) != len(r.content): raise RuntimeError(f"{f['name']}: size mismatch")
    return r.content

def get(url, tries=3):
    for i in range(tries):
        try:
            with urllib.request.urlopen(urllib.request.Request(url, headers={'User-Agent': 'Mozilla/5.0 (cfb model)'}), timeout=60) as r: return json.load(r)
        except Exception:
            if i == tries - 1: raise
            time.sleep(4 * (i + 1))

def run(*cmd, env=None):
    log('$', ' '.join(str(c) for c in cmd))
    r = subprocess.run([str(c) for c in cmd], capture_output=True, text=True, env=dict(os.environ, **(env or {})))
    log('\n'.join((r.stdout + r.stderr).strip().splitlines()[-12:]))
    if r.returncode: raise RuntimeError(f'{cmd[2] if len(cmd) > 2 else cmd[0]} failed')
    return r.stdout

def scripts():
    files = ls(SCRIPTS_FOLDER)
    for n in NAMES + ['MANIFEST.sha256']:
        f = newest(files, n)
        if not f: raise RuntimeError(f'{n} missing from the CFB scripts folder')
        open(os.path.join(SCR, n), 'wb').write(dl(f))
        if n.endswith('.py'): py_compile.compile(os.path.join(SCR, n), doraise=True)
    p = newest(ls(MODEL_FILES), 'params.json')
    if not p: raise RuntimeError('params.json missing from model files')
    open(os.path.join(SCR, 'params.json'), 'wb').write(dl(p))
    for n in ['backtest_summary.csv', 'backtest_extra.csv', 'best_pick_tiers.csv', 'calibration.csv'] if LIVE else []:
        open(os.path.join(SCR, n), 'wb').write(dl(newest(ls(MODEL_FILES), n)))
    bad = []
    for line in open(os.path.join(SCR, 'MANIFEST.sha256')):
        h, _, n = line.strip().partition('  ')
        fp = os.path.join(SCR, n.strip().lstrip('*'))
        if h and os.path.exists(fp) and hashlib.sha256(open(fp, 'rb').read()).hexdigest() != h: bad.append(n.strip())
    if bad: log(f'note: MANIFEST differs for {bad} (Drive has newer copies than the manifest; using the newest files like the Claude task)')
    log('scripts: downloaded, sizes match Drive, all compile')

def ct_of(iso):
    return datetime.fromisoformat(iso.replace('Z', '+00:00')).astimezone(CT)

def kick(d):
    return d.strftime('%a ') + (d.strftime('%I:%M').lstrip('0') + ('a' if d.hour < 12 else 'p'))

def side_ml(o, side):
    v = ((o.get(side + 'TeamOdds') or {}).get('moneyLine'))
    if v is None: v = ((((o.get('moneyline') or {}).get(side) or {}).get('close') or {}).get('odds'))
    try: return float(str(v).replace('+', '')) if v not in (None, '', 'OFF') else ''
    except ValueError: return ''

def home_spread(o, h_abbr):
    d = str(o.get('details') or '').strip()
    if d.upper() in ('EVEN', 'PK', "PICK'EM"): return 0.0
    m = re.match(r'^(\S+)\s+([-+]?\d+(?:\.\d+)?)$', d)
    if not m: return ''
    v = abs(float(m.group(2)))
    return -v if m.group(1) == h_abbr else v

def espn_days(days):
    evs = []
    for k in days:
        d = get(ESPN + (TODAY + timedelta(days=k)).strftime('%Y%m%d'))
        evs += d.get('events') or []
    return {e['id']: e for e in evs}.values()

def comp(e):
    c = (e.get('competitions') or [{}])[0]; cs = c.get('competitors') or []
    h = next((x for x in cs if x.get('homeAway') == 'home'), None); a = next((x for x in cs if x.get('homeAway') == 'away'), None)
    return c, h, a

def extra_finals(cutoff):
    rows = []
    for e in espn_days(range(-8, 1)):
        c, h, a = comp(e); st = (c.get('status') or {}).get('type') or {}
        if not (h and a and st.get('completed')): continue
        d = ct_of(e['date'])
        if cutoff and d + timedelta(hours=4) > cutoff: continue     # not final yet when the Claude sheet was made
        rows.append(dict(date=d.strftime('%Y-%m-%d %H:%M'), away=a['team']['id'], home=h['team']['id'],
                         away_score=a.get('score'), home_score=h.get('score'), neutral=int(bool(c.get('neutralSite')))))
    p = os.path.join(OUT, 'extra_finals.csv')
    with open(p, 'w', newline='') as f:
        w = csv.DictWriter(f, fieldnames=['date', 'away', 'home', 'away_score', 'home_score', 'neutral']); w.writeheader(); w.writerows(rows)
    log(f'extra finals from ESPN: {len(rows)} (duplicates of the feed are skipped by build_ratings)')
    return p

def slate():
    rows = []
    for e in espn_days(range(0, 8)):
        c, h, a = comp(e); st = (c.get('status') or {}).get('type') or {}
        if not (h and a) or st.get('state') != 'pre': continue
        o = (c.get('odds') or [{}])[0] if c.get('odds') else {}
        d = ct_of(e['date'])
        rows.append(dict(game_date=d.strftime('%Y-%m-%d'), kickoff=kick(d), away=a['team']['id'], home=h['team']['id'],
                         neutral=int(bool(c.get('neutralSite'))), away_ml=side_ml(o, 'away'), home_ml=side_ml(o, 'home'),
                         home_spread=home_spread(o, h['team'].get('abbreviation', ''))))
    p = os.path.join(OUT, 'slate.csv')
    with open(p, 'w', newline='') as f:
        w = csv.DictWriter(f, fieldnames=['game_date', 'kickoff', 'away', 'home', 'neutral', 'away_ml', 'home_ml', 'home_spread']); w.writeheader(); w.writerows(rows)
    log(f'slate: {len(rows)} upcoming games in the next 7 days')
    return p

def claude_sheet():
    pat = re.compile(rf'^{SEASON} CFB Week \d+ Picks \(\w{{3}} \d{{1,2}}\) data\.csv$')
    fs = [f for f in ls(WEEKLY_PICKS) if pat.match(f['name'])]
    return max(fs, key=lambda f: f['createdTime']) if fs else None

def compare(mine, f):
    theirs = {(str(r['away_id']), str(r['home_id'])): r for r in csv.DictReader(dl(f).decode().splitlines())}
    n = same = 0; diffs = []
    for m in mine:
        t = theirs.get((str(m['away_id']), str(m['home_id'])))
        if not t: continue
        n += 1; d = []
        if m['pick'] != t['pick']: d.append(f"pick {m['pick']} vs {t['pick']}")
        if abs(float(m['proj_margin']) - float(t['proj_margin'])) > 0.15: d.append(f"margin {m['proj_margin']} vs {t['proj_margin']}")
        if abs(float(m['model_wp']) - float(t['model_wp'])) > 0.002: d.append(f"win {m['model_wp']} vs {t['model_wp']}")
        if d: diffs.append(f"{m['away']} @ {m['home']}: " + '; '.join(d))
        else: same += 1
        log(f"{m['away']:>18} @ {m['home']:<18} " + ('MATCH' if not d else '; '.join(d)))
    log(f"\n=== shadow vs Claude: {f['name']}: {same} of {n} games match ===")
    return dict(sheet=f['name'], games=n, match=same, diffs=diffs)

def live():
    log(f"college football {RUN} run, {'test' if TEST else 'live'}, {NOW:%Y-%m-%d %H:%M} CT, season {SEASON}")
    scripts()
    run('bash', os.path.join(SCR, 'fetch_data.sh'), DATA, SEASON - 4, SEASON)
    ex = extra_finals(None)
    run(sys.executable, '-I', os.path.join(SCR, 'build_ratings.py'), DATA, OUT, SEASON, os.path.join(SCR, 'params.json'), ex, env={'CFB_DATA': DATA})
    if 'fallback' in json.load(open(os.path.join(OUT, 'state.json'))).get('model', 'old'):
        raise SystemExit('the upgraded model could not run (see WARNING above): nothing saved')
    sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
    import cfb_live
    src = os.path.join(REPO, 'data', 'cfb'); d = os.path.join(ART, 'data_cfb') if TEST else src
    if TEST: shutil.copytree(src, d, dirs_exist_ok=True)
    L = cfb_live.Live(sys.modules[__name__], d, TEST)
    bad = L.check(ex) if TEST else 0
    L.go(RUN, ex)
    for n in L.notes: log('note:', n)
    if TEST:
        for root, _, fs in sorted(os.walk(d)):
            for fn in sorted(fs):
                fp = os.path.join(root, fn); log(f'\n--- {os.path.relpath(fp, d)} ({os.path.getsize(fp):,} bytes) ---')
                if fn.endswith('.csv') or fn == 'record.json': log(''.join(open(fp, encoding='utf-8').readlines()[:5 if fn.endswith('.csv') else 90]))
        import base64, io, tarfile      # the artifact can't always be downloaded, so the log carries the files too
        b = io.BytesIO()
        with tarfile.open(fileobj=b, mode='w:gz') as t: t.add(d, 'cfb')
        log('FILES64 ' + base64.b64encode(b.getvalue()).decode())
    if L.problems or bad: raise SystemExit('PROBLEMS: ' + ('; '.join(L.problems) or f'{bad} checks differ from the Claude tasks'))


def main():
    if LIVE: return live()
    scripts()
    run('bash', os.path.join(SCR, 'fetch_data.sh'), DATA, SEASON - 4, SEASON)
    sh = claude_sheet()
    cutoff = ct_of(sh['createdTime']) if sh else None
    ex = extra_finals(cutoff)
    run(sys.executable, '-I', os.path.join(SCR, 'build_ratings.py'), DATA, OUT, SEASON, os.path.join(SCR, 'params.json'), ex, env={'CFB_DATA': DATA})
    sl = slate()
    if sh:   # compare on the Claude sheet's own games and lines (same slate), so only the model is being tested
        theirs = list(csv.DictReader(dl(sh).decode().splitlines()))
        cs = os.path.join(OUT, 'claude_slate.csv')
        with open(cs, 'w', newline='') as f:
            w = csv.DictWriter(f, fieldnames=['game_date', 'kickoff', 'away', 'home', 'neutral', 'away_ml', 'home_ml', 'home_spread']); w.writeheader()
            for r in theirs: w.writerow({k: (r.get(k + '_id') if k in ('away', 'home') else r.get(k, '')) for k in w.fieldnames})
        run(sys.executable, '-I', os.path.join(SCR, 'picks.py'), DATA, OUT, cs)
        res = compare(list(csv.DictReader(open(os.path.join(OUT, 'picks.csv')))), sh)
        shutil.copy(os.path.join(OUT, 'picks.csv'), os.path.join(ART, 'shadow_vs_claude_picks.csv'))
    else:
        res = None; log('no Claude CFB picks sheet to compare with')
    if os.path.getsize(sl) > 80:
        run(sys.executable, '-I', os.path.join(SCR, 'picks.py'), DATA, OUT, sl)
        shutil.copy(os.path.join(OUT, 'picks.csv'), os.path.join(ART, 'picks_next7.csv'))
    for n in ('ratings.csv', 'state.json', 'slate.csv', 'extra_finals.csv'):
        if os.path.exists(os.path.join(OUT, n)): shutil.copy(os.path.join(OUT, n), ART)
    json.dump(res or {}, open(os.path.join(ART, 'compare.json'), 'w'), indent=1)
    model = json.load(open(os.path.join(OUT, 'state.json'))).get('model', 'old')
    log('model:', model)
    if 'fallback' in model: raise SystemExit('the upgraded model could not run, so the OLD ratings were used (see WARNING above)')
    if sh and sh['createdTime'] < '2026-12-23T12:55': log('that sheet was made by the old model; differences are expected'); return
    if res and res['games'] and res['match'] < res['games']:
        raise SystemExit(f"shadow mismatch: {res['games'] - res['match']} of {res['games']} games differ")

if __name__ == '__main__':
    main()
