"""PGA Tour model (Dec 5, 2026): player skill from strokes vs the field, tournament simulation.

Skill: every completed round becomes "strokes better than the field average that round" (field strength is
adjusted with a few alternating passes: a round's difficulty = average of (score + skill) over the players in it).
Each player's skill = recency-weighted average of those numbers, shrunk toward a prior with K rounds of weight
(older rounds count less, half-life H days). Players new to the data start at PRIOR (below an average tour player).
Tournament: simulate every player's rounds as -skill + noise (SD = SIGMA strokes, plus a small per-player,
per-week form wobble), apply the cut, count wins / top 5 / top 10 / top 20 / made cut over N sims.
Live: rounds already played (and holes played today) are fixed; only what's left is simulated.

Data: golfastr (github.com/array-carpenter/golfastr) release files built from ESPN, hole by hole for the full
field, refreshed daily. Library for pga_backtest.py and pga_daily.py.
"""
import os, io, gzip, math
import numpy as np, pandas as pd

PARAMS = dict(half_life=270.0, k=25.0, prior=-1.0, sigma=2.85, week_sd=0.6, iters=3, stretch=1.0)
REL = 'https://github.com/array-carpenter/golfastr/releases/download'


def read_rds(path):
    import pyreadr
    return pyreadr.read_r(path)[None]


def rounds_from_holes(h, sched):
    """One row per player-round with 18 holes: tournament, date, round, strokes."""
    r = h.groupby(['tournament_id', 'player_id', 'round'], as_index=False).agg(
        name=('player_name', 'first'), strokes=('score', 'sum'), holes=('hole', 'count'), pos=('position', 'first'))
    r = r[r.holes == 18].copy()
    sd = sched.set_index(sched.event_id.astype(str))
    r['tournament_id'] = r.tournament_id.astype(str)
    r['start'] = pd.to_datetime(r.tournament_id.map(sd.start_date))
    r = r[r.start.notna()]
    r['date'] = r.start + pd.to_timedelta(r['round'] - 1, unit='D')
    r['player_id'] = r.player_id.astype(str)
    return r


def load_rounds(rel_dir, years):
    hs, ss = [], []
    for y in years:
        hf, sf = os.path.join(rel_dir, f'holes_{y}.rds'), os.path.join(rel_dir, f'sched_{y}.rds')
        if os.path.exists(hf) and os.path.exists(sf):
            hs.append(read_rds(hf)); ss.append(read_rds(sf))
    sched = pd.concat(ss, ignore_index=True).drop_duplicates('event_id')
    R = rounds_from_holes(pd.concat(hs, ignore_index=True), sched)
    return R, sched


def skills(R, asof, p=PARAMS):
    """Skill (strokes per round better than an average field) for every player, from rounds before asof."""
    r = R[R.date < asof]
    r = r[r.date >= asof - pd.Timedelta(days=int(p['half_life'] * 6))].copy()
    if r.empty:
        return {}, {}
    w = 0.5 ** ((asof - r.date).dt.days.values / p['half_life'])
    key = r.tournament_id + '|' + r['round'].astype(str)
    sk = pd.Series(0.0, index=r.player_id.unique())
    for _ in range(int(p['iters'])):
        diff = r.strokes.values + r.player_id.map(sk).values            # score + skill ~ round difficulty
        rd = pd.Series(diff).groupby(key.values).transform('mean').values
        x = rd - r.strokes.values                                       # strokes better than the (adjusted) field
        num = pd.Series(w * x).groupby(r.player_id.values).sum()
        den = pd.Series(w).groupby(r.player_id.values).sum()
        sk = (num + p['k'] * p['prior']) / (den + p['k'])
        sk = sk - np.average(sk.reindex(r.player_id.unique()).values)  # keep average-of-fields at 0
    n = pd.Series(1, index=r.index).groupby(r.player_id.values).sum()
    return sk.to_dict(), n.to_dict()


def cut_rule(name, n):
    """(cut size, no_cut) for an event. Majors by name; small fields are the no-cut / top-50 signature events."""
    nm = (name or '').lower()
    if any(x in nm for x in ('sentry', 'pebble', 'tour championship', 'bmw championship', 'st. jude', 'hero world', 'zozo', 'tournament of champions')):
        return n, True
    if 'masters' in nm:
        return 50, False
    if 'u.s. open' in nm or 'us open' in nm:
        return 60, False
    if 'pga championship' in nm or 'open championship' in nm or nm.strip() == 'the open':
        return 70, False
    if n < 69:
        return n, True
    if n <= 80:
        return 50, False
    return 65, False


def simulate(players, p=PARAMS, n_sims=10000, cut=65, rounds_left=None, done=None, rng=None, no_cut=None):
    """players: list of (player_id, skill). done: {pid: strokes relative to field so far (lower=better)} for live use.
    rounds_left: rounds still to play for everybody (live), default 4. Returns DataFrame of probabilities."""
    rng = rng or np.random.default_rng(7)
    ids = [x[0] for x in players]; sk = np.array([x[1] for x in players], float)
    sk = sk * p.get('stretch', 1.0)       # backtest: the best players beat even their averaged ratings
    n = len(ids); R = 4 if rounds_left is None else rounds_left
    if no_cut is None:
        no_cut = n <= 80
    base = np.array([(done or {}).get(i, 0.0) for i in ids], float)
    wk = rng.normal(0, p['week_sd'], (n_sims, n))                     # this week's form
    sc = base + np.zeros((n_sims, n))
    played = 4 - R
    win = np.zeros(n); t5 = np.zeros(n); t10 = np.zeros(n); t20 = np.zeros(n); mc = np.zeros(n)
    alive = np.ones((n_sims, n), bool)
    for rd in range(played + 1, 5):
        # whole strokes, like a real card, so cut-line and finishing ties happen naturally
        sc = sc + np.round(-(sk + wk) + rng.normal(0, p['sigma'], (n_sims, n)))
        if rd == 2 and not no_cut and played < 2 and cut < n:
            thr = np.partition(sc, cut - 1, axis=1)[:, cut - 1:cut]
            alive = sc <= thr + 1e-9          # top `cut` and ties
    big = np.where(alive, sc, np.inf)
    # finishing position with ties broken randomly (playoffs)
    tb = big + rng.uniform(0, 1e-6, big.shape)
    rank = tb.argsort(axis=1).argsort(axis=1)
    win = (rank == 0).mean(0); t5 = (rank < 5).mean(0); t10 = (rank < 10).mean(0); t20 = (rank < 20).mean(0)
    mc = alive.mean(0)
    return pd.DataFrame({'player_id': ids, 'skill': sk, 'win': win, 'top5': t5, 'top10': t10, 'top20': t20, 'cut': mc})


def simulate_live(pl, p=PARAMS, n_sims=10000, cut=65, no_cut=False, rng=None):
    """pl: list of dicts {pid, skill, done (to par so far), holes (holes played, 0-72), out (missed cut / WD)}.
    Simulates only the holes that are left; applies the cut after 36 holes if it hasn't happened yet."""
    rng = rng or np.random.default_rng(11)
    pl = [x for x in pl if not x.get('out')]
    n = len(pl); sk = np.array([x['skill'] for x in pl], float) * p.get('stretch', 1.0)
    done = np.array([x['done'] for x in pl], float); holes = np.array([x['holes'] for x in pl], float)
    wk = rng.normal(0, p['week_sd'], (n_sims, n))
    def play(h):
        f = h / 18.0
        return np.round(-(sk + wk) * f + rng.normal(0, 1, (n_sims, n)) * p['sigma'] * np.sqrt(f))
    sc = np.tile(done, (n_sims, 1)); alive = np.ones((n_sims, n), bool)
    if not no_cut and holes.max() <= 36 and cut < n:
        sc = sc + play(np.maximum(36 - holes, 0))
        thr = np.partition(sc, cut - 1, axis=1)[:, cut - 1:cut]
        alive = sc <= thr + 1e-9
        sc = sc + play(np.full(n, 36.0))
    else:
        sc = sc + play(np.maximum(72 - holes, 0))
    big = np.where(alive, sc, np.inf) + rng.uniform(0, 1e-6, sc.shape)
    rank = big.argsort(axis=1).argsort(axis=1)
    return pd.DataFrame({'player_id': [x['pid'] for x in pl], 'skill': sk, 'win': (rank == 0).mean(0), 'top5': (rank < 5).mean(0),
                         'top10': (rank < 10).mean(0), 'top20': (rank < 20).mean(0), 'cut': alive.mean(0)})
