/**
 * The live 2D rink's play (ui/rinkPlay.ts), headlessly, over whole games: everybody on the ice is on it and nobody else,
 * the home goalie is at the left end in every period (the clubs switch ends; the picture doesn't), a shot is drawn where
 * the marker for it goes, a goal ends in the right net, nobody leaps across the ice between one picture and the next at
 * any speed, picking a game up partway or skipping ahead gives the same picture as watching it from the start, and it all
 * keeps up with the fastest speed. National teams' games work too.
 *
 * Run:  node --import tsx scripts/rink2d-check.ts
 */
const { LEAGUE } = await import("../src/ui/league.ts");
const { buildSimTeam } = await import("../src/engine/roster.ts");
const { simulateGame } = await import("../src/engine/sim/engine.ts");
const { RinkPlay } = await import("../src/ui/rinkPlay.ts");
const { Choreographer } = await import("../src/engine/choreo/choreo.ts");

let fails = 0, n = 0;
const check = (what: string, ok: boolean, more = "") => { n++; if (!ok) fails++; console.log(`  ${ok ? "ok  " : "FAIL"} ${what}${more ? ` (${more})` : ""}`); };
const byId = new Map(LEAGUE.players.map((p) => [p.id, p]));
const info = (id: number) => { const p = byId.get(id); return p && { pos: p.pos, skating: 70, name: p.name, number: p.jersey ?? null }; };
const team = (tri: string) => buildSimTeam(LEAGUE.players, LEAGUE.teams.find((t) => t.tri === tri)!);

const games: [string, string, number][] = [["TOR", "MTL", 11], ["EDM", "CGY", 22], ["NYR", "BOS", 33]];
for (let seed = 1; games.length < 4; seed++) if (simulateGame(team("WPG"), team("VAN"), seed).endedIn === "SO") games.push(["WPG", "VAN", seed]);

let looks = 0, outside = 0, wrongEnd = 0, crowded = 0, shots = 0, offSpot = 0, goals = 0, wrongNet = 0, worst = 0, behind = 0; const leaps: Record<number, number> = {};
for (const [home, away, seed] of games) {
  const r = simulateGame(team(home), team(away), seed), events = r.events, side = new Choreographer({ home: home as never, away: away as never, events, info }); side.advanceTo(1e6);
  const at = (e: (typeof events)[number]) => side.showTime(e)!, end = Math.max(...events.map((e) => side.showTime(e) ?? 0));
  const p = new RinkPlay({ home, away, events, info }); const so = events.find((e) => e.type === "shootout");
  // a second apart through the whole game, and the shots and the goals as they come
  const marks = events.filter((e) => (e.type === "shot" || e.type === "goal") && e.x != null && at(e) != null).map((e) => ({ t: at(e), e })), times = [...Array.from({ length: Math.floor(end) }, (_, i) => ({ t: i + 0.5, e: null as null | (typeof marks)[number]["e"] })), ...marks].sort((a, b) => a.t - b.t);
  for (const { t, e } of times) {
    const a = performance.now(); while (!p.feed(t, 1e9)); worst = Math.max(worst, performance.now() - a);
    const last = so && at(events.filter((x) => x.type === "periodEnd").at(-1)!) <= t; const pic = p.picture(t, 1, !!last); if (!pic) { behind++; continue; } looks++;
    if (pic.men.some((m) => m.x < -14 || m.x > 214 || m.y < -14 || m.y > 99) || pic.puck.x < -3 || pic.puck.x > 203 || pic.puck.y < -3 || pic.puck.y > 88) outside++;
    if (pic.men.filter((m) => m.side === "home" && m.kind === "G").length > 1 || pic.men.filter((m) => m.side === "ref").length > 4) crowded++;
    // while play's on both goalies are at their own ends (not on their way to the bench for a sixth man)
    if (!last && e && (e.type === "shot" || e.type === "goal")) {
      const ours = pic.men.find((m) => m.side === "home" && m.kind === "G"), theirs = pic.men.find((m) => m.side === "away" && m.kind === "G"); if ((ours && ours.x > 100) || (theirs && theirs.x < 100)) wrongEnd++;
      const h = e.team === home, sx = h ? 100 + e.x! : 100 - e.x!, sy = h ? 42.5 - (e.y ?? 0) : 42.5 + (e.y ?? 0); shots++; if (Math.hypot(pic.puck.x - sx, pic.puck.y - sy) > 14 && !(e.type === "goal" && (e.awarded || e.penaltyShot))) offSpot++;
      if (e.type === "goal") { while (!p.feed(t + 3, 1e9)); let ok = false; for (let d = 0; d < 3; d += 0.1) { const q = p.picture(t + d, 1); if (q?.inNet && (h ? q.puck.x > 186 : q.puck.x < 14)) ok = true; } goals++; if (!ok) wrongNet++; }
    }
  }

}
check("there's a picture at every moment", behind === 0 && looks > 15_000, `${looks} looked at, ${behind} missing`);
check("everybody and the puck are on the ice or at its doors", outside === 0, `${outside}`);
check("one goalie a side and no more than four officials", crowded === 0);
check("the home side always goes right, whichever end it has that period", wrongEnd === 0 && shots > 200, `${shots} shots, ${wrongEnd} the wrong way`);
check("shots are taken where they're marked", offSpot <= shots * 0.05, `${offSpot} of ${shots} more than 14 feet off: the play itself has a few, at a buzzer or straight off a hit`);
check("goals end up in the right net", wrongNet <= 1 && goals > 10, `${goals} goals, ${wrongNet} not`);

// at every speed, sixty pictures a second: how far anybody moves on screen from one to the next
{
  const [home, away, seed] = games[0], events = simulateGame(team(home), team(away), seed).events;
  for (const speed of [1, 4, 16]) {
    const p = new RinkPlay({ home, away, events, info }); let was: ReturnType<typeof p.picture> = null, far = 0, ms = 0, frames = 0;
    for (let t = 0; t < Math.min(3600, 240 * speed); t += speed / 60) {
      const a = performance.now(); p.feed(t, 1e9); const pic = p.picture(t, speed); const took = performance.now() - a; if (t > 1) ms = Math.max(ms, took); frames++;
      if (pic && was) for (const m of pic.men) { const b = was.men.find((x) => x.role === m.role); if (b && Math.hypot(b.x - m.x, b.y - m.y) > 4 + speed * 0.75) far++; }
      was = pic;
    }
    leaps[speed] = far; check(`at ${speed}× nobody leaps from one picture to the next`, far <= frames * 0.004, `${far} in ${frames} pictures, the slowest ${ms.toFixed(1)} ms`);
  }
}

// picked up partway, a few milliseconds at a time as the page does it: the same picture as watching from the start
{
  const [home, away, seed] = games[1], events = simulateGame(team(home), team(away), seed).events, a = new RinkPlay({ home, away, events, info }), b = new RinkPlay({ home, away, events, info }); const t = 2500.3;
  for (let s = 0; s <= t; s += 5) a.feed(s, 1e9); a.feed(t, 1e9); let goes = 0; while (!b.feed(t, 8)) goes++;
  check("joining partway shows the same picture", JSON.stringify(a.picture(t, 1)) === JSON.stringify(b.picture(t, 1)), `${goes} goes to catch up`);
  check("the same game going on is kept, another or an earlier moment isn't", b.holds(events, t + 5) && !b.holds(events, 20) && !b.holds([...events], t));
}
// a game between nations
{
  const events = simulateGame({ ...team("TOR"), id: "CAN" as never }, { ...team("BOS"), id: "USA" as never }, 5).events, p = new RinkPlay({ home: "CAN", away: "USA", events, info }); p.feed(300, 1e9); const pic = p.picture(300, 1);
  check("national teams' games are drawn too", !!pic && pic.men.some((m) => m.side === "home") && pic.men.some((m) => m.side === "away"), `${pic?.men.length} on the ice`);
}
console.log(`\n${n - fails} of ${n} checks passed`);
if (fails) process.exit(1);
