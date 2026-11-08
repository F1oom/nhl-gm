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

const DIR = resolve(dirname(fileURLToPath(import.meta.url)), "../src/data/generated");
const nhl = JSON.parse(readFileSync(resolve(DIR, "league.raw.json"), "utf8"));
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
const normPos = (p: string) => (p === "L" ? "LW" : p === "R" ? "RW" : p);
const leagueBundle = {
  teams: nhl.teams.map((t: any) => ({
    tri: t.tricode, name: t.fullName, short: t.commonName,
    conference: t.conference, division: t.division,
  })),
  players: rated.map((x: any) => {
    const age = ageFrom(x.nhl.birthDate, ASOF);
    return {
      id: x.nhl.id, name: `${x.nhl.firstName} ${x.nhl.lastName}`, team: x.nhl.teamTricode,
      pos: normPos(x.nhl.positionCode), shoots: x.nhl.shoots, jersey: x.nhl.sweaterNumber ?? null,
      birthDate: x.nhl.birthDate, age: Math.floor(age),
      overall: x.r.overall, potential: x.r.potential, source: x.r.source,
      contract: generateContract(x.nhl.id, x.r.overall, age),
      skater: x.r.skater ?? null, goalie: x.r.goalie ?? null,
    };
  }),
};
writeFileSync(resolve(DIR, "league.json"), JSON.stringify(leagueBundle));
console.log(`Wrote app bundle (${leagueBundle.teams.length} teams, ${leagueBundle.players.length} players) → src/data/generated/league.json`);

// distribution sanity
const ovrs = out.map((p: any) => p.overall).sort((a: number, b: number) => b - a);
console.log(`OVR spread: max ${ovrs[0]}, 90th ${ovrs[Math.floor(ovrs.length * 0.1)]}, median ${ovrs[Math.floor(ovrs.length / 2)]}, min ${ovrs[ovrs.length - 1]}`);
