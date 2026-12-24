/**
 * A game's highlights (engine/choreo/reel.ts) and the tapes they're cut from (ui/tapes.ts). Over a run of games, regulation,
 * overtime and shootouts: every goal is on the reel, in order, and the puck goes in when the horn does; the score on it
 * ends at the real final; each replay shows its own goal; nobody leaps in the middle of one; and it's a few minutes long.
 * And every game of yours is kept, simmed ones too, and comes back off the shelf as it was played.
 *
 * Run:  node --import tsx scripts/reel-check.ts
 */
const { LEAGUE } = await import("../src/ui/league.ts");
const { buildSimTeam } = await import("../src/engine/roster.ts");
const { simulateGame } = await import("../src/engine/sim/engine.ts");
const { ReelMaker, pickHighlights } = await import("../src/engine/choreo/reel.ts");
const { createSeason, simDay, onBox } = await import("../src/engine/season/season.ts");
const { keepTape, readTape, hasTape } = await import("../src/ui/tapes.ts");
type SimResult = import("../src/engine/sim/events.ts").SimResult;

let fails = 0, n = 0;
const check = (what: string, ok: boolean, more = "") => { n++; if (!ok) fails++; console.log(`  ${ok ? "ok  " : "FAIL"} ${what}${more ? ` (${more})` : ""}`); };
const byId = new Map(LEAGUE.players.map((p) => [p.id, p]));
const info = (id: number) => { const p = byId.get(id); return p && { pos: p.pos, skating: 70, name: p.name, number: p.jersey ?? null }; };
const team = (tri: string) => buildSimTeam(LEAGUE.players, LEAGUE.teams.find((t) => t.tri === tri)!);

// a mix of games: some of each ending
const home = "TOR", away = "MTL", want: Record<string, number> = { REG: 5, OT: 2, SO: 2 }, games: SimResult[] = [];
for (let seed = 1; seed < 200 && Object.values(want).some((x) => x > 0); seed++) { const r = simulateGame(team(home), team(away), seed); if (want[r.endedIn]-- > 0) games.push(r); }
const ends = games.map((g) => g.endedIn).join(" ");
let missing = 0, order = 0, inNet = 0, goals = 0, finals = 0, clips = 0, clipBad = 0, leaps = 0, back = 0, most = 0, least = 1e9, attempts = 0, sos = 0, scoreBad = 0; const late: number[] = [];
for (const r of games) {
  const m = new ReelMaker({ home, away, events: r.events, info, otLength: r.otLength }); while (m.step(1000) < 1) { /* on it goes */ }
  const reel = m.reel!, wanted = r.events.filter((e) => e.type === "goal" && !e.awarded);
  missing += wanted.filter((e) => !reel.moments.some((x) => x.e === e)).length;
  if (reel.moments.some((x, i) => i && x.from < reel.moments[i - 1].to)) order++;
  if (reel.final[0] === r.final.home && reel.final[1] === r.final.away) finals++;
  if (r.endedIn === "SO") { sos++; if (reel.moments.at(-1)?.kind === "attempt") attempts++; }
  for (const [i, x] of reel.moments.entries()) {
    const f = reel.frames.filter((q) => q.t >= x.from - 1e-6 && q.t <= (x.replay?.[0] ?? x.to));
    if (x.kind === "goal") { goals++; const net = f.find((q) => q.n); if (net) { inNet++; late.push(net.t - x.at); } if (x.after[0] + x.after[1] !== x.before[0] + x.before[1] + 1) scoreBad++; }
    if (x.replay) { clips++; const c = reel.clips.find((q) => q.from === x.replay![0]); if (!c || !c.frames.some((q) => q.n) || c.at !== x.at || (x.e as { team: string }).team !== (c.team === "home" ? home : away)) clipBad++; }
    if (i && x.before[0] + x.before[1] < reel.moments[i - 1].before[0] + reel.moments[i - 1].before[1]) scoreBad++;
    for (let j = 1; j < f.length; j++) {
      if (f[j].t <= f[j - 1].t) back++;
      if (f[j].cut) continue;
      const dt = f[j].t - f[j - 1].t, was = new Map<number, [number, number]>(); const p = f[j - 1].p, q = f[j].p;
      for (let k = 0; k < p.length; k += 5) was.set(p[k], [p[k + 1], p[k + 2]]);
      for (let k = 0; k < q.length; k += 5) { const w = was.get(q[k]); if (w && Math.hypot(q[k + 1] - w[0], q[k + 2] - w[1]) > 45 * dt + 1.5) leaps++; }
    }
  }
  most = Math.max(most, reel.length); least = Math.min(least, reel.length);
}
console.log(`\n${games.length} games (${ends}):`);
check("every kind of ending is here", want.REG <= 0 && want.OT <= 0 && want.SO <= 0);
check("every goal's on the reel", missing === 0 && goals > 0, `${goals} goals`);
check("one after another, in order", order === 0 && back === 0);
check("the puck goes in just after the shot", inNet === goals && Math.max(...late) < 1.6, `${inNet} of ${goals}, ${Math.max(...late).toFixed(2)} s at most`);
check("the score goes up by one with each, and ends at the final", scoreBad === 0 && finals === games.length, `${finals} of ${games.length} finals`);
check("a shootout ends on the attempt that settled it", sos === attempts, `${attempts} of ${sos}`);
check("each replay is its own goal, for the right club", clipBad === 0 && clips > 0, `${clips} replays`);
check("nobody leaps in the middle of one", leaps === 0, `${leaps}`);
check("it's between half a minute and six minutes long", least > 30 && most < 360, `${least.toFixed(0)} to ${most.toFixed(0)} s`);
check("nothing to show for a game with nothing in it", pickHighlights([], home).length === 0);

console.log("\nThe tapes:");
const season = createSeason(LEAGUE.players, LEAGUE.teams, 2026, 7); season.track = "WPG" as never;
const told: [string, SimResult][] = []; onBox.tell = (_s, key, res) => told.push([key, res]);
for (let d = 0; d < 30; d++) simDay(season);
const boxes = Object.keys(season.boxes);
check("every game of yours that's simmed is handed over, and no others", boxes.length > 5 && told.length === boxes.length && told.every(([k, r]) => boxes.includes(k) && (r.home.teamId === "WPG" || r.away.teamId === "WPG")), `${told.length} games`);
let kept = 0, kb = 0; for (const [k, r] of told) void keepTape(3, 2026, k, r);
check("they can be watched right away", told.every(([k]) => hasTape(3, 2026, k)));
await keepTape(3, 2026, told[0][0], told[0][1]);
for (const [k, r] of told) { const t = await readTape(3, 2026, k); if (t && JSON.stringify(t.events) === JSON.stringify(r.events) && t.home === r.home.teamId) kept++; kb += JSON.stringify(r.events).length / 1024; }
check("and come back just as they were played", kept === told.length, `${kept} of ${told.length}, ${(kb / told.length).toFixed(0)} KB each before squeezing`);
await keepTape(3, 2027, "R1", told[0][1]);
check("last season's go when the next one starts", !told.some(([k]) => hasTape(3, 2026, k)) && hasTape(3, 2027, "R1"));

console.log(`\n${n - fails} of ${n} passed.`);
if (fails) process.exit(1);
