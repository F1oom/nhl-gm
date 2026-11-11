/**
 * Fits a points projection to roster makeup: sims several 84-game seasons with
 * the real league and regresses each club's points on its top-six forwards,
 * depth forwards, top-four defence, depth defence and starting goalie (NHL
 * roster, as the AI coaches split it). Prints the weights to use in
 * engine/rankings.ts and how well they predict.
 *
 * Run:  node --import tsx scripts/preview-calibrate.ts [seasons]
 */
import { readFileSync } from "node:fs";
import type { LeaguePlayer, LeagueTeam } from "../src/engine/roster.ts";
import { minorsSet, splitRoster, aiAssignments } from "../src/engine/minors.ts";
import { aiTacticsMap } from "../src/engine/aiCoach.ts";
import { createSeason, simRegularSeason } from "../src/engine/season/season.ts";
import { rosterFeatures } from "../src/engine/rankings.ts";

const L = JSON.parse(readFileSync("src/data/generated/league.json", "utf8")) as { teams: LeagueTeam[]; players: LeaguePlayer[] };
const N = Number(process.argv[2] ?? 8);
const minors = minorsSet(L.players, {}, null);
const tactics = aiTacticsMap(L.players, minors, null);
const feats: Record<string, number[]> = {};
for (const t of L.teams) {
  const r = L.players.filter((p) => p.team === t.tri && !p.injury);
  feats[t.tri] = [1, ...rosterFeatures(splitRoster(r, aiAssignments(r)).nhl)];
}
const X: number[][] = [], y: number[] = [];
for (let i = 0; i < N; i++) {
  const s = createSeason(L.players, L.teams, 2026, 3100 + i, { minors, tactics });
  simRegularSeason(s);
  for (const t of L.teams) { X.push(feats[t.tri]); y.push(s.records[t.tri].pts); }
}
// ordinary least squares via normal equations (k is tiny)
const k = X[0].length;
const A = Array.from({ length: k }, (_, i) => Array.from({ length: k }, (_, j) => X.reduce((s, row) => s + row[i] * row[j], 0)));
const b = Array.from({ length: k }, (_, i) => X.reduce((s, row, n) => s + row[i] * y[n], 0));
for (let c = 0; c < k; c++) { // Gauss-Jordan
  let p = c; for (let r = c + 1; r < k; r++) if (Math.abs(A[r][c]) > Math.abs(A[p][c])) p = r;
  [A[c], A[p]] = [A[p], A[c]]; [b[c], b[p]] = [b[p], b[c]];
  for (let r = 0; r < k; r++) if (r !== c) { const f = A[r][c] / A[c][c]; for (let j = c; j < k; j++) A[r][j] -= f * A[c][j]; b[r] -= f * b[c]; }
}
const w = b.map((v, i) => v / A[i][i]);
const pred = X.map((row) => row.reduce((s, x, i) => s + x * w[i], 0));
const mean = (a: number[]) => a.reduce((s, v) => s + v, 0) / a.length;
const my = mean(y);
const resid = Math.sqrt(mean(y.map((v, i) => (v - pred[i]) ** 2)));
const r2 = 1 - y.reduce((s, v, i) => s + (v - pred[i]) ** 2, 0) / y.reduce((s, v) => s + (v - my) ** 2, 0);
// the same projection averaged per club vs the clubs' average simmed points (season-to-season luck averages out)
const clubAvg = L.teams.map((_t, ti) => mean(y.filter((_, n) => n % L.teams.length === ti)));
const clubPred = L.teams.map((t) => feats[t.tri].reduce((s, x, i) => s + x * w[i], 0));
const cm = mean(clubAvg), cp = mean(clubPred);
const rc = clubAvg.reduce((s, v, i) => s + (v - cm) * (clubPred[i] - cp), 0) / Math.sqrt(clubAvg.reduce((s, v) => s + (v - cm) ** 2, 0) * clubPred.reduce((s, v) => s + (v - cp) ** 2, 0));
console.log(`WEIGHTS = [${w.map((v) => v.toFixed(3)).join(", ")}]  // intercept, top-6 F, top-4 D, starting G`);
console.log(`single seasons: R² ${r2.toFixed(2)}, typical miss ±${resid.toFixed(1)} pts; club averages over ${N} seasons: correlation ${rc.toFixed(2)}`);
console.log("projection:", L.teams.map((t, i) => ({ tri: t.tri, p: clubPred[i], a: clubAvg[i] })).sort((a, b) => b.p - a.p).map((x) => `${x.tri} ${x.p.toFixed(0)} (sims ${x.a.toFixed(0)})`).join(", "));
