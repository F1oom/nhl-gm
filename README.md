# 🏒 NHL GM

A Football Manager–style NHL management sim: build a roster from real NHL players, manage the salary cap, make trades, run the draft and offseason, and play out full seasons — regular season, playoffs, and the Stanley Cup — with a watchable 2D match viewer.

Built with Vite + React + TypeScript. The simulation engine is pure, framework-agnostic TypeScript; the UI is a thin layer over it.

## Running it

```bash
npm install
npm run dev
```

> On Windows, if npm scripts can't find `node`, ensure `C:\Program Files\nodejs` is on your PATH. The dev launch config in `.claude/launch.json` points directly at the node binary to sidestep this.

Build / typecheck:

```bash
npm run build
npm run typecheck
```

## What's in it

| Feature | Where |
|---|---|
| **Ratings** — EA NHL 27 attributes fused with live NHL stats + a hidden FM-style potential/development layer | `src/engine/ratings.ts` |
| **Match engine** — seeded, possession-based sim emitting a full event stream (calibrated to NHL averages) | `src/engine/sim/` |
| **Match viewer** — animated scoreboard, 2D rink, play-by-play, box score | `src/ui/MatchViewer.tsx` |
| **Season** — 84-game schedule, standings, NHL playoff bracket to a champion | `src/engine/season/`, `src/ui/season/` |
| **GM tools** — roster, salary cap, lineup editor | `src/ui/gm/TeamPage.tsx` |
| **Trades** — asset valuation + AI accept/reject, cap-aware | `src/engine/trades.ts`, `src/ui/gm/TradeCenter.tsx` |
| **Trade deadline** — buyers/sellers, AI rental deals, a countdown, and a closed window until the offseason | `src/engine/season/deadline.ts`, `src/ui/season/SeasonDashboard.tsx` |
| **Injuries** — players get hurt in games and miss time (day-to-day to season-ending); the hurt sit out, depth fills in | `src/engine/season/injuries.ts`, `src/engine/sim/engine.ts` |
| **Awards & history** — end-of-season trophies (Hart, Art Ross, Rocket, Norris, Vezina, Presidents') and a season-by-season record book | `src/engine/season/awards.ts`, `src/ui/History.tsx` |
| **Draft & offseason** — development/aging, prospect class, lottery draft | `src/engine/offseason/`, `src/ui/gm/DraftRoom.tsx` |
| **Free agency** — contract expiry, re-signings, a cap-aware open market, AI bidding, retirements | `src/engine/offseason/freeagency.ts`, `src/ui/gm/FreeAgency.tsx` |
| **Buyouts** — shed a contract for dead cap (NHL-style, spread over double the term) to free up space | `src/engine/contracts.ts` (`buyoutTerms`), `src/ui/gm/TeamPage.tsx` |
| **Extensions** — re-sign your own players before they expire; negotiate term (capped by age) at a market AAV | `src/engine/offseason/freeagency.ts` (`extensionContract`), `src/ui/gm/TeamPage.tsx` |
| **Tactics** — style, forecheck, line deployment and goalie workload, plus "adapt to the score"; in-game fatigue by stamina; backups get starts; changes apply mid-season | `src/engine/tactics.ts`, `src/engine/sim/engine.ts`, `src/ui/gm/TacticsPanel.tsx`, `src/ui/season/seasonSession.ts` |
| **Minor leagues** — 23-man NHL roster plus an affiliate; call up / send down, emergency call-ups for injuries, buried cap relief, playing-time development | `src/engine/minors.ts`, `src/ui/gm/TeamPage.tsx` |
| **Scouting** — prospects show estimated ranges; spend 40 assignments per class to sharpen reports; noisy consensus board; AI teams draft off their own imperfect boards | `src/engine/offseason/scouting.ts`, `src/ui/gm/DraftRoom.tsx` |
| **Season saves** — the season in progress survives tab switches and page reloads (compact save: results, standings, stats, injuries, bracket) | `src/ui/season/seasonSession.ts` |
| **Morale** — role vs. talent, deployment, winning and contract shape each player's mood; affects on-ice play, re-sign/extension price (or refusal), and trade requests | `src/engine/morale.ts`, `src/ui/morale.ts` |
| **AI trade offers** — other GMs call with fair, cap-legal proposals (positional needs, contenders vs. rebuilders, players who've asked out); accept or decline from the Trade Center; traded picks now change hands at the draft | `src/engine/season/offers.ts`, `src/ui/gm/OffersPanel.tsx` |
| **Cap growth & compliance** — real announced caps ($104M 2026–27, $113.5M 2027–28) then ~3–6%/yr; new contracts scale with the cap; AI clubs get compliant before each season; you can't open a season over the cap | `src/engine/contracts.ts` (`capForYear`), `src/ui/store.ts` (`aiCapCompliance`) |
| **Second special-teams units** — PP1/PP2 and PK1/PK2 split power plays and kills by time; auto units with realistic F/D shapes; editable in the lineup editor | `src/engine/lineup.ts`, `src/engine/sim/engine.ts`, `src/ui/gm/LineupEditor.tsx` |
| **Player profiles & careers** — click any player name (roster, trades, FA, offers, leaders, awards, box scores, history) for ratings, contract, status/mood, outlook, trophies and season-by-season career stats | `src/ui/PlayerCard.tsx`, `src/ui/PlayerLink.tsx`, store `careers` |
| **Smarter AI clubs** — AI coaches fit tactics to their rosters (league-relative depth, strength, goalie tandem, fitness); develop young prospects in the minors; trade with each other year-round by positional need (League News feed) | `src/engine/aiCoach.ts`, `src/engine/season/aiTrades.ts`, `src/engine/minors.ts` (`aiAssignments`) |
| **Schedule & box scores** — your 84-game schedule with results and running record; play next game / sim to any date; full box scores (scoring summary, skaters, goalies) for every game you play, playoffs included, saved with the season | `src/ui/season/Schedule.tsx`, `src/engine/season/boxscore.ts` |
| **Watch your games live** — 📺 Watch on your next game sims the league to that day and plays your game back on the rink (result counts; box score unlocks at the final horn) | `src/ui/season/LiveGame.tsx`, `src/ui/GamePlayback.tsx` |
| **Playoffs game by game** — Sim Game plays one night of every live series; watch or sim each of your playoff games from the Schedule; separate playoff stats & leaders; Conn Smythe trophy | `src/engine/season/playoffs.ts` (`simPlayoffDay`), `src/engine/season/awards.ts` (`computeConnSmythe`) |
| **Balance pass** — sim tuned to recent NHL stat norms (scoring, save %, assists, leaders, PP%); `node --import tsx scripts/balance.ts [seasons]` prints the report | `src/engine/sim/engine.ts` (`CONFIG`), `scripts/balance.ts` |
| **Pulling the goalie** — trailing teams pull late in the 3rd for a 6-on-5; empty-net goals (not charged to the goalie, EN-tagged in play-by-play/box scores); a Late / Normal / Early coaching setting; AI underdogs pull early | `src/engine/sim/engine.ts` (`updatePull`), `src/engine/tactics.ts` (`PULL_SECONDS`) |
| **League stats** — sortable skater & goalie tables; current season (regular season or playoffs) and past seasons from career records; filter by team, position, min GP; name search | `src/ui/season/Stats.tsx` |
| **Club pages** — every team's record and standing, cap sheet, coach's tactics, roster with season stats, lines, games and injuries; team names link here app-wide; Propose a trade preselects the partner | `src/ui/ClubPage.tsx`, `src/ui/TeamLink.tsx`, `src/ui/nav.ts` |
| **Trade block & asking prices** — put players on the block to draw fair offers; see the best package every AI team would give for a player and take one; ask any club its price for one of its players (premium, more for core players) and make the deal | `src/engine/season/offers.ts` (`shopPlayer`, `askingPrice`), `src/ui/gm/TradeBlock.tsx`, `src/ui/gm/Deal.tsx` |
| **Owner goals & job security** — each season the owner sets goals that fit your roster (playoff target, payroll budget, playing time for young players); goals met build trust, missed ones cost it; fall below 25 at a season review and you're fired, then take a job with a rebuilding club or start over | `src/engine/owner.ts`, `src/ui/ownerOffice.ts`, `src/ui/OwnerPage.tsx`, `src/ui/FiredScreen.tsx` |
| **Inbox & news** — messages for what happens around your club: the owner's goals and reviews, trade offers, injuries and returns, milestones, streaks, playoff results, players asking out, the deadline, the draft and free agency opening, and big trades around the league; each links to where you act on it, with unread counts in the sidebar | `src/ui/inbox.ts`, `src/ui/InboxPage.tsx`, `src/ui/inboxTypes.ts` |
| **Coaching staff** — head coach (team-wide lift, bigger when your style suits his system), special-teams assistant (PP/PK), development coach and goalie coach (young players' growth, goalie play); hire from a yearly coach market, extend or fire, all within an owner-set staff budget; every club has a staff, shown on its club page (`scripts/coach-check.ts` measures it: elite vs poor staff is worth about 12 points a season) | `src/engine/coaches.ts`, `src/ui/StaffPage.tsx` |
| **Draft lottery** — the 16 non-playoff teams are drawn for the top two picks with the NHL's odds (18.5% for the worst record, 25.5% after redirects) and its 10-spot jump limit; playoff teams follow by how far they went, the champion last; lottery night reveals the picks from 16th to 1st (`scripts/lottery-check.ts` checks the odds) | `src/engine/offseason/draft.ts` (`runLottery`, `baseDraftOrder`), `src/ui/gm/DraftRoom.tsx` |
| **Waivers** — in season, veterans (22+, or established players up to 24) must clear waivers to go to the minors: for a day (two for AI moves) any club can claim them, contract and all, and the lowest team in the standings wins competing claims; AI clubs waive veterans they send down and you can claim them from the waiver wire on the Trades page; a player who clears moves freely for the rest of the season (`scripts/waiver-check.ts` exercises it) | `src/engine/waivers.ts`, `src/ui/gm/WaiverWire.tsx` |
| **Contract negotiations** — re-signings, extensions and free agents are negotiated: the player asks for salary and term, you offer, he accepts at or above a hidden floor or counters; each refusal costs patience (a lowball costs double) and he walks when it runs out; mood sets his patience and price, veterans want term, suitors with cap room raise his floor and a contested free agent can sign elsewhere mid-talks (`scripts/negotiation-check.ts`, `scripts/talks-check.ts`) | `src/engine/negotiation.ts`, `src/ui/gm/Negotiation.tsx` |

## Data

Real player data comes from the NHL's public API and EA's public ratings site, baked into `src/data/generated/league.json` (committed, imported by the app). Regenerate with:

```bash
node --import tsx scripts/fetchData.ts        # NHL rosters + stats  → league.raw.json
node --import tsx scripts/fetchEaRatings.ts    # EA NHL 27 ratings    → ea.raw.json
node --import tsx scripts/buildRatings.ts      # fuse + model         → league.json
```

Validation harnesses: `scripts/simGame.ts`, `scripts/simSeason.ts`, `scripts/testOffseason.ts`.

## Notes

- Player names and statistics are facts and free to use; player headshots and team logos are licensed likeness — fine for personal use, not for distribution.
- Contracts, the salary cap, trade values, and draft prospects are **modeled**, not real data.
- The full offseason loop runs: development → retirements → the entry draft → free agency → next season. When free agency opens, every team trims to a 23-man active roster (training-camp cuts); cut depth returns to the open market and can be re-signed.
- Three-quarters of the way through the regular season, the trade deadline hits: contenders buy veteran rentals from sellers, your trade window closes until the offseason, and the league's moves are reported.
- Players pick up injuries during games (rolled deterministically from the game seed, so replays match). The injured sit out every game until their return day and depth players fill in; the Season dashboard shows a live injury report.
- When a season ends, its trophies are handed out (scoring, goals, MVP, top defenseman, top goalie, best record) and the champion and award winners are written to a persistent record book on the History tab, so a franchise builds a legacy across seasons.
- Planned next: prospect call-ups from junior, deeper position-specific development, injuries.
