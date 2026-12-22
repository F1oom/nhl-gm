/**
 * The speeds of a watched game do what they say: whole games are timed at each
 * speed (the play, every stoppage and the hold on each goal, as useMatchPlayback
 * runs them) and the time the game promises is close to it. The time left counts
 * down, doesn't give away an overtime, and 2D and 3D each remember their own speed.
 */
const mem = new Map<string, string>();
(globalThis as { localStorage?: unknown }).localStorage = { getItem: (k: string) => mem.get(k) ?? null, setItem: (k: string, v: string) => void mem.set(k, v), removeItem: (k: string) => void mem.delete(k), clear: () => mem.clear(), key: () => null, length: 0 };
const { LEAGUE } = await import("../src/ui/league.ts");
const { buildSimTeam } = await import("../src/engine/roster.ts");
const { simulateGame } = await import("../src/engine/sim/engine.ts");
const { deadBefore } = await import("../src/engine/choreo/choreo.ts");
const { SPEEDS, DEFAULT_SPEED, GOAL_HOLD_MS, GOAL_LAG, about, realSeconds, savedSpeed, saveSpeed, speedTitle, timeLeft } = await import("../src/ui/playbackSpeed.ts");
let failed = 0;
const check = (ok: boolean, what: string) => { console.log(`  ${ok ? "ok  " : "FAIL"} ${what}`); if (!ok) failed++; };

const team = (t: string) => buildSimTeam(LEAGUE.players, LEAGUE.teams.find((x) => x.tri === t)!), tris = LEAGUE.teams.map((t) => t.tri);
const games = Array.from({ length: 60 }, (_, k) => simulateGame(team(tris[k % 32]), team(tris[(k + 1 + (k % 13)) % 32]), 500 + k).events);
/** Real seconds this game's regulation takes at this speed. */
const real = (ev: (typeof games)[number], v: number) => {
  const goals = new Set(ev.filter((e) => e.type === "goal").map((e) => e.clock));
  let t = 3600 / v;
  ev.forEach((e, i) => { if (e.type === "faceoff" && e.period <= 3) t += goals.has(e.clock) ? Math.max(deadBefore(ev, i) / v, GOAL_HOLD_MS / 1000 + GOAL_LAG) : deadBefore(ev, i) / v; });
  return t;
};
for (const v of SPEEDS) {
  const ts = games.map((g) => real(g, v)), mean = ts.reduce((a, b) => a + b, 0) / ts.length, said = realSeconds(3600, v);
  check(Math.abs(said - mean) < mean * 0.06, `${v}×: a game takes ${about(mean)} (${Math.round(mean)}s), and it says ${about(said)} (${Math.round(said)}s)`);
}
check(SPEEDS.every((v, i) => !i || v > SPEEDS[i - 1]), "each speed is faster than the one before it");
check(/^Real time/.test(speedTitle(1)) && /^4 times real speed/.test(speedTitle(4)), "a button says how fast it is");
check(savedSpeed("2d") === DEFAULT_SPEED["2d"] && savedSpeed("3d") === 1, "3D starts in real time, the 2D rink at its own speed");
saveSpeed("2d", 8);
check(savedSpeed("2d") === 8 && savedSpeed("3d") === 1, "a speed picked in 2D leaves 3D's alone");
saveSpeed("2d", 60);
check(savedSpeed("2d") === DEFAULT_SPEED["2d"], "a speed that's no longer offered falls back to the default");
const at = (period: number, periodElapsed: number, done = false) => timeLeft({ period, periodElapsed, done }, 4);
check(at(1, 0) === "About 18 min left" && at(3, 600) === "About 3 min left" && at(3, 1190) === "About 10 sec left", `the time left counts down (${at(1, 0)}, ${at(3, 600)}, ${at(3, 1190)})`);
check(at(4, 0) === null && at(3, 1200) === null && at(3, 900, true) === null, "and says nothing in overtime or once it's over");
if (failed) { console.log(`${failed} check(s) failed`); process.exit(1); }
console.log("all checks passed");
