"""College football model, live since Dec 23 2026 (the owner OK'd the switch). Statistical model, not betting advice.
The picks come from Drive: build_ratings.py there carries a copy of this file and turns the five pieces into one rating per team.
Five pieces, blended with weights fitted on 2013-25 (data/watch/cfb_next_state.json):
  mar   opponent-adjusted scores (longer memory, smaller recruiting bonus than the live model)
  mkt   team ratings from past closing lines        mix  same, but 80% line and 20% final score
  fcs   FBS team against an FCS team                qb   the expected starter against what the team has played with this year
'live' is a rebuild of the model it replaced, for comparison. All margins are home minus away.
    python3 scripts/cfb_next.py <dir with parquet files>  --check preds.csv      (compares with the backtest)
Rollover: end_state() rolls the saved end-of-season ratings forward, so nothing has to be done by hand in August."""
import io, json, math, os, sys, urllib.request
import numpy as np, pandas as pd

BASE = 'https://raw.githubusercontent.com/sportsdataverse/cfbfastR-cfb-data/main/cfb/{2}/parquet/{0}_{1}.parquet'
FCS, MU = -18., 7.2
SPEC = dict(live=dict(col='margin', hl=90, lam=2, rho=.7, kr=.6, kt=4), mar=dict(col='margin', hl=200, lam=2, rho=.6, kr=.6, kt=2),
            mkt=dict(col='line', hl=60, lam=.3, rho=.85, kr=.6, kt=0), mix=dict(col='mix', hl=60, lam=.3, rho=.85, kr=.6, kt=0))


def pq(name, y, local=None):
    p = local and os.path.join(local, f'{name}_{y}.parquet')
    if p and os.path.exists(p):
        return pd.read_parquet(p)
    try:
        return pd.read_parquet(io.BytesIO(urllib.request.urlopen(BASE.format(name, y, 'schedules' if name == 'cfb_schedule' else name), timeout=90).read()))
    except urllib.error.HTTPError as e:
        if e.code == 404:
            return None
        raise


def season_games(y, lines, extra=None, local=None):
    """Finished games (cfbfastR, plus any CFBD has first) and scheduled ones. lines: {game_id: home spread}; extra: rows from CFBD."""
    s = pq('cfb_schedule', y, local); K = ['game_id', 'game_date', 'neutral_site', 'home_id', 'away_id', 'home_score', 'away_score']
    s = s[s.status == 'STATUS_FINAL'][K] if s is not None else pd.DataFrame(columns=K)
    if extra is not None and len(extra):
        s = pd.concat([s, extra[~extra.game_id.isin(s.game_id)][K]], ignore_index=True)
    s = s.drop_duplicates('game_id').copy()
    for c in ('game_id', 'home_id', 'away_id'):
        s[c] = s[c].astype('int64')
    s['date'] = pd.to_datetime(s.game_date, utc=True, format='ISO8601').dt.tz_convert('America/Chicago').dt.tz_localize(None)
    s['margin'] = pd.to_numeric(s.home_score, errors='coerce') - pd.to_numeric(s.away_score, errors='coerce')
    s['line'] = [-lines[i] if i in lines else np.nan for i in s.game_id]
    s['mix'] = np.where(s.line.notna(), .8 * s.line + .2 * s.margin, s.margin)
    s['slate'] = (s.date - pd.to_timedelta((s.date.dt.weekday + 1) % 7, unit='D')).dt.normalize()
    s['neutral'] = s.neutral_site.astype(bool)
    return s.sort_values('date').reset_index(drop=True)


def flags(s, prev_fbs):
    n = pd.concat([s.home_id, s.away_id]).value_counts(); full = {int(t) for t, c in n.items() if c >= 6}; f = full | set(prev_fbs)
    s['hf'], s['af'] = s.home_id.isin(f), s.away_id.isin(f)
    s['hfa'] = np.where(s.neutral, 0, np.where(s.hf & s.af, 3.5, 2.5))
    return full


def fit(x, asof, prior, col, hl, lam):
    x = x[x[col].notna() & x.margin.notna()]; T = sorted(set(x.home_id) | set(x.away_id) | set(prior)); ix = {t: i for i, t in enumerate(T)}
    p = np.array([prior.get(t, FCS) for t in T])
    if not len(x):
        return dict(zip(T, p))
    m = x[col].values.astype(float) - x.hfa.values; w = .5 ** ((asof - x.date).dt.total_seconds().values / 86400 / hl)
    h, a = x.home_id.map(ix).values, x.away_id.map(ix).values; n = len(T); A = np.zeros((n, n)); b = np.zeros(n)
    np.add.at(A, (h, h), w); np.add.at(A, (a, a), w); np.add.at(A, (h, a), -w); np.add.at(A, (a, h), -w)
    np.add.at(b, h, w * m); np.add.at(b, a, -w * m); A[np.diag_indices(n)] += lam
    return dict(zip(T, np.linalg.solve(A, b + lam * p)))


def priors(st, y, k, local=None):
    sp = SPEC[k]; last = {int(t): v for t, v in st['ratings'][k].items()}; lf = set(st['fbs_last'])
    t = pq('cfb_team_talent', y, local); r = pq('cfb_returning_production', y, local); tal = {}
    if t is not None:
        t = t[t.talent_composite.notna()]; top = t.nlargest(130, 'talent_composite').talent_composite
        tal = {int(i): v for i, v in zip(t.team_id, (t.talent_composite - top.mean()) / top.std())}
    ret = {} if r is None else {int(i): v for i, v in zip(r.team_id, r.overall_returning)}
    fm = np.mean([v for i, v in last.items() if i in lf]); om = np.mean([v for i, v in last.items() if i not in lf] or [FCS]); pr = {}
    for i, v in last.items():
        q = min(1, max(0, sp['rho'] + sp['kr'] * (ret[i] - .42))) if i in lf and i in ret else sp['rho']
        c = fm if i in lf else om; pr[i] = c + q * (v - c) + (sp['kt'] * tal[i] if i in lf and i in tal else 0)
    return pr


class QB:
    """Passer ratings: adjusted yards per attempt, 120 attempts of a below-average prior, careers carried across seasons."""
    def __init__(self, hist):
        self.h = {str(k): tuple(v) for k, v in hist.items()}; self.team, self.last, self.name = {}, {}, {}

    def rate(self, q):
        a, v = self.h.get(str(q), (0, 0)); return (v + 120 * (MU - .8)) / (a + 120)

    def gap(self, t, starter=None):
        th = self.team.get(t); n = sum(th.values()) if th else 0; q = starter or self.last.get(t)
        return self.rate(q) - sum(self.rate(k) * a for k, a in th.items()) / n if n and q else 0.

    def add(self, b):       # one team's passers in one game
        t = int(b.team_id.iloc[0]); T = self.team.setdefault(t, {})
        for q, nm, a, v in zip(b.athlete_id, b.athlete_name, b.att, b.v):
            q = str(q); A, V = self.h.get(q, (0, 0)); self.h[q] = (A * .97 + a, V * .97 + v); T[q] = T.get(q, 0) + a; self.name[q] = nm
        self.last[t] = str(b.loc[b.att.idxmax(), 'athlete_id'])


def passers(y, local=None):
    d = pq('player_box', y, local)
    if d is None:
        return None
    d = d[d.category == 'passing'].copy(); n = lambda s: pd.to_numeric(s, errors='coerce').fillna(0)
    d['att'] = n(d['completions/passingAttempts'].astype(str).str.split('/').str[1]); d['v'] = n(d.passingYards) + 20 * n(d.passingTouchdowns) - 45 * n(d.interceptions)
    d = d[d.att > 0].reset_index(drop=True); d['game_id'] = pd.to_numeric(d.game_id).astype('int64'); d['team_id'] = pd.to_numeric(d.team_id).astype('int64')
    return d


def end_state(st, y, lines, local=None):
    """Roll the saved state (end of season y-1) to the end of season y."""
    s = season_games(y, lines, None, local); full = flags(s, st['full_last']); fb = set(s[s.hf].home_id) | set(s[s.af].away_id); end = s.date.max() + pd.Timedelta(days=1)
    new = {k: fit(s, end, priors(st, y, k, local), c['col'], c['hl'], c['lam']) for k, c in SPEC.items()}
    Q = QB(st['qb']); d = passers(y, local)
    if d is not None:
        d = d.merge(s[['game_id', 'slate']], on='game_id').sort_values(['slate', 'game_id'])
        for _, b in d.groupby(['slate', 'game_id', 'team_id']):
            Q.add(b)
    return dict(st, season=y, ratings={k: {str(t): round(float(v), 4) for t, v in r.items()} for k, r in new.items()}, fbs_last=sorted(int(t) for t in fb),
                full_last=sorted(full), qb={k: [round(a, 2), round(v, 1)] for k, (a, v) in Q.h.items() if a >= 5})


def predict(st, s, ids, starters=None, local=None, y=None, strict=False):
    """Home margins for games `ids` in season frame s. strict=True copies the backtest's rule for who started."""
    y = y or st['season'] + 1; flags(s, st['full_last']); W = st['weights']; ids = set(ids); out = []; Q = QB(st['qb']); d = passers(y, local)
    d = d.merge(s[['game_id', 'slate']], on='game_id').sort_values(['slate', 'game_id']) if d is not None else pd.DataFrame(columns=['slate'])
    P = {k: priors(st, y, k, local) for k in SPEC}; slates = sorted(s.slate.unique())
    for n, sl in enumerate(slates):
        wk = s[(s.slate == sl) & s.game_id.isin(ids)]; box = {k: b for k, b in d[d.slate == sl].groupby(['game_id', 'team_id'])} if len(d) else {}
        if len(wk):
            past = s[s.date < sl]; R = {k: fit(past, sl, P[k], c['col'], c['hl'], c['lam']) for k, c in SPEC.items()}
            for r in wk.itertuples():
                e = {k: R[k].get(r.home_id, P[k].get(r.home_id, FCS)) - R[k].get(r.away_id, P[k].get(r.away_id, FCS)) + r.hfa for k in SPEC}
                def who(t):
                    l = Q.last.get(t); b = box.get((r.game_id, t))
                    if strict and b is not None:
                        return l if l in set(b.athlete_id.astype(str)) else str(b.loc[b.att.idxmax(), 'athlete_id'])
                    return (starters or {}).get(t) or l
                hq, aq = who(r.home_id), who(r.away_id)
                gh = 0. if strict and (r.game_id, r.home_id) not in box else Q.gap(r.home_id, hq); ga = 0. if strict and (r.game_id, r.away_id) not in box else Q.gap(r.away_id, aq)
                x = [e['mar'], e['mkt'], e['mix'], float(r.hf) - float(r.af), e['mkt'] * math.exp(-n / 3.), gh - ga]
                out.append(dict(game_id=r.game_id, x=x, margin=round(float(np.dot(W, x)), 2), live=round(float(e['live']), 2), line=r.line, final=r.margin,
                                home_id=r.home_id, away_id=r.away_id, home_qb=Q.name.get(hq, ''), away_qb=Q.name.get(aq, '')))
        for b in box.values():
            Q.add(b)
    return pd.DataFrame(out)


def team_ratings(st, s, y, local=None, starters=None, asof=None):
    """Same model as one number per team (home margin = home - away + home field), from every finished game in s."""
    asof = asof or max(pd.Timestamp.now(), s.date.max() + pd.Timedelta(hours=6)); full = flags(s, st['full_last']); fbs = full | set(st['full_last']); W = st['weights']
    P = {k: priors(st, y, k, local) for k in ('mar', 'mkt', 'mix')}; R = {k: fit(s, asof, P[k], SPEC[k]['col'], SPEC[k]['hl'], SPEC[k]['lam']) for k in P}
    Q = QB(st['qb']); d = passers(y, local); early = math.exp(-s.slate.nunique() / 3.)
    if d is not None:
        d = d.merge(s[['game_id', 'slate']], on='game_id').sort_values(['slate', 'game_id'])
        for _, b in d.groupby(['slate', 'game_id', 'team_id']):
            Q.add(b)
    out = {}
    for t in set(P['mar']) | set(R['mar']):
        v = {k: R[k].get(t, P[k].get(t, FCS)) for k in P}
        out[int(t)] = float(W[0] * v['mar'] + (W[1] + W[4] * early) * v['mkt'] + W[2] * v['mix'] + W[3] * (t in fbs) + W[5] * Q.gap(t, (starters or {}).get(t)))
    return out, sorted(set(int(t) for t in s[s.hf].home_id) | set(int(t) for t in s[s.af].away_id)), Q


if __name__ == '__main__':
    here = os.path.dirname(os.path.dirname(os.path.abspath(__file__))); st = json.load(open(os.path.join(here, 'data', 'watch', 'cfb_next_state.json')))
    local = sys.argv[1]; b = pd.read_csv(sys.argv[3]); y = st['season'] + 1
    s = season_games(y, {int(i): -l for i, l in zip(b.game_id, b.line) if l == l}, None, local)
    p = predict(st, s, set(s.game_id), local=local, strict=True).merge(b, on='game_id', suffixes=('', '_b')); d = abs(p.margin - p.bt); l = abs(p.live - p.bt_live)
    print('games', len(p), '| upgraded: biggest gap to the backtest', d.max().round(3), '| live rebuild:', l.max().round(3))
