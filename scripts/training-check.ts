/**
 * Training, headlessly: one offseason with development focuses set (what
 * happens to a young shooter and a declining veteran), how many young players
 * gain an extra point under hard vs normal vs light training, and injury
 * counts over a season by training load.
 *
 * Run:  node --import tsx scripts/training-check.ts
 */
import { readFileSync } from "node:fs";
import type { LeaguePlayer, LeagueTeam } from "../src/engine/roster.ts";
import { useGm } from "../src/ui/store.ts";
import { allPlayers } from "../src/ui/league.ts";
import { createSeason, simRegularSeason } from "../src/engine/season/season.ts";
import { minorsSet } from "../src/engine/minors.ts";
import { aiTacticsMap } from "../src/engine/aiCoach.ts";
import { intensityGrowth, type Intensity } from "../src/engine/training.ts";
import { Rng } from "../src/engine/sim/rng.ts";

let fails = 0;
const check = (ok: boolean, what: string) => { if (!ok) fails++; console.log(`  ${ok ? "ok  " : "FAIL"} ${what}`); };
const L = JSON.parse(readFileSync("src/data/generated/league.json", "utf8")) as { teams: LeagueTeam[]; players: LeaguePlayer[] };
const G = () => useGm.getState();
const pool = () => { const s = G(); return allPlayers({ rosters: s.rosters, playerMods: s.playerMods, prospects: s.prospects, contracts: s.contracts, retired: s.retired }); };
const sk = (p: LeaguePlayer) => p.skater as unknown as Record<string, number>;

G().setTeam("TOR");
const tor = pool().filter((p) => p.team === "TOR");
const kid = tor.filter((p) => p.pos !== "G" && (p.age ?? 27) <= 22 && (p.potential ?? 0) > p.overall).sort((a, b) => (b.potential ?? 0) - (a.potential ?? 0))[0];
const vet = tor.filter((p) => p.pos !== "G" && (p.age ?? 27) >= 33).sort((a, b) => b.overall - a.overall)[0];
G().setFocus(kid.id, "shooting");
G().setFocus(vet.id, "skating");
G().enterOffseason(L.teams.map((t) => t.tri));
const after = new Map(pool().map((p) => [p.id, p]));
const show = (p: LeaguePlayer, keys: string[]) => keys.map((k) => `${k} ${sk(p)[k]}->${sk(after.get(p.id)!)[k]}`).join(", ");
console.log(`${kid.name} (age ${kid.age}, shooting focus): overall ${kid.overall}->${after.get(kid.id)!.overall}; ${show(kid, ["shooting", "finishing", "speed", "passing"])}`);
console.log(`${vet.name} (age ${vet.age}, skating focus): overall ${vet.overall}->${after.get(vet.id)!.overall}; ${show(vet, ["speed", "acceleration", "shooting", "passing"])}`);
const d = (p: LeaguePlayer, k: string) => sk(after.get(p.id)!)[k] - sk(p)[k];
check(d(kid, "shooting") >= d(kid, "speed") && d(kid, "shooting") > 0, "a young player's focus area grows the most");
check(d(vet, "speed") >= d(vet, "shooting"), "a veteran's focus area holds up best");

// extra growth by intensity, over the league's young players with room to grow
const young = L.players.filter((p) => (p.age ?? 27) <= 25 && (p.potential ?? p.overall) > p.overall + 1);
const vets = L.players.filter((p) => (p.age ?? 27) >= 31);
const growth: Record<string, { gain: number; wear: number }> = {};
for (const i of ["light", "normal", "hard"] as Intensity[]) {
  const rng = new Rng(42);
  const gain = young.reduce((s, p) => s + intensityGrowth(i, 1, p.age ?? 27, (p.potential ?? p.overall) - p.overall, rng) - 1, 0);
  const wear = vets.reduce((s, p) => s + intensityGrowth(i, -1, p.age ?? 27, 0, rng) + 1, 0);
  console.log(`${i.padEnd(6)} young players: ${gain >= 0 ? "+" : ""}${gain} rating points across ${young.length}; veterans: ${wear >= 0 ? "+" : ""}${wear} across ${vets.length}`);
  growth[i] = { gain, wear };
}

// injuries over a season by training load (Toronto's load changes, everyone else normal)
const minors = minorsSet(L.players, {}, null);
const tactics = aiTacticsMap(L.players, minors, null);
const inj: Record<string, number> = {};
for (const [label, risk] of [["light", 0.8], ["normal", 1], ["hard", 1.3]] as const) {
  let n = 0;
  for (let k = 0; k < 4; k++) {
    const s = createSeason(L.players, L.teams, 2026, 700 + k, { minors, tactics, injuryRisk: { TOR: risk } });
    simRegularSeason(s);
    n += (s.injuryLog ?? []).filter((i) => i.team === "TOR").length;
  }
  console.log(`${label.padEnd(6)} Toronto injuries per season: ${(n / 4).toFixed(1)}`);
  inj[label] = n / 4;
}
check(growth.hard.gain > 0 && growth.light.gain < 0 && growth.normal.gain === 0, "hard training adds growth for the young, light training costs some");
check(growth.hard.wear < 0 && growth.light.wear > 0, "hard training wears veterans down, light training spares them");
check(inj.hard > inj.light, "harder training, more injuries");
console.log(fails ? `\n${fails} check(s) failed` : "\nall checks passed");
