"""Premier League + MLS match model (built Dec 16, 2026). Runs entirely on GitHub (no Claude, no Drive).

usage: python3 -I scripts/soccer_model.py <repo dir> <epl|mls> [--backtest]

Model: Dixon-Coles. Each team has an attack and a defense rating, plus one home-field number; goals are Poisson with
  home goals ~ exp(home + attack_home - defense_away), away goals ~ exp(attack_away - defense_home),
  and the usual Dixon-Coles correction for 0-0 / 1-0 / 0-1 / 1-1. Fit by maximum likelihood on the last three seasons,
  older matches weighted down (half-life tuned in the backtest), ratings pulled toward average (ridge) so promoted /
  expansion teams start near the middle. Probabilities for home win / draw / away win come from the score matrix.

Every run:
  1. results from ESPN (data/soccer/<lg>/history.csv keeps every final, keyed by ESPN ids - no name matching)
  2. fit, then price every match in the next 7 days that hasn't started; ESPN odds (3-way moneyline + total) for the
     market's no-vig %; picks for not-yet-started matches are rewritten each run, so the graded pick is the last one
     before kickoff -> data/soccer/<lg>/picks/<match date>.csv
  3. grades finished matches -> data/soccer/<lg>/results/<date>.csv (the pick = the more likely winner; a draw grades ✗)
  4. data/soccer/<lg>/block.json for picks.json (Dashboard Data Publish puts it in) and ratings.json
--backtest: walk-forward over the last season and this one (refit weekly on matches before each week), half-life tuned
  on the season before; log loss / accuracy vs Pinnacle closing odds from football-data.co.uk -> backtest.json.
Statistical model only - not betting advice.
"""
import sys, os, io, csv, json, math, time, re, urllib.request, difflib
from datetime import datetime, timedelta, date
from zoneinfo import ZoneInfo
import numpy as np
from scipy.optimize import minimize
from scipy.stats import poisson

REPO, LG = os.path.abspath(sys.argv[1]), sys.argv[2]
BACKTEST = '--backtest' in sys.argv
CT = ZoneInfo('America/Chicago')
NOW = datetime.now(CT)
TODAY = NOW.date()
CFG = {
    'epl': dict(slug='eng.1', label='Premier League', fd='https://www.football-data.co.uk/mmz4281/{s}/E0.csv',
                season_start=(8, 1), months=list(range(8, 13)) + list(range(1, 6))),
    'mls': dict(slug='usa.1', label='MLS', fd='https://www.football-data.co.uk/new/USA.csv',
                season_start=(2, 1), months=list(range(2, 13))),
}[LG]
ESPN = f"https://site.api.espn.com/apis/site/v2/sports/soccer/{CFG['slug']}/scoreboard"
OUT = os.path.join(REPO, 'data', 'soccer', LG)
for d in ('picks', 'results'):
    os.makedirs(os.path.join(OUT, d), exist_ok=True)
HIST = os.path.join(OUT, 'history.csv')
PARAMS = os.path.join(OUT, 'params.json')   # tuned by --backtest
DEFAULT = {'half_life': 240, 'ridge': 2.0}
MAXG = 10


def log(*a):
    print(*a, flush=True)


def get(url, tries=3, raw=False):
    for i in range(tries):
        try:
            req = urllib.request.Request(url, headers={'User-Agent': 'Mozilla/5.0 (soccer model)'})
            with urllib.request.urlopen(req, timeout=60) as r:
                b = r.read()
                return b if raw else json.loads(b)
        except Exception as e:
            if getattr(e, 'code', None) in (400, 403, 404):
                return None
            if i == tries - 1:
                raise
            time.sleep(3 * (i + 1))


def season_of(d):
    m, dd = CFG['season_start']
    return d.year if (d.month, d.day) >= (m, dd) else d.year - 1


# ---------- 1. results ----------
def events(d1, d2):
    """ESPN's soccer scoreboard takes one date at a time (a date range is refused), so days are fetched in parallel."""
    from concurrent.futures import ThreadPoolExecutor
    days = [d1 + timedelta(days=i) for i in range((d2 - d1).days + 1)]
    days = [d for d in days if d.month in CFG['months']]
    with ThreadPoolExecutor(8) as ex:
        js = list(ex.map(lambda d: get(f"{ESPN}?dates={d:%Y%m%d}") or {}, days))
    seen, out = set(), []
    for j in js:
        for e in j.get('events') or []:
            if e.get('id') not in seen:
                seen.add(e.get('id')); out.append(e)
    return out


def parse(e):
    c = (e.get('competitions') or [{}])[0]
    t = {x.get('homeAway'): x for x in c.get('competitors') or []}
    if 'home' not in t or 'away' not in t:
        return None
    st = ((c.get('status') or e.get('status') or {}).get('type') or {})
    when = datetime.fromisoformat(e['date'].replace('Z', '+00:00')).astimezone(CT)
    def sc(x):
        try:
            return int(float(x.get('score')))
        except (TypeError, ValueError):
            return None
    return dict(id=str(e['id']), date=when.date().isoformat(), kick=when, state=st.get('state'), done=bool(st.get('completed')),
                detail=st.get('shortDetail') or '', neutral=bool(c.get('neutralSite')),
                hid=str(t['home']['team']['id']), aid=str(t['away']['team']['id']),
                home=t['home']['team'].get('abbreviation') or t['home']['team'].get('shortDisplayName'),
                away=t['away']['team'].get('abbreviation') or t['away']['team'].get('shortDisplayName'),
                hname=t['home']['team'].get('displayName'), aname=t['away']['team'].get('displayName'),
                hg=sc(t['home']), ag=sc(t['away']), odds=next((o for o in (c.get('odds') or []) if o), None))


HCOLS = ['id', 'date', 'season', 'hid', 'aid', 'home', 'away', 'hname', 'aname', 'hg', 'ag', 'neutral']


def load_hist():
    if not os.path.exists(HIST):
        return {}
    return {r['id']: r for r in csv.DictReader(open(HIST, encoding='utf-8'))}


def update_hist():
    H = load_hist()
    first = not H
    start = date(season_of(TODAY) - 3, *CFG['season_start']) if first else TODAY - timedelta(days=21)
    d = start
    n0 = len(H)
    while d <= TODAY:
        e = min(d + timedelta(days=30), TODAY)
        if True:
            for ev in events(d, e):
                p = parse(ev)
                if p and p['done'] and p['hg'] is not None and p['ag'] is not None and 'SHOOTOUT' not in p['detail'].upper():
                    H[p['id']] = dict(id=p['id'], date=p['date'], season=season_of(date.fromisoformat(p['date'])), hid=p['hid'], aid=p['aid'],
                                      home=p['home'], away=p['away'], hname=p['hname'], aname=p['aname'], hg=p['hg'], ag=p['ag'],
                                      neutral=int(p['neutral']))
        d = e + timedelta(days=1)
    rows = sorted(H.values(), key=lambda r: (r['date'], r['id']))
    with open(HIST, 'w', newline='', encoding='utf-8') as f:
        w = csv.DictWriter(f, fieldnames=HCOLS); w.writeheader(); w.writerows(rows)
    log(f'history: {len(rows)} finals ({len(rows) - n0} new{" - first backfill" if first else ""})')
    return rows


# ---------- 2. model ----------
def fit(rows, asof, half_life, ridge, seasons=3):
    lo = date(season_of(asof) - (seasons - 1), *CFG['season_start'])
    M = [r for r in rows if lo <= date.fromisoformat(r['date']) < asof]
    teams = sorted({r['hid'] for r in M} | {r['aid'] for r in M})
    ix = {t: i for i, t in enumerate(teams)}
    n = len(teams)
    if n < 4 or len(M) < 30:
        return None
    hi = np.array([ix[r['hid']] for r in M]); ai = np.array([ix[r['aid']] for r in M])
    hg = np.array([int(r['hg']) for r in M]); ag = np.array([int(r['ag']) for r in M])
    neu = np.array([int(r['neutral']) for r in M])
    age = np.array([(asof - date.fromisoformat(r['date'])).days for r in M])
    w = 0.5 ** (age / half_life)

    def nll(x):
        att, dfn, home, mu = x[:n], x[n:2 * n], x[2 * n], x[2 * n + 1]
        lh = np.exp(mu + home * (1 - neu) + att[hi] - dfn[ai])
        la = np.exp(mu + att[ai] - dfn[hi])
        ll = hg * np.log(lh) - lh + ag * np.log(la) - la
        pen = ridge * (np.sum(att ** 2) + np.sum(dfn ** 2))
        g_att = np.zeros(n); g_dfn = np.zeros(n)
        rh = w * (hg - lh); ra = w * (ag - la)
        np.add.at(g_att, hi, rh); np.add.at(g_att, ai, ra)
        np.add.at(g_dfn, ai, -rh); np.add.at(g_dfn, hi, -ra)
        g = np.concatenate([-g_att + 2 * ridge * att, -g_dfn + 2 * ridge * dfn,
                            [-np.sum(rh * (1 - neu)), -np.sum(rh + ra)]])
        return -np.sum(w * ll) + pen, g
    x0 = np.zeros(2 * n + 2); x0[2 * n] = 0.25; x0[2 * n + 1] = 0.2
    r = minimize(nll, x0, jac=True, method='L-BFGS-B')
    x = r.x
    # Dixon-Coles low-score correction, fit after (one number)
    att, dfn, home, mu = x[:n], x[n:2 * n], x[2 * n], x[2 * n + 1]
    lh = np.exp(mu + home * (1 - neu) + att[hi] - dfn[ai]); la = np.exp(mu + att[ai] - dfn[hi])
    best = (0.0, 1e18)
    for rho in np.arange(-0.2, 0.101, 0.01):
        t = np.ones(len(M))
        m00 = (hg == 0) & (ag == 0); m10 = (hg == 1) & (ag == 0); m01 = (hg == 0) & (ag == 1); m11 = (hg == 1) & (ag == 1)
        t[m00] = 1 - lh[m00] * la[m00] * rho; t[m10] = 1 + la[m10] * rho; t[m01] = 1 + lh[m01] * rho; t[m11] = 1 - rho
        if np.any(t <= 0):
            continue
        v = -np.sum(w * np.log(t))
        if v < best[1]:
            best = (float(rho), v)
    return dict(teams=teams, att=dict(zip(teams, att.tolist())), dfn=dict(zip(teams, dfn.tolist())), home=float(home), mu=float(mu),
                rho=best[0], n=len(M), asof=asof.isoformat())


def probs(m, hid, aid, neutral=False):
    a_h, d_h = m['att'].get(hid, 0.0), m['dfn'].get(hid, 0.0)
    a_a, d_a = m['att'].get(aid, 0.0), m['dfn'].get(aid, 0.0)
    lh = math.exp(m['mu'] + (0 if neutral else m['home']) + a_h - d_a)
    la = math.exp(m['mu'] + a_a - d_h)
    g = np.arange(MAXG + 1)
    P = np.outer(poisson.pmf(g, lh), poisson.pmf(g, la))
    rho = m['rho']
    P[0, 0] *= 1 - lh * la * rho; P[1, 0] *= 1 + la * rho; P[0, 1] *= 1 + lh * rho; P[1, 1] *= 1 - rho
    P /= P.sum()
    ph, pd_, pa = float(np.tril(P, -1).sum()), float(np.trace(P)), float(np.triu(P, 1).sum())
    tot = np.add.outer(g, g)
    return dict(ph=ph, pd=pd_, pa=pa, lh=lh, la=la, over25=float(P[tot > 2.5].sum()), P=P)


# ---------- market ----------
def am2p(a):
    try:
        a = float(a)
    except (TypeError, ValueError):
        return None
    return 100 / (a + 100) if a > 0 else -a / (-a + 100)


def market(odds):
    """No-vig home / draw / away from ESPN's 3-way moneyline; total line."""
    if not odds:
        return None, None
    def ml(side):     # Jan 1 2027: ESPN dropped homeTeamOdds.moneyLine from its scoreboard; the price now sits in moneyline.home.close.odds
        v = (odds.get('drawOdds' if side == 'draw' else side + 'TeamOdds') or {}).get('moneyLine')
        if v is None:
            v = (((odds.get('moneyline') or {}).get(side) or {}).get('close') or {}).get('odds')
        return 100 / 200 if str(v).upper() in ('EVEN', 'EV') else am2p(v)
    h, a, d = ml('home'), ml('away'), ml('draw')
    tot = odds.get('overUnder')
    if None in (h, a, d):
        return None, tot
    s = h + a + d
    return dict(ph=h / s, pd=d / s, pa=a / s, provider=(odds.get('provider') or {}).get('name')), tot


# ---------- 3/4. picks, grading, block ----------
PCOLS = ['Game ID', 'Date', 'Kickoff (CT)', 'Away', 'Home', 'Home %', 'Draw %', 'Away %', 'Pick', 'Win %', 'Vegas %',
         'Vegas Home %', 'Vegas Draw %', 'Vegas Away %', 'xG Away', 'xG Home', 'Model Total', 'Market Total', 'Total Lean',
         'Over 2.5 %', 'Priced At (CT)']
RCOLS = ['Game ID', 'Date', 'Away', 'Home', 'Pick', 'Win %', 'Vegas %', 'Best Pick', 'Final', 'Result', 'Draw %',
         'Model Total', 'Market Total', 'Actual Total', 'Total Lean', 'O/U Result']


def write_csv(path, rows, cols):
    with open(path, 'w', newline='', encoding='utf-8') as f:
        w = csv.DictWriter(f, fieldnames=cols, extrasaction='ignore'); w.writeheader(); w.writerows(rows)


def price(m, e):
    p = probs(m, e['hid'], e['aid'], e['neutral'])
    mk, tot = market(e['odds'])
    pick_home = p['ph'] >= p['pa']
    pick, win = (e['home'], p['ph']) if pick_home else (e['away'], p['pa'])
    vegas = None if not mk else (mk['ph'] if pick_home else mk['pa'])
    mt = p['lh'] + p['la']
    lean = '' if tot in (None, '') else ('Over' if mt > float(tot) else 'Under' if mt < float(tot) else '')
    return {'Game ID': e['id'], 'Date': e['date'], 'Kickoff (CT)': f"{e['kick']:%a %-I:%M %p}", 'Away': e['away'], 'Home': e['home'],
            'Home %': round(100 * p['ph'], 1), 'Draw %': round(100 * p['pd'], 1), 'Away %': round(100 * p['pa'], 1),
            'Pick': pick, 'Win %': round(100 * win, 1), 'Vegas %': '' if vegas is None else round(100 * vegas, 1),
            'Vegas Home %': '' if not mk else round(100 * mk['ph'], 1), 'Vegas Draw %': '' if not mk else round(100 * mk['pd'], 1),
            'Vegas Away %': '' if not mk else round(100 * mk['pa'], 1),
            'xG Away': round(p['la'], 2), 'xG Home': round(p['lh'], 2), 'Model Total': round(mt, 2),
            'Market Total': '' if tot in (None, '') else tot, 'Total Lean': lean, 'Over 2.5 %': round(100 * p['over25'], 1),
            'Priced At (CT)': f'{NOW:%Y-%m-%d %H:%M}'}, p, mk


def num(v):
    try:
        return float(v)
    except (TypeError, ValueError):
        return None


def grade(H):
    byid = {r['id']: r for r in H}
    done = {os.path.basename(f)[:-4] for f in os.listdir(os.path.join(OUT, 'results'))}
    graded = 0
    for f in sorted(os.listdir(os.path.join(OUT, 'picks'))):
        d = f[:-4]
        if d in done or d >= TODAY.isoformat():
            continue
        P = list(csv.DictReader(open(os.path.join(OUT, 'picks', f), encoding='utf-8')))
        R = []
        for p in P:
            r = byid.get(p['Game ID'])
            if not r:
                continue
            hg, ag = int(r['hg']), int(r['ag'])
            won = (p['Pick'] == p['Home'] and hg > ag) or (p['Pick'] == p['Away'] and ag > hg)
            at, mt = hg + ag, num(p['Market Total'])
            ou = '' if mt is None or not p['Total Lean'] else ('P' if at == mt else '✓' if (at > mt) == (p['Total Lean'] == 'Over') else '✗')
            R.append({**{k: p.get(k, '') for k in ('Game ID', 'Date', 'Away', 'Home', 'Pick', 'Win %', 'Vegas %', 'Draw %', 'Model Total', 'Market Total', 'Total Lean')},
                      'Best Pick': '', 'Final': f"{p['Away']} {ag}–{p['Home']} {hg}", 'Result': '✓' if won else '✗',
                      'Actual Total': at, 'O/U Result': ou})
        if R and len(R) == len(P):   # grade a day only when every match on it is final
            write_csv(os.path.join(OUT, 'results', f), R, RCOLS); graded += len(R)
    log(f'graded {graded} matches')


def why(m, e, p):
    rk = sorted(m['teams'], key=lambda t: -(m['att'][t] + m['dfn'][t]))
    r = {t: i + 1 for i, t in enumerate(rk)}
    return (f"power #{r.get(e['aid'], '?')} {e['away']} vs #{r.get(e['hid'], '?')} {e['home']}; "
            f"expected goals {p['la']:.1f}–{p['lh']:.1f}; draw {100 * p['pd']:.0f}%" + ('' if e['neutral'] else '; home field'))


def live():
    H = update_hist()
    par = json.load(open(PARAMS)) if os.path.exists(PARAMS) else DEFAULT
    m = fit(H, TODAY + timedelta(days=1), par['half_life'], par['ridge'])
    if not m:
        log('not enough recent matches to fit (offseason?)'); grade(H); return
    log(f"fit: {m['n']} matches, {len(m['teams'])} teams, home {m['home']:+.3f}, rho {m['rho']:+.2f}, half-life {par['half_life']} d")
    upcoming = [p for p in (parse(e) for e in events(TODAY, TODAY + timedelta(days=7))) if p and p['state'] == 'pre']
    byday = {}
    games = []
    for e in upcoming:
        row, p, mk = price(m, e)
        byday.setdefault(e['date'], []).append(row)
        mt = row['Model Total']
        games.append({'id': e['id'], 'date': e['date'], 'away': e['away'], 'home': e['home'], 'pick': row['Pick'],
                      'win': row['Win %'], 'draw': row['Draw %'], 'probs': [row['Away %'], row['Draw %'], row['Home %']],
                      'conf': 'Draw likely' if p['pd'] >= max(p['ph'], p['pa']) else ('Strong' if row['Win %'] >= 60 else 'Lean' if row['Win %'] >= 45 else 'Toss-up'),
                      'best': False, 'vegas': row['Vegas %'] if row['Vegas %'] != '' else None,
                      'mkt3': None if not mk else [round(100 * mk['pa'], 1), round(100 * mk['pd'], 1), round(100 * mk['ph'], 1)],
                      'agrees': None if not mk else ((mk['ph'] >= mk['pa']) == (p['ph'] >= p['pa'])),
                      'proj': [row['xG Away'], row['xG Home']], 'fTotal': round(mt, 1),
                      'total': num(row['Market Total']), 'lean': row['Total Lean'], 'why': why(m, e, p)})
    # picks for matches not started are rewritten each run (the graded pick is the last one before kickoff)
    for d, rows in byday.items():
        path = os.path.join(OUT, 'picks', f'{d}.csv')
        keep = []
        if os.path.exists(path):
            ids = {r['Game ID'] for r in rows}
            keep = [r for r in csv.DictReader(open(path, encoding='utf-8')) if r['Game ID'] not in ids]
        write_csv(path, sorted(keep + rows, key=lambda r: (r['Date'], r['Kickoff (CT)'])), PCOLS)
    grade(H)
    # block for picks.json: today's and upcoming picks plus yesterday's (so finished matches still show their pick)
    keepd = {(TODAY - timedelta(days=1)).isoformat(), TODAY.isoformat()}
    old = []
    for d in keepd:
        path = os.path.join(OUT, 'picks', f'{d}.csv')
        if os.path.exists(path):
            for r in csv.DictReader(open(path, encoding='utf-8')):
                if r['Game ID'] not in {g['id'] for g in games}:
                    old.append({'id': r['Game ID'], 'date': r['Date'], 'away': r['Away'], 'home': r['Home'], 'pick': r['Pick'],
                                'win': num(r['Win %']), 'draw': num(r['Draw %']), 'probs': [num(r['Away %']), num(r['Draw %']), num(r['Home %'])],
                                'conf': '', 'best': False, 'vegas': num(r['Vegas %']),
                                'mkt3': None if num(r['Vegas Draw %']) is None else [num(r['Vegas Away %']), num(r['Vegas Draw %']), num(r['Vegas Home %'])],      # the pick still follows Vegas once the match has started
                                'proj': [num(r['xG Away']), num(r['xG Home'])],
                                'fTotal': num(r['Model Total']), 'total': num(r['Market Total']), 'lean': r['Total Lean'], 'why': ''})
    block = {'sheet': f"{CFG['label']} model (GitHub)", 'url': '', 'updated': NOW.isoformat(timespec='seconds'),
             'games': sorted(old + games, key=lambda g: (g['date'], g['id']))}
    json.dump(block, open(os.path.join(OUT, 'block.json'), 'w'), ensure_ascii=False, indent=0)
    rk = sorted(m['teams'], key=lambda t: -(m['att'][t] + m['dfn'][t]))
    names = {}
    last = max(int(r['season']) for r in H); cur = {r['hid'] for r in H if int(r['season']) == last} | {r['aid'] for r in H if int(r['season']) == last}
    for r in H:
        names[r['hid']] = (r['home'], r['hname']); names[r['aid']] = (r['away'], r['aname'])
    json.dump({'updated': NOW.isoformat(timespec='seconds'), 'home_adv_goals': round(math.exp(m['mu'] + m['home']) - math.exp(m['mu']), 3),
               'teams': {t: {'rank': i + 1, 'abbr': names.get(t, ('', ''))[0], 'team': names.get(t, ('', ''))[1],
                             'att': round(m['att'][t], 3), 'def': round(m['dfn'][t], 3), 'rating': round(m['att'][t] + m['dfn'][t], 3), 'cur': t in cur}
                         for i, t in enumerate(rk)}},
              open(os.path.join(OUT, 'ratings.json'), 'w'), ensure_ascii=False, indent=0)
    log(f'{len(games)} upcoming matches priced; block has {len(block["games"])}')
    for g in games[:12]:
        log(f"  {g['date']} {g['away']} @ {g['home']}: {g['pick']} {g['win']}% (draw {g['draw']}%) vegas {g['vegas']}")


# ---------- backtest ----------
ALIAS = {  # football-data short names -> words in ESPN's display names
    "man city": "manchester city", "man united": "manchester united", "nott'm forest": "nottingham forest",
    "spurs": "tottenham", "wolves": "wolverhampton", "sheffield weds": "sheffield wednesday", "west brom": "west bromwich",
    "qpr": "queens park", "newcastle": "newcastle united", "brighton": "brighton", "leeds": "leeds united",
    "la galaxy": "la galaxy", "los angeles fc": "lafc", "ny red bulls": "new york red bulls", "new york city": "new york city fc",
    "dc united": "d.c. united", "inter miami": "inter miami", "minnesota": "minnesota united", "st. louis city": "st. louis city",
    "sporting kansas city": "sporting kansas city", "atlanta utd": "atlanta united", "seattle sounders": "seattle sounders",
}


def nrm(s):
    s = ALIAS.get(str(s).lower().strip(), str(s).lower().strip())
    return re.sub(r'[^a-z ]', '', s.replace('&', 'and')).replace(' fc', '').replace('afc ', '').strip()


def fd_closing(seasons):
    """football-data.co.uk Pinnacle (or average) closing odds -> {(date, home name): (ph, pd, pa)} no-vig."""
    out = {}
    urls = [CFG['fd'].format(s=f'{s % 100:02d}{(s + 1) % 100:02d}') for s in seasons] if '{s}' in CFG['fd'] else [CFG['fd']]
    for u in urls:
        b = get(u, raw=True)
        if not b:
            log('football-data: no file', u); continue
        for r in csv.DictReader(io.StringIO(b.decode('utf-8-sig', 'replace'))):
            home = r.get('HomeTeam') or r.get('Home'); dt = r.get('Date')
            trip = [r.get(k) for k in ('PSCH', 'PSCD', 'PSCA')]
            if not all(trip):
                trip = [r.get(k) for k in ('AvgCH', 'AvgCD', 'AvgCA')]
            if not (home and dt and all(trip)):
                continue
            try:
                d = datetime.strptime(dt, '%d/%m/%Y' if len(dt.split('/')[-1]) == 4 else '%d/%m/%y').date()
                inv = [1 / float(x) for x in trip]
            except ValueError:
                continue
            s = sum(inv)
            out[(d, nrm(home))] = tuple(x / s for x in inv)
    return out


def match_market(M, r):
    d = date.fromisoformat(r['date'])
    h = nrm(r['hname'])
    for dd in (d, d - timedelta(days=1), d + timedelta(days=1)):   # ESPN dates are Central, football-data's UK/local
        keys = [k for k in M if k[0] == dd]
        if not keys:
            continue
        names = [k[1] for k in keys]
        hit = [k for k in keys if k[1] and (k[1] in h or h in k[1])]
        if not hit:
            c = difflib.get_close_matches(h, names, n=1, cutoff=0.75)
            hit = [k for k in keys if c and k[1] == c[0]]
        if hit:
            return M[hit[0]]
    return None


def backtest():
    H = update_hist()
    cur = season_of(TODAY)
    test_seasons = [cur - 1, cur]
    tune_season = cur - 2

    def run(season, hl, ridge):
        R = [r for r in H if int(r['season']) == season]
        out, m, wk = [], None, None
        for r in R:
            d = date.fromisoformat(r['date'])
            k = d.isocalendar()[:2]
            if k != wk:
                m, wk = fit(H, d, hl, ridge), k
            if not m or r['hid'] not in m['att'] or r['aid'] not in m['att']:
                continue
            p = probs(m, r['hid'], r['aid'], bool(int(r['neutral'])))
            hg, ag = int(r['hg']), int(r['ag'])
            y = 0 if hg > ag else 1 if hg == ag else 2
            out.append((r, p, y))
        return out

    def ll(rows):
        return -sum(math.log(max([x[1]['ph'], x[1]['pd'], x[1]['pa']][x[2]], 1e-9)) for x in rows) / len(rows) if rows else None
    grid = [(hl, rg) for hl in (60, 120, 240, 365, 540) for rg in (0.5, 2.0, 5.0, 10.0, 20.0)]
    scores = []
    for hl, rg in grid:
        rows = run(tune_season, hl, rg)
        scores.append((ll(rows), hl, rg, len(rows)))
        log(f'tune {tune_season}: half-life {hl} ridge {rg}: log loss {scores[-1][0] or float("nan"):.4f} on {len(rows)}')
    _, hl, rg, _ = min(s for s in scores if s[0] is not None)
    json.dump({'half_life': hl, 'ridge': rg, 'tuned_on': tune_season, 'tuned': TODAY.isoformat()}, open(PARAMS, 'w'), indent=1)
    MK = fd_closing(test_seasons)
    res = {'league': CFG['label'], 'built': NOW.isoformat(timespec='seconds'), 'params': {'half_life': hl, 'ridge': rg, 'tuned_on': tune_season},
           'how': 'Walk-forward: each week is predicted by a model fit only on matches before that week. Market = Pinnacle closing '
                  'odds (football-data.co.uk), vig removed. Log loss over home/draw/away (lower = better); uniform guess = 1.0986.',
           'seasons': {}}
    for s in test_seasons:
        rows = run(s, hl, rg)
        if not rows:
            continue
        mm = [(x, match_market(MK, x[0])) for x in rows]
        withm = [(x, q) for x, q in mm if q]
        acc = sum(int(np.argmax([x[1]['ph'], x[1]['pd'], x[1]['pa']]) == x[2]) for x in rows) / len(rows)
        e = {'matches': len(rows), 'log_loss_model': round(ll(rows), 4), 'accuracy_model': round(100 * acc, 1),
             'pick_hit_pct': round(100 * sum((x[1]['ph'] >= x[1]['pa'] and x[2] == 0) or (x[1]['pa'] > x[1]['ph'] and x[2] == 2) for x in rows) / len(rows), 1),
             'draws_pct': round(100 * sum(x[2] == 1 for x in rows) / len(rows), 1), 'market_matched': len(withm)}
        if withm:
            e['log_loss_model_same'] = round(-sum(math.log(max([x[1]['ph'], x[1]['pd'], x[1]['pa']][x[2]], 1e-9)) for x, _ in withm) / len(withm), 4)
            e['log_loss_market'] = round(-sum(math.log(max(q[x[2]], 1e-9)) for x, q in withm) / len(withm), 4)
            bl = []
            for wgt in (0.0, 0.1, 0.2, 0.3, 0.5):
                v = 0
                for x, q in withm:
                    mp = np.array([x[1]['ph'], x[1]['pd'], x[1]['pa']]); qp = np.array(q)
                    b = np.exp(wgt * np.log(mp) + (1 - wgt) * np.log(qp)); b /= b.sum()
                    v -= math.log(max(b[x[2]], 1e-9))
                bl.append((round(v / len(withm), 4), wgt))
            e['best_blend'] = {'log_loss': min(bl)[0], 'weight_on_model': min(bl)[1]}
            e['accuracy_market'] = round(100 * sum(int(np.argmax(q) == x[2]) for x, q in withm) / len(withm), 1)
        res['seasons'][str(s)] = e
        log(f'{s}: {json.dumps(e)}')
    json.dump(res, open(os.path.join(OUT, 'backtest.json'), 'w'), indent=1)


if __name__ == '__main__':
    backtest() if BACKTEST else live()
