/**
 * Pulls EA SPORTS NHL 27 player ratings (top ~300) with full attribute sets
 * and writes them to src/data/generated/ea.raw.json.
 *
 * EA's public ratings site is a Next.js app. Its server-rendered data endpoint
 *   /_next/data/{buildId}/en/games/nhl/ratings.json?franchiseSlug=nhl&page=N
 * returns 50 fully-detailed players per page (40 attributes each), 6 pages = 300.
 * EA's underlying drop-api only answers server-side, so this is the clean path.
 *
 * These are EA's proprietary ratings — fine for a personal build; don't
 * redistribute the dataset.
 *
 * Run:  node --import tsx scripts/fetchEaRatings.ts
 */
import { writeFileSync, mkdirSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, resolve } from "node:path";

const BUILD_ID = "uRTp3opuwkO1IJPIXhAii"; // EA site build id; see README if it 404s
const BASE = `https://www.ea.com/_next/data/${BUILD_ID}/en/games/nhl/ratings.json?franchiseSlug=nhl`;
const OUT_DIR = resolve(
  dirname(fileURLToPath(import.meta.url)),
  "../src/data/generated",
);
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

const UA = { "user-agent": "Mozilla/5.0", accept: "application/json" };

async function fetchPage(page: number): Promise<any[]> {
  const r = await fetch(`${BASE}&page=${page}`, { headers: UA });
  if (!r.ok) throw new Error(`page ${page}: HTTP ${r.status}`);
  const j = await r.json();
  return j.pageProps?.ratingDetails?.items ?? [];
}

/** Flatten EA's { attr: { value, diff } } stat block to { attr: value }. */
function flattenStats(stats: Record<string, { value: number }>): Record<string, number> {
  const out: Record<string, number> = {};
  for (const [k, v] of Object.entries(stats ?? {})) {
    if (v && typeof v.value === "number" && v.value > 0) out[k] = v.value;
  }
  return out;
}

async function main() {
  const players: any[] = [];
  for (let page = 1; page <= 8; page++) {
    const items = await fetchPage(page);
    if (items.length === 0) break;
    for (const p of items) {
      players.push({
        eaId: p.id,
        firstName: p.firstName,
        lastName: p.lastName,
        overall: p.overallRating,
        rank: p.rank,
        position: p.position?.shortLabel ?? p.position?.label ?? null,
        positionFull: p.position?.label ?? null,
        teamLabel: p.team?.label ?? null,
        teamId: p.team?.id ?? null,
        nationality: p.nationality?.label ?? null,
        jerseyNum: p.jerseyNum ?? null,
        playerStyle: p.playerStyle?.label ?? p.playerStyle ?? null,
        abilities: (p.playerAbilities ?? []).map((a: any) => a.label ?? a.id),
        avatarUrl: p.avatarUrl ?? null,
        stats: flattenStats(p.stats),
      });
    }
    console.log(`  page ${page}: +${items.length} (total ${players.length})`);
    await sleep(400);
  }

  mkdirSync(OUT_DIR, { recursive: true });
  const outPath = resolve(OUT_DIR, "ea.raw.json");
  writeFileSync(
    outPath,
    JSON.stringify(
      { fetchedAt: new Date().toISOString(), game: "NHL 27", count: players.length, players },
      null,
      2,
    ),
  );
  // Quick attribute coverage sanity line
  const sample = players[0];
  console.log(
    `\nWrote ${players.length} EA players → ${outPath}\n` +
      `  sample: ${sample.firstName} ${sample.lastName} OVR ${sample.overall}, ${Object.keys(sample.stats).length} attrs`,
  );
}

main().catch((e) => {
  console.error("EA fetch failed:", e.message);
  console.error("If this is a 404, EA rotated their site build id — grab a fresh one from the ratings page's network requests.");
  process.exit(1);
});
