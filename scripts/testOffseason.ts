/**
 * Validates the offseason engine: prospect class, a full AI draft, and the
 * development curve.  Run:  node --import tsx scripts/testOffseason.ts
 */
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, resolve } from "node:path";
import { generateProspectClass } from "../src/engine/offseason/prospects.ts";
import { buildDraftOrder, aiSelect, prospectValue } from "../src/engine/offseason/draft.ts";
import { devDelta } from "../src/engine/offseason/development.ts";
import { Rng } from "../src/engine/sim/rng.ts";

const DIR = resolve(dirname(fileURLToPath(import.meta.url)), "../src/data/generated");
const LEAGUE = JSON.parse(readFileSync(resolve(DIR, "league.json"), "utf8"));
const tris: string[] = LEAGUE.teams.map((t: any) => t.tri);

const cls = generateProspectClass(2027, 240);
console.log(`Prospect class 2027: ${cls.length} players`);
console.log("Top prospects by value:");
[...cls].sort((a, b) => prospectValue(b) - prospectValue(a)).slice(0, 6)
  .forEach((p, i) => console.log(`  ${i + 1}. ${p.name.padEnd(20)} ${p.pos.padEnd(2)} OVR ${p.overall} → POT ${p.potential}  (val ${prospectValue(p).toFixed(0)})`));

// --- full AI draft ---
const rng = new Rng(42);
const order = buildDraftOrder([...tris], rng, 7); // worst-first ~ league order here, just for the test
let pool = [...cls];
const picks: { ov: number; team: string; name: string; pos: string; ovr: number; pot: number }[] = [];
for (let i = 0; i < order.length && pool.length; i++) {
  const sel = aiSelect(pool);
  pool = pool.filter((p) => p.id !== sel.id);
  picks.push({ ov: i + 1, team: order[i], name: sel.name, pos: sel.pos, ovr: sel.overall, pot: sel.potential ?? sel.overall });
}
console.log(`\nDraft complete: ${picks.length} picks, ${pool.length} undrafted.`);
console.log("First round (top 8):");
picks.slice(0, 8).forEach((p) => console.log(`  #${p.ov} ${p.team}  ${p.name} (${p.pos}) ${p.ovr}/${p.pot}`));
const r1avg = picks.slice(0, 32).reduce((s, p) => s + p.pot, 0) / 32;
const r7avg = picks.slice(192, 224).reduce((s, p) => s + p.pot, 0) / 32;
console.log(`Avg potential — Round 1: ${r1avg.toFixed(1)}, Round 7: ${r7avg.toFixed(1)} (R1 should be higher)`);

// --- development curve ---
console.log("\nDevelopment (Δ overall per offseason):");
const cases = [["19yo project", 72, 19, 90], ["22yo riser", 80, 22, 88], ["26yo prime", 85, 26, 85], ["31yo vet", 88, 31, 88], ["35yo vet", 84, 35, 84]];
for (const [label, ovr, age, pot] of cases as [string, number, number, number][]) {
  console.log(`  ${label.padEnd(14)} ${ovr} (pot ${pot}) → ${devDelta(ovr, age, pot) >= 0 ? "+" : ""}${devDelta(ovr, age, pot)}/yr`);
}
