/**
 * Balance report: sims several full 84-game seasons with the real league
 * context (minor-league splits, AI coaching) and prints league-wide and
 * leaderboard stats next to recent NHL benchmarks.
 *
 * Run:  node --import tsx scripts/balance.ts [seasons]
 */
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, resolve } from "node:path";
import type { LeaguePlayer, LeagueTeam } from "../src/engine/roster.ts";
import { minorsSet } from "../src/engine/minors.ts";
import { aiTacticsMap } from "../src/engine/aiCoach.ts";
import { createSeason, simRegularSeason } from "../src/engine/season/season.ts";
import { buildSimTeam } from "../src/engine/roster.ts";
import { simulateGame } from "../src/engine/sim/engine.ts";

const DIR = resolve(dirname(fileURLToPath(import.meta.url)), "../src/data/generated");
const L = JSON.parse(readFileSync(resolve(DIR, "league.json"), "utf8")) as { teams: LeagueTeam[]; players: LeaguePlayer[] };
const N = Number(process.argv[2] ?? 3);
const minors = minorsSet(L.players, {}, null);
const tactics = aiTacticsMap(L.players, minors, null);

const avg = (xs: number[]) => xs.reduce((a, b) => a + b, 0) / (xs.length || 1);
const acc: Record<string, number[]> = {};
const push = (k: string, v: number) => (acc[k] ??= []).push(v);

for (let i = 0; i < N; i++) {
  const s = createSeason(L.players, L.teams, 2026, 900 + i, { minors, tactics });
  simRegularSeason(s);
  const games = s.schedule.length;
  let goals = 0;
  for (const g of s.schedule) goals += g.result!.homeGoals + g.result!.awayGoals;
  push("goals/team/game", goals / games / 2);

  const st = Object.values(s.playerStats);
  const sk = st.filter((p) => p.pos !== "G");
  const gk = st.filter((p) => p.pos === "G");
  const shots = sk.reduce((a, p) => a + p.sh, 0);
  push("shots/team/game", shots / games / 2);
  push("league SH%", (sk.reduce((a, p) => a + p.g, 0) / shots) * 100);
  push("league SV%", gk.reduce((a, p) => a + p.saves, 0) / gk.reduce((a, p) => a + p.shotsAgainst, 0));
  push("assists per goal", sk.reduce((a, p) => a + p.a, 0) / sk.reduce((a, p) => a + p.g, 0));

  const byP = [...sk].sort((a, b) => b.p - a.p);
  const byG = [...sk].sort((a, b) => b.g - a.g);
  push("top scorer pts", byP[0].p);
  push("10th scorer pts", byP[9].p);
  push("top goal scorer", byG[0].g);
  push("100-pt players", sk.filter((p) => p.p >= 100).length);
  push("50-goal players", sk.filter((p) => p.g >= 50).length);
  push("top D pts", [...sk].filter((p) => p.pos === "D").sort((a, b) => b.p - a.p)[0].p);
  const qual = gk.filter((p) => p.gp >= 30);
  push("best SV% (30+ GP)", Math.max(...qual.map((p) => p.saves / p.shotsAgainst)));
  push("worst SV% (30+ GP)", Math.min(...qual.map((p) => p.saves / p.shotsAgainst)));
  const pts = Object.values(s.records).map((r) => r.pts);
  push("best team pts", Math.max(...pts));
  push("worst team pts", Math.min(...pts));
  if (i === 0) {
    console.log("Top 5 scorers (season 1):", byP.slice(0, 5).map((p) => `${p.name} ${p.g}-${p.a}-${p.p} (${p.sh} sh)`).join(" | "));
  }
}

// power play from single games (box scores carry PP data)
let pp = 0, ppg = 0, g2 = 0;
const teams = L.teams.map((t) => buildSimTeam(L.players, t, undefined, tactics[t.tri], minors));
for (let i = 0; i < 400; i++) {
  const r = simulateGame(teams[i % 32], teams[(i * 5 + 1) % 32], 7000 + i);
  pp += r.home.powerPlays + r.away.powerPlays; ppg += r.home.powerPlayGoals + r.away.powerPlayGoals; g2++;
}
push("PP opps/team/game", pp / g2 / 2);
push("PP%", (ppg / pp) * 100);

const BENCH: Record<string, string> = {
  "goals/team/game": "3.0–3.1", "shots/team/game": "28–30", "league SH%": "~10", "league SV%": ".900–.905",
  "assists per goal": "~1.7", "top scorer pts": "120–150", "10th scorer pts": "~95–105", "top goal scorer": "52–69",
  "100-pt players": "3–8", "50-goal players": "1–4", "top D pts": "85–100", "best SV% (30+ GP)": ".920–.925",
  "worst SV% (30+ GP)": "~.880", "best team pts": "110–120", "worst team pts": "50–60", "PP opps/team/game": "~3.0", "PP%": "20–22",
};
console.log(`\n${N} seasons (84 games)          sim        NHL`);
for (const [k, v] of Object.entries(acc)) {
  const x = avg(v);
  const shown = k.includes("SV%") ? x.toFixed(3) : x >= 20 ? x.toFixed(0) : x.toFixed(2);
  console.log(`${k.padEnd(28)} ${shown.padStart(7)}    ${BENCH[k] ?? ""}`);
}
