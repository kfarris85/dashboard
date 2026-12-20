"""Deep bug sweep (workflow "Bug Sweep", run by hand): goes further than the nightly Page Test.

    python3 scripts/bug_sweep.py [dashboard_url] [streak_board_url]

On a phone-size screen it opens Home, every in-season sport and every menu page, and on each sport taps a game
row, opens its full details, every details tab and tool, the ... menu, Follow team (twice, so nothing changes),
Multiview add/remove and a player name. It records:
  - uncaught JavaScript errors and console errors
  - files on the site that fail to load (404s for data files, scripts, styles)
  - pages that scroll sideways on a phone (something wider than the screen)
Prints one line per problem and a summary; exit 1 if anything was found. Read-only: commits nothing.
ESPN calls are fetched here and handed to the page, as in page_test.py (ESPN blocks GitHub's servers).
"""
import sys, time, urllib.request
from playwright.sync_api import sync_playwright

GC = sys.argv[1] if len(sys.argv) > 1 and sys.argv[1] else "https://kfarris85.github.io/dashboard/"
SB = sys.argv[2] if len(sys.argv) > 2 else "https://kfarris85.github.io/streak-board/"
ORIGIN = "https://kfarris85.github.io/"
probs, where = [], ["start"]


def note(kind, msg):
    line = f"{kind:8} [{where[0]}] {msg}"
    if line not in probs:
        probs.append(line)
        print("PROBLEM " + line, flush=True)


def espn(route):
    try:
        req = urllib.request.Request(route.request.url, headers={"User-Agent": "Mozilla/5.0 (bug sweep)"})
        body, st = urllib.request.urlopen(req, timeout=30).read(), 200
    except Exception as e:
        body, st = str(e).encode(), getattr(e, "code", 502)
    route.fulfill(status=st, body=body, headers={"access-control-allow-origin": "*", "content-type": "application/json"})


def ntfy(route):   # never post to the live Multiview topic from a test browser (it would replace the widget's game list)
    route.fulfill(status=200, body="{}", headers={"access-control-allow-origin": "*", "content-type": "application/json"})


IGNORE = ("favicon", "net::ERR_ABORTED", "Failed to load resource: net::ERR_FAILED",
          "the server responded with a status of 404")   # the matching 404 is reported (or allowed) by the response check
# Files the site asks for before their job has written them: tomorrow's night-before college hoops file (5:41 PM CT)
# and tonight's NBA late re-price (5:47 PM CT). A 404 for these is normal, not a bug.
import re as _re
OPTIONAL = _re.compile(r"data/(cbb/early|nba/late)/\d{4}-\d{2}-\d{2}\.json")


def wire(pg):
    pg.on("pageerror", lambda e: note("JS", str(e)[:220]))
    pg.on("console", lambda m: m.type == "error" and not any(s in m.text for s in IGNORE) and note("console", m.text[:220]))
    pg.on("response", lambda r: r.url.startswith(ORIGIN) and r.status >= 400 and not OPTIONAL.search(r.url) and note("missing", f"{r.status} {r.url.replace(ORIGIN, '')[:120]}"))
    pg.route("https://site.api.espn.com/**", espn)
    pg.route("https://sports.core.api.espn.com/**", espn)
    pg.route("https://ntfy.sh/**", ntfy)


def wide(pg):
    w = pg.evaluate("""()=>{ const W=innerWidth, d=document.scrollingElement; if(d.scrollWidth<=W+2) return null;
      let worst=null; for(const el of document.querySelectorAll('body *')){ const r=el.getBoundingClientRect();
        if(r.width>0&&r.right>W+2&&getComputedStyle(el).position!=='fixed'){ const p=el.closest('[style*="overflow"],.tk,.ticker,.tk-wrap,.scroll,.hscroll'); if(p) continue;
          if(!worst||r.right>worst.r) worst={r:Math.round(r.right),c:(el.className&&el.className.baseVal===undefined?String(el.className):el.tagName).slice(0,60)}; } }
      return {sw:d.scrollWidth,W,worst}; }""")
    if w:
        note("layout", f"page is {w['sw']}px wide on a {w['W']}px screen (widest: {w['worst']})")


def click_all(pg, sel, limit, wait=900):
    n = min(pg.locator(sel).count(), limit)
    for i in range(n):
        try:
            loc = pg.locator(sel).nth(i)
            if loc.is_visible():
                loc.click(timeout=3000)
                pg.wait_for_timeout(wait)
        except Exception:
            pass
    return n


with sync_playwright() as p:
    b = p.chromium.launch()
    pg = b.new_page(viewport={"width": 390, "height": 860}, service_workers="block", timezone_id="America/Chicago")
    wire(pg)
    where[0] = "Home"
    pg.goto(GC + ("&" if "?" in GC else "?") + "t=" + str(int(time.time())))
    pg.wait_for_selector("#nxh section", timeout=60000)
    pg.wait_for_timeout(7000)
    wide(pg)

    def home():
        pg.evaluate("()=>{ const b=document.querySelector('.brand h1'); if(b) b.click(); }")
        pg.wait_for_timeout(900)

    def open_view(l):
        pg.evaluate("l=>{ const b=document.querySelector('[data-l=\"'+l+'\"]'); if(b) b.click(); }", l)

    sports = pg.evaluate("()=>[...document.querySelectorAll('#tabs [data-l]')].map(b=>b.dataset.l)")
    LG = [l for l in ("nfl", "cfb", "nba", "cbb", "nhl", "epl", "mls", "mlb") if l in sports]
    for lg in LG:
        home(); where[0] = lg.upper(); open_view(lg); pg.wait_for_timeout(9000); wide(pg)
        for view in ("List", "Matchup"):   # the two game-list views
            try:
                pg.get_by_role("button", name=view, exact=True).first.click(timeout=2000); pg.wait_for_timeout(1500); wide(pg)
            except Exception:
                pass
        rows = pg.locator("button.nr-main, button.wc-main").count()
        print(f"{lg.upper()}: {rows} game rows", flush=True)
        if not rows:
            continue
        where[0] = lg.upper() + " game"
        pg.locator("button.nr-main, button.wc-main").first.click(timeout=3000); pg.wait_for_timeout(2500)   # one tap opens the card (Dec 20 2026)
        click_all(pg, "[data-dtab]", 8, 1500)            # every details tab
        for k in ("lc", "sim"):                          # Line check / Simulate live in the ... menu now
            try:
                if pg.locator("article.gc details.act summary").count():
                    pg.locator("article.gc details.act summary").first.click(timeout=1500); pg.wait_for_timeout(400)
                tb = pg.locator(f"article.gc [data-nxtool$='|{k}']").first
                if tb.count() and tb.is_visible():
                    tb.click(timeout=1500); pg.wait_for_timeout(1200)
            except Exception:
                pass
        wide(pg)
        if pg.locator("details.act summary").count():    # the ... menu, Follow team twice, Multiview add + remove
            click_all(pg, "details.act summary", 1, 600)
            for _ in range(2):
                click_all(pg, "details.act [data-fav]", 1, 900)
            for _ in range(2):
                click_all(pg, "details.act [data-mv]", 1, 900)
        if pg.locator("[data-pname]").count():           # a player name in the details opens the player card
            where[0] = lg.upper() + " player"
            n_before = len(pg.context.pages)
            click_all(pg, "[data-pname]", 1, 4000)
            shown = pg.evaluate("()=>{ const s=document.getElementById('sres'); return !!s&&!s.hidden&&s.textContent.trim().length>20; }")
            if not shown and len(pg.context.pages) == n_before:
                note("dead", "tapping a player name showed nothing")
            for extra in pg.context.pages[n_before:]:
                extra.close()
            click_all(pg, "[data-pclose]", 1, 500)

    for view in ("stars", "mv", "lines", "odds", "bracket", "hist", "status", "ufc", "pga", "arena", "fan"):
        home(); where[0] = "page " + view; open_view(view); pg.wait_for_timeout(7000); wide(pg)
        if view == "hist":
            click_all(pg, "details[data-hs] > summary", 14, 700); wide(pg)
        if view == "lines":
            click_all(pg, "[data-lclg]", 3, 1200); click_all(pg, "[data-lc]", 1, 2500); wide(pg)
        if view == "bracket":
            click_all(pg, "[data-bkw]", 3, 2500); wide(pg)
        if view == "stars":
            click_all(pg, "#hist .fchip", 6, 900); wide(pg)
        if view == "fan":
            click_all(pg, "[data-fantab]", 6, 1500); wide(pg)
        if view == "arena":
            click_all(pg, "[data-arsel]", 4, 2500); wide(pg)
    where[0] = "search"
    try:
        pg.get_by_role("button", name="Search players or teams").click(timeout=3000); pg.wait_for_timeout(600)
        pg.keyboard.type("Kansas"); pg.wait_for_timeout(4000); wide(pg)
    except Exception as e:
        note("dead", f"search could not be used: {e}")
    pg.close()

    # --- Streak Board ---
    sb = b.new_page(viewport={"width": 390, "height": 860}, service_workers="block", timezone_id="America/Chicago")
    wire(sb)
    for h in ("", "#board", "#value", "#picks", "#slate", "#tools", "#track"):
        where[0] = "Streak Board " + (h or "home")
        sb.goto(SB + "?t=" + str(int(time.time())) + h); sb.wait_for_timeout(9000); wide(sb)
    b.close()

print(f"\n{len(probs)} problem(s) found" if probs else "\nno problems found")
sys.exit(1 if probs else 0)
