# Dashboard build: handoff

Dec 16, 2026, 9:45 PM CT. Live build **2026-12-16-hk1**, service-worker cache **gc-v1178**.

## Who and how

- **Owner:** GitHub kfarris85. Works from an Android phone between jobs, Central time. He wants short, direct replies and usually accepts a build as delivered, so build it, test it and ship it; don't wait for a sign-off.
- **Repos:**
  - kfarris85/dashboard (Game Center): https://kfarris85.github.io/dashboard
  - kfarris85/streak-board (Streak Board): https://kfarris85.github.io/streak-board
- **Original brief:** "Sleek and composed… visuals and accurate details… feel like a big company's asset."

**Hard rules**

1. Stats only. Never give betting advice. When there's no edge, say so plainly.
2. Test locally before every push.
3. Bump BUILD and the service-worker cache on every deploy.
4. Update the PC copy after a deploy, or say it's waiting.
   Add a line to data/whatsnew.json (next id, newest first) for every new feature the owner can see. Check new pages with the Retro look on too (`mgc_retro`).
5. Never print or log secrets. CFBD_API_KEY is a repo secret.

## Where the code lives

| File | What's in it |
| --- | --- |
| index.html (~14 KB) | Markup only. Declares `const BUILD='…'` and loads `app.css?v=BUILD` and `app.js?v=BUILD`. |
| app.css (~185 KB) | All styles. Dark only since Dec 22 2026: one set of colors in `:root`, no light or auto theme. |
| app.js (~640 KB) | Game Center: Home, sport pages, Multiview, cards, nav, update banner, Multiview widget sync. |
| arena.js (~100 KB) | The Arena. Loads lazily as an IIFE. Gets helpers from `window.__GC` and returns `window.__GC_AR={renderArena,loadArena}`. A new shared helper must be added to the list in `arenaLoad()` in app.js. |
| props.js (~10 KB) | The Player props page (Dec 27 2026, replaced Fantasy). Lazy IIFE like arena.js: helpers from `window.__GC` (set in `propsLoad()` in app.js), returns `window.__GC_PROPS={renderProps,loadProps}`. |
| whatif.js | NFL what-if simulator (Season odds > NFL > What if). Lazy IIFE like props.js: `wfLoad()` in app.js, returns `window.__GC_WF={html,load}`. `core()` mirrors scripts/nfl_tiebreak.py. |
| sw.js | `const CACHE='gc-vNNNN'`. |
| CHANGES.md | Newest entry at the top. Add one for every build. |
| PLAYBOOK.md | Model rules: market baseline, CLV, calibration, Kalshi fees. |
| scripts/ | Model and data jobs (Python), plus `bundle_pc.py` for the PC copy. |
| data/ | JSON written by the GitHub Action jobs. |

**Matchup view (Dec 19):** sport pages default to War Room cards. Ratings come from the kfarris85/war-room repo's `data/cards.json`; see CHANGES.md.

**GitHub Actions**

- Bots commit every ~15 min ("Live lines & alerts", plus the model runs).
- The Dashboard Clock (scripts/clock.py) starts most jobs.
- pages.yml deploys the site.
- Page Test checks the live pages and that the asset versions match.

## Deploy steps

```bash
cd dashboard
sed -i 's/2026-12-16-hk1/2026-12-16-NEW/g' index.html   # BUILD and both ?v= at once
sed -i 's/gc-v1178/gc-v1179/' sw.js
node -e "new Function(require('fs').readFileSync('arena.js','utf8'))"   # syntax check; same for app.js
git add -A && git commit -m "…" && git pull -q --rebase origin main && git -c push.negotiate=true push -q origin HEAD:main
```

- Always `pull --rebase` before pushing. Other sessions and the bots push to main all day.
- After a deploy, the live page shows "New version ready". Tapping it reloads and keeps the current page (hash).

## PC copy

The PC copy is `Documents\Sports Dashboard\Sports Dashboard.html`, a single self-contained file.

1. Build it: `python3 scripts/bundle_pc.py "/mnt/user-data/outputs/Sports Dashboard.html"`. This inlines app.css and app.js, and embeds arena.js so it runs without other files. CHANGES.md's Dec 15 note about needing the three files next to it is out of date.
2. Stage the PC file with `device_stage_files` to get its mtimeMs.
3. Write it back with `device_commit_files`, passing that mtimeMs as `expectedMtimeMs`.

The computer is often offline. When it is, build the file anyway and tell the owner to say "update pc" later.

## Testing (local)

- Serve the site with `python3 -m http.server 8765` from the repo. Start it in the same command as the test, because background servers get stopped between turns.
- Tests use Playwright with `/usr/bin/google-chrome`.
- Test scripts were in `/home/claude/tests`, with ESPN mocked from saved JSON (nba_sum, nhl_sum, epl_sum, …). That folder is not in the repo, so a new session rebuilds what it needs.
- Check at 390 px (phone) and 1280 px. Confirm there are no page errors and look at screenshots of what changed.
- ESPN can't be reached from the build container (proxy 403). Use the cloud browser for live checks on the real site.

## What shipped this session (Dec 15–16)

**Football field**
- The drive chart lists the newest drive first.
- A pick-six or other defensive TD shows as a turnover, and its bar stops where the return started.
- On "& Goal", the line to gain is the goal line.
- When ESPN drops down-and-distance during a timeout, the line comes from the last real play.
- **Possession side fix (nx50):** ESPN's spot text can use a different code than the team abbreviation ("BUF 41" vs BUFF). `fbOwnSide()` matches by closest prefix. It lives in app.js and arena.js and is used by the field, the picker bar and the Multiview mini field.

**Navigation**
- Removed the floating back button.
- A new page opens at the top.
- The phone bottom bar shows "Sports" with a trophy icon.

**Game cards**
- The expanded card was redesigned: verdict, then tabs Model / Stats / Players / Injuries, then "What changed since the pick", then the full model fold.

**Home heatmap**
- Each tile has a league chip in white with dark text.

**Multiview widget (Android)**
- Artifact "Multiview Games", slug 5407d529-81ce-4ebf-a0e5-5477b92e5c89.
- The dashboard's `mvSync()` posts the Multiview list to ntfy.sh topic `mgc-mv-4rjygvdfruerc6`. It posts on change, 8 s after load, and every 6 h.
- The widget reads that topic and pulls scores from sports.core.api.espn.com. **Not yet tested on real game data.**

**Arena: basketball**
- Hardwood court, with the paint, center circle and border in the home team's color.
- Shots in team colors: made = disc, missed = ✕.
- New Shots / Hot zones switch. Hot zones shows paint, mid and 3PT for each team, shaded against league average (`AR_ZAVG`).
- The stats table adds paint and mid-range rows.

**Arena: hockey**
- Boards in the home team's color, nets drawn in.
- Markers: on goal = disc, missed = ✕, blocked = faint ring, goal = star.
- New Shots / Danger zones switch. Each end splits into slot ("home plate"), perimeter and point, shaded by each team's share of attempts.
- The stats table adds "From the slot".

**Arena: soccer**
- Home-colored border, nets, home crest at center.
- Dot size shows where the shot came from: 6-yard box, penalty box, outside.
- Each on-target shot gets a line to its end spot.
- Corners are hidden behind a Corners switch.
- The stats table adds "Shots in the box".
- There is no goal-mouth view: ESPN gives only side-to-side position, not height.

## Player props (Dec 27, replaced Fantasy)

- `props.js` reads the Streak Board's `data/streaks.json` (every 2 h) and today's `data/mlog/<date>.json` (projection, test chance). No picks.
- `scripts/fantasy_build.py` still writes `data/fantasy_<lg>.json` in the Player Splits workflow: the player card's Yahoo projection reads it.

## Open items / ideas the owner has seen

- **Verify live:** hockey Danger zones and the soccer changes during a real game. Also check the widget's ESPN score calls on a real game.
- **Baseball (offered, not built):** color the spray chart by hit type with fly-ball arcs. Color strike-zone pitches by type, with speed on the last pitch.
- **Football (offered, not built):** red-zone shading on the field when a team is inside the 20.
- **Seen once, not reproduced:** a "-111%" model win % in the Arena.

## Gotchas

- `S.ar` (the Arena's state: filters `sf`/`sp`, views `bv`/`hv`/`scc`) lives in app.js. Everything else for the Arena is in arena.js.
- Team colors come from `arTC()`, which forces readable luminance and separates colors that clash. Basketball and hockey use team colors (`--tca`/`--tch`). Football and soccer keep the theme colors.
- In the cloud browser, batched PageDown presses sometimes fail with a "different site" error. Send single key presses.
- The Streak Board shares saved props with the dashboard through localStorage: `sb.my` there, `mgc_watch` here.
