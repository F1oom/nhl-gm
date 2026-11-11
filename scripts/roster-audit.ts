/**
 * Roster audit: every team's base payroll against the cap, roster size by
 * position, and whether the season-opening cap-compliance step would release
 * anyone (it shouldn't touch real rosters).
 *
 * Run:  node --import tsx scripts/roster-audit.ts [TRI]
 */
import { readFileSync } from "node:fs";
import type { LeaguePlayer, LeagueTeam } from "../src/engine/roster.ts";
import { capForYear, formatCap } from "../src/engine/contracts.ts";
import { minorsSet, teamCapCharge } from "../src/engine/minors.ts";

const L = JSON.parse(readFileSync("src/data/generated/league.json", "utf8")) as { teams: LeagueTeam[]; players: LeaguePlayer[] };
const cap = capForYear(2026);
const only = process.argv[2];
console.log(`2026-27 cap ${formatCap(cap)}; ${L.players.length} players\n`);
for (const t of L.teams) {
  if (only && t.tri !== only) continue;
  const r = L.players.filter((p) => p.team === t.tri);
  const charge = teamCapCharge(r, minorsSet(r, {}, null));
  const raw = r.reduce((s, p) => s + (p.contract?.capHit ?? 0), 0);
  const n = (f: (p: LeaguePlayer) => boolean) => r.filter(f).length;
  const flag = charge > cap ? "OVER" : "";
  console.log(`${t.tri} ${String(r.length).padStart(2)} players (F ${n((p) => p.pos !== "D" && p.pos !== "G")}, D ${n((p) => p.pos === "D")}, G ${n((p) => p.pos === "G")}), raw ${formatCap(raw)}, charge ${formatCap(charge)} ${flag}`);
  if (only) for (const p of [...r].sort((a, b) => (b.contract?.capHit ?? 0) - (a.contract?.capHit ?? 0))) console.log(`   ${p.name.padEnd(26)} ${p.pos} ${p.overall} age ${p.age} ${p.contract ? formatCap(p.contract.capHit) + " x" + p.contract.yearsRemaining : "no contract"}`);
}
