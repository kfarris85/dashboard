"""Ideas being tested, no stars (Dec 23 2026, the owner). Workflow "Watch List", 9:10 AM and 4:10 PM CT. Statistical test, not betting advice.

    python3 scripts/watch.py <repo> [--backfill YYYY-MM-DD YYYY-MM-DD]

1. nba_fade    NBA sides with 65-71% of spread tickets, bet the other side (Action Network's public consensus, final pregame split
               and line). data/watch/nba_public.csv keeps every graded game. 2021-25 backtest: 520-424 (55.1%).
2. nfl_next    the upgraded NFL model (nfl_next.py) on underdogs it likes 3+ pts more than the line. First run from Wednesday on
               is the pick-time record. data/watch/nfl_next.csv. 2013-26 backtest: 373-276 (57.5%), but 86-87 since 2023.
3. nfl_live    the live NFL model's underdogs, 3+ pts, from data/nfl/clv/results_*.csv
4. cfb_next    the college football model (cfb_next.py, live since Dec 23 2026), 3+ pts off the line when first logged (up to 7 days out). data/watch/cfb_next.csv.
               2021-26 backtest: 1026-952 (51.9%) against opening lines, 1165-1194 (49.4%) against closing ones. Four CFBD calls a day, morning run.
               data/watch/cfb_qb.json {"<team id>": "<passer's athlete id>"} overrides the assumed starter (last game's main passer).
5. nfl_totals  upgraded NFL game totals (nfl_totals.py) beside the points formula, every game, data/watch/nfl_totals.csv. No lean, no pick (Dec 26 2026).
6. wind_under  NFL open-air games with 10+ mph wind in the last forecast before kickoff: bet under that total (Dec 27 2026, the owner). From nfl_totals.csv.
               Written down Dec 27, so only games from Dec 28 on count. 2016-26 at closing totals: 354-261 (57.6%), but on recorded wind, not a forecast.
7. nba_open    NBA, 2 to under 4 points off the first line, on ratings from each team's last lineup, no back-to-backs (Dec 31 2026, the owner). Written
               by early_lines.py to data/early/nba_rule.csv. October-December is graded apart from the rest: that is where the edge was in 2018-26.
8. totals      closing-line value and record for every league's game totals (totals_watch.py). Tracking only.
data/watch/summary.json feeds the "Being tested" panel. A rule passes only with 150+ graded picks and 95% confidence
(market_layer.clears_bar) on games logged since START; it still gets no star without the owner's OK.
"""
import csv, glob, json, math, os, re, sys, time, traceback, urllib.request, datetime as dt
from zoneinfo import ZoneInfo
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import market_layer as ML

REPO = os.path.abspath(sys.argv[1]); D = os.path.join(REPO, 'data', 'watch'); os.makedirs(D, exist_ok=True)
CT = ZoneInfo('America/Chicago'); NOW = dt.datetime.now(CT); START = '2026-12-23'
AN = 'https://api.actionnetwork.com/web/v2/scoreboard/publicbetting/nba?bookIds=15&date={}'
NBA_F, NFL_F = os.path.join(D, 'nba_public.csv'), os.path.join(D, 'nfl_next.csv')
NBA_C = ['id', 'date', 'away', 'home', 'home_spread', 'home_odds', 'away_odds', 'home_tix', 'home_money', 'bets', 'away_pts', 'home_pts']
NFL_C = ['game_id', 'gameday', 'away', 'home', 'logged', 'model_home_margin', 'line', 'gap', 'side', 'side_spread', 'dog3', 'close', 'home_margin', 'result', 'away_qb', 'home_qb']
CFB_F = os.path.join(D, 'cfb_next.csv')
CFB_C = ['game_id', 'date', 'away', 'home', 'logged', 'model_home_margin', 'live_home_margin', 'line', 'gap', 'side', 'side_spread', 'off3', 'close', 'home_margin', 'result', 'away_qb', 'home_qb']
problems = []


def read(f):
    return list(csv.DictReader(open(f, encoding='utf-8'))) if os.path.exists(f) else []


def write(f, rows, cols):
    with open(f, 'w', newline='', encoding='utf-8') as h:
        w = csv.DictWriter(h, cols); w.writeheader(); w.writerows(rows)


def nba_day(day):
    req = urllib.request.Request(AN.format(day.strftime('%Y%m%d')), headers={'User-Agent': 'Mozilla/5.0', 'Accept': 'application/json'})
    return nba_rows(json.loads(urllib.request.urlopen(req, timeout=40).read()), day)


def nba_rows(j, day):
    out = []
    for g in j.get('games') or []:
        if g.get('status') != 'complete' or g.get('type') not in ('reg', 'post'):
            continue
        b = g.get('boxscore') or {}
        s = {o.get('side'): o for o in (((g.get('markets') or {}).get('15') or {}).get('event') or {}).get('spread') or []}
        h, a = s.get('home'), s.get('away')
        if not h or not a or b.get('total_home_points') is None:
            continue
        pct = lambda o, k: ((o.get('bet_info') or {}).get(k) or {}).get('percent')
        ht, at = pct(h, 'tickets'), pct(a, 'tickets')
        if not ht and not at:   # no split reported
            continue
        T = {t['id']: t['abbr'] for t in g.get('teams') or []}
        out.append(dict(id=g['id'], date=day.isoformat(), away=T.get(g['away_team_id']), home=T.get(g['home_team_id']), home_spread=h['value'],
                        home_odds=h['odds'], away_odds=a['odds'], home_tix=ht, home_money=pct(h, 'money'), bets=g.get('num_bets'),
                        away_pts=b['total_away_points'], home_pts=b['total_home_points']))
    return out


def nba():
    rows = {r['id']: r for r in read(NBA_F)}
    if '--backfill' in sys.argv:
        i = sys.argv.index('--backfill'); a, z = (dt.date.fromisoformat(x) for x in sys.argv[i + 1:i + 3])
        days = [a + dt.timedelta(n) for n in range((z - a).days + 1)]
    else:
        days = [NOW.date() - dt.timedelta(n) for n in (3, 2, 1)]
    bad = 0
    for d in days:
        if d.month in (7, 8, 9):
            continue
        try:
            for r in nba_day(d):
                rows[str(r['id'])] = {k: str(v) for k, v in r.items()}
        except Exception as e:
            bad += 1; print('nba', d, 'failed:', e)
        time.sleep(1.2)
    if bad and bad == len(days):
        problems.append('Action Network feed: every day failed')
    R = sorted(rows.values(), key=lambda r: (r['date'], r['id'])); write(NBA_F, R, NBA_C); print('nba games with splits:', len(R))
    return R


def dec(a):
    a = float(a); return 1 + (a / 100 if a > 0 else 100 / -a)


def fades(R, lo=65, hi=72):
    out = []
    for r in R:
        t = float(r['home_tix']); pop_home = t >= 50; p = t if pop_home else 100 - t
        if not lo <= p < hi:
            continue
        m = float(r['home_pts']) - float(r['away_pts']) + float(r['home_spread'])   # > 0: home covered
        win = 0 if m == 0 else (1 if (m > 0) != pop_home else -1)
        out.append((r['date'], win, dec(r['away_odds'] if pop_home else r['home_odds'])))
    return out


def rec(x):
    w, l = sum(1 for a in x if a[1] > 0), sum(1 for a in x if a[1] < 0); n = w + l
    if not n:
        return dict(w=0, l=0, pct=None, z=None, roi=None)
    u = sum((o - 1) if r > 0 else -1 if r < 0 else 0 for _, r, o in x)
    return dict(w=w, l=l, pct=round(100 * w / n, 1), z=round((w / n - ML.BREAK_EVEN) / math.sqrt(ML.BREAK_EVEN * (1 - ML.BREAK_EVEN) / n), 2), roi=round(100 * u / len(x), 1))


def nfl():
    import nfl_next as X
    p = json.load(open(os.path.join(D, 'nfl_next_params.json'))); g = X.games()
    season = NOW.year if NOW.month >= 3 else NOW.year - 1
    rows = {r['game_id']: r for r in read(NFL_F)}
    left = g[(g.season == season) & g.result.isna()]
    if len(left) and (NOW.weekday() in (2, 3, 4, 5, 6)):
        week = int(left.week.min()); wk = g[(g.season == season) & (g.week == week)]
        today = NOW.date().isoformat()
        need = [r.game_id for r in wk.itertuples() if r.game_id not in rows and r.result != r.result and r.spread_line == r.spread_line
                and (r.gameday > today or (r.gameday == today and str(r.gametime) > NOW.astimezone(ZoneInfo('America/New_York')).strftime('%H:%M')))
                and (dt.date.fromisoformat(r.gameday) - NOW.date()).days <= 6]
        if need:
            T, Q = X.load_pbp(range(season - 6, season + 1))
            for r in X.predict(g, T, Q, season, week, p).itertuples():
                if r.game_id not in need:
                    continue
                gap = round(r.margin - r.line, 1); home = gap > 0; sp = -r.line if home else r.line
                rows[r.game_id] = dict(game_id=r.game_id, gameday=r.gameday, away=r.away, home=r.home, logged=NOW.strftime('%Y-%m-%d %H:%M'),
                                       model_home_margin=r.margin, line=r.line, gap=abs(gap), side=r.home if home else r.away, side_spread=sp,
                                       dog3='1' if abs(gap) >= 3 and sp > 0 else '', close='', home_margin='', result='', away_qb=r.away_qb, home_qb=r.home_qb)
            print('nfl week', week, 'logged', len(need))
    G = g.set_index('game_id')
    for k, r in rows.items():
        if r.get('result') or k not in G.index or G.at[k, 'result'] != G.at[k, 'result']:
            continue
        m = float(G.at[k, 'result']); r['close'] = G.at[k, 'spread_line']; r['home_margin'] = m
        c = (m if r['side'] == r['home'] else -m) + float(r['side_spread'])
        r['result'] = 'P' if c == 0 else '✓' if c > 0 else '✗'
    R = sorted(rows.values(), key=lambda r: (r['gameday'], r['game_id'])); write(NFL_F, R, NFL_C)
    return R


def cfbd(path, year, kind):
    req = urllib.request.Request(f'https://api.collegefootballdata.com/{path}?year={year}&seasonType={kind}',
                                 headers={'Authorization': 'Bearer ' + os.environ['CFBD_API_KEY'], 'Accept': 'application/json'})
    return json.load(urllib.request.urlopen(req, timeout=90))


def cfb():
    import statistics, pandas as pd, cfb_next as X
    rows = {r['game_id']: r for r in read(CFB_F)}; today = NOW.date().isoformat()
    season = NOW.year if NOW.month >= 8 else NOW.year - 1
    late = NOW.month in (12, 1); kinds = ('regular', 'postseason') if late else ('regular',)
    open_ = any(not r['result'] for r in rows.values())
    if not os.environ.get('CFBD_API_KEY') or NOW.hour >= 13 and '--cfb' not in sys.argv or not (NOW.month >= 9 or (NOW.month == 8 and NOW.day >= 22) or NOW.month == 1 or open_):
        return sorted(rows.values(), key=lambda r: (r['date'], r['game_id']))
    G, L = [], {}
    for k in kinds:
        G += cfbd('games', season, k)
        for g in cfbd('lines', season, k):
            c = [float(l['spread']) for l in g.get('lines') or [] if l.get('spread') is not None]
            if c:
                L[int(g["id"])] = statistics.median_low(c)
    G = {int(g['id']): g for g in G}
    ex = pd.DataFrame([dict(game_id=i, game_date=g['startDate'], neutral_site=bool(g.get('neutralSite')), home_id=g['homeId'], away_id=g['awayId'],
                            home_score=g.get('homePoints') if g.get('completed') else None, away_score=g.get('awayPoints') if g.get('completed') else None) for i, g in G.items()])
    st = json.load(open(os.path.join(D, 'cfb_next_state.json')))
    while st['season'] < season - 1:       # a new season: roll last season's ratings forward once
        y = st['season'] + 1; old = {int(r['game_id']): float(r['close']) for r in read(os.path.join(D, 'cfb_lines.csv')) if int(r['season']) == y}
        if y == season - 1:
            for k in ('regular', 'postseason'):
                for g in cfbd('lines', y, k):
                    c = [float(l['spread']) for l in g.get('lines') or [] if l.get('spread') is not None]
                    if c:
                        old[int(g['id'])] = statistics.median(c)
        st = X.end_state(st, y, old); json.dump(st, open(os.path.join(D, 'cfb_next_state.json'), 'w'), separators=(',', ':'))
    now = pd.Timestamp(NOW.replace(tzinfo=None)); fbs = lambda g: 'fbs' in (str(g.get('homeClassification')).lower(), str(g.get('awayClassification')).lower())
    S = X.season_games(season, L, ex)
    need = [r.game_id for r in S.itertuples() if r.margin != r.margin and r.line == r.line and now < r.date <= now + pd.Timedelta(days=7) and str(r.game_id) not in rows and fbs(G.get(r.game_id, {}))]
    if need:
        f = os.path.join(D, 'cfb_qb.json'); qb = {int(k): str(v) for k, v in json.load(open(f)).items()} if os.path.exists(f) else {}
        for r in X.predict(st, S, need, starters=qb).itertuples():
            g = G[r.game_id]; gap = round(r.margin - r.line, 1); home = gap > 0
            rows[str(r.game_id)] = dict(game_id=str(r.game_id), date=S.loc[S.game_id == r.game_id, 'date'].iloc[0].date().isoformat(), away=g['awayTeam'], home=g['homeTeam'],
                                        logged=NOW.strftime('%Y-%m-%d %H:%M'), model_home_margin=round(r.margin, 1), live_home_margin=round(r.live, 1), line=r.line, gap=abs(gap),
                                        side=g['homeTeam'] if home else g['awayTeam'], side_spread=(-r.line if home else r.line) + 0., off3='1' if abs(gap) >= 3 else '',
                                        close='', home_margin='', result='', away_qb=r.away_qb, home_qb=r.home_qb)
        print('cfb logged', len(need))
    F = S.set_index('game_id'); old = read(os.path.join(D, 'cfb_lines.csv'))      # the live model reads closing lines from here
    new = [dict(game_id=i, season=season, close=c, open='', books='', home_id=G[i]['homeId'], away_id=G[i]['awayId']) for i, c in L.items() if i in G and G[i].get('completed')]
    have = {r['game_id']: r for r in old}
    for r in new:
        k = str(r['game_id']); o = have.get(k, {}); have[k] = dict(r, open=o.get('open', ''), books=o.get('books', ''))
    write(os.path.join(D, 'cfb_lines.csv'), sorted(have.values(), key=lambda r: int(r['game_id'])), ['game_id', 'season', 'close', 'open', 'books', 'home_id', 'away_id'])
    for k, r in rows.items():
        k = int(k)
        if r['result'] or k not in F.index or F.at[k, 'margin'] != F.at[k, 'margin']:
            continue
        m = float(F.at[k, 'margin']); r['home_margin'] = m; r['close'] = F.at[k, 'line'] if F.at[k, 'line'] == F.at[k, 'line'] else ''
        c = (m if r['side'] == r['home'] else -m) + float(r['side_spread']); r['result'] = 'P' if c == 0 else '✓' if c > 0 else '✗'
    R = sorted(rows.values(), key=lambda r: (r['date'], r['game_id'])); write(CFB_F, R, CFB_C)
    return R


def cfb_miss(R):
    x = [r for r in R if r['result'] and r['date'] >= START]
    if not x:
        return 'Average miss on 5,528 games, 2021–26: this model 12.65, the old one 12.99, Vegas 12.08'
    a = lambda c: sum(abs(float(r[c]) - float(r['home_margin'])) for r in x) / len(x)
    return f"Average miss, {len(x)} games since {START[5:]}: this model {a('model_home_margin'):.1f}, the old one {a('live_home_margin'):.1f}, Vegas {a('line'):.1f}"


WIND_MIN, WIND_START = 10, '2026-12-28'


def wind_under():
    """-> graded bets, upcoming games. The wind and total are the last ones logged before kickoff."""
    R = [r for r in read(os.path.join(D, 'nfl_totals.csv')) if r['date'] >= WIND_START and r['wind'] not in ('', None) and float(r['wind']) >= WIND_MIN]; out = []
    for r in R:
        if r['result']:
            m = float(r['line']) - float(r['result']); out.append((r['date'], (m > 0) - (m < 0), dec(r.get('under_odds') or -110)))
    return out, [f"{r['away']} @ {r['home']} under {float(r['line']):g} ({float(r['wind']):.0f} mph)" for r in R if not r['result']]


OPEN_START = '2027-01-01'


def nba_open():
    """-> the two halves of the season as tests. Dates are US Eastern, from the first line on."""
    R = [r for r in read(os.path.join(REPO, 'data', 'early', 'nba_rule.csv')) if r['rule'] == '1']; out = []
    for r in R:
        r['day'] = dt.datetime.fromisoformat(r['start'].replace('Z', '+00:00')).astimezone(ZoneInfo('America/New_York')).date().isoformat()
    for i, name, months, w, l, pn in (('nba_open_fall', 'NBA openers, October to December: model 2–4 off', (10, 11, 12), 215, 160, '2018–22 and 2024–26 at opening lines, best of about 50 splits tried, so expect less'),
                                      ('nba_open_rest', 'NBA openers, January on: model 2–4 off', (1, 2, 3, 4, 5, 6), 409, 355, '2018–22 and 2024–26 at opening lines')):
        x = [r for r in R if int(r['day'][5:7]) in months and r['day'] >= OPEN_START]; g = [r for r in x if r['result']]
        c = [float(r['clv']) for r in g if r['clv'] not in ('', None)]; up, dn = sum(v > 0 for v in c), sum(v < 0 for v in c)
        t = dict(id=i, name=name, start=OPEN_START, past=rec([('', 1, dec(-110))] * w + [('', -1, dec(-110))] * l), past_note=pn,
                 now=rec([(r['day'], {'✓': 1, '✗': -1}.get(r['result'], 0), dec(-110)) for r in g]), next=[f"{r['side']} {float(r['side_num']):+g}" for r in x if not r['result'] and dt.datetime.fromisoformat(r['start'].replace('Z', '+00:00')) > NOW],
                 note='Graded at the first line posted, not the one up now. Skips back-to-backs.' + (f' Line moved our way {up} times, away {dn}, {sum(c) / len(c):+.1f} points on average.' if c else ''))
        t['passed'] = ML.clears_bar(t['now']['w'], t['now']['l']); out.append(t)
    return out


def nfl_live():
    out = []; seen = set()
    for f in sorted(glob.glob(os.path.join(REPO, 'data', 'nfl', 'clv', 'results_*.csv'))):
        for r in read(f):
            try:
                if float(r['model_edge']) < 3 or float(r['side_spread_at_pick']) <= 0 or r['game_key'] in seen:
                    continue
            except (KeyError, ValueError):
                continue
            v = {'✓': 1, '✗': -1, 'P': 0}.get(r.get('side_result'))
            if v is not None:
                seen.add(r['game_key']); out.append((r['game_date'], v, 1 + 100 / 110))
    return out


def main():
    try:
        N = nba()
    except Exception:
        traceback.print_exc(); problems.append('nba'); N = read(NBA_F)
    F = [] if '--backfill' in sys.argv else None
    if F is None:
        try:
            F = nfl()
        except Exception:
            traceback.print_exc(); problems.append('nfl_next'); F = read(NFL_F)
    else:
        F = read(NFL_F)
    try:
        C = read(CFB_F) if '--backfill' in sys.argv else cfb()
    except Exception:
        traceback.print_exc(); problems.append('cfb_next'); C = read(CFB_F)
    P = json.load(open(os.path.join(D, 'nfl_next_params.json')))['backtest']['dogs3']
    f = fades(N); fr = lambda x: [a for a in x if a[0] >= START]
    V = {'✓': 1, '✗': -1, 'P': 0}
    dogs = [(r['gameday'], V[r['result']], 1 + 100 / 110) for r in F if r['dog3'] and r['result'] in V]
    today = NOW.date().isoformat()
    tests = [
        dict(id='nfl_next', name='NFL underdogs the upgraded model likes by 3+', past=rec([('', 1, 1 + 100 / 110)] * P['2013-26'][0] + [('', -1, 1 + 100 / 110)] * P['2013-26'][1]),
             past_note='2013–2026 backtest; %d–%d since 2023' % tuple(P['2023-26']), now=rec(fr(dogs)),
             next=[f"{r['side']} +{float(r['side_spread']):g}" for r in F if r['dog3'] and not r['result'] and r['gameday'] >= today]),
        dict(id='nfl_live', name='Same, current NFL model', past=None, past_note='', now=rec(fr(nfl_live())), next=[]),
        dict(id='cfb_next', name='College football: model 3+ off the line', past=dict(w=1026, l=952, pct=51.9, roi=None), past_note='2021–26 backtest at opening lines; 49.4% at closing lines',
             now=rec(fr([(r['date'], V[r['result']], 1 + 100 / 110) for r in C if r['off3'] and r['result'] in V])), note=cfb_miss(C),
             next=[f"{r['side']} {float(r['side_spread']):+g}" for r in C if r['off3'] and not r['result'] and r['date'] >= today]),
        dict(id='nba_fade', name='NBA: against a side with 65–71% of tickets', past=dict(w=520, l=424, pct=55.1, roi=5.2), past_note='2021–25 backtest',
             now=rec(fr(f)), next=[], check=rec([a for a in f if a[0] < START]), check_note='2025–26 on, not used to find it'),
    ]
    for t in tests:
        t['passed'] = ML.clears_bar(t['now']['w'], t['now']['l'])
    import next_models
    if '--backfill' not in sys.argv:
        next_models.run(REPO, D, NOW, problems)
    models = next_models.summary(D)
    try:
        import nfl_totals
        if '--backfill' not in sys.argv:
            nfl_totals.live(REPO, D, NOW)
        models.append(nfl_totals.summary(D))
        import ou_model
        models += ou_model.summary(REPO)
    except Exception:
        traceback.print_exc(); problems.append('nfl_totals')
    try:                       # after nfl_totals.live, so today's forecast and last night's results are in
        w, up = wind_under()
        tests.append(dict(id='wind_under', name='NFL unders in 10+ mph wind', start=WIND_START, past=rec([('', 1, dec(-110))] * 354 + [('', -1, dec(-110))] * 261),
                          past_note='2016–26 at closing totals, on recorded wind; 2010–15 was 223–199', now=rec(w), next=up,
                          note='Uses the forecast before kickoff, which can read higher or lower than the wind recorded at the stadium.'))
        tests[-1]['passed'] = ML.clears_bar(tests[-1]['now']['w'], tests[-1]['now']['l'])
    except Exception:
        traceback.print_exc(); problems.append('wind_under')
    try:
        tests += nba_open()
    except Exception:
        traceback.print_exc(); problems.append('nba_open')
    tot = None
    try:
        import totals_watch
        tot = totals_watch.summary(REPO)
    except Exception:
        traceback.print_exc(); problems.append('totals_watch')
    out = dict(totals=tot, models=models, updated=NOW.isoformat(timespec='minutes'), start=START, bar=f'{ML.STAR_MIN_N}+ graded and 95% confidence', tests=tests)
    json.dump(out, open(os.path.join(D, 'summary.json'), 'w'), ensure_ascii=False, indent=1)
    for t in tests:
        print(t['name'], '| now', t['now'], '| check', t.get('check'), '| next', t['next'])
    if '--backfill' in sys.argv:
        for a, b in ((50, 55), (55, 60), (60, 65), (65, 72), (72, 80), (80, 101)):
            for lab, x in (('2025-26', [r for r in N if r['date'] < '2026-08']), ('2026-27', [r for r in N if r['date'] >= '2026-08'])):
                print(f'fade {a}-{b} {lab}', rec(fades(x, a, b)))
    if problems:
        print('PROBLEMS', problems); sys.exit(1)


main()
