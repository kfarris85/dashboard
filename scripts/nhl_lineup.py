"""NHL win chance adjusted for who is playing (Jan 1 2027, the owner's OK: side by side only, it feeds no pick).

Each skater gets a value from box scores (goals, assists, shots, blocks, penalties, turnovers, plus-minus; 200-day half-life, pulled toward a depth
player) times his usual ice time. A team is measured against its own usual 18: the live model already knows how good the team normally is. The
goalie works the same way with saves above average against the team's usual starter mix.
Tonight = the last game's 18, minus players ESPN lists out (day-to-day stays in if he played last time), filled from the regulars; ESPN's probable goalie.
nhl_daily.py logs it beside the live number in data/watch/next_nhl_lineup.csv; next_models.py grades it and learn.py emails when it has earned the job.
Backtest (walk-forward, 2021-22 to Dec 2026): see PLAYBOOK, "NHL lineups".
"""
import collections, glob, math, os, re, unicodedata
import numpy as np, pandas as pd

PM, HL, GHL, GM = 400., 200., 400., 1000.
COEF = dict(a=-.0114, lo=1.0504, sk=.3202, gk=.4944)      # fitted on 2018-19 to Dec 2026 with the last game's 18 and the real starter
OUT = {'Out', 'Injured Reserve', 'Suspension'}


def box(data, seasons):
    mm = lambda s: s.astype(str).str.extract(r'(\d+):(\d+)').astype(float).to_numpy() @ np.array([1, 1 / 60]); R = []
    for kind in ('skater_box', 'goalie_box'):
        L = [pd.read_parquet(f) for y in seasons for f in [os.path.join(data, 'nhl', kind, 'parquet', f'{kind}_{y}.parquet')] if os.path.exists(f)]
        if not L:
            raise RuntimeError(f'no {kind} files')
        d = pd.concat(L, ignore_index=True); d['m'] = mm(d.toi); d['day'] = pd.to_datetime(d.game_date); R.append(d)
    S, G = R; S = S[S.m > 0].copy(); S['dd'] = S.position == 'D'
    S['gs'] = (.75 * S.goals + .6 * S.assists + .085 * S.shots_on_goal + .05 * S.blocked_shots - .07 * S.pim + .05 * S.takeaways - .05 * S.giveaways + .12 * S.plus_minus).astype(float)
    return S, G[G.m > 0].copy()


class State:
    def __init__(self, S, G):
        t = S.groupby('dd')[['gs', 'm']].sum(); self.mu = (t.gs / t.m).to_dict(); self.lg = G.goals_against.sum() / G.shots_against.sum()
        self.sk, self.go, self.use, self.guse, self.last, self.name = {}, {}, collections.defaultdict(dict), collections.defaultdict(dict), {}, {}

    def val(self, i, d, day):
        a = self.sk.get(i)
        if a is None:
            return 0.
        k = .5 ** ((day - a[3]) / HL); return ((a[0] * k + PM * self.mu[d] * .8) / (a[1] * k + PM) - self.mu[d] * .6) * a[2]

    def gval(self, i, day):
        a = self.go.get(i)
        if a is None:
            return -.0015
        k = .5 ** ((day - a[2]) / GHL); return (a[0] * k - .0015 * GM) / (a[1] * k + GM)

    def skaters(self, t, line, day):
        """value of this 18 (list of (id, defenseman)) against the team's usual one"""
        U = self.use[t]; ws = sum(w for w, _ in U.values())
        if ws <= 8 or not line:
            return 0.
        return sum(self.val(i, d, day) for i, d in line) - sum(w * self.val(i, d, day) for i, (w, d) in U.items()) * 18 / ws

    def goalie(self, t, i, day):
        """goals a game (28 shots) against the team's usual starter mix"""
        U = self.guse[t]; den = sum(U.values())
        return 28 * (self.gval(i, day) - sum(w * self.gval(j, day) for j, w in U.items()) / den) if den > 3 and i is not None else 0.

    def add(self, t, z, g, day):
        U = self.use[t]
        for i in list(U):
            U[i] = (U[i][0] * .93, U[i][1])
            if U[i][0] < .01:
                del U[i]
        for r in z.itertuples():
            i, d = r.player_id, r.dd; U[i] = (U.get(i, (0, d))[0] + .07, d); self.name[i] = r.player_name
            a = self.sk.get(i, [0., 0., r.m, day]); k = .5 ** ((day - a[3]) / HL); self.sk[i] = [a[0] * k + r.gs, a[1] * k + r.m, a[2] * .9 + .1 * r.m, day]
        self.last[t] = (list(zip(z.player_id, z.dd)), day); V = self.guse[t]
        for j in V:
            V[j] *= .95
        for r in g.itertuples():
            if r.shots_against > 0:
                a = self.go.get(r.player_id, [0., 0., day]); k = .5 ** ((day - a[2]) / GHL); self.name[r.player_id] = r.player_name
                self.go[r.player_id] = [a[0] * k + self.lg * r.shots_against - r.goals_against, a[1] * k + r.shots_against, day]; V[r.player_id] = V.get(r.player_id, 0) + 1


def walk(S, G, before=None):
    """Play every game in order. With before=None also returns the pregame features of every game (for the backtest)."""
    T = State(S, G); rows = []; gb = dict(iter(G.groupby('game_id'))); sb = dict(iter(S.groupby('game_id'))); none = G.iloc[:0]
    for gid, d0 in S.groupby('game_id').day.first().sort_values(kind='stable').items():
        if before is not None and d0 >= before:
            continue
        day = d0.toordinal(); g = gb.get(gid, none); side = {h: z for h, z in sb[gid].groupby('home_away')}
        if before is None and len(side) == 2:
            row = dict(gid=int(gid))
            for h, z in side.items():
                t = z.team_abbrev.iloc[0]; q = g[g.home_away == h]; s = q[q.starter == True]; s = s if len(s) else q.nlargest(1, 'm'); L = T.last.get(t)
                row[h + '_last'] = T.skaters(t, L[0], day) if L and day - L[1] < 60 else 0.; row[h + '_real'] = T.skaters(t, list(zip(z.player_id, z.dd)), day)
                row[h + '_g'] = T.goalie(t, s.player_id.iloc[0] if len(s) else None, day)
            rows.append(row)
        for h, z in side.items():
            T.add(z.team_abbrev.iloc[0], z, g[g.home_away == h], day)
    return T, pd.DataFrame(rows)


def key(s):
    """'Brady Tkachuk' and 'B. Tkachuk' -> 'b tkachuk'"""
    w = re.sub(r"[^a-z ]", '', unicodedata.normalize('NFKD', str(s)).encode('ascii', 'ignore').decode().lower().replace('-', ' ').replace('.', ' ')).split()
    return w[0][0] + ' ' + ' '.join(w[1:]) if len(w) > 1 else ''.join(w)


def tonight(T, t, out, day):
    """-> (18 skaters, names missing). out = {(key, defenseman)} ESPN lists out for this team."""
    L = T.last.get(t); U = T.use[t]
    if not L or day - L[1] >= 60:
        return None, []
    is_out = lambda i, d: (key(T.name[i]), bool(d)) in out      # with the position: Vancouver has two E. Petterssons
    line = [x for x in L[0] if not is_out(*x)]; gone = [T.name[i] for i, d in L[0] if is_out(i, d)]; inl = {i for i, _ in L[0]}
    for i, d in [x for x in L[0] if is_out(*x)]:
        c = [(w, j) for j, (w, dj) in U.items() if dj == d and j not in inl and not is_out(j, dj)]
        if c:
            j = max(c)[1]; line.append((j, d)); inl.add(j)
    return line, gone


def log_tonight(data, season, games, get, abbr, log):
    """games: dicts id, home, away (ESPN), new = the live model's home chance, hg/ag = probable goalies. -> the same games with the lineup chance."""
    import datetime as dt
    day = dt.date.today(); S, G = box(data, range(season - 3, season + 1)); T, _ = walk(S, G, pd.Timestamp(day)); o = collections.defaultdict(set); newest = S.day.max().date()
    if (day - newest).days > 4:
        raise RuntimeError(f'box scores stop at {newest}')
    for t in get('https://site.api.espn.com/apis/site/v2/sports/hockey/nhl/injuries').get('injuries') or []:
        for i in t.get('injuries') or []:
            a = i.get('athlete') or {}; ab = (a.get('team') or {}).get('abbreviation'); pos = (a.get('position') or {}).get('abbreviation')
            if ab and pos != 'G' and i.get('status') in OUT:
                o[abbr.get(ab, ab)].add((key(a.get('displayName')), pos == 'D'))
    if not o:
        raise RuntimeError('ESPN injury feed is empty')
    R, d = [], day.toordinal()
    for g in games:
        v = []
        for t, who in ((g['home'], g.get('hg')), (g['away'], g.get('ag'))):
            t = abbr.get(t, t); line, gone = tonight(T, t, o[t], d); gi = next((i for i in T.guse[t] if who and key(T.name[i]) == key(who)), None)
            v.append((T.skaters(t, line, d) if line else 0., T.goalie(t, gi, d), gone, who if gi is not None else None))
        (hs, hg, h0, hn), (as_, ag, a0, an) = v; q = win(g['new'], hs - as_, hg - ag); R.append(dict(g, old=g['new'], new=round(q, 4)))
        log(f"   lineups {g['away']} @ {g['home']}: home {100 * g['new']:.1f}% -> {100 * q:.1f}% | skaters {as_:+.2f}/{hs:+.2f} goalies {an or '?'} {ag:+.2f}, {hn or '?'} {hg:+.2f} | out: {', '.join(a0) or '-'} / {', '.join(h0) or '-'}")
    return R


def win(p, sk, gk):
    """home win chance. sk, gk: home minus away"""
    q = min(.99, max(.01, p)); x = COEF['a'] + COEF['lo'] * math.log(q / (1 - q)) + COEF['sk'] * sk + COEF['gk'] * gk; return 1 / (1 + math.exp(-x))
