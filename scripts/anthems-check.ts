/**
 * The anthems before a game (src/ui/anthems.ts), headlessly: whose is played (the home club's, one a game); the tunes
 * against the official scores, bar by bar; that the harmony fits them; the last lines being the end of the whole thing;
 * and the room the pre-game show leaves for it, with everybody standing still on the blue lines.
 *
 * Run:  node --import tsx scripts/anthems-check.ts
 */
const { LEAGUE } = await import("../src/ui/league.ts");
const { buildSimTeam } = await import("../src/engine/roster.ts");
const { simulateGame } = await import("../src/engine/sim/engine.ts");
const { Choreographer } = await import("../src/engine/choreo/choreo.ts");
const { PREGAME, pregameTimes } = await import("../src/engine/choreo/pregame.ts");
const { SCORES, anthem, anthemFor, chordsOf, nationOf, tuneOf } = await import("../src/ui/anthems.ts");
const { pregameDark, pregameGraphic, pregameLit, pregameShow } = await import("../src/ui/pregame.ts");
const { playerInfo } = await import("../src/ui/playerInfo.ts");

let failed = 0, n = 0;
const check = (name: string, ok: boolean, note = "") => { n++; if (!ok) failed++; console.log(`${ok ? "  ok  " : "FAILED"} ${name}${note ? ` (${note})` : ""}`); };

console.log("Whose");
check("seven clubs are Canadian, the rest American", LEAGUE.teams.filter((t) => nationOf(t.tri) === "CAN").map((t) => t.tri).sort().join() === "CGY,EDM,MTL,OTT,TOR,VAN,WPG");
const who = (home: string) => anthemFor(home, "short")!.nation;
check("the home club's, whoever's visiting", who("TOR") === "CAN" && who("BOS") === "USA" && who("MTL") === "CAN" && who("SEA") === "USA");
check("none when it's turned off", anthemFor("TOR", "off") === null);

// the tunes as steps of the scale from the key note, a bar at a time, as the official scores have them
const TUNE = {
  CAN: ["4 7 7", "0 2", "4 5 7 9", "2", "4 6 6", "7 9", "11 11 9 9", "7 2 4", "5 4 2 4 5", "7 5 4 5 7", "9 7 5 4", "2 2 4", "5 4 2 4 5", "7 5 4 4", "2 7 7 6 4 6", "7", "4 7 7", "0", "5 9 9", "2", "7 8 8", "9 5 4 2", "0 2", "4", "7 12 12", "9 5 4 2", "7 -1", "0"],
  USA: ["-5 -8", "-12 -8 -5", "0 4 2", "0 -8 -6", "-5 -5 -5", "4 2 0", "-1 -3 -1", "0 0 -5", "-8 -12 -5 -8", "-12 -8 -5", "0 4 2", "0 -8 -6", "-5 -5 -5", "4 2 0", "-1 -3 -1", "0 0 -5", "-8 -12 4 4", "4 5 7", "7 5 4", "2 4 5", "5 5", "4 2 0", "-1 -3 -1", "0 -8 -6", "-5 -5", "0 0 0 -1", "-3 -3 -3", "2 5 4 2 0", "0 -1 -5 -5", "0 2 4 5", "7 0 2", "4 5 2", "0"],
};
for (const [nation, key] of [["CAN", 65], ["USA", 70]] as const) {
  const s = SCORES[nation], tune = tuneOf(nation), chords = chordsOf(nation); console.log(`\n${s.title}`);
  const bar = (b: number) => (s.pickup ? (b < s.pickup ? 0 : 1 + Math.floor((b - s.pickup) / s.perBar)) : Math.floor(b / s.perBar)), bars: number[][] = [];
  for (const x of tune) (bars[bar(x.beat)] ??= []).push(x.midi - key);
  const wrong = TUNE[nation].map((b, i) => (b === bars[i]?.join(" ") ? 0 : i + 1)).filter(Boolean);
  check("every bar has the notes it should", bars.length === TUNE[nation].length && !wrong.length, wrong.length ? `bars ${wrong}` : `${bars.length} bars, ${tune.length} notes`);
  check("and a bar's worth of them", s.tune.split("|").every((b, i) => Math.abs(b.trim().split(/\s+/).reduce((a, w) => a + +(w.split(":")[1] ?? 1), 0) - (s.pickup && !i ? s.pickup : s.perBar)) < 1e-9) && chords.length === (s.pickup ? 32 : 28) * s.perBar);
  check("every long note belongs to the chord under it", tune.filter((x) => x.beat >= s.pickup && x.beat % 1 === 0 && x.beats >= 1).every((x) => chords[x.beat - s.pickup].tones.includes(x.midi % 12)));
  const full = anthem(nation, "full"), short = anthem(nation, "short");
  check("just over a minute in full, about twenty seconds for the last lines", full.seconds > 60 && full.seconds < 80 && short.seconds > 17 && short.seconds < 25, `${full.seconds.toFixed(0)} s and ${short.seconds.toFixed(0)} s`);
  const t = (p: typeof full) => p.notes.filter((x) => x.part === "tune").map((x) => x.midi), a = t(full), b = t(short);
  check("the last lines are how it ends", b.length > 15 && a.slice(-b.length).join() === b.join());
  check("the harmony stays under the tune, and nothing runs past the end", [full, short].every((p) => p.notes.every((x) => x.at >= 0 && x.long > 0 && x.at + x.long <= p.seconds + 0.01) && p.notes.filter((x) => x.part === "tune").every((m) => p.notes.every((x) => x.part === "tune" || x.midi < m.midi || x.at + x.long <= m.at + 0.001 || x.at >= m.at + m.long - 0.001))));
}

console.log("\nIn the show");
const team = (x: string) => buildSimTeam(LEAGUE.players, LEAGUE.teams.find((y) => y.tri === x)!), byId = new Map(LEAGUE.players.map((p) => [p.id, p]));
const events = simulateGame(team("TOR"), team("BOS"), 5).events, tonight = anthemFor("TOR", "short")!, times = pregameTimes(tonight.seconds);
check("only what comes after it is later", times.away === PREGAME.away && times.home === PREGAME.home && [times.watch - PREGAME.watch, times.lights - PREGAME.lights, times.length - PREGAME.length].every((x) => Math.abs(x - tonight.seconds) < 1e-9) && JSON.stringify(pregameTimes()) === JSON.stringify(PREGAME));
const show = pregameShow(events, "TOR", "BOS", undefined, (id) => byId.get(id), tonight, times)!, told: string[] = [];
for (let t = 0; t < times.length; t += 0.05) { const g = pregameGraphic(show, t); if (g && told.at(-1) !== g.key) told.push(g.key); }
check("its flag goes up between the last man and the matchup to watch", told.slice(-3).join() === "pre-intro-5,pre-anthem,pre-watch", told.slice(-3).join());
check("everybody's in the light for it, with the house still down", pregameLit(show, times.anthem + 5).length === 12 && pregameDark(times.watch - 1, times) === 1 && pregameDark(times.length, times) === 0);
const c = new Choreographer({ home: "TOR", away: "BOS", events, info: playerInfo, pregame: times }), all = c.advanceTo(9), during = all.filter((f) => f.t + times.length > times.anthem + tonight.from + 1 && f.t + times.length < times.anthem + tonight.to);
const spots = new Map<number, [number, number]>(); let moved = 0, seen = 0;
for (const f of during) for (let i = 0; i < f.p.length; i += 5) { if (c.roles[f.p[i]].team === "REF") continue; seen++; const w = spots.get(f.p[i]); if (!w) spots.set(f.p[i], [f.p[i + 1], f.p[i + 2]]); else moved = Math.max(moved, Math.hypot(f.p[i + 1] - w[0], f.p[i + 2] - w[1])); }
check("twelve men stand still on the blue lines", spots.size === 12 && seen === during.length * 12 && moved < 1.5 && [...spots.values()].every(([x]) => Math.abs(Math.abs(x) - 25) < 1.5), `moved ${moved.toFixed(1)} ft`);

console.log(failed ? `\n${failed} of ${n} FAILED` : `\nAll ${n} checks passed`);
process.exit(failed ? 1 : 0);
