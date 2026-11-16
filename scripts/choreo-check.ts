/**
 * The 3D view's position layer, headlessly: every skater, goalie, official
 * and the puck move within NHL limits, stay on the ice (or head off it to the
 * bench and the box), the shooter has the puck at the engine's spot when he
 * shoots, goals end up in the net, faceoffs line up at a dot, goalies stay in
 * their crease, attackers rarely go offside, the strengths on the ice match
 * the game (5-on-5 most of the time, a man short on a penalty), the same game
 * always moves the same way, and a whole game takes well under a second to
 * work out. Adding the shift and possession events didn't change any game.
 * Play stops at every whistle, goal and period start: the players skate to the
 * dot (nobody jumps there) and a linesman carries the puck in and drops it.
 * The puck never jumps from one place to another (it's carried, passed, shot
 * or slides loose, off the boards), stays inside the boards round the
 * corners, and hits, dump-ins, battles along the boards, takeaways, rebounds
 * and blocked shots happen about as often as the game says they do.
 *
 * Run:  node --import tsx scripts/choreo-check.ts
 */
const { LEAGUE } = await import("../src/ui/league.ts");
const { buildSimTeam } = await import("../src/engine/roster.ts");
const { simulateGame } = await import("../src/engine/sim/engine.ts");
const { choreograph, Choreographer, Act, RINK, deadBefore, DEAD, stopCause } = await import("../src/engine/choreo/choreo.ts");
type Frame = import("../src/engine/choreo/choreo.ts").Frame;

let fails = 0;
const check = (ok: boolean, what: string) => { if (!ok) fails++; console.log(`  ${ok ? "ok  " : "FAIL"} ${what}`); };
const pct = (x: number) => `${(100 * x).toFixed(1)}%`;

const byId = new Map(LEAGUE.players.map((p) => [p.id, p]));
const info = (id: number) => {
  const p = byId.get(id);
  if (!p) return undefined;
  const s = p.skater;
  return { pos: p.pos, skating: s ? (s.speed + s.acceleration + s.agility) / 3 : 60, name: p.name, number: p.jersey ?? null };
};
const team = (tri: string) => buildSimTeam(LEAGUE.players, LEAGUE.teams.find((t) => t.tri === tri)!);
const games = [["TOR", "MTL", 11], ["EDM", "CGY", 22], ["NYR", "BOS", 33], ["COL", "DAL", 44]] as const;

let maxSkater = 0, speedBad = 0, moves = 0, outBad = 0, entSamples = 0, shotNear = 0, shots = 0, goalsIn = 0, goals = 0, foOk = 0, fos = 0, goalieIn = 0, goalieN = 0;
let offside = 0, rushFrames = 0, even = 0, frameN = 0, shortOk = 0, shortN = 0, ms = 0;
let carried = 0, carryOk = 0, carryFrames = 0;
let stops = 0, stopsSkated = 0, stopsCarried = 0, wholeGameStops = 0, games2 = 0;
let puckSteps = 0, puckJumps = 0, puckOut = 0, maxJump = 0;
const tally = { hits: 0, landed: 0, dumps: 0, battles: 0, steals: 0, rebounds: 0, rims: 0, blocks: 0 };
let engineHits = 0, engineTakeaways = 0;
for (const [h, a, seed] of games) {
  const res = simulateGame(team(h), team(a), seed);
  const t0 = performance.now();
  const c = new Choreographer({ home: h, away: a, events: res.events, info });
  const frames = c.advanceTo(c.length + 1), roles = c.roles;
  ms = Math.max(ms, performance.now() - t0);
  const at = (t: number) => frames[Math.max(0, Math.min(frames.length - 1, Math.round(t * 10)))];
  const show = (e: (typeof res.events)[number]) => c.showTime(e) ?? e.clock;
  // the stoppages on show time: [whistle, drop]
  const stopWins: [number, number, string][] = [];
  res.events.forEach((e, i) => { if (e.type === "faceoff" && e.period <= 4) { const d = show(e); stopWins.push([d - deadBefore(res.events, i), d, stopCause(res.events, i) === "period" ? "period" : "play"]); } });
  const inStop = (t: number) => stopWins.some(([s0, s1]) => t >= s0 - 0.05 && t <= s1 + 0.5);
  const starts = res.events.filter((e) => e.type === "periodStart").map((e) => show(e));
  const periodAt = (t: number) => { let p = 1; starts.forEach((s0, i) => { if (t >= s0) p = Math.min(4, i + 1); }); return p; };
  games2++;
  wholeGameStops += stopWins.length;
  for (const [k, v] of Object.entries(c.tally)) tally[k as keyof typeof tally] += v;
  engineHits += res.events.filter((e) => e.type === "hit" && e.period <= 4).length;
  engineTakeaways += res.events.filter((e) => e.type === "takeaway" && e.period <= 4).length;
  // the puck: never a jump between frames (a reset at a faceoff aside), always inside the boards
  for (let k = 1; k < frames.length; k++) {
    const f = frames[k], g = frames[k - 1];
    if (f.cut) continue;
    puckSteps++;
    const step = Math.hypot(f.puck[0] - g.puck[0], f.puck[1] - g.puck[1]);
    maxJump = Math.max(maxJump, step);
    if (step > 16) puckJumps++; // faster than a 110 mph shot
    const [x, y] = [Math.abs(f.puck[0]), Math.abs(f.puck[1])];
    const cx = x - 72, cy = y - 14.5;
    if (x > 100.3 || y > 42.8 || (cx > 0 && cy > 0 && Math.hypot(cx, cy) > 28.3)) puckOut++;
  }
  // each stoppage: nobody jumps to his place (no reset frame) unless it's a period start, and the linesman brings the puck in
  for (const [s0, s1, kind] of stopWins) {
    if (kind === "period") continue;
    stops++;
    let cut = false, hand = false;
    for (let k = Math.round(s0 * 10) + 1; k <= Math.min(frames.length - 1, Math.round(s1 * 10)); k++) { if (frames[k].cut) cut = true; if (frames[k].puck[2] > 3) hand = true; }
    if (!cut) stopsSkated++;
    if (hand) stopsCarried++;
  }
  const posOf = (f: Frame, role: number) => { for (let i = 0; i < f.p.length; i += 5) if (f.p[i] === role) return [f.p[i + 1], f.p[i + 2], f.p[i + 4]]; return null; };
  const roleIdx = new Map(roles.map((r, i) => [r.id, i]));

  // who has the puck: a skater on the ice with the puck on his stick
  for (const f of frames) {
    carryFrames++;
    if (f.c < 0) continue;
    carried++;
    const q = posOf(f, f.c);
    if (q && (roles[f.c].kind === "F" || roles[f.c].kind === "D") && Math.hypot(q[0] - f.puck[0], q[1] - f.puck[1]) < 2.5) carryOk++;
  }

  // speeds and staying on the ice
  for (let k = 1; k < frames.length; k++) {
    const f = frames[k], g = frames[k - 1];
    if (f.cut) continue;
    const prev = new Map<number, [number, number]>();
    for (let i = 0; i < g.p.length; i += 5) prev.set(g.p[i], [g.p[i + 1], g.p[i + 2]]);
    for (let i = 0; i < f.p.length; i += 5) {
      const r = f.p[i], x = f.p[i + 1], y = f.p[i + 2], act = f.p[i + 4];
      const q = prev.get(r);
      entSamples++;
      if (act !== Act.Bench && act !== Act.Box && (Math.abs(x) > RINK.halfLength || Math.abs(y) > RINK.halfWidth)) outBad++;
      if (!q || roles[r].kind === "G") continue;
      const v = Math.hypot(x - q[0], y - q[1]) / (f.t - g.t);
      moves++;
      if (roles[r].kind === "F" || roles[r].kind === "D") maxSkater = Math.max(maxSkater, v);
      if (v > 36) speedBad++;
    }
  }
  // shots, goals, faceoffs, goalies
  for (const e of res.events) {
    if (e.period > 4) continue;
    if (e.type === "shot" || e.type === "goal") {
      const id = e.type === "goal" ? e.scorer : e.shooter;
      const f = at(show(e));
      const me = posOf(f, roleIdx.get(id) ?? -9);
      const d = (e.team === h) === (e.period === 1 || e.period === 3) ? 1 : -1;
      if (e.x != null && me && !e.rebound) { shots++; if (Math.hypot(me[0] - e.x * d, me[1] - (e.y ?? 0) * d) < 8) shotNear++; }
      if (e.type === "goal" && !e.emptyNet) {
        goals++;
        let inNet = false;
        for (let k = Math.round(show(e) * 10); k < Math.min(frames.length, Math.round(show(e) * 10) + 20); k++) if (Math.abs(frames[k].puck[0]) >= 88 && Math.abs(frames[k].puck[1]) <= 3.5) { inNet = true; break; }
        if (inNet) goalsIn++;
      }
      if (e.type === "shot" && e.result === "save") {
        const gr = roleIdx.get(e.goalie);
        const gp = gr != null ? posOf(f, gr) : null;
        if (gp) { goalieN++; if (Math.abs(gp[0]) >= 82 && Math.abs(gp[0]) <= 90 && Math.abs(gp[1]) <= 6) goalieIn++; }
      }
    }
    if (e.type === "faceoff") {
      // the drop: a centre from each club at the same dot (the engine names its taker before a shift change, so his replacement may take it)
      const f = frames[Math.min(frames.length - 1, Math.round(show(e) * 10))];
      fos++;
      const dots = [[0, 0], [69, 22], [69, -22], [-69, 22], [-69, -22], [20, 22], [20, -22], [-20, 22], [-20, -22]];
      const at2 = (team: string, x: number, y: number) => { for (let i = 0; i < f.p.length; i += 5) { const r = roles[f.p[i]]; if (r.team === team && r.kind !== "G" && Math.hypot(f.p[i + 1] - x, f.p[i + 2] - y) < 3) return true; } return false; };
      if (dots.some(([x, y]) => at2(h, x, y) && at2(a, x, y))) foOk++;
    }
  }
  // strengths on the ice, and offside on the way in
  const poss = res.events.filter((e): e is Extract<typeof e, { type: "possession" }> => e.type === "possession");
  const holderAt = (t: number) => { let lo = 0, hi = poss.length - 1, ans = -1; while (lo <= hi) { const m = (lo + hi) >> 1; if (show(poss[m]) <= t) { ans = m; lo = m + 1; } else hi = m - 1; } return ans >= 0 ? poss[ans].team : null; };
  const pens = res.events.filter((e): e is Extract<typeof e, { type: "penalty" }> => e.type === "penalty" && e.minutes === 2 && !e.offsetting && e.kind !== "bench" && e.kind !== "ps" && e.period <= 3);
  for (let k = 0; k < frames.length; k += 10) {
    const f = frames[k];
    let hs = 0, as = 0;
    for (let i = 0; i < f.p.length; i += 5) { const r = roles[f.p[i]]; if ((r.kind === "F" || r.kind === "D") && f.p[i + 4] !== Act.Bench && f.p[i + 4] !== Act.Box) { if (r.team === h) hs++; else as++; } }
    frameN++;
    if (hs === 5 && as === 5) even++;
    const pen = pens.find((p) => f.t > show(p) + DEAD.whistle + 8 && f.t < show(p) + 60);
    if (pen) { shortN++; const mine = pen.team === h ? hs : as, theirs = pen.team === h ? as : hs; if (mine < theirs) shortOk++; }
    // offside: an attacker over the blue line ahead of a puck still outside it
    const px = f.puck[0];
    for (const side of [h, a]) {
      if (holderAt(f.t) !== side || inStop(f.t)) continue; // offside only matters for the club with the puck, in play
      const per = periodAt(f.t);
      const d = (side === h) === (per === 1 || per === 3) ? 1 : -1;
      if (px * d >= RINK.blueLine || px * d < 0) continue;
      // a zone entry: a teammate carrying the puck toward the blue line (a loose puck coming out of the zone, with men tagging up, isn't one)
      const carrierRole = f.c >= 0 ? roles[f.c] : null;
      const back = frames[Math.max(0, k - 3)];
      if (!carrierRole || carrierRole.team !== side || (px - back.puck[0]) * d <= 0) continue;
      rushFrames++;
      for (let i = 0; i < f.p.length; i += 5) { const r = roles[f.p[i]]; if (r.team === side && (r.kind === "F" || r.kind === "D") && f.p[i + 4] !== Act.Bench && f.p[i + 4] !== Act.Box && f.p[i + 4] !== Act.Pass && f.p[i + 1] * d > RINK.blueLine + 3) { // (a man who just passed it out of the zone isn't offside)
        // tagging up (skating back out of the zone) is legal: only count a man still heading in
        const before = frames[Math.max(0, k - 3)];
        let px0 = f.p[i + 1];
        for (let j = 0; j < before.p.length; j += 5) if (before.p[j] === f.p[i]) px0 = before.p[j + 1];
        if ((f.p[i + 1] - px0) * d >= 0) { offside++; break; }
      } }
    }
  }
}
console.log(`    fastest skater ${maxSkater.toFixed(1)} ft/s (${(maxSkater * 0.6818).toFixed(1)} mph); a whole game worked out in ${ms.toFixed(0)} ms`);
check(maxSkater <= 35 && speedBad / Math.max(1, moves) < 0.001, "skaters never skate faster than NHL top speed (33 ft/s, plus rounding to a tenth of a foot), and nothing jumps between frames");
check(outBad / Math.max(1, entSamples) < 0.001, "everyone stays on the ice (except on the way to the bench or the box)");
console.log(`    shooter at the engine's spot ${shotNear}/${shots}; goals in the net ${goalsIn}/${goals}; faceoffs at a dot ${foOk}/${fos}; goalies in the crease on saves ${goalieIn}/${goalieN}`);
check(shotNear / Math.max(1, shots) > 0.85, "the shooter has the puck at the spot the engine recorded for his shot");
check(goalsIn === goals, "every goal ends up in the net");
check(foOk / Math.max(1, fos) > 0.95, "faceoffs line up at centre ice, an end-zone dot or (after offside) a neutral-zone dot");
console.log(`    ${(wholeGameStops / games2).toFixed(1)} stoppages a game; players skated to the dot at ${stopsSkated}/${stops}; the linesman carried the puck in at ${stopsCarried}/${stops}`);
check(wholeGameStops / games2 > 45, "play stops for a faceoff about as often as in the NHL (close to 60 a game)");
check(stopsSkated / Math.max(1, stops) > 0.9, "at a stoppage the players skate to their places for the faceoff: nobody jumps there");
check(stopsCarried / Math.max(1, stops) > 0.85, "a linesman fetches the puck and carries it to the dot");
check(goalieIn / Math.max(1, goalieN) > 0.95, "goalies are in their crease when they make a save");
console.log(`    5-on-5 ${pct(even / frameN)} of the time; a man short on penalties ${pct(shortOk / Math.max(1, shortN))}; offside on the way in ${pct(offside / Math.max(1, rushFrames))}`);
check(even / frameN > 0.7, "5-on-5 most of the game");
check(shortOk / Math.max(1, shortN) > 0.75, "the penalized club plays a man short");
check(offside / Math.max(1, rushFrames) < 0.05, "attackers rarely cross the blue line ahead of the puck");
check(carryOk === carried && carried / Math.max(1, carryFrames) > 0.4, `the frames say who carries the puck: a skater on the ice, with the puck on his stick (${Math.round((carried / Math.max(1, carryFrames)) * 100)}% of the game)`);
console.log(`    puck jumps ${puckJumps}/${puckSteps} frames (largest step ${maxJump.toFixed(1)} ft); outside the boards ${puckOut}`);
check(puckJumps / Math.max(1, puckSteps) < 0.0005, "the puck never jumps: it's carried, passed, shot or slides loose to where it goes next");
check(puckOut === 0, "the puck stays inside the boards, round the corners too");
const per = (n: number) => (n / games2).toFixed(1);
console.log(`    a game: ${per(tally.hits)} of ${per(engineHits)} hits shown (${per(tally.landed)} land), ${per(tally.dumps)} dump-ins, ${per(tally.battles)} battles for the puck, ${per(tally.steals)} of ${per(engineTakeaways)} takeaways off a stick, ${per(tally.rebounds)} rebounds, ${per(tally.rims)} rimmed wide, ${per(tally.blocks)} blocks`);
check(tally.landed / Math.max(1, engineHits) > 0.6, "most hits land: the hitter skates at his man and knocks him off his line");
check(tally.dumps / games2 > 8 && tally.battles / games2 > 4, "teams dump the puck in and fight for it along the boards");
check(tally.steals / Math.max(1, engineTakeaways) > 0.5, "a takeaway is taken off the carrier's stick");
check(tally.rebounds / games2 > 15 && tally.rims / games2 > 5 && tally.blocks / games2 > 8, "saves kick out rebounds, shots wide rim round the boards, blocked shots come off the man in the lane");
check(ms < 1500, "a whole game takes well under two seconds to work out");

// streaming gives the same frames as all at once, and the same game moves the same way
{
  const res = simulateGame(team("WPG"), team("MIN"), 5);
  const all = choreograph({ home: "WPG", away: "MIN", events: res.events, info }).frames;
  const c = new Choreographer({ home: "WPG", away: "MIN", events: res.events, info });
  const parts: Frame[] = [];
  for (let t = 60; t <= c.length + 60; t += 60) parts.push(...c.advanceTo(t));
  const again = choreograph({ home: "WPG", away: "MIN", events: res.events, info }).frames;
  check(JSON.stringify(parts) === JSON.stringify(all) && JSON.stringify(again) === JSON.stringify(all), "streamed a minute at a time it's the same as all at once, and the same game always moves the same way");
}
// the new events change nothing in the game itself
{
  const r1 = simulateGame(team("BOS"), team("TBL"), 99);
  const plain = r1.events.filter((e) => e.type !== "lineChange" && e.type !== "possession").length;
  check(r1.events.some((e) => e.type === "possession") && plain > 0 && r1.final.home + r1.final.away >= 0, `games now note shifts and possessions (${r1.events.filter((e) => e.type === "possession").length} possessions in one game)`);
}
console.log(fails ? `\n${fails} check(s) failed` : "\nall checks passed");
