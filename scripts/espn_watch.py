"""ESPN feed watch (Dec 18 2026, the owner's weakness review #4).

    python3 -I scripts/espn_watch.py <repo_root>

The whole site runs on ESPN's undocumented feeds. Run by Live Lines every ~10 min: for each in-season league it checks
that the scoreboard, game summary and odds still carry the fields the site reads (ids, teams, home/away, status, scores,
box score, odds). Two failures in a row for the same check -> one email (repeats at most every 12 h); a recovery
message when it passes again. State in data/espn_watch.json (also read by the Status page).
"""
import sys, os, json, datetime as dt, urllib.request

ROOT = sys.argv[1]; P = os.path.join(ROOT, "data", "espn_watch.json")
NOW = dt.datetime.now(dt.timezone.utc); M = NOW.month
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import notify
API = "https://site.api.espn.com/apis/site/v2/sports/"
LG = {  # path, extra query, months in season
    "nfl": ("football/nfl", "", (9, 10, 11, 12, 1, 2)), "cfb": ("football/college-football", "groups=80&limit=400", (8, 9, 10, 11, 12, 1)),
    "nba": ("basketball/nba", "", (10, 11, 12, 1, 2, 3, 4, 5, 6)), "cbb": ("basketball/mens-college-basketball", "groups=50&limit=400", (11, 12, 1, 2, 3, 4)),
    "nhl": ("hockey/nhl", "", (10, 11, 12, 1, 2, 3, 4, 5, 6)), "mlb": ("baseball/mlb", "", (3, 4, 5, 6, 7, 8, 9, 10)), "cbase": ("baseball/college-baseball", "", (3, 4, 5)),
    "epl": ("soccer/eng.1", "", (8, 9, 10, 11, 12, 1, 2, 3, 4, 5)),
}

def get(url):
    req = urllib.request.Request(url, headers={"User-Agent": "Mozilla/5.0 GameCenter-watch"})
    with urllib.request.urlopen(req, timeout=25) as r: return json.load(r)

def check_sb(lg, path, q):
    d = get(API + path + "/scoreboard" + ("?" + q if q else ""))
    ev = d.get("events")
    if not isinstance(ev, list): return "scoreboard has no events list", None, []
    probs = []
    for e in ev[:8]:
        c = (e.get("competitions") or [{}])[0]; cs = c.get("competitors") or []
        st = ((c.get("status") or e.get("status") or {}).get("type") or {})
        if not e.get("id") or not (e.get("date") or c.get("date")): probs.append("event id/date")
        if len(cs) != 2: probs.append("two competitors"); continue
        for x in cs:
            t = x.get("team") or {}
            if not t.get("id") or not (t.get("abbreviation") or t.get("displayName")): probs.append("team id/name")
            if x.get("homeAway") not in ("home", "away"): probs.append("homeAway")
            if st.get("state") in ("in", "post") and x.get("score") is None: probs.append("score")
        if st.get("state") not in ("pre", "in", "post"): probs.append("status.state")
    return (("scoreboard fields missing: " + ", ".join(sorted(set(probs)))) if probs else None), d, ev

def run():
    st = {}
    try: st = json.load(open(P))
    except Exception: pass
    checks = st.get("checks") or {}
    out, alerts = {}, []
    for lg, (path, q, months) in LG.items():
        if M not in months: continue
        res = {}
        try:
            err, d, ev = check_sb(lg, path, q)
            res["scoreboard"] = err
            if ev:
                # game summary (box score / game details): use a live or finished game when there is one
                pick = next((e for e in ev if (((e.get("competitions") or [{}])[0].get("status") or {}).get("type") or {}).get("state") in ("in", "post")), ev[0])
                try:
                    s = get(API + path + "/summary?event=" + str(pick["id"]))
                    res["summary"] = None if isinstance(s.get("header"), dict) and ("boxscore" in s or "rosters" in s) else "summary missing header/boxscore"
                except Exception as ex: res["summary"] = f"summary request failed ({str(ex)[:60]})"
                pre = [e for e in ev if (((e.get("competitions") or [{}])[0].get("status") or {}).get("type") or {}).get("state") == "pre"]
                if len(pre) >= 5 and lg != "epl":
                    with_odds = sum(1 for e in pre if ((e.get("competitions") or [{}])[0].get("odds") or []))
                    res["odds"] = None if with_odds else f"no odds on any of {len(pre)} upcoming games"
        except Exception as ex:
            res["scoreboard"] = f"scoreboard request failed ({str(ex)[:80]})"
        for k, err in res.items():
            key = f"{lg}.{k}"; c = checks.get(key) or {}
            if err:
                c["fails"] = c.get("fails", 0) + 1; c["err"] = err
                last = c.get("alerted")
                due = not last or (NOW - dt.datetime.fromisoformat(last)).total_seconds() > 6 * 3600
                if c["fails"] >= 2 and due:
                    alerts.append(("ESPN feed changed or down", f"{lg.upper()} {k}: {err}. The dashboard may show blanks for {lg.upper()} until it's fixed.")); c["alerted"] = NOW.isoformat(timespec="seconds")
            else:
                if c.get("alerted"): alerts.append(("ESPN feed back to normal", f"{lg.upper()} {k} passes again."))
                c = {"ok": NOW.isoformat(timespec="seconds")}
            checks[key] = c; out[key] = err
    for t, b in alerts[:4]:
        notify.email("ESPN feed changed or down", b) if "normal" not in t else notify.clear("ESPN feed changed or down", b)
    bad = {k: v for k, v in out.items() if v}
    json.dump({"updated": NOW.isoformat(timespec="seconds"), "ok": not bad, "failing": bad, "checks": checks}, open(P, "w"), indent=0)
    print(f"ESPN watch: {len(out)} checks, {len(bad)} failing" + (f": {bad}" if bad else ""))

if __name__ == "__main__":
    try: run()
    except Exception as ex: print("ESPN watch failed to run:", repr(ex)[:200])
