"""Ideas being tested, no stars (Dec 23 2026, Kyle). Workflow "Watch List", 9:10 AM and 4:10 PM CT. Statistical test, not betting advice.

    python3 scripts/watch.py <repo> [--backfill YYYY-MM-DD YYYY-MM-DD]

1. nba_fade    NBA sides with 65-71% of spread tickets, bet the other side (Action Network's public consensus, final pregame split
               and line). data/watch/nba_public.csv keeps every graded game. 2021-25 backtest: 520-424 (55.1%).
2. nfl_next    the upgraded NFL model (nfl_next.py) on underdogs it likes 3+ pts more than the line. First run from Wednesday on
               is the pick-time record. data/watch/nfl_next.csv. 2013-26 backtest: 373-276 (57.5%), but 86-87 since 2023.
3. nfl_live    the live NFL model's underdogs, 3+ pts, from data/nfl/clv/results_*.csv
data/watch/summary.json feeds the "Being tested" panel. A rule passes only with 150+ graded picks and 95% confidence
(market_layer.clears_bar) on games logged since START; it still gets no star without Kyle's OK.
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
        dict(id='nba_fade', name='NBA: against a side with 65–71% of tickets', past=dict(w=520, l=424, pct=55.1, roi=5.2), past_note='2021–25 backtest',
             now=rec(fr(f)), next=[], check=rec([a for a in f if a[0] < START]), check_note='2025–26 on, not used to find it'),
    ]
    for t in tests:
        t['passed'] = ML.clears_bar(t['now']['w'], t['now']['l'])
    out = dict(updated=NOW.isoformat(timespec='minutes'), start=START, bar=f'{ML.STAR_MIN_N}+ graded and 95% confidence', tests=tests)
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
