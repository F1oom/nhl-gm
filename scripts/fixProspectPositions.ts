/**
 * Prospects' positions from the NHL's own records. The reserve lists and
 * entry-level contracts come from CapWages, which gets a few positions wrong
 * (David Reinbacher, a defenceman, as a left wing); every prospect we matched
 * to the NHL has his NHL position, so take that. Rewrites the position in
 * prospects.raw.json (rebuild prospects.json with buildProspects.ts after).
 *
 * Run:  node --import tsx scripts/fixProspectPositions.ts
 */
import { readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, resolve } from "node:path";

const FILE = resolve(dirname(fileURLToPath(import.meta.url)), "../src/data/generated/prospects.raw.json");
const raw = JSON.parse(readFileSync(FILE, "utf8"));
const list = (raw.players ?? raw) as { name: string; pos: string; nhlId: number | null }[];
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const posOf = (p: string) => (p === "D" ? "D" : p === "G" ? "G" : p === "L" ? "LW" : p === "R" ? "RW" : "C");

let checked = 0;
const changed: string[] = [];
for (const p of list) {
  if (!p.nhlId) continue;
  let d: { position?: string } | null = null;
  for (let tries = 0; tries < 3 && !d; tries++) {
    try { const r = await fetch(`https://api-web.nhle.com/v1/player/${p.nhlId}/landing`); d = r.ok ? await r.json() : null; } catch { d = null; }
    if (!d) await sleep(500);
  }
  await sleep(100);
  if (!d?.position) continue;
  checked++;
  const pos = posOf(d.position);
  // a centre listed as a winger (or the other way round) is a lineup choice; only the forward/defence/goalie split matters for his rating
  const group = (x: string) => (x === "D" ? "D" : x === "G" ? "G" : "F");
  if (group(pos) !== group(p.pos)) { changed.push(`${p.name} ${p.pos} -> ${pos}`); p.pos = pos; }
}
writeFileSync(FILE, JSON.stringify(raw));
console.log(`checked ${checked} prospects against the NHL; ${changed.length} fixed: ${changed.join(", ") || "none"}`);
