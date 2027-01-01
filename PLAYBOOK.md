# Sports prediction playbook

Dec 12, 2026 · the owner

The rulebook every model run (NFL, NBA, MLB, NCAAF, NCAAB, NHL, soccer, UFC) should load before pricing a slate. Built from research papers, pro-bettor interviews and podcasts, and the standard modeling books. Rules first, then sport by sport, then the reading list.

## 1. The rules

1. **The market is the baseline, not the enemy.** Start from the closing line's implied probability and move off it only for a specific, nameable reason. Rufus Peabody (pro bettor, Massey-Peabody ratings) found the best NFL blend was 45% his model, 55% market. Our models should blend too, not override.
2. **Grade on CLV, not wins.** Win/loss over a season is mostly noise. Beating the closing number is the fastest honest read on whether a model has an edge. Keep CLV as the #1 metric in the monthly review, but it isn't proof: college hoops beats the close 57% of the time and is still only 50% against the spread.
3. **Calibration beats accuracy.** A model that says 70% must win about 70% of the time. Picking winners is easy (favorites win); pricing them right is the job. Track Brier score and log loss vs. the market's own Brier score, plus 10-bin calibration charts.
4. **A ★ has to be proven.** Spread ★ need 150+ graded picks *and* 95% confidence over break-even (z 1.645). A bigger sample alone isn't enough (see Section 7).
5. **Edge must clear the cost.** Book vig or Kalshi fees come off the top (see Section 2). No ★ unless edge clears cost plus a buffer.
6. **Size with fractional Kelly.** Full Kelly assumes your probabilities are exact; they never are, so it over-bets. Use 1/4 to 1/2 Kelly, capped per play.
7. **Regress everything.** Small samples lie. Blend current-season numbers with priors (last season, roster continuity) and shrink extreme ratings toward average.
8. **Signal vs. noise.** Signal: opponent-adjusted efficiency, injuries to key players, schedule strength, ERA estimators, xG. Noise: raw points/yards averages, W/L in small samples, raw ERA, hot/cold streaks.
9. **No leakage in backtests.** Only use data that existed before first pitch/kickoff. Split by time (train on older seasons, test on newer), never randomly. Starting lineups and closing lines are not known at morning run time.
10. **Don't double count.** Rest, travel, home field and injuries are already in the line. Only adjust where you have information or a better number than the market.
11. **Timing is part of the edge.** Most value appears between open and close (injury news, lineup/goalie confirmation, weather). Log the price we would have bet and the close every time.

## 2. Kalshi-specific rules

The dashboard shows Kalshi prices while ★ picks are based on Vegas, so both costs matter.

- **Taker fee** = 0.07 × contracts × P × (1 − P), rounded up to the cent. Peaks at 1.75¢ per contract at a 50¢ price. Maker (resting) orders pay 0.0175 instead, but only on series that list a maker fee (NFL, NBA, NHL and MLB games do); on the rest a resting order is free. Fees change by series, so check the order ticket.
- **Breakeven win rate (taker):**

| Price | Fee / contract | Need to win |
| --- | --- | --- |
| 20¢ | 1.1¢ | 21.1% |
| 30¢ | 1.5¢ | 31.5% |
| 50¢ | 1.75¢ | 51.75% |
| 70¢ | 1.5¢ | 71.5% |
| 85¢ | 0.9¢ | 85.9% |

- **Favorite-longshot bias:** research on 300,000+ Kalshi contracts found cheap contracts win less often than their price implies, and expensive ones win more often. Rule: demand a bigger model edge on any ★ underdog priced under \~25¢ on Kalshi.
- Kalshi prices sharpen as game time approaches, so CLV against Kalshi's close is a valid grade.
- Use limit (maker) orders when not in a hurry; it cuts fees by 75% or more.
- **No combos.** Retail lost about 15¢ per dollar on Kalshi parlays, Jan to Apr 2026 (Sports Illustrated). Your Streak Board picks backtested at -6% straight, -12% as 2-leg and -20% as 3-leg.

## 3. Sport by sport

### NFL

- **Home field:** worth roughly 1.5 to 2 points now, down from the old 2.6 to 2.8. Don't use 3.
- **Key numbers:** about 15% of games land on exactly 3 and about 9% on 7; then 6, 10, 14. A half-point onto or off 3 or 7 is worth real money; a half-point between 4 and 5 is not. Price spreads off a margin distribution, not a normal curve.
- **Ratings:** opponent-adjusted EPA/play (offense and defense, pass weighted over rush), with a QB career prior. QB is the single biggest injury adjustment.
- **Rest/bye:** bye-week edge mostly disappeared after 2011; don't add a flat bonus.
- **Ignore:** points-per-game and yardage averages.

### NBA

- **Ratings:** opponent-adjusted net rating per 100 possessions, plus pace for totals.
- **Back-to-backs:** worth about 1 to 2 points; teams win about 44% on the second night vs. 51% normally. The market already prices it, so only use it when combined with confirmed rest/injury news.
- **The real edge:** player availability. Model each game off the expected lineup (on/off or player impact ratings), re-run when injury reports drop.
- **Home court:** about 2 to 2.5 points; re-estimate each season.

### MLB

- **Starting pitcher:** use SIERA, xFIP or xERA, not ERA. Flag a regression candidate when ERA minus SIERA is 1.0 or more.
- **Bullpen:** rate by xFIP and account for recent usage (tired pens).
- **Lineups:** wRC+ vs. pitcher handedness; re-price when lineups post.
- **Weather (totals):** temperature and wind direction matter, park-specific. A 15 mph wind blowing out at Wrigley raises home runs by over 50%, but under 10% in San Francisco. Openers already include forecast weather, so the edge is in late forecast changes.
- **Home field:** smallest of the four major sports.

### College football

- **Preseason priors matter even in the portal era:** last season's rating + returning production + recruiting/transfer talent. Teams in the top 10 of returning production improved by about a win on average.
- **Ratings:** tempo- and opponent-adjusted efficiency (SP+ style), not résumé.
- **Blend:** lean heavily on the prior early, then shift weight to current-season data as games accumulate (rule of thumb: mostly current-season by midseason).
- Key numbers 3 and 7 apply here too, but less sharply than the NFL.

### College basketball

- **Ratings:** adjusted efficiency margin (points per 100 possessions) gives the spread; adjusted tempo drives totals.
- **Home court:** about 3 points historically; varies by venue.
- **Caveat:** KenPom effectively sets the market, so a KenPom copy has no edge. Edge comes from injuries, travel/altitude and early-season small-sample overreactions.

### NHL

- **Ratings:** 5v5 expected-goals share (xGF%) for skaters.
- **Goalies:** goals saved above expected (GSAx). Confirm the starter before pricing; a backup swap is often the biggest single move of the day.
- Hockey is low-scoring and random, so expect small edges and long losing stretches even when right.

### Soccer (EPL, MLS)

- **Model:** Poisson or Dixon-Coles goal model built on xG-based attack/defense ratings, with a separate home-advantage term.
- Price the draw explicitly (three-way market).
- Bookmaker prices have historically beaten basic Poisson/Dixon-Coles models, so treat the model as a check on the market, not a replacement.

### UFC

- The betting favorite wins about two-thirds of fights; the best academic model beat that by only a point or two out of sample.
- Use the market as the prior; adjust only for specific info (short-notice replacements, bad weight cuts, style matchups).
- Small stakes; cards change late.

### PGA

- Not researched yet. Next pass: strokes-gained models and course fit.

## 4. Monthly model review checklist

- CLV by sport (avg cents or % vs. close), and share of bets beating the close.
- Calibration chart (10 bins) and Brier score vs. the market's Brier score.
- ★ pick ROI, with sample size shown; no conclusions without 150+ bets and 95% confidence. At -110 a true 55% bettor needs about 1,400 bets to prove it, 54% about 3,600.
- Any input that changed sign or blew up (data feed errors, stale injuries).
- Re-estimate home field and key-number frequencies each season.

## 5. Reading and listening list

**Books**

- *The Logic of Sports Betting* (Ed Miller and Matthew Davidow): how books make lines; strongest on NFL and NBA markets. Start here.
- *Mathletics* (Wayne Winston): the math of ratings and probabilities across sports.
- *Conquering Risk* (Elihu Feustel and George Howard): worked models for MLB, NFL, NCAAF and WNBA.
- *Trading Bases* (Joe Peta): baseball betting as a portfolio.
- *The Book* (Tango, Lichtman and Dolphin): baseball run values and matchups.
- *Basketball on Paper* (Dean Oliver): the four factors and possession-based ratings.
- *Weighing the Odds in Sports Betting* (King Yao): pricing, key numbers and alternate lines.

**Podcasts and interviews**

- *Bet the Process* (Jeff Ma and Rufus Peabody): weekly, model-driven.
- *The Risk Takers Podcast* (John Shilling and SportsProjections): modeling and market making.
- *Circles Off*: Rufus Peabody on golf models; Rob Pizzola episode on modeling questions.
- *SumerSports Show* ep. 92: Rufus Peabody on regressing to the market.
- *Wharton Moneyball*: prediction markets and sports betting analytics.

**Papers**

- Uhrín et al. (2021), *Optimal sports betting strategies in practice*: fractional Kelly holds up best.
- Bürgi, Deng and Whelan, *Makers and Takers: the economics of the Kalshi prediction market*.
- Dixon and Coles (1997): the standard soccer goal model.

## 6. Alignment audit (Dec 13, 2026)

Your live models and dashboard compared against this playbook. ✓ = already matches · Fixed = corrected today · Test = goes to the monthly review (promoted only if it beats the backtest) · Open = not built yet.

| Area | Playbook | Your setup now | Status |
| --- | --- | --- | --- |
| Market as baseline | Blend model with market | Dashboard win % = market moved toward model by a fitted weight (about 0 in every league right now) | ✓ |
| Grade on CLV | CLV is the #1 metric | CLV logs for NFL, NCAAF, NBA, NCAAB, MLB; ★ rule needs the line to move toward the model 55%+ | ✓ |
| ★ bar | 150+ graded picks and 95% confidence | Same bar for the model rules and the night-before line alerts since Dec 23 (was 40 picks at 53%) | Fixed |
| Calibration | Brier / log loss vs market | Model eval scores every league; NFL spread SD raised to 15.5 for calibration | ✓ |
| Bet sizing | 1/4 to 1/2 Kelly | Quarter Kelly, capped 2% (proven); no spread ★ while a rule is testing | ✓ |
| NFL home field | 1.5 to 2 pts | Fitted 2.09 (sim 2.1) | Test 1.7 |
| NFL key numbers | Price off the margin distribution (3 and 7) | Cover % uses a smooth normal curve | Test |
| NFL rest / travel | Bye edge mostly gone | Tested and rejected Oct 2026 | ✓ |
| NBA back-to-back | About 1 to 2 pts, mostly priced in | Rest days are a model input | ✓ |
| NBA availability | Re-price off the expected lineup | Model uses the game-day injury report; 5:47 PM re-price for late scratches, which locks the graded pick since Jan 1 2027 | ✓ |
| MLB starters | SIERA / xFIP / xERA over ERA | FIP blended with RA9 | Test xFIP or SIERA |
| MLB bullpen | Rate by xFIP + recent usage | Tested Oct 22, rejected (overfit) | ✓ |
| MLB weather / park | Wind and temperature for totals | Not in the model | Open (totals only) |
| CFB home field | Model's own value | Live model 3.5 FBS; season sim and weekly report were 2.5 | Fixed (Sunday opening-lines task needs your OK) |
| CFB priors | Last year + returning production + talent | Returning-production and talent priors in params | ✓ |
| CBB | Adj. efficiency, \~3 pt home court, tempo totals | Efficiency ratings; home court 4.4 in Nov, 3.4 in Dec, 2.9 from Jan (Dec 31 2026); pace totals model | ✓ |
| NHL | xG share + GSAx, confirm starter | 0.25 goals + 0.75 xG since Dec 12 (better in all 3 holdout seasons); starting-goalie term tested and dropped (tiny gain even with known starters); MoneyPuck xG tested Dec 14 and rejected (worse in all 3 holdout seasons) | ✓ |
| Soccer | Dixon-Coles on xG | No model yet (scores tab only) | Open |
| UFC / PGA | Market as prior / not researched | Not audited | Open |

## 7. Backtest of the Dec 23, 2026 fixes

About 2,600 graded picks with a Vegas number and 4,119 graded Kalshi props. One partial season; the props cover about 10 days.

| Idea | Result | Decision |
| --- | --- | --- |
| Stricter ★ bar | Old bar replayed: 40-47 (-12% ROI). False alarms with a no-skill model: old bar 76-79%, 200-pick minimum 41-46%, 150 picks + 95% confidence 6-8% | Adopted |
| Distrust big model-vs-Vegas gaps | Model 10+ pts above Vegas: model said 64%, Vegas 48%, won 47% | Already done (win % leans on the market) |
| NBA line moves reverse | No sign of it in 158 games where the line moved | Dropped |
| College hoops line moves reverse | About a third of the move gave back, but only in the first half of the sample | Watch |
| Resting orders on Kalshi | Same 327 props: -6.0% at the posted price, -2.0% at the midpoint, if every order filled | Adopted (smaller loss, not an edge) |
| No combos | -6% straight, -12% 2-leg, -20% 3-leg | Adopted |
| Fade hot last-10s | Props with a last-10 rate 20+ pts over the season rate: -15% on 64 picks vs -4% on the rest; could be luck | Watch |

The cost of the strict bar is speed: with a true 55% edge it would turn on only about a third of the time in a sample this size.

**Props:** backing out the vig misleads on thin or one-sided markets such as home runs, and recent game logs can hide a player who was playing hurt (Risk Takers Podcast ep. 50).

**Legal and tax (checked Dec 23, 2026):** Texas has no legal sportsbooks; the next session opens January 2027. Kalshi is open to Texans while a Senate committee studies it. For 2026 only 90% of gambling losses are deductible, up to winnings, and only if you itemize. The IRS hasn't said how it treats Kalshi sports contracts: ask a CPA.

## 8. Public betting, better team, and better stats (Dec 23, 2026)

**Fading the public.** NBA, real ticket percentages, final pregame split and line:

| Side's share of tickets | 2021-25 (4,829 games) | 2025-26 | 2026-27 to Dec 22 |
| --- | --- | --- | --- |
| Fade every popular side | 2,450-2,378 (50.7%), -3.0% | | |
| Fade 65-71% | 520-424 (55.1%), +5.2% | 136-107 (56.0%) | 43-48 (47.3%) |
| Fade 72-79% | 410-399 (50.7%), -3.2% | 78-81 | 35-46 |

- Only the 65-71% range is worth watching. On games not used to find it: 179-155 (53.6%). Not proven; on the watch list.
- NBA totals and moneylines: fading loses 6-7%. NFL: 615-604 (50.5%) over 2021-25 once games with no data are left out.

**Betting the better team.** Better record against the spread: NFL 49.6% (1999-2026), NBA 49.8% (2011-21). The line already has it.

**Better stats, NFL.** Tuned on 2013-19, checked on 2020-26 (1,839 games). Average miss in points, lower is better; the live settings are 10.137 and Vegas is 9.713.

| Change | Miss 2020-26 | Keep? |
| --- | --- | --- |
| Longer team memory (10 games, was 6) | 10.126 | Yes, small |
| Steadier QB rating (more pull to a replacement QB) | 10.120 | Yes |
| Special teams EPA | 10.117 | Yes |
| Success rate next to EPA | 10.057 | Yes |
| Power rating read from past closing lines | 10.012 | Yes, biggest |
| Pass / run split | 10.060 | Helps alone, not on top of the others |
| Turnover luck removed, big plays capped, pull teams to average | 10.16-10.22 | No |
| Missing non-QB starters | -0.015 more at best, worse in 2013-19 | No; Vegas already has it |
| **All kept changes together** | **10.017** | Runs as scripts/nfl_next.py, side by side with the live model |

- Winners: live settings 64.5%, upgraded 65.7%, Vegas 66.8%. Mixing the upgraded model with Vegas has not beaten Vegas alone since 2020.
- Its underdogs, 3+ pts off the closing line: 373-276 (57.5%) for 2013-26, but 86-87 since 2023. On the watch list.
- **Playoffs (Jan 1, 2027).** 188 games, 2010-25: average miss 9.75, Vegas 9.46; winners 66.0%, favorites 63.8%; 93-92 against the spread. No playoff setting is needed. Ratings that also count playoff games did no better (9.76).
- **To replace the live NFL model:** a full season of side-by-side picks with a smaller average miss and at least as many winners.
**NFL game totals (Dec 26, 2026).** Every season predicted with weights from earlier seasons. 1,809 games, 2020-26: average miss 10.51, points formula 10.73, closing line 10.31. What helped: starting quarterbacks (most), EPA per play, regulars out, wind and roof. Pace alone added nothing. O/U against the line 891-900 (49.7%) vs 866-898 for the formula: better projections, no edge. Runs beside the formula as scripts/nfl_totals.py; no lean, no star.

**Better stats, college football.** **Live since Dec 23, 2026.** Tuned on 2015-20, checked on 2021-26 (5,528 games). The old model's average miss is 12.985, Vegas is 12.083. Rebuilding the old model gave the saved backtest numbers exactly.

| Change, on top of the old model | Miss 2021-26 | Keep? |
| --- | --- | --- |
| Score memory 200 days (was 90), recruiting bonus 2 (was 4), carryover 0.6 (was 0.7) | 12.902 | Yes |
| Power rating read from past closing lines (first version) | 12.770 | Yes, biggest |
| Those plus a line-and-score blend | 12.708 | Yes |
| FBS vs FCS and early-season corrections | 12.683 | Yes, small |
| Quarterback change (expected starter vs what the team has played with) | 12.651 | Yes; games with a new starter 12.53 to 12.32 |
| EPA per play, yards per play, success rate, pass/run split | 12.93-12.94 | No, nothing on top of plain re-weighting |
| Special teams EPA | 12.895 | Helps alone, not on top of the others |
| Blowout cap, shorter memory, bigger recruiting bonus | 13.17-13.27 | No, worse |

- **All kept changes: 12.651**, smaller miss than the old model in all 12 seasons tested. Winners 75.2% vs 74.5% old and 75.8% Vegas. Closes about a third of the gap to Vegas.
- It does not beat the closing line: 3+ pt gaps went 1,165-1,194 (49.4%) in 2021-26, underdogs 740-750. Mixing it with Vegas makes Vegas worse.
- Against opening lines, 3+ gaps went 1,026-952 (51.9%), still under break-even, and the line moved its way 59% of the time. That is the only version worth tracking, and early in the week is the only time to look.
- Runs from Drive (scripts/build_ratings.py carries a copy of scripts/cfb_next.py). Win % still uses a 15.25-pt spread of results; it fit best for the new model too. Weak spot: it assumes the last game's main passer starts. Bowl opt-outs, transfers and late injuries need an override in data/watch/cfb_qb.json; there is no reliable free college injury feed.
- **Switched Dec 23, 2026** (the owner's OK). scripts/cfb_backtest.py rebuilds the whole test from public files; the version that went live measured 12.63 against 12.99. At opening lines, 7+ pt gaps in 2023-26 went 167-124 (old model 297-241 on the same lines).
- **To undo:** put the Dec 1, 2026 build_ratings.py and MANIFEST.sha256 back in the Drive scripts folder.
- **Next to test, same method:** QB draft position and age for new starters; MLB starters on SIERA or xFIP.

## 9. The other sports, same test (Dec 23, 2026)

Every model was rebuilt first and matched its saved backtest (NBA 68.0% winners, 10.69 miss; college hoops 74.5% / 74.4%; MLB 57.3%). Tuned on earlier seasons, checked on later ones. Closing lines for 2014-2027 are on the repo branch research-lines.

| Sport | Unseen seasons | Old model | Upgraded | Vegas | What changed |
| --- | --- | --- | --- | --- | --- |
| College hoops | 2021-22 to now, 29,210 games | 9.25 pts | **9.01** | 8.87 | Ratings from 70% closing line + 30% score; 3-point luck pulled 30% to average; last season counts more (85%, was 60%) |
| NBA | 2022-23 to 2025-26, 4,923 games | 10.69 pts | **10.57** | 10.41 | Player and team values read from past closing lines |
| NBA, this season (nothing tuned on it) | 438 games | 10.97 pts | **10.75** | 10.70 | |
| NHL | 2024-25 to now, 3,231 games | .6715 | **.6688** | .6647 | Back-to-backs: a tired team loses about 6 points of win chance. Better in 12 of 13 seasons |
| Premier League | 2021-22 to now, 2,060 | .984 | **.973** | .962 | Ratings from past closing odds, 45-day half-life |
| MLS | 2021 to 2026, 3,082 | 1.048 | **1.040** | 1.025 | Same |
| MLB | 2024 to 2026, 7,249 | .6782 | .6778 | .6763 | Nothing beat noise. Left alone |

NHL and soccer use log loss (error in the win chance). The Premier League gain varies a lot by season; it was worse in 2024-25 and this season so far.

- **None of these beats the closing line.** College hoops first looked like 54% on 3+ pt gaps (5,101 games). Part of that was bad data: 1-5% of games a season had a spread that contradicted the moneyline. On clean, non-neutral games it was 1,791-1,615 (52.6%), about break-even. NBA: 48.5%.
- Tested and rejected: NBA rest days beyond back-to-backs, season phase, longer form memory; NHL past-line ratings (helped 2015-22, hurt since), starting goalies (tiny gain), rest beyond back-to-backs; hoops pace-adjusted margin, blowout cap, recency; MLB market ratings for teams and starting pitchers.
- MLB starting lineups (Dec 24, 2026): a rating for every batter in the posted lineup on top of team, starter and park. Ten seasons of Retrosheet game logs, tuned on 2017-19, checked on 11,372 games from 2021-23 and 2025-26: log loss .6796 to .6793 (t 1.7), winners 56.8% both ways. Not worth building.
- **College baseball (new, Dec 24, 2026).** Results-only team ratings, tuned on 2022-24. Unseen seasons: 2025, 2,995 games, 69.0% winners, log loss .5786; 2026, 5,360 games, 66.0%, .6106 (home team every time 60.0%; ranked team, else home 62.0%). Win % matched results in every band (65% said, 64% won). Easy early-season games flatter it: teams with 15+ games played, 62.8% in 2026. No betting lines exist to compare it with, so it has not been shown to beat a market.
- UFC was not retested: its win % already starts from the closing line. Golf was not tested.
- **Live since Dec 23, 2026 (the owner's OK): college hoops, NBA and NHL.** Soccer still runs beside the live model; it has to prove itself first. The Best bets page grades every game, new against old.
- Win % settings were re-checked and stay: college hoops 10.7, NBA 12.1. The NBA 2-to-4-point line blend still helps (10.57 to 10.54), so it stays.
- The night-before college hoops test (locked Dec 12) stays on the old model until it finishes; so does the NBA Morning Line Log task. Every other pick record from here on mixes picks made by both models.
- **To undo one:** college hoops or NBA, put the older predict.py and MANIFEST.sha256 back as the newest files in that Drive scripts folder. NHL, have nhl_win() in scripts/next_models.py return p.

## Sources

- [Rotowire: Q&A with Rufus Peabody](https://www.rotowire.com/football/article.php?id=40172)
- [Footballguys: closing line value](https://www.footballguys.com/article/2026-odds-and-ends-week06)
- [Fox Sports: NFL home-field advantage](https://foxsports.com/stories/nfl/nfl-home-field-advantage-gambling)
- [DeucesCracked: NFL margins 1999–2025](https://www.deucescracked.com/blog/nfl-margin-of-victory-data-1999-2025)
- [arXiv: rest differential in the NFL](https://www.arxiv.org/pdf/2408.10867)
- [Uhrín et al., arXiv 2107.08827](https://arxiv.org/abs/2107.08827v1)
- [Kalshi fee schedule](https://kalshi.com/docs/kalshi-fee-schedule.pdf)
- [OddsShopper: Kalshi fees](https://www.oddsshopper.com/articles/prediction-markets/kalshi-fees)
- [VoxEU: economics of Kalshi](https://cepr.org/index%2Ephp/voxeu/columns/economics-kalshi-prediction-market)
- [inpredictable: NBA rest](https://www.inpredictable.com/2012/02/nba-home-court-advantage-and-rest.html?m=0)
- [Back-to-backs 2026-27](https://www.hawaiitribune-herald.com/syndicated/surviving-the-schedule-how-back-to-back-games-will-hurt-or-help-nba-teams-in-2026-27)
- [Action Network: back-to-backs are priced in](https://www.actionnetwork.com/nba/moore-dont-be-fooled-by-blindly-fading-teams-on-back-to-backs)
- [Action Network: weather and baseball](https://www.actionnetwork.com/mlb/feeling-the-heat-how-the-weather-affects-baseball)
- [NBC Sports: SIERA](https://www.nbcsports.com/fantasy/baseball/news/starting-pitcher-breakouts-for-fantasy-baseball-2025-reid-detmers-and-david-festa-could-be-value-picks)
- [ESPN: 2026 SP+ rankings](https://www.espn.com/college-football/story/_/id/48306284/2026-college-football-sp+-rankings-138-fbs-teams)
- [ESPN: returning production 2026](https://www.espn.com/college-football/story/_/id/48259759/college-football-returning-production-2026-notre-dame-texas)
- [SI: KenPom as market maker](https://www.si.com/betting/2025-ncaa-tournament-betting-preview-using-kenpom-to-find-historical-national-championship-contenders-01jk6mvtjwn4)
- [BetMGM: college basketball model](https://sports.betmgm.com/en/blog/ncaab/college-basketball-win-probability-model-methodology-formula-bm31/)
- [theScore: GSAx and win value](https://thescore.com/nhl/news/2866089)
- [Aalborg thesis: Poisson/Dixon-Coles vs bookmakers](https://fr.slideshare.net/RasmusBangOlesen/assessingthenumberofgoalsinsoccermatches-67774892)
- [CMU: UFC random-effects model](https://www.stat.cmu.edu/capstoneresearch/460files_s25/team11.pdf)

## Section 10. Self-learning (Dec 24, 2026)

scripts/learn.py decides by itself between two models that price the same games: 150+ games and t 3+ to change over, checked daily. To test an idea, log it as `new` beside the live model as `old` in data/watch/next_<league>.csv; the same bar then decides. Never let a rule learn from the games it is judged on, and restart its count after any change. Since Dec 31 2026 a benched model with a lead on past games it wasn't tuned on (PAST in learn.py) moves up after 60 live games once past and live together reach t 2.5; that works once, then live games alone decide. Don't lower the bar: at t 1.645 with daily checks, a change with no value passes far more often than 5% of the time.

## NHL lineups (Jan 1 2027)

- Rating every skater and starter from box scores and comparing tonight's team with its usual one. Walk-forward 2021-22 to Dec 2026, 7,630 games: log loss .0021 better knowing the real lineup (t 2.8, all 6 seasons, winners 59.3% to 60.2%), .0013 better on the last game's 18 plus the real starter (t 1.8, 3 of 6 seasons clearly). Does not add to the Vegas price.
- Goalies alone still do nothing; they help a little beside the skaters. Runs side by side only (`nhl_lineup.py`, `next_nhl_lineup.csv`). Switch it on when learn.py emails that it is ready and the owner says yes.
- NBA lock moved from 3 PM to 5:47 PM the same day: favorites at tip went 109-55 against 106-58 at 3 PM this season. The 3 PM version is kept in `data/nba/three_pm/` to check that it helps.

## Score formulas (Dec 31 2026)

- Tested and rejected as picks or as add-ons: averages, additive, multiplicative, Pythagorean + log5, Elo with margin, opponent-adjusted O/D. Held-out winners trail the live models or tie them, and nothing added to the closing line. Don't retest without a new input.

## Game totals (Dec 27 2026)

- Grade totals on CLV as well as record: scripts/totals_watch.py, on Best bets > Being tested. First read, college hoops 6+ points off: the total moved toward the model 14 times and away 29. Don't trust big hoops totals gaps.
- Scoring spread: MLB totals need a negative binomial (variance about 2.2x the average). NHL is 0.85, so Poisson is fine.
- Wind unders are a paper test, not a rule. Its count starts Dec 28 and uses the forecast, not the recorded wind.

## Early lines (Dec 26 2026)

- data/early/log.csv keeps the first price of every game. Never edit it, and never re-price a logged game: that is what makes it a fair test.
- CLV is points moved toward the model's side after the first price. Read it before the record: it settles in weeks, the record takes a season.
- A 7+ gap in the NFL or NBA, 8+ in college football or 12+ % in the NHL is tagged as news and sorted last.
- **All sports at opening lines (Dec 31 2026).** Each season bet only on what earlier seasons taught: NBA 53.6% (+2.3%, line moved our way 66%), NFL 53.6% but 47% in 2025, NHL +1.0%, MLB even, hoops 47.8%, college football 46.6%. Premier League lost 8% on a simpler test. Only the NBA held up, mostly in October-December (2+ gaps 58%; January on 52.8%).
- **NBA opener paper test.** Fixed Dec 31 2026: 2 to under 4 points off the first line, ratings from each team's last lineup, no back-to-backs. Don't change the cutoffs while it runs. It came from about 50 splits, so expect less than the past record. NBA lines give up about a third of the move in the first 2 hours.
- No stars from this board until a league clears the normal star bar at the first price.
