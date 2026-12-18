/**
 * Scoring calibration (beta review B-06): sim full regular seasons and check
 * the league's scoring looks like the modern NHL's, both in total and at the
 * top: a few 50-goal scorers, a dozen or so at 40, a handful of 100-point
 * players, and a standings table with real separation.
 *
 * Run:  node --import tsx scripts/scoring-check.ts
 */
const mem = new Map<string, string>();
(globalThis as { localStorage?: unknown }).localStorage = { getItem: (k: string) => mem.get(k) ?? null, setItem: (k: string, v: string) => void mem.set(k, v), removeItem: (k: string) => void mem.delete(k), clear: () => mem.clear(), key: () => null, length: 0 };
const { useGm } = await import("../src/ui/store.ts");
const { newSeason, simWith } = await import("../src/ui/season/seasonSession.ts");
const { simDay } = await import("../src/engine/season/season.ts");
const G = () => useGm.getState();
let fails = 0;
const check = (ok: boolean, what: string) => { if (!ok) fails++; console.log(`  ${ok ? "ok  " : "FAIL"} ${what}`); };

G().setTeam("BOS");
const runs: { gpg: number; g50: number; g40: number; p100: number; top: number; spread: number }[] = [];
for (const salt of [1, 2]) {
  const season = newSeason(G().seasonEpoch, G().seasonYear); // a fresh regular season each time
  season.seed = (season.seed ^ salt * 7919) >>> 0; // two different seasons from the same rosters
  simWith((s) => { while (s.phase === "regular") simDay(s); });
  const st = Object.values(season.playerStats).filter((x) => x.gp > 0);
  const g = st.map((x) => x.g).sort((a, b) => b - a);
  const pts = st.map((x) => x.g + x.a);
  const table = Object.values(season.records).map((r) => r.pts).sort((a, b) => b - a);
  const r = { gpg: st.reduce((s, x) => s + x.g, 0) / season.schedule.length, g50: g.filter((x) => x >= 50).length, g40: g.filter((x) => x >= 40).length, p100: pts.filter((x) => x >= 100).length, top: g[0], spread: table[0] - table.at(-1)! };
  console.log(`  season ${salt}: ${r.gpg.toFixed(2)} goals a game; ${r.g50} with 50+, ${r.g40} with 40+, ${r.p100} with 100 points; top scorer ${r.top}; standings spread ${r.spread} points`);
  runs.push(r);
}
const avg = (f: (r: (typeof runs)[number]) => number) => runs.reduce((s, r) => s + f(r), 0) / runs.length;
check(avg((r) => r.gpg) >= 5.6 && avg((r) => r.gpg) <= 6.5, `goals a game ${avg((r) => r.gpg).toFixed(2)} (the NHL: about 6.1)`);
check(avg((r) => r.g50) <= 6, `50-goal scorers ${avg((r) => r.g50)} a season (the NHL: 1 to 5)`);
check(avg((r) => r.g40) >= 6 && avg((r) => r.g40) <= 26, `40-goal scorers ${avg((r) => r.g40)} a season (the NHL: about 10 to 18)`);
check(avg((r) => r.p100) <= 10, `100-point players ${avg((r) => r.p100)} a season (the NHL: about 4 to 8)`);
check(avg((r) => r.spread) >= 35, `the standings still separate the good from the bad (${avg((r) => r.spread)} points top to bottom)`);
console.log(fails ? `\n${fails} check(s) failed` : "\nall checks passed");
if (fails) process.exit(1);
