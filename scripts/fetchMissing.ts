/**
 * The NHL's "current roster" endpoint leaves out some players who belong on a
 * team's NHL roster: mostly the injured (IR / LTIR) and a few recent call-ups.
 * This finds every NHL-level player CapWages lists that the roster pull lacks,
 * looks up his NHL id, and pulls his bio and most recent NHL season's stats
 * (this season if he's played, else last season), in the same shape as
 * league.raw.json. Writes src/data/generated/extra.raw.json.
 *
 * Run:  node --import tsx scripts/fetchMissing.ts
 */
import { readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, resolve } from "node:path";
import { CapIndex, normName, isoBorn, type CapRec } from "./lib/capMatch.ts";

const DIR = resolve(dirname(fileURLToPath(import.meta.url)), "../src/data/generated");
const raw = JSON.parse(readFileSync(resolve(DIR, "league.raw.json"), "utf8"));
const cap = JSON.parse(readFileSync(resolve(DIR, "contracts.raw.json"), "utf8")) as { players: CapRec[] };
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const NHL_LEVEL = new Set(["NHL", "IR", "LTIR", "SEIR", "SOIR", "Inactive"]); // Inactive: suspended NHL players

async function getJSON(url: string): Promise<any> {
  for (let a = 1; a <= 5; a++) {
    const res = await fetch(url);
    if (res.ok) return res.json();
    await sleep(1500 * a);
  }
  throw new Error(`failed: ${url}`);
}

const idx = new CapIndex(cap.players);
for (const p of raw.players) { const c = idx.find(p.firstName, p.lastName, p.birthDate, p.teamTricode); if (c) idx.used.add(c); }
const missing = cap.players.filter((c) => !idx.used.has(c) && NHL_LEVEL.has(c.status));
const have = new Set(raw.players.map((p: any) => p.id));

const secs = (s: string | undefined) => { if (!s) return 0; const [m, x] = s.split(":").map(Number); return (m || 0) * 60 + (x || 0); };

function statsFrom(landing: any, isGoalie: boolean): any {
  const nhl = (landing.seasonTotals ?? []).filter((s: any) => s.leagueAbbrev === "NHL" && s.gameTypeId === 2);
  // this season if he has a real sample, otherwise his last NHL season (merging same-season stints)
  const bySeason = new Map<number, any[]>();
  for (const s of nhl) (bySeason.get(s.season) ?? bySeason.set(s.season, []).get(s.season)!).push(s);
  const seasons = [...bySeason.keys()].sort((a, b) => b - a);
  const gp = (season: number) => bySeason.get(season)!.reduce((n, s) => n + (s.gamesPlayed ?? 0), 0);
  const pick = seasons.find((s) => s === 20262027 && gp(s) >= 5) ?? seasons.find((s) => s !== 20262027 && gp(s) > 0) ?? seasons[0];
  if (pick == null) return null;
  const rows = bySeason.get(pick)!;
  const sum = (k: string) => rows.reduce((n, s) => n + (s[k] ?? 0), 0);
  const games = sum("gamesPlayed");
  if (isGoalie) {
    const sa = sum("shotsAgainst"), ga = sum("goalsAgainst");
    return { gamesPlayed: games, gamesStarted: sum("gamesStarted"), wins: sum("wins"), losses: sum("losses"), overtimeLosses: sum("otLosses"),
      goalsAgainstAverage: rows[0].goalsAgainstAvg ?? 0, savePercentage: sa ? (sa - ga) / sa : rows[0].savePctg ?? 0, shotsAgainst: sa, saves: sa - ga,
      goalsAgainst: ga, shutouts: sum("shutouts"), timeOnIce: rows.reduce((n, s) => n + secs(s.timeOnIce), 0), statsSeason: pick };
  }
  const shots = sum("shots");
  const toi = rows.reduce((n, s) => n + secs(s.avgToi) * (s.gamesPlayed ?? 0), 0) / Math.max(1, games);
  return { gamesPlayed: games, goals: sum("goals"), assists: sum("assists"), points: sum("points"), plusMinus: sum("plusMinus"), penaltyMinutes: sum("pim"),
    powerPlayGoals: sum("powerPlayGoals"), shorthandedGoals: sum("shorthandedGoals"), gameWinningGoals: sum("gameWinningGoals"), overtimeGoals: sum("otGoals"),
    shots, shootingPctg: shots ? sum("goals") / shots : 0, avgTimeOnIcePerGame: toi, avgShiftsPerGame: 20, faceoffWinPctg: rows[0].faceoffWinningPctg ?? 0, statsSeason: pick };
}

const out: any[] = [];
const notFound: string[] = [];
for (const c of missing) {
  const res = await getJSON(`https://search.d3.nhle.com/api/v1/search/player?culture=en-us&limit=20&q=${encodeURIComponent(c.name)}`);
  let cands = (res as any[]).filter((r) => normName(r.name) === normName(c.name));
  if (!cands.length) {
    // different first-name spelling (e.g. Niklas / Nikke): search the last name, same team; birth date confirms below
    const byLast = await getJSON(`https://search.d3.nhle.com/api/v1/search/player?culture=en-us&limit=20&q=${encodeURIComponent(c.last)}`);
    cands = (byLast as any[]).filter((r) => normName(r.name).endsWith(normName(c.last)) && (r.teamAbbrev === c.team || r.lastTeamAbbrev === c.team));
  }
  let found: any = null;
  for (const r of cands.sort((a, b) => Number(b.teamAbbrev === c.team) - Number(a.teamAbbrev === c.team))) {
    const land = await getJSON(`https://api-web.nhle.com/v1/player/${r.playerId}/landing`);
    await sleep(250);
    if (!isoBorn(c.born) || land.birthDate === isoBorn(c.born)) { found = land; break; }
  }
  if (!found) { notFound.push(`${c.name} (${c.team})`); continue; }
  if (have.has(found.playerId)) continue;
  const isG = found.position === "G";
  out.push({
    id: found.playerId, firstName: found.firstName?.default ?? c.first, lastName: found.lastName?.default ?? c.last,
    positionCode: found.position, shoots: found.shootsCatches, birthDate: found.birthDate, heightInInches: found.heightInInches,
    weightInPounds: found.weightInPounds, birthCountry: found.birthCountry, headshot: found.headshot, sweaterNumber: found.sweaterNumber ?? c.sweater,
    teamTricode: c.team, stats: statsFrom(found, isG), capStatus: c.status,
  });
  console.log(`  ${c.name} (${c.team}, ${c.status}) -> id ${found.playerId}, stats from ${out[out.length - 1].stats?.statsSeason ?? "none"}`);
  await sleep(300);
}
writeFileSync(resolve(DIR, "extra.raw.json"), JSON.stringify({ fetchedAt: new Date().toISOString(), players: out }, null, 1));
console.log(`wrote ${out.length} players; not found: ${notFound.length ? notFound.join(", ") : "none"}`);
