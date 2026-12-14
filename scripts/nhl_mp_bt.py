"""Does MoneyPuck's expected goals beat the fastRhockey xG the NHL model uses now? (Dec 14 2026)

    python3 -I scripts/nhl_mp_bt.py <fastRhockey data dir> <MoneyPuck all_teams.csv> <out json>

Same walk-forward as the Dec 12 xG test in nhl_model.py: ratings refit every 7 days from games before that day,
tuned settings from data/nhl/params.json. The only thing that changes is where each game's expected goals come from:
  fastR      fastRhockey play-by-play 'xg' (live model today)
  mp         MoneyPuck xGoalsFor, all situations
  mp_sva     MoneyPuck score- and venue-adjusted xG
  mp_flurry  MoneyPuck flurry-adjusted xG (rebounds in one sequence counted once)
For each source the xG weight (w_xg, rest on goals) is picked on the tune seasons 2022-23 / 2023-24 only, then
scored on the holdout 2024-25, 2025-26 and 2026-27 to date (log loss, accuracy, per season).
A source only replaces fastR if it has lower log loss on the holdout overall AND in at least 2 of the 3 seasons.
Report only: nothing in the live model changes.
"""
import sys, os, json
import numpy as np, pandas as pd
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import nhl_model as M

DATA, MPF, OUT = sys.argv[1], sys.argv[2], sys.argv[3]
REPO = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
P = json.load(open(os.path.join(REPO, 'data', 'nhl', 'params.json')))
TUNE, HOLD = [2023, 2024], [2025, 2026, 2027]
WX = [0.5, 0.65, 0.75, 0.85, 1.0]

G = M.load(DATA, range(2017, 2028))
src = {'fastR': M.load_xg(DATA, range(2019, 2028))}
mp = pd.read_csv(MPF, usecols=lambda c: c in {'gameId', 'situation', 'home_or_away', 'xGoalsFor',
                                              'scoreVenueAdjustedxGoalsFor', 'flurryAdjustedxGoalsFor', 'season'})
mp = mp[(mp.situation == 'all') & (mp.season >= 2018)]
for name, col in (('mp', 'xGoalsFor'), ('mp_sva', 'scoreVenueAdjustedxGoalsFor'), ('mp_flurry', 'flurryAdjustedxGoalsFor')):
    if col in mp:
        src[name] = {(int(g), h.upper()): float(v) for g, h, v in zip(mp.gameId, mp.home_or_away, mp[col]) if pd.notna(v)}
print('games', len(G), {k: len(v) for k, v in src.items()}, flush=True)


def with_source(name):
    g = G.copy()
    if name == 'fastR':
        return M.attach_xg(g, src['fastR'])
    X = src[name]
    g['hx'] = [X.get((int(i), 'HOME'), np.nan) for i in g.game_id]
    g['ax'] = [X.get((int(i), 'AWAY'), np.nan) for i in g.game_id]
    return g


def walk(g, seasons):
    rows = []
    for s in seasons:
        gs = g[g.season == s]
        if not len(gs):
            continue
        d = gs.date.min()
        while d <= gs.date.max():
            wk = gs[(gs.date >= d) & (gs.date < d + pd.Timedelta(days=7))]
            if len(wk):
                R = M.fit(g, d, dict(P, w_xg=0.75))
                for wx in WX:
                    R['p'] = dict(P, w_xg=wx, w_goals=1 - wx)
                    for r in wk.itertuples():
                        e = M.expected(R, r.home, r.away)
                        if e:
                            rows.append((wx, s, M.probs(e[0], e[1], P['ot_k'])['win'], r.home_win))
            d += pd.Timedelta(days=7)
    return pd.DataFrame(rows, columns=['wx', 'season', 'p', 'y'])


def score(x):
    p = x.p.clip(.01, .99)
    return {'n': int(len(x)), 'acc': round(100 * float(np.mean((p > .5) == (x.y == 1))), 2),
            'logloss': round(float(-np.mean(x.y * np.log(p) + (1 - x.y) * np.log(1 - p))), 4)}


res = {}
for name in src:
    g = with_source(name)
    cov = float((g[g.season.isin(TUNE + HOLD)].hx.notna()).mean())
    t = walk(g, TUNE)
    tune = {float(w): score(t[t.wx == w]) for w in WX}
    best = min(tune, key=lambda w: tune[w]['logloss'])
    h = walk(g, HOLD); h = h[h.wx == best]
    res[name] = {'coverage': round(cov, 3), 'w_xg': best, 'tune': tune, 'holdout': score(h),
                 'by_season': {int(s): score(h[h.season == s]) for s in HOLD if (h.season == s).any()}}
    print(name, 'coverage', round(cov, 3), 'w_xg', best, 'holdout', res[name]['holdout'], res[name]['by_season'], flush=True)

base = res['fastR']
for name, r in res.items():
    if name == 'fastR':
        continue
    wins = sum(1 for s, v in r['by_season'].items() if s in base['by_season'] and v['logloss'] < base['by_season'][s]['logloss'])
    r['beats_fastR'] = bool(r['holdout']['logloss'] < base['holdout']['logloss'] and wins >= 2)
    r['seasons_better'] = wins
verdict = [n for n, r in res.items() if r.get('beats_fastR')]
best = min(verdict, key=lambda n: res[n]['holdout']['logloss']) if verdict else None
out = {'run': pd.Timestamp.now(tz='America/Chicago').isoformat(timespec='minutes'), 'tune': TUNE, 'holdout': HOLD,
       'rule': 'replaces fastR only with lower holdout log loss overall and in 2 of 3 seasons', 'results': res,
       'verdict': f'switch to {best}' if best else 'keep fastR xG'}
print('VERDICT:', out['verdict'], flush=True)
os.makedirs(os.path.dirname(os.path.abspath(OUT)), exist_ok=True)
json.dump(out, open(OUT, 'w'), indent=1)
