/**
 * Fits the expected-goals model (src/engine/sim/xg.ts) to the engine's own
 * shots: plays full regular seasons (back-to-backs, backups and tired goalies
 * included, as a real league's data would have), records each unblocked attempt's
 * distance, angle, kind and strength and whether it went in, fits a logistic
 * regression and prints the coefficients to paste into XG_COEF, with how well
 * it adds up by situation, distance and kind of shot.
 *
 * Run:  node --import tsx scripts/fit-xg.ts [seasons]
 */
const mem = new Map<string, string>();
(globalThis as { localStorage?: unknown }).localStorage = {
  getItem: (k: string) => mem.get(k) ?? null, setItem: (k: string, v: string) => void mem.set(k, v), removeItem: (k: string) => void mem.delete(k),
  clear: () => mem.clear(), key: () => null, length: 0,
};
const { LEAGUE } = await import("../src/ui/league.ts");
const { createSeason, simRegularSeason } = await import("../src/engine/season/season.ts");
const { XG_TALLY, xgModel } = await import("../src/engine/sim/xg.ts");

const N = Number(process.argv[2] ?? 3);
XG_TALLY.on = true;
let goals = 0, games = 0;
for (let i = 0; i < N; i++) {
  const season = createSeason(LEAGUE.players, LEAGUE.teams, 2027, 910000 + i * 7919);
  simRegularSeason(season);
  for (const g of season.schedule) if (g.result) { games++; goals += g.result.homeGoals + g.result.awayGoals; }
}
XG_TALLY.on = false;
const rows = XG_TALLY.rows;
console.log(`${games} games, ${rows.length} unblocked attempts, ${(goals / games / 2).toFixed(2)} goals a club game`);

// logistic regression by Newton-Raphson (iteratively reweighted least squares)
const k = rows[0].f.length;
let w = new Array(k).fill(0);
for (let it = 0; it < 25; it++) {
  const grad = new Array(k).fill(0), H = Array.from({ length: k }, () => new Array(k).fill(0));
  for (const r of rows) {
    let z = 0; for (let i = 0; i < k; i++) z += r.f[i] * w[i];
    const p = 1 / (1 + Math.exp(-z)), e = r.g - p, v = p * (1 - p);
    for (let i = 0; i < k; i++) { if (!r.f[i]) continue; grad[i] += e * r.f[i]; for (let j = 0; j < k; j++) if (r.f[j]) H[i][j] += v * r.f[i] * r.f[j]; }
  }
  for (let i = 0; i < k; i++) H[i][i] += 1e-6;
  // solve H d = grad
  const A = H.map((row, i) => [...row, grad[i]]);
  for (let c = 0; c < k; c++) {
    let piv = c; for (let r2 = c + 1; r2 < k; r2++) if (Math.abs(A[r2][c]) > Math.abs(A[piv][c])) piv = r2;
    [A[c], A[piv]] = [A[piv], A[c]];
    for (let r2 = 0; r2 < k; r2++) if (r2 !== c) { const f = A[r2][c] / A[c][c]; for (let j = c; j <= k; j++) A[r2][j] -= f * A[c][j]; }
  }
  const d = A.map((row, i) => row[k] / row[i]);
  w = w.map((x, i) => x + d[i]);
  if (Math.max(...d.map(Math.abs)) < 1e-7) break;
}
const coef = w.map((x) => Math.round(x * 1e4) / 1e4);
console.log(`\nexport const XG_COEF: number[] = [${coef.join(", ")}];\n`);

// how it adds up
const pred = (r: (typeof rows)[number]) => { let z = 0; for (let i = 0; i < k; i++) z += r.f[i] * coef[i]; return 1 / (1 + Math.exp(-z)); };
const table = (label: string, key: (r: (typeof rows)[number]) => string) => {
  const m = new Map<string, { n: number; g: number; x: number; cur: number }>();
  for (const r of rows) { const kk = key(r); const o = m.get(kk) ?? { n: 0, g: 0, x: 0, cur: 0 }; o.n++; o.g += r.g; o.x += pred(r); m.set(kk, o); }
  console.log(label);
  for (const [kk, o] of [...m].sort()) console.log(`  ${kk.padEnd(12)} ${String(o.n).padStart(7)} attempts  goals ${(100 * o.g / o.n).toFixed(2)}%  model ${(100 * o.x / o.n).toFixed(2)}%`);
};
table("by situation", (r) => r.sit);
table("by distance", (r) => (r.d < 10 ? "a 0-10" : r.d < 20 ? "b 10-20" : r.d < 30 ? "c 20-30" : r.d < 40 ? "d 30-40" : r.d < 55 ? "e 40-55" : "f 55+"));
table("by kind", (r) => r.type);
table("by danger grade", (r) => r.danger);
table("rebounds and rushes", (r) => (r.rebound ? "rebound" : r.rush ? "rush" : "other"));
const share = (f: (r: (typeof rows)[number]) => boolean) => (100 * rows.filter(f).length / rows.length).toFixed(1);
const goalsOf = rows.filter((r) => r.g);
console.log(`rebounds ${share((r) => !!r.rebound)}% of unblocked attempts, ${(100 * goalsOf.filter((r) => r.rebound).length / goalsOf.length).toFixed(1)}% of goals; rushes ${share((r) => !!r.rush)}% of attempts, ${(100 * goalsOf.filter((r) => r.rush).length / goalsOf.length).toFixed(1)}% of goals`);
void xgModel;
