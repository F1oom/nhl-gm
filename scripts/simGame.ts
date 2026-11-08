/**
 * Demo + calibration harness for the match engine.
 *  1. Sims one TOR–BOS game and prints the box score + goal/penalty play-by-play.
 *  2. Runs a 1000-game Monte Carlo and checks the output against NHL averages.
 *
 * Run:  node --import tsx scripts/simGame.ts
 */
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, resolve } from "node:path";
import { buildAutoLineup, type RosterPlayer } from "../src/engine/lineup.ts";
import { makeSimTeam, simulateGame, type SimRosterPlayer } from "../src/engine/sim/engine.ts";
import type { SimResult, GameEvent } from "../src/engine/sim/events.ts";

const DIR = resolve(dirname(fileURLToPath(import.meta.url)), "../src/data/generated");
const rated = JSON.parse(readFileSync(resolve(DIR, "rated.json"), "utf8"));
const nhl = JSON.parse(readFileSync(resolve(DIR, "league.raw.json"), "utf8"));
const shootsById = new Map<number, string>(nhl.players.map((p: any) => [p.id, p.shoots]));
const teamName = (tri: string) => nhl.teams.find((t: any) => t.tricode === tri)?.fullName ?? tri;

// NHL's API codes wingers as "L"/"R"; our Position type uses "LW"/"RW".
const normPos = (p: string) => (p === "L" ? "LW" : p === "R" ? "RW" : p);

function buildTeam(tri: string, seedName: string) {
  const roster: SimRosterPlayer[] = rated
    .filter((p: any) => p.team === tri)
    .map((p: any) => ({ id: p.id, name: p.name, pos: normPos(p.pos) as any, shoots: shootsById.get(p.id) as any, skater: p.skater, goalie: p.goalie }));
  const overallById = new Map<number, number>(rated.map((r: any) => [r.id, r.overall]));
  const forLineup: RosterPlayer[] = roster.map((p) => ({ id: p.id, pos: p.pos, overall: overallById.get(p.id) ?? 50, shoots: p.shoots, skater: p.skater, goalie: p.goalie }));
  return makeSimTeam(tri, seedName, roster, buildAutoLineup(forLineup));
}

const fmt = (clock: number, period: number) => {
  const local = period <= 3 ? clock - (period - 1) * 1200 : clock - 3600;
  const m = Math.floor(local / 60), s = Math.floor(local % 60);
  return `${period <= 3 ? "P" + period : "OT"} ${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`;
};
const nameOf = (res: SimResult, id: number) => {
  for (const b of [res.home, res.away]) {
    const sk = b.skaters.find((x) => x.id === id); if (sk) return sk.name;
    const g = b.goalies.find((x) => x.id === id); if (g) return g.name;
  }
  return "#" + id;
};

// ---------- 1. one detailed game ----------
const home = buildTeam("TOR", teamName("TOR"));
const away = buildTeam("BOS", teamName("BOS"));
const res = simulateGame(home, away, 42);

console.log(`\n=== ${away.name} @ ${home.name} ===`);
console.log(`FINAL: ${away.name} ${res.final.away} — ${res.final.home} ${home.name}  (${res.endedIn})`);
console.log("By period:", res.periods.map((p) => `${p.away}-${p.home}`).join("  "));
console.log(`Shots: ${res.away.shots}–${res.home.shots} | PP: ${res.away.powerPlayGoals}/${res.away.powerPlays}–${res.home.powerPlayGoals}/${res.home.powerPlays}\n`);

console.log("Scoring & penalties:");
for (const e of res.events as GameEvent[]) {
  if (e.type === "goal") {
    const team = e.team === home.id ? home.name : away.name;
    const a = e.assists.map((id) => nameOf(res, id)).join(", ");
    console.log(`  ${fmt(e.clock, e.period)}  🚨 ${team}: ${nameOf(res, e.scorer)}${a ? " (" + a + ")" : " (unassisted)"}${e.strength !== "EV" ? " [" + e.strength + "]" : ""}`);
  } else if (e.type === "penalty") {
    const team = e.team === home.id ? home.name : away.name;
    console.log(`  ${fmt(e.clock, e.period)}  ⛔ ${team}: ${nameOf(res, e.offender)} — ${e.infraction} (${e.minutes})`);
  }
}

console.log(`\n${home.name} leaders:`);
for (const s of res.home.skaters.slice(0, 5)) console.log(`  ${s.name.padEnd(22)} ${s.goals}G ${s.assists}A  ${s.shots}sh  ${s.plusMinus >= 0 ? "+" : ""}${s.plusMinus}  ${Math.floor(s.toiSeconds / 60)}:${String(s.toiSeconds % 60).padStart(2, "0")}`);
const hg = res.home.goalies[0];
if (hg) console.log(`  G ${hg.name}: ${hg.saves}/${hg.shotsAgainst} saves`);

// ---------- 2. Monte Carlo calibration ----------
const N = 1000;
let gF = 0, sF = 0, pp = 0, ppg = 0, homeWins = 0, otso = 0, totalGoals = 0;
for (let i = 0; i < N; i++) {
  const r = simulateGame(home, away, 1000 + i);
  gF += r.home.goals + r.away.goals;
  sF += r.home.shots + r.away.shots;
  pp += r.home.powerPlays + r.away.powerPlays;
  ppg += r.home.powerPlayGoals + r.away.powerPlayGoals;
  totalGoals += r.home.goals + r.away.goals;
  if (r.winner === home.id) homeWins++;
  if (r.endedIn !== "REG") otso++;
}
console.log(`\n=== Monte Carlo (${N} games, ${away.name} @ ${home.name}) — target vs actual ===`);
const per = (x: number) => (x / (N * 2)).toFixed(2);
console.log(`  Goals/team/game   target ~3.05  actual ${per(gF)}`);
console.log(`  Shots/team/game   target ~29.5  actual ${per(sF)}`);
console.log(`  Shooting %        target ~9.5   actual ${((totalGoals / sF) * 100).toFixed(1)}`);
console.log(`  Power plays/team  target ~3.1   actual ${per(pp)}`);
console.log(`  PP conversion %   target ~21    actual ${((ppg / pp) * 100).toFixed(1)}`);
console.log(`  Home win %        actual ${((homeWins / N) * 100).toFixed(1)}  (TOR stronger, so >50 expected)`);
console.log(`  OT/SO games %     target ~23    actual ${((otso / N) * 100).toFixed(1)}`);
