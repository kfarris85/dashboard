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

Tests run: 7 | Leads: 0

## Queue (best first; the task adds, drops and reorders)

1. College hoops opening lines: is the model's early gap real once games with bad lines are removed? By conference size and hours since the line posted.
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
- Checked Dec 27, no use: ImpliedData on Hugging Face (its free set has Kalshi titles only, no prices).
- [Prices, Probabilities, and Parlays, Jul 2026](https://arxiv.org/abs/2607.14430), abstract only: 23 million Kalshi sports trades. Prices are close to right mid-contract and drift in the last ten minutes; cross-game parlays are overpriced, worse with more legs. Backs the no-combos rule. No betting test in it.

## Test plan written before the held-out run

**Dec 28, 2026: college hoops openers (queue 1).** The live model (70% closing line, 30% score) rebuilt walk-forward, bet at the opening spread.
- Price: the opening spread in the line feed, at -110. Ratings use only games played two or more days before, since openers post the evening before.
- Bad lines out: close contradicts the moneyline (the live bad_line check), opener on the other side of zero from the close by 4+ points (mirror-image error), or opener and close more than 8 apart. This uses the close, so the uncleaned result is shown too.
- Tuned on: Feb 2 to Apr 7, 2025, the first games with openers (1,810). 3+ points off went 75-52 there. Gap set at **3+ points**.
- Held out, looked at once: 2025-26 (about 5,700 games) and 2026-27 to date (about 2,200; Dec 2-25 was partly seen in the early-lines replay, 178-168).
- **Pass = lead:** profit at -110, z 3+, 300+ bets, both seasons profitable. Short of that, no lead. Also shown, not judged: 2, 4, 5, 6+ gaps, conference size, line movement, same games at the close. Hours since posting: only if the saved lines allow it.

## Results (newest first)

| Date | Idea | Tuned on / held out | Result after costs | Tests so far | Verdict |
| --- | --- | --- | --- | --- | --- |
| Dec 27 | Sunday idea search (8 web calls, no backtest) | n/a | 2 ideas added, Kalshi price history found | 7 | No test run |
| Dec 27 | NFL under in 10+ mph wind, outdoor games | none / 2016-26 looked at once | 354-261 (57.6%), z 2.6 over break-even, 2024 lost. Closing totals, recorded wind | 1 | Short of the bar; live paper test in watch.py (wind_under) |
| Dec 27 | Team ratings from past closing totals | first 1-2 seasons / later ones | Miss, scores-only to new to line: hoops 13.37, 13.20, 12.99 (t 14); MLB 3.62, 3.54, 3.48 (t 6.5); NHL t 2; NBA t 1.2. O/U against the close 49-51% everywhere | 5 | Closer to the line in hoops and MLB; not yet compared with the live hoops totals model |
| Dec 27 | NFL referee past over/under lean | past 3 seasons / next season, 2010-26 | 812-852 since 2020 | 6 | No edge |
| Dec 27 | Premier League over/under 2.5 from shots and corners (Wheatcroft 2020) | to 2019 / 2020-27 | -5 to -7% at average opening odds, -0.5 to -3% at the best | 7 | No edge |

## Waiting on the owner

Nothing yet.
