/**
 * Fetches the NHL.com player pages of recent real retirees (scripts/retirees.ts) into the careers cache
 * (.cache/careers-raw.json), with their names and positions, for buildLegacy.ts.
 * Run:  node --import tsx scripts/fetchRetirees.ts
 */
import { readFileSync, writeFileSync, existsSync } from "node:fs";
import { RETIREES } from "./retirees.ts";

const CACHE = ".cache/careers-raw.json";
const raw: Record<string, any> = existsSync(CACHE) ? JSON.parse(readFileSync(CACHE, "utf8")) : {};
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
for (const [id] of RETIREES) {
  if (raw[id]?.name) continue;
  const res = await fetch(`https://api-web.nhle.com/v1/player/${id}/landing`);
  if (!res.ok) { console.log(`${id}: HTTP ${res.status}`); continue; }
  const l = await res.json();
  raw[id] = { seasonTotals: l.seasonTotals ?? [], draftDetails: l.draftDetails ?? null, awards: l.awards ?? [], name: `${l.firstName?.default} ${l.lastName?.default}`, pos: l.position === "L" ? "LW" : l.position === "R" ? "RW" : l.position, isActive: l.isActive };
  console.log(`${id} ${raw[id].name} (${raw[id].pos}), active ${l.isActive}`);
  await sleep(400);
}
writeFileSync(CACHE, JSON.stringify(raw));
