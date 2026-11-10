/** How much a coaching staff is worth: one club with elite, default or poor staff, many seasons. */
import { readFileSync } from "node:fs";
import type { LeaguePlayer, LeagueTeam } from "../src/engine/roster.ts";
import { minorsSet } from "../src/engine/minors.ts";
import { aiTacticsMap } from "../src/engine/aiCoach.ts";
import { createSeason, simRegularSeason } from "../src/engine/season/season.ts";
import { defaultStaff, staffRatingAdj, specialTeams, ROLES, type Staff } from "../src/engine/coaches.ts";
const L = JSON.parse(readFileSync("src/data/generated/league.json", "utf8")) as { teams: LeagueTeam[]; players: LeaguePlayer[] };
const N = Number(process.argv[2] ?? 6);
const minors = minorsSet(L.players, {}, null);
const tactics = aiTacticsMap(L.players, minors, null);
const TEST = ["TOR", "SEA", "MIN"];
const make = (r: number, sys?: string): Staff => { const s: Staff = {}; for (const role of ROLES) s[role] = { ...defaultStaff("X")[role]!, rating: r, system: role === "head" ? (sys as any) : undefined }; return s; };
for (const [label, staffOf] of [["poor 35", () => make(35)], ["default", (t: string) => defaultStaff(t)], ["elite 90", () => make(90)], ["vacant", () => ({} as Staff)]] as const) {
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
  console.log(label.padEnd(9), "avg pts", (pts.reduce((a, b) => a + b, 0) / pts.length).toFixed(1));
}
