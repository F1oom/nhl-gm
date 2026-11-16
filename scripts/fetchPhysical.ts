/**
 * Real physical play for every skater: hits and blocked shots per 60 minutes
 * over the last three NHL regular seasons (the NHL's own stats API, the
 * "realtime" report), for the match engine's hitters and shot blockers
 * (src/engine/sim/physical.ts).
 *
 * Writes src/data/generated/physical.json: { id: [hits per 60 x10, blocks per 60 x10, games] }
 *
 * Run:  node --import tsx scripts/fetchPhysical.ts
 */
import { writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, resolve } from "node:path";

const DIR = resolve(dirname(fileURLToPath(import.meta.url)), "../src/data/generated");
const exp = encodeURIComponent("gameTypeId=2 and seasonId>=20232024 and seasonId<=20252026");
const url = `https://api.nhle.com/stats/rest/en/skater/realtime?isAggregate=true&isGame=false&limit=-1&cayenneExp=${exp}`;
const res = await fetch(url);
if (!res.ok) throw new Error(`NHL stats API: ${res.status}`);
const rows = (await res.json()).data as { playerId: number; skaterFullName: string; gamesPlayed: number; hitsPer60: number; blockedShotsPer60: number; hits: number; blockedShots: number }[];
const out: Record<number, [number, number, number]> = {};
for (const r of rows) if (r.gamesPlayed > 0) out[r.playerId] = [Math.round(r.hitsPer60 * 10), Math.round(r.blockedShotsPer60 * 10), r.gamesPlayed];
writeFileSync(resolve(DIR, "physical.json"), JSON.stringify(out));
console.log(`physical.json: ${Object.keys(out).length} skaters, 2023-24 to 2025-26`);
console.log("most hits:", [...rows].sort((a, b) => b.hits - a.hits).slice(0, 10).map((r) => `${r.skaterFullName} ${r.hits} in ${r.gamesPlayed}`).join(", "));
console.log("most blocks:", [...rows].sort((a, b) => b.blockedShots - a.blockedShots).slice(0, 10).map((r) => `${r.skaterFullName} ${r.blockedShots} in ${r.gamesPlayed}`).join(", "));
