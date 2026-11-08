/**
 * Pulls a full real-world league snapshot from the NHL public API and writes
 * it to src/data/generated/league.raw.json.
 *
 * Two calls per team:
 *   - /roster/{tri}/current   → player bios (height, weight, DOB, shoots, #)
 *   - /club-stats/{tri}/now   → current-season stats (G, A, SOG, TOI, FO%, ...)
 * merged by player id. Names and stats are facts (fine to use); headshots are
 * real likeness (fine for a personal build).
 *
 * Run:  node --import tsx scripts/fetchData.ts
 */
import { writeFileSync, mkdirSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, resolve } from "node:path";

const API = "https://api-web.nhle.com/v1";
const OUT_DIR = resolve(
  dirname(fileURLToPath(import.meta.url)),
  "../src/data/generated",
);

async function getJSON(url: string, attempt = 1): Promise<any> {
  try {
    const res = await fetch(url);
    if (res.status === 429) {
      // Rate limited — back off hard and retry up to 5 times.
      if (attempt > 5) throw new Error("HTTP 429 (gave up)");
      const retryAfter = Number(res.headers.get("retry-after")) || 0;
      const wait = Math.max(retryAfter * 1000, 2000 * attempt);
      console.log(`  …429, waiting ${wait}ms`);
      await sleep(wait);
      return getJSON(url, attempt + 1);
    }
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    return await res.json();
  } catch (err) {
    if (attempt >= 5) throw err;
    await sleep(1000 * attempt);
    return getJSON(url, attempt + 1);
  }
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

interface RawTeam {
  tricode: string;
  commonName: string;
  fullName: string;
  conference: string;
  division: string;
}

async function main() {
  console.log("Fetching standings for team list…");
  const standings = await getJSON(`${API}/standings/now`);

  const teams: RawTeam[] = standings.standings.map((t: any) => ({
    tricode: t.teamAbbrev.default,
    commonName: t.teamCommonName?.default ?? t.teamName.default,
    fullName: t.teamName.default,
    conference: t.conferenceName,
    division: t.divisionName,
  }));
  console.log(`  ${teams.length} teams.`);

  const rawPlayers: any[] = [];
  const rawTeams: RawTeam[] = [];

  for (const team of teams) {
    // Sequential (not parallel) to avoid bursting the rate limiter.
    const roster = await getJSON(`${API}/roster/${team.tricode}/current`);
    const clubStats = await getJSON(
      `${API}/club-stats/${team.tricode}/now`,
    ).catch(() => ({ skaters: [], goalies: [] }));

    // Index stats by player id for quick merge.
    const statById = new Map<number, any>();
    for (const s of clubStats.skaters ?? []) statById.set(s.playerId, s);
    for (const g of clubStats.goalies ?? []) statById.set(g.playerId, g);

    const bios = [
      ...(roster.forwards ?? []),
      ...(roster.defensemen ?? []),
      ...(roster.goalies ?? []),
    ];

    for (const b of bios) {
      rawPlayers.push({
        id: b.id,
        firstName: b.firstName?.default ?? "",
        lastName: b.lastName?.default ?? "",
        positionCode: b.positionCode, // C/L/R/D/G
        shoots: b.shootsCatches, // L/R
        birthDate: b.birthDate,
        heightInInches: b.heightInInches,
        weightInPounds: b.weightInPounds,
        birthCountry: b.birthCountry,
        headshot: b.headshot,
        sweaterNumber: b.sweaterNumber,
        teamTricode: team.tricode,
        stats: statById.get(b.id) ?? null,
      });
    }

    rawTeams.push(team);
    process.stdout.write(
      `  ${team.tricode}: ${bios.length} players (${statById.size} w/ stats)\n`,
    );
    await sleep(600); // be polite to the API
  }

  mkdirSync(OUT_DIR, { recursive: true });
  const outPath = resolve(OUT_DIR, "league.raw.json");
  const snapshot = {
    fetchedAt: new Date().toISOString(),
    season: standings.standings[0]?.seasonId ?? null,
    teams: rawTeams,
    players: rawPlayers,
  };
  writeFileSync(outPath, JSON.stringify(snapshot, null, 2));
  console.log(
    `\nWrote ${rawPlayers.length} players across ${rawTeams.length} teams → ${outPath}`,
  );
}

main().catch((e) => {
  console.error("Fetch failed:", e);
  process.exit(1);
});
