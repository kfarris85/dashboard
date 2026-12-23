"""Upgraded NBA model, run right after the live one (Dec 23 2026, Kyle). No picks, no stars: logged and graded beside the live model.
    python3 scripts/nba_next.py <repo> <args.json from nba_daily.py>
What's new: what the market thinks of each player and team, read from past closing lines. Every past line is explained by who played and for how
long (a ridge fit, 200-day half-life), so a star's absence is worth what the line said it was worth, not only what his box score says.
Blended with the live model's lineup and form numbers; weights fitted on 2017-18 to 2025-26. Backtest: PLAYBOOK.md Section 9."""
import csv, datetime as dt, json, os, runpy, sys, tempfile
from zoneinfo import ZoneInfo
import numpy as np, pandas as pd
HL, LAM, LAMT, C, HOME, B2B = 200., 1., 1., 1.4, 2.4, -1.8
COEF = dict(av=.1533, u=.2831, k=.8413, home=1.9504, b2b=-1.9161)
FX = dict(GSW='GS', NOP='NO', NYK='NY', SAS='SA', UTA='UTAH', WAS='WSH')


def market_state(games, npl, teams, asof):
    """games: dicts day, h, a (team index), y (line minus home and rest), av (lineup gap), ln ([(player, minutes)] home, away). Returns team and player values."""
    n = len(teams); N = n + npl; A = np.zeros((N, N)); b = np.zeros(N); seen = np.zeros(N, bool); seen[:n] = True
    for g in games:
        w = .5 ** ((asof - g['day']) / HL); k, v = [g['h'], g['a']], [1., -1.]
        for s, side in zip((1, -1), g['ln']):
            for o, m in side:
                k.append(n + o); v.append(s * m / 48.)
        k, v = np.array(k), np.array(v); A[np.ix_(k, k)] += w * np.outer(v, v); b[k] += w * v * (g['y'] - C * g['av']); seen[k] = True
    ix = np.where(seen & ((np.diag(A) > 1e-4) | (np.arange(N) < n)))[0]; r = np.zeros(N)
    r[ix] = np.linalg.solve(A[np.ix_(ix, ix)] + np.diag(np.where(ix < n, LAMT, LAM)), b[ix]); return r[:n], r[n:]


def lines(repo):
    L = {}
    for f, k in (('nba_lines.csv', 'close'), ('nba_public.csv', 'home_spread')):
        for r in csv.DictReader(open(os.path.join(repo, 'data', 'watch', f), encoding='utf-8')):
            try:
                L[(r['date'], FX.get(r['home'], r['home']), FX.get(r['away'], r['away']))] = -float(r[k])
            except ValueError:
                pass
    return L


def main():
    repo = os.path.abspath(sys.argv[1]); a = json.load(open(sys.argv[2])); sd, data, upc, inj, asof = a['scripts'], a['data'], a['upcoming'], a['injuries'], a['asof']
    sys.path.insert(0, sd); import model as M
    rec, orig = [], M.lineup_rating
    def keep(ps, ids, day):
        v, d = orig(ps, ids, day); rec.append([(int(o), float(m)) for o, m, _ in d]); return v, d
    M.lineup_rating = keep; tmp = tempfile.mkdtemp()
    sys.argv = ['predict.py', sd, data, upc, inj, tmp, asof] + ([a['official']] if a.get('official') and os.path.exists(a['official']) else [])
    G = runpy.run_path(os.path.join(sd, 'predict.py'))
    g, _ = M.load(data); ids = [i for _, x in g.groupby('day', sort=True) for i in x.game_id]; assert len(rec) == 4 * len(ids), 'lineup log does not line up with the games'
    ln = {i: (rec[4 * k], rec[4 * k + 2]) for k, i in enumerate(ids)}
    f = G['feat'].dropna(subset=['av_h', 'av_a']); teams = G['teams']; ti = {t: i for i, t in enumerate(teams)}; day = G['day']; L = lines(repo); past = []; miss = 0
    for r in f[f.day > day - 1000].itertuples():
        y = -r.spread if r.spread == r.spread else L.get((r.date, r.home, r.away))
        if y is None:
            miss += r.season == f.season.max(); continue
        b2 = float(r.rest_h <= 1) - float(r.rest_a <= 1)
        past.append(dict(day=r.day, h=ti[r.home], a=ti[r.away], y=y - HOME * (not r.neutral) - B2B * b2, av=r.av_h - r.av_a, ln=ln[r.game_id]))
    cur = int((f.season == f.season.max()).sum()); print(f'nba next: {len(past)} past games with a line; this season {cur - miss} of {cur}')
    if cur > 40 and miss > .3 * cur:
        raise SystemExit('closing lines missing for too many of this season\'s games')
    tv, pv = market_state(past, len(G['pmap']), teams, day); unc = {G['pmap'][p]: q for p, q in G['unc'].items() if p in G['pmap']}; U = G['U']
    side = lambda t: C * G['lineups'][t][0] + tv[ti[t]] + sum(pv[k] * m / 48. * unc.get(k, 1.) for k, m, _ in G['lineups'][t][1] if not isinstance(k, tuple))
    W = os.path.join(repo, 'data', 'watch', 'next_nba.csv'); rows = {r['id']: r for r in csv.DictReader(open(W, encoding='utf-8'))} if os.path.exists(W) else {}
    now = dt.datetime.now(ZoneInfo('America/Chicago')); new = 0
    for r in G['pk'].itertuples():
        if str(r.game_id) in rows or r.date < asof or 'SCHEDULED' not in str(r.status).upper():
            continue
        if a.get('run') == 'am' and int(str(r.tip_ct)[11:13]) >= 16:     # evening games wait for the afternoon injury reports
            continue
        neu = int(G['up'].loc[G['up'].game_id == str(r.game_id), 'neutral'].iloc[0]); b2 = float(r.rest_home <= 1) - float(r.rest_away <= 1); K = side(r.home) - side(r.away)
        m = COEF['av'] * (G['lineups'][r.home][0] - G['lineups'][r.away][0]) + COEF['u'] * (U.get(r.home, 0) - U.get(r.away, 0)) + COEF['k'] * K + COEF['home'] * (1 - neu) + COEF['b2b'] * b2
        rows[str(r.game_id)] = dict(id=str(r.game_id), date=r.date, away=r.away, home=r.home, logged=now.strftime('%Y-%m-%d %H:%M'), new=round(m, 1), old=r.margin, line=-r.spread if r.spread == r.spread else '', result=''); new += 1
        print(f'  {r.away} @ {r.home}: new {m:+.1f}, live {r.margin:+.1f}, line {-r.spread if r.spread == r.spread else "none"}')
    done = {str(i): m for i, m in zip(g.game_id, g.margin)}
    sys.path.insert(0, os.path.join(repo, 'scripts')); import next_models as N
    for i, r in rows.items():
        if r.get('result') in ('', None) and i in done:
            r['result'] = float(done[i]); N.grade(r)
    if rows:
        N.write(W, sorted(rows.values(), key=lambda r: (r['date'], r['id'])), N.COLS)
    print(f'nba next: {new} logged')


if __name__ == '__main__':
    main()
