/**
 * Winning the Stanley Cup in the 3D view (src/engine/choreo/cup.ts), headlessly: who has just won it is read off the
 * game's own events (never in a game that couldn't win it); then the celebration runs to its times. Everybody on the
 * winning side goes to the man who did it, the two clubs come together at centre ice and every man meets every man on
 * the other side exactly once without bumping into him, the losers leave, the captain is first to lift the Cup and
 * hands it on, and they're all there for the picture. Nobody leaves the ice, skates through a net or moves faster than
 * a player can; a game nobody can win the Cup in ends as it always did.
 *
 * Run:  node --import tsx scripts/cup-check.ts
 */
const { LEAGUE } = await import("../src/ui/league.ts");
const { buildSimTeam } = await import("../src/engine/roster.ts");
const { simulateGame, PLAYOFF_OT } = await import("../src/engine/sim/engine.ts");
const { Choreographer, Act } = await import("../src/engine/choreo/choreo.ts");
const { CUP, cupWonBy, cupScorer } = await import("../src/engine/choreo/cup.ts");

let failed = 0, n = 0;
const check = (name: string, ok: boolean, note = "") => { n++; if (!ok) failed++; console.log(`${ok ? "  ok  " : "FAILED"} ${name}${note ? ` (${note})` : ""}`); };

const byId = new Map(LEAGUE.players.map((p) => [p.id, p]));
const team = (t: string) => LEAGUE.teams.find((x) => x.tri === t)!;
const info = (id: number) => { const p = byId.get(id); if (!p) return undefined; const s = p.skater; return { pos: p.pos, skating: s ? (s.speed + s.acceleration + s.agility) / 3 : 60, name: p.name, number: p.jersey ?? null }; };
const play = (home: string, away: string, seed: number) => simulateGame(buildSimTeam(LEAGUE.players, team(home)), buildSimTeam(LEAGUE.players, team(away)), seed, undefined, 1, PLAYOFF_OT).events;
const oldest = (t: string) => LEAGUE.players.filter((p) => p.team === t && p.pos !== "G").sort((a, b) => (b.age ?? 0) - (a.age ?? 0)).slice(0, 5).map((p) => p.id);

for (const [home, away, seed] of [["TOR", "MTL", 11], ["TOR", "MTL", 2], ["EDM", "FLA", 5], ["COL", "CAR", 9], ["VGK", "NYR", 3], ["DAL", "TBL", 7]] as const) {
  console.log(`\n${away} at ${home}, seed ${seed}`);
  const events = play(home, away, seed), night = { wins: [home, away], hands: { [home]: oldest(home), [away]: oldest(away) } };
  const goals = (t: string) => events.filter((e) => e.type === "goal" && e.team === t).length;
  const won = cupWonBy(events, night)!, lost = won === home ? away : home;
  check("the club with more goals has won it", goals(won) > goals(lost), `${goals(home)}-${goals(away)}`);
  check("not for a club that needed another win, nor on an ordinary night, nor before the end", cupWonBy(events, { ...night, wins: [lost] }) === null && cupWonBy(events, undefined) === null && cupWonBy(events.slice(0, -1), night) === null);
  const last = events.filter((e) => e.type === "goal").at(-1);
  check("an overtime winner's scorer is the hero, otherwise nobody's named", cupScorer(events) === (last && last.period > 3 && last.type === "goal" ? last.scorer : undefined));

  const c = new Choreographer({ home, away, events, info, cup: night }), all = c.advanceTo(1e9), cup = c.cup!, from = cup.from;
  const plain = new Choreographer({ home, away, events, info }).advanceTo(1e9);
  const same = plain.filter((f) => f.t < from - 0.5), mine = all.filter((f) => f.t < from - 0.5);
  check("the game itself is the same game", JSON.stringify(same) === JSON.stringify(mine));
  check("an ordinary night has no Cup in it", plain.every((f) => !f.k) && plain.at(-1)!.t < from + 60);
  const at = (t: number) => { let i0 = all.length - 1; while (i0 > 0 && all[i0].t > from + t + 0.01) i0--; const f = all[i0]; const men: { role: number; x: number; y: number; act: number; team: string }[] = []; for (let i = 0; i < f.p.length; i += 5) men.push({ role: f.p[i], x: f.p[i + 1], y: f.p[i + 2], act: f.p[i + 4], team: c.roles[f.p[i]].team }); return { f, men, win: men.filter((m) => m.team === won), lose: men.filter((m) => m.team === lost) }; };

  const mob = at(12), hero = mob.men.find((m) => c.roles[m.role].id === cup.hero);
  check("the winners are all over the man who did it", !!hero && mob.win.length >= 17 && mob.win.every((m) => m.act === Act.Party && Math.hypot(m.x - hero.x, m.y - hero.y) < 16), `${mob.win.length} of them`);
  const pairs = new Map<string, number>(), touching = new Set<string>(); let near = 99;
  for (let t = CUP.line + 2; t <= CUP.table; t += 0.1) { const s = at(t); for (const w of s.win) for (const l of s.lose) { const d = Math.hypot(w.x - l.x, w.y - l.y), k = `${w.role}/${l.role}`; near = Math.min(near, d); if (d < 4.4 && t <= CUP.met + 0.2) { if (!touching.has(k)) { touching.add(k); pairs.set(k, (pairs.get(k) ?? 0) + 1); } } else if (d > 6) touching.delete(k); } }
  const line = at(CUP.line + 5);
  check("every man meets every man on the other side, once", pairs.size === line.win.length * line.lose.length && [...pairs.values()].every((v) => v === 1), `${pairs.size} handshakes for ${line.win.length} and ${line.lose.length}`);
  check("nobody bumps into anybody in the line", near > 2.9, `nearest ${near.toFixed(1)} ft`);
  const table = at(CUP.take);
  check("the Cup's on its table, the losers gone", table.f.k === 2 && table.lose.filter((m) => Math.abs(m.y) < 40).length === 0);
  const holders: number[] = []; for (const f of all) if (f.k && f.k > 2 && holders.at(-1) !== c.roles[f.k - 3].id) holders.push(c.roles[f.k - 3].id);
  check("three men lift it in the order they should, all of them winners", holders.length === 3 && JSON.stringify(holders) === JSON.stringify(cup.hands) && holders.every((id) => byId.get(id)?.team === won));
  const played = new Set(all.flatMap((f) => { const r: number[] = []; for (let i = 0; i < f.p.length; i += 5) r.push(c.roles[f.p[i]].id); return r; }));
  check("the first is the first on the club's list who's there", holders[0] === night.hands[won].find((id) => played.has(id)));
  const photo = at(CUP.posed + 4);
  check("everybody's in the picture with it", photo.f.k === 1 && photo.win.length === mob.win.length && photo.win.every((m) => m.act === Act.Pose || m.act === Act.Kneel) && photo.win.some((m) => m.act === Act.Kneel));
  let fast = 0, off = 0, net = 0; const was = new Map<number, [number, number]>();
  for (const f of all) { if (f.t < from + 0.2) continue; for (let i = 0; i < f.p.length; i += 5) { const [r, x, y] = f.p.slice(i, i + 3), w = was.get(r); if (w) { const v = Math.hypot(x - w[0], y - w[1]) * 10; if (v < 150) fast = Math.max(fast, v); } was.set(r, [x, y]); if (Math.abs(x) > 100.5) off++; if (Math.abs(x) > 89.6 && Math.abs(x) < 92.4 && Math.abs(y) < 2.6) net++; } }
  check("nobody skates too fast, off the ice or through a net", fast < 40 && !off && !net, `fastest ${fast.toFixed(0)} ft/s, off ${off}, in a net ${net}`);
  check("and it ends on time", Math.abs(all.at(-1)!.t - from - CUP.length) < 6, `${(all.at(-1)!.t - from).toFixed(0)} s`);
}
console.log(`\n${n - failed} of ${n} checks passed`);
process.exit(failed ? 1 : 0);
