"""NBA strength from each team's LAST GAME's lineup, for the opening-line paper test (Dec 31 2026, the owner).

    python3 -I nba_open.py <Drive model scripts dir> <model data dir> <data/watch dir> <out.json> <as of YYYY-MM-DD>

Run by nba_daily.py after the picks. Same upgraded model, but it only knows who played last time out, the way the test was run on past
seasons. early_lines.py reads the file when a new NBA line posts. Feeds no pick, star or alert.
out.json: home edge, teams {abbr: [points, last game date]}, b2b [ESPN game ids in the next 10 days where either team played the day before]
"""
import csv, json, os, sys
import numpy as np, pandas as pd

NEW = dict(av=.1533, u=.2831, k=.8413, home=1.9504, c=1.4, hl=200., home_l=2.4, b2b_l=-1.8)       # as in predict.py in Drive; no back-to-back term, those games are skipped
FX = dict(GSW='GS', NOP='NO', NYK='NY', SAS='SA', UTA='UTAH', WAS='WSH')


def past_lines(folder):
    L = {}
    for f, k in (('nba_lines.csv', 'close'), ('nba_public.csv', 'home_spread')):
        for r in csv.DictReader(open(os.path.join(folder, f), encoding='utf-8')):
            try:
                L[(r['date'], FX.get(r['home'], r['home']), FX.get(r['away'], r['away']))] = -float(r[k])
            except ValueError:
                pass
    return L


def build(model, data, folder):
    """Everything that doesn't depend on the day asked for."""
    rec = []; orig = model.lineup_rating
    def keep(ps, ids, day):
        v, d = orig(ps, ids, day); rec.append([(int(o), float(m)) for o, m, _ in d]); return v, d
    model.lineup_rating = keep
    try:
        feat, st = model.features(data)
    finally:
        model.lineup_rating = orig
    g, _ = model.load(data); ids = [i for _, x in g.groupby('day', sort=True) for i in x.game_id]
    if len(rec) != 4 * len(ids):
        raise RuntimeError('lineup log does not line up with the games')
    return feat, {i: rec[4 * k:4 * k + 4] for k, i in enumerate(ids)}, len(st[1]), st[7], st[8], past_lines(folder)


def ratings(model, B, asof):
    """-> {team: (points, last game date)} using only games before asof (a date)"""
    feat, ln, npl, teams, hist, L = B; day = float((pd.Timestamp(asof) - pd.Timestamp('2000-01-01')).days); ti = {t: i for i, t in enumerate(teams)}; nt = len(teams)
    f = feat[(feat.day < day) & (feat.day > day - 1000)].dropna(subset=['av_h', 'av_a']).sort_values('day'); cur = f.season.max(); N = nt + npl
    A, b, seen, last, have, all_ = np.zeros((N, N)), np.zeros(N), np.zeros(N, bool), {}, 0, 0; seen[:nt] = True
    for r in f.itertuples():
        if r.season == cur:
            last[r.home] = (r.av_h, ln[r.game_id][0], r.date); last[r.away] = (r.av_a, ln[r.game_id][2], r.date); all_ += 1
        y = -r.spread if pd.notna(r.spread) else L.get((r.date, r.home, r.away))
        if y is None:
            continue
        have += r.season == cur; w = .5 ** ((day - r.day) / NEW['hl']); k, v = [ti[r.home], ti[r.away]], [1., -1.]
        y += -NEW['home_l'] * (not r.neutral) - NEW['b2b_l'] * (float(r.rest_h <= 1) - float(r.rest_a <= 1)) - NEW['c'] * (r.av_h - r.av_a)
        for s, side in ((1, ln[r.game_id][0]), (-1, ln[r.game_id][2])):
            for o, m in side:
                k.append(nt + o); v.append(s * m / 48.)
        k, v = np.array(k), np.array(v); np.add.at(A, np.ix_(k, k), w * np.outer(v, v)); np.add.at(b, k, w * v * y); seen[k] = True
    if all_ > 40 and have < .7 * all_:
        raise RuntimeError(f'closing lines for only {have} of {all_} games this season')
    ix = np.where(seen & ((np.diag(A) > 1e-4) | (np.arange(N) < nt)))[0]; z = np.zeros(N); z[ix] = np.linalg.solve(A[np.ix_(ix, ix)] + np.eye(len(ix)), b[ix])
    U, _ = model.team_residual(pd.DataFrame([h for h in hist if h['day'] < day]), day, model.DEFAULT, teams)
    return {t: (float((NEW['av'] + NEW['k'] * NEW['c']) * a + NEW['u'] * U[t] + NEW['k'] * (z[ti[t]] + sum(z[nt + o] * m / 48. for o, m in side))), str(d)[:10]) for t, (a, side, d) in last.items()}


def back_to_backs(sched, asof):
    s = sched[sched.season_type.isin([2, 3, 5])]; d = pd.to_datetime(s.date); played = {(t, x) for h, a, x in zip(s.home_abbreviation, s.away_abbreviation, d) for t in (h, a)}
    a0 = pd.Timestamp(asof); one = pd.Timedelta(days=1)
    return [str(r.game_id) for r, x in zip(s.itertuples(), d) if a0 <= x <= a0 + 10 * one and ((r.home_abbreviation, x - one) in played or (r.away_abbreviation, x - one) in played)]


if __name__ == '__main__':
    sd, data, folder, out, asof = sys.argv[1:6]; sys.path.insert(0, sd); import model
    R = ratings(model, build(model, data, folder), asof)
    if len(R) < 30:
        raise SystemExit(f'only {len(R)} teams have played this season')
    R = {t: v for t, v in R.items()}; mean = sum(v for v, _ in R.values()) / len(R)
    J = dict(asof=asof, home=round(NEW['home'], 2), teams={t: [round(v - mean, 2), d] for t, (v, d) in sorted(R.items())}, b2b=back_to_backs(pd.read_parquet(os.path.join(data, 'sched_cur.parquet')), asof))
    json.dump(J, open(out, 'w'), indent=0); print('last-game ratings:', len(R), 'teams, newest game', max(d for _, d in R.values()), '| back-to-backs ahead', len(J['b2b']))
