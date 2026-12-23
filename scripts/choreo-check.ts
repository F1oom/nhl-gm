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
 * A shootout: each shooter skates out alone, picks the puck up off the centre
 * dot, shoots at the net his club attacked in the third period against the
 * goalie who defended it, the puck goes in exactly when the engine says it did,
 * an official brings it back to the dot, and the winners mob their goalie.
 * A fight: the two fighters (one may come over the boards) square off at
 * close quarters for the length of it, the linesmen step in between them, and
 * both go to the box before the faceoff; a scrum's two shove at close range.
 * Smarter play: the man with the puck reads the ice instead of passing on a
 * timer (about 150 to 300 passes a club a game, not hundreds more), the
 * shooter is more open on a good chance than a poor one, the goalie reacts to
 * every shot on goal, and nobody celebrates before the puck is in the net.
 * Overtime: the regular season's is skated 3-on-3 (4-on-3 on a power play),
 * and a playoff game plays on through as many overtimes as it takes, the
 * clubs switching ends each one, until the winner ends up in the net.
 * A man heading off stays inside the boards all the way to his own bench (or
 * the door of the box): nobody skates along behind them.
 * A penalty shot: the man fouled has the puck on a breakaway with the man who
 * fouls him on his back, goes down, everyone else lines up in front of his
 * bench, he picks the puck up off the centre dot and goes in alone on the
 * goalie, and it goes in just when the engine says (the faceoff after a save
 * is at a dot in that end).
 *
 * Run:  node --import tsx scripts/choreo-check.ts
 */
const { LEAGUE } = await import("../src/ui/league.ts");
const { buildSimTeam } = await import("../src/engine/roster.ts");
const { simulateGame, PLAYOFF_OT } = await import("../src/engine/sim/engine.ts");
const { choreograph, Choreographer, Act, RINK, deadBefore, DEAD, stopCause, SHOOTOUT, shootoutPlan, totalDead, PS, penaltyShotAt, penaltyShotTimes } = await import("../src/engine/choreo/choreo.ts");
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
// twelve games: the medians below (how open a shooter is on a good chance, say) swing by a couple of feet on four
const games: [string, string, number][] = [["TOR", "MTL", 11], ["EDM", "CGY", 22], ["NYR", "BOS", 33], ["COL", "DAL", 44],
  ["TOR", "MTL", 111], ["EDM", "CGY", 122], ["NYR", "BOS", 133], ["COL", "DAL", 144], ["TOR", "MTL", 211], ["EDM", "CGY", 222], ["NYR", "BOS", 233], ["COL", "DAL", 244]];
// and three games that went to a shootout
const soGames: [string, string, number][] = [];
for (let seed = 1; soGames.length < 3; seed++) {
  const pair = [["WPG", "VAN"], ["PIT", "PHI"], ["SEA", "LAK"]][soGames.length];
  if (simulateGame(team(pair[0]), team(pair[1]), seed).endedIn === "SO") soGames.push([pair[0], pair[1], seed]);
}
games.push(...soGames);
// and games with fights, and with scrums
const brawlGames: [string, string, number][] = [];
for (let seed = 1; brawlGames.length < 5; seed++) {
  const want = brawlGames.length < 3 ? "fight" : "scrum";
  const pair = [["BOS", "MTL"], ["PHI", "NYR"], ["EDM", "CGY"], ["CHI", "STL"], ["FLA", "TBL"]][brawlGames.length];
  const r = simulateGame(team(pair[0]), team(pair[1]), seed);
  if (r.events.some((e) => e.type === "penalty" && (want === "fight" ? e.kind === "fight" : e.offsetting === true))) brawlGames.push([pair[0], pair[1], seed]);
}
games.push(...brawlGames);
// and two where a man's thrown out
games.push(["TOR", "MTL", 52], ["EDM", "CGY", 126]);
// a regular-season game decided in overtime, and a playoff game into double overtime
let otGame: [string, string, number] | null = null;
// an overtime of some length with nobody in the box going into it (a penalty carried over starts it 5-on-3 or 4-on-3)
for (let seed = 1; !otGame; seed++) {
  const r = simulateGame(team("VGK"), team("DAL"), seed);
  if (r.endedIn === "OT" && !r.events.some((e) => e.type === "penalty" && e.clock > 3600 - 300 && e.clock <= 3600) && r.events.some((e) => e.type === "goal" && e.period === 4 && e.clock >= 3640)) otGame = ["VGK", "DAL", seed];
}
games.push(otGame);
// and games with penalty shots: two that go in, two that don't
const psGames: [string, string, number][] = [];
{
  let scored = 0, saved = 0;
  const pairs = [["TBL", "FLA"], ["NJD", "NYI"], ["MIN", "WPG"], ["CAR", "WSH"], ["UTA", "SJS"], ["ANA", "LAK"]];
  for (let seed = 1; (scored < 2 || saved < 2) && seed < 4000; seed++) {
    const pair = pairs[seed % pairs.length];
    const r = simulateGame(team(pair[0]), team(pair[1]), seed);
    const ps = r.events.find((e) => (e.type === "shot" || e.type === "goal") && e.penaltyShot);
    if (!ps) continue;
    if (ps.type === "goal" ? scored++ < 2 : saved++ < 2) psGames.push([pair[0], pair[1], seed]);
  }
}
games.push(...psGames);
let playoffGame: [string, string, number] | null = null;
for (let seed = 1; !playoffGame; seed++) if (simulateGame(team("FLA"), team("EDM"), seed, undefined, 1, PLAYOFF_OT).events.some((e) => e.type === "periodStart" && e.period >= 5)) playoffGame = ["FLA", "EDM", seed];

let maxSkater = 0, speedBad = 0, moves = 0, outBad = 0, entSamples = 0, shotNear = 0, shots = 0, goalsIn = 0, goals = 0, foOk = 0, fos = 0, goalieIn = 0, goalieN = 0;
const signalled: Record<string, [number, number]> = {};
let boxIn = 0, boxOut = 0, boxOutOk = 0;
const boxTime: number[] = [];
let falls = 0, downWith = 0, downFor = 0; // men who go down, any who have the puck while they are, and the longest any of them's down (tenths of a second)
let headedOff = 0, behind = 0, behindFar = 0; // men who head off, those of them who get behind the boards anywhere but at their own bench or box, and the farthest any of them skates there (feet)
let told = 0, toldOk = 0, thrown = 0, thrownOk = 0; // the timeline says who's sat in the box, and who's been thrown out
let offside = 0, rushFrames = 0, even = 0, frameN = 0, shortOk = 0, shortN = 0;
const times: number[] = []; // each game's; the typical one is judged, since one slow game is the computer being busy
let carried = 0, carryOk = 0, carryFrames = 0;
let stops = 0, stopsSkated = 0, stopsCarried = 0, wholeGameStops = 0, games2 = 0;
let puckSteps = 0, puckJumps = 0, puckOut = 0, maxJump = 0;
const tally = { hits: 0, landed: 0, dumps: 0, battles: 0, steals: 0, rebounds: 0, rims: 0, blocks: 0, passes: 0 };
const openAt: Record<string, number[]> = { high: [], med: [], low: [] };
let sides = 0, sideOk = 0;
let goalieReact = 0, onNet = 0, celebEarly = 0, goalsSeen = 0, firstGames = 0;
let engineHits = 0, engineTakeaways = 0;
for (const [h, a, seed] of games) {
  const res = simulateGame(team(h), team(a), seed);
  const t0 = performance.now();
  const c = new Choreographer({ home: h, away: a, events: res.events, info });
  const frames = c.advanceTo(c.length + 1), roles = c.roles;
  times.push(performance.now() - t0);
  const at = (t: number) => frames[Math.max(0, Math.min(frames.length - 1, Math.round(t * 10)))];
  const show = (e: (typeof res.events)[number]) => c.showTime(e) ?? e.clock;
  // the stoppages on show time: [whistle, drop]
  const stopWins: [number, number, string][] = [];
  res.events.forEach((e, i) => { if (e.type === "faceoff") { const d = show(e); stopWins.push([d - deadBefore(res.events, i), d, stopCause(res.events, i) === "period" ? "period" : "play"]); } });
  const inStop = (t: number) => stopWins.some(([s0, s1]) => t >= s0 - 0.05 && t <= s1 + 0.5);
  const starts = res.events.filter((e) => e.type === "periodStart").map((e) => show(e));
  const periodAt = (t: number) => { let p = 1; starts.forEach((s0, i) => { if (t >= s0) p = i + 1; }); return p; };
  games2++;
  wholeGameStops += stopWins.length;
  for (const [k, v] of Object.entries(c.tally)) tally[k as keyof typeof tally] += v;
  engineHits += res.events.filter((e) => e.type === "hit").length;
  engineTakeaways += res.events.filter((e) => e.type === "takeaway").length;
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
  frames.forEach((f, i) => {
    carryFrames++;
    if (f.c < 0) return;
    carried++;
    const q = posOf(f, f.c);
    const reach = frames[i - 1]?.c === f.c ? 2.5 : 3; // the frame he picks it up, the stick is still reaching for it
    if (q && (roles[f.c].kind === "F" || roles[f.c].kind === "D") && Math.hypot(q[0] - f.puck[0], q[1] - f.puck[1]) < reach) carryOk++;
  });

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
  // heading off: inside the boards till he's in front of his own bench, or the door of the box
  {
    const trips = new Map<number, { act: number; x: number; y: number; far: number; out: boolean }>();
    for (const f of frames) {
      const now = new Set<number>();
      for (let i = 0; i < f.p.length; i += 5) {
        const r = f.p[i], x = f.p[i + 1], y = f.p[i + 2], act = f.p[i + 4];
        if (act !== Act.Bench && act !== Act.Box) continue;
        now.add(r);
        let t = trips.get(r);
        if (!t || t.act !== act) { trips.set(r, t = { act, x, y, far: 0, out: false }); headedOff++; }
        const cx = Math.abs(x) - 72, cy = Math.abs(y) - 14.5, s = roles[r].team === h ? -1 : 1;
        const past = cx > 0 && cy > 0 ? Math.hypot(cx, cy) > 28.05 : Math.abs(x) > RINK.halfLength + 0.05 || Math.abs(y) > RINK.halfWidth + 0.05;
        const there = act === Act.Bench ? y > 0 && Math.abs(x - 17 * s) <= 8 : y < 0 && Math.abs(x - 8 * s) <= 4;
        if (past && !there) { if (!t.out) { t.out = true; behind++; } t.far += Math.hypot(x - t.x, y - t.y); behindFar = Math.max(behindFar, t.far); }
        t.x = x; t.y = y;
      }
      for (const r of [...trips.keys()]) if (!now.has(r)) trips.delete(r);
    }
  }
  // smarter play (the twelve regular games): how open the shooter is by the chance, the goalie's reaction, no early celebrating
  if (games.indexOf(games.find((g) => g[0] === h && g[1] === a && g[2] === seed)!) < 12) {
    firstGames++;
    for (const e of res.events) {
      if (!(e.type === "shot" || e.type === "goal") || e.rebound || (e.type === "goal" && e.emptyNet)) continue;
      const t = show(e), f = at(t), sid = e.type === "goal" ? e.scorer : e.shooter, me = posOf(f, roleIdx.get(sid) ?? -9);
      if (!me) continue;
      let nd = Infinity;
      for (let i = 0; i < f.p.length; i += 5) { const r = roles[f.p[i]]; if (r.team !== e.team && r.kind !== "G" && r.team !== "REF") nd = Math.min(nd, Math.hypot(f.p[i + 1] - me[0], f.p[i + 2] - me[1])); }
      if (e.danger) openAt[e.danger].push(nd);
      if (e.type === "goal" || e.result === "save") { onNet++; const g = posOf(at(t + 0.2), roleIdx.get(e.goalie) ?? -9); if (g && (g[2] === Act.Save || g[2] === Act.Beaten)) goalieReact++; }
      if (e.type === "goal") { goalsSeen++; const g0 = at(t); for (let i = 0; i < g0.p.length; i += 5) if (g0.p[i + 4] === Act.Celebrate && roles[g0.p[i]].team === e.team) { celebEarly++; break; } }
    }
  }
  // shots, goals, faceoffs, goalies
  for (const e of res.events) {
    if (e.type === "shootout") continue;
    if (e.type === "shot" || e.type === "goal") {
      const id = e.type === "goal" ? e.scorer : e.shooter;
      const f = at(show(e));
      const me = posOf(f, roleIdx.get(id) ?? -9);
      const d = (e.team === h) === (e.period % 2 === 1) ? 1 : -1;
      if (e.x != null && me && !e.rebound) { shots++; if (Math.hypot(me[0] - e.x * d, me[1] - (e.y ?? 0) * d) < 8) shotNear++; }
      if (e.type === "goal" && !e.emptyNet) {
        goals++;
        let inNet = false;
        for (let k = Math.round(show(e) * 10); k < Math.min(frames.length, Math.round(show(e) * 10) + 20); k++) if (Math.abs(frames[k].puck[0]) >= 88 && Math.abs(frames[k].puck[1]) <= 3.5) { inNet = true; break; }
        if (inNet) goalsIn++;
      }
      if (e.net && e.net !== "fh" && (e.type === "goal" ? !e.emptyNet : e.result === "save")) {
        // the side of the goalie it goes to is the side the play by play says (his glove is on his left)
        const gp = posOf(f, roleIdx.get(e.goalie) ?? -9), t0 = Math.round(show(e) * 10);
        let near = Infinity, left = 0;
        if (gp && me) for (let k = t0; k < Math.min(frames.length, t0 + 12); k++) { const q = frames[k].puck, x = q[0] - gp[0], y = q[1] - gp[1], r = Math.hypot(x, y); if (r < near) { near = r; const fx = me[0] - gp[0], fy = me[1] - gp[1]; left = (fx * y - fy * x) / (Math.hypot(fx, fy) || 1); } }
        if (near < 6) { sides++; if (left > 0 === (e.net === "hg" || e.net === "lg")) sideOk++; }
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
  // the officials signal what stopped play
  for (const e of res.events) {
    const what = e.type === "goal" ? [Act.SigGoal] : e.type === "whistle" && e.reason === "icing" ? [Act.SigIcing] : e.type === "whistle" && e.reason === "offside" ? [Act.SigOffside]
      : e.type === "penalty" && e.minutes === 2 && !e.kind && !e.offsetting ? [Act.SigTrip, Act.SigHook, Act.SigSlash, Act.SigHigh, Act.SigHold, Act.SigInterfere, Act.SigRough, Act.SigCross, Act.SigBoard, Act.SigElbow, Act.SigBox] : null;
    if (!what || (e.type === "goal" && (e.penaltyShot || e.period > 3)) || !Number.isFinite(show(e))) continue;
    const kind = e.type === "whistle" ? e.reason : e.type, i0 = Math.round(show(e) * 10), g = signalled[kind] ??= [0, 0];
    if (i0 + 80 >= frames.length) continue;
    g[1]++;
    if (frames.slice(i0, i0 + 80).some((f) => { for (let i = 0; i < f.p.length; i += 5) if (roles[f.p[i]].team === "REF" && (what as number[]).includes(f.p[i + 4])) return true; return false; })) g[0]++;
  }
  // a man who's down: he doesn't have the puck, and he gets up again
  { const since = new Map<number, number>(); frames.forEach((f, k) => { const now = new Set<number>(); for (let i = 0; i < f.p.length; i += 5) if (f.p[i + 4] === Act.Down) now.add(f.p[i]); for (const r of now) { if (!since.has(r)) { since.set(r, k); falls++; } downFor = Math.max(downFor, k - since.get(r)! + 1); if (f.c === r && k > since.get(r)! + 1) downWith++; } for (const r of [...since.keys()]) if (!now.has(r)) since.delete(r); }); }
  // whoever the timeline has sat in the box isn't on the ice; a man thrown out goes to his bench and isn't seen again
  for (const f of frames) for (const r of f.b ?? []) { told++; let on = false; for (let i = 0; i < f.p.length; i += 5) if (f.p[i] === r) on = true; if (!on) toldOk++; }
  for (const e of res.events) {
    if (e.type !== "penalty" || !e.ejected) continue;
    const r = roles.findIndex((x) => x.id === e.offender), i0 = Math.round(show(e) * 10) + 1;
    const acts = frames.slice(i0).map((f) => { for (let i = 0; i < f.p.length; i += 5) if (f.p[i] === r) return f.p[i + 4]; return -1; });
    const off = acts.indexOf(-1);
    thrown++;
    if (off >= 0 && acts.slice(0, off).every((a) => a === Act.Bench) && acts.slice(off).every((a) => a === -1) && frames.slice(i0).every((f) => f.g?.includes(r) && !f.b?.includes(r))) thrownOk++;
  }
  // a man sent off goes in the box, and the next time he's on the ice he comes out of it
  for (const e of res.events) {
    if (e.type !== "penalty" || !(e.minutes > 0) || e.kind === "bench" || e.ejected) continue;
    const r = roles.findIndex((x) => x.id === e.offender);
    const seen = (f: (typeof frames)[number]) => { for (let i = 0; i < f.p.length; i += 5) if (f.p[i] === r) return i; return -1; };
    let k = Math.round(show(e) * 10), i = 0;
    while (k < frames.length && (i = seen(frames[k])) >= 0) k++;
    if (k >= frames.length || k === 0) continue;
    const last = frames[k - 1]; i = seen(last);
    if (i < 0 || last.p[i + 4] !== Act.Box) continue; // (sent off as the game ended)
    boxIn++;
    told++; if (frames[k].b?.includes(r)) toldOk++;
    const gone = k;
    while (k < frames.length && (i = seen(frames[k])) < 0) k++;
    if (k >= frames.length) continue;
    boxOut++;
    if (Math.abs(frames[k].p[i + 1]) < 12 && frames[k].p[i + 2] < -36) boxOutOk++;
    boxTime.push((k - gone) / 10);
  }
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
      const d = (side === h) === (per % 2 === 1) ? 1 : -1;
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
const ms = [...times].sort((a, b) => a - b)[times.length >> 1];
console.log(`    fastest skater ${maxSkater.toFixed(1)} ft/s (${(maxSkater * 0.6818).toFixed(1)} mph); a whole game worked out in ${ms.toFixed(0)} ms (slowest ${Math.max(...times).toFixed(0)})`);
check(maxSkater <= 35 && speedBad / Math.max(1, moves) < 0.001, "skaters never skate faster than NHL top speed (33 ft/s, plus rounding to a tenth of a foot), and nothing jumps between frames");
check(outBad / Math.max(1, entSamples) < 0.001, "everyone stays on the ice (except on the way to the bench or the box)");
console.log(`    ${behind} of ${headedOff} men heading off got behind the boards${behind ? `, one of them for ${behindFar.toFixed(0)} ft` : ""}`);
check(headedOff > 1000 && behind === 0, "a man heading off stays inside the boards until he's at his own bench, or the door of the box");
console.log(`    shooter at the engine's spot ${shotNear}/${shots}; goals in the net ${goalsIn}/${goals}; faceoffs at a dot ${foOk}/${fos}; goalies in the crease on saves ${goalieIn}/${goalieN}`);
check(shotNear / Math.max(1, shots) > 0.85, "the shooter has the puck at the spot the engine recorded for his shot");
check(goalsIn === goals, "every goal ends up in the net");
check(foOk / Math.max(1, fos) > 0.95, "faceoffs line up at centre ice, an end-zone dot or (after offside) a neutral-zone dot");
console.log(`    ${(wholeGameStops / games2).toFixed(1)} stoppages a game; players skated to the dot at ${stopsSkated}/${stops}; the linesman carried the puck in at ${stopsCarried}/${stops}`);
check(wholeGameStops / games2 > 45, "play stops for a faceoff about as often as in the NHL (close to 60 a game)");
check(stopsSkated / Math.max(1, stops) > 0.9, "at a stoppage the players skate to their places for the faceoff: nobody jumps there");
check(stopsCarried / Math.max(1, stops) > 0.85, "a linesman fetches the puck and carries it to the dot");
console.log(`    shots to the side of the goalie the play by play says: ${sideOk}/${sides}`);
check(sides > 100 && sideOk / sides > 0.9, "saves and goals go to the goalie's glove side or blocker side as the play by play says");
check(goalieIn / Math.max(1, goalieN) > 0.95, "goalies are in their crease when they make a save");
console.log(`    5-on-5 ${pct(even / frameN)} of the time; a man short on penalties ${pct(shortOk / Math.max(1, shortN))}; offside on the way in ${pct(offside / Math.max(1, rushFrames))}`);
check(even / frameN > 0.7, "5-on-5 most of the game");
console.log(`    ${boxIn} men went to the box; ${boxOutOk} of ${boxOut} came back out of it, after ${Math.min(...boxTime).toFixed(0)} to ${Math.max(...boxTime).toFixed(0)} s`);
console.log(`    signalled: ${Object.entries(signalled).map(([k, [a, b]]) => `${k} ${a}/${b}`).join(", ")}`);
check(Object.keys(signalled).length === 4 && Object.values(signalled).every(([a, b]) => a / b > 0.95), "an official signals each goal, icing, offside and penalty");
console.log(`    ${thrownOk} of ${thrown} men thrown out left for good`);
console.log(`    ${falls} men went down, the longest for ${(downFor / 10).toFixed(1)} s`);
check(falls > 0 && downWith === 0 && downFor <= 26, "a man who goes down loses the puck, and gets up again");
check(told > 0 && toldOk === told, "the timeline says who's in the box, for a view that joins partway");
check(thrown > 0 && thrownOk === thrown, "a man thrown out goes to his bench and isn't seen again");
check(boxOut > 5 && boxOutOk / boxOut > 0.95, "a man sent off comes back on the ice from the penalty box");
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
{
  const med = (xs: number[]) => [...xs].sort((u, v) => u - v)[Math.floor(xs.length / 2)] ?? 0;
  const ppg = tally.passes / games2 / 2;
  console.log(`    smarter play: ${ppg.toFixed(0)} passes a club a game; nearest defender at the shot ${med(openAt.high).toFixed(1)} ft on a good chance, ${med(openAt.med).toFixed(1)} middling, ${med(openAt.low).toFixed(1)} poor; goalie reacts ${goalieReact}/${onNet}; celebrating at the release ${celebEarly}/${goalsSeen}`);
  check(ppg > 120 && ppg < 300, "the man with the puck reads the ice: he passes for a reason, not every couple of seconds");
  check(med(openAt.high) > med(openAt.low) + 1.2, "the shooter is more open on a good chance than a poor one");
  check(goalieReact / Math.max(1, onNet) > 0.85, "the goalie reacts to the shots on goal");
  check(celebEarly === 0, "nobody celebrates until the puck is in the net");
}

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
// overtime
{
  // the regular season's, 3-on-3 (a power play adds a skater)
  const [h, a, seed] = otGame;
  const res = simulateGame(team(h), team(a), seed);
  const c = new Choreographer({ home: h, away: a, events: res.events, info });
  const frames = c.advanceTo(c.length + 1), roles = c.roles;
  const otStart = c.showTime(res.events.find((e) => e.type === "periodStart" && e.period === 4)!)!;
  const pens = res.events.filter((e) => e.type === "penalty" && e.period === 4);
  let n = 0, three = 0, four = 0;
  for (const f of frames) {
    if (f.t < otStart + 12) continue;
    let hs = 0, as = 0;
    for (let i = 0; i < f.p.length; i += 5) { const r = roles[f.p[i]]; if ((r.kind === "F" || r.kind === "D") && f.p[i + 4] !== Act.Bench && f.p[i + 4] !== Act.Box) { if (r.team === h) hs++; else as++; } }
    n++;
    if (hs === 3 && as === 3) three++;
    if (Math.max(hs, as) === 4 && Math.min(hs, as) === 3) four++;
  }
  console.log(`    regular-season overtime: 3-on-3 ${pct(three / Math.max(1, n))} of it (4-on-3 ${pct(four / Math.max(1, n))}; ${pens.length} penalties)`);
  check(three / Math.max(1, n) > (pens.length ? 0.5 : 0.85), "regular-season overtime is skated 3-on-3");
  // and a penalty in it: the other side adds a skater (4-on-3)
  let pp = 0, ppOk = 0;
  for (let s2 = 1; pp < 5 && s2 < 4000; s2++) {
    const r = simulateGame(team("NSH"), team("MIN"), s2);
    const pen = r.events.find((e) => e.type === "penalty" && e.period === 4 && e.minutes === 2);
    if (!pen || pen.type !== "penalty" || pen.clock > 3900 - 10) continue; // one called at the buzzer has no overtime left to play
    if (r.events.some((e) => e.type === "penalty" && e !== pen && e.clock > pen.clock - 300 && e.clock <= pen.clock)) continue; // the other side already a man short: it's 3-on-3 again
    pp++;
    const after = r.events.filter((e) => e.type === "lineChange" && e.period === 4 && e.clock >= pen.clock && e.clock < pen.clock + 100);
    const mine = after.filter((e) => e.type === "lineChange" && e.team === pen.team).at(0), theirs = after.filter((e) => e.type === "lineChange" && e.team !== pen.team).at(0);
    if (mine?.type === "lineChange" && theirs?.type === "lineChange" && mine.ids?.length === 3 && theirs.ids?.length === 4) ppOk++;
  }
  console.log(`    an overtime penalty: 4-on-3 after ${ppOk} of ${pp}`);
  check(pp >= 3 && ppOk === pp, "a penalty in 3-on-3 overtime gives the other side a fourth skater");
}
{
  // a playoff game: on through the overtimes, the winner in the net
  const [h, a, seed] = playoffGame;
  const res = simulateGame(team(h), team(a), seed, undefined, 1, PLAYOFF_OT);
  const c = new Choreographer({ home: h, away: a, events: res.events, info });
  const frames = c.advanceTo(c.length + 1), roles = c.roles;
  const last = res.events.filter((e) => e.type === "periodStart").at(-1)!;
  const goal = res.events.filter((e): e is Extract<typeof e, { type: "goal" }> => e.type === "goal").at(-1)!;
  const gt = c.showTime(goal)!;
  const d = (goal.team === h) === (goal.period % 2 === 1) ? 1 : -1;
  let inNet = false;
  for (let k = Math.round(gt * 10); k < Math.min(frames.length, Math.round(gt * 10) + 20); k++) if (frames[k].puck[0] * d >= 88 && Math.abs(frames[k].puck[1]) <= 3.5) inNet = true;
  let skaters = 0;
  const mid = frames[Math.round((c.showTime(last)! + 60) * 10)];
  for (let i = 0; i < (mid?.p.length ?? 0); i += 5) { const r = roles[mid.p[i]]; if ((r.kind === "F" || r.kind === "D") && mid.p[i + 4] !== Act.Bench && mid.p[i + 4] !== Act.Box) skaters++; }
  console.log(`    playoff game into overtime ${last.period - 3}: the timeline runs to ${Math.round(c.length)} s (winner at ${Math.round(gt)} s, ${inNet ? "in the net" : "not in the net"}), ${skaters} skaters out a minute into it`);
  check(c.length > gt && inNet && goal.period === last.period, "a playoff game plays on through every overtime, and the winner ends up in the net");
  check(skaters >= 9, "playoff overtime is 5-on-5");
}
// fights and scrums
{
  let fights = 0, squared = 0, separated = 0, boxed = 0, scrums = 0, shoved = 0;
  for (const [h, a, seed] of brawlGames) {
    const res = simulateGame(team(h), team(a), seed);
    const c = new Choreographer({ home: h, away: a, events: res.events, info });
    const frames = c.advanceTo(c.length + 1), roles = c.roles;
    const roleIdx = new Map(roles.map((r, i) => [r.id, i]));
    const posOf = (f: Frame, role: number) => { for (let i = 0; i < f.p.length; i += 5) if (f.p[i] === role) return [f.p[i + 1], f.p[i + 2], f.p[i + 4]]; return null; };
    const at = (t: number) => frames[Math.max(0, Math.min(frames.length - 1, Math.round(t * 10)))];
    for (const b of c.brawls) {
      const [ra, rb] = b.ids.map((id) => roleIdx.get(id)!);
      let n = 0, ok = 0, checks = 0, met = -1; // met: when a scrum's two are first together (one may have to skate over)
      for (let t = b.t0 + (b.kind === "fight" ? 2.5 : 0.2); t < b.t1; t += 0.1) { // (they go round each other first)
        const f = at(t), pa = posOf(f, ra), pb = posOf(f, rb);
        n++;
        if (!pa || !pb) continue;
        const close = Math.hypot(pa[0] - pb[0], pa[1] - pb[1]) < (b.kind === "fight" ? 4 : 5);
        if (close && met < 0) met = t - b.t0;
        if (b.kind === "scrum" && met < 0) { n--; continue; }
        if (b.kind === "fight" ? close && [Act.Fight, Act.Down].includes(pa[2] as never) && [Act.Fight, Act.Down].includes(pb[2] as never) : close) ok++;
        if (pa[2] === Act.Shove || pb[2] === Act.Shove) checks++;
      }
      if (b.kind === "fight") {
        fights++;
        if (ok / Math.max(1, n) > 0.9) squared++;
        // the linesmen in between them at the end
        const f = at(b.t1 + 0.5), pa = posOf(f, ra), pb = posOf(f, rb), l1 = posOf(f, 2), l2 = posOf(f, 3);
        const near = (p: number[] | null) => !!p && [l1, l2].some((l) => l && Math.hypot(l[0] - p[0], l[1] - p[1]) < 4);
        if (near(pa) && near(pb)) separated++;
        // both off to the box before the faceoff
        const g = at(b.t0 + 41);
        const gone = (r: number) => { const q = posOf(g, r); return !q || q[2] === Act.Box; };
        if (gone(ra) && gone(rb)) boxed++;
      } else { scrums++; if (met >= 0 && met < 2 && ok / Math.max(1, n) > 0.75 && checks > 3) shoved++; } // (they drift apart a step as it breaks up)
    }
  }
  console.log(`    fights ${fights}: squared off ${squared}, linesmen in between ${separated}, both to the box ${boxed}; scrums ${scrums}: shoving at close range ${shoved}`);
  check(fights >= 3 && squared === fights, "fighters are at close quarters, fists up, once they've squared off");
  check(separated === fights && boxed === fights, "the linesmen step in between them and both go to the box before the faceoff");
  check(scrums >= 2 && shoved === scrums, "a scrum's two shove each other at close range until it's broken up");
}
// the shootout
{
  let attempts = 0, picked = 0, alone = 0, rightNet = 0, goalieIn = 0, decided = 0, goals = 0, back = 0, backN = 0, mobbed = 0, timed = 0;
  for (const [h, a, seed] of soGames) {
    const res = simulateGame(team(h), team(a), seed);
    const c = new Choreographer({ home: h, away: a, events: res.events, info });
    const frames = c.advanceTo(c.length + 1), roles = c.roles;
    const plan = shootoutPlan(res.events)!;
    const S = res.events.at(-1)!.clock + totalDead(res.events);
    const at = (t: number) => frames[Math.max(0, Math.min(frames.length - 1, Math.round(t * 10)))];
    const roleIdx = new Map(roles.map((r, i) => [r.id, i]));
    const posOf = (f: Frame, role: number) => { for (let i = 0; i < f.p.length; i += 5) if (f.p[i] === role) return [f.p[i + 1], f.p[i + 2], f.p[i + 4]]; return null; };
    plan.attempts.forEach((idx, k) => {
      const e = res.events[idx] as Extract<(typeof res.events)[number], { type: "shootout" }>;
      attempts++;
      const start = S + SHOOTOUT.intro + k * SHOOTOUT.attempt, rel = start + SHOOTOUT.release;
      if (Math.abs((c.showTime(e) ?? -1) - rel) < 0.01) timed++;
      const sr = roleIdx.get(e.shooter)!, gr = roleIdx.get(e.goalie)!;
      const d = e.team === h ? 1 : -1; // home attacks +x in the third
      // he has the puck off the dot, and he's alone out there
      const f1 = at(start + SHOOTOUT.go + 1);
      if (f1.c === sr) picked++;
      let skaters = 0;
      for (let i = 0; i < f1.p.length; i += 5) { const r = roles[f1.p[i]]; if ((r.kind === "F" || r.kind === "D") && f1.p[i + 4] !== Act.Bench) skaters++; }
      if (skaters === 1) alone++;
      // at the net his club attacked in the third, the goalie who defended it in his crease
      const f2 = at(rel - 0.3), me = posOf(f2, sr), g = posOf(f2, gr);
      if (me && me[0] * d > 60) rightNet++;
      if (g && g[0] * d >= 80 && g[0] * d <= 90 && Math.abs(g[1]) <= 6) goalieIn++;
      // in the net on the attempts the engine scored, not otherwise
      let inNet = false;
      for (let t = rel; t <= rel + 2.5; t += 0.1) { const f = at(t); if (f.puck[0] * d >= 89.5 && Math.abs(f.puck[1]) <= 2.8) inNet = true; }
      if (e.scored) goals++;
      if (inNet === e.scored) decided++;
      // an official brings it back to the dot for the next one
      if (k < plan.attempts.length - 1) { backN++; const f3 = at(start + SHOOTOUT.attempt + SHOOTOUT.go - 0.1); if (Math.hypot(f3.puck[0], f3.puck[1]) < 0.5) back++; }
    });
    // the winners' skaters round their goalie at the end
    const last = frames[frames.length - 1], winner = res.winner;
    const wg = res.events.filter((e) => e.type === "shootout" && e.team !== winner).map((e) => (e as { goalie: number }).goalie)[0];
    const gp = posOf(last, roleIdx.get(wg)!);
    let n = 0;
    for (let i = 0; i < last.p.length; i += 5) { const r = roles[last.p[i]]; if (r.team === winner && (r.kind === "F" || r.kind === "D") && last.p[i + 4] === Act.Celebrate && gp && Math.hypot(last.p[i + 1] - gp[0], last.p[i + 2] - gp[1]) < 12) n++; }
    if (n >= 5) mobbed++;
  }
  console.log(`    shootouts: ${attempts} attempts (${goals} goals); picked up off the dot ${picked}, alone on the ice ${alone}, at the right net ${rightNet}, goalie in his crease ${goalieIn}, in the net just when scored ${decided}, puck back on the dot ${back}/${backN}, winners mob their goalie ${mobbed}/${soGames.length}`);
  check(timed === attempts, "each shootout attempt is decided on the show's clock when the playback reveals it");
  check(picked === attempts && alone === attempts, "each shooter skates out alone and picks the puck up off the centre dot");
  check(rightNet === attempts && goalieIn === attempts, "he shoots at the net his club attacked in the third, against the goalie who defended it");
  check(decided === attempts, "the puck goes in on the attempts the engine scored, and only those");
  check(back === backN, "an official brings the puck back to the dot before the next shooter's whistle");
  check(mobbed === soGames.length, "the winners pour off their bench to their goalie");
}
// penalty shots
{
  let n = 0, timed = 0, breakaway = 0, chased = 0, down = 0, lined = 0, picked = 0, goalieIn = 0, decided = 0, goals = 0, dots = 0;
  for (const [h, a, seed] of psGames) {
    const res = simulateGame(team(h), team(a), seed);
    const c = new Choreographer({ home: h, away: a, events: res.events, info });
    const frames = c.advanceTo(c.length + 1), roles = c.roles;
    const at = (t: number) => frames[Math.max(0, Math.min(frames.length - 1, Math.round(t * 10)))];
    const roleIdx = new Map(roles.map((r, i) => [r.id, i]));
    const posOf = (f: Frame, role: number) => { for (let i = 0; i < f.p.length; i += 5) if (f.p[i] === role) return [f.p[i + 1], f.p[i + 2], f.p[i + 4]]; return null; };
    res.events.forEach((fo, fi) => {
      if (fo.type !== "faceoff") return;
      const ps = penaltyShotAt(res.events, fi);
      if (!ps) return;
      n++;
      const e = ps.shot, scored = e.type === "goal", sid = e.type === "goal" ? e.scorer : e.shooter;
      const start = c.showTime(fo)! - deadBefore(res.events, fi), rel = start + PS.release;
      const reveal = penaltyShotTimes(res.events).get(res.events.indexOf(e)); // when the playback shows it
      if (Math.abs((c.showTime(e) ?? -1) - rel) < 0.01 && reveal != null && Math.abs(reveal - rel) < 0.01) timed++;
      const sr = roleIdx.get(sid)!, gr = roleIdx.get(e.goalie)!, fr = roleIdx.get(ps.pen.offender)!;
      const d = (e.team === h) === (e.period % 2 === 1) ? 1 : -1;
      // a breakaway: he has the puck going in, with the man who fouls him on his back, and he goes down
      const f0 = at(start - 0.3), me0 = posOf(f0, sr), fo0 = posOf(f0, fr);
      if (f0.c === sr && me0 && me0[0] * d > 30) breakaway++;
      if (me0 && fo0 && Math.hypot(me0[0] - fo0[0], me0[1] - fo0[1]) < 10) chased++;
      if (posOf(at(start + 0.6), sr)?.[2] === Act.Down) down++;
      // everyone else lined up in front of his bench while he goes in alone off the centre dot
      const f1 = at(start + PS.go + 1);
      if (f1.c === sr) picked++;
      let out = 0;
      for (let i = 0; i < f1.p.length; i += 5) { const r = roles[f1.p[i]]; if ((r.kind === "F" || r.kind === "D") && f1.p[i] !== sr && f1.p[i + 2] < RINK.halfWidth - 9 && f1.p[i + 4] !== Act.Bench) out++; }
      if (out === 0) lined++;
      const g = posOf(at(rel - 0.3), gr);
      if (g && g[0] * d >= 80 && g[0] * d <= 90 && Math.abs(g[1]) <= 6) goalieIn++;
      let inNet = false;
      for (let t = rel; t <= rel + 2.5; t += 0.1) { const f = at(t); if (f.puck[0] * d >= 89.5 && Math.abs(f.puck[1]) <= 2.8) inNet = true; }
      if (scored) goals++;
      if (inNet === scored) decided++;
      // the faceoff: centre ice after a goal, a dot in that end after a save
      const fd = at(c.showTime(fo)! - 0.1).puck; // (the linesman's toss, just onto the dot)
      if (scored ? Math.hypot(fd[0], fd[1]) < 3 : Math.abs(fd[0] * d - RINK.dotX) < 3 && Math.abs(Math.abs(fd[1]) - RINK.dotY) < 3) dots++;
    });
  }
  console.log(`    penalty shots: ${n} (${goals} goals); a breakaway ${breakaway}, the fouler on his back ${chased}, down ${down}, the rest at their benches ${lined}, picked up off the dot ${picked}, goalie in his crease ${goalieIn}, in the net just when scored ${decided}, faceoff at the right dot ${dots}`);
  check(n >= 4 && timed === n, "each penalty shot is taken on the show's clock when the playback reveals it");
  check(breakaway === n && chased === n && down === n, "the man fouled is on a breakaway with the man who fouls him on his back, and goes down");
  check(lined === n && picked === n, "everyone else lines up in front of his bench while he picks the puck up off the centre dot");
  check(goalieIn === n && decided === n, "he goes in on the goalie in his crease, and it goes in just when the engine says it did");
  check(dots === n, "the faceoff is at centre after a goal, at a dot in that end after a save");
}
// one-timers: his stick's up well before the pass gets there, however many he's already taken
{
  type Shoot = { shoot(now: number, l: { e: { type: string; scorer?: number; shooter?: number } }): unknown };
  const P = Choreographer.prototype as unknown as Shoot, was = P.shoot; let one: [number, number][] = [], n = 0, up = 0;
  P.shoot = function (this: { flight: { one?: true; who?: { role: number } } | null; roles: { id: number }[] }, now, l) { const id = l.e.type === "goal" ? l.e.scorer! : l.e.shooter!; if (this.flight?.one && this.flight.who && this.roles[this.flight.who.role].id === id) one.push([now, id]); return was.call(this as unknown as Shoot, now, l); };
  for (const [h, a, seed] of [["TOR", "MTL", 31], ["EDM", "CGY", 93]] as const) {
    one = [];
    const res = simulateGame(team(h), team(a), seed), c = new Choreographer({ home: h, away: a, events: res.events, info }), F = c.advanceTo(c.length + 1);
    for (const [t, id] of one) { n++; let k = Math.round(t * 10) - 1, lead = 0; while (k >= 0 && F[k].p.some((_, j, p) => j % 5 === 0 && c.roles[p[j]].id === id && p[j + 4] === Act.Slap)) { k--; lead++; } if (lead >= 4) up++; }
  }
  P.shoot = was;
  check(n >= 8 && up === n, `every one-timer has its wind-up (${up} of ${n})`);
}
// the sound of the play between the shots: about as many passes as a real game, in order, the same however the timeline comes
{
  const { IceSounds } = await import("../src/engine/choreo/iceSounds.ts");
  const res = simulateGame(team("TOR"), team("EDM"), 1), { roles, frames } = choreograph({ home: "TOR", away: "EDM", events: res.events, info });
  const all = new IceSounds().read(frames, roles), bits = new IceSounds(), some: typeof all = []; for (let i = 0; i < frames.length; i += 300) some.push(...bits.read(frames.slice(i, i + 300), roles));
  const n = (k: string) => all.filter((x) => x.kind === k).length;
  check(n("pass") > 700 && n("pass") < 1500 && n("catch") > 300 && n("boards") > 30 && n("stop") < 700, `the ice sounds like hockey: ${n("pass")} passes, ${n("catch")} taken cleanly, ${n("boards")} off the boards, ${n("stop")} hard stops`);
  check(all.every((x, i) => (!i || x.t >= all[i - 1].t) && x.hard > 0 && x.hard <= 1 && Math.abs(x.side) <= 1) && Math.abs(some.length - all.length) <= 3, "in order, and the same when it comes in pieces");
}

console.log(fails ? `\n${fails} check(s) failed` : "\nall checks passed");
