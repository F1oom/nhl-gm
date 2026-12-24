/**
 * A game you're coaching, in the 3D view: it's simmed only a little ahead of what you see, so the players' moves have to be
 * asked for again and again as the game is played. Two whole games are stepped here the way useMatchPlayback and Match3D
 * step them, at real time and at 16×: the view never runs out of moves (it used to for seconds at a time, everyone running
 * on the spot and then somewhere else), right up to the horn at each break; nobody leaps between two frames; and it's never
 * played so far ahead that your calls would come too late.
 *
 * Run:  node --import tsx scripts/live3d-check.ts
 */
const { LEAGUE } = await import("../src/ui/league.ts");
const { buildSimTeam } = await import("../src/engine/roster.ts");
const { startGame } = await import("../src/engine/sim/engine.ts");
const { Choreographer, deadBefore } = await import("../src/engine/choreo/choreo.ts");
const { playAhead } = await import("../src/ui/useMatchPlayback.ts");
const { RinkPlay } = await import("../src/ui/rinkPlay.ts");

let fails = 0, n = 0;
const check = (what: string, ok: boolean, more = "") => { n++; if (!ok) fails++; console.log(`  ${ok ? "ok  " : "FAIL"} ${what}${more ? ` (${more})` : ""}`); };
const byId = new Map(LEAGUE.players.map((p) => [p.id, p]));
const info = (id: number) => { const p = byId.get(id); return p && { pos: p.pos, skating: 70, name: p.name, number: p.jersey ?? null }; };
const team = (tri: string) => buildSimTeam(LEAGUE.players, LEAGUE.teams.find((t) => t.tri === tri)!);
const AHEAD = 30; // as Match3D has it

for (const speed of [1, 16]) {
  let dry = 0, total = 0, leaps = 0, frames = 0, flat = 0, looks = 0; const leads: number[] = [];
  for (const [home, away, seed] of [["TOR", "MTL", 5], ["EDM", "CGY", 6]] as const) {
    const sim = startGame(team(home), team(away), seed); sim.holdAtBreaks(); playAhead(sim, 0);
    const events = sim.liveEvents, c = new Choreographer({ home: home as never, away: away as never, events, info }), flatRink = new RinkPlay({ home, away, events, info });
    let made = 0, last = 0, clock = 0, dead = 0, played = 0, done = 0, stop = -1; let was: { p: number[] } | null = null; const dt = speed / 30;
    for (;;) {
      if (dead > 0) { played += dt; if (played >= dead) { done += dead; dead = played = 0; } }
      else {
        let next = clock + dt; playAhead(sim, next); leads.push(sim.gameClock - next);
        const cap = sim.done ? events.at(-1)!.clock : sim.gameClock;
        if (next >= cap) { next = cap; if (sim.done) break; if (sim.onBreak) sim.resume(); }
        for (let i = stop + 1; i < events.length && events[i].clock <= next; i++) if (events[i].type === "faceoff") { next = events[i].clock; stop = i; dead = deadBefore(events, i); break; }
        clock = next;
      }
      const show = clock + done + played;
      if (made <= show + AHEAD / 2) {
        const got = c.advanceTo(Math.max(show, made) + AHEAD); made = c.made; if (got.length) last = got[got.length - 1].t;
        for (const f of got) {
          frames++; if (was && !f.cut) for (let i = 0; i < f.p.length; i += 5) { const j = was.p.findIndex((x, k) => k % 5 === 0 && x === f.p[i]); if (j >= 0 && Math.hypot(f.p[i + 1] - was.p[j + 1], f.p[i + 2] - was.p[j + 2]) > 7) leaps++; }
          was = f;
        }
      }
      if (speed === 16) { looks++; flatRink.feed(show, 1e9); if (!flatRink.picture(show, speed)) flat++; }
      total += dt; if (show - last > 0.15) dry += dt;
    }
  }
  leads.sort((a, b) => a - b);
  check(`at ${speed}× the 3D view always has the next moves`, dry < 1, `${dry.toFixed(1)} of ${total.toFixed(0)} seconds without`);
  check("nobody leaps from one frame to the next", leaps <= 2, `${leaps} in ${frames}`);
  check("your calls still land about a shift later", leads[leads.length >> 1] < 28 && leads[leads.length - 1] <= 75, `usually ${leads[leads.length >> 1].toFixed(0)} s ahead, at most ${leads[leads.length - 1].toFixed(0)}`);
  if (speed === 16) check("nor does the 2D rink run out", flat === 0, `${flat} of ${looks}`);
}
console.log(`\n${n - fails} of ${n} checks passed`);
if (fails) process.exit(1);
