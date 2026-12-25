"""College baseball model (Dec 24 2026). Runs on GitHub, February to June. Statistical output, not betting advice.

    python3 -I scripts/cbase_daily.py <repo> [YYYY-MM-DD]      picks for that Central date; a past date is a dry run that saves nothing
    python3 -I scripts/cbase_daily.py <repo> --backtest | --preseason (ratings page before opening day)

1. results: the last few days of ESPN scoreboards are merged into data/cbase/games_<year>.csv (cbase_history.py)
2. ratings: one number per team in "squeezed" runs (margin ^ 0.7, so a 15-run win isn't worth 15 one-run wins), home field, and a scoring
   level per team. Each season starts from 95% of last year's rating and moves with every game. Opponent strength is solved for all teams at once.
3. picks for today's games -> data/cbase/picks/<date>.csv, graded -> data/cbase/results/<date>.csv, dashboard file data/cbase/block.json
Tuned on 2022-24, checked on 2025 (2,995 games, 69.0% winners) and 2026 (5,360 games, 66.0%; home team alone 60.0%). PLAYBOOK.md section 9.
Not in it: starting pitchers (ESPN doesn't list them ahead of time) and betting lines (ESPN carries none), so there is no * here.
"""
import csv, glob, json, math, os, re, sys, datetime as dt
from zoneinfo import ZoneInfo
import numpy as np
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import cbase_history as H

CT, ET = ZoneInfo('America/Chicago'), ZoneInfo('America/New_York'); NOW = dt.datetime.now(CT); TODAY = NOW.date()
POW, LAM, RHO, B = .7, 10., .95, .59          # squeeze, pull toward the prior (games), carry-over, win-chance slope
RUNS = 1.87                                   # real runs per squeezed run (2022-24)
PCOL = ['Game ID', 'Date', 'Start (CT)', 'Away', 'Home', 'Proj Away', 'Proj Home', 'Pick', 'Win %', 'Vegas %', 'Confidence', 'Total', 'Why']
RCOL = ['Game ID', 'Date', 'Away', 'Home', 'Pick', 'Win %', 'Vegas %', 'Final', 'Result', 'Total', 'Actual Total']
problems = []


def day(iso):
    """ESPN's slate day is Eastern; a game with no time yet is stamped midnight Eastern, which is still the day before in Central"""
    return dt.datetime.fromisoformat(iso.replace('Z', '+00:00')).astimezone(ET).date()


def rows(p):
    return list(csv.DictReader(open(p, encoding='utf-8'))) if os.path.exists(p) else []


def write(p, R, cols):
    os.makedirs(os.path.dirname(p), exist_ok=True)
    with open(p, 'w', newline='', encoding='utf-8') as f:
        w = csv.DictWriter(f, cols, extrasaction='ignore'); w.writeheader(); w.writerows(R)


class Ratings:
    """after(games): fold in a season's games so far. next_season() turns the result into the next prior."""
    def __init__(self):
        self.ix = {}; self.r, self.t, self.home, self.mu = np.zeros(0), np.zeros(0), 1.0, 13.0; self.info = {}

    def grow(self, G):
        for g in G:
            for s in ('home', 'away'):
                self.ix.setdefault(g[s + '_id'], len(self.ix)); self.info[g[s + '_id']] = (g[s], g[s + '_name'])
        k = len(self.ix) - len(self.r); self.r, self.t = np.r_[self.r, np.zeros(k)], np.r_[self.t, np.zeros(k)]

    def next_season(self):
        self.r, self.t = RHO * self.r, .5 * self.t

    def after(self, G):
        """solves from the season's prior; call once per snapshot"""
        G = [g for g in G if g['home_runs'] != g['away_runs']]; self.grow(G)
        if len(G) < 30:
            return self
        n, N = len(G), len(self.ix); i = np.arange(n); h = [self.ix[g['home_id']] for g in G]; a = [self.ix[g['away_id']] for g in G]
        hr, ar = np.array([float(g['home_runs']) for g in G]), np.array([float(g['away_runs']) for g in G])
        m = hr - ar; m = np.sign(m) * abs(m) ** POW; X = np.zeros((n, N + 1)); X[i, h] = 1; X[i, a] = -1; X[:, N] = [1 - int(g['neutral']) for g in G]
        pr = np.r_[self.r, self.home]; pen = np.r_[np.full(N, LAM), 60.]
        q = pr + np.linalg.solve(X.T @ X + np.diag(pen), X.T @ (m - X @ pr))
        t = hr + ar; Z = np.zeros((n, N)); Z[i, h] = 1; Z[i, a] = 1; self.mu = (200 * self.mu + t.sum()) / (200 + n)
        self.t = self.t + np.linalg.solve(Z.T @ Z + 25 * np.eye(N), Z.T @ (t - self.mu - Z @ self.t)); self.r, self.home = q[:N], q[N]
        return self

    def game(self, h, a, neutral):
        """(home win chance, home margin in runs, total)"""
        g = lambda v, i: v[self.ix[i]] if i in self.ix else 0.0
        d = g(self.r, h) - g(self.r, a) + (0 if neutral else self.home)
        return 1 / (1 + math.exp(-B * d)), RUNS * d, max(6.0, self.mu + g(self.t, h) + g(self.t, a))


def seasons(repo, before):
    return sorted(int(re.search(r'(\d{4})', os.path.basename(f))[1]) for f in glob.glob(os.path.join(repo, 'data', 'cbase', 'games_*.csv')) if int(re.search(r'(\d{4})', os.path.basename(f))[1]) < before)


def prior(repo, year):
    R = Ratings()
    for y in seasons(repo, year):
        R.after(rows(os.path.join(repo, 'data', 'cbase', f'games_{y}.csv'))); R.next_season()
    return R


def refresh(repo):
    """this season's finished games, with the last 5 days (or everything, the first time) read again from ESPN"""
    f = os.path.join(repo, 'data', 'cbase', f'games_{TODAY.year}.csv'); have = {r['id']: r for r in rows(f)}
    d0 = TODAY - dt.timedelta(days=5) if have else dt.date(TODAY.year, 2, 10); d = d0
    while d <= TODAY:
        for r in H.parse(H.get(H.URL.format(d.strftime('%Y%m%d')))):
            have[r['id']] = {k: str(v if v is not None else '') for k, v in r.items()}
        d += dt.timedelta(days=1)
    R = sorted(have.values(), key=lambda r: (r['date'], r['id']))
    if R:
        write(f, R, H.COLS)
    return R


def ml(o, side):
    v = (o.get(f'{side}TeamOdds') or {}).get('moneyLine')
    if v is None:
        v = (((o.get('moneyline') or {}).get(side) or {}).get('close') or {}).get('odds')
    try:
        v = float(str(v).replace('+', '')); return 100 / (v + 100) if v > 0 else -v / (100 - v)
    except (TypeError, ValueError):
        return None


def price(R, e, date, rank):
    c = (e.get('competitions') or [None])[0] or {}; T = {x.get('homeAway'): x for x in c.get('competitors') or []}
    if set(T) != {'home', 'away'} or not all(T[s].get('team', {}).get('id') for s in T):
        return None
    i = {s: T[s]['team']['id'] for s in T}; n = {s: T[s]['team'].get('abbreviation') or T[s]['team'].get('shortDisplayName') for s in T}
    if n['home'] == n['away']:
        n = {s: T[s]['team'].get('shortDisplayName') or n[s] for s in T}
    if 'TBD' in n.values() or not all(n.values()):
        return None
    neutral = bool(c.get('neutralSite')); p, m, t = R.game(i['home'], i['away'], neutral); hp = p >= .5; w = max(p, 1 - p)
    a, b = (t - m) / 2, (t + m) / 2
    if min(a, b) < 1:
        a, b = (1.0, max(b, 1.5)) if a < b else (max(a, 1.5), 1.0)
    o = (c.get('odds') or [None])[0] or {}; qh, qa = ml(o, 'home'), ml(o, 'away'); v = None if not qh or not qa else round(100 * (qh if hp else qa) / (qh + qa))
    pk, ot = ('home', 'away') if hp else ('away', 'home'); why = [f"power #{rank.get(i[pk], '?')} vs #{rank.get(i[ot], '?')}", 'neutral site' if neutral else 'home field' if hp else 'on the road']
    if any(x not in R.ix for x in i.values()):
        why.append('one team has no rating yet')
    return {'Game ID': e['id'], 'Date': date.isoformat(), 'Start (CT)': 'TBD' if c.get('timeValid') is False else dt.datetime.fromisoformat(e['date'].replace('Z', '+00:00')).astimezone(CT).strftime('%-I:%M %p'), 'Away': n['away'], 'Home': n['home'],
            'Proj Away': round(a, 1), 'Proj Home': round(b, 1), 'Pick': n[pk], 'Win %': round(100 * w, 1), 'Vegas %': '' if v is None else v,
            'Confidence': 'Toss-up' if w < .55 else 'Lean' if w < .62 else 'Solid' if w < .72 else 'Strong', 'Total': round(t, 1), 'Why': '; '.join(why)}


def grade(picks, G):
    fin = {g['id']: g for g in G}; out = []
    for p in picks:
        g = fin.get(p['Game ID'])
        if not g or g['home_runs'] == g['away_runs']:
            continue
        h, a = int(g['home_runs']), int(g['away_runs'])
        out.append(dict(p, Final=f"{p['Away']} {a}–{p['Home']} {h}", Result='✓' if (h > a) == (p['Pick'] == p['Home']) else '✗', **{'Actual Total': h + a}))
    return out


def save_ranks(out, R, order, played, pre):
    json.dump(dict(updated=NOW.isoformat(timespec='seconds'), asof=str(TODAY), pre=pre, n=len(order), teams={i: dict(rank=k + 1, abbr=R.info[i][0], team=R.info[i][1],
              rating=round(RUNS * float(R.r[R.ix[i]]), 1), rec='-'.join(map(str, played.get(i, [0, 0])))) for k, i in enumerate(order)}), open(os.path.join(out, 'ranks.json'), 'w', encoding='utf-8'), ensure_ascii=False, separators=(',', ':'))


def records(G):
    W = {}
    for g in G:
        for s, o in (('home', 'away'), ('away', 'home')):
            W.setdefault(g[s + '_id'], [0, 0])[int(int(g[s + '_runs']) < int(g[o + '_runs']))] += int(g['home_runs'] != g['away_runs'])
    return W


def preseason(repo):
    y = seasons(repo, TODAY.year + (TODAY.month > 6))[-1]; out = os.path.join(repo, 'data', 'cbase'); W = records(rows(os.path.join(out, f'games_{y}.csv'))); R = prior(repo, y + 1)
    order = sorted((i for i in R.ix if sum(W.get(i, [0, 0])) >= 20), key=lambda i: -R.r[R.ix[i]]); save_ranks(out, R, order, W, 'The season opens Feb 19.')
    print([(R.info[i][1], round(RUNS * R.r[R.ix[i]], 1), W[i]) for i in order[:12]])


def main(repo, date):
    live = date == TODAY; out = os.path.join(repo, 'data', 'cbase')
    if live and not 2 <= TODAY.month <= 6:
        return print('offseason')
    G = refresh(repo) if live else rows(os.path.join(out, f'games_{date.year}.csv')); R = prior(repo, date.year)
    R.after([g for g in G if day(g['date']) < date]); played = records([g for g in G if day(g['date']) < date])
    now = set(played) | {g[s + '_id'] for g in rows(os.path.join(out, f'games_{date.year - 1}.csv')) for s in ('home', 'away')}      # last year's teams stay ranked until they play
    order = sorted((i for i in R.ix if i in now), key=lambda i: -R.r[R.ix[i]]); rank = {i: k + 1 for k, i in enumerate(order)}
    ev = [e for e in H.get(H.URL.format(date.strftime('%Y%m%d'))).get('events') or [] if day(e['date']) == date] if not os.environ.get('CBASE_EVENTS') else json.load(open(os.environ['CBASE_EVENTS']))
    pf = os.path.join(out, 'picks', f'{date}.csv'); have = {r['Game ID']: r for r in rows(pf)} if live else {}; n = 0
    for e in ev:
        st = ((e.get('status') or {}).get('type') or {}).get('state')
        if live and st != 'pre':
            continue
        r = price(R, e, date, rank)
        if r:
            have[r['Game ID']] = r; n += 1
    P = sorted(have.values(), key=lambda r: (dt.datetime.max if r['Start (CT)'] == 'TBD' else dt.datetime.strptime(r['Start (CT)'], '%I:%M %p'), r['Game ID']))
    print(date, len(ev), 'games listed,', n, 'priced;', len(G), 'results this season; home field', round(R.home * RUNS, 2), 'runs; average total', round(R.mu, 1))
    print('top 10:', ', '.join(f'{R.info[i][0]} {RUNS * R.r[R.ix[i]]:+.1f}' for i in order[:10]))
    if not live:
        g = grade(P, G); print('dry run, nothing saved:', sum(x['Result'] == '✓' for x in g), 'of', len(g), 'right;', P[:2]); return
    if P:
        write(pf, P, PCOL)
    for k in range(1, 6):
        d = date - dt.timedelta(days=k); q = rows(os.path.join(out, 'picks', f'{d}.csv')); g = grade(q, G)
        if g:
            write(os.path.join(out, 'results', f'{d}.csv'), g, RCOL)
    save_ranks(out, R, order, played, '') if played else preseason(repo)
    num = lambda v: None if v in ('', None) else float(v); games = []
    for d in (date - dt.timedelta(days=1), date):
        for p in rows(os.path.join(out, 'picks', f'{d}.csv')):
            v = num(p['Vegas %']); games.append(dict(id=p['Game ID'], date=p['Date'], away=p['Away'], home=p['Home'], pick=p['Pick'], win=num(p['Win %']), conf=p['Confidence'], best=False, vegas=v, line='',
                spreadPick='', cover=None, agrees=v is None or v >= 50, proj=[num(p['Proj Away']), num(p['Proj Home'])], fTotal=num(p['Total']), total=None, lean='', why=p['Why']))
    json.dump(dict(sheet=f'{date.year} College Baseball Picks ({date:%b} {date.day})', url='https://github.com/kfarris85/dashboard/tree/main/data/cbase/picks', games=games, updated=NOW.isoformat(timespec='seconds')),
              open(os.path.join(out, 'block.json'), 'w', encoding='utf-8'), ensure_ascii=False, indent=0)
    if ev and not P:
        raise SystemExit('ESPN lists games but none could be priced')


def backtest(repo):
    R = None
    for y in seasons(repo, 9999):
        G = rows(os.path.join(repo, 'data', 'cbase', f'games_{y}.csv')); base = prior(repo, y); base.grow(G); w = n = 0; ll = 0.; mm = []; tt = []
        for d in sorted({day(g['date']) for g in G}):
            import copy
            S = copy.deepcopy(base).after([g for g in G if day(g['date']) < d])
            for g in G:
                if day(g['date']) == d and g['home_runs'] != g['away_runs']:
                    p, m, t = S.game(g['home_id'], g['away_id'], int(g['neutral'])); m0 = int(g['home_runs']) - int(g['away_runs']); q = p if m0 > 0 else 1 - p
                    w += q > .5; n += 1; ll -= math.log(q); mm.append((m, m0)); tt.append(t - int(g['home_runs']) - int(g['away_runs']))
        M = np.array(mm); print(y, n, 'games, winners', round(w / n, 4), 'log loss', round(ll / n, 4), 'runs slope', round((M[:, 0] @ M[:, 1]) / (M[:, 0] @ M[:, 0]), 3), 'total miss', round(np.abs(tt).mean(), 2), flush=True)


if __name__ == '__main__':
    repo = os.path.abspath(sys.argv[1])
    backtest(repo) if '--backtest' in sys.argv else preseason(repo) if '--preseason' in sys.argv else main(repo, dt.date.fromisoformat(sys.argv[2]) if len(sys.argv) > 2 else TODAY)
