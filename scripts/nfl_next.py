"""Upgraded NFL model, running next to the live one (Dec 23 2026). TEST ONLY: no stars, no phone alerts, doesn't touch the picks.

Same idea as the live model (opponent-adjusted EPA per play plus the starting QB's own EPA per dropback) with the changes
that held up when tuned on 2013-19 and checked on 2020-26:
  * team memory 10 games (was 6), QB pulled harder toward a replacement QB until he has a track record
  * success rate next to EPA, special teams EPA, and a power rating read from each team's past closing spreads
Backtest 2020-26 (1,839 games): average miss 10.02 pts vs 10.14 for the live settings and 9.71 for Vegas; winners 65.7% vs
64.5% and 66.8%. Weights were fit on 2011-2025 and are fixed in data/watch/nfl_next_params.json.

features(D, season, week) needs play-by-play for the season and the three before it. Used by scripts/watch.py.
"""
import io, json, os, urllib.request
import numpy as np, pandas as pd

FX = {'STL': 'LA', 'OAK': 'LV', 'SD': 'LAC'}
REL = 'https://github.com/nflverse/nflverse-data/releases/download/pbp/play_by_play_{}.parquet'
GAMES = 'https://raw.githubusercontent.com/nflverse/nfldata/master/data/games.csv'
COLS = ['game_id', 'season_type', 'posteam', 'play_type', 'two_point_attempt', 'epa', 'qb_dropback', 'qb_epa', 'id', 'success']
STATS = ['all', 'su', 'db', 'st']
DAY = 86400 * 10 ** 9


def get(url):
    return urllib.request.urlopen(urllib.request.Request(url, headers={'User-Agent': 'Mozilla/5.0 (nfl model)'}), timeout=180).read()


def games(path=None):
    g = pd.read_csv(path or io.BytesIO(get(GAMES)))
    g = g[g.game_type == 'REG'].copy()
    for c in ('home_team', 'away_team'):
        g[c] = g[c].replace(FX)
    g['dv'] = pd.to_datetime(g.gameday).astype('datetime64[ns]').astype('int64')
    return g.sort_values(['gameday', 'gametime']).reset_index(drop=True)


def load_pbp(seasons):
    T, Q = [], []
    for y in seasons:
        P = pd.read_parquet(io.BytesIO(get(REL.format(y))), columns=COLS)
        P = P[(P.season_type == 'REG') & P.posteam.notna() & P.epa.notna()].copy()
        P['posteam'] = P.posteam.replace(FX)
        k, nt = ['game_id', 'posteam'], P.two_point_attempt.fillna(0) == 0
        s = P[P.play_type.isin(['pass', 'run']) & nt]
        db = P[(P.qb_dropback == 1) & nt & P.qb_epa.notna()]
        ag = lambda d, v, n: d.groupby(k).agg(**{n + 'e': (v, 'sum'), n + 'n': (v, 'size')})
        t = pd.concat([ag(s, 'epa', 'all'), ag(s, 'success', 'su'), ag(db, 'qb_epa', 'db'),
                       P[P.play_type.isin(['punt', 'kickoff', 'field_goal', 'extra_point'])].groupby(k).agg(ste=('epa', 'sum'))], axis=1).fillna(0).reset_index()
        t['stn'] = 1
        T.append(t)
        q = db[db.id.notna()].groupby(['id', 'game_id']).agg(e=('qb_epa', 'sum'), n=('qb_epa', 'size')).reset_index()
        Q.append(q[q.n >= 5])
    return pd.concat(T).reset_index(drop=True), pd.concat(Q)


def predict(g, T, QG, season, week, p, qb_override=None):
    """-> rows for that week: game_id, model home margin, line (home favored by), starters."""
    done = g[g.result.notna()]
    wk = g[(g.season == season) & (g.week == week)]
    t0 = wk.dv.min()
    tm = sorted(set(g[g.season >= season - 1].home_team)); ti = {t: i for i, t in enumerate(tm)}
    ix = {(a, b): i for i, (a, b) in enumerate(T[['game_id', 'posteam']].values)}
    E, N = T[[s + 'e' for s in STATS]].values.astype(float), T[[s + 'n' for s in STATS]].values.astype(float)
    log = {t: [] for t in tm}
    for r in done[(done.dv < t0) & (done.season >= season - 3)].itertuples():
        a, b = ix.get((r.game_id, r.home_team)), ix.get((r.game_id, r.away_team))
        if a is None or b is None:
            continue
        log[r.home_team].append((r.season, a, b, ti[r.away_team])); log[r.away_team].append((r.season, b, a, ti[r.home_team]))
    n = len(tm); O = np.zeros((n, len(STATS))); D = O.copy(); SH = np.zeros(n); W = []
    for t in tm:
        x = np.array(log[t][-40:]); age = np.arange(len(x))[::-1] + 4 * (season - x[:, 0]); w = .5 ** (age / p['HL']); i = ti[t]
        O[i] = w @ E[x[:, 1]] / (w @ N[x[:, 1]]).clip(1); D[i] = w @ E[x[:, 2]] / (w @ N[x[:, 2]]).clip(1)
        SH[i] = (w @ N[x[:, 1], 2]) / (w @ N[x[:, 1], 0]); W.append((w, x))
    AO, AD = O.copy(), D.copy()
    for i, (w, x) in enumerate(W):
        AO[i] = O[i] - (w @ D[x[:, 3]] / w.sum() - D.mean(0)); AD[i] = D[i] - (w @ O[x[:, 3]] / w.sum() - O.mean(0))
    z = done[(done.dv < t0) & (done.dv > t0 - 400 * DAY) & done.spread_line.notna()]
    h, a = z.home_team.map(ti).values, z.away_team.map(ti).values
    age = (t0 - z.dv.values) / (7 * DAY) - np.where(z.season < season, 24, 0); w = .5 ** (age / 5)
    X = np.zeros((len(z), n + 1)); X[np.arange(len(z)), h] = 1; X[np.arange(len(z)), a] = -1; X[:, -1] = z.location != 'Neutral'
    M = np.linalg.solve(X.T @ (X * w[:, None]) + .15 * np.eye(n + 1), X.T @ (w * z.spread_line.values))
    qd = QG.merge(done[['game_id', 'dv']], on='game_id').sort_values('dv'); qd = qd[qd.dv < t0]; byq = {i: v for i, v in qd.groupby('id')}

    def qbadj(q, t):
        if not isinstance(q, str) or not q:
            return 0.0
        x = byq[q].tail(40) if q in byq else None
        if x is None or x.empty:
            r = p['RP']
        else:
            w = .5 ** (np.arange(len(x))[::-1] / p['QHL']); r = (w @ x.e.values + p['PN'] * p['RP']) / (w @ x.n.values + p['PN'])
        return SH[ti[t]] * (r - O[ti[t], 2])
    B, out = np.array(p['coef']), []
    for r in wk.itertuples():
        H, A = ti[r.home_team], ti[r.away_team]; dq = qbadj(r.home_qb_id, r.home_team) - qbadj(r.away_qb_id, r.away_team)
        v = [AO[H, 0] - AO[A, 0] + dq, AD[A, 0] - AD[H, 0], AO[H, 1] - AO[A, 1], AD[A, 1] - AD[H, 1],
             AO[H, 3] - AO[A, 3] + AD[A, 3] - AD[H, 3], M[H] - M[A], 0. if r.location == 'Neutral' else 1., dq]
        out.append(dict(game_id=r.game_id, gameday=r.gameday, home=r.home_team, away=r.away_team, margin=round(float(np.dot(v, B)), 2),
                        line=r.spread_line, home_qb=r.home_qb_name, away_qb=r.away_qb_name))
    return pd.DataFrame(out)
