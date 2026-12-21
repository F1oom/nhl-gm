/**
 * The play in the 3D view makes sense: a man with the puck stays out of the
 * inner slot unless the engine has a shot coming, a touch lasts a second or
 * two, every move he makes has a reason, his mates keep moving, a checker
 * comes to him, and nobody takes the puck through the net. (How it looks from
 * above is scripts/play-map.ts, against the NHL's numbers scripts/play-gap.ts.)
 */
const { LEAGUE } = await import("../src/ui/league.ts");
const { buildSimTeam } = await import("../src/engine/roster.ts");
const { simulateGame } = await import("../src/engine/sim/engine.ts");
const { Choreographer, RINK } = await import("../src/engine/choreo/choreo.ts");
const byId = new Map(LEAGUE.players.map((p) => [p.id, p]));
const info = (id: number) => { const p = byId.get(id); if (!p) return undefined; const s = p.skater; return { pos: p.pos, skating: s ? (s.speed + s.acceleration + s.agility) / 3 : 60, name: p.name, number: p.jersey ?? null }; };
const team = (tri: string) => buildSimTeam(LEAGUE.players, LEAGUE.teams.find((t) => t.tri === tri)!);
const inSlot = (x: number, y: number) => x >= 69 && x <= 89 && Math.abs(y) <= Math.min(12, 22 - ((x - 69) / 20) * 19);
let failed = 0;
const check = (ok: boolean, what: string) => { console.log(`  ${ok ? "ok  " : "FAIL"} ${what}`); if (!ok) failed++; };
const GAMES = [["TOR", "MTL", 11], ["EDM", "CGY", 22], ["NYR", "BOS", 33], ["COL", "DAL", 44]] as const;
let entries = 0, empty = 0, held = 0, touches = 0, still = 0, moving = 0, noWhy = 0, carried = 0, through = 0, pressed = 0, inZone = 0;
for (const [h, a, seed] of GAMES) {
  const res = simulateGame(team(h), team(a), seed), ch = new Choreographer({ home: h, away: a, events: res.events, info });
  const inner = ch as unknown as { plan: { team: "home" | "away" } | null; stop: unknown; period: number; dir(s: "home" | "away", p: number): number };
  const shots = res.events.flatMap((e) => ((e.type === "shot" || e.type === "goal") && !e.penaltyShot ? [ch.showTime(e)!] : []));
  let t = 0, last = -1, since = 0, visit = 0, before = new Map<number, [number, number]>(), tick = 0;
  while (t < ch.length) {
    t += 0.1;
    const f = ch.advanceTo(t)[0];
    if (!f) continue;
    if (!inner.plan || inner.stop || f.c < 0) { last = -1; visit = 0; continue; }
    const side = inner.plan.team, mine = side === "home" ? h : a, d = inner.dir(side, inner.period), men = new Map<number, [number, number]>();
    for (let i = 0; i < f.p.length; i += 5) men.set(f.p[i], [f.p[i + 1], f.p[i + 2]]);
    const [x, y] = men.get(f.c)!, u = x * d;
    if (ch.roles[f.c].team !== mine) { last = -1; visit = 0; continue; }
    if (f.c !== last) { touches++; visit = 0; since = t; } last = f.c; held += 0.1;
    if (t - since > 0.25) { carried++; if (!ch.reason) noWhy++; } // (he's had it a moment)
    // in alone in front of the net: four tenths of a second there counts, and a shot should follow
    if (inSlot(u, y)) { if (++visit === 4) { entries++; if (!shots.some((s) => s >= f.t - 0.7 && s <= f.t + 2.5)) empty++; } } else visit = 0;
    if (u > RINK.goalLine + 0.3 && u < RINK.goalLine + 3 && Math.abs(y) < 2.7) through++;
    if (u > RINK.blueLine) { inZone++; for (const [r, q] of men) if (ch.roles[r].team !== mine && (ch.roles[r].kind === "F" || ch.roles[r].kind === "D") && Math.hypot(q[0] - x, q[1] - y) < 10) { pressed++; break; } }
    if (++tick % 5 === 0) {
      if (u > 40) for (const [r, q] of men) { const w = before.get(r), k = ch.roles[r]; if (!w || r === f.c || k.team !== mine || k.kind === "G") continue; if (Math.hypot(q[0] - w[0], q[1] - w[1]) < 1.5) still++; else moving++; }
      before = men;
    }
  }
}
const n = GAMES.length, share = (p: number, q: number) => Math.round((100 * p) / Math.max(1, q));
console.log(`    a game: ${(entries / n).toFixed(1)} carries into the inner slot, ${(empty / n).toFixed(1)} with no shot; a touch ${(held / touches).toFixed(2)} s; mates standing still ${share(still, still + moving)}%; a checker within 10 ft in the zone ${share(pressed, inZone)}%; through the net ${(through / n).toFixed(1)} frames; moves with no reason ${share(noWhy, carried)}%`);
check(empty / n <= 2, "a man with the puck stays out of the inner slot unless a shot is coming");
check(entries / n >= 5, "and he does go in there to score");
check(held / touches > 1 && held / touches < 2.6, "a touch lasts a second or two");
check(share(noWhy, carried) <= 1, "there's a reason for what the man with the puck is doing");
check(share(still, still + moving) <= 25, "his mates keep moving in the zone");
check(share(pressed, inZone) >= 60, "a checker comes to the man with the puck");
check(through / n <= 6, "nobody carries it through the net");
if (failed) { console.log(`${failed} check(s) failed`); process.exit(1); }
console.log("all checks passed");
