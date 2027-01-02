"""Nightly page test (workflow "Page Test"): opens the live Game Center, Streak Board and War Room in a headless browser,
clicks through the main views, and fails (emails the owner) on any JavaScript error, an empty view that should have
games, or a data file that has gone stale.

    python3 scripts/page_test.py [dashboard_url] [streak_board_url] [war_room_url]

ESPN blocks browser requests from GitHub's servers, so ESPN calls are fetched here and handed to the page
(same as the Streak Board's track_snapshot.py). Prints one line per check; exit 1 if any check failed.
"""
import re, sys, csv, io, json, time, urllib.request, urllib.error, datetime as dt
from playwright.sync_api import sync_playwright

GC = sys.argv[1] if len(sys.argv) > 1 else "https://kfarris85.github.io/dashboard/"
SB = sys.argv[2] if len(sys.argv) > 2 else "https://kfarris85.github.io/streak-board/"
WR = sys.argv[3] if len(sys.argv) > 3 else "https://kfarris85.github.io/war-room/"
NOW = dt.datetime.now(dt.timezone.utc)
fails, notes = [], []


def check(ok, msg):
    print(("ok   " if ok else "FAIL ") + msg, flush=True)
    if not ok:
        fails.append(msg)


def get(url):
    req = urllib.request.Request(url, headers={"User-Agent": "Mozilla/5.0 (page test)"})
    return urllib.request.urlopen(req, timeout=30).read()


def espn(route):
    try:
        body, st = get(route.request.url), 200
    except Exception as e:
        body, st = str(e).encode(), getattr(e, "code", 502)
    route.fulfill(status=st, body=body, headers={"access-control-allow-origin": "*", "content-type": "application/json"})


def ntfy(route):   # never post to the live Multiview topic from a test browser (it would replace the widget's game list)
    route.fulfill(status=200, body="{}", headers={"access-control-allow-origin": "*", "content-type": "application/json"})


def age_h(iso):
    try:
        t = dt.datetime.fromisoformat(str(iso).replace("Z", "+00:00"))
        if t.tzinfo is None:
            t = t.replace(tzinfo=dt.timezone.utc)
        return (NOW - t).total_seconds() / 3600
    except Exception:
        return None


# ---- 1. data files are fresh (hours) ----
GCD, SBD = GC.split("?")[0].rsplit("/", 1)[0] + "/data/", SB.split("?")[0].rsplit("/", 1)[0] + "/data/"   # works for .../dashboard/ and .../dashboard/next.html
FRESH = [("picks.json", "updated", 30), ("model_eval.json", "updated", 48), ("lines.json", "updated", 3),
         ("ufc.json", "updated", 30), ("history.json", "updated", 30)]
for f, key, hrs in FRESH:
    try:
        d = json.loads(get(GCD + f + "?t=" + str(int(time.time()))))
        a = age_h(d.get(key))
        check(a is not None and a <= hrs, f"data/{f} updated {('%.1f h ago' % a) if a is not None else 'unknown'} (limit {hrs} h)")
    except Exception as e:
        check(False, f"data/{f} could not be read: {e}")

# ---- 1b. data checks (Dec 12 2026 stats review): the page can render fine on bad numbers ----
def jget(url):
    return json.loads(get(url + ("&" if "?" in url else "?") + "t=" + str(int(time.time()))))


try:   # job status file: written every 15 min by Live Lines; stale = the Clock or Live Lines is down
    a = age_h(jget(GCD + "gh_status.json").get("updated"))
    check(a is not None and a <= 1, f"data/gh_status.json updated {('%.1f h ago' % a) if a is not None else 'unknown'} (limit 1 h)")
except Exception as e:
    check(False, f"data/gh_status.json could not be read: {e}")
try:   # every pick has a usable win % (0-100) and today's slate isn't empty in a league that's in season
    P = jget(GCD + "picks.json").get("leagues") or {}
    bad = [(lg, g.get("away"), g.get("home")) for lg, v in P.items() for g in (v or {}).get("games") or []
           if not isinstance(g.get("win"), (int, float)) or not 0 <= g["win"] <= 100
           or (g.get("vegas") not in (None, "") and not 0 <= float(g["vegas"]) <= 100)]
    check(not bad, f"picks.json win/vegas % all in 0-100" + (f" - {len(bad)} bad, e.g. {bad[0]}" if bad else ""))
except Exception as e:
    check(False, f"picks.json could not be checked: {e}")
try:   # situations scan: rows present, z and records consistent
    J = jget(GCD + "situations.json")
    rows = (J.get("rows") or []) + (J.get("opener_live") or [])
    odd = [r.get("id") for r in rows if not (0 <= r.get("w", -1) <= r.get("n", -1)) or (r.get("n") and r.get("z") is None)]
    check(bool(J.get("rows")) and not odd, f"situations.json: {len(J.get('rows') or [])} rows" + (f", {len(odd)} inconsistent ({odd[:3]})" if odd else ""))
except Exception as e:
    check(False, f"situations.json could not be checked: {e}")
try:   # Streak Board export runs every 2 h from 7:20 AM to 11:20 PM CT
    ct_hour = (NOW - dt.timedelta(hours=6)).hour
    a = age_h(jget(SBD + "top_props.json").get("updated"))
    check(a is not None and a <= (3 if 8 <= ct_hour <= 23 else 10), f"Streak Board top_props.json updated {('%.1f h ago' % a) if a is not None else 'unknown'}")
    T = jget(SBD + "track.json").get("picks") or []
    late = [p for p in T if not p.get("res") and age_h(p.get("t")) is not None and age_h(p["t"]) > 96]
    check(len(T) > 0 and not late, f"Streak Board track.json: {len(T)} picks" + (f", {len(late)} ungraded 4+ days after the game" if late else ""))
except Exception as e:
    check(False, f"Streak Board data could not be checked: {e}")

try:   # Dec 15 2026: index.html loads app.css/app.js with ?v=BUILD; a forgotten bump would serve old code for a while
    page = get(GC.split("?")[0] + ("&" if "?" in GC else "?") + "t=" + str(int(time.time())))
    page = page.decode("utf-8", "replace") if isinstance(page, bytes) else page
    b = re.search(r"const BUILD='([^']+)'", page); vs = set(re.findall(r'(?:app\.css|app\.js)\?v=([^"\']+)', page))
    if b and vs:
        check(vs == {b.group(1)}, f"index.html asset versions match BUILD {b.group(1)}" + ("" if vs == {b.group(1)} else f" (found {sorted(vs)})"))
except Exception as e:
    check(False, f"index.html could not be checked: {e}")

# ---- 2. pages ----
def in_season(lg):
    m = NOW.month
    return {"nfl": m in (9, 10, 11, 12, 1, 2), "cfb": m in (8, 9, 10, 11, 12, 1), "nba": m in (10, 11, 12, 1, 2, 3, 4, 5, 6),
            "cbb": m in (11, 12, 1, 2, 3, 4), "nhl": m in (10, 11, 12, 1, 2, 3, 4, 5, 6), "mlb": m in (3, 4, 5, 6, 7, 8, 9, 10), "cbase": m in (2, 3, 4, 5, 6),
            "epl": m in (8, 9, 10, 11, 12, 1, 2, 3, 4, 5), "mls": m in (2, 3, 4, 5, 6, 7, 8, 9, 10, 11)}[lg]


ESPN = {"nba": ("basketball/nba", ""), "cbb": ("basketball/mens-college-basketball", "groups=50&limit=400&"),
        "nfl": ("football/nfl", None), "cfb": ("football/college-football", None), "nhl": ("hockey/nhl", ""), "mlb": ("baseball/mlb", ""), "cbase": ("baseball/college-baseball", "limit=400&"),
        "epl": ("soccer/eng.1", ""), "mls": ("soccer/usa.1", "")}


def espn_games(lg):
    """How many games ESPN lists for the view the page opens on (today, or this week); None if ESPN can't be reached."""
    path, q = ESPN[lg]
    today = (NOW - dt.timedelta(hours=6)).strftime("%Y%m%d")   # Central date
    url = f"https://site.api.espn.com/apis/site/v2/sports/{path}/scoreboard" + ("?" + (q or "") + "dates=" + today if q is not None else "")
    try:
        evs = json.loads(get(url)).get("events", [])
        if lg == "mlb":   # spring training and the All-Star Game get no picks
            evs = [e for e in evs if (e.get("season") or {}).get("type") != 1 and not {c["team"].get("abbreviation") for c in e["competitions"][0]["competitors"]} & {"AL", "NL"}]
        if lg == "cbb":   # Dec 27 2026: the page leaves out games against non-D1 schools, so don't count them here either
            d1 = {str(t) for t in jget(GCD + "cbb_d1.json").get("teams") or []}
            if len(d1) > 300:
                evs = [e for e in evs if all(str(c["team"]["id"]) in d1 for c in e["competitions"][0]["competitors"])]
        return len(evs)
    except Exception:
        return None


# Dec 18 2026 (weakness review #5): check that the numbers make sense, not just that pages open.
# Each problem the owner found first (CFB scores missing, a stale CFP field) now has a check.
try:
    P = jget(GCD + "picks.json").get("leagues") or {}
    TEAM = ("nfl", "cfb", "nba", "cbb", "nhl", "epl", "mls", "cbase", "mlb")
    noproj = [(lg, g.get("away"), g.get("home")) for lg in TEAM for g in (P.get(lg) or {}).get("games") or []
              if not (isinstance(g.get("proj"), list) and len(g["proj"]) == 2 and all(isinstance(x, (int, float)) and x >= 0 for x in g["proj"]))]
    check(not noproj, "every team-sport pick has a projected score" + (f" - {len(noproj)} missing, e.g. {noproj[0]}" if noproj else ""))
    flip = [(lg, g.get("away"), g.get("home"), g.get("pick"), g.get("proj")) for lg in ("nfl", "cfb", "nba", "cbb") for g in (P.get(lg) or {}).get("games") or []
            if isinstance(g.get("proj"), list) and len(g["proj"]) == 2 and g.get("pick") in (g.get("away"), g.get("home"))
            and not g.get("followed")        # pick moved to the Vegas favorite (Dec 24 2026); the score is still the model's
            and g["proj"][0] != g["proj"][1]   # a dead-even projection (Gonzaga 76.8-76.8 at Michigan St, Dec 19) is a coin flip, not a flip
            and ((g["pick"] == g["home"]) != (g["proj"][1] > g["proj"][0]))]
    check(not flip, "projected scores agree with the picked winner" + (f" - {len(flip)} flipped, e.g. {flip[0]}" if flip else ""))
    far = [(lg, g.get("away"), g.get("home"), g.get("win"), g.get("vegas")) for lg, v in P.items() for g in (v or {}).get("games") or []
           if isinstance(g.get("win"), (int, float)) and g.get("vegas") not in (None, "") and abs(g["win"] - float(g["vegas"])) > 30]
    check(len(far) <= 2, "model win % within 30 pts of the market (more usually means a side or data mix-up)" + (f" - {len(far)} far apart, e.g. {far[0]}" if far else ""))
    # freshness: daily models must have picks for today (Central) once their run is done; weekly ones within their cycle
    ct = NOW - dt.timedelta(hours=6); today = ct.strftime("%Y-%m-%d")
    DAILY = {"nba": 17, "cbb": 12, "nhl": 16, "cbase": 11, "mlb": 12}          # CT hour after which today's picks should be up
    for lg, hr in DAILY.items():
        if not in_season(lg) or ct.hour < hr: continue
        n_espn = espn_games(lg)
        if not n_espn: continue
        have = [g for g in (P.get(lg) or {}).get("games") or [] if str(g.get("date"))[:10] == today and not g.get("early")]
        check(len(have) > 0, f"{lg.upper()} has picks for today ({len(have)} picks, ESPN lists {n_espn} games)")
    for lg, days in (("nfl", 5), ("cfb", 8)):
        if not in_season(lg): continue
        G = (P.get(lg) or {}).get("games") or []
        nxt = [g for g in G if str(g.get("date"))[:10] >= today]
        sh = (P.get(lg) or {}).get("sheet", "")
        check(bool(nxt) or not G, f"{lg.upper()} picks cover upcoming games ({len(nxt)} upcoming, sheet: {sh[:40]})")
except Exception as e:
    check(False, f"pick sanity checks failed to run: {e}")
try:   # Jan 1 2027 audit: ESPN moved its moneylines, and soccer picks ran for two weeks with no Vegas % on any of them
    for lg, G in ((lg, [g for g in (b or {}).get("games") or [] if g.get("pick") and today <= str(g.get("date"))[:10] <= str(NOW.date() + dt.timedelta(days=2))[:10]]) for lg, b in P.items()):
        if len(G) >= 4 and lg != "ufc":
            n = sum(g.get("vegas") is not None for g in G); check(n >= .4 * len(G), f"{lg.upper()} picks have a Vegas % ({n} of {len(G)})")
    C = jget(GCD + "cfp_bracket.json"); dead = [t["team"] for t in C.get("teams") or [] if not t["bye"] and t["qf"] == 0]
    if NOW.month == 1 and NOW.day >= 2: check(len(dead) == 4 and C.get("played", 0) >= 4, f"CFP odds know who is out ({', '.join(dead) or 'nobody'})")
except Exception as e:
    check(False, f"Vegas % and CFP odds could not be checked: {e}")
try:   # Jan 1 2027: the NBA odds counted the Cup final and ran a day behind
    N = jget(GCD + "season_sim.json")["nba"]; K = jget(GCD + "nba_ranks.json")["teams"]; tot = N["gamesLeft"] + sum(t["w"] for t in N["teams"])
    off = [t["team"] for t in N["teams"] if t["team"] in K and abs(t["w"] + t["l"] - K[t["team"]]["w"] - K[t["team"]]["l"]) > 1]
    check(tot <= 1230 and not off, f"NBA season odds use the official records ({tot} games" + (f"; off: {', '.join(off)}" if off else "") + ")")
except Exception as e:
    check(False, f"NBA season odds could not be checked: {e}")
try:   # CFP: after Selection Day the bracket must be the official field, not the model's projection
    C = jget(GCD + "cfp_bracket.json")
    sel = (NOW.month == 12 and NOW.day >= 8) or NOW.month == 1
    if sel:
        check(not C.get("projected") and len(C.get("teams") or []) == 12, "CFP bracket uses the official 12-team field" + (" - still the projected field" if C.get("projected") else ""))
except Exception as e:
    check(False, f"cfp_bracket.json could not be checked: {e}")

try:   # Jan 1 2027 audit: saved grades against today's official finals (late corrections, swapped sides), and every saved result in the history
    import csv, io, re
    H = {r["key"]: r for r in jget(GCD + "history.json").get("rows") or []}; off, lost, seen = [], [], 0
    for lg, K, q in (("nba", "NBA", ""), ("cbb", "NCAAB", "groups=50&limit=500&"), ("nhl", "NHL", "")):
        if not in_season(lg): continue
        sport = {"nba": "basketball/nba", "cbb": "basketball/mens-college-basketball", "nhl": "hockey/nhl"}[lg]
        for back in range(2, 9):
            day = NOW - dt.timedelta(hours=6, days=back)
            try: rows = list(csv.DictReader(io.StringIO(urllib.request.urlopen(urllib.request.Request(GCD + f"{lg}/results/{day:%Y-%m-%d}.csv", headers={"User-Agent": "page-test"}), timeout=30).read().decode("utf-8-sig"))))
            except Exception: continue
            fin = {}
            for e in jget(f"https://site.api.espn.com/apis/site/v2/sports/{sport}/scoreboard?{q}dates={day:%Y%m%d}").get("events") or []:
                if e["status"]["type"].get("completed"): fin[str(e["id"])] = {c["team"].get("abbreviation"): int(float(c.get("score") or 0)) for c in e["competitions"][0]["competitors"]}
            for r in rows:
                m = re.match(r"^(\S+) (\d+)–(\S+) (\d+)$", r.get("Final") or ""); seen += 1
                if m and r["Game ID"] in fin and fin[r["Game ID"]] != {m[1]: int(m[2]), m[3]: int(m[4])}: off.append(f"{lg} {r['Date']} {r['Final']} (ESPN {fin[r['Game ID']]})")
                if f"{K}|{r['Game ID']}" not in H: lost.append(f"{K}|{r['Game ID']}")
    check(not off, f"{seen} saved results from the last week match ESPN's finals" + (f" - {len(off)} differ: {'; '.join(off[:4])}" if off else ""))
    check(not lost, "every saved result is in the history" + (f" - {len(lost)} missing, e.g. {lost[0]}" if lost else ""))
except Exception as e:
    check(False, f"saved results could not be checked: {e}")
try:   # college football's Thursday picks used opening lines through the 2026 bowls: compare each with the line that morning
    LN = jget(GCD + "lines.json").get("games") or {}; stale = []
    thu = NOW.replace(hour=13, minute=45, second=0, microsecond=0) - dt.timedelta(days=(NOW.weekday() - 3) % 7)
    if thu > NOW: thu -= dt.timedelta(days=7)
    for g in (P.get("cfb") or {}).get("games") or []:
        m = re.match(r"^(\S+) ([-+]?\d+(?:\.\d+)?)$", str(g.get("line") or ""))
        t = next((x for k, x in LN.items() if k.startswith("cfb|") and g["away"] in (x.get("an") or []) and g["home"] in (x.get("hn") or [])), None)
        a = [x for x in (t or {}).get("s") or [] if x[1] is not None]; s = [x for x in a if x[0] <= thu.timestamp()]
        if not m or not s or g["date"] < today: continue
        mine = float(m[2]) * (1 if m[1] in t["hn"] else -1); near = min(abs(mine - x[1]) for x in a[a.index(s[-1]):])   # any line since Thursday: Saturday's re-pricing falls in between (Jan 2 2027)
        if near >= 3: stale.append(f"{g['away']} @ {g['home']}: site {g['line']}, home line then {s[-1][1]:+g}")
    check(not stale, "college football picks use current lines" + (f" - {len(stale)} look stale: {'; '.join(stale[:3])}" if stale else ""))
except Exception as e:
    check(False, f"college football lines could not be checked: {e}")

# Jan 1 2027, fourth audit: three things the owner would have found first (short NHL records, traded players, morning-only NBA ranks)
WRD = WR.split("?")[0].rsplit("/", 1)[0] + "/data/"
SITE = "https://site.api.espn.com/apis/"


def standings(path):
    """{team id: (wins, losses, overtime losses or ties)} from ESPN's official standings."""
    out = {}
    def walk(n):
        for e in (n.get("standings") or {}).get("entries") or []:
            v = {x.get("name"): x.get("value") for x in e["stats"]}
            out[str(e["team"]["id"])] = tuple(int(v.get(k) or 0) for k in ("wins", "losses")) + (int(v.get("otLosses") or v.get("ties") or 0),)
        for c in n.get("children") or []: walk(c)
    walk(jget(f"{SITE}v2/sports/{path}/standings"))
    return out


def wrong_records(teams, official, skip):
    """War Room teams whose record isn't ESPN's. skip: ids of teams with a final newer than the War Room build."""
    bad = []
    for i, t in teams.items():
        r = tuple(map(int, t["form"]["rec"]["all"].split("-"))); r += (0,) * (3 - len(r))
        if i in official and i not in skip and r != official[i]: bad.append(f"{t['abbr']} {t['form']['rec']['all']} (ESPN {'-'.join(map(str, official[i]))})")
    return bad


for lg, path in (("nfl", "football/nfl"), ("nba", "basketball/nba"), ("nhl", "hockey/nhl")):
    if not in_season(lg) or (lg == "nfl" and NOW.month == 2) or (lg in ("nba", "nhl") and NOW.month in (5, 6)): continue     # playoffs: standings stop
    try:
        W = jget(WRD + lg + ".json"); skip = set(); built = dt.datetime.fromisoformat(W["updated"])
        thru = W["through"] if lg != "nfl" else str((built - dt.timedelta(hours=18)).date())      # the NFL file says "week 17"; its source can post a final hours late
        day = dt.date.fromisoformat(thru)
        while day <= NOW.date():
            for e in jget(f"{SITE}site/v2/sports/{path}/scoreboard?dates={day:%Y%m%d}").get("events") or []:
                t0 = dt.datetime.fromisoformat(e["date"].replace("Z", "+00:00"))
                if e["status"]["type"].get("completed") and ((t0 - dt.timedelta(hours=6)).strftime("%Y-%m-%d") > thru or t0 > built - dt.timedelta(hours=3.5)):
                    skip |= {str(c["team"]["id"]) for c in e["competitions"][0]["competitors"]}
            day += dt.timedelta(days=1)
        off = wrong_records(W["teams"], standings(path), skip); n = len(W["teams"]) - len(skip)
        check(not off, f"War Room {lg.upper()} records match ESPN's standings ({n} teams)" + (f" - {len(off)} wrong: {'; '.join(off[:5])}" if off else ""))
    except Exception as e:
        check(False, f"War Room {lg.upper()} records could not be checked: {e}")

try:   # players shown on a team they left. Read straight from ESPN's rosters here, so a broken moved.json is caught too
    sys.path.insert(0, __import__("os").path.dirname(__import__("os").path.abspath(__file__))); import rosters as RO
    MV = jget(GCD + "moved.json"); old = [lg for lg in ("nfl", "nba", "nhl", "mlb") if (age_h((MV.get(lg) or {}).get("updated")) or 99) > 8]
    check(not old, "team-change list is fresh for every league" + (f" - stale: {', '.join(old)}" if old else ""))
    SP = jget(SBD + "streaks.json")["players"]; stale = []; seen = 0
    for lg in ("nfl", "nba", "nhl"):
        if not in_season(lg): continue
        W = jget(WRD + lg + ".json")["teams"]; ab = {t["abbr"]: i for i, t in W.items()}; on = {}
        for t, ids in RO.rosters(lg).items():
            for p in ids: on.setdefault(p, set()).add(t)
        shown = [(p, i, x["n"], "War Room") for i, t in W.items() for x in t.get("players") or [] for p in [str(x["id"])]]
        shown += [(k.split("|")[1], ab.get(x["tm"]), x["n"], "Streak Board") for k, x in SP.items() if k.startswith(lg + "|")]
        if lg in ("nfl", "nba"): shown += [(p, x["t"], x["n"], "fantasy file") for p, x in jget(GCD + f"fantasy_{lg}.json")["players"].items()]
        for p, t, n, where in shown:
            seen += 1; first = ((MV.get(lg) or {}).get("players") or {}).get(p, {}).get("at")
            if t and p in on and t not in on[p] and not (first and age_h(first) < 30):      # a day's grace: the fantasy file is rebuilt each morning
                stale.append(f"{n} ({where})")
    check(not stale, f"players are on their current teams ({seen} checked)" + (f" - {len(stale)} on an old team: {', '.join(stale[:6])}" if stale else ""))
except Exception as e:
    check(False, f"player teams could not be checked: {e}")

try:   # the NBA ranks page must use the day's full ratings file once there is one, with the same numbers
    N = jget(GCD + "nba_ranks.json"); f = N["file"].replace("_early", ""); full = None
    try: full = {r["team"]: float(r["power_now"]) for r in csv.DictReader(io.StringIO(get(GC.split("?")[0].rsplit("/", 1)[0] + "/" + f).decode("utf-8")))}
    except urllib.error.HTTPError as e:
        if e.code != 404: raise
    diff = [t for t, v in (full or {}).items() if abs(N["teams"][t]["powerNow"] - v) > .06]; late = full and "_early" in N["file"] and (age_h(N.get("updated")) or 0) > 2
    check(not diff and not late, f"NBA power ranks use {N['file'].split('/')[-1]}" + (f" - {len(diff)} teams differ from the day's full file" if diff else ""))
except Exception as e:
    check(False, f"NBA power ranks could not be checked: {e}")

with sync_playwright() as p:
    b = p.chromium.launch()
    # --- Game Center ---
    pg = b.new_page(viewport={"width": 400, "height": 900}, service_workers="block", timezone_id="America/Chicago")   # The owner's clock: the runner is UTC, which flips to tomorrow's slate at 6 PM CT
    errs = []
    pg.on("pageerror", lambda e: errs.append(str(e)[:200]))
    pg.route("https://site.api.espn.com/**", espn)
    pg.route("https://sports.core.api.espn.com/**", espn)
    pg.route("https://ntfy.sh/**", ntfy)
    pg.goto(GC + ("&" if "?" in GC else "?") + "t=" + str(int(time.time())))
    # Dec 13 2026: the new design (html.nx) builds Home in #nxh with <section>s; the classic one uses .hm-sports/.hm-sec.
    pg.wait_for_selector("#nxh section, .hm-sports", timeout=60000)
    pg.wait_for_timeout(6000)
    check(not errs, "Game Center Home loads without errors" + (f": {errs[0]}" if errs else ""))
    check(pg.locator("#nxh section, .hm-sec").count() > 0 and pg.locator("#nxh .ol-l").count() == 0, "Home shows its sections")   # Jan 2 2027: .ol-l is the loading outline

    def open_view(l):
        pg.evaluate("l=>{ const b=document.querySelector('[data-l=\"'+l+'\"]'); if(b) b.click(); }", l)

    for lg in ("nba", "cbb", "nfl", "cfb", "nhl", "mlb", "epl", "mls", "cbase"):
        if not in_season(lg):
            continue
        errs.clear()
        pg.evaluate("()=>{ const b=document.querySelector('.brand h1'); if(b) b.click(); }")   # back to Home, where the sport buttons are
        pg.wait_for_timeout(800)
        open_view(lg)
        pg.wait_for_timeout(9000)
        cards = pg.locator("article.game").count()
        n = espn_games(lg)
        check(not errs, f"{lg.upper()} page loads without errors" + (f": {errs[0]}" if errs else ""))
        if n is None:
            print(f"skip {lg.upper()} card count: ESPN could not be reached from the test runner")
        else:
            check(cards > 0 or n == 0, f"{lg.upper()} page shows {cards} game cards (ESPN lists {n})")
            if cards and lg != "mlb":   # Dec 19 2026: Matchup view (the default) draws War Room cards from war-room/data/cards.json. Jan 1 2027: win bars; the ones that link to War Room need that file
                wc = pg.locator("article.game.wb a.wb-a").count()
                check(wc >= 0.5 * cards, f"{lg.upper()} page shows {wc} win bars of {cards} that open War Room")
        if cards:   # open the first card's details: the panel most of the page's code runs in
            errs.clear()
            # Jan 1 2027: a tap on a win bar opens War Room, so the details card is opened the way the ticker and alerts do
            pg.evaluate("()=>{ const e=document.createElement('button'); e.dataset.more=document.querySelector('article.game').dataset.id; e.hidden=true; document.body.append(e); e.click(); e.remove(); }")
            pg.wait_for_timeout(2500)
            check(not errs, f"{lg.upper()} game details open without errors" + (f": {errs[0]}" if errs else ""))
    # Dec 27 2026: Home's back page, with ESPN's real standings and news
    errs.clear()
    pg.evaluate("()=>{ const b=document.querySelector('.brand h1'); if(b) b.click(); }")
    pg.wait_for_timeout(6000)
    back = pg.evaluate("()=>{ const n=s=>document.querySelectorAll(s).length, d=document.querySelector('.bp-d'); return {box:n('.bp-b'),lines:n('.bp-b>span'),wire:n('.bp-w li'),desk:d?d.innerText.replace(/\\s+/g,' ').slice(0,420):'',bad:/NaN|undefined|\\[object/.test((document.querySelector('.bp')||{}).innerText||'')}; }")
    check(not errs and not back["bad"] and "This season" in back["desk"], f"Home back page: {back}" + (f": {errs[0]}" if errs else ""))
    # Dec 31 2026: the three best model records under the date, and the standings behind the tap
    mr = pg.evaluate("()=>{ const q=s=>document.querySelector(s), b=q('.mr-s'); if(!b) return {n:0}; b.click(); const p=q('.mr-p'), o={n:document.querySelectorAll('.mr-s>span').length,rows:document.querySelectorAll('.mr-p li').length,open:!p.hidden,txt:q('.mr-s').innerText.replace(/\\s+/g,' '),bad:/NaN|undefined|\\[object/.test(p.innerText)}; q('.mr-s').click(); o.closed=q('.mr-p').hidden; return o; }")
    check(not errs and mr["n"] and mr["rows"] >= mr["n"] and mr["open"] and mr["closed"] and not mr["bad"], f"Home best records: {mr}")
    # Dec 29 2026: the closed cards show the pick, with nothing cut off
    for lg in ("nfl", "cfb", "nba", "nhl", "cbb"):
        errs.clear()
        r = pg.evaluate("""async l=>{ const w=t=>new Promise(r=>setTimeout(r,t)); const e=document.createElement('button'); e.dataset.l=l; e.hidden=true; document.body.append(e); e.click(); e.remove();
          for(let i=0;i<60&&!document.querySelector('.wb');i++) await w(250); await w(2500); const c=[...document.querySelectorAll('.wb')];
          return {n:c.length,picks:c.filter(x=>/%|Picked/.test(x.innerText)).length,bad:c.filter(x=>/NaN|undefined|\\[object/.test(x.innerText)).length,cut:[...document.querySelectorAll('.wb-ab,.wb-s em,.wb-n')].filter(x=>x.scrollWidth>x.clientWidth+1).map(x=>x.textContent).slice(0,3)}; }""", lg)
        check(not errs and not r["bad"] and not r["cut"], f"{lg.upper()} cards: {r}" + (f": {errs[0]}" if errs else ""))
    errs.clear()
    pg.evaluate("()=>{ const b=document.querySelector('.brand h1'); if(b) b.click(); }")   # back to Home for the checks below
    pg.wait_for_timeout(5000)
    # Dec 28 2026: the Sports sheet fills in its own counts
    sp = pg.evaluate("""async()=>{ document.querySelector('#nxbb [data-nxsport]').click(); const g=()=>[...document.querySelectorAll('#nxsheet [data-spn]')].map(e=>e.dataset.spn+': '+e.textContent); for(let i=0;i<60&&(!g().length||g().some(t=>/Checking/.test(t)));i++) await new Promise(r=>setTimeout(r,250)); const o=g(); document.querySelector('#nxsheet .nx-sh-x').click(); await new Promise(r=>setTimeout(r,500)); if(!document.querySelector('#nxsheet').hidden) o.push('stayed open'); return o; }""")
    check(not errs and len(sp) >= 3 and all("today" in t for t in sp), f"Sports sheet counts: {sp}" + (f": {errs[0]}" if errs else ""))
    # Dec 28 2026: a team's page shows its whole schedule (baseball: last 20), and Back returns to where it was opened
    for t, _ in (("nfl|12|KC|Chiefs", 10), ("nba|10|HOU|Rockets", 10), ("mlb|18|HOU|Astros", 20), ("cfb|167|UNM|New Mexico", 10), ("nhl|9|DAL|Stars", 10), ("epl|359|ARS|Arsenal", 10)):
        tm = pg.evaluate("""async t=>{ const q=s=>document.querySelector(s), w=x=>new Promise(r=>setTimeout(r,x)), b=document.createElement('button'); b.dataset.team=t; document.body.append(b); b.click(); b.remove();
          for(let i=0;i<100&&!q('.ts-tabs')&&!q('[data-tsre]');i++) await w(200); const h=q('#hist').innerText, o={rows:document.querySelectorAll('.ts-g').length,rec:(q('.ts-s strong')||{}).textContent,bad:/NaN|undefined|Invalid|wouldn.t load/.test(h)}; const n=q('[data-tstab="n"]'); if(n){ n.click(); o.next=document.querySelectorAll('.ts-g').length; } history.back(); await w(500); o.back=!q('.ts-tabs'); return o; }""", t)
        lg = t.split("|")[0]; early = not tm["rows"] and tm.get("next", 0) > 0     # a new season may have no games played yet
        check(not errs and not tm["bad"] and tm["back"] and (tm["rows"] > 0 or early) and (lg != "mlb" or tm["rows"] <= 20), f"team schedule {t.split('|')[3]}: {tm}" + (f": {errs[0]}" if errs else ""))
    # Dec 27 2026: the weekly issue opens, turns every page and closes with Back
    wk = json.loads(get(GCD + "weekly.json?t=" + str(int(time.time()))))
    late = (NOW.date() - dt.date.fromisoformat(wk["end"])).days
    check(late <= 9, f"weekly issue covers {wk['a']} to {wk['end']}")
    if wk["all"]["n"] >= 20:
        zn = pg.evaluate("""async()=>{ const q=s=>document.querySelector(s), w=t=>new Promise(r=>setTimeout(r,t)), go=q('.zn-go'); if(!go) return {card:0}; go.click(); await w(300);
          const o={card:1,pages:document.querySelectorAll('#znr .z').length,bad:/NaN|undefined|\\[object|null/.test(q('#znr').textContent)}; let k=0; while(q('#znr [data-znd="1"]').textContent!=='Close'&&k++<12) q('#znr [data-znd="1"]').click(); o.turns=k; history.back(); await w(600); o.closed=!q('#znr')&&location.hash.includes('home'); return o; }""")
        check(not errs and zn.get("pages", 0) >= 4 and not zn["bad"] and zn["closed"], f"weekly issue on Home: {zn}" + (f": {errs[0]}" if errs else ""))
    for w in ("nfl", "nba", "nhl", "mlb", "epl", "mls"):
        pg.evaluate("w=>{ const b=document.querySelector('[data-bpst=\"'+w+'\"]'); if(b) b.click(); }", w)
        try:
            pg.wait_for_selector(".bp-st .bp-t", timeout=15000)
        except Exception:
            pass
        pg.evaluate("()=>{ const b=document.querySelector('[data-bpdiv]'); if(b) b.click(); }")
        pg.wait_for_timeout(500)
        t = pg.evaluate("()=>({n:document.querySelectorAll('.bp-st tbody tr').length,g:[...document.querySelectorAll('.bp-st th:first-child')].map(x=>x.innerText).slice(0,8),r:[...document.querySelectorAll('.bp-st tbody tr')].slice(0,2).map(x=>x.innerText.replace(/\\s+/g,' ')),blank:[...document.querySelectorAll('.bp-st tbody td')].filter(x=>!x.innerText.trim()).length})")
        check(t["n"] >= 20 and not t["blank"], f"Home standings {w.upper()}: {t}")
    bar = pg.evaluate("()=>[...document.querySelectorAll('#nxbb>button')].map(b=>b.textContent.replace(/[0-9]+$/,''))")
    check(bar == ["Home", "Sports", "Arena", "War Room", "Brackets", "Menu"], f"Phone menu order: {bar}")
    # Dec 18 2026: every menu page, not just the main ones (bug sweep found only these five were ever opened)
    VIEWS = (("hist", "Track record"), ("ufc", "UFC"), ("arena", "Arena"), ("props", "Player props"),
             ("stars", "Best bets"), ("mv", "Multiview"), ("lines", "Line moves"),
             ("odds", "Season odds"), ("ranks", "Power ratings"), ("new", "What's New"), ("bracket", "Brackets"),
             ("status", "Status page"), ("pga", "PGA Tour"))
    for view, name in VIEWS:
        errs.clear()
        pg.evaluate("()=>{ const b=document.querySelector('.brand h1'); if(b) b.click(); }")
        pg.wait_for_timeout(800)
        open_view(view)
        pg.wait_for_timeout(7000)
        check(not errs, f"{name} loads without errors" + (f": {errs[0]}" if errs else ""))
        if view == "stars":   # Dec 24 2026: Worth a bet
            pg.evaluate("()=>{ const b=document.querySelector('[data-stm=opp]'); if(b) b.click(); }")
            pg.wait_for_timeout(5000)
            t = pg.evaluate("()=>{ const e=document.getElementById('bets'); return e?e.innerText.replace(/\\s+/g,' '):''; }")
            check(not errs and "Record so far" in t and "NaN" not in t and "undefined" not in t, "Best bets shows Worth a bet" + (f": {errs[0]}" if errs else f": {t[:150]}"))
        if view == "bracket":   # Dec 27 2026: one page, five sports, the bracket that used to be on Home
            for w in ("nfl", "cfb", "cbb", "nba", "mlb"):
                errs.clear()
                pg.evaluate("w=>{ const b=document.querySelector('[data-hbk=\"'+w+'\"]'); if(b) b.click(); }", w)
                pg.wait_for_timeout(2500)
                n = pg.locator(".bkp .hb-m").count()
                check(not errs and n >= 7, f"Brackets {w.upper()} draws {n} games" + (f": {errs[0]}" if errs else ""))
                if w == "cfb":
                    check(pg.locator(".cfp-picks .cfp-m").count() >= 7, "Brackets shows the CFP picks")
        if view == "odds":   # Dec 27 2026: NFL playoff path
            check(pg.locator(".ppath tbody tr").count() >= 1, "Season odds shows the NFL playoff path")
            if pg.locator("[data-odv=what]").count():     # Dec 27 2026: the what-if simulator runs in the browser
                errs.clear(); pg.locator("[data-odv=what]").click()
                try:
                    pg.wait_for_selector(".wf-t tbody tr, #wfBox > p.muted:only-child", timeout=15000)
                    left = pg.locator("[data-wfp]").count()
                    if left:
                        pg.locator("[data-wfp]").first.click(); pg.wait_for_selector(".wf-b[aria-pressed=true]", timeout=5000)
                        pg.wait_for_function("!document.querySelector('.wf-top').innerText.includes('Updating')", timeout=20000); pg.locator("[data-wfa=clear]").click()
                    check(not errs, "What-if simulator runs" + (f": {errs[0]}" if errs else ""))
                except Exception as e:
                    check(False, f"What-if simulator runs: {str(e)[:120]}")
        if view == "ranks":   # Dec 27 2026
            check(pg.locator(".pr .btable tbody tr").count() == 32, "Power ratings lists all 32 NFL teams")
        if view == "props":   # Dec 27 2026: replaces Fantasy; loads props.js and the Streak Board export
            check(pg.locator(".pp-wrap #ppq").count() > 0, "Player props shows its page")
        if view == "arena":   # Dec 15 2026: the Arena draws its own page; check it rendered, and open each game it lists
            check(pg.locator(".ar-wrap").count() > 0, "Arena shows its page")
            tabs = pg.locator(".ar-wrap [data-arsel]")
            for i in range(min(tabs.count(), 4)):
                errs.clear()
                try:
                    tabs.nth(i).click(timeout=3000)
                except Exception:
                    continue
                pg.wait_for_timeout(2500)
                check(not errs, f"Arena game {i + 1} opens without errors" + (f": {errs[0]}" if errs else ""))
            # Dec 27 2026: the story layout; tap every filter this game offers, then the page's own switches
            check(pg.locator(".ax-hl").count() == 1 and len(pg.locator(".ax-sub").first.inner_text()) > 5, "Arena writes a headline and a line under it")
            check(pg.locator(".ax-gm [data-argm]").count() >= 6, "Arena has its game filters")
            errs.clear()
            for sel in (".ax-gm [data-argm]", ".ax-f button", ".ax-bt button"):
                for i in range(pg.locator(sel).count()):
                    bt = pg.locator(sel).nth(i)
                    try:
                        if bt.is_visible():
                            bt.click(timeout=2000)
                            pg.wait_for_timeout(150)
                    except Exception:
                        pass
            check(not errs and pg.locator(".ax-hl").count() == 1, "Arena filters all work without errors" + (f": {errs[0]}" if errs else ""))
            pg.locator('.ax-gm [data-argm=""]').click()
            bad = pg.evaluate("(document.querySelector('.ax')||{innerText:''}).innerText.match(/undefined|NaN|\\[object/)")
            check(not bad, "Arena shows no broken text")
    for lg in ("nfl", "nba"):   # Dec 19 2026: Yahoo projection on the player card (search a player)
        errs.clear()
        got = pg.evaluate("""async lg=>{ const d=await (await fetch('data/fantasy_'+lg+'.json')).json();
          const [id,p]=Object.entries(d.players).filter(([,p])=>p.g>=8).sort((a,b)=>b[1].avg-a[1].avg)[0];
          const b=document.createElement('button'); b.dataset.player=[lg,id,p.n,''].join('|'); document.body.append(b); b.click(); b.remove(); return p.n; }""", lg)
        pg.wait_for_timeout(7000)
        t = pg.evaluate("()=>{ const e=document.getElementById('yproj'); return e?e.innerText.replace(/\\s+/g,' '):''; }")
        check(not errs and bool(re.search(r"Half the time|If he played|No game in", t)) and "NaN" not in t, f"{lg.upper()} player card shows a Yahoo projection ({got})" + (f": {errs[0]}" if errs else "" if t else ": empty"))
    pg.close()

    # --- Streak Board ---
    pg = b.new_page(viewport={"width": 400, "height": 900}, service_workers="block", timezone_id="America/Chicago")   # The owner's clock: the runner is UTC, which flips to tomorrow's slate at 6 PM CT
    errs = []
    pg.on("pageerror", lambda e: errs.append(str(e)[:200]))
    pg.route("https://site.api.espn.com/**", espn)
    pg.goto(SB + ("&" if "?" in SB else "?") + "t=" + str(int(time.time())))
    try:
        pg.wait_for_function("typeof S!=='undefined' && S.loadedAt", timeout=90000)
        loaded = True
    except Exception:
        loaded = False
    pg.wait_for_timeout(3000)
    check(loaded, "Streak Board finishes loading")
    check(not errs, "Streak Board loads without errors" + (f": {errs[0]}" if errs else ""))
    if loaded:
        n, pre, priced = pg.evaluate("[S.props.length, S.slate.filter(g=>g.state==='pre').length, S.props.filter(p=>p.price!=null).length]")
        check(n > 0 or pre == 0, f"Streak Board has {n} props for {pre} upcoming games ({priced} with a Kalshi price)")
        for h in ("#slate", "#value", "#record"):
            errs.clear()
            pg.evaluate("h=>{ location.hash=h; }", h)
            pg.wait_for_timeout(3000)
            check(not errs, f"Streak Board {h} loads without errors" + (f": {errs[0]}" if errs else ""))
    # --- War Room (Dec 24 2026) ---
    pg = b.new_page(viewport={"width": 400, "height": 900}, service_workers="block", timezone_id="America/Chicago")
    errs = []
    pg.on("pageerror", lambda e: errs.append(str(e)[:200]))
    pg.route("https://site.api.espn.com/**", espn); pg.route("https://site.web.api.espn.com/**", espn); pg.route("https://sports.core.api.espn.com/**", espn)
    pg.goto(WR + "?t=" + str(int(time.time())))
    pg.wait_for_timeout(12000)
    check(not errs and pg.locator("#wr-head").count() > 0, "War Room loads without errors" + (f": {errs[0]}" if errs else ""))
    check(pg.evaluate("document.documentElement.dataset.theme") == "dark", "War Room is dark")
    links = [x for x in pg.evaluate("[...document.querySelectorAll('[data-go]')].map(e=>e.dataset.go)") if re.match(r"#/(?!sheet)[a-z]+/\w", x)]
    seen, pick = set(), []
    for x in links:   # one game per sport
        if x.split("/")[1] not in seen:
            seen.add(x.split("/")[1]); pick.append(x)
    print(f"     War Room lists {len(links)} games: {', '.join(sorted(seen)) or 'none today'}")
    for x in pick[:6]:
        errs.clear()
        pg.evaluate("h=>{ location.hash=h; }", x)
        pg.wait_for_timeout(5000)
        tabs = pg.evaluate("[...document.querySelectorAll('[data-tab]')].map(e=>e.dataset.tab)")
        bad = []
        for t in tabs:
            pg.evaluate("t=>{ const e=document.querySelector('[data-tab=\"'+t+'\"]'); if(e) e.click(); }", t)
            pg.wait_for_timeout(1200)
            txt = pg.inner_text("#app")
            if len(txt) < 80 or "NaN" in txt or "undefined" in txt:
                bad.append(t)
        check(len(tabs) > 1 and not errs and not bad, f"War Room {x.split('/')[1].upper()} game opens with {len(tabs)} tabs" + (f": {errs[0]}" if errs else f": bad {bad}" if bad else ""))
    errs.clear()   # Jan 1 2027: the Pick sheet lists the day's games that have a pick and a line
    pg.evaluate("location.hash='#/sheet'"); pg.wait_for_timeout(4000)
    sh = pg.evaluate("()=>({rows:document.querySelectorAll('.sr').length, games:Object.values(S.ev).flat().filter(g=>gapOf(g)).length, txt:document.querySelector('#app').innerText})")
    check(not errs and "NaN" not in sh["txt"] and "undefined" not in sh["txt"] and (sh["rows"] > 0 or not sh["games"]), f"War Room Pick sheet lists {sh['rows']} games" + (f": {errs[0]}" if errs else ""))
    errs.clear()
    pg.evaluate("location.hash='#/how'"); pg.wait_for_timeout(1500)
    check(not errs and len(pg.inner_text("#app")) > 300, "War Room 'How it works' opens")
    b.close()

print(f"\n{len(fails)} problem(s)" if fails else "\nall checks passed")
sys.exit(1 if fails else 0)
