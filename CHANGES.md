# Backup scores and the newest spread (Jan 2, 2027)

BUILD `2027-01-02-backup1`, `gc-v1310`; War Room `mr-v42`; Streak Board `sb-v159`.

- **Backup scores:** `scripts/backup_scores.py` saves the NHL's and MLB's own scores every 15 minutes (Live Lines) to `data/backup_scores.json`, in ESPN's shape with ESPN's ids. If ESPN doesn't answer, all three sites use the newer of that and their saved copy, and say where the scores came from. NFL, NBA, college and soccer have no free official live feed we can use, so they still fall back to the saved copy.
- **Spreads:** lines on cards, Home, Line check and Game sim come from the line tracker (`lineTx()`), not the line saved with the pick. Memphis @ Louisiana Tech showed 13.5 after it had moved to 17.5. Picks and grades keep the saved line.
- **Page test:** the stale college football line check counts any line since Thursday.

# Ticker and Arena fixes (Jan 2, 2027)

BUILD `2027-01-02-arena1`, `gc-v1309`. Sixteen fixes from a code review.

- **Scores:** points taken off the board come down on the second ESPN answer that says so, even while the plays feed runs (`liveFix()`).
- **Red Zone mode:** a game you pick yourself stays put (`S.ar.rzPick`); a new chance can still jump. It stays 12 seconds after a chance ends, so the touchdown shows (`S.ar.rzEnd`).
- **Game list:** swiping no longer snaps back. The game on screen stays after it goes final (`S.ar.def`) and stays in the list.
- **No signal:** says the scores didn't load instead of "No games today".
- **Soccer:** goals from the spot count everywhere (`scG()`, `scS()`, `scOn()`).
- **Football:** recovering your own fumble is not a turnover, a two-point conversion is not a safety (`arTwo()`), and a pick-six or fumble return is drawn the other way (`arRetTD()`).
- **Basketball:** lead changes that pass through a tie alert.
- **Baseball:** HOME RUN needs a new play that matches the score (`arHR()`). The pitch mix names the pitcher who threw the pitches.
- **Labels:** postponed games say so (`gameOff()`). NHL playoff overtimes are 2OT, 3OT (`hkOT()`).
- **Taps:** the plays feed and the ticker wait for your finger to lift (`pressed()`).

# UI round 3: shorter pages, plainer picks (Jan 2, 2027)

BUILD `2027-01-02-round3`, `gc-v1308`; War Room `mr-v40`; Streak Board `sb-v158`. From the same design review.

- **Today's best:** tabs are Likely winners, Good price (★) and Price check, with a line saying what each one means. Games still to play come first. Live, finished and later days fold (`.st-f`). Yesterday is one line. The old names (Best picks, Value picks) changed everywhere on the site; the data fields did not.
- **Home:** an outline of the page shows while the games load, so nothing jumps (`homeWait()`, `homeOutline()`).
- **Streak Board:** every control moved into one Filters sheet (`nxTools()`, `nfShow()`). The Slate leads with games that have sportsbook props; the rest are small cards, and finished games and later days fold. College hoops player stats load only when needed (`cbbWant()`), about 0.9 MB less on a normal visit.
- **War Room:** shorter cards, four per sport on the All tab, finished games folded. Stats, playoff stakes and injuries are on each game's page. A game page compares the moneyline's break-even to the model (`priceBox()`).

# UI round 2: easier to read (Jan 2, 2027)

BUILD `2027-01-02-read1`, `gc-v1307`; War Room `mr-v39`; Streak Board `sb-v157`. From the same design review.

- **Color:** dark text on the amber "Read it" button. Ticker team codes use true contrast, 4.5 to 1 (`ledCol()`). War Room tiles pick the better of white or near-black text.
- **Game counts:** Home says "this week" on NFL and college football and "Top 25" on college hoops. The Sports sheet adds the Top 25 count. War Room says "every school".
- **Team names:** narrow bars use smaller type, so a ranked underdog's name and rank both fit.
- **War Room:** site links on game pages and How it works. A loading message replaces the blank screen (`PEND()`).
- **Streak Board:** text is 12px or larger. A search with no match says so, with Clear search (`noHit()`). Live clocks no longer fade out.

# UI round 1: picks and taps (Jan 2, 2027)

BUILD `2027-01-02-best1`, `gc-v1306`; War Room `mr-v38`; Streak Board `sb-v156`. From a design review of all three sites.

- **Home:** "Likeliest winners today" (`hmBest()`) under the records: up to 3 picks still to play, ★ value picks first. It replaces "Surest pick left today" in the picks desk. College hoops counts Top 25 games and My teams, like the rest of Home.
- **Today's best:** opens on the first tab with picks (`stAuto()`); a tapped tab stays. Tabs show their counts.
- **Spread wording:** "Spread side ... not a bet" on the cards and in War Room; the bars say "Leans" (model) or "Line" (Vegas).
- **Records:** Worth a bet leads with its record. The Streak Board chip shows units, fees in, not a win %. Player props lead with the chance and sort by it, priced props first.
- **No signal:** plain message with Try again. Home no longer says "No games today" when ESPN can't be reached.
- **Buttons:** 44px on arrows, days, filters, sort, site links.
- **College hoops:** Top 25 applies to every filter.

# Self-learning audit fixes (Jan 2, 2027)

- **learn.py:** past seasons no longer give a benched model a head start (`PAST` is gone), because the NFL changes were chosen on the same 2020-26 games counted as proof. Every league needs 150+ live games at t 3+. NFL old-model margins saved after kickoff (five in Week 16) no longer count, and `nfl_weekly.py` no longer saves them; `both.json` now keeps the kickoff time.
- **Streak Board:** the tuner no longer learns who sat from the game's own box score (teammate-out bump off). NBA points, threes, PRA, P+R and P+A lost their TEST number. A change needs 99.7% confidence over 10+ days, on games since that market last changed.
- **War Room:** after an update, weights are re-tested only on games played since.
- To undo: revert the Jan 2 commits in each repo.

# New game totals (Jan 1, 2027)

BUILD `2027-01-01-ou1`, `gc-v1305`; War Room `mr-v34`. The owner asked for a formula that gets the over/under numbers closer.

- **`scripts/ou_model.py` (new):** total = league average + both teams' ratings. Ratings come from opponent-adjusted past scores and the closing totals of those past games, recent games counting more. Tonight's line is never used. `--test` runs its checks.
- **NBA:** replaces `formula_totals` (kept as the fallback). 2025-26 on, 1,622 games: 14.84 average miss, 15.25 for points scored and allowed, 14.35 market. This season's gain is small (14.07 vs 14.25 on 436 games the site graded).
- **College basketball:** the average of the new total and the pace model. The new one alone only ties the pace model. 2024-25 and 2025-26, 9,007 games: 13.47 vs 13.52, market 13.24; the weight was picked on the three seasons before.
- **College football:** replaces the average of points for and against. 2026, 677 games: 12.72 vs 12.84, market 12.23. One season.
- **NFL:** the upgraded formula (`scripts/nfl_totals.py`, test-only since Dec 26) is now the total shown. 2020-26: 10.53 vs 10.75, market 10.33. It counts wind, so `wxIn` stops `wxApply()` adjusting it again.
- **No Over/Under side** for these four: no formula's sides beat 52.4%. Cards show a side only where the model publishes a lean (hockey, soccer). Old leans still grade.
- **Data:** `data/{nba,cbb,cfb}/totals.csv` (every final with ESPN's closing total, kept current by each run) and `totals_log.csv` (new, old and market for each game, graded). The Watch List's upgraded-models panel shows the running score. NBA 2024-26 gaps were filled from the `research-lines` branch.
- If anything fails, the game keeps its old number and the run says so.

# Early picks the night before (Jan 1, 2027)

BUILD `2027-01-01-ev1`, `gc-v1304`; War Room `mr-v33`. The owner asked for NBA picks the night before, then for a check of every sport's schedule.

- **NBA:** new `eve` run at 9:07 PM CT (`nba_daily.py --run eve`, auto after 8 PM) prices tomorrow's games that have a line into `data/nba/eve/<date>.csv`. The 10 AM run refreshes the evening games there. The 3 PM and 5:47 PM runs are unchanged. The first night price is logged in `data/nba/clv_eve/` and graded in its own ledger (`record.json` `clv_eve`).
- **College basketball:** the two night-before runs (5:41 and 8:41 PM CT) also save the live model's picks to `data/cbb/eve/<date>.csv`. The locked line test in `clv_eve/` is untouched.
- **NHL:** new 9:17 PM CT run (`nhl_daily.py --eve`) saves `data/nhl/eve/<date>.json`. Goalies aren't known yet.
- **publish_data.py `add_early()`** puts them in `picks.json` with `early: true` only where the real pick isn't saved. No value ★, and `bets.py`, `bpi_watch.py`, `live_tracker.py`, `value_log` and Page Test skip them. `findPick()` and War Room's `applyPicks()` drop an early pick once the game starts, so it's never graded as the pick.
- **NFL:** Saturday 9:37 AM CT also runs in a regular-season week with a Saturday game; those kicked off before the evening update. The evening run keeps the morning's rows.
- **College football:** Saturday 7:25 AM CT re-price of the week's games not started (`_upd` file: shown, never graded).
- **No change needed:** soccer, UFC, golf, MLB (out of season), college baseball (starts in February).
- Evidence: NBA early vs full picks on the same 140 games 95-45 vs 97-43; college basketball night-before vs morning on 517 games 400-117 vs 402-115. Hockey has no night-before history yet.
- If a run time changes, update `PKAT`/`PKEV` in War Room's app.js.

# War Room: the same card before a pick posts (Jan 1, 2027)

War Room `mr-v31` (dashboard: notes only). NBA cards looked different because the NBA model posts its main slate around 3 PM Central, and the pick box only drew once a pick existed; tomorrow's NHL and college basketball had the same gap. `vegasBox()` now fills the same box until then: ESPN's moneyline with the book's cut taken out, labeled Vegas, plus the line, total and when the pick is due (`PKAT`, from the workflows' `# clock:` times; update both together). With no line, it shows the season-stats edge. Nothing here is logged or graded, and it is hidden with odds off.

# War Room and Streak Board navigation (Jan 1, 2027)

BUILD `2027-01-01-nv2`, `gc-v1303`; War Room `mr-v30`; Streak Board `sb-v152`. The owner asked for the same pass on the other two sites and how they connect.

- **War Room:** its own address had no way to the other sites; it now has the three-site switch (`.sites`, hidden inside the dashboard, and no Streak Board with odds off). Games that aren't over link to that game's **Player streaks**. Back from a game opened in its list is the browser's own Back (`hop`), so the phone's Back no longer reopens the game you just left.
- **Streak Board:** games link to **War Room** as well as the Game Center card. Back closes the game pop-up. Back returns to your place on the page before (`pgY`), a link opens at the top (`goTop`), and tapping the page you're on goes to its top. Value, Tools and Record light up Menu. Tools and Record no longer open with their title under the header. A finished game says it has no props instead of blaming the filters.
- **War Room cards** fit the smallest phones (320 px); long team names and five bars ran off the edge.
- **All three:** links between the sites open in the same tab; they were a mix.

# Home opens War Room; front page wallpaper (Jan 1, 2027)

BUILD `2027-01-01-hw1`, `gc-v1302`; wallpaper `wp2`, `wp-v2`. The owner asked for both.

- **Home game taps open War Room**, live games and last night's included (they opened the details card or the Arena). One capture listener above `warFrom()`, for `.nxh` only. Sports War Room doesn't cover (EPL, MLS, UFC) work as before, and the ticker still opens the Arena.
- **Wallpaper** is now the front page mockup in Home's type and colors, in place of the scoreboard wall, field and ballpark. Same data loading, timing and game choice as before. `head()` is a short copy of `fpHead()` that works from the score by quarter or inning: if the headline words change on Home, change them there too. The "edition" time is when the page last changed.

# Easier to get around (Jan 1, 2027)

BUILD `2027-01-01-nv1`, `gc-v1301`; War Room `mr-v29`; Streak Board `sb-v151`. The owner asked for a pass over the UI and navigation.

- **Header names the page** (`PG_T`, `pgTitle()`); it said Model Game Center everywhere. The tab title follows. Tapping it still goes Home.
- **Back closes the menu or Sports sheet** (`ovPush()` / `ovDrop()`): they add a history entry marked `ov`, which a page picked from them reuses. Streak Board's drawer does the same.
- **Tapping the page you're on** goes to its top; in War Room, to its game list (`sameTap()`).
- **Sport pages:** games first; the record, line value and early-model notes moved under them. All five filters fit on a phone.
- **Phone bar:** Menu lights up on pages that only the menu has. **Phone menu:** Tools sit above the sports and start open.
- **PGA:** the header no longer sticks on Loading, an event with no field yet says so, and dates use Eastern time (they showed a day early).
- **War Room:** a long bowl name no longer squeezes out the TV channel. **Streak Board:** War Room is in the site switch.

# War Room works the same inside the PC copy (Jan 1, 2027)

BUILD `2027-01-01-pk2`, `gc-v1300`; War Room `mr-v28`. The PC copy is a file, so the browser keeps it and War Room apart: War Room's Back went to its own list, weather and the Coinbase price were missing, and the details link opened a dashboard inside the dashboard. They now trade messages (`warTell()` here, `PX` / `toDash()` in War Room). The live site still uses `warSkin()`. An older PC copy behaves as it did.

The PC copy also had no model data: a page opened from disk can't fetch `data/*.json`, so it showed scores and Vegas lines but no win %, picks, records or prices. `bundle_pc.py` now sends those requests to the live site.

# Win bars on the game pages; the pick's record and Pick sheet in War Room (Jan 1, 2027)

BUILD `2027-01-01-pk1`, `gc-v1299`; War Room `mr-v27`. The owner picked the pick box and Pick sheet from mockups, then found Game Center and War Room too alike and picked "Win bars".

- **Game Center** (`nxRowCard()`): one bar per game, split by chance to win (ESPN's live % while it's on; soccer has a draw part). The line above has time, TV and one note: spread and total, "Model alone", the live chance, or how the pick did. The old card's code and styles are gone.
- **A tap opens War Room** (`warFrom()` / `warBack()`): Back returns to the same day, filter and spot. Games War Room doesn't cover open the details card, as do the ticker, alerts and Home. War Room's page links to that card too.
- **Handed to War Room** in `mgc_wrx` (localStorage, good for 30 minutes): weather and the Coinbase price.
- **The record** is new in `model_eval.json` (`shown`, by league) and is drawn by War Room. It uses the % the sites print (the model blended with Vegas), not the model's own % that the `cal` bands grade. Every graded game counts under today's follow-Vegas rule, so early picks against Vegas count as the favorite. Leaving them out had the NFL 50s at 22 of 26 instead of 27 of 39. No soccer or UFC.
- **War Room** reads `picks.json` directly, so its win % and model score match the dashboard's (they could be up to 6 hours behind). New view `#/sheet/<date>`. A long TV listing no longer makes the page wider than a phone.

# Live desktop wallpaper (Jan 1, 2027)

The owner asked for a live wallpaper that is easy on the battery and picked the stadium mix from mockups. New folder `wallpaper/` (its own page and service worker, no dashboard code, so no new BUILD).

- **Screen:** scoreboard wall on top; below it the football field (ball spot, first-down line, drive) or the ballpark (runners, batter, count). Between games it shows the next one, or the days left when it is more than six days off.
- **Which game:** the owner's teams first, then the closest game. It stays on one game and never flips between two of his teams; the other one's score goes on the wall. A final stays up to 3 hours, or 10 minutes if another game is on.
- **Light on purpose:** no animations; the page redraws only when something changed. One timer. The game on the field is a ~2 KB request (`scoreboard/<id>`) every 10 to 18 seconds, other live games once a minute, the schedule every 2 hours. On battery it asks a quarter as often.
- **ESPN quirks:** date ranges (`dates=A-B`) now answer 400; a month (`dates=YYYYMM`) works. A moved game stays under its old date, so a live game missing from its day's list is asked for on its own.

# Streak Board grouped by game (Jan 1, 2027)

The owner picked it from mockups. Streak Board only; here just the What's New entry (data, so no new BUILD).

- Players sit under a banner in both teams' colors, live games first, best five per game. Boxes show the last 10 games; tap a row for the 15-game chart and price check. **One list** keeps the straight list.
- Live player stats now cover every game on the screen; they used to stop at the first 75 props in the sort. Still three games at a time at full speed.

# Multiview, Streak Board and War Room on ESPN's timing too; unused code removed (Jan 1, 2027)

The owner asked for the rest of the trio to get this morning's live-score timing.

- **Multiview:** `loadMV()` was one chain every 20 seconds, so one slow sport held up every tile, an older answer could replace a newer one, and a cut-off request stopped it. Now each sport (`mvBoard()`) and each game's details (`mvSum()`) have their own clock from `nextDue()`, with a heartbeat (`mvTick()`). A request still out after 6 seconds is asked again and the newest answer wins. `mvGame()` picks the newest copy of a game, since Multiview's own stops updating when you leave the page.
- **Streak Board** (`pollScores()`, `pollLive()`): scores were every 60 seconds and player stats every 90. Scores now follow ESPN's 10 seconds while a game is on; player stats do too for up to three games on the screen, and the rest stay at 90 seconds because a box score is about 40 KB. Requests have a time limit, and coming back to the page refreshes it at once.
- **War Room** (`tick()`): was every 30 seconds for all eight leagues. Now only the leagues with a game on, as soon as ESPN has a new copy, and all of them every 5 minutes. It redraws only when something changed.
- **Menu:** a Streak Board button next to War Room, at the owner's request. It opens in the same tab; Streak Board's own menu has Game Center to come back.
- **Removed, used nowhere:** `favHome`, `hxGap`, `nxMatch`, `nxMoveVal`, `nxSec`, `nxTodayGames`, `nxWhen`, `wxRow` (app.js), `arHexLum`, `arTeamLeg` (arena.js), `MK_RX`, `nxTop` (Streak Board). `SB_BUILD` in the Streak Board looks unused but `track_snapshot.py` stamps it on every logged pick: keep it.

# NBA power page records (Jan 1, 2027)

`nba_ranks()` adds the games graded since the power file was made, so the records are current each morning instead of after the afternoon run.

# Live scores timed to ESPN's own refresh; Arena and ticker share one set of scores (Jan 1, 2027)

The owner asked for a better way to keep live games accurate.

- **Timing:** every ESPN feed is rebuilt every 10 seconds, and each answer says how many are left (`max-age`). `nextDue()` asks again just after that, so an update shows about a second after ESPN has it. Used by the ticker, Home, the sport pages (`schedule()`) and the Arena. Multiview still polls every 20 seconds.
- **One set of scores:** the Arena's own loop is gone. It uses Home's `homeLg()`, so each sport lands on its own, and a saved or late answer never replaces a newer one. The plays for the game on screen have their own clock (`arSum()`).
- **Newest copy wins:** the Arena's score and clock now also come from the game summary when that is ahead (`S.hd`, `liveFix()`). If the plays are ahead, the ball spot, down and last play come from them (`arSit()`).
- **Bugs fixed:** soccer's clock counts up, so an old copy used to beat a newer score; a score taken off after review could come back from an old copy; one bad answer froze the Arena's plays until the page was reopened; a saved copy was stamped "just now"; plays could miss the end of a game for 10 minutes.
- **Arena header** shows the score's true age ("Updated 4 sec ago"), and says so if the plays fall behind.

# Team changes come from ESPN's rosters; three new nightly checks; ESPN outages contained (Jan 1, 2027)

The owner asked for these after the fourth audit.

- **Team changes:** new `scripts/rosters.py` compares every NFL, NBA, NHL and MLB roster with the newest box scores and writes `data/moved.json`. It matches on ESPN's player ids, not names. It replaces the injury-list rule from earlier today, which was copied in three places and only knew players on that list: it had 3 NFL moves, the rosters have 16. The Streak Board, War Room and `fantasy_build.py` read the file, and an entry stops counting once the player's newest box score is for the new team. Runs in Live Lines (at most every 3 hours) and Player Splits. If ESPN is down, the last list stays.
- **Nightly checks** (`page_test.py`): War Room's NFL, NBA and NHL records against ESPN's standings; players on War Room, the Streak Board and the fantasy file against ESPN's rosters (a day's grace after a trade); NBA power ranks against the day's full ratings file. Each one failed when the old bug was put back.
- **War Room:** each ESPN address now switches off on its own after three failed requests in a row. Before, one failed coach lookup stopped NHL results, team colors and injuries too.

# Traded players, NHL records and retries (Jan 1, 2027)

Fourth audit: all three repos, the CSVs and the Season Tracker's Summary tab.

- **Traded players** stayed on their old team until they played for the new one, because the team came from the last box score. Anthony Davis had 8 Washington props on the Streak Board for Jan 1 after his trade to Golden State. The Streak Board (`moved` in `buildBoard()`), War Room (`traded()` in `build.py`) and the fantasy file (`traded()` in `fantasy_build.py`) now use the injury list's team when it is that name's only entry and newer than his last game. Football needs the same position too. The rule is the same in all three: change one, change all. A traded player who isn't on the injury list still waits for his first game.
- **War Room NHL:** results were read from Oct 1, but the season opened Sep 29. Eight games were missing, so 15 teams had short records. It now fills any day where the box scores have a game the results file doesn't.
- **War Room** downloads retry up to 4 times (GitHub's 429/503 errors failed the Dec 27-29 builds). Picks attach by game id first. Ties sort the same way on every build.
- **NBA power ranks** could come from the morning `_early` file instead of the day's full one (New York showed 3.3 instead of 0.1). `nba_ranks()` now prefers the full file. Dec 31 rebuilt.
- **Results:** SOU-ORE, Dec 16, closing-line file corrected to 84-100. Its grade didn't change.

# Failure emails and publish-after-model now work (Jan 1, 2027)

Third audit. GitHub never starts a `workflow_run` job for a run started with the job token, and the Clock starts nearly every job. So "Email alerts" missed every automatic failure (about 15 since Dec 24 went out with no email), and new picks waited for the next :07/:37 publish. The 5:47 PM NBA lock reached the site after 6:00 tip-offs. Each Clock now checks finished runs once a minute (`notify.sweep`): it emails failures, closes the issue when the job works again, and on the dashboard starts a publish when one of the models `publish.yml` follows is done. Same change in Streak Board and War Room.

# NBA and college season odds used yesterday's records (Jan 1, 2027)

Third audit. `season_sim.py` runs at 4:41 AM, before the schedule file has last night's finals, so 19 NBA teams were a game behind and college conference odds missed the night's results. `catch_up()` now adds the last three days' finals from ESPN. The NBA Cup final no longer counts in the sim (Boston 25-8, San Antonio 30-6), and canceled college games are no longer played out. New nightly check in `page_test.py`.

# Golf player stats stopped updating at New Year (Jan 1, 2027)

"Team Stats Sources" failed on Jan 1. `pgastats()` counted only this year and last, so on New Year's Day most of the field fell under its minimum and the file was refused (the old one stayed up). It now uses the newest season with 5+ events, looks back two years, and skips a finished event.

# Soccer picks follow the Vegas favorite (Jan 1, 2027)

The owner's OK. When the soccer model picks against the market, the pick becomes the team with the better market chance to win, draw aside (`market_layer.follow_soccer`, games from Jan 1 on). Cards say "Follows Vegas" and keep the model's own team and %. `data/soccer/` still holds and grades the model's own side, so it is judged on what it said. The draw % now comes from the same place as the win %, so the three chances add to 100. UFC still doesn't follow. The early-line tests (Early Lines, Sunday NCAA openers) are untouched.

The Weekly NCAA Results Report task (Claude) now asks ESPN for one date at a time and reads the new moneyline spot.

# Second data audit: soccer, UFC, golf, baseball, the test logs, the sims and every page (Jan 1, 2027)

The owner asked for another pass. This one covered what the first didn't: soccer, UFC and golf grading, the side-by-side logs, the sims and brackets, defense ranks, fantasy averages, streaks, and the text of 133 page views in a phone-size browser.

- **Moneylines:** ESPN's scoreboard dropped `homeTeamOdds.moneyLine`; the price is in `moneyline.home.close.odds`. `soccer_model.py` only read the old spot, so all 50 soccer picks had no Vegas % and no Agree/Disagree. Same fix in `nfl_live.py` (the NFL line log had no pick-time moneyline since Dec 23). The Thursday college task's instructions had the old spot too. Any new reader needs both.
- **CFP odds** replayed finished games, so Tennessee, Indiana, Texas Tech, Boise State and Miami still had title chances. `season_sim.py` now reads the real results (`finals()`), and the March bracket does the same once the field is official (`results` and `through` in cbb_bracket.json).
- **Second opinion (BPI/FPI):** NFL games were never graded (nicknames vs abbreviations, the same bug the bets had). 46 graded.
- **Early lines:** a game with no closing price caught stayed open for good (SJ-WPG, Dec 28). It now grades with no line move. FDU-Villanova's final corrected to 59-78.
- **"Picks aren't in yet"** gave old times (NHL "2-3 PM" when they post about 9:40 AM). The times now come from the jobs' UTC clock, so they follow daylight saving.
- **Saving:** War Room's and Streak Board's save-and-retry loops quit after one failed push (`git rebase --abort` under `bash -e`). One Kalshi update was lost Dec 31.
- **War Room** win chances could add to 101%.
- **New nightly checks:** every sport's picks have a Vegas %, and the CFP odds know who is out.
- **Soccer history:** the 31 matches graded before the fix got their Vegas % from DraftKings' closing price on ESPN (`Vegas Source` = close; later rows are the pick-time price), so soccer counts on the model-vs-market page. In the Premier League side-by-side, 13 graded matches never got a market line because football-data.co.uk posts odds after the score; `next_models.py` now fills them when they arrive.
- **Sunday NCAA Opening Lines** (Claude task): one ESPN date per request, and the new moneyline spot.

# Data audit: every file, sync and grade checked (Jan 1, 2027)

The owner asked for a deep check of the CSVs, the three repos and every sync, with fixes. About 3,000 graded games were compared with ESPN's finals, every college hoops and NBA closing line with its source, every prop with its box score, and the Season Tracker with the Drive sheets.

- **College football picks used opening lines through the bowls.** The Thursday Claude task read the "Open" column on covers.com (Memphis-Louisiana Tech: LT -2.5 saved, Memphis -10.5 real). 16 bowl picks were 2+ points off. The rest of Week 19 was re-priced. The task now reads ESPN's current lines a day at a time and checks each against data/lines.json; Covers is only a backup, never its Open column. The nightly Page Test now compares each pick with the line that morning. The bowl picks already graded keep the numbers that were published, so that stretch of the against-the-spread and line-movement record is measured from openers.
- **Season Tracker:** the jobs wrote numbers as text, which Sheets skips, so the win % ranges covered 1,770 of 3,352 picks. 8,770 cells converted, and `scripts/logcells.py` keeps them numbers. Added rows for college hoops and NHL, one missing game (SLU-SMC, Nov 20), and Week 15 NFL Vegas %, totals and leans.
- **Results:** four college hoops finals fixed (Princeton beat St. Thomas 77-76 on Nov 28, so that pick is a loss), and 16 November closing lines that were saved with the sign flipped. Ledger is 1,873-505.
- **Bets:** NFL bets never settled, because picks use nicknames and the history uses abbreviations.
- **NBA records** no longer count the Cup final (Boston 25-8).
- **Multiview widget:** opening the dashboard on a device with no games picked wiped the widget's list. An empty list is now sent only when it's cleared on purpose.
- **War Room:** NHL records and form were missing for all 32 teams (ESPN refuses date ranges now; results are read a day at a time), and neutral-court games counted as home or road for 246 college teams.
- **New nightly checks (page_test.py):** last week's results against ESPN's finals, every saved result in the history, and stale college football lines.

# NFL playoff picks, and a Monday update for the college title game (Jan 1, 2027)

- The NFL job used to quit after Week 18: no playoff picks, and Week 18 was never graded. Now `playoff_round` in `scripts/nfl_weekly.py` treats each round as a week: 19 Wild Card, 20 Divisional, 21 Conference Championships, 22 Super Bowl (no home edge). Files keep the same names (`2026_wk19_wed.csv`), so the site, tracker and Tuesday report read them as they are.
- **Clock:** Wednesday 7:36 AM, now through February, and Saturday 9:37 AM in the playoffs, because Wild Card and Divisional weekends have Saturday games. The Saturday evening run stays for the regular season. A round more than 7 days off waits, so Super Bowl picks come out that Wednesday. The week in between still grades the conference games.
- **Same model, ratings from regular-season games only.** Tested on the 188 playoff games of 2010-25, each predicted from what was known that week: average miss 9.75 points, Vegas 9.46; winners 66.0%, favorites 63.8%; 93-92 against the spread. Adding playoff results to the ratings didn't help (9.76).
- If the schedule feed has no next round yet, the run fails with a message instead of skipping quietly. `mode=test-playoffs` on the NFL Model action plays a pretend Wild Card week and saves nothing.
- **College football:** `cfb.yml` re-prices on January Mondays at 9:47 AM, live, saving only the `_upd` picks file. It does nothing when every picked game has started. The Thursday picks are still the graded ones.

# NHL lineups side by side, NBA picks lock at 5:47 PM (Jan 1, 2027)

- The owner asked whether NBA and NHL could do better, and said yes to both of these.
- **NHL:** `scripts/nhl_lineup.py` adjusts the live win chance for who's out (ESPN injuries) and the probable goalie. Logged beside the live model in `data/watch/next_nhl_lineup.csv` and shown on Best bets > Being tested. It feeds no pick. learn.py emails when it has earned the job.
- **NBA:** the 5:47 PM run now replaces the saved pick, spread, total and line log for games that haven't tipped (`lock_late` in nba_daily.py), so those are the numbers that get graded. Games before then keep the 3 PM pick. The 3 PM file is copied to `data/nba/three_pm/`. News-triggered re-prices lock nothing. The clock also runs it at 5:47 during daylight saving time now; it used to slip to 6:47.

# Best model records on Home (Dec 31, 2026)

- The owner picked mockup C with A behind the tap: a strip under the date with the three best records by winners picked, and the full standings when it's tapped (`mrData`, `mrHTML` in app.js, `.mr-*` in app.css).
- Only sports with 100+ graded picks this season and one in the last 60 days. It reads `data/history.json`, so it updates as games are graded. "vs Vegas" compares with taking the favorite in the same games. UFC (14-12) and soccer aren't in that file and don't have enough picks yet. Hidden when odds and picks are off.

# Retro look is now black-border trading cards (Dec 31, 2026)

- The owner switched from the orange soda sticker album (A3-4) to mockup **A1, Black border**. Same switch (`mgc_retro`), same pages; the old colors are gone (they're in git before this commit).
- **Look:** near-black page, black cards with a 2px cream edge, mustard lowercase Caprasimo headings, sunburst panels (CSS `repeating-conic-gradient`).
- **Home:** the lead's art sits on a sunburst. Also playing, Up next and Finals are cards with both team colors, time and pick (`fpStk`). Before a game the numbers are the model's projected score, and a line under Up next says so.
- **War Room:** the matchup header is two cards with each logo on a sunburst; Who's stronger has big ranks in team colors around the bar. CSS only.
- **Streak Board:** each player is a card with the streak as the big number, and a poster on top for the longest streak in the filtered list (games that haven't started only; `.rb`, hidden unless Retro is on).
- The page is dark again, so the light-page special cases were removed: `arDeep`, the darker chart lines and the regular logos (`lgDir` is always 500-dark).
- BUILD 2026-12-31-rt5 (rt4, plus a fix: on a card with no pick yet, the + button sat on the start time).

# NBA opening-line paper test (Dec 31, 2026)

- The owner asked for an early-line test in every sport. Only the NBA held up, mostly October to December, and he said yes to tracking it on paper.
- **Rule, fixed before any game it's graded on:** the model is 2 to under 4 points off the first line posted, using each team's last game's lineup, and neither team is on a back-to-back. Past: 215-160 in October-December, 409-355 from January on (2018-22 and 2024-26, opening lines).
- `scripts/nba_open.py` writes the ratings to `data/nba/open.json` during the daily NBA run. `early_lines.py` logs each new NBA line to `data/early/nba_rule.csv` and grades it. `watch.py` shows two rows on Best bets > Being tested.
- No star, pick, email or alert comes from it.

# Retro look: the Arena and every other page (Dec 31, 2026)

- The owner asked for the Arena and whatever was left. The Retro look now covers every page, the Arena and the scores ticker included. The regular look is unchanged.
- **Arena:** peach page; the scoreboard and field sit in a chocolate frame with a white sticker edge, and football gets green turf. Team colors on the page are darkened to read on peach (`arDeep` in `arHues`); the ones on the field and court are the same as before (`arHuesNavy`).
- **Ticker:** same scoreboard, brown instead of black.
- **Also fixed on the light page:** golf scores and the cut line, the Model vs Vegas race and golf lead charts (darker line colors), and the frame around the weekly issue.
- CSS is in the `html.retro` block in app.css. BUILD 2026-12-31-rt3.

# Game cards show the spread pick, like the Arena (Dec 31, 2026)

- The owner: the Ravens-Bengals card said CIN -10.5 and the Arena BAL +10.5. Both read the same saved pick; the card was showing the Vegas line, which looked like a pick.
- The closed card's Line spot is now **Spread pick** (`nxRowCard`): the saved pick, cover % before the game, covering or short by how much live, right or wrong after, with the Vegas line under it. Every sport with spread picks. Games without one still show Line. The opened card has a Spread pick box too (`gcFacts`).
- He asked which side has the better record. Graded picks in history.json, all sports: model side 1504-1457 (50.8%), taking the favorite every time 1393-1568 (47.0%). NFL alone: 75-68 against 80-63, but they only differ on 85 games (40-45), which is noise. Picks and stars unchanged. BUILD 2026-12-31-sp1.

# Model logic fixes (Dec 31, 2026)

- The owner asked for a logic check of every model and a backtest of known score formulas (points for/against averages, additive, multiplicative, Pythagorean with log5, Elo with margin, opponent-adjusted offense/defense). None beat the live models on held-out seasons and none added to the Vegas line. He said yes to three fixes:
- **NFL:** picks now come from the upgraded model (`nfl_next.py`). Better in 13 of 14 past seasons; since 2020 it missed by 10.01 points against 10.12 and had 65.8% of winners against 64.3%. Still no edge on the spread (900-913). The old model is still logged beside it, and `learn.py` goes back to it if it earns that.
- **Self-learning:** a model on the bench can now bring its past-season evidence (`PAST` in learn.py). It moves up after 60 live games that lean its way, once past and live together reach t 2.5. Once only; after a switch, live games alone decide at the old bar (150 games, t 3). Soccer still only sends an alert.
- **College hoops home court:** 4.4 points in October and November, 3.4 in December, 2.9 from January (`cbb_home` in next_models.py). It was 3.6 all season. Cuts the miss by 0.017 points a game on 2022-27, better in all 6 seasons. Ratings are still fit with 3.6, as tested, and the old model it's compared with keeps 3.6. Early lines and the title-odds sim use the same numbers.
- Win chances on the site barely move: they follow the market. Projected scores and the model's own number do change.

# Retro look: the sticker album layouts (Dec 31, 2026)

- The owner said yes to the mockup's layouts. All of it is on only with the Retro look; the regular look is untouched.
- **Home:** Also playing, Up next and Finals are stickers in team colors (`fpStk`, called from `fpRow`). A game that hasn't started is a dashed empty slot. The lead story is a tilted sticker.
- **Sport pages and War Room's list:** closed cards have a white sticker edge and a small tilt; opened cards sit straight.
- **War Room, Who's stronger:** the better rank gets the sticker and the other team an empty slot; an even area leaves both empty. Tapping an area still opens its stats. CSS only.
- **Streak Board:** the last-10 marks are stars. CSS only. BUILD 2026-12-31-rt2.

# MLB weekly report on GitHub (Dec 31, 2026)

- New workflow "MLB Weekly Report" (`scripts/mlb_report.py`), Mondays 10:41 AM Central, March to November. It replaces a Claude task that had been off since the World Series.
- Reads the week's saved picks and grades, adds closing run lines and totals (ESPN) and who really started (MLB box scores), and writes `data/mlb/reports/<monday>.md`, `_report.csv` and `_ideas.csv`. A short summary is emailed (one GitHub issue, a comment a week).
- Ideas need 40+ games and a clear gap. Splits are judged against the win % the model gave them, not raw records, because favorites should win more often.
- Not carried over: the PDF, and the web search on why the biggest misses missed. Starter changes and extra innings are noted instead.
- To test it: run the workflow by hand with a past Monday. It replays that week and saves nothing.

# Retro look switch and What's New (Dec 31, 2026)

- The owner picked "orange soda" from the sticker-album mockups and asked for an on/off switch like the ticker's. **Menu > Tools > Retro look**, off by default. One setting for the dashboard, War Room and Streak Board on each device (`mgc_retro`; `Retro` in each site's code, keep the three alike).
- It's colors, lettering and sticker edges only: `html.retro` at the end of app.css swaps the color variables. Same layouts and numbers. The header and menus get their own set of variables (white on orange). The Arena and the LED ticker stayed dark at first; they have the look too since rt3 (`Retro.apply` runs in `render`). ESPN's regular logos are used in place of the dark-background ones (`lgDir`).
- New styles should use the color variables. A hard-coded color needs an `html.retro` line too.
- **What's New** (menu, route `#/new`): what each new feature does, from `data/whatsnew.json`, with a badge on Menu until it's opened (`mgc_newseen`). Add an entry there, with the next id, for every feature the owner can see.
- BUILD 2026-12-31-rt1.

# MLB model on GitHub (Dec 31, 2026)

- The MLB model was still a Claude scheduled task, and it had been off since the World Series, so nothing was set for 2027. It now runs as the workflow "MLB Model" (`scripts/mlb_daily.py`): 9:38 AM Central daily, March to November, with a safety run at 11:08 AM that does nothing if picks are saved. Spring training is skipped.
- Same model code, downloaded from Drive and checksum-checked every run. History is four Retrosheet seasons (2023-26 for 2027), cached between runs; this season comes from MLB's stats API in 2-day pitching windows.
- Starters come from MLB and are checked against ESPN's list. A mismatch is written on the pick. If a club hasn't named one, the longest-rested arm who started in the last 9 days is used and labeled "projected".
- Saves `data/mlb/` picks, power, results, clv and record.json, and fills the Season Tracker. `pk_mlb` in publish_data.py reads those first, with ESPN ids (doubleheaders) and projected scores.
- Checked by replay (run it by hand with a date; it saves nothing): Oct 27 matched the old task's saved sheet (MIL 51.9%, 4.6-4.0, total 8.8). Full slates on Apr 4, Jul 5 and Aug 15 priced all 45 games and went 21-24, too few to mean anything.
- Not carried over: the daily PDF and workbook, and the web search for injury news (the model never used injuries).
- Page Test, Email alerts and System status now cover it. BUILD 2026-12-31-mlb1.

# New game cards on every sport page (Dec 29, 2026)

- The owner: the War Room look was good but "the model info seems to be getting lost". He picked "B1" from the mockups. The closed card (`nxRowCard`) now has two team-color bands with the projected score big, War Room's area bars beside them, then the winner and the over/under side by side, then line, weather and Coinbase price. Quarterback changes, players out and playoff stakes sit at the bottom. Live: score, live win chance, points left to the total. Final: each pick marked right or wrong.
- The over/under side shows for every sport because he asked for it, including the ones where leans are off. It is the model's total against the total at pick time, the numbers history.json grades, with this season's record under it (`wcRec`). The published leans, alerts and star rules are unchanged.
- College football's projected score now adds up to the model's own total. It used to split the Vegas total, so it disagreed with the over/under on the same card.
- Sports without War Room ratings (baseball) get the same card without the bars. Page Test reads the cards in five sports.
- Weather: a page with more than 40 games (bowl season, college Saturdays) loaded no forecasts for closed cards. Games in the next three days load now. BUILD 2026-12-29-gc2.

# Sports sheet loads its own game counts (Dec 28, 2026)

- The owner: the phone's Sports sheet used to show games today and how many are live. The counts came from Home's scores, so they were blank whenever the site opened straight to a sport. The sheet now loads them itself (`spTick`, `spCount`) and keeps them current while open. College hoops counts every Division I game, not just the top 25. Long names wrap. BUILD 2026-12-28-sp2.

# First publish of the day at 8:07 AM (Dec 28, 2026)

- College hoops picks are made at 8:11 AM CT but the first publish was 9:07, so they showed an hour late. Publishing now starts at 14:07 UTC (8:07 AM CST, 9:07 AM CDT), then every 30 minutes as before.

# Full schedule on every team page (Dec 28, 2026)

- The owner: tap a team's name on an open game card and its page now starts with the whole season's results, newest first, with home and away splits and the record after each game (`teamSched`, `teamSchedHTML`). Coming up is the other button. Baseball shows the last 20. It used to show five results.
- ESPN's plain schedule is only part of a season (just the bowl in bowl season, next year for baseball in winter, results only for soccer), so the other parts are fetched and merged. Ties and draws used to show as losses.
- Opponents are links to their own page. Back (phone or on screen) returns to the last team, then to the card, with the day, the open card and the place on the page kept (`teamPop`). It used to skip the sport page. BUILD 2026-12-28-ts1.

# The weekly issue on Home, football field without tabs, Tools folds (Dec 27, 2026)

- The owner picked the magazine mockup for Home. `scripts/weekly_issue.py` (a step in publish.yml) boils last week's graded picks, Sunday to Saturday, down to `data/weekly.json`; a new issue starts on Sunday once Saturday is graded and is rebuilt all week as late grades land. NFL weeks graded in data/nfl/results but missing from history.json are added. `znCard` is the cover on Home, `znRead` the full-screen pages: one at a time on a phone, two side by side from 640 px. Swipe, tap, arrows; Back or X closes it. Hidden with betting odds off, under 20 graded picks, or when the file is over 11 days old.
- Arena football: the Show and Plays buttons are gone. The field is always the current drive (the last one after a final). Every drive and Every play are still at the bottom of the page.
- Menu: everything under Tools folds, switches included (`nxTools`). It remembers open or closed. On a phone the menu's last item no longer sits behind the bottom bar.
- Season Tracker football sync: it had only ever run in shadow mode, because the clock starts it without inputs and the input's default (shadow) beat MODE: live. The default is live now, with the owner's OK. BUILD 2026-12-27-zn1.

# Ticker: every game is fresh as it scrolls in (Dec 27, 2026)

- The owner: "each time a team goes by on screen it's updated." `tkWatch()` looks half a second at a time at what is about to scroll in; a live game whose sport's scores are over 7 s old gets them fetched again first (`tkFresh`). ESPN's own copy can still be up to 10 s old.
- The Arena never redrew the ticker, so scores there stood still until the page changed. Fixed.
- Games are patched one at a time in the moving strip, so it no longer jumps on an update. A score that changed since you last saw that game flashes as it comes into view. BUILD 2026-12-27-tk2.

# Arena: the game as a story, with more filters (Dec 27, 2026)

- The owner picked a mix of two mockups: the scoreboard's navy, steel and amber with the newspaper's type and layout. Order: sport tabs and the Red zone / Score alerts switches, game filters, the games as columns, a headline and one line under it, the board and field in one steel frame with the filters attached, the last play, then The picks, How it's swinging, The leaders, The box, and buttons for every drive / play / shot zones. Two columns on an open Fold, a side column on a computer.
- New filters: games (Live, Close, My teams, Upsets, Finals, Later today); football drives (This, Last, Scoring, All) and plays (Runs, Passes, 20+ yards); basketball made / missed / 3s, one player, last five minutes of a close game; hockey on goal / goals, one player. Every older filter stayed. Filters reset when the game changes; the game filter is remembered.
- `arPair` / `arHues` / `arMarks`: one pair of team colors for the board, bars, chart and shots, lifted for contrast on navy. Two teams with the same color: one switches.
- The headline reuses Home's `fpHead`; the line under it is `arSub`. The Hot zones view and the Shot zones table now use the same three areas. `?oldboard` is gone. BUILD 2026-12-27-gs2.

# Arena: the scoreboard is on the field (Dec 27, 2026)

- The owner picked "stadium boards" and kept the logos. `arBoard()` replaces the header above the page and stands on the surface: on legs behind the football field, on the court's and pitch's apron, in the rink's boards, on the outfield wall. Logos, faded crests, records, timeouts and the line score are all on it, plus one strip: down and distance, scoring runs, goal scorers, the count, or the TV channel. The filter buttons sit under the surface.
- Side colors use a team's real color before black, white or silver (`arBdCol`). No goal posts (the owner took them off). `?oldboard` brings the old header back. BUILD 2026-12-27-sb3.

# Menu rail on desktop, new phone menu order, status page fixes (Dec 27, 2026)

- Phone menu: Home, Sports, Arena, War Room, Brackets, Menu (Multiview is in the menu). Brackets has its own bracket icon.
- Desktop with the menu hidden (`html.sbh`): a slim rail (`#nxrail`) stays on screen while the page scrolls: Menu, Home, Arena, War Room, Brackets, Multiview, Props and the in-season sports with live dots. Menu slides the full menu out beside it; `[` still pins it.
- Defensive splits failed four times over Christmas because the newest college game was Dec 23. The stale check now fails only if ESPN shows Division 1 finals the data is missing.
- System status: an old daily NBA, college basketball or baseball file is timed from the first game finished after it was made. No games since = green, and it says so.
- Google Drive and Sheets downloads retry on 429 and 5xx errors (a single 503 failed a publish run). BUILD 2026-12-27-nv2.

# Home's back page: box scores, standings, the wire, the picks desk (Dec 27, 2026)

- The owner picked four of eight ideas for the bottom of Home. Two newspaper columns from 700 px up, one column on phones (`.bp`).
- Box scores (`bpBox`): today's finals, or yesterday's until one ends. Line score by period, football's passing, rushing and receiving leaders, each team's best in other sports. Followed teams first, five shown, a button for the rest. `team()` now keeps ESPN's per-team leaders (`lead`).
- Standings (`bpStand`): NFL, NBA, NHL, MLB, EPL, MLS, from ESPN every 30 minutes. Followed teams' divisions first, a button for all. The sport is remembered (`stlg`).
- The wire (`bpWire`): ESPN stories tagged with a followed team (at most three teams tagged, no video clips, five days), refreshed every 15 minutes. League stories fill in when there are few.
- The picks desk (`bpDesk`): winners only, from `history.json` plus finals not graded there yet: today, yesterday, seven days, season, by sport, and one pick for today. Hidden with NOODDS. BUILD 2026-12-27-bp2.

# Brackets page rebuilt; Home ends with My teams and Last night (Dec 27, 2026)

- The owner took Who to root for and the playoff bracket off Home. The Home bracket is now the Brackets page: one button each for NFL, CFB, CBB, NBA and MLB, in Home's newspaper type (`html.fp` is on for both pages). College football keeps the CFP picks and advance odds under it, college basketball the region odds and his own Final Four and champion picks. The old two-button page, its text-only model bracket and the region columns are gone.
- Menu: Brackets sits under Player props with a trophy icon.
- Page Test opens all five brackets. The Next up box still uses `season_sim.json` "root" for what an NFL game means to followed teams. BUILD 2026-12-27-bk1.

# Home: old newspaper type on team colors (Dec 27, 2026)

- The owner asked for color options, then "mix B and D": the pink paper is gone. Home keeps the dashboard's navy, the lead story sits on the leading team's color (`fpFlood`: the leader's color, or a followed team, the pick, then the home side when nobody leads; real colors before gray or white; darkened until white type reads easily), and the type and columns are an old newspaper's: a blackletter nameplate, Playfair Display headlines, PT Serif text, double rules, column lines on an open Fold.
- Team logos on Home are ESPN's dark-background versions again. BUILD 2026-12-27-fp4.

# Home: the front page (Dec 27, 2026)

- The owner picked mockup 6 ("Front page"). Home is a sports page on pink paper (`html.fp`, only while Home is open; every other page stays dark). It replaces the lanes, the top-game card and Biggest recent swings.
- The lead (`fpLead`): a big headline, then the play that moved ESPN's win chance most drawn on the field (`fpArt`: passes arc, runs stay on the grass; under 10 yards the drive is drawn instead), the score, the win-chance line and, in football, this drive. Other sports show their court, rink or pitch with the latest shots.
- Which game leads: `hhPick` as before (a followed team unless it is a blowout, else the best close game), now with a lift for a fresh big play (`fpScore`).
- Headlines are rules, not AI (`fpHead`): score, clock, lead changes and the biggest hole each side was in (`fpRun`), and the model's pick for upsets.
- Three more stories keep their places for 3 minutes (`S.hh.sec`), then Also playing / Up next / Finals rows with picks, value stars, weather and the + for Multiview, and a black Next up box with what an NFL game means for followed teams.
- Tabs (Live, Today, each sport) are unchanged. My teams, Who to root for, the bracket and Last night moved onto the paper with ESPN's light-background logos. The play shown is one that helped the team ahead. BUILD 2026-12-27-fp2.

# Home: the board covers every sport (Dec 27, 2026)

- One field became the game board (`bdData`, `bdHTML`, `ofLane`): tabs for Live, Today and each sport with games. Each lane has its own field, court, rink or pitch. Football shows the drive and ball; basketball, hockey and soccer the latest shots (`shots` in arena.js); baseball the bases. ESPN's win-chance wave where it has one.
- Live opens first; the choice lasts until the page is closed. Up to 12 live lanes, the rest as small cards. A sport with nothing live shows its next six games as lanes. Up next and Final are cards under the lanes, so the old Today section (and its + Multiview buttons, weather and value flags) lives here now.
- The single top game leads only when fewer than two games are live. Tap-to-pin is gone: a tap opens the Arena.
- My teams: the odds labels no longer overlap on phones. BUILD 2026-12-27-bd1.

# Home: One field with momentum graphs (Dec 27, 2026)

- The owner switched to mockup 2. With two or more football games live, Home opens on `ofHero`: a lane per game (drive, ball, clock, down and distance, score, win %, pick) on one set of yard lines, ESPN's win-chance wave under each, then the biggest recent swings. A tap opens the Arena. Up to 8 lanes (followed teams, then the best games), in a fixed order; the rest are cards under Today.
- With fewer than two football games live, the single top game from the entry below leads, so nothing there was removed.
- Data: each lane's ESPN summary about every 90 s, one request at a time; the scoreboard moves the ball, score and newest win % every 12 s.
- `arWPs` smooths ESPN's one-play win-chance glitches, so they no longer show as swings. BUILD 2026-12-27-of2.

# Home: Center stage + momentum (Dec 27, 2026)

- One game leads Home on its Arena field, court, rink or pitch (`hhHero`, `homeSurf` in arena.js), with ESPN's win-chance wave and the three biggest swings. Live games under it are larger cards with the ball and their own wave (first 8; the rest stay small). Tapping one puts it on top (`mgc_hhpin`), "Back to auto" undoes it.
- Which game leads (`hhPick`): a game he tapped until it ends; a followed team live unless it is a blowout (2.5 scores: 17.5 points in football, 15 in basketball, 3 goals); the best live game (`hhScore`: closeness, counting more the later it is, with a small lift for the NFL and ranked teams); his next game today or the next to start; today's closest finish. A new leader needs 3 minutes and a 25% better score.
- Data: the leader's ESPN summary every 15 s, other live cards one at a time about every 3 minutes, nothing while the page is hidden.
- My teams: NFL odds (playoffs, Super Bowl, win it all) show as bars. BUILD 2026-12-27-hh1.

# Arena: picks and momentum up on phones (Dec 27, 2026)

- Phones (under 600 px): field, Model picks, Momentum, then the details card and the Model tracker. Wider screens keep their two columns.
- The "This drive" card is gone everywhere (the field and Drives already show it). Long team names wrap in the score header on an open Fold. BUILD 2026-12-27-ar3.

# Arena: one Game details card; Multiview off Home (Dec 27, 2026)

- Arena: the drive chart, play-by-play and game leaders are one card right under the field, with Game stats / Drives / Plays buttons (Game stats first, last choice remembered). `arGameCard`. Team stats for every sport moved there from the side column; football has a new comparison from ESPN's box score (`arFBStats`).
- Home: My Multiview is gone. Its own tab is unchanged. BUILD 2026-12-27-gc2.

# Arena on an open Fold (Dec 27, 2026)

- Between 600 and 1099 px wide the Arena uses the desktop's two columns: a shorter field, court or rink on the left, picks, tracker, momentum and drive on the right. Phones and desktops are unchanged. BUILD 2026-12-27-af1.

# Clock on Home's game cards (Dec 27, 2026)

- Live cards in Today cut the clock off ("5:50 - 2n"). It reads Q2 5:50 now (P2 in hockey, H2 in college hoops), "Half" and "End Q2" (`hxClock`). Anything longer wraps. BUILD 2026-12-27-hc1.

# Ticker and Home scores keep up (Dec 27, 2026)

- The owner: "Check ticker update interval. Some games are behind." ESPN's feed was current (six live NFL games matched their game pages; its own copy is up to 10 s old). Home was the slow part: every sport reloaded together every 45 s (5 min with nothing live), nothing showed until the slowest sport answered, and a reload that came due while the page was hidden was skipped and never set again, so scores froze until a page change.
- Home now keeps a clock per sport (`homeEvery`, `homeLg`, one `homeTick` heartbeat): 12 s with a game live or about to start, 2 min with games to come, 5 min otherwise, and right away when the phone wakes or its signal returns. Each sport shows as soon as it lands. An older copy never replaces a newer one, and Home uses the same `liveFix` as the sport pages.
- "Updated" on Home is the age of the oldest live sport on screen.
- Arena: every sport with a live game refreshes every 12 s (was up to 60 s for the ones not on screen).
- Home no longer downloads headlines it never showed. BUILD 2026-12-27-tk1.

# Keep screen on (Dec 27, 2026)

- The owner asked for the phone's screen to stay on while the dashboard is open. **Menu > Keep screen on**, off by default, uses the browser's Screen Wake Lock. It lets go when the page is hidden or closed.
- One setting for the dashboard, War Room and Streak Board on each device (`mgc_awake`; `Awake` in each site's code, keep the three copies the same). War Room inside the dashboard is covered by the dashboard's hold.
- BUILD 2026-12-27-aw1.

# Easier to read (Dec 27, 2026)

- The owner sent a screenshot of the line movement chart (letters stretched sideways) and asked for a check of the whole dashboard.
- **Line movement:** the start, each change and the current number are written on the chart in normal letters, with a plain summary above (Total 42.5 → 40.5, down 2). A line that never moved is one sentence, no chart. Rating trend charts use the same code.
- **Rule for charts:** never put text inside an svg with preserveAspectRatio="none". Labels are HTML over it (`chLab`), strokes use vector-effect: non-scaling-stroke. Fixed the same way: Trend and Model vs Vegas race on Track record, and the sim histogram.
- **Text size:** nothing under 11px, except marks drawn on the Arena field. It was 9 to 10.5px in 78 style rules.
- **Contrast:** CFP "PICK" tags, projected bracket teams, Home's sport counts, playoff path arrows, race line colors.
- **Track record:** Model vs market shows labeled numbers per sport in place of run-on lines. Tile notes wrap instead of cutting off.
- Opened game cards keep 12px from the card's edge (was 2px). Long college names wrap.
- No model, pick or star changed. BUILD 2026-12-27-rd1.

# NFL what-if simulator + totals tracking (Dec 27, 2026)

- **Season odds > NFL > What if** (whatif.js, loaded when it first opens): tap winners for the games left and see how playoff, division, #1 seed and title odds move. 20,000 seasons run in a background worker on the device. Picks are kept on that device. Finals since the nightly run are read from ESPN and locked in. "Favorites win" fills the week that's open. Regular season only.
- Its data is data/nfl_whatif.json, written nightly by season_sim.py. `core()` in whatif.js is a copy of scripts/nfl_tiebreak.py: **change one, change both.** Checked: same seeds and champion as the real 2020-25 seasons, within 0.8 points of the nightly odds.
- **Totals CLV** (scripts/totals_watch.py, part of the Watch List job): for each league, did the total move toward the model's side after the pick was saved, and the over/under record at that number. Best bets > Being tested. NHL closing totals are kept in data/early/log.csv from Dec 27 on. Soccer is not covered: no closing totals are kept.
- **NHL over/unders** are in model_eval.json and on the History scorecard (81-62 at the start).
- **NFL wind unders** joined the watch list: 10+ mph in the last forecast before kickoff, bet under at that total. Counts games from Dec 28. nfl_totals.csv has a new last column, under_odds. The past record (354-261 since 2016) is at closing totals on recorded wind, so the live test decides.
- No model, pick or star changed. BUILD 2026-12-27-wf1.

# NFL playoff path (Dec 27, 2026)

- **Season odds > NFL** opens on Playoff path: each team's odds to make the playoffs, reach the divisional round, conference final and Super Bowl, and win it. All / AFC / NFC, plus the old tables under By division. The team page has the new odds too.
- Same 100,000 seasons as the tiebreaker sim, then the bracket: better seed hosts, reseeding each round, neutral Super Bowl, home field 2.1, game SD 13 (`playoffs` in scripts/nfl_tiebreak.py). Once playoff games are final, their real results are locked in. Fed the real 2020-25 results, every round and champion match.
- **Arrows** = change since the latest week with a final began: the sim is re-run without that week's results, on that day's ratings (`chg`, `chgWeek`). Nothing extra is stored.
- NFL only. No model or pick changed. BUILD 2026-12-27-pp2.

# Home: Today shows every game at once (Dec 27, 2026)

- The owner: "make the today section bigger so I don't have to scroll sideways to see all the games." The cards are a grid now: 2 across on a phone, more on wider screens. The sport chips wrap instead of scrolling. The 30-game cap is gone.
- BUILD 2026-12-27-td1.

# NFL tiebreakers, playoff stakes, Power ratings (Dec 27, 2026)

- The owner said yes to three ideas from a look at ScapeGOAT's site.
- **NFL season sim uses the league's real tiebreakers** (scripts/nfl_tiebreak.py), where ties used to be a coin flip: division, wild card and seeding rules through strength of schedule; the points-based steps after that are still random. `python3 scripts/nfl_tiebreak.py games.csv` rebuilds every real playoff field since 2002: 48 of 48 conference brackets match, seeds and byes included. Season odds and Who to root for now read the same 100,000 runs (was 10,000 and a separate 100,000). The season.yml job installs numba for speed.
- **Playoff stakes** on NFL Matchup cards, and in War Room (card line plus a table on Who's stronger): `stakes` and `swing` on each game in season_sim.json `root`. The tag is the biggest swing in any team's playoff, division or #1-seed odds: 30+ points Very high, 15+ High, 5+ Medium, under 5 Low. Nightly numbers; it goes away once the game is final. Not a pick.
- **Power ratings** (menu > Tools, route `#/ranks`): NFL, college football, NBA, college hoops. Rating, change over 7 days, places moved, risers and fallers; offense and defense rank (NFL, hoops); rating with injuries (NBA). NBA and both college leagues count changes from Dec 24 only (PR_FROM), when their upgraded models changed the scale. If another league's model is switched, add its date there.
- No model or pick changed. BUILD 2026-12-27-pr1.

# Player props page replaces Fantasy (Dec 27, 2026)

- The owner: "Get rid of fantasy on my dashboard and replace it with the player prop."
- **Player props** (menu, route `#/props`, props.js): every upcoming prop from the Streak Board's export (streaks.json, every 2 hours) for each league it covers. One row per player with his best prop for the chosen sort: L10 hit rate, streak, chance, price. Tap for all his props, his projection and the test projection's chance (from the Streak Board's morning log), plus links to his player card and the Streak Board. Filters: league, stat, search, book lines only or estimated lines too. Games that have started drop off.
- It makes no picks and changes no model. The test projection is labeled as still being graded.
- **Removed:** fantasy.js, the Home Fantasy box and phone-bar button shown with betting odds off, the Fantasy Leagues and Yahoo connect workflows, scripts/fantasy_league.py, data/fantasy_league.json. Old `#/fan` links open Player props. With betting odds off, Player props is hidden.
- **Kept:** scripts/fantasy_build.py and data/fantasy_nfl|nba|mlb.json. The Yahoo projection on the player card reads them.
- Page Test: the college hoops count skips non-D1 games, like the page does (it failed on Dec 27, when all 4 games were against non-D1 schools).
- BUILD 2026-12-27-pp1.

# Early lines: every game priced as its line posts (Dec 26, 2026)

- The owner asked for the models to run in time for the early line. The full models run at fixed times (NFL Wednesday 7:36 AM, NBA 10:07 AM and 3:07 PM, hoops 8:11 AM), while lines post earlier: hoops and NBA the day before, NFL more than a week out.
- **Best bets > Early lines** (scripts/early_lines.py, every 15 min inside Live Lines & Alerts): NFL, college football, NBA, college hoops, NHL. Each new line is priced from the model's newest saved ratings. The first price is written once to data/early/log.csv, then graded against the close and the result within 15 min of the final. Upcoming games are in data/early/board.json.
- **NFL**: new job "Early NFL" (scripts/early_nfl.py, 6:20 AM, 11:20 AM, 4:20 PM CT, Sep-Jan) projects this week and next with the upgraded margin and total models. nflverse refreshes about 4 AM CT, so 6:20 has last night's games. Playoffs use the power ratings.
- **Line tracker**: also reads next week's NFL games (ESPN's default page flips Tuesday night, which is when the tracker used to see them first), and now stores ESPN's opening number, neutral site and the final score.
- **How close is a ratings price to the full model?** Hoops 0.14 pts on average (951 games), bowls 0.03 (15), NBA 1.1 (123, lineup news), NHL 0.18 goals (24).
- **Replay on archived lines, Dec 2-25**, ratings on file before the line showed up, 3+ off: hoops line moved with the model 173, against 82, avg +0.66 pts, but 178-168 ATS (51.4%, below break-even). NBA 5-7, 14-9 ATS, too few. So early numbers beat the close in hoops; a profit is not proven anywhere.
- Unchanged: official picks, stars, records, the PDF, the locked hoops night-before test (5:41 and 8:41 PM). MLB, soccer and college baseball aren't on the board (MLB is out of season, soccer already prices games days ahead, college baseball has no lines).
- Line check no longer gives a home edge on neutral fields. BUILD 2026-12-26-el1.

# NFL totals: upgraded projection beside the formula (Dec 26, 2026)

- The owner OK'd testing a better NFL game total. scripts/nfl_totals.py starts from an opponent-adjusted scoring rating and adds pace, EPA per play, both starting quarterbacks, regulars who are out, wind, roof and division games. The points formula on the PDF, the picks and the O/U leans are unchanged.
- **Backtest** (each season predicted with weights from earlier seasons): 1,809 games, 2020-26, average miss 10.51 vs 10.73 for the formula and 10.31 for the line. Better than the formula in every season but 2017 (even) and 2022. Against the line it went 891-900 (49.7%), so it is not a betting edge and has no lean.
- Runs in the Watch List job (9:10 AM and 4:10 PM CT). Games are logged from Wednesday, updated until kickoff, then graded in data/watch/nfl_totals.csv (new, old, line). It shows on Best bets under "Upgraded models vs the old ones" as NFL totals, side by side. It never replaces the formula by itself.
- Who is out comes from data/injuries.json, wind from Open-Meteo (8 mph if the forecast fails). Weights are fixed in data/watch/nfl_totals_params.json; refit each August with `python3 scripts/nfl_totals.py --backtest --save`. `--test` runs offline checks.
- No page files changed, so BUILD and the PC copy stay as they are.

# Weather on the cards (Dec 24, 2026)

- The owner saw no rain on the Texans at Eagles card. The Matchup and List cards never showed weather, and an opened card's Weather box left rain out.
- Every outdoor NFL, college football and MLB card now has a weather line, amber when it matters (rain 50%+, storms, snow, ice, wind, extreme temperatures). Home tiles show the flag.
- The forecast covers the whole game (4 hours for football, 3 for baseball), not just the kickoff hour, and refreshes every 30 minutes. Rain and wind can show together; wind used to hide rain.
- The wind adjustment to football totals still uses kickoff-hour wind, as tested. Rain doesn't change picks.
- Also fixed: the All D1 button on college basketball did nothing. BUILD 2026-12-24-wx1.

# College basketball: Division 1 only, Top 25 first (Dec 24, 2026)

- Games against schools outside Division 1 are gone from the sport page, Home, Arena, ticker, search and Multiview's list. The list of 365 D1 teams is data/cbb_d1.json, rebuilt nightly by season_sim.py from the conference schedules. If it can't be read, nothing is dropped.
- The sport page opens on **Top 25** games (either team ranked, plus My teams and Multiview games) with an **All D1** button; the choice is remembered. Value picks, Best picks, My teams and search still look through all of D1. A day with no ranked teams shows all of D1.
- Home, Arena, the ticker and Multiview's list show Top 25 only. Worth a bet and the record still use every D1 pick.
- cbb_daily.py makes no new picks on non-D1 games. Already graded ones stay in the record. The night-before test (locked Dec 12) keeps its original slate. Team ranks count D1 only.
- BUILD 2026-12-24-d12.

# College baseball (Dec 24, 2026)

- New sport `cbase` (NCAA Division I baseball): scores, inning lines, box scores, team pages, Home, Arena, Multiview, Track record. ESPN path baseball/college-baseball. Off-season July to January; the season opens Feb 19, 2027. Until then the tab shows last year's final power rankings.
- **Model:** scripts/cbase_daily.py, workflow "College Baseball Model" (8:20 AM and 12:20 PM Central, Feb-Jun). Team ratings from results only, opponent strength solved for all teams at once. Backtest in PLAYBOOK.md section 9. Picks go to data/cbase/picks, results to data/cbase/results, and straight into history.json (not the Season Tracker sheet).
- **No stars and no follow-the-favorite:** ESPN has no college baseball betting lines, so there is nothing to compare with. If lines show up the picks file fills in Vegas % by itself; adding cbase to FOLLOW in market_layer.py is a separate decision.
- Not in the model: starting pitchers (not listed ahead of time). Not added: brackets, War Room, Kalshi prices, Worth a bet.
- data/cbase/games_<year>.csv holds 2021-26 results (scripts/cbase_history.py). Before 2026 ESPN only covered about 3,000 of the games.
- BUILD 2026-12-24-cb2.

# Email alerts, Worth a bet, NFL self-learning (Dec 24, 2026)

- **Phone alerts are gone** in all three repos (pick summaries, morning digest, star pings, Monday recap, failure alerts). The Multiview list still posts to its own ntfy topic; the Android widget reads it.
- **Email alerts instead:** scripts/notify.py + workflow "Email alerts". GitHub only emails whoever started a run, and the Clock starts nearly all of them, so failures never reached the owner. Now a failed or timed-out job opens an issue assigned to the owner, which GitHub emails (12 h apart at most); it closes itself when the job works. Model changes, star rule changes, ESPN feed problems and Clock problems use the same path. Issues are public: nothing personal goes in them.
- **Worth a bet** (top of Best bets): picks whose win % beats the Coinbase price plus the 2 cent fee. Gaps of 8+ are left out. scripts/bets.py logs the first qualifying price every 15 min and settles it from history.json into data/bets.json. Paper record only.
- **NFL now self-learns.** nfl_weekly.py logs both models' margins (data/nfl/both.json); when the upgraded model leads over 150+ games at t 3+, its margin replaces the old one in the workbook, so picks, win %, stars and the PDF follow. If the upgraded model fails to run, the old picks are used and the run reports it. About 16 games a week, so no decision before roughly mid-season 2027.
- **MLB starting lineups tested, not used** (PLAYBOOK.md section 9).
- **Page Test** now opens War Room too (one game per sport, every tab) and checks Worth a bet.
- **Removed:** MoneyLine feed (3 games and 0 props a day), the UFCStats feed (bot check since Dec 14, never used for picks), light and auto themes on War Room and Streak Board, the owner's name and PC path from code and notes.
- BUILD 2026-12-24-wb1.

# Picks follow the Vegas favorite (Dec 24, 2026)

- The owner OK'd it: when a model picks against the Vegas favorite, the pick shown is the favorite. Those picks went 121-134. Applies to games from Dec 25 on in NFL, CFB, NBA, CBB, NHL and MLB; not soccer (three-way) or UFC. Older results are unchanged.
- `follow` in scripts/market_layer.py turns the pick around in picks.json, `follow_history` grades history.json the same way. The model's own side stays in modelPick / modelWin, in every league's CSV files and in the Season Tracker, and model_eval.py still scores and calibrates that. Spread picks, projected scores and stars don't change.
- Open cards say "Vegas favorite, model leaned LAR 52%". NBA, NFL and CFB phone messages name the same pick as the dashboard. learn.py counts the switched games and sends an alert if the model's side starts winning them.
- Record lines in the NBA, NFL and CFB phone messages, the weekly PDFs and the Season Tracker still grade the model's own side. To undo: set FOLLOW to an empty set.
- BUILD 2026-12-24-fv1.

# Self-learning, and a three-site bug check (Dec 24, 2026)

- The owner: make the dashboard, War Room and Streak Board self learning, and update models when necessary.
- **scripts/learn.py** (new; end of the Watch List workflow, twice a day) grades the upgraded and old model on the same games. **College hoops, NBA and NHL switch by themselves** when the benched model leads over 150+ games with a t score of 3+, and can switch back the same way. College football (Drive) and soccer send a phone alert instead. College hoops ratings can also stretch or shrink (0.85 to 1.25) if projected margins run too small or too big, only when it wins on the newest 30% of 300+ games. An alert goes out if a live model slips against the line. State and history: data/learn/state.json; Best bets shows it under the upgraded models. `python3 -I scripts/learn.py --test` runs first; if it fails, nothing changes.
- Simulated seasons: equal models switched 3 of 200 times, a clearly worse model was rolled back 40 of 40, a better one promoted 38 of 40.
- Tested and not used: following the market when the model disagrees (134-121, not significant), and per-stat corrections for Streak Board props (log loss 0.6765 vs 0.6760 for the price alone).
- War Room re-tests its stat weights monthly (its scripts/relearn.py). Streak Board already refits its chance and its trust in the model daily.
- **Fixed:** Home's Today cards named the side the market-blended % favored, not the pick (a Rams pick, 21.3-20.4, read "Model SEA 63%"), and marked it right or wrong for that side. They now show the pick, like the score strip and the record.
- **Fixed:** jobs that ran out of time were "cancelled", which skipped the phone alert. Streak Board lost its Dec 22 log this way. Alerts now cover timeouts.
- BUILD 2026-12-24-sl1.

# College hoops, NBA and NHL switched to the upgraded models (Dec 23, 2026)

- The owner OK'd it. Picks, win %, spread picks and power ratings now come from the upgraded versions. Formats and page layouts are unchanged; picks already posted were not touched.
- **College hoops:** cbb_daily.py builds the ratings (next_models.cbb_net) and hands them to predict.py in Drive. **NBA:** the upgrade is inside predict.py in Drive, turned on by NBA_LINES. **NHL:** nhl_daily.py adjusts for back-to-backs, and the projected goals and puck line move with it. The "Why" line names the new reasons.
- If an upgrade can't run, the old model fills in and the phone gets an alert.
- data/watch/next_<league>.csv now holds new (live) against old for every lined game. scripts/nba_next.py removed.
- The night-before college hoops test (locked Dec 12) keeps the old model. BUILD 2026-12-23-lv1.

# Upgraded NBA, college hoops, NHL and soccer models, side by side (Dec 23, 2026)

- Four more sports tested the way CFB was. All four have an upgraded version that beat the live one on unseen seasons; MLB had nothing. Results in PLAYBOOK.md Section 9. Live picks are unchanged.
- **scripts/next_models.py** (college hoops, NHL, Premier League, MLS) runs inside the Watch List workflow. **scripts/nba_next.py** runs as an extra step in the NBA workflow, after the live picks, on the same lineups and injuries; if it fails, the live run is not affected.
- Each game is logged once before it starts in data/watch/next_<league>.csv and graded beside the live model and the line. Best bets shows "Upgraded models, side by side".
- New data files: cbb_next_state.json (end-of-2025-26 ratings; rolls forward each November), cbb_lines.csv and nba_lines.csv (closing lines this season), cbb_teams.json (team id map). CollegeBasketballData: one call per run.
- Watch List's afternoon run now goes through June. BUILD 2026-12-23-nm1.

# College football switched to the upgraded model (Dec 23, 2026)

- The owner OK'd it. The Drive script build_ratings.py now carries a copy of scripts/cfb_next.py, so the Thursday picks, the Sunday opener run, the site's CFB ranks, the playoff odds and the GitHub shadow run all use it. picks.py, params.json (win % spread 15.25, home field 3.5 / 2.5) and every sheet format are unchanged. Picks already posted were not touched.
- It reads two files here: data/watch/cfb_next_state.json and data/watch/cfb_lines.csv. The Watch List's morning run adds each finished game's closing line to cfb_lines.csv. If either file can't be read, build_ratings.py prints WARNING and uses the old ratings.
- scripts/cfb_backtest.py: full walk-forward test from public files; it also writes the backtest tables in the weekly PDF. **If scripts/cfb_next.py changes, build_ratings.py and MANIFEST.sha256 in Drive must change with it.**
- The panel's CFB row now tracks the live model against the old one. Fixed: the tracker was asking for the schedule file at the wrong address and relying on CollegeFootballData alone.

# Upgraded college football model on the watch list (Dec 23, 2026)

- **scripts/cfb_next.py** runs next to the live CFB model, which is unchanged. 2021-26 backtest, 5,528 games: 12.65 pts average miss vs 12.99 live, 12.08 Vegas; better than live in all 12 seasons from 2015. Not better than the closing line (49.4% on 3+ gaps; 51.9% at openers), so no stars.
- Watch List workflow: the morning run logs FBS games up to 7 days out and grades them (data/watch/cfb_next.csv). Four CollegeFootballData calls a day at most, in season only. "cfb: yes" on a manual run forces it. data/watch/cfb_qb.json overrides the assumed starter. data/watch/cfb_next_state.json holds end-of-2025 ratings and the weights; it rolls forward by itself each August.
- PLAYBOOK.md Section 8 has the full test. BUILD 2026-12-23-wl4.

# Watch list and upgraded NFL model (Dec 23, 2026)

- The owner asked for a no-star tracker of two ideas. New workflow **Watch List** (scripts/watch.py, 9:10 AM and 4:10 PM CT) writes data/watch/ only, and Best bets shows a "Being tested (no stars)" panel. No stars, no phone alerts, no change to any pick.
- **scripts/nfl_next.py**: an upgraded NFL model that runs next to the live one (10-game memory, steadier QB rating, success rate, special teams, power rating from past closing lines). 2020-26 backtest: 10.02 pts average miss vs 10.14 for the live settings, 9.71 for Vegas. The live NFL model (Drive scripts) is unchanged.
- Fix: Best bets opened straight from a link or the ★ page (without Home first) stayed on "Loading".
- NBA ticket % comes from Action Network's public feed (undocumented, like ESPN's; the run fails loudly if it goes away). Run the workflow with "backfill" to load past days. BUILD 2026-12-23-wl3.

# ★ needs proof (Dec 23, 2026)

- The owner approved after a backtest: a spread ★ now needs a rule with 150+ graded picks and 95% confidence over break-even (was 40 picks at 53%). One bar, `clears_bar` in scripts/market_layer.py, covers the model-vs-line rules (model_eval.py) and the college hoops night-before line alerts (publish_data.py), which were 68-70 and supplied every ★ on the board. Result today: no spread ★. UFC's ★ is unchanged (straight-up picks, own backtest).
- Picks are still logged and graded every night, so the pre-registered night-before test carries on and a rule turns itself on if it earns it. Once on, it is graded from that day and switches off under 52.4% after 50 games.
- The phone's ★ alerts (morning digest, new ★, 30-minute warning) go quiet for spreads while nothing is starred.
- PLAYBOOK.md: the new bar, maker fee correction, no combos, backtest results (Section 7). Page wording updated. BUILD 2026-12-23-st1.

# MLB matchup cards say runs (Dec 22, 2026)

- Dec 24: **College football model, live mode built** (scripts/cfb_live.py; still in shadow until the owner OKs the switch). The Dec 24 shadow run matched the Claude task 15 of 15, after 15 of 15 on Dec 18. Three runs: Thursday picks (grades last week, PDF, line log, phone summary), Sunday opening lines, and "reprice" for the games left this week. Saves to data/cfb/ (picks, results, clv, briefings, record.json). A test run redid what the Claude tasks saved: weeks 15-17 grades, five line-tracking files, today's line log, formula totals and the week number all match (line edges can differ by 0.1 from rounding). publish_data.py and tracker_sync.py read the repo's files first and Drive's when there are none. To go live: MODE in cfb.yml, and the two clock lines noted there.
- Dec 23: the owner bets through Coinbase (Kalshi's markets, flat 2¢ a contract). Game rows, open cards and the model block show the Yes price on the pick, the win % it needs with the fee, and the edge vs the card's win % (kalBuy; prices ca/ch in data/kalshi.json from scripts/kalshi_feed.py, none when the quote is over 10¢ wide). Pregame only. Picks, ★ and records still use Vegas. The Streak Board panel counts Kalshi lines only.
- Dec 23: NFL briefing no longer prints "Jr." as a last name (nfl_weekly.py patches the downloaded scripts). Clock heartbeat no longer sends false "Clock is not running" alerts when the newest run is a short duplicate.
- Dec 23: Streak Board now runs on real DraftKings/Kalshi lines (its repo: scripts/dk_props.py). The History page's Streak Board panel follows its new record, real lines only since Dec 23. BUILD 2026-12-23-sb1.
- Dec 23: NHL box scores now start Sep 20, not Oct 1 (scripts/player_splits.py). The season opened Sep 29, so opening-week games were missing from season hit rates, defense ranks and splits.
- Dec 22: Arena college football timeouts (the owner: not accurate). ESPN's college feed doesn't reset them at halftime, so the scoreboard now counts them from the play-by-play (arTos): 3 a half, 1 per overtime for the first two, then 1 for the rest; the automatic two-minute stoppage and double-logged entries aren't charged. NFL still uses ESPN's number. BUILD 2026-12-22-to1.
- Dec 22: dark mode only (the owner). Removed the Dark / Light / Auto switch, nxTheme(), the data-theme attribute, every light and auto style, the old design's unused color set and its Barlow fonts, and the dead nxoff/nxon switch. All colors now sit in one :root block. index.html still writes mgc_theme=dark because War Room (same site) reads it. Home's NFL, NBA and MLB logos use ESPN's dark-background versions. BUILD 2026-12-22-dk2.
- Dec 22: **Playoff bracket** on Home, between Who to root for and Last night, with buttons for NFL, CFB, CBB, NBA and MLB (the owner). NFL, NBA and MLB come from the new scripts/brackets.py (runs in season.yml after the sim, writes data/brackets.json): ESPN's official seeds as if the season ended today, then real results once the playoffs start, and the finished bracket stays up until the next season is under way. MLB results come from MLB's public stats feed. CFB uses cfpModel() with live scores. CBB shows the nightly projected field by region; the official field still needs data/cbb_bracket_field.json in March.
- Dec 22: new lower half of Home (the owner: "I want something different below that. I don't like your call or edge"; he picked three). **My teams**: followed teams with record, season odds, next game or last result, and the rating line since early November (green/red = moved half a point or more in two weeks); tap = team page; Edit removes teams or adds any NFL, CFB, NBA, CBB, MLB or NHL team. Astros, Bills, 49ers, Lions and Chiefs are followed once automatically per device (store key favseed). **Who to root for**: NFL games left this week that move your teams' playoff, division or #1-seed odds. season_sim.py's new nfl_root() (100,000 runs, own random stream) writes season_sim.json "root"; only effects of 1+ point and 4 standard errors are kept. **Last night**: your teams' results, then biggest upset (by the pick's win %), comeback (from the score after each period), closest finish and blowout. Removed: Your call, Edges, todaysPlays() and the three downloads only they used. BUILD 2026-12-22-hm2 (hm1 asked ESPN's plain team page, which refuses web pages; it now uses the team's schedule, and the standings for the add list).
- Dec 22: game cards no longer show the season-stats total ("DET by 0.4 points on season stats"). It left out home advantage and injuries, so it could point the other way from the pick. The bars and the biggest gap stay; War Room has the full comparison. BUILD 2026-12-22-gap1.
- Dec 22: Arena bug check (the owner: "Bug check the arena"). Fixes: during a timeout ESPN's situation drops the ball spot and the timeout play carries a bogus one, so the field put GA Southern's ball at the TOL 8 (red zone lit) instead of its own 8; the field now places the ball from the last real play. Day-by-day sports (NBA, college hoops, NHL, soccer) now also load yesterday's scoreboard until 6 AM, so a game still going past midnight doesn't vanish from the Arena. The header no longer sits on "Loading…" in the Arena (shows Updated N min ago) or Fantasy. Live Moneyline shows "Vegas 70%" instead of "V70". BUILD 2026-12-22-ar1. ar2: ESPN refuses a date range for those sports, so the after-midnight load asks for the two days separately (ar1 left them empty between midnight and 6 AM).
- Dec 22: trim (the owner: "trim any unnecessary stuff"). Removed classic.html (old design copy, frozen since Dec 13; still in git history) and its menu link; the one-off NHL backtests (nhl-mp-bt.yml, nhl_mp_bt.py, nhl_goalie_bt.py and their result files) and data/ufc_backtest.json (nothing read them); dead nxFeatured() and the unused .xo-act CSS. Fantasy Leagues no longer runs every 15 minutes (no data/fantasy_cfg.json, so every run skipped). All workflows moved to actions/checkout@v5 and setup-python@v6 (GitHub is retiring the Node 20 versions).
- Dec 22: War Room shipped its embed=1 mode (title and theme button hidden, theme read from mgc_theme, "Back" button), so the dashboard's frame no longer hides or clicks things inside War Room; it only keeps links to the dashboard in-page and the address bar in step.
- Dec 22: War Room inside the dashboard (the owner picked "Embed the live War Room"). The War Room button (bottom bar, side menu switch) and every "Full matchup / War Room ›" link open it as a dashboard page (#/war, #/war/<lg>/<id>) in a same-origin frame: dashboard header, menu, bottom bar and theme around it; its title and theme button hidden; its theme follows the dashboard's; links back to the dashboard stay here. War Room itself still lives in kfarris85/war-room (other chat).
- War Room now rates MLB teams (lineup, starting pitching, bullpen), so the Matchup card on the MLB page will show bars once games start in the spring. The card's edge reads in runs with two decimals, like goals in hockey and soccer.

# Simpler game cards (Dec 20, 2026)

- Dec 22: interactive Home (the owner: "Make me a more interactive home screen, I want to keep the multiview"). My Multiview stays on top; then Today (swipeable game cards from every sport, sport chips, Live / Up next / Final, + adds to Multiview), Your call (pick today's 5 closest games, then the model and Kalshi show; You vs the model record kept on the device) and Edges (Plays / Line moves / Streaks tabs).
- The owner: simplify the game cards, more like War Room, keep the helpful information. He picked all seven ideas.
- **One tap opens the card.** The quick panel and "Full details" were two layers; now a row (List or Matchup) opens one card. "Close" at the bottom.
- **One win %.** The headline is the number the ★ uses (model blended with the market), with one bar in the pick team's color. One line under it: raw model %, Vegas/Kalshi %, agree or how far apart. Live: "pick ahead · live 80%" (ESPN live win chance for the pick). Final: ✓ Hit / ✗ Miss. The rows show the same % (they used to show the raw model %).
- **One facts line:** Line · total, and the model's projected score (plus weather for outdoor games). The model spread/total rows and Kalshi numbers moved to the Model tab's table.
- **Spread side on rows only for a ★ line alert** ("★ EMU +24.5"); other rows show the moneyline pick and ahead/behind or ✓/✗. Spreads hit 50.6% against 52.4% break-even.
- **One reason line** (top two from the pick's Why) and **one matchup summary** in War Room's form ("HOU leads 4 of 5 areas · biggest: shooting HOU +4.6 pts", one colored segment per area, War Room link). The two rank grids (quick panel and full card) are gone.
- Line check, Simulate and Arena moved into the ⋯ menu with Multiview and Follow; the tool opens inside the card with a ✕.
- Removed: live win-probability bar (now a number), injury flag list (Injuries tab has them, with a count), moneyline bars box, quick-panel weather box. 89 lines of dead JS and 58 CSS rules.
- page_test.py / bug_sweep.py open games with one tap.
- Dec 20: List view removed (the owner: "Take off the list view."). Matchup is the only game view; the Matchup/List switch is gone. Games without War Room ratings (small schools, UFC, golf) still show as a compact row.
- Fix (gc3/gc4): college hoops cards asked for data/torvik.json (not published) while cbbd.json was still loading; T-Rank is now only tried if CBBD fails.
- Fix (gc2): during and after a game the comparison uses the pregame Vegas % (Kalshi is a live price once play starts); the live player line got its spacing back (it shared a class with the line value note).

# NFL move, step 2: live mode built and tested (Dec 20, 2026)

- Saturday's shadow run (Dec 19, 7:07 PM CT) vs the Claude "2026 Week 15 Picks — Saturday update": every pick field matched in 14 of 14 games (projected scores, winner, win %, confidence, spread pick). The one flag was Patriots @ Chiefs' formula total (43.1 vs 42.7). Neither team played between Wednesday and Saturday; the GitHub run gave 43.1 both days (Claude's own Wednesday number), and the Claude Saturday task moved it alone.
- **scripts/nfl_live.py** (new) + live path in scripts/nfl_weekly.py: grades last week on the Wednesday run (same columns and rules as the Claude task's "<season> Week N Results"), logs each run's lines from ESPN and grades every unfinished CLV log (repo or the Claude task's Drive files) against ESPN's closing line, saves picks / briefing PDF + workbook / CLV / record.json under data/nfl/, and sends the phone summary with the PDF link. The Saturday picks file gets "Changed vs Wed".
- Saturday formula totals now count this week's finished games (the Claude Saturday task's rule). It only affects teams that already played, whose games aren't in the Saturday file.
- **Test runs** (mode=test, grade_week=14): Week 14 grade 15 of 15 games identical to the Claude "2026 Week 14 Results"; CLV results 15 of 15 (Dec 9 Wed) and 14 of 14 (Dec 12 Sat) identical; season record 84–31, Best Picks 37–6, ATS 58–54 (same as the Claude label).
- publish_data.py reads data/nfl/picks/ first (Saturday rows over Wednesday's) and falls back to the Drive sheets; tracker_sync.py adds repo-graded weeks. Both change nothing until data/nfl has files.
- **Dec 20, 10:40 AM ET: the owner said yes. MODE: live** at Wed 7:36 AM / Sat 6:37 PM CT; the Claude tasks "Weekly NFL 25-Game Team Stats" and "Saturday NFL Picks Update" are turned off; the "Weekly NFL Results Report", "Monthly Model Review" and "Season Tracker Sync" prompts point at data/nfl/.
- nfl.yml: mode input (shadow / test / live), grade_week input, commit step and failure alert for live, NTFY_TOPIC.

# Yahoo projections on the player card (Dec 19, 2026, night)

- The owner: fantasy projections for Yahoo, shown when he searches a player, checked against his models, without Yahoo's own numbers (Yahoo's terms don't allow a job that copies them).
- **Search a player → Yahoo projection** (NFL QB/RB/WR/TE and NBA): next game, projected points in Yahoo default scoring (NFL half-PPR; NBA points league and High Score), the middle-half range, the projected stat line, and what his game model's team score did to it. Out players show 0 and "if he played".
- Math: `ypCalc()` in app.js; the numbers and the test results are in the comment above it. Game model's team score is used at half strength (square root of score / team average). Defense vs position was tested for the NFL and hurt, so it's out.
- Checked on this season only (not used to build it). Average miss (RMSE): NFL 6.90 vs 7.16 for the Fantasy tab's formula (1,455 player games); NBA 10.17 vs 10.34 (4,630). With his models' saved pregame scores: NBA 10.14 vs 10.17 without; NFL 6.91 vs 6.93 (likely, not proven). Range holds 48% / 51% of results vs a target of 50%.
- Not covered: kickers, defenses, MLB (off-season), NHL, college. The Fantasy tab still uses its older formula, so its number can differ a little from the card.
- Next game comes from the team's schedule, then the scoreboard (ESPN answers 400 to a scoreboard date range).
- Page Test checks one NFL and one NBA card. Build 2026-12-19-yp2, sw cache gc-v1206.

# Weak signal and push grades (Dec 19, 2026, night)

- The owner: nothing loading on the dashboard and War Room. Both sites and ESPN were up; his connection was the likely cause. But the apps only used their saved copies when a request failed, not when it stalled, so a stalled signal left a blank page.
- **Fixed (sw.js):** a stalled page or data file gives way to the saved copy after 4 s (0.5 s for the rest of the page once the page itself has stalled). The network copy still lands and is kept. A file asked for with ?v= only falls back to that same version.
- **Fixed (sw.js):** each release deleted every saved copy on kfarris85.github.io, including War Room's and the saved scores (gc-sb-backup). Now only old gc-v* shells go, and the last data files carry over to the new one. The versioned app.css / app.js are saved at install. loadData() gives up on a stalled file after 20 s.
- **Fixed (app.js getJSON):** if ESPN is slow, the saved scores show after 4 s and the live ones replace them when they land (was 12 s of nothing).
- **Fixed:** Home, Today's plays graded every finished pick "push" (it looked for W/L; grade() says win/loss), and never graded total leans.
- Build 2026-12-19-sl1, sw cache gc-v1204.

# Bug check (Dec 19, 2026, evening)

- All workflows green today; Page Test and Bug Sweep pass; War Room link loads.
- **Fixed:** a sport page said "No College BB games on this date" for a second or two while ESPN loaded. It now says "Loading games…" until the board is in (S.evTok).
- **Fixed:** List rows still cut a 4-letter pick off ("MSST +… covering"). The pick never truncates now; the status word does, and the column is 8px wider.
- Row clocks no longer wrap ("H2 14:28" split onto two lines).
- Build 2026-12-19-cl9, sw cache gc-v1203.

# War Room replaces Streaks in the menus (Dec 19, 2026)

- The owner: change Streaks on the dashboard menus to War Room.
- Phone bottom bar: "Streaks" → "War Room" (target icon), opens https://kfarris85.github.io/war-room/?from=dash. With betting odds off, that slot still shows Fantasy.
- Side menu switch: "Game Center | Streak Board" → "Game Center | War Room".
- Streak Board is still one tap away from Home ("Longest prop streaks → Board"), player names, and the Streak Board record on Track record.
- Build 2026-12-19-cl7, sw cache gc-v1201.

# Cards view removed, sport pages trimmed (Dec 19, 2026)

- The owner: take Cards off, keep Matchup and List, trim anything clunky.
- **View switch** is Matchup | List. Anyone saved on Cards lands on Matchup. Full details still opens the full card.
- **Top of sport pages:** the count chips no longer repeat the filter row (model picks, best picks, top plays, best payouts, value dropped; games, live and the day's records stay). Line value is one line: "Line value ✓: beats the close 56.9% (427–323 · avg +0.21 pts) · ATS 816–795 (50.7%, need 52.4%)".
- **Quick panel:** no weather box on indoor games (it only ever said "No weather effect"); no six-color "Cover % colors" legend; the moneyline box keeps its one-line model-vs-Vegas sentence (the season accuracy paragraph lives on Track record).
- **Game rows:** the "V99" Vegas tag next to the moneyline % is gone (Vegas % is in the quick panel).
- **Fixed:** "★ Line alert" printed beside the moneyline pick (e.g. Louisville 98.9%) when the alert is about the spread side the model is 3+ points off (E Michigan +24.5). It now reads "★ Line alert: EMU +24.5".
- The "89 games · 14 live" chips are gone too: the day header already says it (and the chips counted every loaded day, so they disagreed with it).
- Live rows say "short" instead of "not covering" (it cut the spread pick off in List view, "OSU … not covering").
- Build 2026-12-19-cl6, sw cache gc-v1200. Page Test no longer fails a dead-even projection (Gonzaga 76.8–76.8) as a flipped pick.

# Bug sweep (Dec 19, 2026)

- New **Bug Sweep** workflow (run by hand, `scripts/bug_sweep.py`): on a phone-size screen it taps game rows, full details, every details tab, card tools, the ⋯ menu (Follow and Multiview, each twice), a player name, every menu page, Track record sections, Line check, Brackets, Fantasy and Arena tabs, search, and every Streak Board tab. Reports JavaScript and console errors, site files that fail to load, and pages that scroll sideways.
- First run after the cleanups: no JavaScript errors, no layout overflow, player taps work.
- **Fixed:** Today's best asked for the night-before college hoops file as `20261219.json`, but the files are `2026-12-19.json`, so its night-before list never loaded there (Home's copy was fine). Build 2026-12-19-cl3, sw cache gc-v1197.
- Open: the Multiview → Android widget post to ntfy.sh was refused from GitHub's test machine (CORS error, likely ntfy limiting GitHub's IPs). The topic had no messages in the last 24 h.

# Cleanup 2: stake sizing, hot/cold, Game sim, Matchup, Player props, old design (Dec 19, 2026)

- The owner approved cuts 1, 2, 3, 4, 6 and 7 from the cleanup list (kept Arena and Multiview).
- **Stake sizing:** the "stake $X / % of bankroll" note is gone from value picks and total leans. "Good to" numbers stay.
- **Hot/cold icons** (🔥/🧊 in the menus) and the "Hottest sport" streak box are gone; the other streak boxes stay.
- **Game sim and Matchup pages** removed; Line check stays (its "Simulate this game" link is gone). The in-card Simulate tab on game cards is unchanged.
- **Player props page** removed. Tapping a player name in game details opens the player card (or a Streak Board search when ESPN gave no id). Home's "Saved props" box and the Prop spotlight went with it; saved props already copied to Streak Board's ★ Picks stay there.
- **Old design leftovers:** the NX switch (always on since Dec 13) and every classic-only branch are gone (menuHTML, mvRow, renderPGA, Multiview toggle, card list).
- Reachability pass: 90 more declarations, app.js 5,655 → 4,675 lines. CSS: 437 unused rules dropped (194 KB → 162 KB); only s-, mu-, k-, review- classes are built in code and were kept.
- Streak Board: Tools tab parlay calculator removed (EV, no-vig, converter and hedge stay). sw cache sb-v111111111111132.
- Page Test no longer opens props, gsim or match. Build 2026-12-19-cl2, sw cache gc-v1196.

# Cleanup: parlay builder, My bets and the Today heat map removed (Dec 19, 2026)

- The owner asked to remove the **Parlay builder**, **My bets** and the **heat map** (the red-to-green Today tile grid on Home).
- Gone with them: the "+ Log bet" buttons and the bet sheet on game cards, the ⋯ menu's "Log a bet", the props page's "+ Parlay" button, the hidden play-money slip (SLIP_OFF code), and the classic Home (`renderHomeClassic`; the classic design was already retired).
- A reachability pass deleted every function nothing could reach any more: 103 declarations, about 1,050 lines of app.js (6,700 → 5,655) and 107 CSS rules. Some of it was already dead before today (old model-line chips, an injury alert row, Fox stats block, the old Home spotlight).
- The ⋯ menu on cards now holds Multiview and Follow team. Home keeps My Multiview, Today's plays, line moves, prop streaks and saved props.
- Saved bets and parlays stay in each phone's storage (mgc_bets, mgc_parlay) but nothing reads them now.
- Streak Board: its "+ Parlay" and "Log a bet" buttons (which fed these two pages) are removed; its own Tools calculators stay. sw cache sb-v111111111111131.
- Page Test no longer opens the removed pages. Build 2026-12-19-cl1, sw cache gc-v1195.

# Week sports open on today (Dec 19, 2026)

- The owner: past games sat at the top of the list. NFL and College FB now open on **today's games only**. The other days of that week are buttons beside the week arrows (Thu 17, Today, Sun 20…), plus **All week**. The arrows still change the week; another week opens on All week, with a Today button to come back.
- No games today: it opens on the next day that has some, or the last day once the week is over. A game still being played after midnight stays on Today.
- The filters (Live, Value picks, Best picks, My teams) and search look through the whole week unless a day was tapped. Opening a game from Home or a link switches to that game's day.
- Bowl season: ESPN files every bowl (Dec 15 to Jan 26) under one week, so there the button says **All bowls** and January days carry the month (Fri Jan 1).
- The first count now reads "16 games this week", since the counts and record cover the week. Day sports (NBA, NHL, soccer, college hoops, MLB) already show one day and didn't change. Code: `wk*` functions and `S.wkDay` in app.js, `#wkdays` in app.css.

# ESPN warning: retry first, then say what actually happened (Dec 19, 2026)

- The owner saw "ESPN isn't responding" while ESPN was up. Cause: any single missed scoreboard request (a phone waking up, a weak signal) put the warning up at once, and nothing retried for up to 2 minutes.
- Now a missed scoreboard is asked for again after 1.2 s before anything shows. If that fails too, the saved copy is used and the page keeps trying by itself: 8 s, 15 s, then every 30 s, and right away when the phone wakes or its signal returns.
- The message now says which it is: you're offline, one sport's scores didn't load, or ESPN couldn't be reached. Requests lost while the page is in the background are ignored. Failures are tracked per feed (`SB` in app.js, replaces `S.sbBackup`).
- The header's "Updated" time now shows the saved copy's age instead of "just now".

# Matchup view: War Room game cards (Dec 19, 2026)

- **New Matchup view** on every sport page, beside List and Cards (the owner: "I love the game cards, can you integrate them to the dashboard?"). Each card shows record and power rank, a bar per area (up = away team better, down = home), who is better overall on season stats, the biggest gap, then the model's pick, cover % and moneyline as in List. Everyone starts on it once (`mgc_nxview_m`); the List / Cards choice is remembered as before.
- Tap a card for the same quick panel as List. **Matchup ›** opens War Room's full-screen comparison (`war-room/?from=dash#/<lg>/<ESPN id>`), where Back returns here. The expanded card has the same link.
- **Data:** `https://kfarris85.github.io/war-room/data/cards.json` (35 KB, built by the war-room repo 4x a day), re-read every 10 min. If it can't load, or a team isn't in it (MLB, non-D1 opponents), the game shows as a List row. The "on season stats" number comes from War Room's ratings, has no home field or injuries in it, and is separate from the model's projected score.
- Works with the odds-off switch (the pick line disappears). Code: `wr*` functions next to `S.nxView` in app.js, `.wc*` in app.css. Page Test checks that the cards draw.

# Sport pages: My teams not pinned, List view grouped by day (Dec 17, 2026)

- Games on sport pages are no longer pinned to the top for My teams (List and Cards). The My teams filter chip stays, and the ★ still marks your teams.
- List view groups games under day headers ("Today · Thu, Dec 17", "Sunday, Dec 20") with the game count and live count. Within a day: live first, then upcoming by start time, finals last. Each row shows its start time (finals too); the day sits in the header.
- Home's "Your games" section is unchanged.

# Fantasy tab + odds-off switch (Dec 16, 2026)

- **Fantasy tab** (menu → Fantasy, route `#/fan`): NFL, NBA, MLB with five tabs. **My team**: your players with projection, L5, a last-8 sparkline, injury chip, next opponent, and live fantasy points from ESPN box scores while they play. Tap a player for the matchup line, averages, usage trend, the last 8 games and hit rates. Add players by name search (saved on this device, `mgc_fanmy`). **Start/Sit**: ranks your players by projection = (60% last 5 + 40% season) × matchup nudge (±15% max, from fantasy points the opponent allows to that position). NFL fills QB, 2 RB, 2 WR, TE, FLEX; ruled-out and bye players project 0. **Waivers**: usage going up (last 3 vs season), hot lately, top-5 matchups; leaves out your players, anyone ruled out, and anyone rostered in a connected league. **Streaks**: Streak Board style hit rates at fantasy-point and stat milestones (no lines), one card per player. **News**: your players' injury status, status changes in the last 4 days, ESPN headlines.
- **Data:** `scripts/fantasy_build.py` (new step in the Player Splits workflow, daily 5:40 AM CT) turns the box-score caches into `data/fantasy_nfl|nba|mlb.json`: per-player game logs in fantasy points, usage, and defense vs position in fantasy points. Default scoring: NFL half-PPR (no INT/fumbles in the cache), NBA pts + 1.2 reb + 1.5 ast + 3 stl + 3 blk + 0.5 3PM, MLB hitters R+H+3·HR+RBI+BB−K and SP 1/out + K − 2·ER − H. Code in `fantasy.js`, lazy-loaded like arena.js (helpers via `window.__GC`, returns `window.__GC_FAN`).
- **Leagues:** `scripts/fantasy_league.py` + workflow **Fantasy Leagues** (Clock, every 15 min) read the leagues listed in `data/fantasy_cfg.json` into `data/fantasy_league.json` (teams, rosters, this period's points and projections by the league's own scoring, current matchups). Private ESPN leagues use the ESPN_S2 / ESPN_SWID repo secrets. The job skips until the config file exists. Yahoo is phase 2.
- **Odds-off switch** (menu footer → "Betting odds & picks"): stored in `mgc_noodds`, reloads the page. Hides ESPN lines, Kalshi prices, model picks, cover %, moneyline boxes, line moves, Line check / Game sim tools, Today's plays, prop streaks and saved props; drops Today's best, Line check, Game sim, Player props, Parlay builder, Track record and My bets from the menu (their routes go Home). The phone bar's Streaks button becomes Fantasy. Scores, ESPN win probability, stats, team ratings, Arena and Multiview stay. Implemented as `NOODDS` gates (`findPick` returns null, `odds` dropped at parse) plus `html.noodds` CSS.
- PC copy: `bundle_pc.py` now embeds fantasy.js too. Page Test opens the Fantasy tab.

# Arena hockey rink + soccer pitch refresh (Dec 16, 2026)

- **Hockey:** boards in the home team's color, nets, neutral-zone dots and hash marks, home logo in center ice. Markers in team colors: on goal = disc, missed = X, blocked = faded ring, goal = star. New **Danger zones** view (Shots / Danger zones switch): each team's attempts in the slot (home plate: goal posts → faceoff dots → top of the circles), perimeter and point, shaded by share of that team's attempts, with goals or shots on goal under each number. Stats table adds "From the slot".
- **Soccer:** home-colored border, nets, home crest in the center circle. Shot size by area (6-yard box > penalty box > outside), off target = ring, blocked = X, faint line from each on-target shot to its end spot. Corners hidden by default (Corners switch). Stats table adds "Shots in the box". No goal-mouth view: ESPN gives only side-to-side position (goalPositionY), not height.

# Arena basketball court redesign (Dec 16, 2026)

- **Court:** hardwood floor, keys and center circle painted in the home team's color, a team-colored apron with "◀ TEAM shoots" labels. Shots use team colors (arTC): made = filled disc with a white ring, missed = an X; the latest shot gets a dashed ring and a pulse.
- **Hot zones view** (new Shots / Hot zones toggle): paint, mid-range and 3PT made/attempts and % for each team on its half, shaded red (5+ points above league average), blue (5+ below) or gray (near average or under 5 attempts). League averages in AR_ZAVG (NBA .58/.42/.36, college .55/.37/.34). Paint = inside the key (NBA 16 ft, college 12 ft wide), as NBA stats count it.
- **Shooting table:** adds In the paint and Mid-range rows.

# Page split into files + deploy by GitHub Action (Dec 15, 2026)

- **Where the code lives now:** index.html is only the page markup (~14 KB). Styles are in **app.css**, the Game Center code in **app.js**, and the Arena in **arena.js**, which loads the first time the Arena opens. Edit app.js / app.css / arena.js, not index.html.
- **Versioning:** BUILD is declared in index.html's `<head>`, and index.html loads `app.css?v=BUILD` and `app.js?v=BUILD`. Bump BUILD and both `?v=` values together (Page Test checks they match). arena.js uses BUILD automatically.
- **Arena hand-off:** app.js keeps the Arena's state (S.ar), sport list (AR_LG), kinds (AR_KIND) and arCol because Home and Multiview use them, plus the `[data-arena]` click that opens the Arena from other pages. Everything else is in arena.js, which gets shared helpers from `window.__GC` and returns `window.__GC_AR = {renderArena, loadArena}`. A new helper used by the Arena must be added to the list in `arenaLoad()`.
- **PC copy:** needs app.css, app.js and arena.js next to Sports Dashboard.html.
- **Deploy:** .github/workflows/pages.yml publishes the site once Settings → Pages → Source is "GitHub Actions" (no 10-builds-an-hour limit). Person pushes start it; the Dashboard Clock starts it every 2 min when main has new bot commits. Until the setting is switched it checks and stops, and GitHub keeps building from the branch.
- **Page Test:** now opens the Arena and up to 4 of its games, checks the asset versions, and can test another page first (`gc_url` input, no phone alert).

# Model tests: MoneyPuck xG for the NHL, SP+ / CBBD in the blend test (Dec 14, 2026)

- **NHL backtest (report only):** scripts/nhl_mp_bt.py, started by hand from the "NHL MoneyPuck xG Backtest" workflow. It runs the same walk-forward as the Dec 12 xG test with MoneyPuck's expected goals (plain, score/venue-adjusted, flurry-adjusted) in place of fastRhockey's. A source only replaces fastR if it has lower holdout log loss overall and in 2 of 3 seasons. data/nhl/mp_xg_backtest.json. **Result (Dec 14): keep fastR.** Holdout log loss fastR 0.6722, MoneyPuck 0.6743, score/venue-adjusted 0.6751, flurry-adjusted 0.6744; fastR was better in all 3 seasons. Tested and rejected.
- **Blend test (Second Opinion job):** college football picks now also log SP+ (CollegeFootballData) and college hoops picks the CBBD adjusted rating, turned into a pregame win %. data/bpi/summary.json "blend" → "rating" scores market / model / ESPN / rating / model+rating / model+ESPN+rating per league. Read it at 300+ games.

# Fewer boxes in the Game tab + UFC and golf stats (Dec 14, 2026)

- **ESPN + Fox combined:** the separate Fox Sports table is gone. Both sites print the same official numbers, so averaging them adds nothing; Fox is now a one-line check under ESPN's Team stats ("✓ Fox Sports agrees on all N numbers", or the numbers that differ).
- **Advanced tables fold up:** EPA / four factors / expected goals / SP+ tables show their title and headline row (for example "Net rating: BOS +8.7 · NYK +5.1"); tap to open the full table. Stays open once opened.
- **UFC:** tale of the tape adds strikes absorbed per minute, strike differential, striking defense and takedown defense from UFCStats.com (raw career numbers). data/ufcstats.json.
- **PGA:** an opened player row shows ESPN season stats: scoring average, birdies per round, driving distance and accuracy, greens in regulation, putts per GIR, sand saves, events / cuts / top 10s / wins, with tour ranks. data/pga_stats.json.

# MLS expected goals (Dec 14, 2026)

MLS game details → Game tab now has an expected-goals table from American Soccer Analysis (free public API): xG difference, xG for and against per game (with ranks), goals and shots per game, shot share, goals minus xG (running hot or cold), and points vs. expected points. Regular season; in the offseason it shows the finished season. data/asa_mls.json, built by scripts/team_sources.py in the Team Stats Sources job.

# NFL and NBA team-stat sources (Dec 14, 2026)

Game details → Game tab now has an advanced team-stats table for the NFL and NBA too (college hoops, NHL and college football already had one):
- **NFL, from nflverse play-by-play:** net / offense / defense EPA per play with ranks, pass and rush EPA, success rate, explosive plays, 3rd down, TD drives, sacks, giveaways and takeaways. Garbage time left out (4th quarter at <5% or >95% win chance). data/nflverse.json.
- **NBA, from hoopR box scores:** net, offensive and defensive rating per 100 possessions (with ranks), net rating over the last 10, pace, and the four factors for both sides. data/nba4.json.
Both are free GitHub-hosted feeds, built by scripts/team_sources.py in the Team Stats Sources job (4 times a day). Build nx35.

# Gamecast look for every sport (Dec 13, 2026)

Basketball, hockey, soccer and baseball now get the same treatment as football: the chart sits in a titled card with the game status; markers use each team's own colors (fixed sky / amber on the dark court and pitch where navy or black team colors would vanish; the light court in light mode and the white rink always use team colors); the home team's logo sits faded at center court / center ice; a **Last play** box with ESPN's win % where ESPN has one (NFL, college football, NBA, college hoops). Soccer adds ESPN's goal-scorer strip under the score (own goals listed for the team they count for, as ESPN files them) and a **Match timeline** (shots and corners per 5 minutes, goals and cards marked). Baseball adds R / H / E to the line score, the at-bat line (count, outs, runners, batter and pitcher) and a numbered pitch list (type, mph, result). Final scores get ESPN's winner arrow; game leaders show jersey numbers.

# Arena looks like ESPN's Gamecast (Dec 13, 2026)

The owner's reference: ESPN Gamecast. Arena now has the game strip on top, then a big scoreboard (logos, full names, records, scores, timeout dots, who has the ball, the line score by quarter / period / inning, TV), a **Current drive** card with the field in perspective (light turf in light mode, slate in dark; end zones in team colors with the team name, goal posts, yard numbers underneath, the down & distance on the field, the drive drawn play by play), the last play with ESPN's win %, **Play-by-play** with Scoring plays / All plays (football, hockey, soccer, baseball), and **Game leaders** (passing / rushing / receiving; points / rebounds / assists; goals / assists / points; soccer's top three). No player photos: a team-colored jersey number stands in. Model picks, win % line and drive / sport stats sit in the side column on a computer and below on a phone.

# Line check and Simulate game in Cards view (Dec 13, 2026)

Cards view now has the same Line check / Simulate game switch as List view, right above Details, set up for that game.

# Arena: every sport (Dec 13, 2026)

Arena now covers NFL, college football, NBA, college basketball, NHL, Premier League, MLS and MLB, with sport tabs (red count = live games) and a game strip (live first, then today, then recent finals; 30 shown with "+N more").
- **Basketball:** full court shot chart, each team on the half it shoots at (filled = made, ring = missed, the newest shot pulses; free throws left off the chart), shooting table from the play by play (FG, FG %, 3s, FTs), current scoring run when it's 6-0 or more, ESPN win %.
- **Hockey:** rink with shots on goal, misses, blocks (✕) and goals (G); teams switch ends each period in ESPN's data, so each team is drawn shooting at one end for the whole game. Shots / attempts / hits / penalties table.
- **Soccer:** pitch with shots on / off target, blocks, corners and goals (dotted line to the goal), from ESPN's commentary positions. Shots, on target, corners, fouls, cards.
- **Baseball:** spray chart of every ball in play (filled = hit, ring = out, HR marked), runners on base, the current at-bat's pitches in the strike zone (numbered, colored ball / strike / foul / in play, speed and pitch type), balls-strikes-outs. Built and checked on a September game; first live check is opening day.
- Every sport keeps the scoreboard, model picks live, and play by play (newest first, refreshed every 12 s while live; other sports' scores every 30-60 s).
The away team is always drawn attacking right; it's a chart convention, not the real end. The ▶ Arena button now shows in every Arena sport's quick panel, and the Home / menu / phone-bar live counts include all of them.

# Arena in the phone bottom bar (Dec 13, 2026)

The phone bar is now Home · sport · Multiview · **Arena** (red count of live football games) · Streaks · Menu.

# Arena: watch football live on a field (Dec 13, 2026)

New **Arena** page (menu, under Multiview; "▶ Arena · N live" on Home's Today header while football is live; **▶ Arena** in a live or final NFL/college game's quick panel). Pick an NFL or college football game from the strip (live first, then today's kickoffs, then recent finals) and see:
- scoreboard with team colors, possession and timeouts left; down & distance with a red-zone badge
- the field: ball spot, line of scrimmage (blue), line to gain (yellow), red zone shading, and every play of the current drive drawn at its real spots (pass / run / sack / turnover / touchdown colors, yards on each)
- the model's picks live: spread covering / not covering by X, moneyline ahead / behind, total so far vs the line
- ESPN's win % over the game (for the model's moneyline team), the drive's plays / yards / time
- play by play, newest first, with earlier drives folded (tap to open)

Data: the ESPN scoreboard `situation` (down, distance, spot, possession, timeouts) and the game summary (`drives` with each play's start/end spot, `winprobability`). Refreshes every 12 s while a game is live. The away team always defends the left end zone (ESPN gives spots, not which end each team is on). Football only for now; basketball, hockey, soccer and baseball data was checked and can follow.

# Moneyline beside the cover % (Dec 13, 2026)

Game rows (List view) now have two lines on the right: the spread pick with its cover % chip, and **ML**: the team the model favors, the model's own win % (red → green: <50, 50–55, 55–60, 60–70, 70–80, 80+) and **V** = Vegas's no-vig % (amber when the model is 5+ points higher). Live it says ahead / behind / tied; at the final ✓ / ✗. Moneyline-only sports (college football etc.) show the ML line alone. Tapping a row adds a **Moneyline · win %** box: both teams, bar = model, tick = Vegas, one plain sentence on the gap, and the league's record from model_eval.json (last N games: winners picked by the model vs Vegas, and which % was more accurate; "No proven moneyline edge yet" when Vegas was). The model's % is `pm`; the site's own "win %" still follows Vegas since Dec 12.

Home's Today grid has a **Color by: Cover % / Win %** switch (remembered). Win % mode colors and sorts tiles by the model's win %, shows the team and a V badge, and the "picks 60%+" chip becomes "win 70%+".

# My Multiview leads Home (Dec 13, 2026)

The featured "closest game" card (and its props box) is gone from Home. **My Multiview** now sits at the very top: each Multiview game as a card (live first) with sport, kickoff or live clock, teams with score or faded projection, the model's spread pick with its cover-% color, and covering / not covering while live, ✓ covered / ✗ missed at the final. Tap a card to open that game; ✕ removes it; "Open →" goes to Multiview. With nothing picked it shows an "+ Add games" button that opens the Multiview game picker. Multiview games no longer repeat in Today's ★ Your games (that group is My teams only). Live Today tiles now show just ✓ or ✗ (the word "now" was getting cut off).

# Update bar moved to the top (Dec 13, 2026)

The "New version … tap to update" bar now sits at the top of the screen on both sites (it could hide behind the phone tab bar at the bottom).

# Sport picker replaces the top league tabs (Dec 13, 2026)

The league tabs across the top of every page are gone. On phones, the tab bar's sport button (it shows the sport you're on, e.g. NFL) opens a **Sports** sheet: every sport with live count, games left today or Off-season, plus UFC and PGA; tap one to go there, tap outside / ✕ / Esc to close. On computers the sidebar already lists the sports. Home's Today tabs are unchanged.

# List / Cards switch on sport pages (Dec 13, 2026)

Sport pages have a **List | Cards** switch at the right of the filter chips, like the Streak Board. List = the scoreboard rows (tap for the quick panel); Cards = the full game cards in a grid, the better fit on a computer or tablet. Remembered per device; the first visit opens in List on phones and Cards on screens 1000 px and wider. Multiview keeps its own Rows / Cards switch.

# Home "Today" grid + red-to-green colors (Dec 13, 2026)

1. **Today grid on Home** (from the approved mockup): summary chips (games, live, next kickoff, picks 60%+), sport tabs (All + each sport with games today; "picks later" until its picks post), ★ Your games first (My teams + Multiview), then tiles by kickoff window (Before noon, Noon to 3 PM, 3 to 6 PM, Night), highest cover % first, 12 per window with "Show all". Tiles: pick + cover % before kickoff; score, clock and ✓/✗ now while live (white edge, red clock); final score with ✓/✗ after. Tap a tile to open that game's row (quick panel) on its sport page. Replaces the Live now strip, the Sports tiles and the My teams card; featured game, Today's plays, line moves and props stay below.
2. **Cover % colors are now red (lowest) to green (highest)** everywhere: tiles and the % badges on game rows, Home and the featured game. Light theme uses darker shades.
3. The open row now fetches the weather by itself when it was opened from Home (it used to wait for the page's own weather pass).

# Line check and Game sim on each game (Dec 13, 2026)

Open any game row (tap it) and the quick panel now has **Line check** and **Simulate game**, already set up for that game. Line check starts on the model's spread side and the market total; type any spread, total or odds and it shows the model's cover / over-under chance against break-even, plus the same chance at the market number. Simulate plays the game 10,000 times from the model's projection: win % for each side, a margin histogram, cover % at the market line, over %, overtime, the middle 80% of totals, the most common scores, and a what-if slider (add points to one side). Same math as the Line check and Game sim pages. Shown for NFL, college football, NBA, college hoops and MLB (the sports those tools support), not on finals.

# New design is permanent (Dec 13, 2026)

The owner made the new design permanent on both sites. `index.html` always opens in it (the `?new=` switch is gone). The classic design is saved as **classic.html** on each site (dashboard/classic.html, streak-board/classic.html), the same code with the new design turned off; the menu links to it as "Old design (saved copy)". The PC copy of the classic page is Documents\Sports Dashboard\Sports Dashboard (classic).html.

# Cover % colors (Dec 13, 2026)

New design only: the model's cover % is color-coded everywhere it shows (game rows, Home tables, featured game), blue (worst) to green (best): blue under 50, light blue 50 to 52.4 (break-even), teal 52.4 to 55, mint 55 to 60, green 60 to 65, solid green 65+. (First version was a blue-to-red temperature scale; the owner asked for blue to green.) The open row shows the legend; hovering a chip explains break-even and that spreads have hit 50.9% overall. Light-theme shades are darker for contrast.

# New design preview, round 3: game rows (Dec 13, 2026)

The owner picked option A from the card mockups. With the new design on (`?new=1`), every sport page shows each game as a scoreboard row: time or live clock, both teams with score (faded projection before kickoff), and the model's spread pick with cover % (✓/✗ once final, covering/not covering while live). Tap a row for the quick panel: line, total with model number, model confidence, **weather** (kickoff-hour forecast or live conditions, "Indoors" for domes and indoor sports, plus the wind adjustment when the model applied one), the first lines of the model's reasoning, injury/weather alerts, + Multiview and Full details. Full details opens the full card with its tabs; Hide details goes back to the row. Classic design unchanged.

# NBA news-triggered re-price + ESPN blend test: Dec 13, 2026

1. **NBA re-price on news:** every 15-minute Live Lines run (3:20 PM CT to the last tip) compares tonight's injury statuses with the last check. When a rotation player (20+ minutes a game over his last 10) is ruled out, upgraded or drops off the list, it starts the NBA Model with run=late, force=true right away instead of waiting for 5:47 PM. Display only (data/nba/late/), the 3 PM picks stay graded, at most one re-price every 20 minutes, and phone alerts only for flips not already sent. The 5:47 PM run still happens. State: data/nba/news_state.json.
2. **Blend test (Second Opinion job):** ESPN's pregame win % (BPI/FPI) is now captured for every pick, with the model's own % and the market's. data/bpi/summary.json "blend" scores market, model, ESPN, model+ESPN and market+ESPN by log loss, overall and per league. Read it at 300+ games a league.

# Cards: Kalshi net and Price rows removed: Dec 13, 2026

The owner's call: the Kalshi after-fee row (added this morning) and the ✓ best-pick "Price" row (fair price / worth it at) are off the cards. "Good to" on ★ value picks and the Kalshi % row stay.

# Kalshi after-fee check + season-sim fix: Dec 13, 2026

1. **Kalshi net row on ★ value and ✓ best-pick cards:** Kalshi price + taker fee (0.07 × P × (1 − P), 1.75¢ at 50¢) vs. our fair price, edge after fee, and the highest price still worth paying. Needs 2¢ after fee; 5¢ when our fair price is under 25¢ (Kalshi longshots win less often than their price). ★ spread picks are only priced when Kalshi's spread is the same number; otherwise the card says so. Feed prices are last/mid, so check the ask. From PLAYBOOK.md section 2.
2. **Season odds (CFP):** home field for first-round games 2.5 → 3.5 and game SD 15.0 → 15.25, matching the live NCAA model.

# New design preview, round 2: Dec 13, 2026

1. **Home is highlights only:** featured game + its Streak Board props, Live now (swipe), Sports (one tap to each sport's full slate, with live/remaining counts), My teams, Today's plays, Line moving toward the model, Longest prop streaks, Saved props. Every game now lives on its sport's page.
2. **Every page in the new look:** sport cards, Today's best, Multiview, tools, Season odds, Brackets, Track record, My bets, System status, UFC, PGA get the same type (no all-caps headings), cards and spacing.
3. **Phone first:** league tabs sit above the week/date row; the score ticker is hidden on phones (scores are in the page); tighter header and cards; bigger tap targets; featured stats shortened (MIA +17.5, 59% to cover). Streak Board: filters fold behind "Filters & sort", ticker hidden, compact hero.

# New design preview (soft launch): Dec 13, 2026

Open either site with `?new=1` to turn it on for that browser (both sites share the switch), `?new=0` or the link at the bottom of the menu to go back. With it off, nothing changes. The owner approved the "blend" mockup: sidebar menu from Midnight Pro, page layout from Graphite Signal.

1. **Look:** navy / gold / sky blue, Inter type, dark by default with Light and Auto in the menu.
2. **Menu:** Game Center ↔ Streak Board switch, Home and Multiview (with count) on top, Sports, Tools, then a closed "Record & system" group (Track record, My bets, System status; the dot shows system health). Phone: tab bar with Home, last sport, Multiview, Streaks, Menu.
3. **League tabs** across the top of every page; a red dot marks sports with live games.
4. **Home is sports first:** featured game (live: the closest live game; otherwise My team, ★ value pick or strongest pick up next) with its Streak Board props, then a table per sport with time or live score, line, spread pick and cover %, total, model confidence, + Multiview and a details button. Today's plays, best picks, saved props, spotlight and the folds stay below under "More for today"; the 7-day record moved off Home.
5. **Line-move badge:** spread movement since the open, toward or away from the model's side (gold for college hoops 2+ pts toward). On Home rows and game cards.
6. **My teams pinned:** ★ teams get their own section on Home and sort first on sport pages.
7. **Search across both sites:** Game Center search also lists today's games in other sports and Streak Board props; Streak Board search lists Game Center games.
8. **Multiview "Add games":** pick games from a checklist right on the Multiview page.
9. **Streak Board:** same sidebar and tab bar, Sports list with game counts, Record tucked under "Record & calibration", featured cards for the longest streak and the highest chance.
10. **Fix (both designs):** Home could freeze in a tight re-render loop while the Streak Board streaks file was loading (also guarded on Player props and Parlay builder).

# Dashboard + Streak Board upgrades: Dec 12, 2026 (afternoon)

1. **Market test (Streak Board):** every prop with a Kalshi price is logged at 10:30 AM (~700 a day) and graded (`data/mlog/`). The Record page compares the model with Kalshi on all of them, not just the board's picks.
2. **Links both ways:** a game card's Streak props open the Streak Board filtered to that game; the Streak Board links back to the game card (`?lg=&g=&d=` deep link).
3. **Home:** "Today's plays" first (★ value picks with gap and rule record, early ★, college total leans 6+ pts off, UFC ★); Upset watch, This week, Big games and Big updates fold one tap down. Game cards show a small chart of the spread from the 15-minute line log.
4. **Past seasons count:** `data/backtests.json` holds each Drive model's walk-forward record vs closing lines. The scorecard shows it, and a ★ rule is only "proven" if this season plus past seasons clear break-even (CBB 5+ gap stays testing: 51.2% on 955 past games at 3+).
5. **Nightly page test** (8:13 PM CT): clicks through both sites with a headless browser; phone alert on any JavaScript error, an empty sport page when ESPN has games, or stale data.
6. **College hoops night-before run** (8:41 PM CT): prices tomorrow at tonight's line, logs it (`data/cbb/clv_eve/`, graded at the close) and posts early ★ with a phone alert. The scorecard shows the earlier-line record (CBB night before, NBA morning).
7. **NBA late update** (5:47 PM CT): re-prices tonight's games with the newest injury news, display only. Cards show it when it moves 2+ pts; phone note only if a pick flips. The 3 PM picks stay graded.
8. **Streak Board research view:** model chance next to Kalshi's price and the edge; last-15 bars with the line; minutes / ice time / touches trend; default sort = edge vs Kalshi (25+ pt edges and role flags last). NHL (ice time) and NFL (carries/targets) usage models: Dec log loss 0.674 vs 0.681 and 0.682 vs 0.686; NHL saves and NFL passing yards/TDs stay on the old blend.
9. **Faster start:** one data batch instead of two in a row, headlines no longer hold up the scores, history.json (0.7 MB) loads only when a view needs it.
10. **Season Tracker (football) on GitHub Actions:** `tracker_sync.py` reproduces the Claude task's NFL and NCAA rows (shadow run: 44 graded games, 0 cell differences). Shadow until next week's results also match. NFL / CFB pick models stay Claude tasks this season (see the Dec 12 chat).

# Model upgrades: Dec 12, 2026

From the "are the models the best they can be" review. Each change was backtested before it went live; the ones that didn't beat what was there are listed as off. Drive model scripts were not touched.

1. **Win % = market nudged by the model.** `model_eval.py` grades every league against the no-vig line (log loss, Brier, CLV, ATS) into `data/model_eval.json`; `market_layer.py` blends each model into the line only as much as its record earns (all at 0-2% today: no model beats the line yet). The card shows the published % and the model's own %.
2. **★ = value pick.** A star now needs a model-vs-line gap that has actually beaten the spread at the pick-time number. Only college hoops has one (5+ pts off the line, 46-38 ATS, testing). The old high-confidence ★ is kept as "Old ★" and retired Dec 11. "Top play" (80%+ favorites) is off: negative ROI in every sport.
3. **Scorecard:** new "Model vs market" panel on Track record. CLV is graded on the NBA morning line too (`clv_am`), not just the 3 PM line.
4. **College totals:** new pace x efficiency model (`totals_model.py`, hoopR box scores). Walk-forward this season: miss 13.28 pts vs the old 13.53 (market 12.95). The lean shows only when it's 6+ pts off the total: 151-104 (59.2%) in the backtest, but sensitive to settings and mostly November, so it's a testing rule. **NBA totals stay off** (43-48% at every gap).
5. **NHL expected goals:** ratings now use 0.25 goals + 0.75 xG (fastRhockey play-by-play). Holdout log loss 0.6720 vs 0.6736, better in all three seasons. **Starting goalie: off** (tuning seasons preferred no goalie term). NBA lineups/injuries and NFL QB changes were already in those models.
6. **Basketball props (Streak Board):** chance = expected minutes x per-minute rate with a negative-binomial spread. Dec holdout log loss 0.682 vs 0.687 (NBA) and 0.676 vs 0.689 (CBB); hit rates add nothing on top. It still doesn't beat Kalshi on the 70 graded priced props, so fair odds stay 75% market.
7. **UFC:** weights fit on 4,936 fights (2005-19), tested on 3,504 (2020-26): 0.6605 vs hand-set 0.6612. Stats alone lose to the line (0.600), but line + 0.26 x model beats it (0.5974, z 2.2), so that's the published %. ★ = 4+ pts over the line (314 test bets, 68.8%, +6.9% ROI, testing). Tonight's UFC 335 picks were locked under the old model and stay that way.

# Diagnostic fixes: Dec 11, 2026

From the Dec 11 health check. Model code in Drive was not touched.

1. **NHL puck line:** Cover % for road favorites used the home underdog's chance of winning by 2+ (showed ~80%, covered 5 of 13). Fixed in `nhl_daily.py`, and `nhl_model.py` now adds empty-net goals (20% of 1-goal regulation wins become 2-goal wins, fit on 2022-24, checked on 2024-26). Dog +1.5 now reads ~62-66% instead of 67-80%.
2. **NHL ★ ATS:** the Track record's ★ ATS column leaves out NHL (its puck-line pick is usually the other team +1.5), with a note.
3. **CLV close (corrected the same night):** the pickcenter close stays the primary closing line. A replay showed it matched the dashboard's own 15-minute line log in 14 of 15 NBA and 75 of 92 college games, so NBA CLV reading flat is real (the line rarely moves in the ~3 hours after the 3 PM pick), not a data bug. The line log (`data/lines.json`, last line before tip) is now only a fallback when pickcenter has no close.
4. **Totals leans off** for NBA (O/U 46.5%), college hoops (49.8%) and college football on the dashboard (38.4%). The model total still shows; no Over/Under lean is shown or graded going forward.
5. **NFL playoffs** box scores now load (`player_splits.py`, seasontype 3 weeks 1-5; ESPN's 2026 calendar has the Super Bowl at week 4, so all five are read, the AFC-vs-NFC Pro Bowl is dropped, and last season's playoffs are never picked up), and NBA play-in/playoffs for April.
6. **Totals leans, everywhere on the page:** the Parlay builder no longer highlights an Over/Under side or uses the model total in leg odds where the model's lean is off, and the CFB weather adjustment no longer creates a lean the model didn't publish.
7. **UFC history:** bouts that leave the card (cancelled, or the opponent changed) are closed as 'X' after 5 days instead of sitting as pending forever (Magomedov vs Adesanya, Pinto vs Spivac on Dec 5).
8. **Small fixes:** NHL/EPL/MLS home news (was requesting `undefined/news`), `lines.json` game state now updates to in/post, `sw.js` no longer pre-caches the old `history.js`/`picks.js`, unused imports removed.

The NBA "no games" crash (Dec 9-10) was already guarded in `nba_daily.py` on Dec 10.

# Parlay builder: Best return (ROI): Dec 4, 2026 (build 2026-12-04-r14)

Only `index.html` changed. New **💰 Best return (ROI)** button next to ✨ Best value lines. It moves each spread, total and prop line to where the parlay's expected return is highest, with guardrails: every leg keeps a 40%+ model chance and stays within 6 points (props: 25%) of the main line. Without those limits ROI always runs to long-shot alternate lines, where the estimated prices are least trustworthy. Moneylines don't move. Both buttons now show before → after for expected return, odds and model chance, with Undo. Example (Quick pick 5): start +2000, 11% chance, +127% expected return; Best value +2397, 9.4%, +135%; Best return +9689, 3.1%, +199%.

# Parlay builder: Dec 4, 2026 (build 2026-12-04-r13)

Only `index.html` changed. New **🧾 Parlay builder** tab (menu → Analyze, and a button on Home).
- **Add legs** from every sport's upcoming games: moneyline, spread and total for either side (tap to add, tap again to remove; picking the other side of the same market replaces it). The model's side is outlined in gold. **Player props** come from the Player props tab with its new **+ Parlay** button.
- **Each leg** shows its odds, the model's chance and its value (expected return). Spreads, totals and props have − / + to move the line; the odds and chance update as you go. Main lines use the real DraftKings prices ESPN carries; moved lines show an *est.* price (normal curve, with the extra margin books charge on alternate lines). Type your book's odds in a leg to use them instead.
- **The parlay**: combined odds, payout on your stake, the model's chance that every leg hits vs. what the book implies, and expected return. Same-game legs get a warning (they're correlated).
- **✨ Best value lines** moves each spread/total/prop to the line with the highest expected return while keeping the model at 55%+.
- **Quick pick 3 / 5 / 7** builds a parlay from the model's strongest legs on today's slate (NFL/CFB: this week), one per game, main lines at real prices only. Undo restores what you had.
- **Honest numbers**: the model's % is blended with the market (moneylines 60/40, spreads and totals 50/50) because raw model %s are more confident than results support, and that compounds across legs. Legs are treated as independent. Saved on this device. Statistical output, not betting advice.

# Score ticker: Dec 4, 2026 (build 2026-12-04-r12)

Only `index.html` changed. A slim score strip in the header: every sport on Home, just that sport on a sport page. Live games first (score, clock, and a green/red dot for whether the model's pick is ahead), then today's upcoming games (start time, ★ on best picks, the model's side in gold), then today's finals (✓ or ✗ on the pick). College shows only live, ranked or model-pick games. It drifts slowly (about 30px a second), stops while you touch or hover it and for 5 seconds after, swipes by hand, sits still with Reduce Motion on, and doesn't move at all when everything fits on screen. A score that just changed flashes. Tap a game to open it (on a sport page the card opens in place). Hidden when nothing is live or on today.

# Home: tool buttons + Prop spotlight: Dec 4, 2026 (build 2026-12-04-r11)

Only `index.html` changed.
- **Multiview** and **Player props** buttons sit with the sport buttons on Home (Player props shows how many props you've saved).
- **🎯 Prop spotlight** on Home. For today's NBA games and this week's NFL games it looks for a strong offense facing a weak defense (NFL: your model's offense and defense ranks; NBA: points scored vs points allowed), then picks that team's regulars at the position the defense handles worst (from the Player Splits data). For each it shows a projection (season and last-5 average, nudged by the matchup), the chance he clears a reference line just above his median (blended with his real hit rate), and why: e.g. "DET offense #2 vs ATL defense #23 · ATL allows 17% more Rush YDS than average to running backs." At most one pick per team, no lines under 1.5, players listed out or doubtful are skipped. Tap one to open it in Player props with the stat and line set. The reference line is not a sportsbook line.

# Player props, rebuilt: Dec 4, 2026 (build 2026-12-04-r10)

Changes `index.html` and `scripts/live_tracker.py`; adds `scripts/player_splits.py`, `.github/workflows/splits.yml` and six files in `data/` (the first run of the new job, so the tab works right away).

**Player props tab**
- **Combined stats:** PRA, P+R, P+A, R+A, STL+BLK, 3PM and FGA (basketball); Rush+Rec YDS, Pass+Rush YDS, Rush+Rec TD and Touches (football); H+R+RBI and total bases (baseball). Football columns are now named by what they count (Rush YDS, Rec YDS, Pass YDS) instead of several plain "YDS".
- **Quick read:** the facts worth knowing first: streaks, last-10 record, record vs tonight's opponent, back-to-backs, role changes, how tonight's opponent defends his position, and teammates who are out tonight.
- **Lines:** an alternate-line ladder (last 5, last 10, season, model % and fair odds for every reasonable line; tap a row to use it) and a range of outcomes (floor, median, ceiling, projection, histogram).
- **Splits:** season, last 5/10/20, home/away, team won/lost, rest (back-to-back / 1 day / 2+ days; football: short week / normal / off a bye), close games vs blowouts, tough/average/soft defenses, and vs tonight's opponent, each with his hit rate at your line.
- **Trend & role:** game-by-game chart with a 5-game rolling average, plus his opportunity (minutes, pass attempts, touches or targets) and whether it's growing, steady or shrinking.
- **Matchup:** what tonight's opponent allows to his position (NBA guards / forwards / centers, NFL QB / RB / WR / TE) with its rank, colored for your over or under; his games vs that opponent; and the team defense chart.
- **Teammates:** his numbers with and without each regular teammate, with anyone out or questionable tonight flagged.
- **Live:** during his game, his current number against your line.
- **☆ Save prop:** saved props show on the Player props page and on Home, update live during the game, and grade themselves at the final (on this device).

**New daily job: Player Splits** (5:40am Central) reads every NBA and NFL box score once and writes `data/nba_dvp.json`, `data/nfl_dvp.json`, `data/nba_played.json` and `data/nfl_played.json` (box scores already read are cached in `data/*_box_cache.json`). College and MLB aren't covered.

**Alerts:** one phone alert when new ★ picks post after the morning digest.

Not included: real sportsbook prop lines (needs a paid odds feed), so lines are still typed in.

# Card buttons: Dec 4, 2026 (build 2026-12-04-r9)

Only `index.html` changed.
- The "Make this your pick" (+) buttons are gone from the game cards, along with the "Your pick" badge and highlight for picks made earlier. The code stays in the file behind `MY_PICKS_OFF = true`.
- **+ Multiview** is now a visible button in each upcoming or live game's header (it turns into ✓ Multiview when added) instead of sitting inside the ⋯ menu, which is gone.

# Slip tab removed: Dec 4, 2026 (build 2026-12-04-r8)

Only `index.html` changed. The Play-money slip is gone from the menu, along with every way to add to it: "Add to slip" in each game card's ⋯ menu and in Multiview, and "+ Slip" on Player props (its book-odds box and edge readout stay). The slip code is still in the file behind `SLIP_OFF = true`; set it to `false` and put the menu item back to restore it.

# Reopening goes Home: Dec 4, 2026 (build 2026-12-04-r7)

Only `index.html` changed. Phones don't reload a page you come back to; they un-pause it on whatever you last viewed. Now, coming back to the dashboard after 30+ minutes away (or on a new day) counts as a first open: if a newer version is out it loads that automatically (no "tap to update" bar), and either way it lands on Home. Quick trips away (under 30 minutes) leave you where you were.

# Home page: Dec 4, 2026 (build 2026-12-04-r6)

Only `index.html` changed. The dashboard now opens on **Home**. Get back to it from the menu (top item) or by tapping the "Model Game Center" title.

- **Sport buttons:** NFL, College FB, NBA, College BB, MLB and UFC, each showing today's (or this week's) game count, how many are live, and ★ picks still to play. Off-season sports are dimmed.
- **Today:** the date, games across all sports, what's live now, and today's ★ best picks with Top play / Best payout / Upset tags. Tap any game to open it on its sport page, already expanded.
- **Upset watch:** every upcoming game where the model gives a 7+ point underdog over 40%.
- **This week:** graded record over the last 7 days (all picks and ★), split by sport.
- **Big games this week:** ranked vs ranked in college, and NFL games between teams at .600 or better.
- **Big updates:** key injuries from the last 3 days (Out / Doubtful / IR; football skill positions, plus NBA, with teams that have a model pick listed first), the biggest line moves (with whether they moved toward or against the model), and ESPN headlines from each sport (auto-written game previews filtered out).
- Refreshes every 45 seconds while games are live, otherwise every 5 minutes.

# Smoother UI: Dec 4, 2026 (build 2026-12-04-r5)

Only `index.html` changed. On a phone the NFL board is about 30% shorter (10,350px to 7,100px), and an open game is about half as tall.

1. **One row per injury:** a player who's out no longer shows up three times (the "changed after the pick" row, the "out" row and the footer count). Players ruled out after the pick get one row tagged "after the pick", and questionable players fold into one row per team ("ATL: 2 questionable"). Cards show at most 2 flags, and "+N more in Details" opens the Injuries tab.
2. **Details in tabs:** Model · Game · Players · Injuries, with only the open tab drawn. The tab bar sticks under the header with a ✕, and closing brings the card back into view.
3. **Refreshes only touch cards that changed,** so the board no longer redraws everything every couple of minutes and a tap mid-refresh isn't lost.
4. **Summary chips** sit in one swipeable row on phones (123px to 52px).
5. **Light motion:** details, the menu, search and the "Since your last visit" strip fade in; buttons respond to taps. All of it turns off when your phone's Reduce Motion setting is on.
6. **Calmer header:** "Updated just now / N min ago" instead of a per-second countdown, with a dot that pulses while refreshing (red when games are live). Hover or long-press for the exact time.
7. **Alert text wraps** instead of cutting off with "…".

# Four new features: Dec 4, 2026 (build 2026-12-04-r4)

Changes `index.html` and `scripts/live_tracker.py`.

1. **Why it missed:** every lost pick gets a one-line verdict on its card (Close finish, Bad bounces, Lost the key stats, or Model misread this one), with the margin it lost by, how far off the model was, and the two stats that swung it. Details has the full breakdown: projected vs final score, which team beat its projection, turnovers or hot shooting, rest, and whether Vegas missed it too. It works for games in the current picks files.
2. **Rest & travel (NBA, college hoops):** chips on the game card for a back-to-back, 3 games in 4 nights, a 2+ time-zone trip since the last game (West → East or East → West), and a "Rest edge" when a rested team plays one on a back-to-back. Built from the previous 3 days' scoreboards.
3. **Since your last visit:** a strip at the top of each league's board that shows what changed since you last left the page: picks that went final (and the ★ record), new model picks and ★ picks, line moves of 1+ point on model picks (toward or against), and key injury changes on teams with picks. ✕ hides it until the next visit.
4. **Upset alerts:** before a game, when the model gives a 7+ point underdog over a 40% chance, the card shows "🐶 Upset pick" (the model's own pick) or "🐶 Upset watch" (the model still picks the favorite, but by less than Vegas). Your phone gets an alert (ntfy, every 15 minutes, any model pick, not just ★) when the line has also moved 1+ point toward the underdog since the pick appeared. Games where ESPN swapped home and away are skipped so they can't trigger a false alert.

# Dashboard fixes: Dec 4, 2026 (build 2026-12-04-r3)

Only `index.html` changed. Already uploaded to kfarris85/dashboard (main).

1. **Picks that fail to load now say so.** If `data/picks.json` doesn't download, the board shows "Couldn't load model picks" (not "picks aren't in yet") and retries every 30 seconds.
2. **Faster first load:** the page no longer loads the old `history.js` and `picks.js` (Nov 5 snapshots) before it appears. `data/picks.json` and `data/history.json` replace them. Both files stay on the site because `sw.js` still lists them.
3. **Week label:** when ESPN and the picks sheet number the week differently (College FB: ESPN Week 14 = sheet "Week 15"), the header shows both, for example "Week 14 / sheet: Week 15".
4. **Team names:** names ESPN squeezes into vowel-less stubs ("Jarvis Chrstn") now show the school's full name ("Jarvis Christian").

Local only (not on GitHub): `server.ps1` handles up to 16 requests at once, so one slow ESPN call no longer stalls the dashboard when it runs from `Start Dashboard.bat`.

# Dashboard round 3 + new menu: Dec 1, 2026

Upload everything in this folder to kfarris85/dashboard (main), keeping the folder paths. It replaces `index.html`, both scripts and `season.yml`, and adds `sw.js`, `manifest.webmanifest` and the `icons` folder.

1. **College Football Playoff** (Bracket tab, new "🏈 CFP" toggle): 10,000-run odds for the 12-team bracket (quarterfinals, semis, title game, title) and the model's bracket. Tap a team to make it your champion. It uses a projected field (your top 12) until Selection Sunday; to switch to the real bracket, add `data/cfp_bracket_field.json` = `{"teams":[{"seed":1,"id":"<ESPN id>"}, … 12]}`, or ask Claude to build it. Created by the nightly Season Sim run.
2. **Team pages:** tap any team name on a game card. Each page shows:
   - power rating and rank
   - rating trend
   - season or playoff odds
   - next games with the model's win %
   - recent results
   - injury report
   - the model's record in that team's games
3. **Morning digest:** one phone alert a day on the first tracker run after 10:30am Central, with that day's ★ picks (Wed/Thu it includes the weekend's football), line moves toward or against them, and any stale-pick warnings.
4. **Install as an app:** on iPhone, Safari → Share → Add to Home Screen. On Android, Chrome → menu → Install app. It opens full-screen with its own icon and falls back to the last data it loaded when there's no signal.
5. **⚔ Matchup** tab: pick any two teams in a league (NFL, NBA, CFB, CBB), choose neutral or home, and run it through the Game sim.
6. **Live projected final:** on live games with a model pick, the projected final score from the current score plus the model's pregame pace for the time left, with a win %.
7. **Model vs Vegas race** (History tab): a running chart, by sport, of the games where the model and the Vegas favorite disagreed, with who's ahead.
8. **MLB pitcher what-if:** for MLB games the Game sim slider switches to runs (±3, in quarter runs) with pitcher-change guidance. It's ready for when MLB picks return in spring.

Also fixed: final-score alerts now only fire for games that started within the last 18 hours, so a first run won't flood your phone.

After uploading, run **Season Sim & Ratings** once from the Actions tab so the CFP odds appear.
Statistical model output, not betting advice.

## 2026-12-18 — model logic audit
- **History re-grade (publish_data.py):** ATS and O/U are now re-graded from the final score on every publish instead of trusting the Season Tracker Log cell. Fixes 16 legacy cells: 10 college hoops spreads (Nov 23–24), 3 college football spreads (Nov 7), 3 NBA totals (Nov 23, 27). Cause: ESPN flips home/away on some neutral-site games after picks are made (e.g. Oregon State vs San Francisco, Nov 24) and the old grader paired the picks sheet's home team with ESPN's home score. Straight-up results were already right.
- **Graders hardened (cbb_daily.py, nba_daily.py):** scores and closing lines are matched to the picks by team abbreviation, so a flipped game grades correctly. No GitHub-era game was affected.
- **NHL double count (model_eval.py):** NHL games were read from history.json and from data/nhl/results, so every game counted twice (182 vs 91). Would have switched on NHL calibration at 150 real games instead of 300.
- **Name matching (market_layer.py):** exact team name first. 'LA'/'LAC' and 'SA'/'SAC' prefix-matched each other, so those games lost their model-vs-line gap.
- **Golf finishes (pga_daily.py):** ranked by rounds completed, then score. Score alone ranked missed-cut players at +2 over 36 holes ahead of 72-hole finishers worse than +2. Q-School (no cut) grades were unaffected.

## Weakness review fixes #1, #3, #4, #5, #6 (Dec 18, 2026)
- #6 Early-model badge: leagues under 300 graded picks (model_eval n) show "early · N graded" on cards, the quick panel and a page note.
- #5 Page Test checks numbers: projected score on every team-sport pick, projected winner = pick, model within 30 pts of the market,
  daily models have today's picks (NBA/CBB/NHL), NFL/CFB cover upcoming games, CFP bracket = official field after Selection Day.
- #4 ESPN: scripts/espn_watch.py in every Live Lines run checks scoreboard/summary/odds fields per in-season league; 2 failures in a row
  -> phone alert (6 h repeat), recovery message; data/espn_watch.json + Status page row. Browser keeps the last good scoreboard per URL
  (Cache API 'gc-sb-backup', 36 h) and shows a "saved copy from X min ago" banner when ESPN fails.
- #1 Line value first: sport pages lead with beat-the-close % (model_eval clv) + ATS vs 52.4%. ★ = pre-registered night-before line
  alert for college hoops (data/cbb/clv_eve picks, model 3+ pts off the night-before number, status testing) via publish_data.line_alerts();
  labeled "★ Line alert". Data behind it: no league's model win % earns weight over the market (w_use ~0); CBB picks beat the close
  427-323 (z 3.8); the old gap ★ went 15-21. No new ★ rule was fit to past results.
- #3 College Football Model on GitHub (shadow, .github/workflows/cfb.yml, scripts/cfb_weekly.py): Drive scripts + cfbfastR data + ESPN
  finals/slate; first run matched the Claude sheet 15/15. Check + go-live scheduled Dec 24. NFL cutover check stays Sun Dec 20.

## Fantasy: paste your roster (Dec 18, 2026)
- League ids removed (data/fantasy_cfg.json deleted, fantasy_league.json emptied); the GitHub league route stays dormant until a config is added.
- My team → "Paste your whole roster": copy the roster from the ESPN or Yahoo app and paste; names (incl. Yahoo's "J. Allen" style) are matched to the
  player file and become this device's list (replace by default). No sign-in, works for private leagues and any site. Kickers/defenses aren't tracked.
- The public-ESPN "Add a league" box is now a collapsed option on the tab.

## Fantasy: private ESPN + Yahoo leagues through GitHub (Dec 18, 2026)
- data/fantasy_cfg.json: two leagues (removed later the same day at the owner's request). Every device sees them and picks its own team.
- scripts/fantasy_league.py: Yahoo reader (XML API: standings, rosters with week points, scoreboard); Yahoo players mapped to ESPN ids by name+position
  so the tab's player data lines up. OAuth refresh token kept ENCRYPTED in data/yahoo_token.enc (key = YAHOO_CLIENT_SECRET secret).
  fantasy_league.json gets "pending" for leagues waiting on setup; the Fantasy tab shows what's missing.
- New workflow "Yahoo connect": paste the one-time code Yahoo shows; it saves the sign-in and reads the leagues right away.
- Needs from the owner: ESPN_S2 + ESPN_SWID secrets; a Yahoo developer app (Installed Application, Fantasy Sports read, redirect oob),
  Yahoo's Fantasy API confirmation form, YAHOO_CLIENT_ID + YAHOO_CLIENT_SECRET secrets, then the sign-in.

## Fantasy: add your own ESPN league on each device (Dec 18, 2026)
- Fantasy tab → "Add a league" box: paste an ESPN league ID or the league link. Saved on that device only (localStorage fanleagues),
  read straight from ESPN's fantasy API in the browser (tested: ESPN allows it for public leagues), refreshed every 5 min, every 30 s when games are live.
  Pick your team in the league card; each phone keeps its own leagues and team. Remove button per league.
- Private ESPN leagues come back 401 from a web page; the box says so and points to "Make league viewable to public" or the repo connection
  (data/fantasy_cfg.json + ESPN_S2/ESPN_SWID secrets, scripts/fantasy_league.py). Yahoo still needs the repo/OAuth route.
- Bug sweep: site deploy retries once after GitHub's "No artifacts named github-pages" hiccup; Page Test opens every menu page.

## CFP picks on the dashboard (Dec 18, 2026)
- Brackets → College Football Playoff now opens with round-by-round CFP picks: first round from the picks sheet (line, market-checked win %, ★, QB flag), quarterfinals/semis/title game from your ratings at a neutral site.
  Not-yet-decided teams show "proj" + their chance to get there. ESPN's postseason scoreboard adds kickoff/TV, live and final scores, ✓/✗ on each pick, a CFP record, and real winners carry forward.
  Title chances recompute from actual results (exact bracket math, not the nightly sim).
- College football page: a "CFP picks" strip at the top (pick + win % for each undecided game with both teams set) that opens the bracket.
- Bracket note fixed: home edge 3.5, SD 15.25 (matches the sim constants).

## Matchups on game cards + official CFP bracket (Dec 18, 2026)
- Game cards: new Matchups block. Each offense unit vs the other team's matching defense unit, ranked (1 = best), with a bar that leans to the side with the edge (++ = big edge) and a one-line "biggest edge".
  Football: Pass, Run (+ Pass pro, 3rd down for NFL; Big plays, Finishing for CFB). NBA/CBB: Scoring, Shooting, Turnovers, Off. boards (+ Free throws NBA). NHL: 5-on-5 chances, Danger shots, Power play vs PK. Soccer: model attack vs defense.
  Quick panel shows the first two rows per side; the full card shows all. Sources: nflverse, CollegeFootballData, hoopR, CollegeBasketballData, MoneyPuck, soccer model ratings.
- Soccer ratings.json now flags current-season teams (cur) so relegated teams don't count in ranks.
- CFP bracket: official field in data/cfp_bracket_field.json (Selection Day Dec 6). Was showing the model's projected top 12.
- CFB playoff picks re-priced against current lines in "2026 CFB Week 17 Picks (Dec 18)" (Indiana now -1.5, Texas -17.5, Tennessee -4, Miami -7; Texas Tech QB flag).

## Money tools + smarter alerts: Dec 12, 2026 (night)

**Your real money**
1. **My bets** (menu): log a real bet from any game (`+ Log bet` on the model block, or ⋯ → Log a bet), from the parlay builder (`Log this parlay`), or from any Streak Board prop. Spreads, totals and moneylines grade themselves from ESPN and record CLV from the 15-minute line log; props and prop parlays you mark Won/Lost. Profit, ROI, CLV, by pick type, by sport, a profit chart, export/import between devices. Saved on the device only.
2. **Good-down-to numbers**: every ★ value pick shows the worst line still worth taking (the rule's gap still clears) and whether the current line is past it. College total leans show the same. ✓ Best picks show the fair price and the price worth paying (in odds and Kalshi cents).
3. **Stake sizer**: quarter Kelly, capped at 0.5% of bankroll while a rule is testing and 2% once proven. Total leans get a flat 0.25%. Set your bankroll on My bets for dollar amounts. Best picks at the usual price show "no edge at this price" - that's honest, not a bug.

**Accuracy**
4. **Bowl watch**: twice a day in Dec-Jan, ESPN headlines about opt-outs, the transfer portal, coaching changes and injuries for every bowl/CFP team (`data/cfb/bowl_watch.json`). Bowl picks are on hold until you tap "Checked, keep the pick".
5. **Second opinion**: ESPN's pregame BPI/FPI is captured for every ★ and ✓ pick (3x a day) and graded agree vs disagree on Track record. ESPN drops the projection after games end, so the record starts Dec 12. Open a game's details to see "ESPN agrees / disagrees" on the card.
6. **When to bet** (Track record): pick-time vs close line movement per sport. College hoops: lines move toward the model 57% of the time, so bet when the pick posts. Night-before and morning numbers fill in over the next ~2 weeks.
7. **Auto-demote**: once 50+ live ★ value picks are graded, the rule switches off if they're under 52.4% ATS (back on at 53.5%). Any rule change sends one phone alert.

**Day to day**
10. **Follow teams**: ⋯ menu on any game or the team page. Followed teams get a ⭐, a "My teams" filter, and a "Your teams" section on Home.
11. **Alerts**: one morning digest (~10:30 AM) with good-down-to numbers; one ping 30-45 min before each ★ / total lean with the current line (still good / PASS); one nightly wrap. Per-game finals, line-move and live sweat pings are folded in or gone. Tapping an alert opens that game or page. The college hoops 8:11 AM summary is off (the digest covers it; `CBB_PHONE_SUMMARY=1` brings it back).

## Fun stuff: Dec 12, 2026 (evening)

**Game Center**
1. **You vs the Model**: tap a team's dot to make your own pick. Home shows this week's record for you, the model and the Vegas favorite on the same games, plus weekly trophies. Picks you made on games that aren't on screen get graded from ESPN (at most every 10 minutes). Picks live on this device only.
2. **Badges** (Track record): 10+ straight, called upsets (model took the Vegas underdog and won), 5-0 ★ weeks, and 5-0 nights in one sport.
3. **Pretend bankroll** (Track record): $10 on every ★. Old ★ is paid at the no-vig Vegas moneyline less a 4.5% vig; value ★ is paid at -110 against the spread. The prices are estimates. Season to date the old ★ is -$138 on 971 picks.
4. **Bad Beat Hall of Fame + Robbery of the Week** (Track record): straight-up losses by a bucket, a field goal, or one goal/run, and spread misses by a point or less. Robberies are the lucky version.
5. **Week in review** card and image now show the Robbery of the Week and the week's badges. Long lines on the image squeeze to fit instead of being cut off.
6. **Game of the Night** banner on Home: the closest call the model sees, boosted for ranked vs ranked, two winning teams, a ★ pick, or a pro league. Tap it to open the game.
7. **Parlay sweat meter**: once a leg's game starts, each leg shows the live score and where it stands (covering by X, needs N more, up/down). It refreshes every minute while the page is open. It sends no alerts.

**Streak Board**
8. **On Fire mode**: props on 8+ straight that your game model isn't against glow, with an ON FIRE tag. A **Heaters** strip at the top lists up to 10 of them, model-agrees first. Tap one to jump to it. Chalk (-250 or worse) and role-change props are left out.

**Phone alerts**: ntfy is publishing fine (7 messages in the last 12 hours, including this morning's CBB ★ summary). The gap is on the phone side; see the note in chat.

## New menu
The menu now has four groups, each item with an icon and a one-line description:
- **Games:** NFL, College FB, NBA, College BB, MLB (marked off-season when it is), UFC, Today's best, Multiview
- **Analyze:** Line check, Game sim, Matchup, Player props
- **Season:** Season odds, Brackets
- **Track:** Track record, Play-money slip

It shows two columns on a phone and wider cards on a computer. The button at the top shows the current page's icon and name.

## 2026-12-13 nx22 — LED score ticker
- Score ticker restyled as an LED sign (after the Glance Scroll board): black panel, dot-matrix Doto type, LED dot mask, glow.
- Each game is a panel: logo + team abbr in team color (dark colors swap to the alt color or get brightened), white scores, league tag, amber clock (red when live), down & distance / count, blinking RED ZONE, model-pick dot, ✓/✗ on finals.
- Now shows on phone in the new design (was hidden) and on Arena. Menu → "LED score ticker" turns it off (back to the old strip on desktop, hidden on phone).
- sw cache gc-v1146.

## 2026-12-13 nx23 — ticker made HD
- Dropped the dot-matrix font, LED dot mask and glow. Same black panel and same info, in crisp Inter Tight + JetBrains Mono with tabular numbers, larger type, full-res logos.
- RED ZONE is now a solid red tag with a soft pulse; red underline on that game's panel.
- Menu toggle renamed "Scoreboard ticker". sw cache gc-v1147.

## 2026-12-13 nx24 — Arena: more fun, more eye appeal
- Play animation (football): last pass draws an arc, runs slide out from the line, the ball travels to its new spot. New plays only.
- Celebrations: TOUCHDOWN / FIELD GOAL / GOAL / HOME RUN / RUN SCORES burst in the scoring team's colors with confetti; LEAD CHANGE for basketball; BIG PLAY (+20 yds), TURNOVER, SACK banners. Respects reduced motion.
- Shot maps: team filter (both / away / home) and period filter (NBA, CBB, NHL, soccer); MLB "This at-bat / Pitcher's game" toggle with the pitcher's whole map and pitch mix (share, avg mph). New basketball Shot zones card (paint / mid / 3 by team) + hot hand (3+ straight makes).
- Momentum chart: ESPN win % with team-color fill (home above, away below), period lines, scoring marks, biggest-swing callout.
- Model tracker: cover meter vs the line, model projection vs now, scoring pace, % of game played. Stats only.
- Team-color header: split gradient, team-color top stripe, big faded logos. Night lighting on outdoor fields after 5 pm.
- Football drive chart: every drive as an arrow on a mini field, colored by result.
- Hot players: 🔥 on leaders with big lines (300 pass yds, 100 rush/rec, 30 pts, 2 goals…). No player photos.
- Red Zone mode: jumps to NFL/college red-zone trips (and MLB runners in scoring position, 7th+, within 2) and back to your game; "Back to …" button.
- Score alerts: chime (vibrate on Android) when the game you're watching scores.
- Fix: ticker team/score fonts were being overridden by the old ticker rule (light theme scores looked dim).
- sw cache gc-v1148.

## 2026-12-13 nx25 — ticker: live only
- Ticker shows only live games. With nothing live, it shows the next scheduled games (soonest first, up to 20). Finals no longer appear. sw cache gc-v1149.

## 2026-12-13 nx26 — Arena game arrows
- ‹ › arrows on both sides of the Arena game picker step to the previous/next game (selected chip slides to center); "5/14" position on desktop; ←/→ keys do the same on desktop.
- Picker keeps its scroll position on the 12-second refresh instead of jumping back to the start. sw cache gc-v1150.

## 2026-12-13 nx27 — Multiview live rows (after SuperFan Sports)
- Rows view redesigned per game: logos, full team names, records, big scores; right column with league, clock (red when live), down & distance / outs, TOUCHDOWN / FIELD GOAL tag.
- Live strip: football mini field (team-color end zones, this drive's arrow from its start to the ball in the offense's color, ball, yellow line to gain, red-zone tint); baseball diamond with runners + balls/strikes/outs + batter/pitcher; basketball/others ESPN win % bar in team colors.
- Last play on one or two lines; footer with TV, weather (from ESPN, or Indoors) and the model pick chip. Tap still expands the full card.
- Cards view gets the field / diamond + last play under the teams (keeps its existing win % bar).
- norm() now keeps ESPN's scoreboard weather. sw cache gc-v1151.

## 2026-12-13 nx28 — hide the desktop sidebar
- "Hide menu" button at the top of the desktop sidebar (or press [ ). The page goes full width and a ☰ button appears left of the title to bring the sidebar back. Remembered per browser (mgc_sbh). Phone unchanged. sw cache gc-v1152.

## 2026-12-13 nx29 — motion layer (also on the Streak Board)
- One shared script watches re-renders and animates only what changed:
  - Scores roll up (odometer) and their card flashes, in the team color where the row has one (ticker, Multiview, Home, Arena, tiles, game cards).
  - Page change: content fades/slides in; cards ease in one after another (first appearance only, not on refresh).
  - Cover % / heat chips count up from 0; win %, cover-meter and zone bars fill on first appearance.
  - Live bars and markers glide to new values (game-card win %, Multiview win % bar, mini-field ball/arrow/line to gain, model tracker pin, live drive bar).
  - Cover / pick status flips with a green or red flash when it changes.
  - New ticker panels slide in.
  - "Loading…" boxes become a shimmer placeholder.
  - Live clocks get a pulsing dot; 🔥 badges flicker.
- Off entirely when the device asks for reduced motion. sw cache gc-v1153.

## 2026-12-13 nx30 — ticker opens the Arena
- Tapping a game on the ticker opens it in the Arena (NFL, college FB, NBA, college BB, NHL, EPL, MLS, MLB). Other sports keep the old jump to their game card. sw cache gc-v1154.

## 2026-12-13 nx31 — PGA tab redesign + Home Multiview rows
- PGA (new design): header with round tag (Round 3 · Moving day / Final round), live badge, TV, leader card (total, today, holes left, ties).
- Leaderboard rows: position, ▲▼ movement since the round began, flag + name, big to-par total, today with a holes-done ring (* = started on 10), model win / top-10 %, R1–R4, and an 18-square strip of this round (eagle, birdie, par, bogey, double+). Legend on top.
- Projected cut line (top N & ties, N from the model file, default 65) in rounds 1–2 with bubble players marked; "Missed the cut" divider after.
- ★ pins players into a "Your players" card (saved per browser).
- Tap a player: real scorecard for any round (R1–R4 tabs): par row (worked out from the field, per round so multi-course events are right), circles / double circles for birdie / eagle, squares / double squares for bogey / double, Out / In / Tot, plus counts.
- Side: "On the course" feed built from hole changes between refreshes (first load shows each top-25 player's latest notable hole), model odds bars (win + top 10 on the cover-% color ramp), race chart of the top 10 to par hole by hole.
- Fix: "Today" used to show only the last hole's score (ESPN's hole scoreType is per hole, not running). Now the sum of the round's holes. Hole numbers now come from ESPN (back-nine starters).
- Motion: totals and today roll on change, rows glide on reorder, strip squares pop in.
- Home's My Multiview now uses the same live rows as the Multiview tab (tap to expand the full card on Home).
- sw cache gc-v1155.

## 2026-12-14 nx32 — Fox Sports as a second team-stats source
- New job: scripts/fox_stats.py (workflow fox.yml, started by the Dashboard Clock at 6:41 AM, 10:41 AM, 2:41 PM, 5:41 PM CT). Reads Fox Sports' public game pages for the next 3 days (NFL, college FB, NBA, college BB, NHL) and keeps the pre-game team stats panel -> data/fox_stats.json. Server-rendered HTML only, no API keys, 1.2 s between pages. First run: 68 games (NBA 26, NHL 20, CBB 18, CFB 3, NFL 1).
- Game details → Game tab (upcoming games): "Season stats · Fox Sports" table next to ESPN, ✓ where the two agree, ESPN's number shown where they don't, plus Fox's standing line (NBA/NHL/CBB) and a link to the Fox game page.
- NFL/CFB passing yards differ on purpose: Fox is net of sack yards (the NFL's official team figure), ESPN's pre-game number is gross. Shown as "ESPN 222.6 gross", not counted as a disagreement. NBA turnovers matched as ESPN total minus team turnovers (Fox counts player turnovers).
- PIT @ JAX check: points, rush yards, points allowed and rush yards allowed all match; only passing yards differ (sacks).
- sw cache gc-v1156.

## 2026-12-14 nx33 — more team-stat sources (T-Rank, MoneyPuck, CollegeFootballData)
- scripts/team_sources.py runs in the same job as Fox (workflow renamed "Team Stats Sources"; fox.yml):
  - MoneyPuck (NHL): season team file from their download page -> data/moneypuck.json: xG share (all, 5v5), 5v5 shot-attempt share, 5v5 xG for/against per 60, high-danger shots per 60, PP xG/60, PK xG against/60, goalie saves above expected, finishing (goals minus xG). Credited in the table.
  - CollegeFootballData (college FB): SP+ (overall/off/def), EPA per play off/def with ranks, success rate, explosiveness, points per scoring chance, havoc, field position -> data/cfbd.json. Needs the free key in the CFBD_API_KEY repo secret; skips quietly until then; once a day (free tier is 1,000 calls a month).
  - T-Rank (college hoops): barttorvik.com answers GitHub's servers with 403 Forbidden, so it's off by default (code kept; torvikHTML shows nothing without the file). Plan: college hoops from CollegeBasketballData (same company and key as CFBD) once the key is in.
- Game details → Game tab: "MoneyPuck · expected goals" (NHL), "Advanced · college football" (CFB), "T-Rank" (CBB) tables, away vs home, better side in green, ranks where the source has them.
- Workflow fix: the commit step now adds only files that exist (one missing file had made git add skip all of them).
- sw cache gc-v1157.

## 2026-12-14 nx34 — CFBD key in; college hoops from CollegeBasketballData
- CFBD_API_KEY added by the owner. cfbd.json: 138 FBS teams, all matched to ESPN (CFBD ids are ESPN ids).
- New cbbd source in scripts/team_sources.py (same key): adjusted offense / defense / net ratings with ranks, pace, four factors, 3P% -> data/cbbd.json (363 of 365 matched; St. Thomas-Minnesota and New Orleans unmatched).
- College hoops game details now show "Adjusted efficiency · college hoops" from CBBD (T-Rank used only if CBBD's file is missing).
- CFB table: drive start shown as own yard line (CFBD gives yards to goal).
- Manual runs of the job force the once-a-day CFBD/CBBD pull. sw cache gc-v1158.

## 2026-12-14 nx35 — navigation
- Every page change writes the page into the address (#/nfl, #/arena/nfl|<game>, #/pga …). Refresh stays on the page (and the Arena game) instead of going Home; pages can be bookmarked.
- Browser / phone back and forward step through the pages visited (pushState; same-page updates replace instead of stacking), and each page comes back at the scroll spot you left it (kept for the tab session).
- New ‹ Back button left of the title once there's somewhere to go back to; after scrolling down it floats at the bottom-left (above the phone tab bar). Alt+← works too (browser default).
- sw cache gc-v1159.

## 2026-12-14 nx36 — drive chart newest first
- Arena drive chart lists the current / most recent drive on top. sw cache gc-v1160.

## 2026-12-14 nx37 — floating Back removed
- Back button stays in the header only; no floating pill on scroll. sw cache gc-v1161.

## 2026-12-14 nx38 — expanded card cleanup (option A)
- Open card = verdict strip (pick, model vs Vegas/Kalshi, edge or no edge), tabs Model/Stats/Players/Injuries (with count), compact model table, 'What changed since the pick', one action row (Line check · Simulate · Log bet). Old model block, line charts, power trend, rest etc. under 'Full model detail'.
- Fixed: a second sitHTML() (Situations tested table) shadowed the live down-and-distance on every card and Multiview; renamed sitTestHTML.
- sw cache gc-v1162.

## 2026-12-15 nx39 — league labels on Today heatmap
- Every Today tile shows its league (NFL, CFB, NBA, CBB, NHL…), including live and final tiles. sw cache gc-v1163.

## 2026-12-15 nx40 — Multiview sync for the Android widget
- Multiview list (teams, start time, model pick) posts to ntfy.sh topic mgc-mv-4rjygvdfruerc6 on change, after Multiview loads, and every 6 h. The 'Multiview Games' Claude widget reads it and pulls scores from ESPN's core API. sw cache gc-v1164.

## 2026-12-15 nx41 — heatmap league chips readable
- League label on Today tiles is a white chip with dark text. sw cache gc-v1165.

## 2026-12-15 nx42 — Arena drive chart: defensive TDs
- A pick-six / fumble-return / return TD on a drive now shows as a turnover (purple, short bar) instead of a TD drive for the team that lost the ball. Seen on BUFF vs UNT (Frisco Football Classic). sw cache gc-v1166.

## 2026-12-15 nx43 — update keeps your page
- Tapping 'New version ready' reloads to the same page (#/arena etc.) instead of Home. sw cache gc-v1167.

## 2026-12-15 nx44 — pick-six drive bar ends where the ball was lost
- sw cache gc-v1168.

## 2026-12-15 nx45 — line to gain on goal-to-go
- '& Goal' downs draw the yellow line on the goal line (Arena field, old Arena field, Multiview mini field) instead of hiding it. sw cache gc-v1169.

## 2026-12-15 nx46 — line to gain survives timeouts
- When ESPN's situation has no down & distance (timeouts, reviews, breaks), the yellow line comes from the drive's last real play. sw cache gc-v1170.

## 2026-12-15 nx47 — line-to-gain fallback skips timeouts
- sw cache gc-v1171.

## 2026-12-15 nx49 — new pages open at the top; Sports button
- Changing pages scrolls to the top (Back still returns you to where you were).
- Phone bar: the sports button always reads 'Sports' with a trophy icon. sw cache gc-v1173.

## 2026-12-15 nx50 — football ball spot when ESPN's yard-line code differs
- ESPN writes 'BUF 41' while Buffalo's abbreviation is BUFF, so the ball and line to gain were drawn on the wrong half (UNT 41). fbOwnSide() matches the code to the closer team (Arena field, game picker mini bar, Multiview field). sw cache gc-v1174.
