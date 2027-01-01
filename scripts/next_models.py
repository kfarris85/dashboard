"""Upgraded models (Dec 23 2026, the owner). Research, all walk-forward: PLAYBOOK.md Section 9.
College hoops, NBA and NHL are LIVE: cbb_daily.py uses cbb_net(), nhl_daily.py uses nhl_win(), and the NBA one is inside predict.py in Drive.
Soccer runs beside the live model, with no picks and no stars. watch.py calls run(), which grades every game new against old.

cbb     team ratings from 70% closing line + 30% score, plus a score rating with 3-point luck taken out (30% of the way to the league rate)
nhl     the live win %, moved for teams on the second night of a back-to-back
soccer  the live win % combined with team ratings from past closing odds (45-day half-life)
Each game is logged before it starts to data/watch/next_<league>.csv and graded with the live model's number beside it."""
import csv, datetime as dt, glob, importlib.util, io, json, math, os, sys, time, urllib.request
from zoneinfo import ZoneInfo
import numpy as np, pandas as pd
CT = ZoneInfo('America/Chicago')
HB = 'https://raw.githubusercontent.com/sportsdataverse/hoopR-mbb-data/main/mbb/{0}/parquet/{1}_{2}.parquet'
COLS = ['id', 'date', 'away', 'home', 'logged', 'new', 'old', 'line', 'result', 'new_miss', 'old_miss', 'line_miss']
# past = the unseen seasons of the backtest: new, old, Vegas
INFO = {'cbb': dict(live=1, name='College hoops', unit='pts', past=[9.01, 9.25, 8.87], games=29210, span='2021–22 to now'),
        'nba': dict(live=1, name='NBA', unit='pts', past=[10.57, 10.69, 10.41], games=4923, span='2022–23 to 2025–26'),
        'nhl': dict(live=1, name='NHL', unit='ll', past=[.6688, .6715, .6647], games=3231, span='2024–25 to now'),
        'nhl_lineup': dict(name='NHL with tonight’s lineups', unit='ll', past=[.6699, .6706, .6672], games=2544, span='2024–25 to now, knowing the real lineup; .6714 on the last game’s lineup alone'),
        'epl': dict(name='Premier League', unit='ll', past=[.9733, .9841, .9616], games=2060, span='2021–22 to now'),
        'mls': dict(name='MLS', unit='ll', past=[1.0404, 1.0475, 1.0245], games=3082, span='2021 to 2026')}


def read(f):
    return list(csv.DictReader(open(f, encoding='utf-8'))) if os.path.exists(f) else []


def write(f, rows, cols):
    with open(f, 'w', newline='', encoding='utf-8') as h:
        w = csv.DictWriter(h, cols, extrasaction='ignore'); w.writeheader(); w.writerows(rows)


def num(v):
    try:
        x = float(v); return x if x == x else None
    except (TypeError, ValueError):
        return None


def novig(h, a):
    h, a = num(h), num(a)
    if not h or not a:
        return None
    p = lambda m: -m / (100 - m) if m < 0 else 100 / (100 + m)
    return p(h) / (p(h) + p(a))


# ---------------------------------------------------------------- college hoops
def cbb_home(day):
    """Home court in points for a game on this date (date or 'YYYY-MM-DD'). Dec 31 2026: 3.6 all season was too low in November and too
    high from January on, in all 9 seasons tested. Only the projection uses this; the ratings are still fit with 3.6, as tested."""
    m = int(str(day)[5:7]); return 4.4 if m in (10, 11) else 3.4 if m == 12 else 2.9


def pq(u):
    return pd.read_parquet(io.BytesIO(urllib.request.urlopen(u, timeout=120).read()))


def cbb_ratings(x, col, prior, hl, lam, rho, new_lam, asof):
    """x: finished games before asof. Margin ridge toward rho x last season's rating; teams with no history start at -38."""
    T = sorted(set(x.home_id) | set(x.away_id) | set(prior)); ix = {t: i for i, t in enumerate(T)}; n = len(T)
    pr = np.array([rho * prior[t] if t in prior else -38. for t in T]); lm = np.array([lam if t in prior else new_lam for t in T])
    A = np.diag(lm.astype(float)); b = lm * pr
    if len(x):
        h, a = x.home_id.map(ix).values, x.away_id.map(ix).values; y = x[col].values - np.where(x.neutral == 1, 0, 3.6)
        w = .5 ** ((asof - x.date).dt.days.values / hl)
        np.add.at(A, (h, h), w); np.add.at(A, (a, a), w); np.add.at(A, (h, a), -w); np.add.at(A, (a, h), -w); np.add.at(b, h, w * y); np.add.at(b, a, -w * y)
    return dict(zip(T, np.linalg.solve(A, b)))


def cbb_games(season, sched=None, box=None):
    s = sched if sched is not None else pq(HB.format('schedules', 'mbb_schedule', season)); b = box if box is not None else pq(HB.format('team_box', 'team_box', season))
    g = pd.DataFrame(dict(id=s.game_id.astype(str), date=pd.to_datetime(s.game_date), done=s.status_type_completed.astype(bool), home_id=s.home_id.astype(str), away_id=s.away_id.astype(str),
                          home=s.home_abbreviation, away=s.away_abbreviation, hs=pd.to_numeric(s.home_score, errors='coerce'), as_=pd.to_numeric(s.away_score, errors='coerce'),
                          neutral=s.neutral_site.fillna(False).astype(bool).astype(int), start=pd.to_datetime(s.game_date_time, utc=True))).drop_duplicates('id')
    g.loc[~(g.hs + g.as_ > 0), 'done'] = False
    k = dict(fgm='field_goals_made', tpa='three_point_field_goals_attempted', tpm='three_point_field_goals_made', ftm='free_throws_made')
    q = pd.DataFrame({'id': b.game_id.astype(str), 't': b.team_id.astype(str), **{a: pd.to_numeric(b[c], errors='coerce') for a, c in k.items()}}).drop_duplicates(['id', 't'])
    for p, t in (('h_', 'home_id'), ('a_', 'away_id')):
        g = g.merge(q.rename(columns={c: p + c for c in k} | {'t': t}), on=['id', t], how='left')
    return g


def cbb_targets(g, lines, lg3):
    pts = lambda p: g[p + 'tpa'] * lg3 * 3 * .3 + g[p + 'tpm'] * 3 * .7 + 2 * (g[p + 'fgm'] - g[p + 'tpm']) + g[p + 'ftm']
    m = g.hs - g.as_; g['margin'] = m; g['sc'] = (pts('h_') - pts('a_')).fillna(m); g['line'] = [lines.get(i, np.nan) for i in g.id]
    g['lm'] = np.where(g.line.notna(), .7 * g.line + .3 * g.sc, g.sc); return g


def cbbd(a, b, season):
    k = os.environ['CFBD_API_KEY']; u = f'https://api.collegebasketballdata.com/lines?season={season}&startDateRange={a}T00:00:00Z&endDateRange={b}T12:00:00Z'
    return json.load(urllib.request.urlopen(urllib.request.Request(u, headers={'Authorization': 'Bearer ' + k, 'Accept': 'application/json'}), timeout=90))


def bad_line(sp, hm, am):
    """spread and moneyline that disagree badly: the feed has the wrong number, so leave the game out of the ratings"""
    p = novig(hm, am)
    if p is None:
        return False
    from statistics import NormalDist
    ml = NormalDist().inv_cdf(min(.999, max(.001, p))) * 10.7
    return abs(sp) < 22 and (abs(ml - sp) > max(3, .35 * abs(sp)) or (ml * sp < 0 and abs(ml - sp) > 2.5))


def cbb_lines(W, now, season):
    """data/watch/cbb_lines.csv: closing line of every finished game this season (home margin, by ESPN team ids)."""
    f = os.path.join(W, 'cbb_lines.csv'); have = {r['key']: r for r in read(f)}; mp = json.load(open(os.path.join(W, 'cbb_teams.json'))); live = {}
    med = lambda L, k: (lambda v: float(np.median(v)) if v else None)([num(x.get(k)) for x in L if num(x.get(k)) is not None])
    for g in cbbd((now.date() - dt.timedelta(6)).isoformat(), (now.date() + dt.timedelta(2)).isoformat(), season):
        L = g.get('lines') or []; s = med(L, 'spread')
        if s is None:
            continue
        h, a = mp.get(str(g.get('homeTeamId'))), mp.get(str(g.get('awayTeamId'))); d = (dt.datetime.fromisoformat(g['startDate'].replace('Z', '+00:00')).astimezone(ZoneInfo('America/New_York'))).date().isoformat()
        r = dict(key=f'{d}_{h}_{a}', date=d, home_id=h, away_id=a, line=-s, bad=int(bad_line(-s, med(L, 'homeMoneyline'), med(L, 'awayMoneyline'))))
        if h and a:
            have[r['key']] = r
            if num(g.get('homeScore')) is not None and num(g.get('awayScore')) is not None and str(g.get('status', 'final')).lower() == 'final':
                live[r['key']] = (num(g['homeScore']), num(g['awayScore']))
    write(f, sorted(have.values(), key=lambda r: r['key']), ['key', 'date', 'home_id', 'away_id', 'line', 'bad']); return have, live


def line_for(have, r):
    for q in (0, 1, -1):
        d = (r.date + pd.Timedelta(days=q)).date().isoformat()
        for h, a, s in ((r.home_id, r.away_id, 1), (r.away_id, r.home_id, -1)):
            z = have.get(f'{d}_{h}_{a}')
            if z:
                return s * float(z['line']), int(z['bad'])
    return None, 0


def cbb_net(repo, now, asof=None):
    """Upgraded rating per team (points better than average, ESPN id) for scripts/cbb_daily.py. Refreshes data/watch/cbb_lines.csv."""
    W = os.path.join(repo, 'data', 'watch'); season = now.year + 1 if now.month >= 8 else now.year; SF = os.path.join(W, 'cbb_next_state.json'); st = json.load(open(SF)); LC = ['key', 'date', 'home_id', 'away_id', 'line', 'bad']
    if st['season'] < season - 1:       # new season: roll last season's ratings forward once
        y = st['season'] + 1; g = cbb_games(y); have = {r['key']: r for r in read(os.path.join(W, 'cbb_lines.csv'))}; z = {r.id: line_for(have, r) for r in g.itertuples()}
        g = cbb_targets(g, {i: v for i, (v, b) in z.items() if v is not None and not b}, st['lg3']); d = g[g.done]; end = d.date.max(); n = pd.concat([d.home_id, d.away_id]).value_counts(); new = {}
        for k, a in (('lm', (30, .8, .85, .05)), ('sc', (1000, 5., .85, .5))):
            new[k] = {t: round(float(v), 3) for t, v in cbb_ratings(d, k, st[k], *a, end).items() if n.get(t, 0) >= 10}
        st.update(new, season=y); json.dump(st, open(SF, 'w'), separators=(',', ':')); write(os.path.join(W, 'cbb_lines.csv'), [], LC)
    have, live = cbb_lines(W, now, season); g = cbb_games(season)
    for i, r in zip(g.index, g.itertuples()):      # last night's finals, when the box-score feed is a day behind
        q = None if r.done else live.get(f'{r.date.date()}_{r.home_id}_{r.away_id}')
        if q and sum(q) > 0:
            g.loc[i, ['hs', 'as_']] = q; g.loc[i, 'done'] = True
    z = {r.id: line_for(have, r) for r in g.itertuples()}; g = cbb_targets(g, {i: v for i, (v, b) in z.items() if v is not None and not b}, st['lg3'])
    t = pd.Timestamp(asof or now.date()); d = g[g.done & (g.date < t)]; share = d.line.notna().mean() if len(d) else 1
    if len(d) > 300 and share < .5:
        raise RuntimeError(f'closing lines found for only {share:.0%} of this season\'s games')
    L = cbb_ratings(d, 'lm', st['lm'], 30, .8, .85, .05, t); S = cbb_ratings(d, 'sc', st['sc'], 1000, 5., .85, .5, t); c = st['coef']
    return {k: round(float(c[0] * L[k] + c[1] * S[k]), 3) for k in L if k in S}, len(d), int(d.line.notna().sum())


def log_games(repo, lg, rows, now):
    """rows: dicts id, date, away, home, new, old, line. The last version logged before the game starts is the one graded."""
    f = os.path.join(repo, 'data', 'watch', f'next_{lg}.csv'); have = {r['id']: r for r in read(f)}
    for r in rows:
        if not have.get(str(r['id']), {}).get('result'):
            have[str(r['id'])] = dict(r, id=str(r['id']), logged=now.strftime('%Y-%m-%d %H:%M'), result='')
    write(f, sorted(have.values(), key=lambda r: (r['date'], str(r['id']))), COLS)


def published(lg, src=None):
    """Grade from data/<lg>/results/<date>.csv: 'AWAY 81–HOME 74'."""
    def go(repo, W, now, rows):
        import re
        for d in {r['date'] for r in rows.values() if not r.get('result')}:
            for q in read(os.path.join(repo, 'data', src or lg, 'results', d + '.csv')):
                r = rows.get(q['Game ID']); m = re.match(r'^\S+ (\d+)[–-]\S+ (\d+)$', q.get('Final', '').strip())
                if r and m:
                    a, h = int(m.group(1)), int(m.group(2)); r['result'] = (h - a) if INFO[lg]['unit'] == 'pts' else ('H' if h > a else 'A')
            if lg == 'cbb':       # Dec 23 2026, the day before the switch: the old model's number is in that day's picks file
                for q in read(os.path.join(repo, 'data', lg, 'picks', d + '.csv')):
                    r = rows.get(q['Game ID'])
                    if r and r.get('old') in ('', None) and num(q.get('Proj Home')) is not None:
                        r['old'] = round(num(q['Proj Home']) - num(q['Proj Away']), 1)
    return go


# ---------------------------------------------------------------- NHL
def nhl_win(p, home_tired, away_tired):
    """Home win chance after the back-to-back adjustment (fitted on 2012-26)."""
    q = min(.99, max(.01, p)); x = 1.1063 * math.log(q / (1 - q)) + .2744 * (bool(away_tired) - bool(home_tired)) - .0662
    return 1 / (1 + math.exp(-x))


# ---------------------------------------------------------------- soccer
SOC = {'epl': ([[.01663, .54362, .0928], [-.05143, .10057, -.13567], [.0348, -.6442, .04287]], [.02877, -.11379, .08502]),
       'mls': ([[.145, .53232, -.11066], [-.07254, -.00762, .08909], [-.07245, -.5247, .02157]], [.13352, -.21792, .0844])}


def soccer_ratings(H, asof, hl=45., lam=.4, hh=.4):
    """H: finished matches with x = .85 x log(home odds share / away share) + .15 x .45 x goal difference"""
    T = sorted({r['hid'] for r in H} | {r['aid'] for r in H}); ix = {t: i for i, t in enumerate(T)}; n = len(T); A = np.diag([lam] * n + [3.]); b = np.zeros(n + 1); b[n] = 3 * hh
    for r in H:
        w = .5 ** ((asof - dt.date.fromisoformat(r['date'])).days / hl); v = np.zeros(n + 1); v[ix[r['hid']]] = 1; v[ix[r['aid']]] = -1; v[n] = 1; A += w * np.outer(v, v); b += w * r['x'] * v
    s = np.linalg.solve(A, b); return {t: s[i] for t, i in ix.items()}, s[n]


def soccer(lg):
    def go(repo, W, now, rows):
        av, sys.argv = sys.argv, ['soccer_model.py', repo, lg]
        try:
            sp = importlib.util.spec_from_file_location('soccer_' + lg, os.path.join(repo, 'scripts', 'soccer_model.py')); M = importlib.util.module_from_spec(sp); sp.loader.exec_module(M)
        finally:
            sys.argv = av
        if now.month not in M.CFG['months']:
            return
        H = read(os.path.join(repo, 'data', 'soccer', lg, 'history.csv')); se = M.season_of(now.date()); O = M.fd_closing([se - 1, se] if lg == 'epl' else [se])
        H = [dict(r) for r in H if (now.date() - dt.date.fromisoformat(r['date'])).days < 420]; hit = 0
        for r in H:
            v = M.match_market(O, r); gd = int(r['hg']) - int(r['ag']); r['v'] = v; hit += v is not None
            r['x'] = .45 * gd if v is None else .85 * math.log(v[0] / v[2]) + .15 * .45 * gd
        if hit < .6 * len(H):
            raise RuntimeError(f'{lg}: odds matched for only {hit} of {len(H)} matches')
        R, home = soccer_ratings(H, now.date()); ids = {}
        for r in H:
            ids[r['home']] = r['hid']; ids[r['away']] = r['aid']
        C, I = SOC[lg]
        for f in sorted(glob.glob(os.path.join(repo, 'data', 'soccer', lg, 'picks', '*.csv')))[-14:]:
            for r in read(f):
                i = r['Game ID']; d = dt.date.fromisoformat(r['Date'])
                if i in rows or not 0 <= (d - now.date()).days <= 1 or r['Home'] not in ids or r['Away'] not in ids:
                    continue
                k = dt.datetime.combine(d, dt.datetime.strptime(' '.join(r['Kickoff (CT)'].split()[-2:]), '%I:%M %p').time(), CT)
                if k <= now:
                    continue
                o = [num(r[c]) / 100 for c in ('Home %', 'Draw %', 'Away %')]; s = math.log(max(o[0], .005) / max(o[2], .005)); K = R[ids[r['Home']]] - R[ids[r['Away']]] + home
                e = [math.exp(c[0] * s + c[1] * K + c[2] * abs(s) + z) for c, z in zip(C, I)]; q = [x / sum(e) for x in e]; pk = lambda v: '/'.join(f'{x:.3f}' for x in v)
                m = [num(r.get(c)) for c in ('Vegas Home %', 'Vegas Draw %', 'Vegas Away %')]
                rows[i] = dict(id=i, date=r['Date'], away=r['Away'], home=r['Home'], logged=now.strftime('%Y-%m-%d %H:%M'), new=pk(q), old=pk(o), line=pk([x / 100 for x in m]) if all(m) else '')
        F = {r['id']: r for r in H}
        for i, r in rows.items():
            if not r.get('result') and i in F:
                a, b = int(F[i]['hg']), int(F[i]['ag']); r['result'] = 'H' if a > b else 'D' if a == b else 'A'
            if r.get('result') and not r.get('line_miss') and F.get(i, {}).get('v'):      # Jan 1 2027: football-data posts closing odds days after the score; 13 graded matches never got a line
                r['line'] = '/'.join(f'{x:.3f}' for x in F[i]['v'])
    return go


# ---------------------------------------------------------------- grading and summary
def grade(r):
    """miss in points for spreads; log loss (lower is better) for win chances"""
    for k in ('new', 'old', 'line'):
        v, z = r.get(k), r['result']; r[k + '_miss'] = ''
        if v in ('', None):
            continue
        if z in ('H', 'D', 'A'):
            p = [float(x) for x in str(v).split('/')]; p = p[{'H': 0, 'D': 1, 'A': 2}[z]] if len(p) == 3 else (p[0] if z == 'H' else 1 - p[0]); r[k + '_miss'] = round(-math.log(max(p, .001)), 4)
        else:
            r[k + '_miss'] = round(abs(float(v) - float(z)), 2)


def summary(W):
    out = []
    for lg, I in INFO.items():
        x = [r for r in read(os.path.join(W, f'next_{lg}.csv')) if r['new_miss'] and r['old_miss'] and r['line_miss']]
        a = lambda k: round(sum(float(r[k]) for r in x) / len(x), 2 if I['unit'] == 'pts' else 4) if x else None
        out.append(dict(id=lg, live=I.get('live', 0), name=I['name'], unit=I['unit'], past=I['past'], past_n=I['games'], span=I['span'], n=len(x), now=[a('new_miss'), a('old_miss'), a('line_miss')]))
    return out


def run(repo, W, now, problems):
    import traceback
    for lg, fn in (('cbb', published('cbb')), ('nba', published('nba')), ('nhl', published('nhl')), ('nhl_lineup', published('nhl_lineup', 'nhl')), ('epl', soccer('epl')), ('mls', soccer('mls'))):
        f = os.path.join(W, f'next_{lg}.csv'); rows = {r['id']: r for r in read(f)}; n = len(rows)
        try:
            fn(repo, W, now, rows)
        except Exception:
            traceback.print_exc(); problems.append('next_' + lg)
        for r in rows.values():
            if r.get('result') not in ('', None):
                grade(r)
        if rows:
            write(f, sorted(rows.values(), key=lambda r: (r['date'], r['id'])), COLS)
        print(f'next {lg}: {len(rows) - n} logged, {sum(1 for r in rows.values() if r.get("result") not in ("", None))} graded', flush=True)
