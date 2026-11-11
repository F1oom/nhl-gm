/**
 * Captaincy and chemistry, headlessly: each club's automatic captain and how
 * respected he is, what different captain choices do to the room's morale,
 * and how chemistry moves over a season for a stable vs a reshuffled lineup.
 *
 * Run:  node --import tsx scripts/chemistry-check.ts
 */
import { readFileSync } from "node:fs";
import type { LeaguePlayer, LeagueTeam } from "../src/engine/roster.ts";
import { autoLineupFor } from "../src/engine/roster.ts";
import { autoCaptaincy, captainRespect, respectLabel, chemistryTarget, driftChemistry, lineKeys, linesChanged, LINE_CHANGE_COST } from "../src/engine/chemistry.ts";
import { teamMorale } from "../src/ui/morale.ts";

const L = JSON.parse(readFileSync("src/data/generated/league.json", "utf8")) as { teams: LeagueTeam[]; players: LeaguePlayer[] };
const roster = (tri: string) => L.players.filter((p) => p.team === tri);

const labels: Record<string, number> = {};
for (const t of L.teams) {
  const r = roster(t.tri);
  const c = autoCaptaincy(r);
  const cap = r.find((p) => p.id === c.captain)!;
  const lab = respectLabel(captainRespect(cap, r).score);
  labels[lab] = (labels[lab] ?? 0) + 1;
}
console.log("Automatic captains by respect:", labels);

// Toronto: room morale under different captains
const tor = roster("TOR");
const avg = (m: Map<number, { score: number }>) => [...m.values()].reduce((s, x) => s + x.score, 0) / m.size;
const auto = autoCaptaincy(tor);
const ranked = tor.filter((p) => p.pos !== "G").map((p) => ({ p, r: captainRespect(p, tor).score })).sort((a, b) => a.r - b.r);
const worst = ranked[0].p;
for (const [label, c] of [
  ["No captaincy rules", undefined],
  [`Auto (${tor.find((p) => p.id === auto.captain)!.name})`, auto],
  [`Doubted (${worst.name})`, { captain: worst.id, alternates: auto.alternates.filter((id) => id !== worst.id) }],
  ["Vacant", { captain: null, alternates: [] }],
] as const) {
  const m = teamMorale({ tri: "TOR", players: L.players, assignments: {}, captaincy: c as never });
  console.log(`  ${label.padEnd(36)} room morale ${avg(m).toFixed(1)}`);
}
const stripped = teamMorale({ tri: "TOR", players: L.players, assignments: {}, captaincy: { captain: worst.id, alternates: [] }, stripped: auto.captain, shakeUp: true });
console.log(`  Stripping ${tor.find((p) => p.id === auto.captain)!.name} for ${worst.name}: room ${avg(stripped).toFixed(1)}, ex-captain ${stripped.get(auto.captain!)!.score}`);

// chemistry over 26 weeks: stable lines vs reshuffling two lines every week
const keys = lineKeys(autoLineupFor(L.players, "TOR"));
for (const [label, ptsPct, shuffles] of [["winning, stable lines", 0.6, 0], ["winning, 2 lines reshuffled weekly", 0.6, 2], ["losing, stable lines", 0.42, 0]] as const) {
  let v = 50;
  const { target } = chemistryTarget({ ptsPct, avgMorale: 64, newFaces: 0 });
  for (let w = 0; w < 26; w++) v = Math.max(0, Math.min(100, driftChemistry(v, target, 7) - shuffles * LINE_CHANGE_COST));
  console.log(`  ${label.padEnd(36)} target ${target}, after a season ${v.toFixed(0)}`);
}
console.log("  line keys stable:", linesChanged(keys, keys) === 0);
