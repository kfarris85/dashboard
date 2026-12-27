"""NFL standings with the league's real tiebreakers (Dec 27 2026). Used by season_sim.py.

    python3 scripts/nfl_tiebreak.py <games.csv>    checks it against every real playoff field since 2002

Division: head to head, division record, common games, conference record, strength of victory, strength of schedule.
Wild card and seeding: only the best tied team of each division goes on; head to head (three or more teams: only a
sweep counts), conference record, common games (four or more), strength of victory, strength of schedule.
When a step drops a team, the ones left start over at the top. Not modelled: the points-based steps after that and
the coin toss, which are a random pick here.
numba makes 100,000 seasons take seconds; without it the same code runs, only slowly.
"""
import sys
import numpy as np
try:
    from numba import njit
    FAST = True
except Exception:
    FAST = False
    def njit(*a, **k): return a[0] if a and callable(a[0]) else (lambda f: f)

EPS = 1e-9

@njit(cache=False)
def _keep(S, n, v):
    """keep the teams tied for the best value; -1 = the step can't be used"""
    b = -1.0
    for i in range(n):
        if v[i] > b: b = v[i]
    m = 0
    for i in range(n):
        if v[i] > b - EPS: S[m] = S[i]; m += 1
    return m

@njit(cache=False)
def _best(S, n, divmode, pct, P, W, div, conf, sov, sos, tmp, com):
    """the winner among S[:n], all level on record. P = games played, W = wins (tie = half) of team i over team j"""
    T = P.shape[0]
    while n > 1:
        start = n
        for step in range(6):
            if step == 0:                                   # head to head
                if divmode or n == 2:
                    ok = True
                    for i in range(n):
                        g = 0.0; w = 0.0
                        for j in range(n): g += P[S[i], S[j]]; w += W[S[i], S[j]]
                        if g == 0: ok = False
                        else: tmp[i] = w / g
                    if not ok: continue
                else:                                       # three or more: a sweep wins it, being swept loses it
                    for i in range(n):
                        a = True; z = True
                        for j in range(n):
                            if i == j: continue
                            g = P[S[i], S[j]]; w = W[S[i], S[j]]
                            if g == 0 or w < g - EPS: a = False
                            if g == 0 or w > EPS: z = False
                        tmp[i] = 1.0 if a else (0.0 if z else 0.5)
            elif (step == 1 and divmode) or (step == 3 and divmode) or (step == 1 and not divmode):   # division, then conference record
                same = div if (step == 1 and divmode) else conf
                for i in range(n):
                    g = 0.0; w = 0.0
                    for j in range(T):
                        if same[j] == same[S[i]]: g += P[S[i], j]; w += W[S[i], j]
                    tmp[i] = w / g if g > 0 else 0.0
            elif step == 2:                                 # common games
                for j in range(T):
                    com[j] = True
                    for i in range(n):
                        if P[S[i], j] == 0: com[j] = False
                ok = True
                for i in range(n):
                    g = 0.0; w = 0.0
                    for j in range(T):
                        if com[j]: g += P[S[i], j]; w += W[S[i], j]
                    if g < (1 if divmode else 4): ok = False
                    else: tmp[i] = w / g
                if not ok: continue
            elif step == 3: continue
            else:
                src = sov if step == 4 else sos
                for i in range(n): tmp[i] = src[S[i]]
            n = _keep(S, n, tmp)
            if n < start: break
        if n == start:
            k = np.random.randint(0, n); S[0] = S[k]; n = 1
    return S[0]

@njit(cache=False)
def seeds(home, away, res, div, conf, nwc, seed):
    """res[k, g] = 1 home win, 0 away win, .5 tie. Returns the seeds of both conferences: [k, conference, seed] = team"""
    np.random.seed(seed)
    N, G = res.shape; T = len(div)
    out = np.zeros((N, 2, 4 + nwc), np.int8)
    P = np.zeros((T, T)); gp = np.zeros(T)
    for g in range(G):
        P[home[g], away[g]] += 1; P[away[g], home[g]] += 1; gp[home[g]] += 1; gp[away[g]] += 1
    W = np.zeros((T, T)); pct = np.zeros(T); sov = np.zeros(T); sos = np.zeros(T); tmp = np.zeros(T); com = np.zeros(T, np.bool_)
    S = np.zeros(T, np.int64); H = np.zeros(4, np.int64); D = np.zeros(4, np.int64); used = np.zeros(T, np.bool_)
    for k in range(N):
        W[:] = 0
        for g in range(G):
            W[home[g], away[g]] += res[k, g]; W[away[g], home[g]] += 1 - res[k, g]
        w = np.zeros(T)
        for i in range(T):
            for j in range(T): w[i] += W[i, j]
            pct[i] = w[i] / gp[i]
        for i in range(T):                                  # strength of victory / schedule: combined record of beaten / all opponents
            a = 0.0; b = 0.0; c = 0.0; d = 0.0
            for j in range(T):
                if P[i, j] == 0: continue
                a += W[i, j] * w[j]; b += W[i, j] * gp[j]; c += P[i, j] * w[j]; d += P[i, j] * gp[j]
            sov[i] = a / b if b > 0 else 0.0; sos[i] = c / d
        used[:] = False
        for c in range(2):
            for d in range(4):                              # division winners
                b = -1.0; n = 0
                for i in range(T):
                    if div[i] == c * 4 + d and pct[i] > b: b = pct[i]
                for i in range(T):
                    if div[i] == c * 4 + d and pct[i] > b - EPS: S[n] = i; n += 1
                D[d] = _best(S, n, True, pct, P, W, div, conf, sov, sos, tmp, com); used[D[d]] = True
            for s in range(4):                              # seeds 1 to 4
                b = -1.0; n = 0
                for d in range(4):
                    if D[d] >= 0 and pct[D[d]] > b: b = pct[D[d]]
                for d in range(4):
                    if D[d] >= 0 and pct[D[d]] > b - EPS: S[n] = D[d]; n += 1
                t = _best(S, n, False, pct, P, W, div, conf, sov, sos, tmp, com); out[k, c, s] = t
                for d in range(4):
                    if D[d] == t: D[d] = -1
            for s in range(4, 4 + nwc):                     # wild cards
                b = -1.0; m = 0
                for i in range(T):
                    if conf[i] == c and not used[i] and pct[i] > b: b = pct[i]
                for d in range(4):
                    n = 0
                    for i in range(T):
                        if div[i] == c * 4 + d and not used[i] and pct[i] > b - EPS: S[n] = i; n += 1
                    if n: H[m] = _best(S, n, True, pct, P, W, div, conf, sov, sos, tmp, com); m += 1
                for i in range(m): S[i] = H[i]
                t = _best(S, m, False, pct, P, W, div, conf, sov, sos, tmp, com); out[k, c, s] = t; used[t] = True
    return out

@njit(cache=False)
def playoffs(sd, rat, hfa, sigma, known, seed):
    """plays the bracket for every season in sd (7 seeds a conference). known[a, b] = 1 when team a really beat team b in
    this year's playoffs. Returns the last round each team reached: 1 wild card, 2 divisional (byes start here),
    3 conference title game, 4 Super Bowl, 5 won it; 0 = missed the playoffs"""
    np.random.seed(seed)
    N = len(sd); T = len(rat); out = np.zeros((N, T), np.int8); r = np.zeros(7, np.int64); fin = np.zeros(2, np.int64)
    def win(h, a, edge):                                    # True when the home team goes through
        if known[h, a]: return True
        if known[a, h]: return False
        return rat[h] - rat[a] + edge + sigma * np.random.normal() > 0
    for k in range(N):
        for c in range(2):
            q = sd[k, c]
            for i in range(7): out[k, q[i]] = 1
            alive = [0]                                     # seeds still in, best first
            for i in (1, 2, 3): alive.append(i if win(q[i], q[7 - i], hfa) else 7 - i)
            alive.sort()
            for i in alive: out[k, q[i]] = 2
            x = alive[0] if win(q[alive[0]], q[alive[3]], hfa) else alive[3]     # best seed left hosts the worst
            y = alive[1] if win(q[alive[1]], q[alive[2]], hfa) else alive[2]
            out[k, q[x]] = 3; out[k, q[y]] = 3
            h, a = min(x, y), max(x, y)
            fin[c] = q[h] if win(q[h], q[a], hfa) else q[a]; out[k, fin[c]] = 4
        out[k, fin[0] if win(fin[0], fin[1], 0.0) else fin[1]] = 5
    return out

def known_results(post, ix):
    """post = this season's playoff games that are final"""
    K = np.zeros((len(ix), len(ix)), np.bool_)
    for h, a, x, y in zip(post.home_team, post.away_team, post.home_score, post.away_score):
        w, l = (h, a) if x > y else (a, h); K[ix[w], ix[l]] = True
    return K

def check(path):
    import pandas as pd
    from season_sim import NFL_DIV
    g = pd.read_csv(path); old = {"OAK": "LV", "SD": "LAC", "STL": "LA"}
    for c in ("home_team", "away_team"): g[c] = g[c].replace(old)
    dn = list(NFL_DIV); T = sorted(t for x in NFL_DIV.values() for t in x.split()); ix = {t: i for i, t in enumerate(T)}
    div = np.array([next(i for i, d in enumerate(dn) if t in NFL_DIV[d].split()) for t in T]); bad = 0; n = 0
    for y in range(2002, int(g.season.max()) + 1):
        r = g[(g.season == y) & (g.game_type == "REG") & g.home_score.notna()]; w = g[(g.season == y) & (g.game_type == "WC") & g.home_score.notna()]
        dv = g[(g.season == y) & (g.game_type == "DIV")]
        nwc = 3 if y >= 2020 else 2
        if len(w) != 2 * nwc or (r.home_score.count() < 256): continue
        d = (r.home_score - r.away_score).values
        s = seeds(np.array([ix[t] for t in r.home_team]), np.array([ix[t] for t in r.away_team]), np.where(d > 0, 1., np.where(d < 0, 0., .5))[None, :], div, div // 4, nwc, 1)[0]
        for c in (0, 1):
            L = [T[i] for i in s[c]]; k = 4 + nwc; bye = 1 if nwc == 3 else 2
            mine = {(L[a], L[k - 1 - (a - bye)]) for a in range(bye, 4)}              # home seed against road seed
            real = {(h, a) for h, a in zip(w.home_team, w.away_team) if div[ix[h]] // 4 == c}
            byes = {t for t in list(dv.home_team) + list(dv.away_team) if div[ix[t]] // 4 == c} - {t for p in real for t in p}
            n += 1
            if mine != real or set(L[:bye]) != byes: bad += 1; print(y, "AFC" if c == 0 else "NFC", "mine", L, "| real", real, "bye", byes)
        if nwc == 3 and len(dv) == 4:                      # real playoff results fed in: every round has to come out as it did
            post = g[(g.season == y) & g.game_type.isin(["WC", "DIV", "CON", "SB"]) & g.home_score.notna()]
            r5 = playoffs(s[None], np.zeros(32), 0., 1., known_results(post, ix), 1)[0]; sb = post[post.game_type == "SB"]
            if len(sb):
                x = sb.iloc[0]; champ = x.home_team if x.home_score > x.away_score else x.away_team
                ok = T[int(np.argmax(r5))] == champ and all({T[i] for i in np.flatnonzero(r5 >= q)} >= set(post[post.game_type == gt].home_team) | set(post[post.game_type == gt].away_team) for q, gt in ((2, "DIV"), (3, "CON"), (4, "SB")))
                print(y, "champion", champ, "every round matches" if ok else "MISMATCH"); bad += not ok
    print(f"{n - bad} of {n} real conference brackets match"); return bad

if __name__ == "__main__":
    import os; sys.path.insert(0, os.path.dirname(os.path.abspath(__file__))); sys.argv, p = ["x", "."], sys.argv[1]
    sys.exit(1 if check(p) else 0)
