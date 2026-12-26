"""NFL projections for this week AND next week, ready before the lines move (Dec 26 2026).

    python3 scripts/early_nfl.py <repo dir>          -> data/early/nfl.json   (workflow "Early NFL", 6:20 AM, 11:20 AM and 4:20 PM CT in season)

Margin = the upgraded model (nfl_next.py), total = the upgraded total (nfl_totals.py). Same weights as the live side-by-side tests.
early_lines.py puts these beside each line within 15 minutes of it posting. The Wednesday picks are not touched.
Next week's starters aren't in the feed yet, so a blank QB is filled with the team's last starter; a QB listed Out on
data/injuries.json is flagged, not replaced. Regular season only: in the playoffs early_lines.py falls back to the power ratings.
"""
import json, os, sys, datetime as dt
from zoneinfo import ZoneInfo
import numpy as np
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))


def fill_qbs(g, season):
    """Blank starters -> the team's most recent starter (this week's listed one if there is one)."""
    g = g.copy(); last = {}; filled = set()
    for i in g[g.season >= season - 1].index:
        for s in ('home', 'away'):
            t = g.at[i, s + '_team']; q = g.at[i, s + '_qb_id']
            if isinstance(q, str) and q:
                last[t] = (q, g.at[i, s + '_qb_name'])
            elif t in last and g.at[i, 'season'] == season:
                g.at[i, s + '_qb_id'], g.at[i, s + '_qb_name'] = last[t]; filled.add((g.at[i, 'game_id'], s))
    return g, filled


def qbs_out(repo):
    try:
        P = json.load(open(os.path.join(repo, 'data', 'injuries.json')))['nfl']['players'].values()
    except Exception:
        return set()
    return {p['name'].lower() for p in P if p.get('pos') == 'QB' and str(p.get('status', '')).lower() in ('out', 'doubtful', 'injured reserve', 'suspension')}


def build(repo, now, X=None, N=None, margin_data=None, total_data=None):
    if X is None:
        import nfl_next as X
    if N is None:
        import nfl_totals as N
    W = os.path.join(repo, 'data', 'watch'); season = now.year if now.month >= 3 else now.year - 1
    g, T, Q = margin_data or (X.games(), None, None)
    left = g[(g.season == season) & g.result.isna()]
    if left.empty:
        return None
    weeks = sorted(left.week.unique())[:2]
    if T is None:
        T, Q = X.load_pbp(range(season - 6, season + 1))
    g, filled = fill_qbs(g, season); p = json.load(open(os.path.join(W, 'nfl_next_params.json'))); out = {}; bad = qbs_out(repo)
    espn = {r.game_id: str(int(r.espn)) for r in g[g.season == season].itertuples() if r.espn == r.espn}
    todo = set(left.game_id)
    for wk in weeks:
        for r in X.predict(g, T, Q, season, int(wk), p).itertuples():
            if r.game_id in todo and r.game_id in espn and np.isfinite(r.margin):
                qb = [r.away_qb, r.home_qb]
                out[espn[r.game_id]] = dict(game=r.game_id, week=int(wk), margin=round(float(r.margin), 1), qb=qb,
                                            guess=[int((r.game_id, s) in filled) for s in ('away', 'home')], qb_out=[q for q in qb if isinstance(q, str) and q.lower() in bad])
    try:                                          # totals: a failure here must not lose the margins
        tg, t, q, sn = total_data or N.load(season - N.SPAN, season); tg, _ = fill_qbs(tg, season)
        P = json.load(open(os.path.join(W, 'nfl_totals_params.json'))); wk = tg[(tg.season == season) & tg.home_score.isna() & tg.week.isin(weeks)]
        f, M = N.features(tg, t, q, sn, N.listed(repo), N.forecast(wk, now)); new = M @ np.array(P['coef']) + P['shift']
        for i in wk.index:
            e = espn.get(tg.at[i, 'game_id'])
            if e in out and f.gp[i] >= 1 and np.isfinite(new[i]):
                out[e]['total'] = round(float(new[i]), 1)
    except Exception as e:
        print('early nfl totals failed:', repr(e)[:200])
    return dict(updated=now.isoformat(timespec='minutes'), through=str(g[g.result.notna()].gameday.max()), games=out)


def main():
    repo = sys.argv[1]; now = dt.datetime.now(ZoneInfo('America/Chicago'))
    if 2 <= now.month <= 7:
        return print('early nfl: offseason')
    r = build(repo, now)
    if not r or not r['games']:
        return print('early nfl: no regular season games left')
    os.makedirs(os.path.join(repo, 'data', 'early'), exist_ok=True); f = os.path.join(repo, 'data', 'early', 'nfl.json')
    json.dump(r, open(f + '.tmp', 'w'), ensure_ascii=False, indent=0); os.replace(f + '.tmp', f)
    print(f"early nfl: {len(r['games'])} games, weeks {sorted({x['week'] for x in r['games'].values()})}, {sum('total' in x for x in r['games'].values())} with totals")


if __name__ == '__main__':
    main()
