/**
 * What the 3D view must never show, over whole games: men left standing on the ice after a scrum, the puck in (or through) the net
 * when it isn't a goal, a play that should be offside, a scorer nowhere near the puck, and anybody skating through a goalie.
 *   node --import tsx scripts/ontheice-check.ts
 */
import type { SimTeam } from "../src/engine/sim/engine.ts";
const { LEAGUE } = await import("../src/ui/league.ts");
const { buildSimTeam } = await import("../src/engine/roster.ts");
const { simulateGame } = await import("../src/engine/sim/engine.ts");
const { Choreographer, RINK } = await import("../src/engine/choreo/choreo.ts");

let failed = 0;
const check = (ok: boolean, what: string) => { console.log(`  ${ok ? "ok  " : "FAIL"} ${what}`); if (!ok) failed++; };
const byId = new Map(LEAGUE.players.map((p) => [p.id, p]));
const info = (id: number) => { const p = byId.get(id); if (!p) return undefined; const s = p.skater; return { pos: p.pos, skating: s ? (s.speed + s.acceleration + s.agility) / 3 : 60, name: p.name, number: p.jersey ?? null }; };
const teams = new Map<string, SimTeam>();
const team = (tri: string) => { let t = teams.get(tri); if (!t) teams.set(tri, (t = buildSimTeam(LEAGUE.players, LEAGUE.teams.find((x) => x.tri === tri)!))); return t; };

// games with scrums, empty-net goals and a penalty shot among them, and one that goes to a shootout
const games: [string, string, number][] = [["WPG", "COL", 2073], ["NYR", "BOS", 1740], ["CBJ", "TBL", 4219], ["EDM", "FLA", 9010], ["MIN", "WPG", 8]];
for (let seed = 1; games.length < 6; seed++) if (simulateGame(team("SEA"), team("LAK"), seed).endedIn === "SO") games.push(["SEA", "LAK", seed]);

const inNet = ([x, y, z]: number[]) => Math.abs(x) > RINK.goalLine + 0.12 && Math.abs(x) < RINK.goalLine + 3.4 && Math.abs(y) < 3.05 && z < 4.1;
let stray = 0, scrums = 0, ghosts = 0, unmarked = 0, goals = 0, lit = 0, across = 0, entries = 0, offsides = 0, shots = 0, far = 0, scored = 0, scoredFar = 0, seconds = 0, secondFar = 0, through = 0, placed = 0, long = 0, goalsLong = 0, secondLong = 0;
for (const [h, a, seed] of games) {
  const res = simulateGame(team(h), team(a), seed);
  // (it looks inside the choreographer: who's meant to be out there, and what each shot is)
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const c = new Choreographer({ home: h, away: a, events: res.events, info }) as any;
  const shoot = c.shoot.bind(c);
  c.shoot = (now: number, l: { e: { type: string; scorer: number; shooter: number; rebound?: boolean; team: string; period: number; x?: number; y?: number } }) => {
    const p = c.ent(l.e.type === "goal" ? l.e.scorer : l.e.shooter), off = p ? Math.hypot(p.x - c.puck[0], p.y - c.puck[1]) > 8 : true;
    shots++; if (off) far++;
    if (l.e.rebound) { seconds++; if (off) secondFar++; } else if (l.e.type === "goal") { scored++; if (off) scoredFar++; }
    // how far out it's taken from, against where the game has it
    if (l.e.x != null) {
      const d = c.dir(c.sideOf(l.e.team), l.e.period), out = (x: number, y: number) => Math.hypot(89 - x, y); placed++;
      if (Math.abs(out(c.puck[0] * d, c.puck[1]) - out(l.e.x, l.e.y ?? 0)) > 20) { long++; if (l.e.rebound) secondLong++; else if (l.e.type === "goal") goalsLong++; }
    }
    shoot(now, l);
  };
  scrums += res.events.filter((e, i) => e.type === "faceoff" && res.events.slice(Math.max(0, i - 12), i).some((x) => x.type === "penalty" && x.offsetting && x.clock === e.clock)).length;
  const real = res.events.filter((e) => e.type === "goal" || (e.type === "shootout" && e.scored)); goals += real.length;
  const alone = new Map<object, number>(), touching = new Set<string>();
  let last: number[] | null = null, was = false, out = false, ahead: string | null = null;
  for (let t = 0.1; c.t < c.end - 1e-6 && t < c.end + 1; t += 0.1) {
    const f = c.advanceTo(t)[0]; if (!f) continue;
    const now = c.t, st = c.stop, so = c.soStart != null && now >= c.soStart;
    // nobody stays out there who isn't one of the men on
    if (!so) for (const p of c.ents) {
      if (p.side === "ref") continue;
      const id = c.roles[p.role].id;
      if (p.on && !p.leaving && !c.onIce[p.side].includes(id) && c.goalie[p.side] !== id && !(st?.brawl && !st.brawl.sent) && !(st?.ps && !st.ps.done)) { const n = (alone.get(p) ?? 0) + 1; alone.set(p, n); if (n === 100) stray++; } else alone.delete(p);
    }
    // the net: only a goal's puck gets in, and the frame says so (it's what the red light goes by)
    const is = inNet(f.puck);
    if (is && !was) { if (f.n) lit++; else ghosts++; }
    if (f.n && !real.some((e) => { const s = c.showTime(e); return s != null && now > s - 1; })) unmarked++;
    if (last && !f.cut && !f.n && !is && f.puck[2] < 3 && last[2] < 3) { // (and it doesn't go through it between one frame and the next: a clip of its corner doesn't count)
      let hit = 0; for (let k = 1; k < 20; k++) if (Math.abs(last[0] + ((f.puck[0] - last[0]) * k) / 20) > 89.6 && Math.abs(last[0] + ((f.puck[0] - last[0]) * k) / 20) < 91.9 && Math.abs(last[1] + ((f.puck[1] - last[1]) * k) / 20) < 2.7 && inNet([0, 1, 2].map((i) => last![i] + ((f.puck[i] - last![i]) * k) / 20))) hit++;
      if (hit > 3) across++;
    }
    last = f.puck; was = is;
    // offside: it comes back into the zone with a man of theirs clearly in ahead of it, and they play it
    if (st || so) { out = false; ahead = null; } else {
      const u = Math.abs(f.puck[0]), end = Math.sign(f.puck[0]);
      if (u < RINK.blueLine - 3) { out = true; ahead = null; }
      else if (u > RINK.blueLine && out) {
        out = false; entries++;
        for (const side of ["home", "away"]) if (c.dir(side, c.period) === end && c.onIce[side].some((id: number) => { const p = c.ent(id); return p && p.on && !p.leaving && p !== c.has && p.x * end > RINK.blueLine + 4; })) ahead = side;
      }
      if (ahead && c.has) { if (c.has.side === ahead) offsides++; ahead = null; }
    }
    // the goalies are solid
    for (const g of c.ents) {
      if (!g.on || g.leaving || c.roles[g.role].kind !== "G" || Math.abs(g.x) < 60) continue;
      for (const p of c.ents) {
        if (p === g || !p.on || c.roles[p.role].kind === "G") continue;
        const q = Math.hypot(p.x - g.x, p.y - g.y), k = `${g.role}/${p.role}`;
        if (q < 1.3 && !touching.has(k)) { touching.add(k); through++; } else if (q > 3) touching.delete(k);
      }
    }
  }
}
const n = games.length;
console.log(`    ${n} games, ${scrums} scrums; ${goals} goals, ${lit} in the net; ${entries} times into a zone, ${offsides} that should have been offside`);
console.log(`    over 8 ft from the puck as it's shot: ${scoredFar} of ${scored} scorers, ${secondFar} of ${seconds} on second chances, ${far} of all ${shots} shots; through a goalie ${through} times`);
console.log(`    over 20 ft nearer or further out than the game has it: ${goalsLong} of ${scored} goals, ${secondLong} of ${seconds} second chances, ${long} of all ${placed} shots`);
check(scrums > 2 && stray === 0, "after a scrum everyone who isn't playing heads off: nobody's left standing on the ice");
check(ghosts === 0 && unmarked === 0, "the puck is only ever in the net for a goal");
check(across === 0, "and it never goes through the net");
check(lit === goals, "every goal goes in, and is marked as one for the goal light");
check(offsides / Math.max(1, entries) < 0.02, "nobody waits over the line for the puck: next to no play that should have been offside goes on");
check(scoredFar / Math.max(1, scored) < 0.06, "a goal is scored by a man who's there");
check(seconds > 5 && secondFar / seconds < 0.3, "a second chance goes to a man at the net, not one across the ice");
check(far / Math.max(1, shots) < 0.03, "and so are nearly all the other shots");
check(long / Math.max(1, placed) < 0.016 && goalsLong / Math.max(1, scored) < 0.06 && secondLong <= 1, "and it's taken from about as far out as the game says, second chances from in close");
check(through / n < 3, "nobody skates through a goalie");
console.log(failed ? `\n${failed} check(s) failed` : "\nAll passed");
process.exit(failed ? 1 : 0);
