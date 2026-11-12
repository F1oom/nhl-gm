/** How personality traits are spread across the league, and leaders per team. */
import { readFileSync } from "node:fs";
import { traitsOf, TRAITS, CLASH } from "../src/engine/personality.ts";

const L = JSON.parse(readFileSync("src/data/generated/league.json", "utf8")) as { teams: { tri: string }[]; players: { id: number; age?: number; overall: number; team: string; name: string; letter?: "C" | "A"; letterTeam?: string }[] };
let fails = 0;
const check = (ok: boolean, what: string) => { if (!ok) fails++; console.log(`  ${ok ? "ok  " : "FAIL"} ${what}`); };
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

check(L.players.every((p) => JSON.stringify(traitsOf(p)) === JSON.stringify(traitsOf(p))), "a player's traits are the same every time");
check(L.players.every((p) => traitsOf(p).length <= 2), "nobody has more than two traits");
check(L.players.every((p) => { const t = traitsOf(p); return !t.some((x) => t.includes(CLASH[x] as never)); }), "no contradictory pairs (a loyal mercenary, say)");
const caps = L.players.filter((p) => p.letter === "C");
check(caps.length > 20 && caps.every((p) => traitsOf(p).includes("leader") && !traitsOf(p).includes("volatile")), `real captains are leaders, never volatile (${caps.length} captains)`);
check(leaders.every((n) => n >= 1), "every club has at least one leader");
check(none / n > 0.3 && none / n < 0.6 && TRAITS.every((t) => (count[t] ?? 0) / n > 0.04 && (count[t] ?? 0) / n < 0.2), "traits are spread sensibly: most players have one or none");
console.log(fails ? `\n${fails} check(s) failed` : "\nall checks passed");
