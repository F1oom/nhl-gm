/**
 * Real games to compare the 3D view's play with: fifty 2025-26 regular-season play-by-plays, spread over the season,
 * kept in .cache/nhl-ref (not in git). An unofficial address, so one request every three seconds, and it stops at the
 * first refusal rather than trying again. Games already kept aren't asked for again.
 *
 * Run:  node scripts/fetch-nhl-reference.mjs
 */
import fs from "node:fs";
const dir = ".cache/nhl-ref";
fs.mkdirSync(dir, { recursive: true });
const ids = Array.from({ length: 50 }, (_, i) => 2025020001 + i * 26);
let got = 0;
for (const id of ids) {
  const file = `${dir}/pbp-${id}.json`;
  if (fs.existsSync(file)) { got++; continue; }
  const r = await fetch(`https://api-web.nhle.com/v1/gamecenter/${id}/play-by-play`);
  if (!r.ok) { console.log(`stopped: ${id} answered ${r.status} (${got} games kept)`); process.exit(1); }
  const j = await r.json();
  fs.writeFileSync(file, JSON.stringify(j));
  got++;
  await new Promise((ok) => setTimeout(ok, 3000));
}
console.log(`${got} games kept in ${dir}`);
