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
| **Season** — 82-game schedule, standings, NHL playoff bracket to a champion | `src/engine/season/`, `src/ui/season/` |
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
