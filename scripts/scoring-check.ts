/**
 * Scoring calibration (beta review B-06): sim full regular seasons and check
 * the league's scoring looks like the modern NHL's, both in total and at the
 * top: a few 50-goal scorers, a dozen or so at 40, a handful of 100-point
 * players, and a standings table with real separation.
 *
 * The five seasons use fixed seeds, so the same code always gives the same
 * numbers. Give a run number to try five other seasons.
 *
 * Run:  node --import tsx scripts/scoring-check.ts
 *       node --import tsx scripts/scoring-check.ts 7   (five other seasons)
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
// the league's real snipers: the ten best goal scorers per game over the last three seasons (150+ games) still on a roster
const REAL = (await import("../src/data/generated/shooting.json")).default as unknown as Record<string, [number, number, number, number, number]>;
const named = new Map(allPlayers({ rosters: G().rosters, playerMods: G().playerMods, prospects: G().prospects, contracts: G().contracts, retired: G().retired, ltir: G().ltir }).map((p) => [p.id, p.name]));
const snipers = Object.entries(REAL).filter(([id, r]) => r[3] >= 150 && named.has(+id)).sort((a, b) => b[1][1] / b[1][3] - a[1][1] / a[1][3]).slice(0, 10).map(([id]) => +id);
const stars: Record<number, { g: number; gp: number }> = {};
const runs: { dA: number; gpg: number; g50: number; g40: number; g30: number; g20: number; p100: number; top: number; spread: number; best: number; dShare: number }[] = [];
const RUN = Number(process.argv[2] ?? 0);
if (!Number.isInteger(RUN) || RUN < 0) throw new Error("the run number must be a whole number, 0 or more");
/** A fresh regular season from a fixed seed. The game draws the seed with Math.random and builds the schedule from it, so it has to be fixed before the season is made. */
function seededSeason(seed: number) {
  const random = Math.random;
  Math.random = () => (seed + 0.5) / 1e6; // newSeason takes floor(random * 1e6)
  try {
    const season = newSeason(G().seasonEpoch, G().seasonYear);
    if (season.seed !== seed) throw new Error(`asked for season seed ${seed}, got ${season.seed}: has newSeason changed how it draws one?`);
    return season;
  } finally { Math.random = random; }
}
for (const salt of [1, 2, 3, 4, 5]) { // five different seasons (one season swings a lot; five average out)
  const season = seededSeason((RUN * 5 + salt) * 7919 % 1e6);
  simWith((s) => { while (s.phase === "regular") simDay(s); });
  const st = Object.values(season.playerStats).filter((x) => x.gp > 0);
  for (const id of snipers) { const x = season.playerStats[id]; if (x) { stars[id] ??= { g: 0, gp: 0 }; stars[id].g += x.g; stars[id].gp += x.gp; } }
  const g = st.map((x) => x.g).sort((a, b) => b - a);
  const pts = st.map((x) => x.g + x.a);
  const table = Object.values(season.records).map((r) => r.pts).sort((a, b) => b - a);
  const r = { gpg: st.reduce((s, x) => s + x.g, 0) / season.schedule.length, g50: g.filter((x) => x >= 50).length, g40: g.filter((x) => x >= 40).length, p100: pts.filter((x) => x >= 100).length, top: g[0], spread: table[0] - table.at(-1)!, best: table[0],
    dA: st.filter((x) => pos.get(x.id) === "D").reduce((s, x) => s + x.a, 0) / Math.max(1, st.reduce((s, x) => s + x.a, 0)),
    g30: g.filter((x) => x >= 30).length, g20: g.filter((x) => x >= 20).length, dShare: st.filter((x) => pos.get(x.id) === "D").reduce((s, x) => s + x.g, 0) / Math.max(1, st.reduce((s, x) => s + x.g, 0)) };
  console.log(`  season ${salt}: ${r.gpg.toFixed(2)} goals a game; ${r.g50} with 50+, ${r.g40} with 40+, ${r.g30} with 30+, ${r.g20} with 20+, ${r.p100} with 100 points; top scorer ${r.top}; defencemen ${(r.dShare * 100).toFixed(0)}% of goals; standings spread ${r.spread} points`);
  runs.push(r);
}
const mean = (f: (r: (typeof runs)[number]) => number) => runs.reduce((s, r) => s + f(r), 0) / runs.length;
const avg = (f: (r: (typeof runs)[number]) => number) => Math.round(mean(f) * 10) / 10; // one decimal, for the messages and the bounds alike
check(mean((r) => r.gpg) >= 5.6 && mean((r) => r.gpg) <= 6.5, `goals a game ${mean((r) => r.gpg).toFixed(2)} (the NHL: about 6.1)`);
check(avg((r) => r.g50) <= 6, `50-goal scorers ${avg((r) => r.g50)} a season (the NHL: 1 to 5 lately; checked up to 6 as a five-season average)`);
// 40-goal scorers still run a little high (about 19 a season, one season anywhere from 14 to 30); this guards against it getting worse
check(avg((r) => r.g40) >= 6 && avg((r) => r.g40) <= 26, `40-goal scorers ${avg((r) => r.g40)} a season (the NHL: about 10 to 18)`);
// 30-goal scorers ran about 75 a season (beta review B-06): linemates of the same skill all shot alike, so a club's top four
// forwards each scored near 30 where the NHL spreads them from a sniper's 40 to a set-up man's 20. Shoot-first players now take
// more of their line's shots and playmakers fewer, which brought it to the high 50s. Since each player's share follows his real
// shot rate (B-54) it's the low to mid 60s, nearly all of them players with a real 30-goal pace: 55 rostered players score at
// that pace per 82 games, they play about 74 a season, and the schedule is 84 games with fewer of them missed.
check(avg((r) => r.g30) <= 66, `30-goal scorers ${avg((r) => r.g30)} a season (the NHL: about 45 to 55; 55 players score at that pace)`);
// (152 rostered players score at a 20-goal pace per 82 games; real seasons have fewer as they miss about 10 games each)
check(avg((r) => r.g20) >= 100 && avg((r) => r.g20) <= 145, `20-goal scorers ${avg((r) => r.g20)} a season (the NHL: about 110 to 130; 152 players score at that pace)`);
// 100-point players: 6 to 11 in the NHL's last four seasons. Taking shots off playmakers cut them to about 2 until set-up men drew more of the assists (beta review B-06)
// Measured 2026-12-21 over 100 seasons (runs 0 to 19): 5.4 a season, anywhere from 1 to 12, so the sim runs a little under the NHL
check(avg((r) => r.p100) >= 3 && avg((r) => r.p100) <= 12, `100-point players ${avg((r) => r.p100)} a season (the NHL: 6 to 11 lately; checked 3 to 12)`);
check(mean((r) => r.dA) >= 0.27 && mean((r) => r.dA) <= 0.36, `defencemen draw ${(mean((r) => r.dA) * 100).toFixed(0)}% of the assists (the NHL: about 31%)`);
// the scoring leader: the modern high is 69 (Matthews, 2023-24); a leader in the 70s now and then is fine, every season is not
console.log(`  top scorers ${runs.map((r) => r.top).join(", ")} (the most: ${Math.max(...runs.map((r) => r.top))})`);
check(Math.max(...runs.map((r) => r.top)) <= 75, `no season's leader runs away from the record book (the most ${Math.max(...runs.map((r) => r.top))}; Matthews' 69 is the modern high)`);
check(avg((r) => r.top) <= 66, `the scoring leader averages ${avg((r) => r.top)} goals (the NHL: usually 50 to 65)`);
// the best record: the most points ever is 135 (Boston, 2022-23, 82 games); a Presidents' Trophy team usually has 115 to 125
console.log(`  best records ${runs.map((r) => r.best).join(", ")} points`);
check(avg((r) => r.best) <= 128, `the best team averages ${avg((r) => r.best)} points (the NHL: usually 115 to 125, the record 135)`);
check(avg((r) => r.spread) >= 35, `the standings still separate the good from the bad (${avg((r) => r.spread)} points top to bottom)`);
// the right names at the top (beta review B-54): the league's real snipers shot like set-up men when EA rated their passing above
// their shooting, so McDavid scored 10 in 56 games and Draisaitl 8 in 40 while the goal race went to second-liners
const per82 = snipers.map((id) => ({ id, g82: stars[id] && stars[id].gp ? (stars[id].g / stars[id].gp) * 82 : 0, real82: (REAL[id][1] / REAL[id][3]) * 82 }));
console.log(`  the real snipers, goals per 82 games in the sim (real): ${per82.map((x) => `${named.get(x.id)} ${x.g82.toFixed(0)} (${x.real82.toFixed(0)})`).join(", ")}`);
const starAvg = per82.reduce((a, x) => a + x.g82, 0) / per82.length;
check(starAvg >= 33, `the league's ten best real goal scorers average ${starAvg.toFixed(1)} goals per 82 games (really about ${(per82.reduce((a, x) => a + x.real82, 0) / per82.length).toFixed(0)}; checked 33 or more)`);
check(Math.min(...per82.map((x) => x.g82)) >= 20, `and none of them is held under 20 (the fewest: ${Math.min(...per82.map((x) => x.g82)).toFixed(0)})`);
console.log(fails ? `\n${fails} check(s) failed` : "\nall checks passed");
if (fails) process.exit(1);
