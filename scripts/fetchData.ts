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

/** A player's season so far, his clubs together: the club pages only count his games with that club. */
function together(rows: any[]): any | null {
  if (rows.length < 2) return rows[0] ?? null;
  const games = rows.reduce((n, r) => n + (r.gamesPlayed ?? 0), 0);
  const sum = (k: string) => rows.reduce((n, r) => n + (r[k] ?? 0), 0);
  const perGame = (k: string) => (games ? rows.reduce((n, r) => n + (r[k] ?? 0) * (r.gamesPlayed ?? 0), 0) / games : 0);
  const out: any = { ...rows[0] };
  const RATES = new Set(["shootingPctg", "avgTimeOnIcePerGame", "avgShiftsPerGame", "faceoffWinPctg", "goalsAgainstAverage", "savePercentage"]);
  for (const k of Object.keys(out)) if (typeof out[k] === "number" && k !== "playerId") out[k] = RATES.has(k) ? perGame(k) : sum(k);
  if (out.shots) out.shootingPctg = out.goals / out.shots;
  if (out.shotsAgainst) out.savePercentage = out.saves / out.shotsAgainst;
  if (out.timeOnIce && out.goalsAgainst != null) out.goalsAgainstAverage = (out.goalsAgainst * 3600) / out.timeOnIce;
  return out;
}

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
  const statsById = new Map<number, any[]>(); // a row for each club he's played for this season
  const rawTeams: RawTeam[] = [];

  for (const team of teams) {
    // Sequential (not parallel) to avoid bursting the rate limiter.
    const roster = await getJSON(`${API}/roster/${team.tricode}/current`);
    const clubStats = await getJSON(
      `${API}/club-stats/${team.tricode}/now`,
    ).catch(() => ({ skaters: [], goalies: [] }));

    const lines = [...(clubStats.skaters ?? []), ...(clubStats.goalies ?? [])];
    for (const s of lines) statsById.set(s.playerId, [...(statsById.get(s.playerId) ?? []), s]);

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
        stats: null,
      });
    }

    rawTeams.push(team);
    process.stdout.write(
      `  ${team.tricode}: ${bios.length} players (${lines.length} w/ stats)\n`,
    );
    await sleep(600); // be polite to the API
  }

  for (const p of rawPlayers) p.stats = together(statsById.get(p.id) ?? []);
  console.log(`${rawPlayers.filter((p) => (statsById.get(p.id) ?? []).length > 1).length} have played for more than one club this season`);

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
