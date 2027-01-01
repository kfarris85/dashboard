"""Self-learning (Dec 24 2026, the owner: "self learning and when necessary update models"). Runs after watch.py in the Watch List workflow.

    python3 scripts/learn.py <repo>          grades, decides, writes data/learn/state.json, one email per change
    python3 -I scripts/learn.py --test       checks the decision rules on made-up seasons

Every game is priced by two models before it starts (data/watch/next_<league>.csv, cfb_next.csv), so each day this asks:
1. SWITCH  Is the model making the picks the better of the two? College hoops, NBA, NHL and NFL change over by themselves.
           College football and soccer live elsewhere (Drive, soccer_model.py), so those send an alert and wait for an OK.
2. TUNE    College hoops: are the projected margins too big or too small overall? A stretch on the team ratings, fit on the
           older 70% of games since the last change, is kept only if it also wins on the newest 30%.
3. DRIFT   Has the live model got much worse against the line over its last 60 games than before? Alert only.
The bar is high because it's checked every day: SW_N games and a t score of SW_T, or PA_N games when past seasons already back the
model on the bench (see PAST). With no real difference between two models
that fires in about 1 season in 50. After any change the count starts over.
4. RULE    Since Dec 25 2026 a pick against Vegas becomes the Vegas favorite (market_layer.follow). If the model's own side starts
           winning those games (60+ of them, t score 2+), an alert suggests turning the rule off.
Already learning before this: win % correction, market blend and star rules (model_eval.py); team ratings (every run).
Statistical output, not betting advice.
"""
import csv, glob, json, math, os, sys, datetime as dt
from zoneinfo import ZoneInfo

SW_N, SW_T = 150, 3.0
# Dec 31 2026: 150 games and t 3 alone needed about 11 NFL seasons to promote a model that was better in 13 of 14. So a model on the bench
# that already won on past games it wasn't tuned on carries that evidence: PAST = (average gain a game, standard error). It moves up when past
# and live together reach PA_T, with PA_N live games that also lean its way. Once only: after any switch, live games alone decide.
PA_N, PA_T = 60, 2.5
PAST = {'nfl': ('new', .114, .0487), 'epl': ('new', .0099, .0041), 'mls': ('new', .0064, .00304),
        'nhl_lineup': ('new', .0013, .0007)}      # knowing only the last game's 18 and the starter; side by side since Jan 1 2027, emails when ready
TU_N, TU_T, TU_LO, TU_HI = 300, 3.0, .85, 1.25
DR_N, DR_T = 60, 3.0
NAME = {'cbb': 'College hoops', 'nba': 'NBA', 'nhl': 'NHL', 'nhl_lineup': 'NHL lineups', 'nfl': 'NFL', 'cfb': 'College football', 'epl': 'Premier League', 'mls': 'MLS'}
AUTO = {'cbb', 'nba', 'nhl', 'nfl'}          # switched by cbb_daily.py, nba_daily.py, nhl_daily.py, nfl_weekly.py through use()
START = {'cbb': 'new', 'nba': 'new', 'nhl': 'new', 'nhl_lineup': 'old', 'cfb': 'new', 'epl': 'old', 'mls': 'old', 'nfl': 'new'}      # NFL: the owner moved it to the upgraded model Dec 31 2026
SINCE = '2026-12-23'


def load(repo):
    try:
        return json.load(open(os.path.join(repo, 'data', 'learn', 'state.json'), encoding='utf-8'))
    except Exception:
        return {'models': {}, 'log': []}


def use(repo, lg):
    """'new' or 'old': the model that should make this league's picks. Anything unreadable = the normal one."""
    u = (load(repo)['models'].get(lg) or {}).get('use')
    return u if u in ('new', 'old') else START[lg]


def stretch(repo, lg='cbb'):
    """Multiplier on the college hoops team ratings (1 = no change), always inside the limits."""
    try:
        return min(TU_HI, max(TU_LO, float((load(repo)['models'].get(lg) or {}).get('stretch') or 1)))
    except (TypeError, ValueError):
        return 1.0


def tstat(d):
    n = len(d)
    if n < 2:
        return 0.0
    m = sum(d) / n; s = math.sqrt(sum((x - m) ** 2 for x in d) / (n - 1))
    return m / (s / math.sqrt(n)) if s else 0.0


def pooled(d, past):
    """t score of past and live games together, each weighted by how sure it is"""
    n = len(d); m = sum(d) / n; v = sum((x - m) ** 2 for x in d) / (n - 1) / n; g, se = past
    if not v:
        return 0.0
    return (g / se ** 2 + m / v) / math.sqrt(1 / se ** 2 + 1 / v)


def num(v):
    try:
        x = float(v); return x if math.isfinite(x) else None
    except (TypeError, ValueError):
        return None


def nfl_games(repo):
    """the upgraded model's log (watch.py) next to the current model's margin (both.json; the saved Wednesday picks before that existed)"""
    old, out = {}, []
    for f in sorted(glob.glob(os.path.join(repo, 'data', 'nfl', 'picks', '*_wed.csv'))):
        for r in csv.DictReader(open(f, encoding='utf-8')):
            h, a = num(r.get('Proj Home')), num(r.get('Proj Away'))
            if h is not None and a is not None:
                old[r.get('Game ID')] = h - a
    try:
        old.update({k: v['old'] for k, v in json.load(open(os.path.join(repo, 'data', 'nfl', 'both.json'))).items()})
    except Exception:
        pass
    f = os.path.join(repo, 'data', 'watch', 'nfl_next.csv')
    for r in csv.DictReader(open(f, encoding='utf-8')) if os.path.exists(f) else []:
        n, l, y, o = num(r.get('model_home_margin')), num(r.get('line')), num(r.get('home_margin')), old.get(r['game_id'])
        if None not in (n, y, o):
            out.append(dict(date=r['gameday'], logged=r['logged'], new=abs(n - y), old=abs(o - y), line=None if l is None else abs(l - y), pred=n, y=y))
    return sorted(out, key=lambda r: (r['date'], r['logged']))


def games(repo, lg):
    if lg == 'nfl':
        return nfl_games(repo)
    f = os.path.join(repo, 'data', 'watch', 'cfb_next.csv' if lg == 'cfb' else f'next_{lg}.csv')
    if not os.path.exists(f):
        return []
    out = []
    for r in csv.DictReader(open(f, encoding='utf-8')):
        if lg == 'cfb':
            m = num(r.get('home_margin')); a = [num(r.get(k)) for k in ('model_home_margin', 'live_home_margin', 'line')]
            if m is not None and None not in a:
                out.append(dict(date=r['date'], logged=r['logged'], new=abs(a[0] - m), old=abs(a[1] - m), line=abs(a[2] - m), pred=a[0], y=m))
        else:
            a = [num(r.get(k)) for k in ('new_miss', 'old_miss', 'line_miss')]
            if a[0] is not None and a[1] is not None:
                out.append(dict(date=r['date'], logged=r['logged'], new=a[0], old=a[1], line=a[2], pred=num(r.get('new')), y=num(r.get('result'))))
    return sorted(out, key=lambda r: (r['date'], r['logged']))


def fit_stretch(G):
    """slope of the real margin on the projected one, pulled toward 1 (300 games = half way)"""
    n = len(G); mx, my = sum(g['pred'] for g in G) / n, sum(g['y'] for g in G) / n
    v = sum((g['pred'] - mx) ** 2 for g in G)
    k = sum((g['pred'] - mx) * (g['y'] - my) for g in G) / v if v else 1
    return 1 + (k - 1) * n / (n + 300)


def tune(G, cur):
    """(new multiplier or None, note)"""
    G = [g for g in G if g['pred'] is not None and g['y'] is not None]
    if len(G) < TU_N:
        return None, f'{len(G)} of {TU_N} games'
    c = int(.7 * len(G)); a, b = G[:c], G[c:]; k = fit_stretch(a); h = sum(g['pred'] for g in a) / len(a)
    d = [abs(g['pred'] - g['y']) - abs(h + k * (g['pred'] - h) - g['y']) for g in b]; t = tstat(d)
    if t < TU_T:
        return None, f'tried x{k:.2f}, no clear gain on the newest {len(b)} games'
    new = round(min(TU_HI, max(TU_LO, cur * fit_stretch(G))), 3)
    return (new if abs(new - cur) >= .02 else None), f'x{k:.2f} cut the miss by {sum(d) / len(d):.2f} pts on the newest {len(b)} games'


def step(lg, m, G, stamp):
    """Update one league's state in place. Returns what changed: [(kind, text)]."""
    out = []; new_run = [g for g in G if g['logged'] >= m['since']]; live = m['use']; other = 'old' if live == 'new' else 'new'
    d = [g[live] - g[other] for g in new_run]; t = tstat(d); n = len(d); unit = 'pts' if lg in ('cbb', 'nba', 'cfb', 'nfl') else 'log loss'
    gain = sum(d) / n if n else 0          # above 0: the model on the bench is doing better
    past = PAST.get(lg); past = past[1:] if past and past[0] == other and not m.get('past_used') else None
    pt = pooled(d, past) if past and n >= PA_N else 0.0; by_past = bool(past and n >= PA_N and gain > 0 and pt >= PA_T)
    m.update(n=n, t=round(t, 2), gain=round(gain, 4), need=PA_N if past else SW_N)
    if (n >= SW_N and t >= SW_T) or by_past:
        why = f'{NAME[lg]}: the {"upgraded" if other == "new" else "old"} model missed by {gain:.2f} less than the live one over {n} games' if unit == 'pts' else \
              f'{NAME[lg]}: the {"upgraded" if other == "new" else "old"} model had the better win chances over {n} games'
        why += ', on top of its lead on past seasons' if by_past else ''
        if lg in AUTO:
            m.update(use=other, since=stamp, stretch_since=stamp, n=0, t=0, gain=0, need=SW_N, past_used=True); out.append(('switched', why + '. Picks now come from it.'))
        elif not m.get('asked'):
            m['asked'] = stamp; out.append(('ready', why + '. Tell Claude to switch it.'))
    elif m.get('asked') and t < 1 and pt < 1.5:
        m.pop('asked')
    if lg == 'cbb' and m['use'] == 'new' and not out:
        cur = float(m.get('stretch') or 1); k, note = tune([g for g in G if g['logged'] >= m.get('stretch_since', m['since'])], cur); m['tune_note'] = note
        if k:
            m.update(stretch=k, stretch_since=stamp); out.append(('tuned', f'College hoops ratings stretched from x{cur:g} to x{k:g}: {note}'))
    e = [g[live] - g['line'] for g in new_run if g['line'] is not None]
    if len(e) >= DR_N * 2 and not out:
        a, b = e[:-DR_N], e[-DR_N:]; ma, mb = sum(a) / len(a), sum(b) / len(b)
        va, vb = (sum((x - y) ** 2 for x in z) / (len(z) - 1) / len(z) for z, y in ((a, ma), (b, mb)))
        z = (mb - ma) / math.sqrt(va + vb) if va + vb else 0
        if z >= DR_T and not m.get('drift'):
            m['drift'] = stamp; out.append(('drift', f'{NAME[lg]}: the live model has slipped against the line over its last {DR_N} games. Worth a look.'))
        elif z < 1:
            m.pop('drift', None)
    return out


def rule(st, repo, stamp):
    """The follow-the-favorite rule, graded on the games it changed."""
    try:
        R = [r for r in json.load(open(os.path.join(repo, 'data', 'history.json'), encoding='utf-8'))['rows'] if r.get('followed')]
    except Exception:
        return []
    w = sum(r['result'] == '✓' for r in R); n = len(R); q = st.setdefault('follow', {}); q.update(n=n, favorite=w, model=n - w)
    if n >= 60 and (n - 2 * w) / math.sqrt(n) >= 2 and not q.get('asked'):
        q['asked'] = stamp; return [('rule', f'Model picks against Vegas would have gone {n - w}-{w} since Dec 25. Worth turning off the follow-the-favorite rule; tell Claude.')]
    return []


def main(repo):
    now = dt.datetime.now(ZoneInfo('America/Chicago')); stamp = now.strftime('%Y-%m-%d %H:%M'); st = load(repo); M = st['models']; changes = []
    for lg in NAME:
        m = M.setdefault(lg, dict(use=START[lg], since=SINCE)); m['auto'] = lg in AUTO
        for kind, text in step(lg, m, games(repo, lg), stamp):
            changes.append(dict(date=stamp, lg=lg, kind=kind, text=text))
        print(lg, m)
    for kind, text in rule(st, repo, stamp):
        changes.append(dict(date=stamp, lg='all', kind=kind, text=text))
    st['log'] = (changes + st.get('log', []))[:40]; st.update(updated=now.isoformat(timespec='minutes'), bar=f'{SW_N}+ games and a clear lead ({PA_N}+ when past seasons already back it)')
    d = os.path.join(repo, 'data', 'learn'); os.makedirs(d, exist_ok=True)
    json.dump(st, open(os.path.join(d, 'state.json'), 'w', encoding='utf-8'), ensure_ascii=False, indent=1)
    if changes:
        sys.path.insert(0, os.path.dirname(os.path.abspath(__file__))); import notify
        for c in changes:
            notify.email(f"Model update: {NAME.get(c['lg'], 'All sports')} {now:%b} {now.day}", c['text'], 0)
    print('changes:', changes)


def test():
    import random
    R = random.Random(4)
    def season(n, edge, scale=1.0, drift=0):          # edge: how much noisier the new model is; a day = 20 games
        G = []
        for i in range(n):
            tr = R.gauss(3, 9); y = tr + R.gauss(0, 11); o = tr + R.gauss(0, 4); w = tr / scale + R.gauss(0, 4 + edge) + (R.gauss(0, drift) if i > n - 80 else 0); l = tr + R.gauss(0, 2)
            G.append(dict(date=f'{i // 20:03}', logged=f'{i // 20:03}', new=abs(w - y), old=abs(o - y), line=abs(l - y), pred=w, y=y))
        return G
    def play(G, lg, u='new'):
        m = dict(use=u, since='000'); got = []
        for day in sorted({g['date'] for g in G}):
            got += [k for k, _ in step(lg, m, [g for g in G if g['date'] <= day], day + 'x')]
        return m, got
    same = [play(season(1200, 0), 'nba')[1].count('switched') > 0 for _ in range(200)]
    worse = [play(season(1200, 4), 'nba')[0]['use'] == 'old' for _ in range(40)]
    better = [play(season(1200, -3), 'nba', 'old')[0]['use'] == 'new' for _ in range(40)]
    def play_tune(scale, n=2400):                     # honest projections, printed 1/scale too small, with each stretch applied from then on
        m = dict(use='new', since='000'); G = []
        for i in range(n):
            day = f'{i // 20:03}'; p = R.gauss(3, 9); y = p + R.gauss(0, 11); w = p / scale * float(m.get('stretch') or 1)
            G.append(dict(date=day, logged=day, new=abs(w - y), old=abs(w - y), line=abs(p - y), pred=w, y=y))
            if i % 20 == 19:
                step('cbb', m, G, day + 'x')
        return m.get('stretch', 1)
    tight = [play_tune(1.2) for _ in range(30)]; flat = [play_tune(1) for _ in range(60)]
    print(f'equal models switched {sum(same)}/200 | worse model rolled back {sum(worse)}/40 | better model promoted {sum(better)}/40')
    print(f'margins 20% too small: average stretch x{sum(tight) / 30:.2f} | margins right: average x{sum(flat) / 60:.2f}, changed in {sum(f != 1 for f in flat)}/60')
    assert sum(same) <= 12 and sum(worse) >= 34 and sum(better) >= 25 and sum(tight) / 30 > 1.08 and abs(sum(flat) / 60 - 1) < .02 and max(abs(f - 1) for f in flat) < .15
    # past evidence (made-up scale: PAST is per-point gains): a better model moves up sooner, a worse one that looked good before is rolled back
    def past_play(edge, g, se, lg='nfl'):
        keep = PAST.get(lg); PAST[lg] = ('new', g, se)
        try:
            m, got = play(season(1200, edge), lg, 'old')
        finally:
            PAST[lg] = keep
        return m, got
    good = [past_play(-3, .45, .18) for _ in range(40)]; bad = [past_play(4, .45, .18) for _ in range(40)]; nope = [past_play(0, 0, .18) for _ in range(100)]
    up = sum(m['use'] == 'new' for m, _ in good); stuck = sum(m['use'] == 'new' for m, _ in bad); none = sum(got.count('switched') > 0 for _, got in nope); flips = max(got.count('switched') for _, got in good + bad + nope)
    print(f'with past evidence: better model promoted {up}/40 | worse one left in charge {stuck}/40 | no past lead, equal models switched {none}/100 | most switches in a season {flips}')
    assert up >= 34 and stuck <= 6 and none <= 8 and flips <= 3
    m, got = play(season(1200, -3), 'cfb', 'old'); assert m['use'] == 'old' and got.count('ready') >= 1 and 'switched' not in got
    assert use('/nowhere', 'cbb') == 'new' and use('/nowhere', 'epl') == 'old' and use('/nowhere', 'nfl') == 'new' and stretch('/nowhere') == 1
    print('learn tests ok')


if __name__ == '__main__':
    test() if '--test' in sys.argv else main(os.path.abspath(sys.argv[1]))
