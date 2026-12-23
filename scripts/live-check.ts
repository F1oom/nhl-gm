/**
 * Live coaching, headlessly: a game coached in steps is the same game when
 * nobody touches it; it waits at intermissions; timeouts, goalie changes,
 * pulled goalies and a new system do what they say; the AI coach reacts; and
 * live games (regular season and playoffs) count like any other.
 *
 * Run:  node --import tsx scripts/live-check.ts
 */
const mem = new Map<string, string>();
(globalThis as { localStorage?: unknown }).localStorage = {
  getItem: (k: string) => mem.get(k) ?? null, setItem: (k: string, v: string) => void mem.set(k, v), removeItem: (k: string) => void mem.delete(k),
  clear: () => mem.clear(), key: () => null, length: 0,
};
const { LEAGUE } = await import("../src/ui/league.ts");
const { buildSimTeams, simDay, simRegularSeason } = await import("../src/engine/season/season.ts");
const { simulateGame, startGame, PLAYOFF_OT } = await import("../src/engine/sim/engine.ts");
const { aiAtBreak, benchRead } = await import("../src/engine/liveCoach.ts");
const { DEFAULT_TACTICS } = await import("../src/engine/tactics.ts");
const { xgModel } = await import("../src/engine/sim/xg.ts");

let fails = 0;
const check = (ok: boolean, what: string) => { if (!ok) fails++; console.log(`  ${ok ? "ok  " : "FAIL"} ${what}`); };
const teams = buildSimTeams(LEAGUE.players, LEAGUE.teams, { tactics: Object.fromEntries(LEAGUE.teams.map((t) => [t.tri, DEFAULT_TACTICS])) });
const T = (tri: string) => teams.get(tri)!;

// 1. same game when nobody touches it
let same = 0;
for (let i = 0; i < 40; i++) {
  const a = simulateGame(T("TOR"), T("MTL"), 500 + i);
  const live = startGame(T("TOR"), T("MTL"), 500 + i);
  live.holdAtBreaks();
  while (!live.done) { live.advance(live.gameClock + 17); if (live.onBreak) live.resume(); }
  const b = live.result!;
  if (a.final.home === b.final.home && a.final.away === b.final.away && a.events.length === b.events.length && a.endedIn === b.endedIn) same++;
}
check(same === 40, `a live game left alone is the same game as a simmed one (${same}/40)`);

// 2. intermissions
const g = startGame(T("TOR"), T("MTL"), 77);
g.holdAtBreaks();
g.advance(5000);
check(g.onBreak && g.gameClock === 1200 && g.liveEvents.at(-1)?.type === "periodEnd", `waits at the first intermission (clock ${g.gameClock})`);
g.advance(5000);
check(g.gameClock === 1200, "and stays there until the coaches are done");
g.resume(); g.advance(5000);
check(g.onBreak && g.gameClock === 2400, "then plays to the second intermission");
const read = benchRead(g, "home");
console.log(`  bench read: ${read.join(" | ")}`);
check(read.length > 0, "the bench has a read at the break");

// 3. coaching moves
const c = startGame(T("TOR"), T("MTL"), 91);
c.holdAtBreaks();
c.advance(600);
check(c.callTimeout("home") && !c.callTimeout("home"), "one timeout a game");
check(c.liveEvents.some((e) => e.type === "coach" && e.text.includes("timeout")), "the timeout shows in the play-by-play");
check(c.changeGoalie("home"), "the backup goes in");
while (!c.done) { c.advance(Infinity); c.resume(); }
const tg = c.result!.home.goalies;
console.log(`  goalies: ${tg.map((x) => `${x.name} ${Math.round(x.toiSeconds / 60)} min ${x.decision ?? "no decision"}`).join(", ")}`);
check(tg.length === 2 && tg.filter((x) => x.decision).length === 1, "both goalies played; only one gets the decision");

// a pulled goalie: down after two, pull with half the 3rd left, many games
let en = 0, pulledGames = 0;
for (let i = 0; i < 200; i++) {
  const p = startGame(T("CHI"), T("COL"), 3000 + i);
  p.holdAtBreaks();
  p.advance(2400 + 600); p.resume(); p.advance(2400 + 600);
  const sc = p.scoreNow;
  if (sc.home >= sc.away) { p.advance(Infinity); continue; }
  pulledGames++;
  p.callGoalie("home", true);
  check.length; // (keep the loop quiet)
  while (!p.done) { p.advance(Infinity); p.resume(); }
  en += p.result!.events.filter((e) => e.type === "goal" && e.emptyNet && e.team === "COL").length;
}
console.log(`  pulling the goalie with 10 minutes left when trailing: ${en} empty-net goals against in ${pulledGames} games`);
check(pulledGames > 30 && en / pulledGames > 0.4, "pulling the goalie early gives up empty-netters");

// a new system in the 3rd: down two after two, go offensive vs stay put
function thirdPeriod(change: boolean) {
  let gf = 0, ga = 0, xf = 0, xa = 0, n = 0;
  for (let i = 0; i < 3000; i++) { // enough third periods to see the difference through the noise (it is small)
    const s = startGame(T("BUF"), T("TBL"), 8000 + i);
    s.holdAtBreaks();
    s.advance(Infinity); s.resume(); s.advance(Infinity);
    const before = s.scoreNow;
    if (change) s.setTactics("home", { style: "offensive", forecheck: "aggressive" }, "opens it up");
    s.resume(); s.advance(3600);
    const after = s.scoreNow;
    gf += after.home - before.home; ga += after.away - before.away; n++;
    s.resume(); s.advance(Infinity);
    // the third period's chances, weighed by where they came from (5-on-5 rates; empty nets left out)
    for (const e of s.result?.events ?? []) {
      if (e.period !== 3 || !((e.type === "shot" && e.result !== "block") || (e.type === "goal" && !e.emptyNet)) || e.x == null || !e.shotType) continue;
      const x = xgModel({ x: e.x, y: e.y ?? 0, type: e.shotType }, "EV");
      if (e.team === "BUF") xf += x; else xa += x;
    }
  }
  return { gf: gf / n, ga: ga / n, xf: xf / n, xa: xa / n };
}
const stay = thirdPeriod(false), open = thirdPeriod(true);
console.log(`  3rd period: goals ${stay.gf.toFixed(2)}-${stay.ga.toFixed(2)}, xG ${stay.xf.toFixed(2)}-${stay.xa.toFixed(2)} as you were; goals ${open.gf.toFixed(2)}-${open.ga.toFixed(2)}, xG ${open.xf.toFixed(2)}-${open.xa.toFixed(2)} opened up`);
// the chances are the steady signal: about 0.03 to 0.04 more xG a period. Goals follow by about as much, which 3000 periods can't
// separate from the noise (0.00 to 0.02 more, seed set to seed), so they're only held to not dropping
check(open.xf >= stay.xf + 0.02 && open.gf >= stay.gf - 0.03, "opening the game up in the third creates more chances for you (and no fewer goals)");
// ...and costs you at the other end: over whole games, an offensive system gives up more dangerous chances (odd-man rushes)
function xgAgainst(style: "offensive" | "balanced") {
  const buf = { ...T("BUF"), tactics: { ...T("BUF").tactics, style, adaptive: false } };
  let xa = 0, ga = 0;
  for (let i = 0; i < 1000; i++) { const r = simulateGame(buf, T("TBL"), 31000 + i); xa += r.away.xg ?? 0; ga += r.away.goals; }
  return { xa: xa / 1000, ga: ga / 1000 };
}
const bal = xgAgainst("balanced"), off = xgAgainst("offensive");
console.log(`  a whole game against Tampa Bay: ${bal.xa.toFixed(2)} xG against (${bal.ga.toFixed(2)} goals) balanced, ${off.xa.toFixed(2)} (${off.ga.toFixed(2)}) offensive`);
check(off.xa > bal.xa * 1.05 && off.ga > bal.ga, "an offensive system gives up more at the other end: odd-man rushes mean better chances against");

// the AI coach: a shelled goalie comes out at the break
let swapped = 0, tries = 0;
for (let i = 0; i < 300 && tries < 40; i++) {
  const s = startGame(T("SJS"), T("COL"), 12000 + i);
  s.holdAtBreaks(); s.advance(Infinity);
  const b = s.bench("home");
  if (!(b.goalie.shots - b.goalie.saves >= 4 && b.goalie.saves / Math.max(1, b.goalie.shots) < 0.84)) continue;
  tries++;
  aiAtBreak(s, "home");
  if (s.bench("home").goalie.id !== b.goalie.id) swapped++;
}
check(tries > 0 && swapped === tries, `the AI pulls a shelled goalie at the break (${swapped}/${tries})`);

// 4. in the season
const { useGm } = await import("../src/ui/store.ts");
const { getSeason, simWith, startLiveGame, startLivePlayoff, finishLiveGame, liveGame, leaveLiveGame, canResumeLive, noteLiveClock: noteClock } = await import("../src/ui/season/seasonSession.ts");
const G = () => useGm.getState();
G().setTeam("TOR");
const season = getSeason(G().seasonEpoch, G().seasonYear);
const mine = season.schedule.filter((x) => x.homeTri === "TOR" || x.awayTri === "TOR")[2];
const gpBefore = (season.records.TOR?.gp ?? 0);
const lg = startLiveGame(mine.id, "test")!;
{ // a reload mid-game: the save knows the game was started, so starting it again gives a new seed (beta review 2, B-09)
  const { SEASON_SAVE_KEY } = await import("../src/ui/store.ts");
  const saved = JSON.parse(mem.get(SEASON_SAVE_KEY) ?? "{}");
  check(saved.liveTries?.[`g${mine.id}`] === 1, "a live game's start is saved with the season, so a reload can't replay it event for event");
}
const night = season.schedule.filter((x) => x.day === mine.day);
check(!!lg && !mine.result && night.filter((x) => x !== mine).every((x) => !!x.result), "the night's other games are played; yours waits for you");
check(season.schedule[season.nextGame].day === mine.day, "the season stays on that night until your game ends");
{ // a reload mid-game picks it up where you were, call for call (beta review B-09)
  const { noteLiveClock } = await import("../src/ui/season/seasonSession.ts");
  lg.sim.advance(500); lg.sim.setTactics(lg.you, { style: "defensive" }, "goes to a trap"); lg.sim.callTimeout(lg.you);
  lg.sim.advance(1300); lg.sim.resume(); lg.sim.setTactics(lg.you, { forecheck: "aggressive" }); lg.sim.advance(1500);
  noteLiveClock(1450);
  const seen = JSON.stringify(lg.sim.liveEvents.filter((e) => e.clock <= 1450));
  const recs = JSON.stringify(season.records);
  const S2 = (await import("../src/ui/season/seasonSession.ts?reload" as string)) as typeof import("../src/ui/season/seasonSession.ts");
  S2.getSeason(G().seasonEpoch, G().seasonYear); // the page comes back: the season from the save
  check(S2.canResumeLive(`g${mine.id}`), "after a reload, your game is there to pick up");
  const lg2 = S2.startLiveGame(mine.id, "test")!;
  const again = JSON.stringify(lg2.sim.liveEvents.filter((e) => e.clock <= 1450));
  check(again === seen && lg2.resumeAt === 1450, `picked up, it's the same game to the second you'd watched (${lg2.sim.liveEvents.filter((e) => e.clock <= 1450).length} events, from ${lg2.resumeAt})`);
  check(JSON.stringify(S2.peekSeason()!.records) === recs, "and the night's other games aren't played again");
  lg.sim.setTactics(lg.you, { style: "balanced" });
}
lg.sim.advance(Infinity); lg.sim.callTimeout(lg.you); lg.sim.resume();
finishLiveGame();
check(!mem.get((await import("../src/ui/store.ts")).SEASON_SAVE_KEY + ".live"), "once it counts, there's nothing left to pick up");
const r = season.records.TOR;
check(!!mine.result && r.gp === gpBefore + 3 && !liveGame(), `your game counts (TOR ${r.w}-${r.l}-${r.otl})`);
check(season.schedule[season.nextGame].day > mine.day, "and the season moves on");
check(!!season.boxes[`R${mine.id}`] && (season.planLog ?? []).some((x) => x.key === `R${mine.id}`), "box score and plan log kept");
const nextMine = season.schedule.find((x) => !x.result && (x.homeTri === "TOR" || x.awayTri === "TOR"))!;
startLiveGame(nextMine.id, "left open");
simWith((s) => simDay(s));
check(!!nextMine.result && !liveGame(), "a live game left open counts before anything else is played");
{ // left with the browser's Back (its screen gone, not closed): saved to pick up, as after a reload, not played out (B-69)
  const third = season.schedule.find((x) => !x.result && (x.homeTri === "TOR" || x.awayTri === "TOR"))!;
  const gp0 = season.records.TOR.gp;
  const lb = startLiveGame(third.id, "back")!;
  lb.sim.advance(800); noteClock(780);
  const seen = JSON.stringify(lb.sim.liveEvents.filter((e) => e.clock <= 780));
  leaveLiveGame(lb);
  check(!liveGame() && !third.result && canResumeLive(`g${third.id}`), "left with Back, the game isn't played out, and it's there to pick up");
  const lb2 = startLiveGame(third.id, "back")!;
  check(!!lb2 && !third.result && season.records.TOR.gp === gp0 && lb2.resumeAt === 780 && JSON.stringify(lb2.sim.liveEvents.filter((e) => e.clock <= 780)) === seen, `picking it up opens it where you were (from ${lb2?.resumeAt}), with nothing counted`);
  lb2.sim.advance(Infinity); lb2.sim.resume(); finishLiveGame();
  check(!!third.result && season.records.TOR.gp === gp0 + 1, "and finished, it counts once");
}
{ // left partway, then simmed instead of picked up: the rest of that same game, calls and all, not a new one (B-70)
  const nextTor = (s: typeof season) => s.schedule.find((x) => !x.result && (x.homeTri === "TOR" || x.awayTri === "TOR"))!;
  const sims: [string, (s: typeof season, id: number) => void][] = [
    ["Sim it", (s, id) => { const g = s.schedule.find((x) => x.id === id)!; while (s.phase === "regular" && !g.result) simDay(s); }],
    ["Sim a day", (s) => { simDay(s); }],
    ["Sim a week", (s) => { const end = s.schedule[s.nextGame].day + 7; while (s.phase === "regular" && s.schedule[s.nextGame].day < end) simDay(s); }],
  ];
  const score = (g: { result?: { homeGoals: number; awayGoals: number; endedIn: string } }) => `${g.result?.homeGoals}-${g.result?.awayGoals} ${g.result?.endedIn}`;
  for (const [name, run] of sims) {
    const g = nextTor(season), gp0 = season.records.TOR.gp;
    const lb = startLiveGame(g.id, "left")!;
    lb.sim.advance(700); lb.sim.setTactics(lb.you, { style: "defensive" }, "goes to a trap"); lb.sim.advance(1500); lb.sim.resume(); lb.sim.advance(1900); noteClock(1880);
    leaveLiveGame(lb);
    simWith(() => {}); // something that plays no games
    check(!g.result && canResumeLive(`g${g.id}`), `${name}: until something plays it, it's still there to pick up`);
    const rest = lb.sim; // the game you were watching, played out by itself
    while (!rest.done) { rest.resume(); rest.advance(Infinity); }
    const want = `${rest.result!.final.home}-${rest.result!.final.away} ${rest.result!.endedIn}`;
    simWith((s) => run(s, g.id));
    check(score(g) === want && !canResumeLive(`g${g.id}`) && (name === "Sim a week" || season.records.TOR.gp === gp0 + 1), `${name} plays out the game you left (${score(g)}, and left alone it ends ${want})`);
  }
  { // the same after a reload
    const { SEASON_SAVE_KEY } = await import("../src/ui/store.ts");
    const g = nextTor(season);
    const lb = startLiveGame(g.id, "reloaded")!;
    lb.sim.advance(900); lb.sim.setTactics(lb.you, { forecheck: "aggressive" }); lb.sim.advance(1100); noteClock(1090); leaveLiveGame(lb);
    const keep = new Map(mem);
    const S4 = (await import("../src/ui/season/seasonSession.ts?reload-sim" as string)) as typeof import("../src/ui/season/seasonSession.ts");
    S4.getSeason(G().seasonEpoch, G().seasonYear);
    S4.simWith((s) => { simDay(s); });
    const g4 = S4.peekSeason()!.schedule.find((x) => x.id === g.id)!;
    while (!lb.sim.done) { lb.sim.resume(); lb.sim.advance(Infinity); }
    check(score(g4) === `${lb.sim.result!.final.home}-${lb.sim.result!.final.away} ${lb.sim.result!.endedIn}`, `after a reload too (${score(g4)})`);
    for (const k of [SEASON_SAVE_KEY, SEASON_SAVE_KEY + ".live", SEASON_SAVE_KEY + ".liveSetup"]) { const v = keep.get(k); if (v == null) mem.delete(k); else mem.set(k, v); }
    simWith((s) => { simDay(s); }); // and this session's own copy moves on
  }
}

// playoffs
simWith((s) => simRegularSeason(s));
const po = season.playoffs!;
const { simPlayoffNightExcept, recordSeriesGame, finishPlayoffNight } = await import("../src/engine/season/playoffs.ts");
const inIt = po.rounds[0].some((s) => s.high === "TOR" || s.low === "TOR");
const club = inIt ? "TOR" : po.rounds[0][0].high; // Toronto, or any playoff club if they missed
const games0 = po.rounds[0].map((s) => s.games.length);
const mySeries = po.rounds[0].find((s) => s.high === club || s.low === club)!;
let finish: () => void;
if (inIt) {
  const lp = startLivePlayoff()!;
  check(!!lp && lp.playoff && lp.sim.liveEvents.length === 0, "a playoff game is ready to coach");
  { // reloaded mid-game: the other series don't play another game (beta review B-09)
    const S3 = (await import("../src/ui/season/seasonSession.ts?reload-playoff" as string)) as typeof import("../src/ui/season/seasonSession.ts");
    S3.getSeason(G().seasonEpoch, G().seasonYear);
    const lp3 = S3.startLivePlayoff();
    const po3 = S3.peekSeason()!.playoffs!;
    check(!!lp3 && po3.rounds[0].every((s, i) => (s.high === club || s.low === club ? s.games.length === games0[i] : s.games.length === games0[i] + 1)), "a playoff game picked up after a reload doesn't play the other series again");
  }
  finish = finishLiveGame;
} else {
  console.log(`  (Toronto missed the playoffs in this run: coaching ${club}'s game through the same steps)`);
  const setup = simPlayoffNightExcept(season, club)!;
  const sim = startGame(setup.home, setup.away, setup.seed, setup.hurt, setup.intensity, PLAYOFF_OT);
  sim.holdAtBreaks();
  check(sim.liveEvents.length === 0, "a playoff game is ready to coach");
  finish = () => { while (!sim.done) { sim.advance(Infinity); sim.resume(); } recordSeriesGame(season, setup, sim.result!); finishPlayoffNight(season); };
}
check(po.rounds[0].every((s, i) => (s === mySeries ? s.games.length === games0[i] : s.games.length === games0[i] + 1)), "the other series play their games first");
finish();
check(mySeries.games.length === games0[po.rounds[0].indexOf(mySeries)] + 1, "your playoff game counts in the series");
{ // a playoff game left partway, then the night simmed: the rest of that game, and the others don't play twice (B-70)
  const { simPlayoffDay } = await import("../src/engine/season/playoffs.ts");
  const was = G().teamTri;
  const open = po.rounds[0].find((s) => !s.winner)!;
  useGm.setState({ teamTri: open.high });
  const n0 = po.rounds[0].map((s) => s.games.length), won = po.rounds[0].map((s) => !!s.winner), at = po.rounds[0].indexOf(open);
  const lp = startLivePlayoff()!;
  lp.sim.advance(1000); noteClock(980); leaveLiveGame(lp);
  simWith((s) => simPlayoffDay(s));
  while (!lp.sim.done) { lp.sim.resume(); lp.sim.advance(Infinity); }
  const last = open.games.at(-1)!;
  check(open.games.length === n0[at] + 1 && last.homeGoals === lp.sim.result!.final.home && last.awayGoals === lp.sim.result!.final.away, `a playoff game left partway is played out by "Sim a game" (${last.homeGoals}-${last.awayGoals})`);
  check(po.rounds[0].every((s, i) => i === at || s.games.length === n0[i] + (won[i] ? 0 : 1)), "and the other series play once that night, not twice");
  useGm.setState({ teamTri: was });
}
// 9. a timeout in the 3D view: at the next whistle both clubs go to their benches, and they're back in time for the draw
{
  const { Choreographer, TIMEOUT, deadBefore, timeoutAt, timeoutFrom } = await import("../src/engine/choreo/choreo.ts");
  const { stopPlan } = await import("../src/engine/choreo/broadcast.ts");
  const t = startGame(T("TOR"), T("MTL"), 91), plain = startGame(T("TOR"), T("MTL"), 91);
  for (const x of [t, plain]) { x.advance(600); if (x === t) x.callTimeout("home"); x.advance(5000); }
  const evs = t.liveEvents, at = evs.map((_, k) => k).filter((k) => evs[k].type === "faceoff" && timeoutAt(evs, k));
  check(at.length === 1 && evs[at[0]].clock >= 600 && timeoutAt(evs, at[0]) === "TOR" && !plain.liveEvents.some((e, k) => e.type === "faceoff" && timeoutAt(plain.liveEvents, k)), "it's taken once, at the first whistle after it's called");
  const byId = new Map(LEAGUE.players.map((p) => [p.id, p]));
  const ch = new Choreographer({ home: "TOR", away: "MTL", events: evs, info: (id) => { const p = byId.get(id); return p ? { pos: p.pos, skating: 75, name: p.name } : undefined; } });
  const frames = ch.advanceTo(ch.length + 1), drop = ch.showTime(evs[at[0]])!, dead = deadBefore(evs, at[0]), from = drop - dead + timeoutFrom(dead);
  const men = (when: number) => { const f = frames[Math.round(when * 10)], out: { side: string; x: number; y: number }[] = []; for (let k = 0; k < f.p.length; k += 5) { const r = ch.roles[f.p[k]]; if (r.kind === "F" || r.kind === "D") out.push({ side: r.team as string, x: f.p[k + 1], y: f.p[k + 2] }); } return out.filter((m) => Math.abs(m.y) < 42); };
  const there = men(drop - TIMEOUT.back - 1), home = there.filter((m) => m.side === "TOR"), away = there.filter((m) => m.side === "MTL");
  check(home.length >= 4 && away.length >= 4 && home.every((m) => m.y > 30 && m.x < -5 && m.x > -29) && away.every((m) => m.y > 30 && m.x > 5 && m.x < 29), `both clubs are at their benches (${home.length} and ${away.length} skaters)`);
  const f = evs[at[0]], dot = frames[Math.round((drop - 0.2) * 10)].puck, near = men(drop - 0.2).filter((m) => Math.hypot(m.x - dot[0], m.y - dot[1]) < 22).length;
  check(f.type === "faceoff" && near >= 8, `and lined up again for the faceoff (${near} round the dot)`);
  const plan = stopPlan(evs, at[0], drop, "TOR", (e) => ch.showTime(e));
  check(plan.cause === "goal" || (plan.cause === "timeout" && plan.team === "home" && Math.abs(plan.from - from) < 0.01), "the director cuts to the bench that called it");
}

// 10. the coaches' own timeouts, as the NHL's use them: about three in ten of those they have, mostly late and by the club that's behind (never yours: that's your call)
{
  const tris = LEAGUE.teams.map((t) => t.tri); let games = 0, calls = 0, late = 0, behind = 0, twice = 0, unshown = 0, mine = 0;
  const { timeoutAt } = await import("../src/engine/choreo/choreo.ts");
  for (let k = 0; k < 900; k++) {
    const h = tris[k % 32], a = tris[(k * 7 + 3 + Math.floor(k / 32)) % 32]; if (h === a) continue;
    const ev = simulateGame(T(h), T(a), 9000 + k).events, goals: Record<string, number> = { [h]: 0, [a]: 0 }, used: Record<string, number> = {}; games++;
    ev.forEach((e) => { if (e.type === "goal") goals[e.team]++; if (e.type !== "coach" || e.text !== "calls a timeout") return; calls++; if (e.period === 3 && e.clock >= 3300) late++; if (goals[e.team] < goals[e.team === h ? a : h]) behind++; used[e.team] = (used[e.team] ?? 0) + 1; if (used[e.team] > 1) twice++; });
    unshown += Object.keys(used).filter((tri) => !ev.some((e, j) => e.type === "faceoff" && timeoutAt(ev, j) === tri)).length;
  }
  for (let k = 0; k < 60; k++) { const g = startGame(T("TOR"), T("MTL"), 700 + k); g.coachChallenges("home"); g.ownTimeout("home"); while (!g.done) { g.advance(Infinity); if (g.pendingReview) g.decideChallenge(false); } mine += g.liveEvents.filter((e) => e.type === "coach" && e.team === "TOR" && e.text === "calls a timeout").length; }
  const share = calls / games / 2;
  check(share > 0.26 && share < 0.37 && twice === 0, `coaches use about three timeouts in ten, never two in a game (${(share * 100).toFixed(0)}% of ${games * 2})`);
  check(late / calls > 0.55 && behind / calls > 0.7, `most in the last five minutes (${((late / calls) * 100).toFixed(0)}%), by the club that's behind (${((behind / calls) * 100).toFixed(0)}%)`);
  check(unshown === 0, "each is taken at the stoppage it's called in");
  check(mine === 0, "the club you're coaching never calls its own");
}

console.log(fails ? `\n${fails} check(s) failed` : "\nall checks passed");
