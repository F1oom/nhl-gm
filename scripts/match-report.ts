/** How well CapWages contracts match the NHL roster pull, and where the two disagree on teams. */
import { readFileSync } from "node:fs";
import { CapIndex, type CapRec } from "./lib/capMatch.ts";

const raw = JSON.parse(readFileSync("src/data/generated/league.raw.json", "utf8"));
const prev = JSON.parse(readFileSync(".cache/league.prev.raw.json", "utf8"));
const cap = JSON.parse(readFileSync("src/data/generated/contracts.raw.json", "utf8")) as { players: CapRec[] };
const idx = new CapIndex(cap.players);
const nm = (p: any) => `${p.firstName} ${p.lastName}`;

let matched = 0;
const unmatched: string[] = [], teamDiff: string[] = [];
for (const p of raw.players) {
  const c = idx.find(p.firstName, p.lastName, p.birthDate, p.teamTricode);
  if (!c) { unmatched.push(`${nm(p)} (${p.teamTricode}, ${p.positionCode}, ${p.birthDate})`); continue; }
  idx.used.add(c); matched++;
  if (c.team !== p.teamTricode) teamDiff.push(`${nm(p)}: NHL ${p.teamTricode}, CapWages ${c.team} (${c.status})`);
}
console.log(`current NHL players matched to a contract: ${matched}/${raw.players.length}`);
console.log(`team disagreements: ${teamDiff.length}`); teamDiff.forEach((x) => console.log("  " + x));
console.log(`no contract found: ${unmatched.length}`); unmatched.forEach((x) => console.log("  " + x));

// players from the earlier snapshot who are no longer on an NHL roster: where are they now?
const now = new Set(raw.players.map((p: any) => p.id));
console.log("\nearlier-snapshot players off NHL rosters now:");
for (const p of prev.players.filter((x: any) => !now.has(x.id))) {
  const c = idx.find(p.firstName, p.lastName, p.birthDate, p.teamTricode);
  console.log(`  ${nm(p)} (was ${p.teamTricode}) -> ${c ? `${c.team} ${c.status}, ${c.capHit}` : "no contract found"}`);
}
const statuses: Record<string, number> = {};
for (const c of cap.players) statuses[c.status] = (statuses[c.status] ?? 0) + 1;
console.log("\nCapWages statuses:", statuses);

// NHL-level players (roster, IR, LTIR) on CapWages that the NHL roster pull doesn't have
const prevNames = new Set(prev.players.map((p: any) => `${p.firstName} ${p.lastName}`));
console.log("\nCapWages NHL/IR/LTIR players missing from the NHL pull:");
for (const c of cap.players.filter((x) => !idx.used.has(x) && ["NHL", "IR", "LTIR", "SOIR", "SEIR"].includes(x.status))) {
  console.log(`  ${c.name} (${c.team}, ${c.pos}, ${c.status}, ${(c.capHit / 1e6).toFixed(2)}M)${prevNames.has(c.name) ? " [in earlier snapshot]" : ""}`);
}
