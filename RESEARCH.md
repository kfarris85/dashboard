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

Tests run: 23 | Leads: 0

## Queue (best first; the task adds, drops and reorders)

1. WAITING ON GAMES (see Test plans). College hoops openers, December on: 298-212 in the seasons tested Dec 28, but that split was picked after seeing the results. The early-lines log already collects it; nothing to build. Hours since posting: same log, once it has 300+ graded.
2. Kalshi against the sharp book line: when they disagree before a game, which one is right, and is the gap bigger than the fee? Data found Dec 27: see Data notes.
3. How fast lines react to news (NBA scratches, NHL starting goalies, quarterbacks): is a stale price ever really available? Start with how long Kalshi takes to follow a book move of 1+ points (same data as 2).
4. Resting orders on Kalshi: how often they fill, and whether the filled ones lose more (Section 7 assumed every order filled). Needs trade or order-book data; the snapshots only give a rough guess, and the task's shell can't reach the Kalshi API.
5. Player props by stat: is any market priced worse than the others (combos, rebounds, shots on goal, saves)? Streak Board data/mlog has every priced prop since Dec 12.
6. NEW Dec 27. Player props by price: do cheap sides lose more than their price says, and do sides at 50 cents and up hold their own? Uses price only, no model, split by league and book. Data: Streak Board data/mlog (about 7,450 graded since Dec 12; many rows carry only one side's price, so check how that side was chosen first). Source: [Makers and Takers, 2026](https://www2.gwu.edu/~forcpgm/2026-001.pdf): on Kalshi through Apr 2025, takers lost over 60% at 10 cents or less; resting orders at 50 cents and up made about 2.6%. Mostly not sports, and before some of today's fees.
7. NEW Dec 27. Kalshi against itself: before the game, does the winner price disagree with Kalshi's own spread price by more than both fees, and which side is right? Data: Kalshi snapshots (Data notes). Source: [Polymarket NBA study, 2026](https://arxiv.org/html/2605.00864v1): 290 such gaps in 173 games, but only 11 before tip-off, most too thin to fill $100, and costs left out. Expect few.
8. Player props: price the combos (Pts+Reb+Ast) from the single-stat Kalshi lines and compare.
9. NFL and college football key numbers: cover chance from the real margin spread, not a smooth curve.
10. First-half and team-total markets: is there free line history to test against?
11. College football openers: only games 7+ points off, by week and conference.
12. MLB totals: late wind and temperature changes after the opener (before Opening Day).
13. MLB starters on SIERA or xFIP (before Opening Day).
14. Why college hoops totals 6+ points off the line move away from the model (14 toward, 29 away, Dec 2-23): what is the market seeing? Then the past-closing-totals ratings beside the live totals model.
15. NHL totals: starting goalies and back-to-backs together.

## Data notes

- **Kalshi price history (found Dec 27):** the git history of data/kalshi.json holds about 2,190 saved versions since Dec 5, 2026: winner, spread and total prices, all leagues. data/lines.json keeps timestamped book lines for its games. Together they cover queue 2, 3 and 7. Limits: three weeks so far, mostly mid prices rather than prices you could buy at (ca/ch, the buy cost, is there for some games only), and no start times, so join to the schedule and drop anything after the start.
- **Reversed college hoops lines (found Dec 28):** in 22 games since Nov 2025, nearly all neutral-site tournaments, the feed has the spread on the wrong team (Utah +27 against Mississippi Valley State). The moneyline is reversed too, so the live bad-line check misses it. They made the model look 20-2. About 20 were in 2025-26 and 1-2 this season; 2022 and 2023 have about 30 more. Any hoops backtest has to drop them (clean() in scripts/research/cbb_openers.py does).
- College hoops openers exist only from Feb 2025 on.
- Checked Dec 27, no use: ImpliedData on Hugging Face (its free set has Kalshi titles only, no prices).
- [Prices, Probabilities, and Parlays, Jul 2026](https://arxiv.org/abs/2607.14430), abstract only: 23 million Kalshi sports trades. Prices are close to right mid-contract and drift in the last ten minutes; cross-game parlays are overpriced, worse with more legs. Backs the no-combos rule. No betting test in it.

## Test plans

**Dec 29, 2026: Kalshi against the sportsbook line.** Written before any result was joined to the gaps.
- Idea: when Kalshi's spread or total contract is priced away from the sportsbook line at the same moment, the book is right and Kalshi is wrong. Back the book's side on Kalshi.
- Data: 170,000 saved price pairs, Dec 5-28, 2026 (NBA, college hoops, NFL, college football). Fair price = normal curve around the book line (spread: NBA 13.0, hoops 11.1, NFL 12.4, CFB 15.1 pts; total: 18.0, 16.3, 12.9, 16.0).
- Price: Kalshi mid + 1 cent + the 7% taker fee, at the first saved version 15+ minutes before the start with a big enough gap. One bet per market per game. Reversed lines dropped.
- Tuned on Dec 5-17: gap of 3, 4, 5 or 6 cents, whichever returned the most with 40+ bets. Held out, one look: Dec 18-28.
- Pass: profit after costs, z 3+, 300+ bets, up in both halves. Under 300 bets the best verdict is "can't tell yet". "No edge" if Kalshi's own closing price doesn't beat the price paid plus costs.
- Also read once: average miss an hour out, Kalshi against the book, and which of the two moves to close a gap.

**Dec 28, 2026 (done, plan as written is in commit "test plan, college hoops openers"):** live hoops model at the opening spread, -110, 3+ points off, tuned Feb-Apr 2025, held out 2025-26 and 2026-27. Pass: z 3+, 300+ bets, both seasons up.

**Written Dec 28, 2026, for new games only:** college hoops, games priced in data/early/log.csv from Dec 29, 2026 to the end of the 2027 tournament, 3+ points off the first price, at -110 on that first price. Same pass mark. Expect about 250-300 bets by April; if short of 300, carry on from Dec 1, 2027. Look at the record once, at the end; line movement can be checked monthly.

## Results (newest first)

| Date | Idea | Tuned on / held out | Result after costs | Tests so far | Verdict |
| --- | --- | --- | --- | --- | --- |
| Dec 28 | College hoops: live model at the opening spread, 3+ off | Feb-Apr 2025 / 2025-26 and 2026-27 to date | As planned: 747-648 (53.5%), +2.2%, z 0.9 (2025-26 +2.1%, 2026-27 +2.5%). With 22 reversed lines out: **727-646 (52.9%), +1.1%, z 0.4**. Line moved its way 64% of the time, 0.4 pts on average. Same bets at the close -2.7%. Miss: model 9.29, opener 9.10, close 9.04. Small conferences 266-207 (z 1.7), power 287-281. November 429-434; December on 298-212 (+11.6%, z 2.7, both seasons up), found after the fact | 23 (1 planned + 15 cuts) | No edge as planned; December on goes to a test on new games |
| Dec 27 | Sunday idea search (8 web calls, no backtest) | n/a | 2 ideas added, Kalshi price history found | 7 | No test run |
| Dec 27 | NFL under in 10+ mph wind, outdoor games | none / 2016-26 looked at once | 354-261 (57.6%), z 2.6 over break-even, 2024 lost. Closing totals, recorded wind | 1 | Short of the bar; live paper test in watch.py (wind_under) |
| Dec 27 | Team ratings from past closing totals | first 1-2 seasons / later ones | Miss, scores-only to new to line: hoops 13.37, 13.20, 12.99 (t 14); MLB 3.62, 3.54, 3.48 (t 6.5); NHL t 2; NBA t 1.2. O/U against the close 49-51% everywhere | 5 | Closer to the line in hoops and MLB; not yet compared with the live hoops totals model |
| Dec 27 | NFL referee past over/under lean | past 3 seasons / next season, 2010-26 | 812-852 since 2020 | 6 | No edge |
| Dec 27 | Premier League over/under 2.5 from shots and corners (Wheatcroft 2020) | to 2019 / 2020-27 | -5 to -7% at average opening odds, -0.5 to -3% at the best | 7 | No edge |

## Waiting on the owner

- Not urgent (Dec 28): add the reversed-line check to the live hoops model, which reads the same feed. Only 1-2 games this season, so the effect today is close to nothing; it matters most each November.
