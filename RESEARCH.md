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
2. Kalshi against the sharp book line: when they disagree before a game, which one is right, and is the gap bigger than the fee?
3. How fast lines react to news (NBA scratches, NHL starting goalies, quarterbacks): is a stale price ever really available?
4. Resting orders on Kalshi: how often they fill, and whether the filled ones lose more (Section 7 assumed every order filled).
5. Player props by stat: is any market priced worse than the others (combos, rebounds, shots on goal, saves)? Streak Board data/mlog has every priced prop since Dec 12.
6. Player props: price the combos (Pts+Reb+Ast) from the single-stat Kalshi lines and compare.
7. NFL and college football key numbers: cover chance from the real margin spread, not a smooth curve.
8. First-half and team-total markets: is there free line history to test against?
9. College football openers: only games 7+ points off, by week and conference.
10. MLB totals: late wind and temperature changes after the opener (before Opening Day).
11. MLB starters on SIERA or xFIP (before Opening Day).
12. Why college hoops totals 6+ points off the line move away from the model (14 toward, 29 away, Dec 2-23): what is the market seeing? Then the past-closing-totals ratings beside the live totals model.
13. NHL totals: starting goalies and back-to-backs together.

## Results (newest first)

| Date | Idea | Tuned on / held out | Result after costs | Tests so far | Verdict |
| --- | --- | --- | --- | --- | --- |
| Dec 27 | NFL under in 10+ mph wind, outdoor games | none / 2016-26 looked at once | 354-261 (57.6%), z 2.6 over break-even, 2024 lost. Closing totals, recorded wind | 1 | Short of the bar; live paper test in watch.py (wind_under) |
| Dec 27 | Team ratings from past closing totals | first 1-2 seasons / later ones | Miss, scores-only to new to line: hoops 13.37, 13.20, 12.99 (t 14); MLB 3.62, 3.54, 3.48 (t 6.5); NHL t 2; NBA t 1.2. O/U against the close 49-51% everywhere | 5 | Closer to the line in hoops and MLB; not yet compared with the live hoops totals model |
| Dec 27 | NFL referee past over/under lean | past 3 seasons / next season, 2010-26 | 812-852 since 2020 | 6 | No edge |
| Dec 27 | Premier League over/under 2.5 from shots and corners (Wheatcroft 2020) | to 2019 / 2020-27 | -5 to -7% at average opening odds, -0.5 to -3% at the best | 7 | No edge |

## Waiting on the owner

Nothing yet.
