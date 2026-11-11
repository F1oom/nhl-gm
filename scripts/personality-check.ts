/** How personality traits are spread across the league, and leaders per team. */
import { readFileSync } from "node:fs";
import { traitsOf, TRAITS } from "../src/engine/personality.ts";

const L = JSON.parse(readFileSync("src/data/generated/league.json", "utf8")) as { teams: { tri: string }[]; players: { id: number; age?: number; overall: number; team: string; name: string }[] };
const count: Record<string, number> = {};
let none = 0, two = 0;
for (const p of L.players) {
  const t = traitsOf(p);
  if (!t.length) none++;
  if (t.length === 2) two++;
  for (const x of t) count[x] = (count[x] ?? 0) + 1;
}
const n = L.players.length;
console.log(`${n} players: ${(100 * none / n).toFixed(0)}% no traits, ${(100 * two / n).toFixed(0)}% two traits`);
for (const t of TRAITS) console.log(`  ${t.padEnd(13)} ${(100 * (count[t] ?? 0) / n).toFixed(1)}%`);
const leaders = L.teams.map((t) => L.players.filter((p) => p.team === t.tri && traitsOf(p).includes("leader")).length);
console.log("leaders per team:", leaders.sort((a, b) => a - b).join(" "));
const tor = L.players.filter((p) => p.team === "TOR").map((p) => `${p.name}: ${traitsOf(p).join(", ") || "-"}`);
console.log("\nToronto:", tor.slice(0, 12).join(" | "));
