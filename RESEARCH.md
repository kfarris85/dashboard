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

Tests run: 40 | Leads: 0

## Queue (best first; the task adds, drops and reorders)

1. WAITING ON GAMES (see Test plans), nothing to build: (a) college hoops openers, December on; (b) Kalshi leads, the book follows, games from Dec 30. Hours since posting: the early-lines log, once it has 300+ graded.
2. Player props by price: do cheap sides lose more than their price says, and do sides at 50 cents and up hold their own? Uses price only, no model, split by league and book. Data: Streak Board data/mlog (about 7,450 graded since Dec 12; many rows carry only one side's price, so check how that side was chosen first). Source: [Makers and Takers, 2026](https://www2.gwu.edu/~forcpgm/2026-001.pdf): on Kalshi through Apr 2025, takers lost over 60% at 10 cents or less; resting orders at 50 cents and up made about 2.6%. Mostly not sports, and before some of today's fees.
3. Player props by stat: is any market priced worse than the others (combos, rebounds, shots on goal, saves)? Streak Board data/mlog has every priced prop since Dec 12.
4. Kalshi's early price as the baseline: does blending the live hoops and NBA models with Kalshi's morning line, not the book's, cut the miss? From the Dec 29 finding that the book moves to Kalshi. Same data.
5. How fast lines react to news (NBA scratches, NHL starting goalies, quarterbacks). Partly answered Dec 29: after a gap of 4+ cents the book was unmoved an hour later about half the time. Left to do: tie the gaps to injury reports.
6. Resting orders on Kalshi: how often they fill, and whether the filled ones lose more (Section 7 assumed every order filled). Needs trade or order-book data; the snapshots only give a rough guess, and the task's shell can't reach the Kalshi API.
7. Kalshi against itself: before the game, does the winner price disagree with Kalshi's own spread price by more than both fees, and which side is right? Data: Kalshi snapshots (Data notes). Source: [Polymarket NBA study, 2026](https://arxiv.org/html/2605.00864v1): 290 such gaps in 173 games, but only 11 before tip-off, most too thin to fill $100, and costs left out. Expect few.
8. Player props: price the combos (Pts+Reb+Ast) from the single-stat Kalshi lines and compare.
9. NFL and college football key numbers: cover chance from the real margin spread, not a smooth curve.
10. First-half and team-total markets: is there free line history to test against?
11. College football openers: only games 7+ points off, by week and conference.
12. MLB totals: late wind and temperature changes after the opener (before Opening Day).
13. MLB starters on SIERA or xFIP (before Opening Day).
14. Why college hoops totals 6+ points off the line move away from the model (14 toward, 29 away, Dec 2-23): what is the market seeing? Then the past-closing-totals ratings beside the live totals model.
15. NHL totals: starting goalies and back-to-backs together.

## Data notes

- **Kalshi price history (found Dec 27):** the git history of data/kalshi.json holds about 2,190 saved versions since Dec 5, 2026: winner, spread and total prices, all leagues. data/lines.json keeps timestamped book lines for its games. Together they cover the Kalshi ideas; scripts/research/kalshi_vs_book.py joins them (1,155 of 1,356 book games matched; the clone is shallow, so fetch history first). Limits: three weeks so far, mostly mid prices rather than prices you could buy at (ca/ch, the buy cost, is there for some games only), and no start times, so join to the schedule and drop anything after the start.
- **Reversed college hoops lines (found Dec 28):** in 22 games since Nov 2025, nearly all neutral-site tournaments, the feed has the spread on the wrong team (Utah +27 against Mississippi Valley State). The moneyline is reversed too, so the live bad-line check misses it. They made the model look 20-2. About 20 were in 2025-26 and 1-2 this season; 2022 and 2023 have about 30 more. Any hoops backtest has to drop them (clean() in scripts/research/cbb_openers.py does).
- **Reversed lines in the live feed too (found Dec 29):** data/lines.json had the spread on the wrong team at the last save before the start in 14 games, Dec 5-21 (13 hoops, 1 college football, neutral sites). Often it flips in the last hours, so the "close" is wrong. Kalshi's winner price catches it.
- Kalshi's winner contracts cost about 1.4 cents over fair for the two sides together (asks since Dec 23), so 0.7 cents a side. Spread and total asks aren't saved.
- College hoops openers exist only from Feb 2025 on.
- Checked Dec 27, no use: ImpliedData on Hugging Face (its free set has Kalshi titles only, no prices).
- [Prices, Probabilities, and Parlays, Jul 2026](https://arxiv.org/abs/2607.14430), abstract only: 23 million Kalshi sports trades. Prices are close to right mid-contract and drift in the last ten minutes; cross-game parlays are overpriced, worse with more legs. Backs the no-combos rule. No betting test in it.

## Test plans

**Written Dec 30, 2026, before any result was looked at: player props on Kalshi by price (queue 2).** Idea: cheap contracts are overpriced, so buying the dear side loses less, or wins.
- Data: every rung of Kalshi's prop ladders (25+, 30+ and so on), not just the main line, from the Streak Board repo's saved prices, with the player's final stat from its graded log. NBA, NFL, NHL, Dec 12-29. 36,239 contracts in 214 games with asks on both sides and a spread of 5 cents or less. Only players who played.
- Price: the ask in the last save 15 min to 3 hours before the start, one contract each, less Kalshi's taker fee (0.07 x P x (1-P)). The owner's real cost through Coinbase (2 cents) is reported next to it.
- Tuned on Dec 12-20 (98 games): side (over, under, either) x lowest price (50, 60, 70, 80, 90 cents), 15 tries; the best z with 300+ bets is picked. Held out once: Dec 21-29 (116 games).
- Pass: held-out profit after the fee, z 3+ counted by game (rungs on one player win and lose together), 300+ bets, up in both halves of the held-out days and in most leagues.
- Also reported, not a pass: win rate against price in each 10-cent band, and the return at the midpoint.

**Written Dec 29, 2026, for new games only: Kalshi leads, the book follows.** Found after the fact in the Dec 29 test, so it only counts on games from Dec 30, 2026 on. Leagues: NBA, college hoops, NFL, college football.
- Bet: the first time Kalshi's spread or total is 4+ cents off the book line, 15+ minutes before the start, back Kalshi's side at the book's number in the NEXT saved version, at -110. One bet per market per game. Run with "follow" in scripts/research/kalshi_vs_book.py.
- One look at the record, on or after Apr 7, 2027 (about 25 bets a day in December). Same pass mark as the bar. Line movement can be read any time.
- Doubts: on Dec 5-28 the line moved about 0.95 points its way after the bet, worth roughly 53% winners, barely over the 52.4% break-even, so clearing z 3 is unlikely. The book line comes from one free feed that may lag the real one. No book is legal in Texas.

**Dec 29, 2026 (done, plan as written is in commit "test plan, Kalshi against the book line"):** back the book's side on Kalshi when the two disagree, Kalshi mid + 1 cent + taker fee, tuned Dec 5-17 (gap of 3 to 6 cents; 4 picked), held out Dec 18-28.

**Dec 28, 2026 (done, plan as written is in commit "test plan, college hoops openers"):** live hoops model at the opening spread, -110, 3+ points off, tuned Feb-Apr 2025, held out 2025-26 and 2026-27. Pass: z 3+, 300+ bets, both seasons up.

**Written Dec 28, 2026, for new games only:** college hoops, games priced in data/early/log.csv from Dec 29, 2026 to the end of the 2027 tournament, 3+ points off the first price, at -110 on that first price. Same pass mark. Expect about 250-300 bets by April; if short of 300, carry on from Dec 1, 2027. Look at the record once, at the end; line movement can be checked monthly.

## Results (newest first)

| Date | Idea | Tuned on / held out | Result after costs | Tests so far | Verdict |
| --- | --- | --- | --- | --- | --- |
| Dec 29 | Kalshi against the book line: back the book's side on Kalshi, 4+ cents apart, spreads and totals, NBA, hoops, NFL, CFB | Dec 5-17 / Dec 18-28 | **145-154, -6.5%, z -1.2**; tuning -2.1%, every gap size lost. Down in both parts (-5.9% before Dec 23, -9.2% after) and in all four leagues. Kalshi's closing price beat the price paid by 0.2c, -2.5c after costs (t -10). **The book moves to Kalshi, not the reverse:** gap 1.7 points, the book closed 1.5 of it, Kalshi 0.1. An hour out they are equally good: spread miss book 10.01, Kalshi 10.04 (t -1.6); totals 13.28, 13.26 (t 0.7) | 40 (1 planned + 16 gap sizes, cuts and miss checks) | No edge. The reverse goes to a test on new games |
| Dec 28 | College hoops: live model at the opening spread, 3+ off | Feb-Apr 2025 / 2025-26 and 2026-27 to date | As planned: 747-648 (53.5%), +2.2%, z 0.9 (2025-26 +2.1%, 2026-27 +2.5%). With 22 reversed lines out: **727-646 (52.9%), +1.1%, z 0.4**. Line moved its way 64% of the time, 0.4 pts on average. Same bets at the close -2.7%. Miss: model 9.29, opener 9.10, close 9.04. Small conferences 266-207 (z 1.7), power 287-281. November 429-434; December on 298-212 (+11.6%, z 2.7, both seasons up), found after the fact | 23 (1 planned + 15 cuts) | No edge as planned; December on goes to a test on new games |
| Dec 27 | Sunday idea search (8 web calls, no backtest) | n/a | 2 ideas added, Kalshi price history found | 7 | No test run |
| Dec 27 | NFL under in 10+ mph wind, outdoor games | none / 2016-26 looked at once | 354-261 (57.6%), z 2.6 over break-even, 2024 lost. Closing totals, recorded wind | 1 | Short of the bar; live paper test in watch.py (wind_under) |
| Dec 27 | Team ratings from past closing totals | first 1-2 seasons / later ones | Miss, scores-only to new to line: hoops 13.37, 13.20, 12.99 (t 14); MLB 3.62, 3.54, 3.48 (t 6.5); NHL t 2; NBA t 1.2. O/U against the close 49-51% everywhere | 5 | Closer to the line in hoops and MLB; not yet compared with the live hoops totals model |
| Dec 27 | NFL referee past over/under lean | past 3 seasons / next season, 2010-26 | 812-852 since 2020 | 6 | No edge |
| Dec 27 | Premier League over/under 2.5 from shots and corners (Wheatcroft 2020) | to 2019 / 2020-27 | -5 to -7% at average opening odds, -0.5 to -3% at the best | 7 | No edge |

## Waiting on the owner

- Not urgent (Dec 28): add the reversed-line check to the live hoops model, which reads the same feed. Only 1-2 games this season, so the effect today is close to nothing; it matters most each November.
- Dec 29: seven reversed lines are graded in the hoops closing-line log this season (for example 22.5 at the pick, -22.5 at the close, logged as a 45-point win). They lift the average line gain from 0.07 to 0.16 points over 1,049 graded games. Proposed fix: skip any close that contradicts the moneyline or Kalshi's winner price, or that flips sign by 7+ points, and leave those seven rows out. The share of picks that beat the close barely changes.
