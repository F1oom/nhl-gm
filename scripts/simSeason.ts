/**
 * Validates the season engine: sims a full 84-game regular season + playoffs,
 * checks schedule integrity, and prints standings, leaders, and the champion.
 *
 * Run:  node --import tsx scripts/simSeason.ts
 */
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, resolve } from "node:path";
import { createSeason, simRegularSeason } from "../src/engine/season/season.ts";
import { simPlayoffs } from "../src/engine/season/playoffs.ts";
import { REGULAR_SEASON_GAMES } from "../src/engine/season/schedule.ts";
import { rank } from "../src/engine/season/standings.ts";
import type { LeaguePlayer, LeagueTeam } from "../src/engine/roster.ts";

const DIR = resolve(dirname(fileURLToPath(import.meta.url)), "../src/data/generated");
const LEAGUE = JSON.parse(readFileSync(resolve(DIR, "league.json"), "utf8")) as { teams: LeagueTeam[]; players: LeaguePlayer[] };

const t0 = Date.now();
const season = createSeason(LEAGUE.players, LEAGUE.teams, 2026, 2026);
console.log(`Schedule: ${season.schedule.length} games over ${season.totalDays} days`);

simRegularSeason(season);
const regMs = Date.now() - t0;

// --- schedule integrity ---
const gps = season.teams.map((t) => season.records[t.tri].gp);
const allPlayFull = gps.every((g) => g === REGULAR_SEASON_GAMES);
console.log(`\nRegular season done in ${regMs}ms. Every team played ${REGULAR_SEASON_GAMES}? ${allPlayFull} (min ${Math.min(...gps)}, max ${Math.max(...gps)})`);

// --- standings: top of each division ---
console.log("\n=== Division leaders ===");
const divisions = [...new Set(season.teams.map((t) => t.division))];
for (const d of divisions) {
  const tris = rank(season.teams.filter((t) => t.division === d).map((t) => t.tri), season.records);
  const top = season.records[tris[0]];
  console.log(`  ${d.padEnd(13)} ${top.tri}  ${top.w}-${top.l}-${top.otl}  ${top.pts} pts  (GF ${top.gf} GA ${top.ga})`);
}

// --- Presidents' Trophy + scoring leaders ---
const leagueTop = rank(season.teams.map((t) => t.tri), season.records)[0];
console.log(`\nBest record: ${leagueTop} (${season.records[leagueTop].pts} pts)`);

const skaters = Object.values(season.playerStats).filter((p) => p.pos !== "G").sort((a, b) => b.p - a.p);
console.log("\n=== Scoring leaders ===");
for (const p of skaters.slice(0, 7)) console.log(`  ${p.name.padEnd(22)} ${p.team}  ${p.g}G ${p.a}A ${p.p}P  (${p.gp} GP)`);

const goalies = Object.values(season.playerStats).filter((p) => p.pos === "G" && p.shotsAgainst > 500)
  .map((p) => ({ ...p, svp: p.saves / p.shotsAgainst })).sort((a, b) => b.svp - a.svp);
console.log("\n=== Save % leaders (>500 SA) ===");
for (const p of goalies.slice(0, 4)) console.log(`  ${p.name.padEnd(22)} ${p.team}  ${(p.svp).toFixed(3)}  ${p.gWins}W (${p.shutouts} SO)`);

// --- playoffs ---
simPlayoffs(season);
const po = season.playoffs!;
console.log("\n=== Playoffs ===");
po.rounds.forEach((round, i) => {
  console.log(`  ${po.roundNames[i]}:`);
  for (const s of round) console.log(`    ${s.high} def/${s.winner === s.high ? "" : "by"} ${s.low}  →  ${s.winner} (${Math.max(s.highWins, s.lowWins)}-${Math.min(s.highWins, s.lowWins)})`);
});
console.log(`\n🏆 STANLEY CUP CHAMPION: ${po.champion}`);
console.log(`\nTotal time: ${Date.now() - t0}ms`);
