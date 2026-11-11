/** Our base payroll per team vs CapWages's own team totals (cap hit and LTIR relief). */
import { readFileSync } from "node:fs";
import type { LeaguePlayer, LeagueTeam } from "../src/engine/roster.ts";
import { minorsSet, teamCapCharge } from "../src/engine/minors.ts";

const L = JSON.parse(readFileSync("src/data/generated/league.json", "utf8")) as { teams: LeagueTeam[]; players: LeaguePlayer[] };
const cap = JSON.parse(readFileSync("src/data/generated/contracts.raw.json", "utf8")) as { summaries: Record<string, { capHit: number; ltir: number; roster: number; contracts: number }> };
const m = (n: number) => (n / 1e6).toFixed(2).padStart(7);
console.log("team  ours    capwages  ltir   diff   | roster ours/real");
for (const t of L.teams) {
  const r = L.players.filter((p) => p.team === t.tri);
  const ours = teamCapCharge(r, minorsSet(r, {}, null));
  const s = cap.summaries[t.tri];
  console.log(`${t.tri}  ${m(ours)} ${m(s.capHit)} ${m(s.ltir ?? 0)} ${m(ours - s.capHit)}   | ${r.length}/${s.roster}`);
}
