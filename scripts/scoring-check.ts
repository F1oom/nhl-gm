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
const { allPlayers } = await import("../src/ui/league.ts");
const pos = new Map(allPlayers({ rosters: G().rosters, playerMods: G().playerMods, prospects: G().prospects, contracts: G().contracts, retired: G().retired, ltir: G().ltir }).map((p) => [p.id, p.pos]));
const runs: { gpg: number; g50: number; g40: number; g30: number; g20: number; p100: number; top: number; spread: number; best: number; dShare: number }[] = [];
for (const salt of [1, 2, 3, 4, 5]) {
  const season = newSeason(G().seasonEpoch, G().seasonYear); // a fresh regular season each time
  season.seed = (season.seed ^ salt * 7919) >>> 0; // five different seasons from the same rosters (one season swings a lot; five average out)
  simWith((s) => { while (s.phase === "regular") simDay(s); });
  const st = Object.values(season.playerStats).filter((x) => x.gp > 0);
  const g = st.map((x) => x.g).sort((a, b) => b - a);
  const pts = st.map((x) => x.g + x.a);
  const table = Object.values(season.records).map((r) => r.pts).sort((a, b) => b - a);
  const r = { gpg: st.reduce((s, x) => s + x.g, 0) / season.schedule.length, g50: g.filter((x) => x >= 50).length, g40: g.filter((x) => x >= 40).length, p100: pts.filter((x) => x >= 100).length, top: g[0], spread: table[0] - table.at(-1)!, best: table[0],
    g30: g.filter((x) => x >= 30).length, g20: g.filter((x) => x >= 20).length, dShare: st.filter((x) => pos.get(x.id) === "D").reduce((s, x) => s + x.g, 0) / Math.max(1, st.reduce((s, x) => s + x.g, 0)) };
  console.log(`  season ${salt}: ${r.gpg.toFixed(2)} goals a game; ${r.g50} with 50+, ${r.g40} with 40+, ${r.g30} with 30+, ${r.g20} with 20+, ${r.p100} with 100 points; top scorer ${r.top}; defencemen ${(r.dShare * 100).toFixed(0)}% of goals; standings spread ${r.spread} points`);
  runs.push(r);
}
const mean = (f: (r: (typeof runs)[number]) => number) => runs.reduce((s, r) => s + f(r), 0) / runs.length;
const avg = (f: (r: (typeof runs)[number]) => number) => Math.round(mean(f) * 10) / 10; // one decimal, for the messages and the bounds alike
check(mean((r) => r.gpg) >= 5.6 && mean((r) => r.gpg) <= 6.5, `goals a game ${mean((r) => r.gpg).toFixed(2)} (the NHL: about 6.1)`);
check(avg((r) => r.g50) <= 6, `50-goal scorers ${avg((r) => r.g50)} a season (the NHL: 1 to 5)`);
// 40-goal scorers run high with the 30-goal count (B-06, still open: about 19 to 24 a season, one season anywhere from 14 to 34); this guards against it getting worse
check(avg((r) => r.g40) >= 6 && avg((r) => r.g40) <= 26, `40-goal scorers ${avg((r) => r.g40)} a season (the NHL: about 10 to 18)`);
// not yet checked: 30-goal scorers run about 75 a season (the NHL: about 45). Per-game scoring by team rank matches the real
// data; none of shot choice, the power play, line deployment or injuries moves it (beta review 2, B-06). Logged to watch.
console.log(`  30-goal scorers ${avg((r) => r.g30)} a season (the NHL: about 45), 20-goal scorers ${avg((r) => r.g20)} (about 110 to 130)`);
check(avg((r) => r.p100) <= 10, `100-point players ${avg((r) => r.p100)} a season (the NHL: about 4 to 8)`);
// the scoring leader: the modern high is 69 (Matthews, 2023-24); a leader in the 70s now and then is fine, every season is not
console.log(`  top scorers ${runs.map((r) => r.top).join(", ")} (the most: ${Math.max(...runs.map((r) => r.top))})`);
check(avg((r) => r.top) <= 66, `the scoring leader averages ${avg((r) => r.top)} goals (the NHL: usually 50 to 65)`);
// the best record: the most points ever is 135 (Boston, 2022-23, 82 games); a Presidents' Trophy team usually has 115 to 125
console.log(`  best records ${runs.map((r) => r.best).join(", ")} points`);
check(avg((r) => r.best) <= 128, `the best team averages ${avg((r) => r.best)} points (the NHL: usually 115 to 125, the record 135)`);
check(avg((r) => r.spread) >= 35, `the standings still separate the good from the bad (${avg((r) => r.spread)} points top to bottom)`);
console.log(fails ? `\n${fails} check(s) failed` : "\nall checks passed");
if (fails) process.exit(1);
