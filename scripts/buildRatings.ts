/**
 * Matches EA NHL 27 ratings to our real NHL roster, runs the fusion rating
 * engine over all ~795 players, reports coverage, and prints a showcase.
 *
 * Run:  node --import tsx scripts/buildRatings.ts
 */
import { readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, resolve } from "node:path";
import { ratePlayer, buildStatContext, normalizeName, ageFrom } from "../src/engine/ratings.ts";
import { generateContract } from "../src/engine/contracts.ts";
import { existsSync } from "node:fs";
import { CapIndex, type CapRec } from "./lib/capMatch.ts";

const DIR = resolve(dirname(fileURLToPath(import.meta.url)), "../src/data/generated");
const nhl = JSON.parse(readFileSync(resolve(DIR, "league.raw.json"), "utf8"));

// the clubs keep the order the game already has (the pull lists them by today's standings): schedules and
// every seeded draw go by it
if (existsSync(resolve(DIR, "league.json"))) {
  const order: string[] = JSON.parse(readFileSync(resolve(DIR, "league.json"), "utf8")).teams.map((t: any) => t.tri);
  nhl.teams.sort((a: any, b: any) => order.indexOf(a.tricode) - order.indexOf(b.tricode));
}

// --- who's in the league: today's NHL rosters, plus NHL-level players the roster
// endpoint leaves out (injured, recent call-ups: scripts/fetchMissing.ts), plus
// players from the previous snapshot who've since gone to their club's minors.
// Teams and contracts come from CapWages (scripts/fetchContracts.ts).
const capData = JSON.parse(readFileSync(resolve(DIR, "contracts.raw.json"), "utf8")) as { players: CapRec[] };
const capIdx = new CapIndex(capData.players);
const extra = existsSync(resolve(DIR, "extra.raw.json")) ? JSON.parse(readFileSync(resolve(DIR, "extra.raw.json"), "utf8")).players : [];
const prevPath = resolve(DIR, "../../../.cache/league.prev.raw.json");
const prevPlayers: any[] = existsSync(prevPath) ? JSON.parse(readFileSync(prevPath, "utf8")).players : [];
{
  const ids = new Set(nhl.players.map((p: any) => p.id));
  for (const p of extra) if (!ids.has(p.id)) { nhl.players.push(p); ids.add(p.id); }
  let kept = 0;
  for (const p of prevPlayers) {
    if (ids.has(p.id)) continue;
    const c = capIdx.find(p.firstName, p.lastName, p.birthDate, p.teamTricode);
    if (!c) continue; // no longer under contract anywhere we know of
    nhl.players.push({ ...p, teamTricode: c.team }); ids.add(p.id); kept++;
  }
  // every player: team, contract and roster status from his CapWages record
  let withContract = 0;
  for (const p of nhl.players) {
    const c = capIdx.find(p.firstName, p.lastName, p.birthDate, p.teamTricode);
    if (!c) continue;
    capIdx.used.add(c);
    p.teamTricode = c.team;
    p.cap = c;
    withContract++;
  }
  console.log(`League: ${nhl.players.length} players (${extra.length} added from CapWages NHL lists, ${kept} kept from the earlier snapshot in their club's minors); ${withContract} with real contracts.`);
}
const ea = JSON.parse(readFileSync(resolve(DIR, "ea.raw.json"), "utf8"));
const ASOF = new Date("2026-11-07");

// --- build EA index by normalized name (with team/position disambiguation) ---
const norm = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/[^a-z]/g, "");
const eaByName = new Map<string, any[]>();
for (const p of ea.players) {
  const key = normalizeName(p.firstName, p.lastName);
  (eaByName.get(key) ?? eaByName.set(key, []).get(key)!).push(p);
}
const posGroup = (c: string) => (c === "G" ? "G" : c === "D" ? "D" : "F");
const eaPosGroup = (label: string) => (label === "G" || label === "Goalie" ? "G" : /D/.test(label) ? "D" : "F");

function matchEa(nhlP: any): any | null {
  const cands = eaByName.get(normalizeName(nhlP.firstName, nhlP.lastName));
  if (!cands || !cands.length) return null;
  if (cands.length === 1) return cands[0];
  // disambiguate by team, then position group
  const team = norm(nhl.teams.find((t: any) => t.tricode === nhlP.teamTricode)?.fullName ?? "");
  const byTeam = cands.filter((c) => norm(c.teamLabel ?? "") === team);
  if (byTeam.length === 1) return byTeam[0];
  const pool = byTeam.length ? byTeam : cands;
  return pool.find((c) => eaPosGroup(c.position) === posGroup(nhlP.positionCode)) ?? pool[0];
}

// --- rate everyone ---------------------------------------------------------
// goalies: their last three NHL regular seasons (shots estimated from GAA and save %), for a steadier rating
{
  const careers = JSON.parse(readFileSync(resolve(DIR, "careers.json"), "utf8")) as { through: number; players: Record<string, { rows: any[][] }> };
  for (const p of nhl.players) {
    if (p.positionCode !== "G") continue;
    const rows = (careers.players[p.id]?.rows ?? []).filter((r) => r[1] === "NHL" && r[3] === 2 && r[0] > careers.through - 3 && r[14] != null && r[15] != null && r[15] < 1);
    const byYear = new Map<number, { saves: number; shots: number; gp: number }>();
    for (const r of rows) { const ga = r[14] * r[4] * 0.95, shots = ga / (1 - r[15]); const y = byYear.get(r[0]) ?? { saves: 0, shots: 0, gp: 0 }; y.shots += shots; y.saves += shots - ga; y.gp += r[4]; byYear.set(r[0], y); }
    p.goalieHistory = [...byYear.entries()].sort((a, b) => b[0] - a[0]).map(([, v]) => v);
  }
  // skaters: games and points in their last three NHL regular seasons (a traded player's clubs summed)
  for (const p of nhl.players) {
    if (p.positionCode === "G") continue;
    const byYear = new Map<number, { gp: number; pts: number }>();
    for (const r of careers.players[p.id]?.rows ?? []) {
      if (r[1] !== "NHL" || r[3] !== 2 || r[0] <= careers.through - 3) continue;
      const y = byYear.get(r[0]) ?? { gp: 0, pts: 0 }; y.gp += r[4] ?? 0; y.pts += r[7] ?? 0; byYear.set(r[0], y);
    }
    p.skaterHistory = [...byYear.entries()].sort((a, b) => b[0] - a[0]).map(([, v]) => v);
  }
}
const ctx = buildStatContext(nhl.players);
const rated = nhl.players.map((p: any) => {
  const eaMatch = matchEa(p);
  const r = ratePlayer(p, eaMatch, ctx, ASOF);
  return { nhl: p, r };
});

const matched = rated.filter((x: any) => x.r.source === "ea+stats").length;
console.log(`Coverage: ${matched}/${rated.length} NHL players matched to EA (${(100 * matched / rated.length).toFixed(0)}%); ${rated.length - matched} on stat-only fallback.\n`);

// --- showcase --------------------------------------------------------------
function show(last: string, tri?: string) {
  const x = rated.find((y: any) => y.nhl.lastName === last && (!tri || y.nhl.teamTricode === tri));
  if (!x) return console.log(`${last} — not found`);
  const { nhl: p, r } = x;
  const age = ageFrom(p.birthDate, ASOF).toFixed(0);
  const head = `${p.firstName} ${p.lastName} (${p.teamTricode} ${p.positionCode}, age ${age}) — ${r.source}`;
  const line =
    `  OVR ${r.overall}` +
    (r.eaOverall !== null ? ` (EA ${r.eaOverall}, form ${r.formAdjustment >= 0 ? "+" : ""}${r.formAdjustment})` : ` (stat-derived)`) +
    `  | POT ${r.potential}  | consistency ${r.hidden.consistency} durability ${r.hidden.durability}`;
  console.log(head);
  console.log(line);
  if (r.skater) {
    const s = r.skater;
    console.log(`    spd ${s.speed} acc ${s.acceleration} agi ${s.agility} | shot ${s.shooting} fin ${s.finishing} pass ${s.passing} puck ${s.puckHandling} | offIQ ${s.offensiveIQ} defIQ ${s.defensiveIQ} chk ${s.checking} | str ${s.strength} FO ${s.faceoffs}`);
  } else if (r.goalie) {
    const g = r.goalie;
    console.log(`    reflex ${g.reflexes} pos ${g.positioning} glove ${g.glove} blocker ${g.blocker} rebound ${g.reboundControl} lowShot ${g.lowShots} compose ${g.composure}`);
  }
  console.log("");
}

console.log("=== EA-anchored stars ===");
show("McDavid", "EDM");
show("Matthews", "TOR");
show("Makar", "COL");
show("Nylander", "TOR");
show("Vasilevskiy", "TBL");
console.log("=== Depth / stat-only fallback ===");
// find a couple stats-only players to illustrate the fallback
const depth = rated.filter((x: any) => x.r.source === "stats-only" && x.nhl.positionCode !== "G").sort((a: any, b: any) => b.r.overall - a.r.overall);
show(depth[Math.floor(depth.length / 2)]?.nhl.lastName, depth[Math.floor(depth.length / 2)]?.nhl.teamTricode);
show(depth[depth.length - 3]?.nhl.lastName, depth[depth.length - 3]?.nhl.teamTricode);

// --- write rated league ----------------------------------------------------
const out = rated.map((x: any) => ({
  id: x.nhl.id, name: `${x.nhl.firstName} ${x.nhl.lastName}`, team: x.nhl.teamTricode,
  pos: x.nhl.positionCode, ...x.r,
}));
writeFileSync(resolve(DIR, "rated.json"), JSON.stringify(out, null, 1));
console.log(`Wrote ${out.length} rated players → src/data/generated/rated.json`);

// --- compact, browser-ready bundle the app imports directly ----------------
/** A real contract from CapWages, in the game's shape. */
function realContract(c: CapRec, age: number) {
  const expiryStatus = c.expiry ?? (age >= 27 ? "UFA" : "RFA");
  // a different cap hit next season is an extension he's signed (beta review B-55): this deal ends this season, then that one runs
  if (c.nextCapHit && c.years > 1) {
    return { capHit: c.capHit, yearsTotal: 1, yearsRemaining: 1, clause: c.clause, entryLevel: c.entryLevel, expiryStatus: c.entryLevel ? "RFA" : expiryStatus,
      extension: { capHit: c.nextCapHit, years: Math.min(8, c.years - 1), clause: c.clause, expiryStatus } };
  }
  return {
    capHit: c.capHit,
    yearsTotal: c.years,
    yearsRemaining: c.years,
    clause: c.clause,
    entryLevel: c.entryLevel,
    expiryStatus,
  };
}
/** Who starts the season hurt: injured reserve, or long-term injured reserve (cap relief). */
function injuryOf(c: CapRec | undefined): "IR" | "LTIR" | "OUT" | null {
  if (!c) return null;
  if (c.status === "SEIR") return "OUT"; // season-ending
  if (c.status === "LTIR") return "LTIR";
  if (c.status === "IR" || c.status === "SOIR") return "IR";
  return null;
}
const normPos = (p: string) => (p === "L" ? "LW" : p === "R" ? "RW" : p);
// where the NHL's listing is wrong for how he plays (Palmieri is a right wing the roster lists at centre)
const POSITION_FIX: Record<number, string> = { 8475151: "RW" };
const leagueBundle = {
  teams: nhl.teams.map((t: any) => ({
    tri: t.tricode, name: t.fullName, short: t.commonName,
    conference: t.conference, division: t.division,
  })),
  players: rated.map((x: any) => {
    const age = ageFrom(x.nhl.birthDate, ASOF);
    return {
      id: x.nhl.id, name: `${x.nhl.firstName} ${x.nhl.lastName}`, team: x.nhl.teamTricode,
      pos: POSITION_FIX[x.nhl.id] ?? normPos(x.nhl.positionCode), shoots: x.nhl.shoots, jersey: x.nhl.sweaterNumber ?? null,
      birthDate: x.nhl.birthDate, age: Math.floor(age),
      overall: x.r.overall, potential: x.r.potential, source: x.r.source,
      contract: x.nhl.cap ? realContract(x.nhl.cap, age) : generateContract(x.nhl.id, x.r.overall, age),
      ...(injuryOf(x.nhl.cap) ? { injury: injuryOf(x.nhl.cap) } : {}),
      ...(["Minor", "Loan", "Junior"].includes(x.nhl.cap?.status) ? { startsInMinors: true } : {}),
      ...(x.nhl.cap?.letter ? { letter: x.nhl.cap.letter, letterTeam: x.nhl.teamTricode } : {}),
      skater: x.r.skater ?? null, goalie: x.r.goalie ?? null,
    };
  }),
};
writeFileSync(resolve(DIR, "league.json"), JSON.stringify(leagueBundle));
console.log(`Wrote app bundle (${leagueBundle.teams.length} teams, ${leagueBundle.players.length} players) → src/data/generated/league.json`);

// distribution sanity
const ovrs = out.map((p: any) => p.overall).sort((a: number, b: number) => b - a);
console.log(`OVR spread: max ${ovrs[0]}, 90th ${ovrs[Math.floor(ovrs.length * 0.1)]}, median ${ovrs[Math.floor(ovrs.length / 2)]}, min ${ovrs[ovrs.length - 1]}`);
