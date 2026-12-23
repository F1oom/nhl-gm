/**
 * Every player's real career from his NHL player page: season-by-season
 * totals in every league (regular season and playoffs), draft details and NHL
 * awards. Raw pages are cached in .cache/careers-raw.json (re-runs only fetch
 * players not cached yet); the compact result is
 * src/data/generated/careers.json, which the app loads on demand.
 *
 * Seasons from the one the game plays (2026-27) on are left out: the game
 * plays that season itself.
 *
 * Run:  node --import tsx scripts/fetchCareers.ts
 */
import { readFileSync, writeFileSync, existsSync, mkdirSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, resolve } from "node:path";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const DIR = resolve(ROOT, "src/data/generated");
const CACHE = resolve(ROOT, ".cache/careers-raw.json");
import { withPast } from "./lib/pastPlayers.ts";
const FIRST_GAME_SEASON = 20262027;
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** A player's page; null if he has none; undefined if the API keeps refusing (a re-run retries him). */
async function landing(id: number): Promise<any | null | undefined> {
  for (let a = 1; a <= 7; a++) {
    try {
      const res = await fetch(`https://api-web.nhle.com/v1/player/${id}/landing`);
      if (res.ok) return res.json();
      if (res.status === 404) return null;
    } catch { /* network hiccup: retry */ }
    await sleep(4000 * a);
  }
  return undefined;
}

const league = JSON.parse(readFileSync(resolve(DIR, "league.json"), "utf8")) as { players: { id: number; name: string }[] };
league.players = withPast(league.players);
mkdirSync(dirname(CACHE), { recursive: true });
const raw: Record<string, any> = existsSync(CACHE) ? JSON.parse(readFileSync(CACHE, "utf8")) : {};
const todo = league.players.filter((p) => !(p.id in raw));
console.log(`${league.players.length} players, ${todo.length} to fetch`);
let done = 0;
let skipped = 0;
for (const p of todo) {
  const l = await landing(p.id);
  if (l === undefined) skipped++;
  else raw[p.id] = l ? { seasonTotals: l.seasonTotals ?? [], draftDetails: l.draftDetails ?? null, awards: l.awards ?? [] } : null;
  done++;
  if (done % 50 === 0) { writeFileSync(CACHE, JSON.stringify(raw)); console.log(`${done}/${todo.length}`); }
  await sleep(500);
}
if (skipped) console.log(`${skipped} players skipped after repeated refusals; run again to fetch them`);
writeFileSync(CACHE, JSON.stringify(raw));

// pro leagues, top junior and college, and major international events; youth hockey and minor tournaments are left out
const KEEP = new Set([
  "NHL", "AHL", "ECHL", "KHL", "SHL", "Liiga", "NL", "DEL", "Czechia", "Slovakia", "HockeyAllsvenskan", "Allsvenskan", "Mestis", "VHL", "Champions HL",
  "Sweden", "Finland", "Russia", "Swiss", "Germany", "CzRep", "Sweden-2", "Ligue Magnus", "ICEHL", "EBEL",
  "NLA", "NLB", "Czech", "Czechia2", "CzRep-2", "Finland-2", "Slovakia2", "Norway", "Denmark",
  "SuperElit", "Jr. A SM-liiga", "Swiss-Jr.", "Slovakia U20",
  "OHL", "WHL", "QMJHL", "USHL", "NCAA", "NTDP", "USDP", "Memorial Cup", "BCHL", "AJHL", "OJHL", "NAHL", "MHL",
  "J20 Nationell", "J20 SuperElit", "Swe-Jr.", "U20 SM-sarja", "U20 SM-liiga", "Fin-Jr.", "Russia-Jr.", "CzRep-Jr.", "Czechia U20",
  "WC", "WC-A", "WJC-20", "WJC-A", "WJC-18", "WJ18-A", "OG", "Olympics", "WCH", "WCup", "4 Nations", "Hlinka Gretzky Cup", "Ivan Hlinka Memorial", "WHC-17",
]);
const leagues: Record<string, number> = {};
const out: Record<string, unknown> = {};
for (const p of league.players) {
  const r = raw[p.id];
  if (!r) continue;
  const rows = (r.seasonTotals as any[])
    .filter((s) => s.season < FIRST_GAME_SEASON && (s.gamesPlayed ?? 0) > 0)
    .filter((s) => KEEP.has(s.leagueAbbrev))
    .map((s) => {
      leagues[s.leagueAbbrev] = (leagues[s.leagueAbbrev] ?? 0) + 1;
      const isG = s.wins != null || s.savePctg != null || s.goalsAgainstAvg != null;
      // [endYear, league, team, gameType, gp, g, a, p, pim, pm, w, l, otl, so, gaa, svp]
      return [Math.floor(s.season / 10000) + 1, s.leagueAbbrev, s.teamName?.default ?? "", s.gameTypeId, s.gamesPlayed ?? 0, s.goals ?? 0, s.assists ?? 0, s.points ?? 0, s.pim ?? 0,
        s.plusMinus ?? null, isG ? s.wins ?? 0 : null, isG ? s.losses ?? 0 : null, isG ? (s.otLosses ?? 0) + (s.ties ?? 0) : null, isG ? s.shutouts ?? 0 : null,
        isG ? s.goalsAgainstAvg ?? null : null, isG ? s.savePctg ?? null : null];
    });
  const d = r.draftDetails;
  out[p.id] = {
    rows,
    draft: d ? [d.year, d.teamAbbrev, d.round, d.pickInRound, d.overallPick] : null,
    awards: (r.awards ?? []).map((a: any) => [a.trophy?.default ?? "", (a.seasons ?? []).map((s: any) => Math.floor(s.seasonId / 10000) + 1)]),
  };
}
writeFileSync(resolve(DIR, "careers.json"), JSON.stringify({ through: Math.floor(FIRST_GAME_SEASON / 10000), players: out }));
// regular-season NHL games per season (all teams combined), for rookie eligibility: small enough to ship with the app
const nhlGp: Record<string, [number, number][]> = {};
for (const p of league.players) {
  const r = raw[p.id];
  if (!r) continue;
  const by: Record<number, number> = {};
  for (const s of r.seasonTotals as any[]) {
    if (s.leagueAbbrev !== "NHL" || s.gameTypeId !== 2 || s.season >= FIRST_GAME_SEASON) continue;
    const y = Math.floor(s.season / 10000) + 1;
    by[y] = (by[y] ?? 0) + (s.gamesPlayed ?? 0);
  }
  const rows = Object.entries(by).map(([y, g]) => [Number(y), g] as [number, number]);
  if (rows.length) nhlGp[p.id] = rows;
}
writeFileSync(resolve(DIR, "nhlgp.json"), JSON.stringify(nhlGp));
console.log(`\nwrote ${Object.keys(out).length} careers; leagues kept:`, Object.entries(leagues).sort((a, b) => b[1] - a[1]).map(([k, v]) => `${k} ${v}`).join(", "));
