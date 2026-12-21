/**
 * Real shooting for every skater: shots, goals, assists and ice time over the
 * last three NHL regular seasons (the NHL's own stats API, the "summary"
 * report), so the match engine's shooters take the share of their line's
 * shots they really do (src/engine/sim/shooting.ts; beta review B-54).
 *
 * Writes src/data/generated/shooting.json: { id: [shots, goals, assists, games, minutes] }
 *
 * Run:  node --import tsx scripts/fetchShooting.ts
 */
import { writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, resolve } from "node:path";

const DIR = resolve(dirname(fileURLToPath(import.meta.url)), "../src/data/generated");
const exp = encodeURIComponent("gameTypeId=2 and seasonId<=20252026 and seasonId>=20232024") // (in the order the report insists on);
const sort = encodeURIComponent(JSON.stringify([{ property: "points", direction: "DESC" }, { property: "playerId", direction: "ASC" }])); // (the summary report wants an order)
type Row = { playerId: number; skaterFullName: string; positionCode: string; gamesPlayed: number; goals: number; assists: number; shots: number; timeOnIcePerGame: number };
const rows: Row[] = [];
for (let start = 0; ; start += 100) {
  const res = await fetch(`https://api.nhle.com/stats/rest/en/skater/summary?isAggregate=true&isGame=false&sort=${sort}&start=${start}&limit=100&cayenneExp=${exp}`);
  if (!res.ok) throw new Error(`NHL stats API: ${res.status}`);
  const page = (await res.json()).data as Row[];
  rows.push(...page);
  if (page.length < 100) break;
}
const out: Record<number, [number, number, number, number, number]> = {};
for (const r of rows) if (r.gamesPlayed > 0) out[r.playerId] = [r.shots, r.goals, r.assists, r.gamesPlayed, Math.round((r.timeOnIcePerGame * r.gamesPlayed) / 60)];
writeFileSync(resolve(DIR, "shooting.json"), JSON.stringify(out));
console.log(`shooting.json: ${Object.keys(out).length} skaters, 2023-24 to 2025-26`);
const per60 = (r: (typeof rows)[number]) => (r.shots / ((r.timeOnIcePerGame * r.gamesPlayed) / 3600));
console.log("most shots per 60 (100+ games):", rows.filter((r) => r.gamesPlayed >= 100).sort((a, b) => per60(b) - per60(a)).slice(0, 12).map((r) => `${r.skaterFullName} ${per60(r).toFixed(1)}`).join(", "));
