"""NHL daily model on GitHub Actions (Dec 5, 2026). No Claude, no Drive files: everything lives in the repo.

usage: python3 -I scripts/nhl_daily.py <repo dir> <fastRhockey-nhl-data dir>

  1. ratings from the fastRhockey NHL data (updated every morning) with the tuned settings in data/nhl/params.json
  2. today's ESPN scoreboard (odds: moneyline, puck line, total) -> picks for games that haven't started
     (re-runs keep the earlier price for games already under way)
  3. grades yesterday's picks from ESPN finals -> data/nhl/results/<date>.csv and the Season Tracker (History tab)
  4. data/nhl/block.json = yesterday + today in the dashboard's picks format (publish_data.py puts it in picks.json)
Statistical model only - not betting advice.
"""
import sys, os, csv, json, time, urllib.request
from datetime import datetime, timedelta
from zoneinfo import ZoneInfo
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__))); import logcells      # Season Tracker numbers go in as numbers, not text
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import pandas as pd
import math
import nhl_model as M
import next_models as NX
import learn
import nhl_lineup
LOG = []

REPO, DATA = os.path.abspath(sys.argv[1]), os.path.abspath(sys.argv[2])
CT = ZoneInfo('America/Chicago'); NOW = datetime.now(CT)
# --eve (Jan 1 2027, the owner): 9:17 PM CT, TOMORROW's games at tonight's line -> data/nhl/eve/<date>.json. Shown as early picks until the
# morning run replaces them; never graded or logged.
EVE = '--eve' in sys.argv or ('--day' not in sys.argv and NOW.hour >= 20)
TODAY = NOW.date() + timedelta(days=1 if EVE else 0); Y1 = TODAY - timedelta(days=1)
SEASON = TODAY.year + 1 if TODAY.month >= 8 else TODAY.year
LABEL = f'{SEASON - 1}-{str(SEASON)[2:]}'
OUT = os.path.join(REPO, 'data', 'nhl')
SB = 'https://site.api.espn.com/apis/site/v2/sports/hockey/nhl/scoreboard'
TRACKER = '1EZUyTMkSO98ZEse6VXqXLCoAlNa8GXXiZ48s-j_aGao'
ESPN2NHL = {'LA': 'LAK', 'NJ': 'NJD', 'SJ': 'SJS', 'TB': 'TBL', 'UTAH': 'UTA', 'WSH': 'WSH'}
COLS = ['Game ID', 'Date', 'Start (CT)', 'Away', 'Home', 'Proj Away', 'Proj Home', 'Probable Winner', 'Win %', 'Confidence',
        'Away ML', 'Home ML', 'Vegas Win % (pick)', 'Best Pick', 'Puck Line', 'Puck Line Pick', 'Cover %', 'Model Total',
        'Market Total', 'Total Lean', 'Over %', 'Why']
RES = ['Game ID', 'Date', 'Away', 'Home', 'Pick', 'Win %', 'Vegas %', 'Best Pick', 'Final', 'Result', 'Puck Line Pick', 'ATS',
       'Model Total', 'Market Total', 'Actual Total', 'Total Lean', 'O/U Result']
problems = []


def log(*a):
    print(*a, flush=True)


def get(url, tries=3):
    for i in range(tries):
        try:
            req = urllib.request.Request(url + ('&' if '?' in url else '?') + f'_={int(time.time())}', headers={'User-Agent': 'Mozilla/5.0 (nhl model)'})
            with urllib.request.urlopen(req, timeout=40) as r:
                return json.loads(r.read())
        except Exception:
            if i == tries - 1:
                raise
            time.sleep(4 * (i + 1))


def num(v):
    try:
        return float(str(v).replace('+', '').replace('%', ''))
    except (TypeError, ValueError):
        return None


def novig(ml_a, ml_b):
    def imp(m):
        return 100 / (m + 100) if m > 0 else -m / (-m + 100)
    if ml_a is None or ml_b is None:
        return None
    a, b = imp(ml_a), imp(ml_b)
    return a / (a + b)


def games_from(sb):
    out = []
    for e in sb.get('events', []):
        c = (e.get('competitions') or [{}])[0]
        cs = c.get('competitors', [])
        h = next((x for x in cs if x.get('homeAway') == 'home'), None); a = next((x for x in cs if x.get('homeAway') == 'away'), None)
        if not h or not a:
            continue
        st = (e.get('status') or {}).get('type') or {}
        o = (c.get('odds') or [{}])[0] if c.get('odds') else {}
        def ml(side):
            v = (o.get(f'{side}TeamOdds') or {}).get('moneyLine')
            if v is None:
                v = (((o.get('moneyline') or {}).get(side) or {}).get('close') or {}).get('odds')
            return num(v)
        def goalie(x):      # ESPN's probable starter
            return next((((p.get('athlete') or {}).get('displayName')) for p in x.get('probables') or []), None)
        out.append(dict(id=str(e['id']), start=pd.Timestamp(e['date']).tz_convert(CT), state=st.get('state'), season_type=(e.get('season') or {}).get('type'),
                        home=h['team']['abbreviation'], away=a['team']['abbreviation'], hs=num(h.get('score')), as_=num(a.get('score')),
                        hg=goalie(h), ag=goalie(a), hml=ml('home'), aml=ml('away'), total=num(o.get('overUnder')), details=o.get('details') or ''))
    return out


def conf(p):
    return 'Toss-up' if p < 55 else 'Lean' if p < 60 else 'Solid' if p < 65 else 'Strong'


def price(R, g, rank, tired=frozenset()):
    nh, na = ESPN2NHL.get(g['home'], g['home']), ESPN2NHL.get(g['away'], g['away'])
    e = M.expected(R, nh, na)
    if not e:
        problems.append(f"no rating for {g['away']} @ {g['home']}"); return None
    pr = M.probs(e[0], e[1], R['p']['ot_k']); p_old = pr['win']
    # Dec 23 2026 (the owner's OK): back-to-backs. The win chance moves about 6 points against a tired team (scripts/next_models.py nhl_win), and the
    # expected goals shift to match it, so the puck line and projected score agree. Better in 12 of 13 seasons, 2015-27.
    bh, ba = g['home'] in tired, g['away'] in tired; p_new = NX.nhl_win(p_old, bh, ba); lo, hi = -0.6, 0.6
    target = p_old if learn.use(REPO, 'nhl') == 'old' else p_new      # Dec 24 2026: scripts/learn.py rolls it back if it stops helping
    for _ in range(30):
        s = (lo + hi) / 2
        if M.probs(e[0] * math.exp(s), e[1] * math.exp(-s), R['p']['ot_k'])['win'] < target: lo = s
        else: hi = s
    e = (e[0] * math.exp(s), e[1] * math.exp(-s)); pr = M.probs(e[0], e[1], R['p']['ot_k'])
    ph = pr['win']; home_pick = ph >= 0.5
    pick = g['home'] if home_pick else g['away']; win = round(100 * (ph if home_pick else 1 - ph))
    nv = novig(g['hml'], g['aml'])
    vegas = None if nv is None else round(100 * (nv if home_pick else 1 - nv))
    fav_home = (g['hml'] is not None and g['aml'] is not None and g['hml'] < g['aml']) or (nv is None and ph >= 0.5)
    fav, dog = (g['home'], g['away']) if fav_home else (g['away'], g['home'])
    p_fav = pr['home_by2'] if fav_home else pr['away_by2']   # favorite wins by 2+ (was the home dog's chance when the road team was favored, fixed Dec 11 2026)
    pl_pick, cover = (f'{fav} -1.5', p_fav) if p_fav > 0.5 else (f'{dog} +1.5', 1 - p_fav)
    mt = round(e[0] + e[1], 2)
    over = M.p_over(pr['grid'], g['total']) if g['total'] else None
    best = vegas is not None and vegas >= 60 and win >= 60
    why = [f"power #{rank.get(nh, '?')} vs #{rank.get(na, '?')}", f'model goals {e[1]:.1f}–{e[0]:.1f}', 'home ice' if home_pick else 'road team']
    if bh != ba:
        why.append(f"{g['home'] if bh else g['away']} on a back-to-back")
    if vegas is not None and vegas < 50:
        why.append(f"Vegas favors {g['home'] if pick == g['away'] else g['away']} — lower confidence")
    LOG.append(dict(id=g['id'], date=str(g['start'].date()), away=g['away'], home=g['home'], new=round(p_new, 4), old=round(p_old, 4), line='' if nv is None else round(nv, 4)))
    return {'Game ID': g['id'], 'Date': str(g['start'].date()), 'Start (CT)': g['start'].strftime('%-I:%M %p'), 'Away': g['away'], 'Home': g['home'],
            'Proj Away': round(e[1], 2), 'Proj Home': round(e[0], 2), 'Probable Winner': pick, 'Win %': win, 'Confidence': conf(win),
            'Away ML': '' if g['aml'] is None else int(g['aml']), 'Home ML': '' if g['hml'] is None else int(g['hml']),
            'Vegas Win % (pick)': '' if vegas is None else vegas, 'Best Pick': '★' if best else '', 'Puck Line': f'{fav} -1.5',
            'Puck Line Pick': pl_pick, 'Cover %': round(100 * cover), 'Model Total': mt, 'Market Total': '' if g['total'] is None else g['total'],
            'Total Lean': '' if over is None else ('Over' if over > 0.5 else 'Under'), 'Over %': '' if over is None else round(100 * over),
            'Why': '; '.join(why)}


def read_csv(p):
    return list(csv.DictReader(open(p))) if os.path.exists(p) else []


def write_csv(p, rows, cols):
    os.makedirs(os.path.dirname(p), exist_ok=True)
    with open(p, 'w', newline='') as f:
        w = csv.DictWriter(f, fieldnames=cols); w.writeheader(); w.writerows(rows)


def grade(day):
    picks = read_csv(os.path.join(OUT, 'picks', f'{day}.csv'))
    if not picks or os.path.exists(os.path.join(OUT, 'results', f'{day}.csv')):
        return []
    fin = {g['id']: g for g in games_from(get(f'{SB}?dates={day:%Y%m%d}')) if g['state'] == 'post'}
    out = []
    for p in picks:
        g = fin.get(p['Game ID'])
        if not g or g['hs'] is None:
            continue
        if (g['away'], g['home']) == (p['Home'], p['Away']):      # ESPN can swap the sides of a neutral-site game after the pick
            g = dict(g, hs=g['as_'], as_=g['hs'])
        hw = g['hs'] > g['as_']; pick_home = p['Probable Winner'] == p['Home']
        side, n = p['Puck Line Pick'].rsplit(' ', 1); n = float(n)
        m = (g['hs'] - g['as_']) if side == p['Home'] else (g['as_'] - g['hs'])
        ats = '✓' if m + n > 0 else '✗'
        tot = g['hs'] + g['as_']; mk = num(p['Market Total'])
        ou = '' if mk is None or not p['Total Lean'] else ('P' if tot == mk else '✓' if (tot > mk) == (p['Total Lean'] == 'Over') else '✗')
        out.append({'Game ID': p['Game ID'], 'Date': p['Date'], 'Away': p['Away'], 'Home': p['Home'], 'Pick': p['Probable Winner'],
                    'Win %': p['Win %'], 'Vegas %': p['Vegas Win % (pick)'], 'Best Pick': p['Best Pick'],
                    'Final': f"{p['Away']} {int(g['as_'])}–{p['Home']} {int(g['hs'])}", 'Result': '✓' if hw == pick_home else '✗',
                    'Puck Line Pick': p['Puck Line Pick'], 'ATS': ats, 'Model Total': p['Model Total'], 'Market Total': p['Market Total'],
                    'Actual Total': int(tot), 'Total Lean': p['Total Lean'], 'O/U Result': ou})
    if out and len(out) == len(picks):
        write_csv(os.path.join(OUT, 'results', f'{day}.csv'), out, RES)
        log(f'graded {day}: {sum(r["Result"] == "✓" for r in out)}-{sum(r["Result"] == "✗" for r in out)}')
        return out
    log(f'{day}: {len(out)} of {len(picks)} final - grading later')
    return []


def tracker(rows):
    """Append graded games to the Season Tracker Log (History tab). New keys only; never overwrites."""
    if not rows or not os.environ.get('GOOGLE_SA_JSON'):
        return
    from google.oauth2 import service_account
    from google.auth.transport.requests import AuthorizedSession
    S = AuthorizedSession(service_account.Credentials.from_service_account_info(
        json.loads(os.environ['GOOGLE_SA_JSON']), scopes=['https://www.googleapis.com/auth/spreadsheets']))
    # Dec 27 2026: retry short Google outages (a 503 on the season tracker failed a publish run)
    from requests.adapters import HTTPAdapter
    from urllib3.util.retry import Retry
    S.mount('https://', HTTPAdapter(max_retries=Retry(total=5, backoff_factor=2, status_forcelist=[429, 500, 502, 503, 504], allowed_methods=['GET'], raise_on_status=False)))
    base = f'https://sheets.googleapis.com/v4/spreadsheets/{TRACKER}'
    r = S.get(f'{base}/values/Log!A1:A'); r.raise_for_status()
    col = r.json().get('values', [])
    have = [x[0] for x in col if x]
    new = []
    for x in rows:
        k = f"NHL|{x['Game ID']}"
        if k in have:
            continue
        new.append([k, 'NHL', LABEL, x['Date'], x['Away'], x['Home'], x['Pick'], str(x['Win %']), str(x['Vegas %']), x['Best Pick'], x['Final'],
                    x['Result'], x['Puck Line Pick'], x['ATS'], str(x['Model Total']), str(x['Market Total']), str(x['Actual Total']),
                    x['Total Lean'], x['O/U Result'], '', '', f"{LABEL} NHL Results ({x['Date']}) - GitHub"])
    if not new:
        return
    first = len(col) + 1  # row after the last filled cell (blank rows in between still count)
    # grow the grid BEFORE touching rows past it - reading a range beyond the sheet's last row is a 400
    meta = S.get(base, params={'fields': 'sheets.properties'}).json()
    tab = next(x['properties'] for x in meta['sheets'] if x['properties']['title'] == 'Log')
    short = first + len(new) - 1 - tab['gridProperties']['rowCount']
    if short > 0:
        S.post(f'{base}:batchUpdate', json={'requests': [{'appendDimension': {'sheetId': tab['sheetId'], 'dimension': 'ROWS', 'length': short}}]}).raise_for_status()
    r = S.get(f'{base}/values/Log!A{first}:V{first + len(new) - 1}'); r.raise_for_status()
    if r.json().get('values'):
        raise RuntimeError('Season Tracker rows after the last key are not empty - not writing')
    r = S.put(f'{base}/values/Log!A{first}:V{first + len(new) - 1}', params={'valueInputOption': 'RAW'}, json={'values': logcells.rows(new)})
    r.raise_for_status()
    log(f'Season Tracker: {len(new)} NHL rows added')


def game(p):
    """one saved pick in the dashboard's picks format"""
    v = num(p['Vegas Win % (pick)'])
    return {'id': p['Game ID'], 'date': p['Date'], 'away': p['Away'], 'home': p['Home'], 'pick': p['Probable Winner'],
            'win': int(float(p['Win %'])), 'conf': p['Confidence'], 'best': p['Best Pick'] == '★',
            'vegas': None if v is None else int(v), 'line': p['Puck Line'], 'spreadPick': p['Puck Line Pick'],
            'cover': int(float(p['Cover %'])), 'agrees': v is None or v >= 50,
            'proj': [num(p['Proj Away']), num(p['Proj Home'])], 'fTotal': num(p['Model Total']),
            'total': num(p['Market Total']), 'lean': p['Total Lean'], 'why': p['Why']}


def block():
    games = [game(p) for d in (Y1, TODAY) for p in read_csv(os.path.join(OUT, 'picks', f'{d}.csv'))]
    b = {'sheet': f'{LABEL} NHL Picks ({TODAY:%b %d})', 'url': '', 'games': games, 'updated': NOW.isoformat(timespec='seconds')}
    json.dump(b, open(os.path.join(OUT, 'block.json'), 'w'), ensure_ascii=False, indent=0)


def eve(P):
    games = [g for g in games_from(get(f'{SB}?dates={TODAY:%Y%m%d}')) if g['season_type'] in (2, 3) and g['state'] == 'pre' and None not in (g['hml'], g['aml'])]
    log(f'early picks for {TODAY}: {len(games)} games with a line')
    if not games:
        return
    G = M.load(DATA, range(SEASON - 2, SEASON + 1)); last = G.date.max().date()
    if (TODAY - last).days > 3:
        problems.append(f'NHL data looks stale (latest final {last})')
    G = M.attach_xg(G, M.load_xg(DATA, range(SEASON - 1, SEASON + 1)))
    R = M.fit(G, pd.Timestamp(TODAY), dict(P)); rank = {t: i + 1 for i, (t, _) in enumerate(sorted(M.power(R).items(), key=lambda x: -x[1]))}
    tired = {t for g in games_from(get(f'{SB}?dates={Y1:%Y%m%d}')) if g['season_type'] in (2, 3) for t in (g['home'], g['away'])}      # plays tonight, final or not
    rows = [r for r in (price(R, g, rank, tired) for g in games) if r]
    os.makedirs(os.path.join(OUT, 'eve'), exist_ok=True)
    json.dump([game({k: str(v) for k, v in r.items()}) for r in rows], open(os.path.join(OUT, 'eve', f'{TODAY}.json'), 'w'), ensure_ascii=False, indent=0)
    log(', '.join(f"{r['Away']}@{r['Home']} {r['Probable Winner']} {r['Win %']}%" for r in rows))


def main():
    if 7 <= TODAY.month <= 9:
        return log('offseason')
    P = json.load(open(os.path.join(OUT, 'params.json')))
    if EVE:
        return eve(P)
    # 1. grade yesterday (and the day before, in case a late game wasn't final last run)
    graded = []
    for d in (Y1 - timedelta(days=1), Y1):
        try:
            graded += grade(d)
        except Exception as e:
            problems.append(f'grading {d}: {e}')
    # re-offer the last 3 graded days too: tracker() skips keys already in the Log, so a run that
    # failed after grading (results saved, sheet not written) gets backfilled on the next run
    for d in (Y1 - timedelta(days=2), Y1 - timedelta(days=1), Y1):
        rs = read_csv(os.path.join(OUT, 'results', f'{d}.csv')) or []
        seen = {x['Game ID'] for x in graded}
        graded += [x for x in rs if x['Game ID'] not in seen]
    try:
        tracker(graded)
    except Exception as e:
        problems.append(f'Season Tracker: {e}')
    # 2. tonight
    today = [g for g in games_from(get(f'{SB}?dates={TODAY:%Y%m%d}')) if g['season_type'] in (2, 3)]
    pf = os.path.join(OUT, 'picks', f'{TODAY}.csv')
    have = {r['Game ID']: r for r in read_csv(pf)}
    todo = [g for g in today if g['state'] == 'pre']
    log(f'{TODAY}: {len(today)} games, {len(todo)} not started, {len(have)} already priced')
    if todo:
        G = M.load(DATA, range(SEASON - 2, SEASON + 1))
        last = G.date.max().date()
        if (TODAY - last).days > 2:
            problems.append(f'NHL data looks stale (latest final {last})')
        X = M.load_xg(DATA, range(SEASON - 1, SEASON + 1))   # expected goals (Dec 12 2026); none -> goals + shots blend
        G = M.attach_xg(G, X)
        if not len(X):
            log('WARNING: NHL play-by-play missing, ratings ran on goals + shots only (no expected goals)')
        R = M.fit(G, pd.Timestamp(TODAY), dict(P))
        log(f"ratings: {'goals + expected goals' if R.get('X') is not None else 'goals + shots (no xG)'}")
        pw = M.power(R); rank = {t: i + 1 for i, (t, _) in enumerate(sorted(pw.items(), key=lambda x: -x[1]))}
        tired = {t for g in games_from(get(f'{SB}?dates={Y1:%Y%m%d}')) if g['season_type'] in (2, 3) and g['state'] == 'post' for t in (g['home'], g['away'])}
        log('on a back-to-back:', ', '.join(sorted(tired & {t for g in today for t in (g['home'], g['away'])})) or 'nobody')
        for g in todo:
            row = price(R, g, rank, tired)
            if row:
                have[g['id']] = row
        rows = sorted(have.values(), key=lambda r: (r['Date'], pd.Timestamp(f"{r['Date']} {r['Start (CT)']}")))
        for r in rows:
            if not (4.0 <= float(r['Model Total']) <= 8.5):
                problems.append(f"model total looks wrong: {r['Away']}@{r['Home']} {r['Model Total']}")
        write_csv(pf, rows, COLS)
        NX.log_games(REPO, 'nhl', LOG, NOW)
        try:       # Jan 1 2027: the same win chance adjusted for who's playing, side by side only (scripts/nhl_lineup.py)
            by = {g['id']: g for g in todo}; live = [dict(r, new=r['old'] if learn.use(REPO, 'nhl') == 'old' else r['new'], hg=by[r['id']]['hg'], ag=by[r['id']]['ag']) for r in LOG]
            NX.log_games(REPO, 'nhl_lineup', nhl_lineup.log_tonight(DATA, SEASON, live, get, ESPN2NHL, log), NOW)
        except Exception as e:
            problems.append(f'lineup side-by-side skipped, picks are fine: {type(e).__name__}: {e}')
        json.dump({'asof': str(TODAY), 'through': str(last), 'teams': {t: {'rank': rank[t], 'net': round(v, 2)} for t, v in pw.items()}},
                  open(os.path.join(OUT, 'power.json'), 'w'), indent=0)
        best = [r for r in rows if r['Best Pick']]
        log(f'{len(rows)} picks, {len(best)} ★: ' + ', '.join(f"{r['Probable Winner']} {r['Win %']}%" for r in best))
    block()


if __name__ == '__main__':
    try:
        main()
    except Exception as e:
        problems.append(f'{type(e).__name__}: {e}')
    if problems:
        log('PROBLEMS:\n- ' + '\n- '.join(problems))
        sys.exit(1)
