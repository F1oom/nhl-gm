/**
 * When each real player turned pro in North America: the first season (by its
 * end year, 2019 = 2018-19) he played a regular-season game in the NHL, AHL or
 * ECHL. Waiver exemption counts seasons from a player's first NHL contract, and
 * this is the closest the career pages get to that date. Reads the careers
 * file fetchCareers.ts wrote; no network.
 *
 * Run:  node --import tsx scripts/buildProSince.ts
 */
import { readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, resolve } from "node:path";

const DIR = resolve(dirname(fileURLToPath(import.meta.url)), "../src/data/generated");
const careers = JSON.parse(readFileSync(resolve(DIR, "careers.json"), "utf8")) as { players: Record<string, { rows: [number, string, string, number, number][] }> };
const PRO = new Set(["NHL", "AHL", "ECHL"]);

const out: Record<string, number> = {};
for (const [id, c] of Object.entries(careers.players)) {
  const years = c.rows.filter((r) => PRO.has(r[1]) && r[3] === 2 && r[4] > 0).map((r) => r[0]);
  if (years.length) out[id] = Math.min(...years);
}
writeFileSync(resolve(DIR, "prosince.json"), JSON.stringify(out));
console.log(`wrote ${Object.keys(out).length} players`);
