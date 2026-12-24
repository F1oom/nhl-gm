/**
 * Shootouts, headlessly: a game you're coaching stops after overtime for you to name your shooters; they go in that order,
 * then the best finishers left; only men dressed tonight shoot; leaving the order alone changes nothing; picked up after a
 * reload it's the same shootout; and the season's shootout records add up.
 *
 * Run:  node --import tsx scripts/shootout-check.ts
 */
const mem = new Map<string, string>();
(globalThis as { localStorage?: unknown }).localStorage = {
  getItem: (k: string) => mem.get(k) ?? null, setItem: (k: string, v: string) => void mem.set(k, v), removeItem: (k: string) => void mem.delete(k),
  clear: () => mem.clear(), key: () => null, length: 0,
};
const { LEAGUE } = await import("../src/ui/league.ts");
const { buildSimTeam } = await import("../src/engine/roster.ts");
const { simulateGame, startGame } = await import("../src/engine/sim/engine.ts");
const { accumulate, accumulateShootout } = await import("../src/engine/season/season.ts");
type Ev = import("../src/engine/sim/events.ts").GameEvent;
type So = Extract<Ev, { type: "shootout" }>;

let failed = 0, n = 0;
const check = (ok: boolean, name: string, note = "") => { n++; if (!ok) failed++; console.log(`${ok ? "  ok  " : "FAILED"} ${name}${note ? ` (${note})` : ""}`); };
const team = (x: string) => buildSimTeam(LEAGUE.players, LEAGUE.teams.find((t) => t.tri === x)!);
const H = team("TOR"), A = team("BOS"), sos = (evs: readonly Ev[]) => evs.filter((e): e is So => e.type === "shootout");

// games that go to one
const seeds: number[] = [], played: ReturnType<typeof simulateGame>[] = [];
for (let s = 1; seeds.length < 40 && s < 3000; s++) { const r = simulateGame(H, A, s); if (r.endedIn === "SO") { seeds.push(s); played.push(r); } }
check(seeds.length === 40, "plenty of games go to a shootout", `seeds up to ${seeds.at(-1)}`);

/** Coach one to the end of overtime. */
const toShootout = (seed: number) => { const g = startGame(H, A, seed); g.holdAtBreaks(); while (!g.done && !g.beforeShootout) { g.advance(Infinity); if (g.onBreak && !g.beforeShootout) g.resume(); } return g; };
const finish = (g: ReturnType<typeof startGame>) => { g.resume(); g.advance(Infinity); return g.result!; };

console.log("Naming your shooters");
let stopped = 0, same = 0, spoiled = 0;
for (const [i, s] of seeds.entries()) { const g = toShootout(s); if (g.beforeShootout && g.scoreNow.home === g.scoreNow.away) stopped++; if (sos(g.liveEvents).length || g.liveEvents.at(-1)!.type !== "periodEnd") spoiled++; if (JSON.stringify(finish(g).events) === JSON.stringify(played[i].events)) same++; }
check(stopped === 40 && !spoiled, "the game stops after overtime, before the first shot");
check(same === 40, "leave the order alone and it plays out just as it would have");
let inOrder = 0, theirs = 0, long = 0;
for (const [i, s] of seeds.entries()) {
  const g = toShootout(s), all = g.shootoutBench("home").shooters, pick = [...all].reverse().slice(0, 4).map((p) => p.id);
  g.setShooters("home", pick);
  const want = [...pick, ...all.filter((p) => !pick.includes(p.id)).sort((x, y) => y.finishing - x.finishing).map((p) => p.id)];
  const ev = sos(finish(g).events), mine = ev.filter((e) => e.team === "TOR").map((e) => e.shooter), opp = (l: So[]) => l.filter((e) => e.team === "BOS").map((e) => e.shooter);
  if (mine.length > 4) long++;
  // (somebody else of the same rating may go first)
  const fin = (id: number) => all.find((p) => p.id === id)!.finishing;
  if (mine.every((id, k) => (k < 4 ? id === want[k] : fin(id) === fin(want[k])))) inOrder++;
  const a = opp(ev), b = opp(sos(played[i].events)); if (a.slice(0, b.length).join() === b.slice(0, a.length).join()) theirs++;
}
check(inOrder === 40 && long > 0, "yours go in the order you name, then the best finishers left", `${long} went past your four`);
check(theirs === 40, "and theirs is still their coach's");
const g = seeds.map(toShootout).find((x) => !x.shootoutBench("home").out.length && !x.shootoutBench("away").out.length)!, b = g.shootoutBench("home");
check(b.first && !g.shootoutBench("away").first && b.rounds === 3 && b.named === 5 && b.goalie.id === g.bench("away").goalie.id, "the home side shoots first, over three rounds, with the lineup's five named");
const byFin = [...b.shooters].sort((x, y) => y.finishing - x.finishing);
check(byFin[0].chance > byFin.at(-1)!.chance && b.shooters.every((p) => p.chance >= 0.1 && p.chance <= 0.6), "a better finisher has a better chance", `${Math.round(byFin[0].chance * 100)}% to ${Math.round(byFin.at(-1)!.chance * 100)}%`);

console.log("\nWho can shoot");
const dressed = new Set([...H.lineup.forwardLines.flat(), ...H.lineup.defensePairs.flat()]);
check(b.shooters.length === 18 && b.shooters.every((p) => dressed.has(p.id)), "only the eighteen skaters dressed tonight");
const scratch = H.skaterPool.find((id) => !dressed.has(id));
if (scratch != null) { const h = { ...H, lineup: { ...H.lineup, shootout: [scratch, ...H.lineup.shootout!] } }; let shot = 0; for (const s of seeds) if (sos(simulateGame(h, A, s).events).some((e) => e.shooter === scratch)) shot++; check(shot === 0, "a scratched player named in the lineup's order doesn't"); }

{ // a man in the box when overtime ends
  const { boxAt } = await import("../src/engine/sim/penaltyBox.ts"); let games = 0, shot = 0, told = 0;
  for (let s = 5000; games < 12 && s < 12000; s++) {
    const r = simulateGame(H, A, s); if (r.endedIn !== "SO") continue;
    const end = r.events.find((e) => e.type === "periodEnd" && e.period === 4)!.clock, box = boxAt(r.events, end).map((x) => x.offender); if (!box.length) continue;
    games++; const ev = sos(r.events); if (ev.some((e) => box.includes(e.shooter))) shot++;
    const g = toShootout(s); if (box.every((id) => !g.shootoutBench("home").shooters.concat(g.shootoutBench("away").shooters).some((p) => p.id === id)) && [...g.shootoutBench("home").out, ...g.shootoutBench("away").out].filter((x) => x.box).length === box.length) told++;
  }
  check(games === 12 && !shot && told === 12, "nor anyone still in the penalty box when overtime ended", `${games} games`);
}

console.log("\nPicked up after a reload");
let match = 0;
for (const s of seeds.slice(0, 10)) {
  const one = toShootout(s), pick = one.shootoutBench("home").shooters.slice(6, 9).map((p) => p.id), at = one.stepCount; one.setShooters("home", pick);
  const again = startGame(H, A, s); again.holdAtBreaks(); again.replayTo(at); again.setShooters("home", pick);
  if (again.beforeShootout && JSON.stringify(finish(again).events) === JSON.stringify(finish(one).events)) match++;
}
check(match === 10, "it's back before the shootout, and the same from there");

{ // the same through the season's save: the page reloaded with the card up, then again once the shooters are named
  const { useGm } = await import("../src/ui/store.ts");
  type Session = typeof import("../src/ui/season/seasonSession.ts");
  const S1 = await import("../src/ui/season/seasonSession.ts"), G = () => useGm.getState(); G().setTeam("TOR");
  const season = S1.getSeason(G().seasonEpoch, G().seasonYear);
  let done = false, before = false, after = false, tries = 0;
  while (!done && tries < 60) {
    const next = season.schedule.find((x) => !x.result && (x.homeTri === "TOR" || x.awayTri === "TOR")); if (!next) break;
    const lg = S1.startLiveGame(next.id, "test")!; tries++;
    while (!lg.sim.done && !lg.sim.beforeShootout) { lg.sim.advance(Infinity); if (lg.sim.onBreak && !lg.sim.beforeShootout) lg.sim.resume(); }
    if (lg.sim.done) { S1.finishLiveGame(); continue; }
    done = true; S1.noteLiveClock(lg.sim.gameClock);
    const reload = async (n: number) => { const S = (await import(`../src/ui/season/seasonSession.ts?so${n}` as string)) as Session; S.getSeason(G().seasonEpoch, G().seasonYear); return S.startLiveGame(next.id, "test")!; };
    const two = await reload(1);
    before = two.sim.beforeShootout && JSON.stringify(two.sim.liveEvents) === JSON.stringify(lg.sim.liveEvents);
    const pick = two.sim.shootoutBench(two.you).shooters.slice(5, 9).map((p) => p.id);
    two.sim.setShooters(two.you, pick); two.sim.resume(); two.sim.advance(Infinity);
    const three = await reload(2); while (!three.sim.done) { three.sim.resume(); three.sim.advance(Infinity); }
    const mine = sos(three.sim.result!.events).filter((e) => e.team === "TOR").map((e) => e.shooter);
    after = JSON.stringify(three.sim.result!.events) === JSON.stringify(two.sim.result!.events) && mine.slice(0, 4).join() === pick.slice(0, mine.length).join();
  }
  check(done && before, "reloaded with the shootout waiting, your season's game is still waiting there", `game ${tries} went to one`);
  check(done && after, "reloaded once your shooters are named, they're still the ones who shoot");
}

console.log("\nThe season's records");
const stats: Parameters<typeof accumulate>[0] = {}; let shots = 0, goals = 0;
for (const r of [...played, simulateGame(H, A, 1)]) { accumulate(stats, r.home, "TOR"); accumulate(stats, r.away, "BOS"); accumulateShootout(stats, r); for (const e of sos(r.events)) { shots++; if (e.scored) goals++; } }
const sum = (goalie: boolean, k: 0 | 1) => Object.values(stats).filter((s) => (s.pos === "G") === goalie).reduce((t, s) => t + (s.so?.[k] ?? 0), 0);
check(sum(false, 0) === shots && sum(true, 0) === shots && sum(false, 1) === goals && sum(true, 1) === goals && shots > 200, "every attempt and goal is on a shooter and on a goalie", `${goals} of ${shots}, ${Math.round((goals / shots) * 100)}%`);
const never = Object.values(stats).filter((s) => s.pos !== "G" && !s.so).length, took = new Set(played.flatMap((r) => sos(r.events).map((e) => e.shooter))).size;
check(never > 0 && never + took === Object.values(stats).filter((s) => s.pos !== "G").length, "and nothing on anyone who hasn't taken one", `${took} took one, ${never} never did; the longest went ${Math.max(...played.map((r) => Math.ceil(sos(r.events).length / 2)))} rounds`);
for (const t of ["home", "away"] as const) { const x = g.shootoutBench(t); console.log(`  ${t} on ${x.goalie.name}: ${x.shooters.slice(0, 5).map((p) => Math.round(p.chance * 100)).join(" ")}`); }

console.log(failed ? `\n${failed} of ${n} FAILED` : `\nAll ${n} checks passed`);
process.exit(failed ? 1 : 0);
