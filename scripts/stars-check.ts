/**
 * The three stars on the final page (engine/threeStars.ts), over a run of real sims: always three different players who
 * dressed, with a line that matches the box score, mostly winners but not only them.
 *
 * Run:  node --import tsx scripts/stars-check.ts
 */
const { LEAGUE } = await import("../src/ui/league.ts");
const { buildSimTeam } = await import("../src/engine/roster.ts");
const { simulateGame } = await import("../src/engine/sim/engine.ts");
const { threeStars } = await import("../src/engine/threeStars.ts");
let fails = 0;
const check = (ok: boolean, what: string) => { if (!ok) fails++; console.log(`  ${ok ? "ok  " : "FAIL"} ${what}`); };
const team = (tri: string) => buildSimTeam(LEAGUE.players, LEAGUE.teams.find((t) => t.tri === tri)!);
const tris = LEAGUE.teams.map((t) => t.tri), N = 200;
let odd = 0, wrong = 0, winners = 0, first = 0, goalies = 0, words = 0, hats = 0, hatsStarred = 0, shutouts = 0, shutoutStarred = 0, winnerGoal = 0, winnerGoalBad = 0;
for (let i = 0; i < N; i++) {
  const r = simulateGame(team(tris[i % 32]), team(tris[(i * 7 + 5) % 32 === i % 32 ? (i + 1) % 32 : (i * 7 + 5) % 32]), 1000 + i), s = threeStars(r);
  if (s.length !== 3 || new Set(s.map((x) => x.id)).size !== 3) odd++;
  s.forEach((x, k) => {
    const b = x.team === r.home.teamId ? r.home : r.away, sk = b.skaters.find((p) => p.id === x.id), g = b.goalies.find((p) => p.id === x.id);
    if (!sk && !g) odd++;
    if (/undefined|NaN|\b1 (goals|assists|shots|saves|blocks)\b|\b0 (goals|assists)\b/.test(x.line) || !x.name || !x.line) words++;
    if (sk && x.line.includes("goal") && !x.line.startsWith(`${sk.goals} goal`)) wrong++;
    if (sk && !sk.goals && /goal/.test(x.line)) wrong++;
    if (g && !x.line.startsWith(`${g.saves} save`)) wrong++;
    if (x.team === r.winner) { winners++; if (!k) first++; }
    if (g) goalies++;
    if (x.line.includes("the winner")) { winnerGoal++; if (x.team !== r.winner || !sk?.goals || r.endedIn === "SO") winnerGoalBad++; }
  });
  for (const b of [r.home, r.away]) {
    for (const p of b.skaters) if (p.goals >= 3) { hats++; if (s.some((x) => x.id === p.id)) hatsStarred++; }
    const g = b.goalies.filter((x) => x.toiSeconds > 0);
    if (g.length === 1 && g[0].goalsAgainst === 0 && b.teamId === r.winner && g[0].saves >= 20) { shutouts++; if (s.some((x) => x.id === g[0].id)) shutoutStarred++; }
  }
}
const pct = (a: number, b: number) => `${Math.round((100 * a) / b)}%`;
check(odd === 0, `${N} games: three different players who dressed, every night`);
check(wrong === 0 && words === 0, "each one's line matches the box score and reads right");
check(winners / (3 * N) > 0.6 && winners / (3 * N) < 0.92, `${pct(winners, 3 * N)} of the stars played for the winners`);
check(first / N > 0.75, `the first star won ${pct(first, N)} of the time`);
check(goalies / (3 * N) > 0.08 && goalies / (3 * N) < 0.4, `${pct(goalies, 3 * N)} of them are goalies`);
check(hats > 0 && hatsStarred === hats, `every hat trick gets one (${hatsStarred} of ${hats})`);
check(shutouts > 0 && shutoutStarred >= shutouts * 0.9, `and nearly every shutout of 20 saves or more (${shutoutStarred} of ${shutouts})`);
check(winnerGoal > 0 && winnerGoalBad === 0, `"the winner" is only said of a scorer on the winning side (${winnerGoal}), never after a shootout`);
console.log(fails ? `\n${fails} failed` : "\nAll good"); process.exit(fails ? 1 : 0);
