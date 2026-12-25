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
import sys, os, json, re, base64, subprocess, datetime as dt, urllib.request, urllib.error, urllib.parse
import xml.etree.ElementTree as ET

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


# ----------------------------------------------------------------- Yahoo (Dec 18 2026)
# OAuth 2.0 "installed application" flow, redirect_uri=oob. The one-time "Yahoo connect" workflow trades the owner's sign-in
# code for a refresh token and stores it ENCRYPTED in data/yahoo_token.enc (key = the YAHOO_CLIENT_SECRET repo secret),
# because a workflow can't write repo secrets. Each run refreshes a 1-hour access token. Nothing is printed.
YTOK = os.path.join(D, "yahoo_token.enc")

def _crypt(data, decrypt):
    key = os.environ.get("YAHOO_CLIENT_SECRET", "")
    args = ["openssl", "enc", "-aes-256-cbc", "-pbkdf2", "-a", "-A", "-pass", "env:YKEY"] + (["-d"] if decrypt else ["-salt"])
    r = subprocess.run(args, input=data.encode(), capture_output=True, env=dict(os.environ, YKEY=key), timeout=30)
    if r.returncode: raise RuntimeError("token file could not be " + ("read" if decrypt else "written"))
    return r.stdout.decode().strip()

def yahoo_token():
    cid, sec = os.environ.get("YAHOO_CLIENT_ID", "").strip(), os.environ.get("YAHOO_CLIENT_SECRET", "").strip()
    if not (cid and sec): raise RuntimeError("YAHOO_CLIENT_ID / YAHOO_CLIENT_SECRET secrets not set yet")
    if not os.path.exists(YTOK): raise RuntimeError("not signed in yet: run the 'Yahoo connect' workflow once")
    rt = _crypt(open(YTOK).read().strip(), True)
    body = urllib.parse.urlencode({"grant_type": "refresh_token", "redirect_uri": "oob", "refresh_token": rt}).encode()
    req = urllib.request.Request("https://api.login.yahoo.com/oauth2/get_token", data=body, headers={
        "Authorization": "Basic " + base64.b64encode(f"{cid}:{sec}".encode()).decode(), "Content-Type": "application/x-www-form-urlencoded"})
    with urllib.request.urlopen(req, timeout=30) as r: js = json.load(r)
    new = js.get("refresh_token")
    if new and new != rt:
        with open(YTOK, "w") as f: f.write(_crypt(new, False) + "\n")
    return js["access_token"]

def _strip(el):
    for e in el.iter():
        if isinstance(e.tag, str) and "}" in e.tag: e.tag = e.tag.split("}", 1)[1]
    return el

def yahoo_get(tok, path):
    req = urllib.request.Request("https://fantasysports.yahooapis.com/fantasy/v2/" + path, headers={"Authorization": "Bearer " + tok})
    with urllib.request.urlopen(req, timeout=30) as r: return _strip(ET.fromstring(r.read()))

def _t(el, path, d=None):
    x = el.find(path) if el is not None else None
    return x.text if x is not None and x.text is not None else d

def _f(v):
    try: return round(float(v), 1)
    except (TypeError, ValueError): return None

def _nm(s):
    s = re.sub(r"\b(jr|sr|ii|iii|iv|v)\b\.?", "", (s or "").lower())
    return re.sub(r"[^a-z]", "", s)

def espn_ids(sport):
    """name (+pos) -> ESPN athlete id, so Yahoo players line up with the tab's player data."""
    d = jload(os.path.join(D, f"fantasy_{sport}.json"), {}) or {}
    by = {}
    for pid, p in (d.get("players") or {}).items():
        by.setdefault(_nm(p.get("n")), []).append((pid, p.get("p")))
    return by

def yahoo_league(cfg, tok):
    sport, key = cfg["sport"], str(cfg["id"])
    if re.fullmatch(r"\d+", key): key = f"{sport}.l.{key}"
    st = yahoo_get(tok, f"league/{key}/standings").find("league")
    week = int(_t(st, "current_week", "1") or 1)
    ids = espn_ids(sport); teams = []
    for t in st.findall("standings/teams/team"):
        ot = t.find("team_standings/outcome_totals")
        w, l, ti = (int(_t(ot, k, "0") or 0) for k in ("wins", "losses", "ties"))
        tk = _t(t, "team_key")
        ro = yahoo_get(tok, f"team/{tk}/roster;week={week}/players/stats;type=week;week={week}").find("team")
        roster = []
        for p in ro.findall("roster/players/player"):
            full, pos = _t(p, "name/full", ""), _t(p, "display_position", "")
            cand = ids.get(_nm(full)) or []
            pick = next((c for c in cand if c[1] and c[1] in pos.split(",")), cand[0] if cand else None)
            roster.append({"pid": pick[0] if pick else "y" + str(_t(p, "player_id", "")), "name": full, "pos": pos,
                           "slot": {"BN": "Bench", "IR": "IR"}.get(_t(p, "selected_position/position", ""), _t(p, "selected_position/position", "")),
                           "pts": _f(_t(p, "player_points/total")), "proj": None, "status": _t(p, "status", "") or ""})
        teams.append({"id": _t(t, "team_id"), "name": _t(t, "name", "Team"), "abbrev": "", "me": _t(t, "is_owned_by_current_login") == "1",
                      "record": f"{w}-{l}" + (f"-{ti}" if ti else ""), "roster": roster})
    sb = yahoo_get(tok, f"league/{key}/scoreboard;week={week}").find("league")
    mus = []
    for m in sb.findall("scoreboard/matchups/matchup"):
        tt = m.findall("teams/team")
        if len(tt) != 2: continue
        a, h = tt
        mus.append({"home": _t(h, "team_id"), "away": _t(a, "team_id"), "hs": _f(_t(h, "team_points/total")) or 0, "as": _f(_t(a, "team_points/total")) or 0,
                    "hp": _f(_t(h, "team_projected_points/total")), "ap": _f(_t(a, "team_projected_points/total"))})
    return {"src": "yahoo", "id": key, "sport": sport, "name": _t(st, "name", "Yahoo league"), "week": week,
            "updated": NOW.isoformat(timespec="seconds"), "teams": teams, "matchups": mus}

if __name__ == "__main__":
    cfg = jload(os.path.join(D, "fantasy_cfg.json"), {}) or {}
    outp = os.path.join(D, "fantasy_league.json"); old = jload(outp, {}) or {}
    prev = {(L.get("src"), str(L.get("id"))): L for L in old.get("leagues") or []}
    out, bad, pend = [], [], []
    for c in cfg.get("espn") or []:
        key = ("espn", str(c.get("id")))
        try:
            L = espn_league(c); out.append(L); log(f"ESPN {c['sport']} {c['id']}: {len(L['teams'])} teams, {len(L['matchups'])} matchups")
        except urllib.error.HTTPError as ex:
            bad.append(key); log(f"ESPN {c.get('sport')} {c.get('id')}: HTTP {ex.code}" + (" (private league: set ESPN_S2 and ESPN_SWID)" if ex.code in (401, 403) else ""))
            if ex.code in (401, 403): pend.append({"src": "espn", "id": str(c.get("id")), "sport": c.get("sport"),
                "why": "private league: waiting for the ESPN_S2 and ESPN_SWID secrets" if not os.environ.get("ESPN_S2") else "private league: ESPN turned down the saved sign-in (codes expired?)"})
            if key in prev: out.append(prev[key])
        except Exception as ex:
            bad.append(key); log(f"ESPN {c.get('sport')} {c.get('id')} failed: {repr(ex)[:120]}")
            if key in prev: out.append(prev[key])
    ytok, yerr = None, None
    if cfg.get("yahoo"):
        try: ytok = yahoo_token()
        except urllib.error.HTTPError as ex: yerr = f"Yahoo sign-in refresh failed (HTTP {ex.code}); run 'Yahoo connect' again"
        except Exception as ex: yerr = str(ex)[:160]
    for c in cfg.get("yahoo") or []:
        key = ("yahoo", str(c.get("id")))
        if not ytok:
            log(f"Yahoo {c.get('sport')} {c.get('id')}: {yerr}"); pend.append({"src": "yahoo", "id": str(c.get("id")), "sport": c.get("sport"), "why": yerr})
            if key in prev: out.append(prev[key])
            continue
        try:
            L = yahoo_league(c, ytok); out.append(L); log(f"Yahoo {c['sport']} {c['id']}: {len(L['teams'])} teams, {len(L['matchups'])} matchups")
        except urllib.error.HTTPError as ex:
            bad.append(key); why = f"HTTP {ex.code}" + (" (Fantasy Sports API access not approved yet, or not a member of this league)" if ex.code in (401, 403) else "")
            log(f"Yahoo {c.get('sport')} {c.get('id')}: {why}"); pend.append({"src": "yahoo", "id": str(c.get("id")), "sport": c.get("sport"), "why": why})
            if key in prev: out.append(prev[key])
        except Exception as ex:
            bad.append(key); log(f"Yahoo {c.get('sport')} {c.get('id')} failed: {repr(ex)[:120]}")
            if key in prev: out.append(prev[key])
    if not cfg: log("no data/fantasy_cfg.json yet: nothing to read")
    jsave(outp, {"updated": NOW.isoformat(timespec="seconds"), "leagues": out, "pending": pend})
    if bad and not out and not pend: sys.exit(1)
