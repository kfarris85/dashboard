"""Connected fantasy leagues for the Fantasy tab (Dec 16, 2026). Workflow "Fantasy leagues".

    python3 -I scripts/fantasy_league.py <repo_root>

Reads data/fantasy_cfg.json (league ids are not secret):
    {"espn": [{"id": "123456", "sport": "nfl"}, {"id": "654321", "sport": "nba"}],
     "yahoo": [{"id": "449.l.12345", "sport": "nfl"}]}
Private ESPN leagues need the ESPN_S2 and ESPN_SWID repo secrets (cookies from a signed-in browser).
They're only sent to ESPN and never printed. Yahoo is phase 2 (needs a Yahoo developer app).

Writes data/fantasy_league.json:
    {"updated", "leagues": [{"src", "id", "sport", "name", "week", "updated",
      "teams": [{"id", "name", "abbrev", "me", "record", "roster": [{"pid", "name", "pos", "slot", "pts", "proj", "status"}]}],
      "matchups": [{"home", "away", "hs", "as", "hp", "ap"}]}]}
pts/proj are this scoring period's points by the league's own scoring. A league that fails keeps its last good copy.
Stats only.
"""
import sys, os, json, datetime as dt, urllib.request, urllib.error

ROOT = sys.argv[1]; D = os.path.join(ROOT, "data")
NOW = dt.datetime.now(dt.timezone.utc)
GAME = {"nfl": "ffl", "nba": "fba", "mlb": "flb"}
SLOT = {
    "nfl": {0: "QB", 2: "RB", 3: "RB/WR", 4: "WR", 5: "WR/TE", 6: "TE", 7: "OP", 16: "D/ST", 17: "K", 20: "Bench", 21: "IR", 23: "FLEX"},
    "nba": {0: "PG", 1: "SG", 2: "SF", 3: "PF", 4: "C", 5: "G", 6: "F", 11: "UTIL", 12: "Bench", 13: "IR"},
    "mlb": {0: "C", 1: "1B", 2: "2B", 3: "3B", 4: "SS", 5: "OF", 6: "2B/SS", 7: "1B/3B", 12: "UTIL", 13: "P", 14: "SP", 15: "RP", 16: "Bench", 17: "IL", 19: "IF"},
}
POS = {"nfl": {1: "QB", 2: "RB", 3: "WR", 4: "TE", 5: "K", 16: "D/ST"},
       "nba": {1: "PG", 2: "SG", 3: "SF", 4: "PF", 5: "C"},
       "mlb": {1: "SP", 2: "C", 3: "1B", 4: "2B", 5: "3B", 6: "SS", 7: "OF", 8: "OF", 9: "OF", 10: "DH", 11: "RP"}}

def log(*a): print(*a, flush=True)
def jload(p, d=None):
    try:
        with open(p) as f: return json.load(f)
    except Exception: return d
def jsave(p, o):
    tmp = p + ".tmp"
    with open(tmp, "w") as f: json.dump(o, f, separators=(",", ":"))
    os.replace(tmp, p)

def season(sport):
    if sport == "nba": return NOW.year + 1 if NOW.month >= 9 else NOW.year      # ESPN names NBA seasons by the year they end
    if sport == "mlb": return NOW.year if NOW.month >= 2 else NOW.year - 1
    return NOW.year if NOW.month >= 3 else NOW.year - 1

def espn_get(sport, lid, params):
    url = (f"https://lm-api-reads.fantasy.espn.com/apis/v3/games/{GAME[sport]}/seasons/{season(sport)}"
           f"/segments/0/leagues/{lid}?" + "&".join(params))
    h = {"User-Agent": "Mozilla/5.0 GameCenter", "Accept": "application/json"}
    s2, swid = os.environ.get("ESPN_S2", "").strip(), os.environ.get("ESPN_SWID", "").strip()
    if s2 and swid: h["Cookie"] = f"espn_s2={s2}; SWID={swid}"
    req = urllib.request.Request(url, headers=h)
    with urllib.request.urlopen(req, timeout=30) as r: return json.load(r)

def week_pts(stats, period):
    act = proj = None
    for s in stats or []:
        if s.get("scoringPeriodId") != period: continue
        if s.get("statSourceId") == 0: act = s.get("appliedTotal")
        elif s.get("statSourceId") == 1: proj = s.get("appliedTotal")
    return (round(act, 1) if act is not None else None), (round(proj, 1) if proj is not None else None)

def espn_league(cfg):
    sport, lid = cfg["sport"], str(cfg["id"])
    base = espn_get(sport, lid, ["view=mStatus", "view=mSettings"])
    period = base.get("scoringPeriodId") or (base.get("status") or {}).get("currentMatchupPeriod") or 1
    mp = (base.get("status") or {}).get("currentMatchupPeriod") or period
    js = espn_get(sport, lid, ["view=mTeam", "view=mRoster", "view=mMatchupScore", f"scoringPeriodId={period}"])
    swid = os.environ.get("ESPN_SWID", "").strip().upper()
    teams = []
    for t in js.get("teams") or []:
        name = t.get("name") or " ".join(x for x in (t.get("location"), t.get("nickname")) if x) or t.get("abbrev") or f"Team {t.get('id')}"
        rec = ((t.get("record") or {}).get("overall") or {})
        roster = []
        for e in ((t.get("roster") or {}).get("entries")) or []:
            pl = ((e.get("playerPoolEntry") or {}).get("player")) or {}
            pts, proj = week_pts(pl.get("stats"), period)
            roster.append({"pid": str(e.get("playerId") or pl.get("id") or ""), "name": pl.get("fullName", ""),
                           "pos": POS[sport].get(pl.get("defaultPositionId"), ""), "slot": SLOT[sport].get(e.get("lineupSlotId"), str(e.get("lineupSlotId"))),
                           "pts": pts, "proj": proj, "status": pl.get("injuryStatus") or ""})
        owners = [str(o).upper() for o in (t.get("owners") or [])]
        teams.append({"id": str(t.get("id")), "name": name, "abbrev": t.get("abbrev", ""), "me": bool(swid and swid in owners),
                      "record": f"{rec.get('wins', 0)}-{rec.get('losses', 0)}" + (f"-{rec['ties']}" if rec.get("ties") else ""), "roster": roster})
    mus = []
    for m in js.get("schedule") or []:
        if m.get("matchupPeriodId") != mp or "away" not in m: continue
        h, a = m.get("home") or {}, m.get("away") or {}
        pick = lambda x, k1, k2: round(x.get(k1) if x.get(k1) is not None else (x.get(k2) or 0), 1)
        mus.append({"home": str(h.get("teamId")), "away": str(a.get("teamId")),
                    "hs": pick(h, "totalPointsLive", "totalPoints"), "as": pick(a, "totalPointsLive", "totalPoints"),
                    "hp": h.get("totalProjectedPointsLive"), "ap": a.get("totalProjectedPointsLive")})
    name = ((base.get("settings") or {}).get("name")) or f"ESPN league {lid}"
    return {"src": "espn", "id": lid, "sport": sport, "name": name, "week": mp, "updated": NOW.isoformat(timespec="seconds"), "teams": teams, "matchups": mus}

if __name__ == "__main__":
    cfg = jload(os.path.join(D, "fantasy_cfg.json"), {}) or {}
    outp = os.path.join(D, "fantasy_league.json"); old = jload(outp, {}) or {}
    prev = {(L.get("src"), str(L.get("id"))): L for L in old.get("leagues") or []}
    out, bad = [], []
    for c in cfg.get("espn") or []:
        key = ("espn", str(c.get("id")))
        try:
            L = espn_league(c); out.append(L); log(f"ESPN {c['sport']} {c['id']}: {len(L['teams'])} teams, {len(L['matchups'])} matchups")
        except urllib.error.HTTPError as ex:
            bad.append(key); log(f"ESPN {c.get('sport')} {c.get('id')}: HTTP {ex.code}" + (" (private league: set ESPN_S2 and ESPN_SWID)" if ex.code in (401, 403) else ""))
            if key in prev: out.append(prev[key])
        except Exception as ex:
            bad.append(key); log(f"ESPN {c.get('sport')} {c.get('id')} failed: {repr(ex)[:120]}")
            if key in prev: out.append(prev[key])
    for c in cfg.get("yahoo") or []:
        key = ("yahoo", str(c.get("id")))
        log(f"Yahoo {c.get('sport')} {c.get('id')}: not connected yet (phase 2)")
        if key in prev: out.append(prev[key])
    if not cfg: log("no data/fantasy_cfg.json yet: nothing to read")
    jsave(outp, {"updated": NOW.isoformat(timespec="seconds"), "leagues": out})
    if bad and not out: sys.exit(1)
