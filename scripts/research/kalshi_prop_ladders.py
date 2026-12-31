"""Kalshi player props, every rung of the ladder, joined to the player's final stat (Dec 30, 2026).

    python3 -I scripts/research/kalshi_prop_ladders.py <streak-board clone> <out.pkl> [min lead] [max lead]

Reads the git history of data/kalshi.json (full clone needed) and data/mlog/*.json. Keeps the last save between
min and max minutes before the start (default 15 to 180). ya / na = yes / no ask in cents before any fee, lead =
minutes before the start, v = final stat; over wins when v > line. Only players who played and were graded.
The saved odds carry a fee: Kalshi's rounded-up taker fee until the evening of Dec 23, 2026, 2 cents after. It is
taken back out here and checked against the saved midpoint. stat() is per contract, z counted by game.
"""
import json, glob, subprocess, sys, re, unicodedata, datetime as D, pickle, math, collections as C
from zoneinfo import ZoneInfo

ET = ZoneInfo("America/New_York")
MON = {m: i + 1 for i, m in enumerate("JAN FEB MAR APR MAY JUN JUL AUG SEP OCT NOV DEC".split())}
EV = re.compile(r"-(\d\d)([A-Z]{3})(\d\d)")
FEE_CHANGE = D.datetime(2026, 12, 24, 2, 6, tzinfo=D.timezone.utc)
iso = lambda s: D.datetime.fromisoformat(s.replace("Z", "+00:00"))

def norm(s):
    s = unicodedata.normalize("NFD", str(s or "")).encode("ascii", "ignore").decode().lower()
    return re.sub(r"[^a-z]", "", re.sub(r"\b(jr|sr|ii|iii|iv)\b\.?", "", s))

def american(q): return -round(100 * q / (1 - q)) if q >= .5 else round(100 * (1 - q) / q)
def inverse(fee):
    m = C.defaultdict(list)
    for c in range(1, 100): m[american(min(.99, c / 100 + fee(c / 100)))].append(c)
    return m
INV = [inverse(lambda p: math.ceil(7 * p * (1 - p)) / 100), inverse(lambda p: .02)]

def asks(r):
    if r["over"] is None or r["under"] is None: return None
    for m in (INV if r["u"] < FEE_CHANGE else INV[::-1]):
        for a in m.get(r["over"], []):
            for b in m.get(r["under"], []):
                if abs((a + 100 - b) / 200 - r["p"]) < .0011: return a, b
    return None

def load(repo, lo=15, hi=180):
    want, got, seen = {}, {}, set()
    for f in glob.glob(repo + "/data/mlog/2*.json"):
        for r in json.load(open(f))["rows"]:
            if r.get("v") is None or r.get("o") not in (0, 1): continue
            t = iso(r["t"])
            want.setdefault((r["lg"], norm(r["name"]) + "|" + r["mk"], t.astimezone(ET).date()),
                            dict(t=t, v=r["v"], gid=r["gid"], pid=r["pid"], lg=r["lg"], mk=r["mk"]))
    git = lambda *a: subprocess.run(["git", "-C", repo, *a], capture_output=True).stdout
    for h in git("log", "--format=%h", "--", "data/kalshi.json").decode().split():
        try: j = json.loads(git("show", h + ":data/kalshi.json"))
        except Exception: continue
        if not j.get("updated") or j["updated"] in seen: continue
        seen.add(j["updated"]); u = iso(j["updated"])
        for pk, p in j["props"].items():
            for x in p["rungs"]:
                m = EV.search(x.get("event") or "")
                if not m: continue
                k = (p["lg"], pk, D.date(2000 + int(m[1]), MON[m[2]], int(m[3]))); w = want.get(k)
                if not w: continue
                lead = (w["t"] - u).total_seconds() / 60; g = got.get(k + (x["line"],))
                if lo <= lead <= hi and (not g or lead < g["lead"]):
                    got[k + (x["line"],)] = dict(w, date=k[2], line=x["line"], lead=lead, u=u, over=x["over"], under=x["under"], p=x["p"])
    out = []
    for r in got.values():
        a = asks(r)
        if a: r["ya"], r["na"] = a; r["spr"] = sum(a) - 100; out.append(r)
    return out

kalshi_fee = lambda p: .07 * p * (1 - p)
def stat(bets, fee=kalshi_fee):
    """bets: (game id, price 0-1, won 0/1). Returns count, wins, return on money staked in %, z by game."""
    g, cost = C.defaultdict(float), 0
    for gid, p, w in bets: q = p + fee(p); g[gid] += w - q; cost += q
    n, t = len(g), sum(g.values())
    v = sum((x - t / n) ** 2 for x in g.values()) * n / max(n - 1, 1)
    return len(bets), sum(b[2] for b in bets), 100 * t / cost, t / math.sqrt(v) if v else 0

if __name__ == "__main__":
    rows = load(sys.argv[1], *map(int, sys.argv[3:5]))
    pickle.dump(rows, open(sys.argv[2], "wb"))
    print(len(rows), "contracts,", len({r["gid"] for r in rows}), "games")
