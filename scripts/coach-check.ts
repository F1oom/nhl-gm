/**
 * How much a coaching staff is worth: one club with elite, default or poor staff, many seasons. Each staff plays the
 * same seasons in a process of its own, all four at once (they don't depend on each other; in turn it took 200 seconds).
 *
 * Run:  node --import tsx scripts/coach-check.ts [seasons]
 */
import { readFileSync } from "node:fs";
import { spawn } from "node:child_process";
import { fileURLToPath } from "node:url";
import type { LeaguePlayer, LeagueTeam } from "../src/engine/roster.ts";
import { minorsSet } from "../src/engine/minors.ts";
import { aiTacticsMap } from "../src/engine/aiCoach.ts";
import { createSeason, simRegularSeason } from "../src/engine/season/season.ts";
import { defaultStaff, staffRatingAdj, specialTeams, ROLES, type Staff } from "../src/engine/coaches.ts";
const L = JSON.parse(readFileSync("src/data/generated/league.json", "utf8")) as { teams: LeagueTeam[]; players: LeaguePlayer[] };
const N = Number(process.argv[2] ?? 12);
const minors = minorsSet(L.players, {}, null);
const tactics = aiTacticsMap(L.players, minors, null);
const TEST = ["TOR", "SEA", "MIN", "NJD", "VAN", "PHI"]; // six clubs: more seasons of evidence from the same sims
let fails = 0;
const check = (ok: boolean, what: string) => { if (!ok) fails++; console.log(`  ${ok ? "ok  " : "FAIL"} ${what}`); };
const avgPts: Record<string, number> = {};
const make = (r: number, sys?: string): Staff => { const s: Staff = {}; for (const role of ROLES) s[role] = { ...defaultStaff("X")[role]!, rating: r, system: role === "head" ? (sys as any) : undefined }; return s; };
const STAFFS = [["poor 35", () => make(35)], ["default", (t: string) => defaultStaff(t)], ["elite 90", () => make(90)], ["vacant", () => ({} as Staff)]] as const;
const part = process.argv[3]; // a child process: this staff only
if (part == null) {
  await Promise.all(STAFFS.map(([label], k) => new Promise<void>((done, fail) => {
    const child = spawn(process.execPath, ["--import", "tsx", fileURLToPath(import.meta.url), String(N), String(k)], { stdio: ["ignore", "pipe", "inherit"] });
    let out = "";
    child.stdout.on("data", (d) => (out += d));
    child.on("close", (code) => { const m = /^AVG (\S+)$/m.exec(out); if (code !== 0 || !m) fail(new Error(`${label}: no result (exit ${code})`)); else { avgPts[label] = Number(m[1]); done(); } });
  })));
  for (const [label] of STAFFS) console.log(label.padEnd(9), "avg pts", avgPts[label].toFixed(1));
} else {
  const staffOf = STAFFS[Number(part)][1];
  const pts: number[] = [];
  for (let i = 0; i < N; i++) {
    const ratingAdj = new Map<number, number>();
    const special: Record<string, number> = {};
    for (const t of L.teams) {
      const st = TEST.includes(t.tri) ? (staffOf as (t: string) => Staff)(t.tri) : defaultStaff(t.tri);
      const adj = staffRatingAdj(st, tactics[t.tri]?.style);
      special[t.tri] = specialTeams(st);
      for (const p of L.players) if (p.team === t.tri) ratingAdj.set(p.id, p.pos === "G" ? adj.goalie : adj.skater);
    }
    const s = createSeason(L.players, L.teams, 2026, 500 + i, { minors, tactics, ratingAdj, specialTeams: special });
    simRegularSeason(s);
    for (const t of TEST) pts.push(s.records[t].pts);
  }
  console.log(`AVG ${pts.reduce((a, b) => a + b, 0) / pts.length}`);
  process.exit(0);
}
check(avgPts["elite 90"] - avgPts["poor 35"] >= 8, `an elite staff is worth a lot more than a poor one (${(avgPts["elite 90"] - avgPts["poor 35"]).toFixed(1)} points a season)`);
check(avgPts["default"] > avgPts["poor 35"] + 4 && avgPts["elite 90"] > avgPts["default"] - 1, "elite beats average beats poor");
check(avgPts["vacant"] < avgPts["default"] - 5, "empty chairs cost points");
console.log(fails ? `\n${fails} check(s) failed` : "\nall checks passed");
