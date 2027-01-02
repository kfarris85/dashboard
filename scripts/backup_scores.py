"""Backup scores (Jan 2 2027): official NHL and MLB scores, for when ESPN's feed doesn't answer.

    python3 -I scripts/backup_scores.py <repo_root> [--day YYYYMMDD --out FILE]

Run by Live Lines every 15 minutes -> data/backup_scores.json:
    {lg: {updated, src, days: {YYYYMMDD: [events]}}}
The events have ESPN's shape and ESPN's ids, so the three sites read them with the code they already have. ESPN's own
scoreboard (trimmed) is the frame: ids, colors, TV, start times. Status, clock and score come from the league:
    NHL  api-web.nhle.com   MLB  statsapi.mlb.com   (both free, no key)
If ESPN is down, the frame is the one saved last time (yesterday to two days ahead). If a league's own feed is down, its
games keep the last saved version and its old "updated" time. Nothing is ever blanked.
"""
import sys, os, json, datetime as dt, urllib.request

ROOT = sys.argv[1]; ARG = lambda k: sys.argv[sys.argv.index(k) + 1] if k in sys.argv else None
OUT = ARG("--out") or os.path.join(ROOT, "data", "backup_scores.json")
NOW = dt.datetime.now(dt.timezone.utc)
CT = NOW.astimezone(dt.timezone(dt.timedelta(hours=-6)))
DAYS = [ARG("--day")] if ARG("--day") else [f"{CT + dt.timedelta(days=k):%Y%m%d}" for k in range(-1, 3)]
LG = {"nhl": ("hockey/nhl", "NHL.com", (9, 10, 11, 12, 1, 2, 3, 4, 5, 6)), "mlb": ("baseball/mlb", "MLB.com", (2, 3, 4, 5, 6, 7, 8, 9, 10, 11))}
ABBR = {"nhl": {"TBL": "TB", "NJD": "NJ", "SJS": "SJ", "LAK": "LA"}, "mlb": {"AZ": "ARI", "CWS": "CHW"}}   # league code -> ESPN's
ORD = lambda n: f"{n}{'th' if 10 < n % 100 < 14 else {1: 'st', 2: 'nd', 3: 'rd'}.get(n % 10, 'th')}"

def get(url):
    req = urllib.request.Request(url, headers={"User-Agent": "Mozilla/5.0 (compatible; scoreboard-backup)"})
    with urllib.request.urlopen(req, timeout=10) as r: return json.load(r)

def slim(e):
    """An ESPN event with only the fields the sites read."""
    c = (e.get("competitions") or [{}])[0]; P = lambda o, ks: {k: o[k] for k in ks.split() if o.get(k) is not None}
    st = e.get("status") or c.get("status") or {}
    st = {**P(st, "clock displayClock period"), "type": P(st.get("type") or {}, "id name state completed description detail shortDetail")}
    cs = []
    for x in c.get("competitors") or []:
        cs.append({**P(x, "id homeAway winner score linescores hits errors curatedRank"), "records": (x.get("records") or [])[:1],
                   "team": P(x.get("team") or {}, "id location name abbreviation displayName shortDisplayName color alternateColor logo")})
    o = (c.get("odds") or [None])[0]
    comp = {**P(c, "id date timeValid neutralSite venue"), "competitors": cs, "status": st, "notes": [P(n, "headline") for n in c.get("notes") or []],
            "broadcasts": [P(b, "market names") for b in c.get("broadcasts") or []], "odds": [P(o, "details overUnder spread moneyline provider")] if o else []}
    return {**P(e, "id date name shortName season"), "status": st, "competitions": [comp]}

def nhl(day):
    for g in get(f"https://api-web.nhle.com/v1/score/{day[:4]}-{day[4:6]}-{day[6:]}").get("games") or []:
        if g.get("gameDate") and g["gameDate"].replace("-", "") != day: continue
        s, pd = g.get("gameState"), g.get("periodDescriptor") or {}; n, t = pd.get("number") or g.get("period") or 0, pd.get("periodType"); ck = g.get("clock") or {}
        r = dict(away=g["awayTeam"]["abbrev"], home=g["homeTeam"]["abbrev"], at=g["startTimeUTC"], sc=[g["awayTeam"].get("score"), g["homeTeam"].get("score")],
                 state=None if g.get("gameScheduleState") not in (None, "OK") else {"FUT": "pre", "PRE": "pre", "LIVE": "in", "CRIT": "in", "FINAL": "post", "OFF": "post"}.get(s), period=n, clock=ck.get("timeRemaining") or "")
        nm = "SO" if t == "SO" else ("OT" if n == 4 else f"{n - 3}OT") if t == "OT" else ORD(n) if n else ""
        r["detail"] = ("Final" + (f"/{nm}" if t in ("OT", "SO") else "")) if r["state"] == "post" else "Shootout" if nm == "SO" else f"End of {nm}" if ck.get("inIntermission") else f"{r['clock']} - {nm}"
        gl = g.get("goals") or []; r["ls"] = None
        if r["state"] != "pre" and n and t != "SO":
            r["ls"] = [[sum(1 for x in gl if x.get("period") == k + 1 and x.get("teamAbbrev") == a) for k in range(n)] for a in (r["away"], r["home"])]
            if [sum(x) for x in r["ls"]] != r["sc"]: r["ls"] = None
        yield r

def mlb(day):
    for d in get(f"https://statsapi.mlb.com/api/v1/schedule?sportId=1&date={day[:4]}-{day[4:6]}-{day[6:]}&hydrate=linescore,team").get("dates") or []:
        for g in d["games"]:
            T, L, s = g["teams"], g.get("linescore") or {}, g["status"]; n = L.get("currentInning") or 0
            off = s.get("detailedState", "").split(":")[0] in ("Postponed", "Cancelled", "Suspended")
            r = dict(away=T["away"]["team"]["abbreviation"], home=T["home"]["team"]["abbreviation"], at=g["gameDate"], sc=[T["away"].get("score"), T["home"].get("score")],
                     state=None if off else {"Preview": "pre", "Live": "in", "Final": "post"}.get(s.get("abstractGameState")), period=n, clock="0:00")
            if r["state"] == "in" and not n: r["state"] = "pre"     # warming up
            half = {"Middle": "Mid", "Bottom": "Bot"}.get(L.get("inningState"), L.get("inningState") or "")
            r["detail"] = ("Final" + (f"/{n}" if n and n != (L.get("scheduledInnings") or 9) else "")) if r["state"] == "post" else f"{half} {ORD(n)}".strip()
            I = L.get("innings") or []; r["ls"] = [[(i.get(w) or {}).get("runs") for i in I] for w in ("away", "home")] if I else None
            r["he"] = [[(L.get("teams") or {}).get(w, {}).get(k) for k in ("hits", "errors")] for w in ("away", "home")]
            yield r

def lay(e, r):
    """Put the league's own status and score on an ESPN event."""
    c = e["competitions"][0]; side = {x.get("homeAway"): x for x in c["competitors"]}
    if r["state"] == "pre" or not r["state"] or None in r["sc"]: return
    post = r["state"] == "post"
    st = dict(displayClock="0:00" if post else r["clock"], period=r["period"], type=dict(id="3" if post else "2", name="STATUS_FINAL" if post else "STATUS_IN_PROGRESS",
              state=r["state"], completed=post, description="Final" if post else "In Progress", detail=r["detail"], shortDetail=r["detail"]))
    e["status"] = c["status"] = st
    for i, w in enumerate(("away", "home")):
        x = side[w]; x["score"] = str(r["sc"][i])
        x["winner"] = post and r["sc"][i] > r["sc"][1 - i]
        if r["ls"]: x["linescores"] = [{"value": v, "displayValue": str(v), "period": k + 1} for k, v in enumerate(r["ls"][i]) if v is not None]
        else: x.pop("linescores", None)
        if r.get("he"): x["hits"], x["errors"] = r["he"][i]

def run():
    try: old = json.load(open(OUT, encoding="utf-8"))
    except Exception: old = {}
    out = {}
    for lg, (path, src, months) in LG.items():
        if int(DAYS[0][4:6]) not in months and int(DAYS[-1][4:6]) not in months: continue
        was = old.get(lg) or {}; days, ok = {}, 0
        for d in DAYS:
            had = (was.get("days") or {}).get(d); ev = had or []
            try:
                j = get(f"https://site.api.espn.com/apis/site/v2/sports/{path}/scoreboard?dates={d}")
                if isinstance(j.get("events"), list): ev = [slim(e) for e in j["events"]]
            except Exception as ex: print(f"backup {lg} {d}: ESPN didn't answer, using the saved games ({str(ex)[:80]})")
            try: G = list({"nhl": nhl, "mlb": mlb}[lg](d)); ok += 1
            except Exception as ex:
                print(f"::warning::backup {lg} {d}: {src} didn't answer ({str(ex)[:80]})"); days[d] = had if had is not None else ev; continue
            left, n = list(G), 0
            for e in sorted(ev, key=lambda e: e["date"]):
                ab = {x.get("homeAway"): (x.get("team") or {}).get("abbreviation") for x in e["competitions"][0]["competitors"]}
                f = lambda t: ABBR[lg].get(t, t); T = lambda s: dt.datetime.fromisoformat(s.replace("Z", "+00:00"))
                m = sorted((r for r in left if f(r["away"]) == ab.get("away") and f(r["home"]) == ab.get("home")), key=lambda r: abs(T(r["at"]) - T(e["date"])))
                if m: lay(e, m[0]); left.remove(m[0]); n += 1     # a doubleheader: each game to the nearest start
            days[d] = ev
            print(f"backup {lg} {d}: {n} of {len(ev)} ESPN games matched to {src}" + (f"; no ESPN game for {[(r['away'], r['home']) for r in left]}" if left else ""))
        out[lg] = dict(updated=NOW.isoformat(timespec="seconds") if ok == len(DAYS) else was.get("updated") or "", src=src, days=days)
    tmp = OUT + ".tmp"; json.dump(out, open(tmp, "w", encoding="utf-8"), separators=(",", ":"), ensure_ascii=False); os.replace(tmp, OUT)

run()
