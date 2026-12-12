"""NHL model (Dec 5, 2026): team ratings from goals and shots, Poisson game probabilities.

Ratings: two weighted Poisson regressions over recent games (older games count less, half-life H days,
ridge penalty A toward average):
    goals  for team i vs j:  log g = mu_g + home_g*home + att_i - def_j
    shots  for team i vs j:  log s = mu_s + home_s*home + satt_i - sdef_j
Expected goals = exp( W * goal model  +  (1 - W) * (shot model + log league shooting %) ).
Shots are steadier than goals early in a season; W says how much to trust goals.
Dec 12 2026: a third regression on expected goals (shot quality from the fastRhockey play-by-play 'xg' column,
empty-net and shootout attempts left out), scaled to goals. With xG: log rate = 0.25 goals + 0.75 xG (shots drop out).
Walk-forward: tuned on 2022-24, holdout 2024-25 / 2025-26 / 2026-27 to date log loss 0.6720 vs 0.6736 without it,
better in all three seasons. Falls back to the goals + shots blend (w_goals_noxg) when the play-by-play is missing.
Win %: independent Poisson for regulation; a regulation tie goes to OT/shootout, split by strength.
Shootout winners' extra goal is removed before fitting (it isn't a real goal).

Library used by nhl_backtest.py (tuning, walk-forward test) and nhl_daily.py (tonight's picks).
"""
import numpy as np, pandas as pd, os, math
from scipy.optimize import minimize

PARAMS = dict(half_life=90.0, ridge=4.0, w_goals=0.5, ot_k=0.6)   # replaced by tuned values in nhl_params.json


def load(data_dir, seasons):
    """Completed regular-season + playoff games with goals (shootout goal removed) and shots."""
    out = []
    for y in seasons:
        f = os.path.join(data_dir, 'nhl', 'schedules', 'parquet', f'nhl_schedule_{y}.parquet')
        lf = os.path.join(data_dir, 'nhl', 'linescore', 'parquet', f'linescore_{y}.parquet')
        if not os.path.exists(f):
            continue
        s = pd.read_parquet(f, columns=['game_id', 'game_type', 'game_date', 'home_team_abbr', 'away_team_abbr',
                                        'home_score', 'away_score', 'game_state'])
        s = s[s.game_state.isin(['OFF', 'FINAL']) & s.game_type.isin(['R', 'P'])]
        if os.path.exists(lf):
            l = pd.read_parquet(lf, columns=['game_id', 'home_shots', 'away_shots', 'has_shootout'])
            s = s.merge(l, on='game_id', how='left')
        else:
            s['home_shots'] = np.nan; s['away_shots'] = np.nan; s['has_shootout'] = False
        s['season'] = y
        out.append(s)
    g = pd.concat(out, ignore_index=True)
    g['date'] = pd.to_datetime(g.game_date)
    g['hg'] = g.home_score.astype(float); g['ag'] = g.away_score.astype(float)
    so = g.has_shootout.fillna(False).astype(bool)
    g.loc[so & (g.hg > g.ag), 'hg'] -= 1
    g.loc[so & (g.ag > g.hg), 'ag'] -= 1
    g['home_win'] = (g.home_score > g.away_score).astype(int)
    g['went_ot'] = (g.hg == g.ag)
    return g.rename(columns={'home_team_abbr': 'home', 'away_team_abbr': 'away'}).sort_values('date').reset_index(drop=True)


def _fit_pois(teams, hi, ai, y_home, y_away, w, ridge):
    """Weighted Poisson: log rate = mu + h*home + att[off] - def[defending]. Returns mu, h, att, dfn."""
    n = len(teams)
    def unpack(x):
        return x[0], x[1], x[2:2 + n], x[2 + n:]
    def f(x):
        mu, h, att, dfn = unpack(x)
        lh = mu + h + att[hi] - dfn[ai]; la = mu + att[ai] - dfn[hi]
        eh, ea = np.exp(lh), np.exp(la)
        nll = np.sum(w * (eh - y_home * lh)) + np.sum(w * (ea - y_away * la))
        nll += ridge * (np.sum(att ** 2) + np.sum(dfn ** 2))
        rh, ra = w * (eh - y_home), w * (ea - y_away)
        gmu = rh.sum() + ra.sum(); gh = rh.sum()
        gatt = np.bincount(hi, rh, n) + np.bincount(ai, ra, n) + 2 * ridge * att
        gdef = -np.bincount(ai, rh, n) - np.bincount(hi, ra, n) + 2 * ridge * dfn
        return nll, np.concatenate([[gmu, gh], gatt, gdef])
    m0 = math.log(max(np.average(np.concatenate([y_home, y_away]), weights=np.concatenate([w, w])), 0.1))
    x0 = np.concatenate([[m0, 0.05], np.zeros(2 * n)])
    r = minimize(f, x0, jac=True, method='L-BFGS-B')
    return unpack(r.x)


def fit(games, asof, p=PARAMS):
    """Ratings from games played before `asof` (Timestamp)."""
    g = games[games.date < asof]
    g = g[g.date >= asof - pd.Timedelta(days=int(p['half_life'] * 8))]
    teams = sorted(set(g.home) | set(g.away)); ix = {t: i for i, t in enumerate(teams)}
    hi = g.home.map(ix).values; ai = g.away.map(ix).values
    age = (asof - g.date).dt.days.values
    w = 0.5 ** (age / p['half_life'])
    G = _fit_pois(teams, hi, ai, g.hg.values, g.ag.values, w, p['ridge'])
    ok = g.home_shots.notna() & g.away_shots.notna()
    S = _fit_pois(teams, hi[ok.values], ai[ok.values], g.home_shots.values[ok.values], g.away_shots.values[ok.values],
                  w[ok.values], p['ridge'] / 4) if ok.sum() > 50 else None
    sh = np.average((g.hg + g.ag)[ok], weights=w[ok.values]) / np.average((g.home_shots + g.away_shots)[ok], weights=w[ok.values]) if S else None
    X = xs = None
    if p.get('w_xg') and 'hx' in g:
        okx = (g.hx.notna() & g.ax.notna()).values
        if okx.sum() > 100:
            X = _fit_pois(teams, hi[okx], ai[okx], g.hx.values[okx], g.ax.values[okx], w[okx], p['ridge'] / 2)
            xs = np.average((g.hg + g.ag).values[okx], weights=w[okx]) / np.average((g.hx + g.ax).values[okx], weights=w[okx])
    return dict(teams=ix, G=G, S=S, sh=sh, X=X, xs=xs, p=p, n=len(g))


def expected(R, home, away):
    """Expected (home, away) goals."""
    ix = R['teams']
    if home not in ix or away not in ix:
        return None
    i, j = ix[home], ix[away]
    mu, h, att, dfn = R['G']
    lh_g = mu + h + att[i] - dfn[j]; la_g = mu + att[j] - dfn[i]
    p = R['p']
    if R.get('X') is not None:   # goals + expected goals (+ shots if the weights leave any)
        wx = p['w_xg']; W = p['w_goals']; ws = max(0.0, 1 - W - wx)
        mu3, h3, a3, d3 = R['X']; lx = math.log(R['xs'])
        lh = W * lh_g + wx * (mu3 + h3 + a3[i] - d3[j] + lx); la = W * la_g + wx * (mu3 + a3[j] - d3[i] + lx)
        if ws and R['S'] is not None:
            mu2, h2, a2, d2 = R['S']; ls = math.log(R['sh'])
            lh += ws * (mu2 + h2 + a2[i] - d2[j] + ls); la += ws * (mu2 + a2[j] - d2[i] + ls)
        return math.exp(lh), math.exp(la)
    W = p.get('w_goals_noxg', p['w_goals'])
    if R['S'] is not None and W < 1:
        mu2, h2, a2, d2 = R['S']; ls = math.log(R['sh'])
        lh_s = mu2 + h2 + a2[i] - d2[j] + ls; la_s = mu2 + a2[j] - d2[i] + ls
        lh, la = W * lh_g + (1 - W) * lh_s, W * la_g + (1 - W) * la_s
    else:
        lh, la = lh_g, la_g
    return math.exp(lh), math.exp(la)


def _pois(lmb, k):
    return math.exp(-lmb) * lmb ** k / math.factorial(k)


EMPTY_NET = 0.2   # share of 1-goal regulation wins that become 2-goal wins (pulled goalie). Fit Dec 11 2026 on
                 # 2022-23/2023-24 walk-forward games (0.25), holdout 2024-25 to Dec 2026 (0.15). Plain Poisson
                 # put favorites -1.5 at 34.7% vs 38.6% actual; +1.5 Cover % was overstated by ~4-5 pts.


def probs(eh, ea, ot_k=0.6, en=EMPTY_NET):
    """Home win %, regulation tie %, puck-line covers (with empty-net goals), P(total over x) helper grid."""
    ph = [_pois(eh, k) for k in range(15)]; pa = [_pois(ea, k) for k in range(15)]
    reg_h = sum(ph[i] * pa[j] for i in range(15) for j in range(15) if i > j)
    tie = sum(ph[i] * pa[i] for i in range(15))
    ot_h = 0.5 + ot_k * (eh - ea) / (eh + ea)
    win = reg_h + tie * min(max(ot_h, 0.2), 0.8)
    def by(k): return sum(ph[i] * pa[j] for i in range(15) for j in range(15) if i - j == k)
    def by_2plus(sign): return sum(ph[i] * pa[j] for i in range(15) for j in range(15) if sign * (i - j) >= 2)
    home_by2 = by_2plus(1) + en * by(1)     # home -1.5
    away_by2 = by_2plus(-1) + en * by(-1)   # away -1.5
    return dict(win=win, tie=tie, home_by2=home_by2, away_by2=away_by2,
                cover_home=home_by2, cover_away=1 - home_by2, grid=(ph, pa))   # cover_away = away +1.5


def p_over(grid, line):
    ph, pa = grid
    return sum(ph[i] * pa[j] for i in range(15) for j in range(15) if i + j > line)


def power(R):
    """Net rating per team in goals per game (higher = better), for the power ranks."""
    out = {}
    for t in R['teams']:
        o = []
        for u in R['teams']:
            if u == t:
                continue
            e1 = expected(R, t, u); e2 = expected(R, u, t)
            if e1 and e2:
                o.append(((e1[0] - e1[1]) + (e2[1] - e2[0])) / 2)
        out[t] = sum(o) / len(o) if o else 0.0
    return out


def load_xg(data_dir, seasons):
    """Expected goals per (game_id, team) from the fastRhockey play-by-play (unblocked attempts, no empty net/shootout)."""
    out = []
    for y in seasons:
        f = os.path.join(data_dir, 'nhl', 'pbp', 'parquet', f'play_by_play_{y}.parquet')
        if os.path.exists(f):
            d = pd.read_parquet(f, columns=['event_type', 'xg', 'empty_net', 'event_team_abbr', 'game_id', 'period_type'])
            d = d[d.event_type.isin(['GOAL', 'SHOT', 'MISSED_SHOT']) & (d.period_type != 'SHOOTOUT') & (d.empty_net != True)]
            out.append(d.groupby(['game_id', 'event_team_abbr']).xg.sum())
    return pd.concat(out) if out else pd.Series(dtype=float)


def attach_xg(games, X):
    """Adds hx/ax (home/away expected goals) to the games table; NaN where the play-by-play has none."""
    X = X.to_dict()
    games['hx'] = [X.get((g, h), np.nan) for g, h in zip(games.game_id, games.home)]
    games['ax'] = [X.get((g, a), np.nan) for g, a in zip(games.game_id, games.away)]
    games.loc[games.hx.fillna(0) + games.ax.fillna(0) == 0, ['hx', 'ax']] = np.nan
    return games


# ---------- goalies (added after the first backtest: the starter matters a lot in hockey) ----------
def load_goalies(data_dir, seasons):
    out = []
    for y in seasons:
        f = os.path.join(data_dir, 'nhl', 'goalie_box', 'parquet', f'goalie_box_{y}.parquet')
        if os.path.exists(f):
            out.append(pd.read_parquet(f, columns=['game_id', 'team_abbrev', 'player_id', 'player_name', 'starter',
                                                   'shots_against', 'saves', 'game_date']))
    g = pd.concat(out, ignore_index=True)
    g['date'] = pd.to_datetime(g.game_date)
    g['shots_against'] = pd.to_numeric(g.shots_against, errors='coerce').fillna(0)
    g['saves'] = pd.to_numeric(g.saves, errors='coerce').fillna(0)
    return g


def goalie_ratings(gb, asof, k=1500.0, hl=365.0):
    """Shrunk save % per goalie from games before asof (older games count less)."""
    g = gb[(gb.date < asof) & (gb.shots_against > 0)]
    w = 0.5 ** ((asof - g.date).dt.days.values / hl)
    sh = g.shots_against.values * w; sv = g.saves.values * w
    lg = sv.sum() / sh.sum()
    t = pd.DataFrame({'pid': g.player_id.values, 'sh': sh, 'sv': sv}).groupby('pid').sum()
    rate = (t.sv + k * lg) / (t.sh + k)
    return rate.to_dict(), lg


def team_goalie_base(gb, asof, rates, lg, days):
    """Each team's usual save % over the rating window: its goalies' ratings weighted by shots they faced."""
    g = gb[(gb.date < asof) & (gb.date >= asof - pd.Timedelta(days=days)) & (gb.shots_against > 0)]
    r = g.player_id.map(rates).fillna(lg)
    return (r * g.shots_against).groupby(g.team_abbrev).sum().div(g.shots_against.groupby(g.team_abbrev).sum()).to_dict()


def goalie_factor(starter_rate, base_rate, gamma):
    """Multiplier on the OPPONENT's expected goals: a better-than-usual goalie lowers it."""
    if starter_rate is None or base_rate is None:
        return 1.0
    return ((1 - starter_rate) / (1 - base_rate)) ** gamma
