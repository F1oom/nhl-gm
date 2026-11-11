/**
 * Real franchise history for all 32 clubs, from the NHL's public APIs:
 * every regular season since 1917-18 (record, points, goals) under whatever
 * name the franchise played as, plus how far it went in each year's playoffs
 * (from that year's playoff bracket). Stops before the season the game plays
 * (DATA_SEASON). Writes src/data/generated/history.json (committed; the app
 * loads it on demand).
 *
 * Run:  node --import tsx scripts/fetchHistory.ts
 */
import { readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, resolve } from "node:path";

const DIR = resolve(dirname(fileURLToPath(import.meta.url)), "../src/data/generated");
const FIRST_GAME_SEASON = 20262027; // the season the game simulates: history stops before it
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
async function getJSON(url: string): Promise<any> {
  for (let a = 1; a <= 6; a++) {
    const res = await fetch(url);
    if (res.ok) return res.json();
    if (res.status === 404) return null;
    await sleep(3000 * a);
  }
  throw new Error(`failed: ${url}`);
}

const league = JSON.parse(readFileSync(resolve(DIR, "league.json"), "utf8")) as { teams: { tri: string; name: string }[] };
const teams = (await getJSON("https://api.nhle.com/stats/rest/en/team")).data as { id: number; franchiseId: number | null; fullName: string; triCode: string }[];
// The API files the original Winnipeg Jets (1979-96) under today's Jets franchise; they became the
// Coyotes (franchise 28). Today's Jets began as the Atlanta Thrashers in 1999.
const FRANCHISE_FIX: Record<number, number> = { 33: 28 };
for (const t of teams) if (FRANCHISE_FIX[t.id] != null) t.franchiseId = FRANCHISE_FIX[t.id];
const teamById = new Map(teams.map((t) => [t.id, t]));
/** Years with no Stanley Cup champion: 1919 (Final cancelled, flu pandemic); 2005 had no season. */
const NO_CUP: Record<number, string> = { 1919: "Stanley Cup Final cancelled (flu pandemic)" };

// today's clubs -> franchise ids (by tricode, then by name)
const franchiseOf: Record<string, number> = {};
for (const c of league.teams) {
  const t = teams.find((x) => x.triCode === c.tri && x.franchiseId != null && x.fullName === c.name) ?? teams.find((x) => x.triCode === c.tri && x.franchiseId != null);
  if (!t?.franchiseId) throw new Error(`no franchise for ${c.tri}`);
  franchiseOf[c.tri] = t.franchiseId;
}
const triOfFranchise = new Map(Object.entries(franchiseOf).map(([tri, f]) => [f, tri]));

// every regular season, every team
const reg = (await getJSON("https://api.nhle.com/stats/rest/en/team/summary?isAggregate=false&isGame=false&limit=-1&cayenneExp=gameTypeId=2")).data as any[];

export interface HistSeason {
  y: number; // season's end year (2024 = 2023-24)
  name: string; // what the franchise was called
  gp: number; w: number; l: number; t: number; otl: number; pts: number; gf: number; ga: number;
  po?: string; // playoff finish: "Won the Stanley Cup", "Lost in the Stanley Cup Final", "Lost in the 2nd Round", ...
  cup?: boolean;
  rounds?: number; // series won
}
const out: Record<string, HistSeason[]> = {};
for (const r of reg) {
  if (r.seasonId >= FIRST_GAME_SEASON) continue;
  const team = teamById.get(r.teamId);
  const tri = team?.franchiseId != null ? triOfFranchise.get(team.franchiseId) : undefined;
  if (!tri) continue; // defunct franchise
  (out[tri] ??= []).push({
    y: r.seasonId % 10000, name: r.teamFullName, gp: r.gamesPlayed, w: r.wins, l: r.losses, t: r.ties ?? 0, otl: r.otLosses ?? 0,
    pts: r.points, gf: r.goalsFor, ga: r.goalsAgainst,
  });
}

// playoffs: each season's bracket
const champions: Record<number, string> = {}; // end year -> champion (club tri, or the name of a defunct/non-NHL team)
const lastYear = Math.floor(FIRST_GAME_SEASON / 10000);
for (let year = 1918; year <= lastYear; year++) {
  const b = await getJSON(`https://api-web.nhle.com/v1/playoff-bracket/${year}`);
  await sleep(250);
  const series = (b?.series ?? []).filter((s: any) => s.winningTeamId);
  if (!series.length) continue;
  const finalRound = Math.max(...series.map((s: any) => s.playoffRound ?? 0));
  const triOf = (id: number) => { const t = teamById.get(id); return t?.franchiseId != null ? triOfFranchise.get(t.franchiseId) : undefined; };
  const nameOf = (id: number) => {
    if (teamById.get(id)) return teamById.get(id)!.fullName;
    for (const s of series) for (const side of [s.topSeedTeam, s.bottomSeedTeam]) if (side?.id === id) return side.name?.default ?? side.commonName?.default ?? side.abbrev ?? "";
    return "";
  };
  for (const s of series) {
    const w = triOf(s.winningTeamId), l = triOf(s.losingTeamId);
    const isFinal = s.playoffRound === finalRound;
    if (isFinal && !NO_CUP[year]) champions[year] = w ?? nameOf(s.winningTeamId);
    for (const [tri, won] of [[w, true], [l, false]] as const) {
      if (!tri) continue;
      const season = out[tri]?.find((x) => x.y === year);
      if (!season) continue;
      if (won) {
        season.rounds = (season.rounds ?? 0) + 1;
        if (isFinal) { if (NO_CUP[year]) season.po = NO_CUP[year]; else { season.cup = true; season.po = "Won the Stanley Cup"; } }
      } else {
        season.po = `Lost in the ${isFinal ? "Stanley Cup Final" : s.seriesTitle ?? `round ${s.playoffRound}`}`;
      }
    }
  }
  process.stdout.write(`${year} `);
}

for (const tri in out) out[tri].sort((a, b) => a.y - b.y);
writeFileSync(resolve(DIR, "history.json"), JSON.stringify({ fetchedAt: new Date().toISOString(), throughSeason: lastYear, champions, clubs: out }));
const total = Object.values(out).reduce((n, s) => n + s.length, 0);
console.log(`\nwrote ${total} seasons for ${Object.keys(out).length} clubs; ${Object.keys(champions).length} champions`);
