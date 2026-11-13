/**
 * Development arcs, headlessly: arcs and position curves, eight summers of
 * the whole league against the old fixed curve (no drift, realistic peak
 * ages, a sensible number of surprises), then a real season: mid-season
 * turns, the summer's turns, ceilings that move, the news and your report.
 *
 * Run:  node --import tsx scripts/arcs-check.ts
 */
const mem = new Map<string, string>();
(globalThis as { localStorage?: unknown }).localStorage = {
  getItem: (k: string) => mem.get(k) ?? null, setItem: (k: string, v: string) => void mem.set(k, v), removeItem: (k: string) => void mem.delete(k),
  clear: () => mem.clear(), key: () => null, length: 0,
};
const { LEAGUE, allPlayers } = await import("../src/ui/league.ts");
const { arcOf, curveDelta, summerTurn, ARC_LABEL } = await import("../src/engine/arcs.ts");
const { devDelta } = await import("../src/engine/offseason/development.ts");
const { Rng } = await import("../src/engine/sim/rng.ts");
type Arc = import("../src/engine/arcs.ts").Arc;

let fails = 0;
const check = (ok: boolean, what: string) => { if (!ok) fails++; console.log(`  ${ok ? "ok  " : "FAIL"} ${what}`); };
const avg = (xs: number[]) => xs.reduce((a, b) => a + b, 0) / (xs.length || 1);

// arcs
const counts: Record<string, number> = {};
for (const p of LEAGUE.players) counts[arcOf(p.id)] = (counts[arcOf(p.id)] ?? 0) + 1;
console.log("  arcs: " + Object.entries(counts).map(([k, v]) => `${ARC_LABEL[k as Arc]} ${(100 * v / LEAGUE.players.length).toFixed(0)}%`).join(", "));
check(counts.steady / LEAGUE.players.length > 0.5 && counts.steady / LEAGUE.players.length < 0.7, "most players are steady developers");

// position curves: a 24-year-old with room, a 31-year-old
const c = (age: number, pos: "C" | "D" | "G", ovr = 75, pot = 85) => curveDelta(ovr, age, pot, pos, "steady");
console.log(`  with room to grow, at 19: F ${c(19, "C")}, G ${c(19, "G")}; at 28: F ${c(28, "C")}, D ${c(28, "D")}, G ${c(28, "G")};  at 32: F ${c(32, "C", 85, 85)}, D ${c(32, "D", 85, 85)}, G ${c(32, "G", 85, 85)}`);
check(c(28, "D") > c(28, "C") && c(29, "G") > c(29, "C") && c(32, "G", 85, 85) > c(32, "C", 85, 85) && c(19, "G") < c(19, "C"), "goalies grow slower and longer, and defencemen and goalies age later than forwards");

// eight summers of the whole league, old curve vs arcs
type P = { id: number; pos: "C" | "LW" | "RW" | "D" | "G"; age: number; ovr: number; pot: number; lastD: number | null; stalled: boolean; peakAge: number; peak: number };
const start = (): P[] => LEAGUE.players.filter((p) => p.team && p.team !== "FA").map((p) => ({ id: p.id, pos: p.pos, age: p.age ?? 27, ovr: p.overall, pot: p.potential ?? p.overall, lastD: null, stalled: false, peakAge: p.age ?? 27, peak: p.overall }));
const oldW = start(), newW = start();
const rng = new Rng(99), perfRng = new Rng(7);
const kinds: Record<string, number> = {};
const first: Record<string, number> = {};
const gauss = () => { let u = 0, v = 0; while (!u) u = perfRng.next(); while (!v) v = perfRng.next(); return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v); };
for (let y = 0; y < 8; y++) {
  for (const p of oldW) { p.ovr = Math.max(30, Math.min(99, p.ovr + devDelta(p.ovr, p.age, p.pot))); p.age++; if (p.ovr > p.peak) { p.peak = p.ovr; p.peakAge = p.age; } }
  for (const p of newW) {
    const arc = arcOf(p.id);
    const d0 = curveDelta(p.ovr, p.age, p.pot, p.pos, arc);
    const perf = perfRng.chance(0.25) ? null : Math.max(0.1, 0.91 + 0.36 * gauss());
    const t = summerTurn({ age: p.age, pos: p.pos, overall: p.ovr, potential: p.pot, arc, d: d0, perf, lastD: p.lastD, stalledLast: p.stalled, benched: false, mentor: rng.chance(0.08) }, rng);
    if (t.kind) { kinds[t.kind] = (kinds[t.kind] ?? 0) + 1; if (y === 0) first[t.kind] = (first[t.kind] ?? 0) + 1; }
    p.pot = Math.max(p.ovr + t.d, Math.min(99, p.pot + t.pot));
    p.stalled = t.d === 0 && p.age <= 26 && p.pot > p.ovr;
    p.lastD = t.d;
    p.ovr = Math.max(30, Math.min(99, p.ovr + t.d)); p.age++;
    if (p.ovr > p.peak) { p.peak = p.ovr; p.peakAge = p.age; }
  }
}
const n = newW.length;
console.log(`  after 8 summers, mean overall: old curve ${avg(oldW.map((p) => p.ovr)).toFixed(2)}, arcs ${avg(newW.map((p) => p.ovr)).toFixed(2)}`);
check(Math.abs(avg(oldW.map((p) => p.ovr)) - avg(newW.map((p) => p.ovr))) < 1.5, "no drift: arcs reshape careers without inflating the league");
console.log(`  turns in the first summer (of ${n} players): ` + Object.entries(first).sort((a, b) => b[1] - a[1]).map(([k, v]) => `${k} ${v}`).join(", "));
check((first.breakout ?? 0) >= 8 && (first.breakout ?? 0) <= 60, "a dozen or two breakouts a summer, not hundreds");
check((first.hitTheWall ?? 0) <= 40 && (first.defyingAge ?? 0) <= 40, "hitting the wall and defying age stay notable");
// a bust takes two stalled summers in a row, a handful in eight league summers at most: sample that case directly
const bustRng = new Rng(5);
let busts = 0;
for (let i = 0; i < 1000; i++) if (summerTurn({ age: 21, pos: "C", overall: 70, potential: 80, arc: "steady", d: 2, perf: null, lastD: 0, stalledLast: true, benched: false, mentor: false }, bustRng).kind === "bust") busts++;
check((kinds.hitTheWall ?? 0) > 0 && (kinds.defyingAge ?? 0) > 0 && (kinds.lateBloom ?? 0) > 0 && (kinds.stall ?? 0) > 0 && busts > 0, `every kind of turn happens (a second stalled summer lowers the ceiling ${busts} times in 1000)`);
// peak ages for players who started young
const young = (w: P[], pos: string[]) => avg(w.filter((p, i) => oldW[i].age - 8 <= 21 && pos.includes(p.pos)).map((p) => p.peakAge));
console.log(`  peak age of players who started at 21 or younger: forwards ${young(newW, ["C", "LW", "RW"]).toFixed(1)}, defence ${young(newW, ["D"]).toFixed(1)}, goalies ${young(newW, ["G"]).toFixed(1)} (old curve: ${young(oldW, ["C", "LW", "RW"]).toFixed(1)} / ${young(oldW, ["D"]).toFixed(1)} / ${young(oldW, ["G"]).toFixed(1)})`);
// the curve alone: the same 19-year-old prospect (68, ceiling 90) as a forward, a defenceman and a goalie
const career = (pos: "C" | "D" | "G") => { let o = 68, peak = 0, peakAge = 19, at30 = 0; for (let age = 19; age <= 38; age++) { o += curveDelta(o, age, 90, pos, "steady"); if (o > peak) { peak = o; peakAge = age + 1; } if (age + 1 === 34) at30 = o; } return { peakAge, at34: at30, end: o }; };
const cf = career("C"), cd = career("D"), cg = career("G");
console.log(`  curve alone, a 68/90 prospect at 19: reaches his peak at F ${cf.peakAge}, D ${cd.peakAge}, G ${cg.peakAge}; at 34: F ${cf.at34}, D ${cd.at34}, G ${cg.at34}`);
check(cg.peakAge > cf.peakAge && cg.at34 > cf.at34 && cd.at34 >= cf.at34, "goalies peak later and last longer; defencemen age later than forwards");
const spread = (w: P[]) => { const ds = w.map((p, i) => p.ovr - start()[i].ovr); const m = avg(ds); return Math.sqrt(avg(ds.map((d) => (d - m) ** 2))); };
console.log(`  spread of eight-year changes: old ${spread(oldW).toFixed(2)}, arcs ${spread(newW).toFixed(2)}`);
check(spread(newW) > spread(oldW), "careers are less predictable than one fixed curve");

// a real season
const { useGm } = await import("../src/ui/store.ts");
const { getSeason, simWith } = await import("../src/ui/season/seasonSession.ts");
const { simRegularSeason } = await import("../src/engine/season/season.ts");
const G = () => useGm.getState();
G().setTeam("TOR");
const season = getSeason(G().seasonEpoch, G().seasonYear);
simWith((s) => simRegularSeason(s));
const mid = G().arcs.log.filter((e) => e.when !== "Offseason");
console.log(`  mid-season turns: ${mid.map((e) => `${e.name} (${e.team}, ${e.age}) ${e.kind} ${e.d > 0 ? "+" : ""}${e.d}`).join(", ") || "none"}`);
check(G().arcs.mid.done === 2, "both mid-season checkpoints ran");
check(mid.length <= 25, `a handful of mid-season turns (${mid.length})`);
if (mid[0]) {
  const p = allPlayers(G()).find((x) => x.id === mid[0].id)!;
  check(p.overall === mid[0].ovr, "a mid-season turn changes the rating right away");
}
G().recordCareers(season.year, season.playerStats);
const before = new Map(allPlayers(G()).map((p) => [p.id, p]));
G().enterOffseason(LEAGUE.teams.map((t) => t.tri));
const summer = G().arcs.log.filter((e) => e.when === "Offseason");
console.log(`  summer turns: ${summer.length}; e.g. ${summer.slice(0, 6).map((e) => `${e.name} ${e.kind} ${e.d > 0 ? "+" : ""}${e.d}${e.note ? ` (${e.note})` : ""}`).join("; ")}`);
check(summer.length > 20, "the summer brings its turns");
const raised = summer.find((e) => e.pot > 0);
if (raised) {
  const now = allPlayers(G()).find((p) => p.id === raised.id)!;
  check((now.potential ?? 0) >= (before.get(raised.id)!.potential ?? 0) + raised.pot - 1, `ceilings move: ${raised.name} ${before.get(raised.id)!.potential} -> ${now.potential}`);
}
const hist = Object.entries(G().arcs.history).find(([, h]) => h.filter((v) => v != null).length >= 2);
check(!!hist, `rating history kept (${hist ? `${hist[0]}: ${hist[1].join(", ")}` : "none"})`);
const report = G().inbox.find((m) => m.id === `dev-${season.year + 1}`);
console.log(`  your report: ${report?.body.slice(0, 260) ?? "missing"}`);
check(!!report, "your club gets a development report");
const stories = G().news.filter((x) => x.id.startsWith("n-arc-"));
console.log(`  stories: ${stories.slice(0, 4).map((x) => x.title).join(" | ")}`);
check(stories.length > 0, "development turns make the news");
console.log(fails ? `\n${fails} check(s) failed` : "\nall checks passed");
