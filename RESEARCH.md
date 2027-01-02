# Edge research log

One idea a day from the "Daily Edge Research" scheduled task (started Dec 27, 2026). Goal: beat the betting line, or close the gap to it.
Read PLAYBOOK.md sections 6 to 10 first: they list what has already been tested. Nothing here changes a live model or a pick. The owner approves every change.

## The bar

- **Write the test down before running it:** the idea, the price it bets at, the seasons used to tune, the seasons held out, and what counts as a pass. One try on the held-out seasons.
- **Price:** a line that could really be bet at the time (opening or logged price), after vig or the Kalshi fee. Closing-line tests only measure how close the model is.
- **Lead:** held-out profit after costs, z 3 or better, 300+ bets, better in most held-out seasons, not carried by one season. With an idea a day, z 1.645 would pass by luck about 18 times a year.
- **Closer to the line:** smaller held-out miss than the live model, t 3 or better, in most seasons.
- **A lead is not an edge.** It goes to a live paper test next, then needs the normal bar (150+ graded, 95%) on new games.
- **Same data, many tries:** the more ideas tested on one season set, the less a pass on it means. The test count below is part of every verdict.

Tests run: 260 | Leads: 0

## Queue (best first; the task adds, drops and reorders)

1. WAITING ON GAMES (see Test plans), nothing to build: (a) college hoops openers, December on; (b) Kalshi leads, the book follows, games from Dec 30. Hours since posting: the early-lines log, once it has 300+ graded.
2. (Needs the Streak Board repo; see Waiting on the owner) Player props: price the combos (Pts+Reb+Ast and the like) from Kalshi's own single-stat ladders and bet the combo when it is off by more than the cost. Data: scripts/research/kalshi_prop_ladders.py (see Data notes). Prices through Dec 29 have been looked at once, so tune on those and hold out Dec 30 on.
3. Player props by stat: is any market priced worse than the others? Mostly answered Dec 30: no stat made money buying overs at 70+ cents on the held-out days beyond a handful of bets. NBA Pts+Reb+Ast (-6.9%) and points (-5.4%) lost the most, found after the fact. Try again only on games from Dec 30 on.
4. How fast lines react to news (NBA scratches, NHL starting goalies, quarterbacks). Partly answered Dec 29: after a gap of 4+ cents the book was unmoved an hour later about half the time. Left to do: tie the gaps to injury reports.
5. Resting orders on Kalshi: how often they fill, and whether the filled ones lose more (Section 7 assumed every order filled). A rough version can be run on the prop ladders: place the order at one save, call it filled if a later save's ask is at or under it. The Dec 30 test says why it matters: at the midpoint with no fee, 50 cents and up is about +0.3 to +0.7% (z under 1), so all of the loss is spread and fee.
6. NEXT, needs only this repo: Kalshi against itself: before the game, does the winner price disagree with Kalshi's own spread price by more than both fees, and which side is right? Data: Kalshi snapshots (Data notes). Source: [Polymarket NBA study, 2026](https://arxiv.org/html/2605.00864v1): 290 such gaps in 173 games, but only 11 before tip-off, most too thin to fill $100, and costs left out. Expect few.
7. NFL and college football key numbers: cover chance from the real margin spread, not a smooth curve.
8. First-half and team-total markets: is there free line history to test against?
9. College football openers: only games 7+ points off, by week and conference.
10. MLB totals: late wind and temperature changes after the opener (before Opening Day).
11. MLB starters on SIERA or xFIP (before Opening Day).
12. Why college hoops totals 6+ points off the line move away from the model (14 toward, 29 away, Dec 2-23): what is the market seeing? Then the past-closing-totals ratings beside the live totals model.
13. NHL totals: starting goalies and back-to-backs together.

## Data notes

- **Kalshi price history (found Dec 27):** the git history of data/kalshi.json holds about 2,190 saved versions since Dec 5, 2026: winner, spread and total prices, all leagues. data/lines.json keeps timestamped book lines for its games. Together they cover the Kalshi ideas; scripts/research/kalshi_vs_book.py joins them (1,155 of 1,356 book games matched; the clone is shallow, so fetch history first). Limits: three weeks so far, mostly mid prices rather than prices you could buy at (ca/ch, the buy cost, is there for some games only), and no start times, so join to the schedule and drop anything after the start.
- **Kalshi prop ladders (found Dec 30):** the public Streak Board repo's git history of data/kalshi.json holds about 630 saves since Dec 5 with every rung (25+, 30+...) and both sides' prices, NBA, NFL, NHL. scripts/research/kalshi_prop_ladders.py joins it to final stats: 36,785 contracts, 214 games, Dec 12-29, every result matching the graded log. The spread is 1-2 cents on 81% of them. Saved odds include a fee, and the fee formula changed the evening of Dec 23; the script takes it out. Limits: only players in the graded log who played, and no depth, so a price may be good for a few contracts only.
- **data/mlog holds one side's price on most rows:** the side the board liked, not a random one. Don't use it alone for price tests.
- **Reversed college hoops lines (found Dec 28):** in 22 games since Nov 2025, nearly all neutral-site tournaments, the feed has the spread on the wrong team (Utah +27 against Mississippi Valley State). The moneyline is reversed too, so the live bad-line check misses it. They made the model look 20-2. About 20 were in 2025-26 and 1-2 this season; 2022 and 2023 have about 30 more. Any hoops backtest has to drop them (clean() in scripts/research/cbb_openers.py does).
- **Reversed lines in the live feed too (found Dec 29):** data/lines.json had the spread on the wrong team at the last save before the start in 14 games, Dec 5-21 (13 hoops, 1 college football, neutral sites). Often it flips in the last hours, so the "close" is wrong. Kalshi's winner price catches it.
- Kalshi's winner contracts cost about 1.4 cents over fair for the two sides together (asks since Dec 23), so 0.7 cents a side. Spread and total asks aren't saved.
- College hoops openers exist only from Feb 2025 on.
- Checked Dec 27, no use: ImpliedData on Hugging Face (its free set has Kalshi titles only, no prices).
- [Prices, Probabilities, and Parlays, Jul 2026](https://arxiv.org/abs/2607.14430), abstract only: 23 million Kalshi sports trades. Prices are close to right mid-contract and drift in the last ten minutes; cross-game parlays are overpriced, worse with more legs. Backs the no-combos rule. No betting test in it.

## Test plans

**Written Jan 1, 2027: Kalshi against itself.** Does Kalshi's winner price disagree with its own spread price, and which is right? NBA, college hoops, NFL, college football. The normal link between the two is fitted on Dec 5-20 prices only (no results), by league.
- Tuned Dec 5-20 (600 games, 8 settings): buying the winner side lost at every gap size (-5 to -11%). Trusting the winner price and buying the spread: -5.2% at 2+ cents, +1.8% at 3+ (259 bets), +6.7% at 4+ (96), +21% at 5+ (25). **Picked: spread, 3+ cents**, the smallest gap that made money.
- Bet: the first save 15+ minutes before the start with a 3+ cent gap, buy the spread side the winner price favors at Kalshi mid + 1 cent + taker fee (spread asks are not saved). One bet a game. Held out Dec 21-31, one look: scripts/research/kalshi_self.py.
- Pass: the bar. About 430 games are held out, so 300 bets is out of reach: the best it can earn today is "can't tell yet", then a count on new games. A losing held-out record ends it.

**Written Dec 29, 2026, for new games only: Kalshi leads, the book follows.** Found after the fact in the Dec 29 test, so it only counts on games from Dec 30, 2026 on. Leagues: NBA, college hoops, NFL, college football.
- Bet: the first time Kalshi's spread or total is 4+ cents off the book line, 15+ minutes before the start, back Kalshi's side at the book's number in the NEXT saved version, at -110. One bet per market per game. Run with "follow" in scripts/research/kalshi_vs_book.py.
- One look at the record, on or after Apr 7, 2027 (about 25 bets a day in December). Same pass mark as the bar. Line movement can be read any time.
- Doubts: on Dec 5-28 the line moved about 0.95 points its way after the bet, worth roughly 53% winners, barely over the 52.4% break-even, so clearing z 3 is unlikely. The book line comes from one free feed that may lag the real one. No book is legal in Texas.

**Dec 31, 2026 (done, plan as written is in commit "test plan, Kalshi's morning price as the anchor"):** live hoops and NBA models mixed with Kalshi's pick-time line against the same mix on the book line, tuned Dec 5-17, held out Dec 18-29. No bets; an accuracy test.

**Dec 30, 2026 (done, plan as written is in commit "test plan, Kalshi player props by price"):** buy the dear side of any Kalshi prop rung at the last ask before the start, tuned Dec 12-20 (over, 70 cents and up picked), held out Dec 21-29.

**Dec 29, 2026 (done, plan as written is in commit "test plan, Kalshi against the book line"):** back the book's side on Kalshi when the two disagree, Kalshi mid + 1 cent + taker fee, tuned Dec 5-17 (gap of 3 to 6 cents; 4 picked), held out Dec 18-28.

**Dec 28, 2026 (done, plan as written is in commit "test plan, college hoops openers"):** live hoops model at the opening spread, -110, 3+ points off, tuned Feb-Apr 2025, held out 2025-26 and 2026-27. Pass: z 3+, 300+ bets, both seasons up.

**Written Dec 28, 2026, for new games only:** college hoops, games priced in data/early/log.csv from Dec 29, 2026 to the end of the 2027 tournament, 3+ points off the first price, at -110 on that first price. Same pass mark. Expect about 250-300 bets by April; if short of 300, carry on from Dec 1, 2027. Look at the record once, at the end; line movement can be checked monthly.

## Results (newest first)

| Date | Idea | Tuned on / held out | Result after costs | Tests so far | Verdict |
| --- | --- | --- | --- | --- | --- |
| Dec 31 | Kalshi's line at pick time, not the book's, as the anchor for the live hoops and NBA models, spreads and totals | Dec 5-17 / Dec 18-29 | No bets, accuracy only: 429 games, 858 numbers. Miss: live model 12.190, mixed with the book **11.958**, mixed with Kalshi **11.949** (gain 0.008, t 0.6). Better in both halves (+0.009, +0.008) but only 2 of 4 markets: hoops totals +0.042 (t 2.6), NBA spreads +0.073 (t 1.1), hoops spreads -0.038 (t -1.5), NBA totals -0.011. Hoops tuning gave the model no weight at all: the line alone was best (spread miss held out: live 10.29, morning book 9.81, last book 9.81). The morning lines are 0.3 to 0.5 points apart and equally far from the last book line. At this rate t 3 needs about 10,000 games | 260 (1 planned + 124 mix settings, 10 cuts and checks) | No edge, and not closer to the line. Kalshi and the book are interchangeable by pick time |
| Dec 30 | Kalshi player props by price: buy the dear side at the ask, every rung of the ladder, NBA, NFL, NHL | Dec 12-20 / Dec 21-29 | **3,013-729 on overs at 70+ cents, -3.6%, z -3.1** (won 80.5%, paid 82.5 cents); -4.8% with Coinbase's 2 cents. Tuning +0.3%, the best of 15; no under version was above -1.4%. Down in both halves (-5.8%, -1.9%), NBA -3.2%, NFL -5.6%, NHL 11 bets. All days, per dollar at Kalshi's fee: 1-19 cents -14 to -19%, 20-49 -8%, 50-79 -3%, 80+ -1.5%. At the midpoint with no fee every group is within noise of zero, so the prices are fair and the loss is the cost. Overs did better in the first half, unders in the second: luck. Miss on 7,786 main lines (log loss): Streak Board model .701, morning price .676, last price .672 (model against last price t 7.8) | 125 (1 planned + 15 tuning, 40 price bands, 26 cuts, 3 miss checks) | No edge. Cheap props lose far more per dollar |
| Dec 29 | Kalshi against the book line: back the book's side on Kalshi, 4+ cents apart, spreads and totals, NBA, hoops, NFL, CFB | Dec 5-17 / Dec 18-28 | **145-154, -6.5%, z -1.2**; tuning -2.1%, every gap size lost. Down in both parts (-5.9% before Dec 23, -9.2% after) and in all four leagues. Kalshi's closing price beat the price paid by 0.2c, -2.5c after costs (t -10). **The book moves to Kalshi, not the reverse:** gap 1.7 points, the book closed 1.5 of it, Kalshi 0.1. An hour out they are equally good: spread miss book 10.01, Kalshi 10.04 (t -1.6); totals 13.28, 13.26 (t 0.7) | 40 (1 planned + 16 gap sizes, cuts and miss checks) | No edge. The reverse goes to a test on new games |
| Dec 28 | College hoops: live model at the opening spread, 3+ off | Feb-Apr 2025 / 2025-26 and 2026-27 to date | As planned: 747-648 (53.5%), +2.2%, z 0.9 (2025-26 +2.1%, 2026-27 +2.5%). With 22 reversed lines out: **727-646 (52.9%), +1.1%, z 0.4**. Line moved its way 64% of the time, 0.4 pts on average. Same bets at the close -2.7%. Miss: model 9.29, opener 9.10, close 9.04. Small conferences 266-207 (z 1.7), power 287-281. November 429-434; December on 298-212 (+11.6%, z 2.7, both seasons up), found after the fact | 23 (1 planned + 15 cuts) | No edge as planned; December on goes to a test on new games |
| Dec 27 | Sunday idea search (8 web calls, no backtest) | n/a | 2 ideas added, Kalshi price history found | 7 | No test run |
| Dec 27 | NFL under in 10+ mph wind, outdoor games | none / 2016-26 looked at once | 354-261 (57.6%), z 2.6 over break-even, 2024 lost. Closing totals, recorded wind | 1 | Short of the bar; live paper test in watch.py (wind_under) |
| Dec 27 | Team ratings from past closing totals | first 1-2 seasons / later ones | Miss, scores-only to new to line: hoops 13.37, 13.20, 12.99 (t 14); MLB 3.62, 3.54, 3.48 (t 6.5); NHL t 2; NBA t 1.2. O/U against the close 49-51% everywhere | 5 | Closer to the line in hoops and MLB; not yet compared with the live hoops totals model |
| Dec 27 | NFL referee past over/under lean | past 3 seasons / next season, 2010-26 | 812-852 since 2020 | 6 | No edge |
| Dec 27 | Premier League over/under 2.5 from shots and corners (Wheatcroft 2020) | to 2019 / 2020-27 | -5 to -7% at average opening odds, -0.5 to -3% at the best | 7 | No edge |

## Waiting on the owner

- Dec 31: this run had no tool to attach a second repo, so the Streak Board repo was not read. The Dec 30 run read it with the same task settings, so try again every run before parking the prop ideas (queue 2, 3, and the prop part of 5). The task's edit screen shows the owner no repository list. If it fails again on Jan 1, ask the owner about a GitHub job that copies the prop files into this repo.
- Not urgent (Dec 28): add the reversed-line check to the live hoops model, which reads the same feed. Only 1-2 games this season, so the effect today is close to nothing; it matters most each November.
- Dec 31: DONE with the owner's OK. cbb_daily.py skips a hoops close that flips sides by 7+ points or contradicts its own moneyline (the night-before test keeps its locked grading; Kalshi's price isn't saved past game day). The earlier "reversed line" reading was wrong: the feed swapped home and away on neutral courts, and 20 games from Nov 26 to Dec 15 had the two scores swapped. All 20 are re-graded from box scores in the results, line-gain logs, season record, history and tracker sheet, and the seven bad closes are back with their true closing lines. Record 1,874-504, spreads 1,004-995, average line gain 0.15 over 1,834 games. The Dec 18 fix stops new ones. The Dec 31 tuning was re-run on the fixed scores: same settings, same verdict (its held-out games were not affected). The Dec 29 test read a few of these scores in its tuning days and was not re-run.
