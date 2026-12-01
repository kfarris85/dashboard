# Dashboard extras: Dec 1, 2026

Upload everything in this folder to kfarris85/dashboard (main), keeping the folder paths. It includes all of today's dashboard changes: spread and total moved to Details, Line check, the eight extras below, and the Game sim (#9).

## New files
| File | What it does |
|---|---|
| `.github/workflows/live.yml` | **Live Lines & Alerts**: runs every 15 min and commits only when something changed. |
| `scripts/live_tracker.py` | Line snapshots, injury status changes, when each pick first appeared, and phone alerts. |
| `.github/workflows/season.yml` | **Season Sim & Ratings**: runs nightly about 4:41am CT. |
| `scripts/season_sim.py` | Season odds, NCAA bracket odds, rating history and the Monday recap. |
| `index.html` | All the front-end changes. |

Both Actions use only public data: ESPN, nflverse and sportsdataverse. Phone alerts go to the same ntfy topic the college hoops alerts already use, so there's nothing new to set up.

## What you get
1. **Week in review** (History tab): last 7 days of straight-up record, ★ Best Picks, closing-line value, by-sport record, best call and worst miss. **Save as image** makes a 1080×1080 PNG. A recap also goes to your phone every Monday.
2. **Power rating trend** (Details): both teams' model rating over the season. The first nightly run backfills it from the repo's git history.
3. **Stale-pick warning** (card): "⚠ Changed after the pick: X now Out" when a player is ruled Out or Doubtful after the pick appeared. NFL and college football only count QB, RB, WR and TE. ★ picks also send a phone alert.
4. **Line movement** (Details and Line check): spread and total charts, tracked every 15 min from the first time the tracker saw the game.
5. **Phone alerts** (★ picks only, one per event):
   - the line moved 1.5+ pts toward the pick
   - a key player was ruled out after the pick
   - upset watch, when the live win probability drops under 30%
   - final W/L
6. **Upset watch** (card): a 🚨 row when a live ★ pick drops under 30% on ESPN's live win probability.
7. **📈 Season odds** tab: 10,000 simulations of the rest of each season from your model ratings.
   - NFL: division, playoff and #1 seed odds
   - NBA: top 6, play-in and #1 seed odds
   - College BB: conference title odds for each conference
   - College football is skipped because the regular season is done.
8. **🏆 Bracket** tab: NCAA tournament odds by round, plus the model's bracket for each region.
   - Tap a team once to make it your Final Four pick for its region, and tap again to make it your champion.
   - It shows the chance that all four of your Final Four teams make it, and your champion's odds.
   - Until Selection Sunday it uses a projected field. To switch to the real bracket, add `data/cbb_bracket_field.json` = `{"teams":[{"region":"East","seed":1,"id":"<ESPN team id>"}, … 64 rows]}`, or ask Claude to build it from the official bracket.

9. **🎲 Game sim** tab, which runs entirely in your browser:
   - Pick any game with a model pick, or tap "Simulate this game" from Line check, and it plays the game 10,000 times from the model's projected margin and total.
   - It shows win %, a chart of final margins with the tie and the market spread marked, overtime chance, the chance of a 10+ or 20+ point blowout, the market spread and total hit rates, the middle 80% of totals, and the most common final scores.
   - **What-if slider:** shift ±10 pts toward either team (for example, a star ruled out) and rerun.
   - It uses the same league spreads as Line check, so its win % and cover % match the model's published numbers. I checked this on two games and they were within 0.5 pts.

## After uploading
1. Open the Actions tab and run **Season Sim & Ratings** once by hand (Run workflow). That backfills the rating history and creates the odds and bracket files.
2. Run **Live Lines & Alerts** once. After that both run on their own.
3. If a run fails, GitHub emails you. Each step keeps its previous file if it fails, so the page never goes blank.

## Tested
- Headless Chromium at phone width: Season odds (all 3 leagues), Bracket (regions, odds, picks), Week in review and its PNG export, Line check with line movement, rating trend and upset watch. No page errors.
- Season sim and bracket ran against the real schedules and your rating files.
- Line tracker and alerts ran against ESPN-shaped test files, because ESPN isn't reachable from Claude's sandbox. The first live GitHub run is the real check, so look at its log once.

Statistical model output, not betting advice.
