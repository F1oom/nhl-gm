/**
 * The pre-game show (src/engine/choreo/pregame.ts, src/ui/pregame.ts), headlessly: it runs below zero on the show's
 * clock, so the game after it is the same game (who picks up a loose puck can differ till the first few whistles, as
 * they come to the first faceoff from different places); both starting sixes and nobody else come out, each into his own place on
 * his own blue line, the home side one at a time; nobody moves faster than a player can, through another or off the ice;
 * and they skate from there to the opening faceoff without a jump. Then what the graphics say: who's introduced and as
 * what, by the season or by ratings, the captain, the two to watch, and which games get a show at all.
 *
 * Run:  node --import tsx scripts/pregame-check.ts
 */
const { LEAGUE } = await import("../src/ui/league.ts");
const { buildSimTeam } = await import("../src/engine/roster.ts");
const { simulateGame } = await import("../src/engine/sim/engine.ts");
const { Choreographer } = await import("../src/engine/choreo/choreo.ts");
const { PREGAME, introAt, introOrder, placeInLine, startersOf } = await import("../src/engine/choreo/pregame.ts");
const { pregameDark, pregameGraphic, pregameLit, pregameShow, showsBefore } = await import("../src/ui/pregame.ts");
const { playerInfo } = await import("../src/ui/playerInfo.ts");

let failed = 0, n = 0;
const check = (name: string, ok: boolean, note = "") => { n++; if (!ok) failed++; console.log(`${ok ? "  ok  " : "FAILED"} ${name}${note ? ` (${note})` : ""}`); };
const team = (t: string) => buildSimTeam(LEAGUE.players, LEAGUE.teams.find((x) => x.tri === t)!);
const byId = new Map(LEAGUE.players.map((p) => [p.id, p])), find = (id: number) => byId.get(id);

for (const [home, away, seed] of [["TOR", "BOS", 5], ["MTL", "NYR", 2], ["EDM", "FLA", 9], ["SEA", "VGK", 3]] as const) {
  console.log(`\n${away} at ${home}, seed ${seed}`);
  const events = simulateGame(team(home), team(away), seed).events, to = 700;
  const mk = (pregame: boolean) => new Choreographer({ home: home as never, away: away as never, events, info: playerInfo, pregame: pregame ? PREGAME : null });
  const c = mk(true), all = c.advanceTo(to), plain = mk(false).advanceTo(to);
  const men = (f: (typeof all)[number]) => { const r: { role: number; id: number; team: string; x: number; y: number }[] = []; for (let i = 0; i < f.p.length; i += 5) { const q = c.roles[f.p[i]]; r.push({ role: f.p[i], id: q.id, team: q.team, x: f.p[i + 1], y: f.p[i + 2] }); } return r; };
  const at = (into: number) => men(all.reduce((a, b) => (Math.abs(b.t + PREGAME.length - into) < Math.abs(a.t + PREGAME.length - into) ? b : a)));
  check("it starts the length of the show below zero, and an ordinary game at zero", Math.abs(all[0].t + PREGAME.length) < 0.11 && plain[0].t >= 0, `${all[0].t}, ${plain[0].t}`);
  const after = (l: typeof all) => l.filter((f) => f.t > 300).map((f) => JSON.stringify([f.t, f.c, f.puck]));
  check("the game after it is the same game", after(all).length > 3000 && JSON.stringify(after(all)) === JSON.stringify(after(plain)) && all.filter((f) => f.t >= 0).length === plain.length);

  const h = introOrder(startersOf(events, home as never)!), a = introOrder(startersOf(events, away as never)!);
  check("six a side, the goalie last", h.length === 6 && a.length === 6 && byId.get(h[5])?.pos === "G" && byId.get(a[5])?.pos === "G" && [...h, ...a].slice(0, 2).every((id) => byId.get(id)?.pos === "D"));
  check("nobody but the officials is out before it begins", at(PREGAME.away - 0.5).every((m) => m.team === "REF"));
  const lined = at(PREGAME.watch + 2), place = (ids: number[], side: "home" | "away") => ids.every((id, i) => { const m = lined.find((x) => x.id === id), [x, y] = placeInLine(side, i, ids.length); return m && Math.hypot(m.x - x, m.y - y) < 1.2; });
  check("both sixes are in their places, and nobody else is out", place(h, "home") && place(a, "away") && lined.filter((m) => m.team !== "REF").length === 12);
  check("the visitors are all in line before the first man's introduced", (() => { const m = at(PREGAME.home - 0.4); return a.every((id, i) => { const x = m.find((q) => q.id === id), p = placeInLine("away", i, 6); return x && Math.hypot(x.x - p[0], x.y - p[1]) < 3; }) && !m.some((q) => h.includes(q.id)); })());
  check("the home side come out one at a time, each on his own turn", h.every((_, i) => at(PREGAME.home + i * PREGAME.each + 1).filter((m) => h.includes(m.id)).map((m) => m.id).sort().join() === h.slice(0, i + 1).sort().join()));
  check("and each is in line by the time the next one's named", h.every((id, i) => { const m = at(PREGAME.home + (i + 1) * PREGAME.each + 0.6).find((q) => q.id === id)!, p = placeInLine("home", i, 6); return Math.hypot(m.x - p[0], m.y - p[1]) < 6; }));
  let fast = 0, near = 99, off = 0; const was = new Map<number, [number, number]>();
  for (const f of all) {
    if (f.t > 9) break;
    const now = men(f);
    for (const m of now) { const w = was.get(m.role); if (w) fast = Math.max(fast, Math.hypot(m.x - w[0], m.y - w[1]) / 0.1); was.set(m.role, [m.x, m.y]); if (Math.abs(m.x) > 100 || Math.abs(m.y) > 43) off++; }
    if (f.t < 0) for (const m of now) for (const o of now) if (m.role < o.role && Math.abs(m.y) < 36 && Math.abs(o.y) < 36) near = Math.min(near, Math.hypot(m.x - o.x, m.y - o.y));
  }
  check("nobody jumps, from the lights going down to the faceoff", fast < 40 && !off, `fastest ${fast.toFixed(0)} ft/s, off the ice ${off}`);
  check("nobody skates through anybody", near > 2, `nearest ${near.toFixed(1)} ft`);
  const drop = men(all.reduce((x, y) => (Math.abs(y.t - 8.8) < Math.abs(x.t - 8.8) ? y : x)));
  check("they're the ones who take the opening faceoff", [...h, ...a].every((id) => drop.some((m) => m.id === id)));

  const show = pregameShow(events, home, away, undefined, find)!;
  check("an exhibition goes by ratings", show.home.every((m) => m.statLabel === "overall" && m.stat === byId.get(m.id)!.overall && !m.line) && show.watch!.rows[0].label === "Overall");
  check("every man's named with his number and his place", [...show.home, ...show.away].every((m) => m.name === byId.get(m.id)!.name && m.number === (byId.get(m.id)!.jersey ?? null) && !!m.at) && new Set(show.home.map((m) => m.at)).size === 6);
  const told: string[] = []; for (let t = 0; t < PREGAME.length; t += 0.05) { const g = pregameGraphic(show, t); if (g && told.at(-1) !== g.key) told.push(g.key); const k = introAt(t, 6); if (g?.g.kind === "intro" && (g.g.man.id !== h[k] || pregameLit(show, t)[0] !== h[k])) told.push("wrong man"); }
  check("the graphics come in order, each man's while he's the one lit", told.join() === "pre-matchup,pre-lineup,pre-intro-0,pre-intro-1,pre-intro-2,pre-intro-3,pre-intro-4,pre-intro-5,pre-watch", told.join());
}

console.log("\nWhat they say in a season");
const events = simulateGame(team("TOR"), team("BOS"), 5).events, h = startersOf(events, "TOR" as never)!, a = startersOf(events, "BOS" as never)!;
const base = { playoffs: false, records: { TOR: "20-10-3", BOS: "18-12-4" }, players: {} as Record<number, { g: number; a: number }>, goalies: {} as Record<number, string> } as never as Parameters<typeof pregameShow>[3] & { players: Record<number, { g: number; a: number }>; goalies: Record<number, string>; captains?: Record<string, number> };
const say = (o: object) => pregameShow(events, "TOR", "BOS", { ...base, ...o } as never, find)!;
const s = say({ players: { [h.skaters[0]]: { g: 1, a: 0 }, [h.skaters[1]]: { g: 12, a: 20 }, [a.skaters[2]]: { g: 21, a: 19 }, [a.skaters[0]]: { g: 5, a: 6 } }, goalies: { [h.goalie!]: "14-6-2" }, captains: { TOR: h.skaters[1], BOS: a.skaters[4] } });
const man = (id: number) => [...s.home, ...s.away].find((m) => m.id === id)!;
check("goals, assists and points", man(h.skaters[1]).line === "12 goals, 20 assists this season" && man(h.skaters[1]).stat === 32 && man(h.skaters[1]).statLabel === "points");
check("one of each, in the singular", man(h.skaters[0]).line === "1 goal, 0 assists this season" && man(h.skaters[0]).statLabel === "point");
check("the captain's called the captain", man(h.skaters[1]).title === "Captain, centre" && [...s.home, ...s.away].filter((m) => m.title.startsWith("Captain")).length === 2);
check("the goalie's record, or that it's his first start", man(h.goalie!).line === "14-6-2 this season" && man(a.goalie!).line === "First start this season");
check("the two to watch are the top scorers starting", s.watch!.home.id === h.skaters[1] && s.watch!.away.id === a.skaters[2] && s.watch!.rows.map((r) => `${r.away} ${r.label} ${r.home}`).join() === "21 Goals 12,19 Assists 20,40 Points 32", s.watch!.why);
check("somebody with more who isn't starting makes them the top scorers starting", say({ players: { [h.skaters[1]]: { g: 12, a: 20 }, [a.skaters[2]]: { g: 21, a: 19 }, [LEAGUE.players.find((p) => p.team === "TOR" && !h.skaters.includes(p.id) && p.pos !== "G")!.id]: { g: 40, a: 40 } } }).watch!.why === "The top scorers starting tonight");
check("in the playoffs it says so", say({ playoffs: true, players: { [h.skaters[1]]: { g: 3, a: 1 } } }).home.find((m) => m.id === h.skaters[1])!.line === "3 goals, 1 assist in the playoffs");
check("nothing before both lineups are in", pregameShow([], "TOR", "BOS", undefined, find) === null && pregameShow(events.slice(0, 3), "TOR", "BOS", undefined, find) === null);

console.log("\nWhich games, and the lights");
check("every game, big games or none", showsBefore("every") && !showsBefore("off", { playoffs: true } as never) && !showsBefore("big") && !showsBefore("big", { playoffs: false } as never) && showsBefore("big", { playoffs: true } as never) && showsBefore("big", { playoffs: false, venue: "Wrigley Field" } as never));
check("the lights are up at both ends and down between", pregameDark(0) === 0 && pregameDark(PREGAME.length) === 0 && [4, 20, 40, 59].every((t) => pregameDark(t) === 1));

console.log(failed ? `\n${failed} of ${n} FAILED` : `\nAll ${n} checks passed`);
process.exit(failed ? 1 : 0);
