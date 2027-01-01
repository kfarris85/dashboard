"""Who changed teams (Jan 1 2027). Writes data/moved.json, read by fantasy_build.py, the Streak Board and War Room.

    python3 -I scripts/rosters.py <repo_root> [--max-age HOURS]

A box score keeps a man on his old team until he plays for the new one. This reads every NFL, NBA, NHL and MLB roster from ESPN
(same player ids as the box scores, so no name matching) and lists each player whose newest box score is for another team:

  {"updated": ..., "nba": {"updated": ..., "players": {"6583": {"n": "Anthony Davis", "from": "27", "to": "9", "at": "2027-01-01T..."}}}, ...}

Readers use an entry only while `from` is still the team of his newest box score, so an old entry goes quiet by itself once he plays.
A player on no roster (waived) is not listed. College rosters don't change during a season. If too many rosters fail, that league keeps
its last list. Runs in "Live Lines & Alerts" (at most every 3 hours) and "Player Splits".
"""
import sys, os, json, time, datetime as dt, urllib.request
from concurrent.futures import ThreadPoolExecutor

API = "https://site.api.espn.com/apis/site/v2/sports/"
LG = {"nfl": "football/nfl", "nba": "basketball/nba", "nhl": "hockey/nhl", "mlb": "baseball/mlb"}
NOW = dt.datetime.now(dt.timezone.utc); STAMP = NOW.isoformat(timespec="seconds")


def get(url):
    for i in range(3):
        try: return json.load(urllib.request.urlopen(urllib.request.Request(url, headers={"User-Agent": "Mozilla/5.0 GameCenter"}), timeout=20))
        except Exception:
            if i == 2: raise
            time.sleep(1 + 2 * i)


def roster(lg, tid):
    """{player id} on one team, or None when the request failed or came back empty."""
    try: A = get(f"{API}{LG[lg]}/teams/{tid}/roster").get("athletes") or []
    except Exception: return None
    return {str(x["id"]) for g in A for x in (g["items"] if "items" in g else [g]) if x.get("id")} or None


def rosters(lg):
    """{team id: set of player ids}; raises when more than 3 teams are missing."""
    ids = [str(t["team"]["id"]) for t in get(f"{API}{LG[lg]}/teams?limit=100")["sports"][0]["leagues"][0]["teams"]]
    with ThreadPoolExecutor(8) as ex: R = {t: s for t, s in zip(ids, ex.map(lambda t: roster(lg, t), ids)) if s}
    if len(R) < max(25, len(ids) - 3): raise RuntimeError(f"only {len(R)} of {len(ids)} rosters")
    return R


def last_team(box):
    """{player id: team id of his newest box score}"""
    return {str(r[0]): str(t) for g in sorted(box["games"].values(), key=lambda g: g.get("d", "")) for t, s in (g.get("t") or {}).items() for r in s.get("p") or []}


def moves(last, R, names, old):
    """old: this league's last list, for the first-seen time and for players whose new team's roster failed this time."""
    on = {}
    for t, s in R.items():
        for p in s: on.setdefault(p, []).append(t)
    out = {}
    for p, frm in last.items():
        t, o = on.get(p) or [], old.get(p) or {}
        if len(t) == 1 and t[0] != frm:
            out[p] = {"n": names.get(p, ""), "from": frm, "to": t[0], "at": o["at"] if o.get("from") == frm and o.get("to") == t[0] else STAMP}
        elif not t and o.get("from") == frm and o.get("to") not in R: out[p] = o
    return out


def main(root, max_age):
    D = os.path.join(root, "data"); path = os.path.join(D, "moved.json")
    try: J = json.load(open(path, encoding="utf-8"))
    except Exception: J = {}
    bad = []; did = 0
    for lg in LG:
        b = J.get(lg) or {}
        if b and (NOW - dt.datetime.fromisoformat(b["updated"])).total_seconds() < max_age * 3600: continue
        try:
            box = json.load(open(os.path.join(D, f"{lg}_box_cache.json"), encoding="utf-8"))
            P = moves(last_team(box), rosters(lg), box.get("names") or {}, b.get("players") or {})
        except Exception as e: bad.append(lg); print(lg, "FAILED, kept the last list:", repr(e)[:150]); continue
        J[lg] = {"updated": STAMP, "players": P}; did += 1; print(f"{lg}: {len(P)} players on a new team")
    if did:
        J["updated"] = STAMP
        with open(path + ".tmp", "w", encoding="utf-8") as f: json.dump(J, f, ensure_ascii=False, separators=(",", ":"))
        os.replace(path + ".tmp", path)
    return 1 if bad else 0


if __name__ == "__main__":
    a = sys.argv[1:]; sys.exit(main(a[0], float(a[a.index("--max-age") + 1]) if "--max-age" in a else 0))
