/**
 * Game plans, headlessly: matchup edges from real rosters, whether each lever
 * (forecheck, trap, line matching, familiarity) moves results the way it
 * should, AI counter-plans, and a season that logs your plans and saves them.
 *
 * Run:  node --import tsx scripts/gameplan-check.ts
 */
const mem = new Map<string, string>();
(globalThis as { localStorage?: unknown }).localStorage = {
  getItem: (k: string) => mem.get(k) ?? null, setItem: (k: string, v: string) => void mem.set(k, v), removeItem: (k: string) => void mem.delete(k),
  clear: () => mem.clear(), key: () => null, length: 0,
};
const { LEAGUE } = await import("../src/ui/league.ts");
const { buildSimTeams, simDay } = await import("../src/engine/season/season.ts");
const { simulateGame } = await import("../src/engine/sim/engine.ts");
const { matchupEdges, teamForGame, learnSystem, aiCounter, familiarityAdj } = await import("../src/engine/gamePlan.ts");
const { DEFAULT_TACTICS } = await import("../src/engine/tactics.ts");
type SimTeam = import("../src/engine/sim/engine.ts").SimTeam;

let fails = 0;
const check = (ok: boolean, what: string) => { if (!ok) fails++; console.log(`  ${ok ? "ok  " : "FAIL"} ${what}`); };
const teams = buildSimTeams(LEAGUE.players, LEAGUE.teams, { tactics: Object.fromEntries(LEAGUE.teams.map((t) => [t.tri, DEFAULT_TACTICS])) });
const T = (tri: string) => teams.get(tri)!;

console.log("matchup edges (forecheck / trap):");
const edges = Object.fromEntries(LEAGUE.teams.map((t) => [t.tri, matchupEdges(T(t.tri))]));
console.log("  " + ["CGY", "ANA", "DET", "COL", "NJD", "CAR", "FLA", "NSH", "WPG"].map((t) => `${t} ${edges[t].forecheck.toFixed(2)}/${edges[t].trap.toFixed(2)}`).join("  "));
check(edges.CGY.forecheck > 0.5 && edges.COL.forecheck < -0.5, "forecheck edge: Calgary's defence is a target, Colorado's isn't");
check(edges.FLA.trap > 0.5 && edges.NSH.trap < -0.5, "trap edge: Florida is fast, Nashville isn't");

/** Average goal difference per game for `me` against `opp`, alternating home and away, same seeds for every variant. */
function gd(me: SimTeam, opp: SimTeam, n = 1200): number {
  let d = 0;
  for (let i = 0; i < n; i++) {
    const home = i % 2 === 0;
    const [h, a] = home ? [teamForGame(me, opp, true), teamForGame(opp, me, false)] : [teamForGame(opp, me, true), teamForGame(me, opp, false)];
    const r = simulateGame(h, a, 7000 + i);
    d += home ? r.final.home - r.final.away : r.final.away - r.final.home;
  }
  return d / n;
}
const as = (t: SimTeam, patch: Partial<typeof DEFAULT_TACTICS>): SimTeam => ({ ...t, tactics: { ...t.tactics, ...patch } });
const t0 = Date.now();
const tor = T("TOR");

const vsCgy = gd(as(tor, { forecheck: "aggressive" }), T("CGY")) - gd(tor, T("CGY"));
const vsCol = gd(as(tor, { forecheck: "aggressive" }), T("COL")) - gd(tor, T("COL"));
console.log(`  aggressive forecheck vs normal: ${vsCgy >= 0 ? "+" : ""}${vsCgy.toFixed(3)} goals/game against CGY, ${vsCol >= 0 ? "+" : ""}${vsCol.toFixed(3)} against COL`);
check(vsCgy > vsCol + 0.05, "an aggressive forecheck pays off more against a weak puck-moving defence");

// 2,000 games a side: the trap edge is about 0.15 goals a game, and 1,200 games can land within 0.05 of nothing by chance
const vsFla = gd(as(tor, { style: "defensive" }), T("FLA"), 2000) - gd(tor, T("FLA"), 2000);
const vsNsh = gd(as(tor, { style: "defensive" }), T("NSH"), 2000) - gd(tor, T("NSH"), 2000);
console.log(`  trap vs balanced: ${vsFla >= 0 ? "+" : ""}${vsFla.toFixed(3)} goals/game against FLA, ${vsNsh >= 0 ? "+" : ""}${vsNsh.toFixed(3)} against NSH`);
check(vsFla > vsNsh + 0.05, "a trap pays off more against fast forwards");

// line matching against Edmonton's top line, at home
const edm = T("EDM");
const defOf = (t: SimTeam, ids: (number | null)[]) => ids.reduce<number>((s, id) => s + (id != null ? t.players.get(id)!.defense : 0), 0) / ids.length;
const bestD = [0, 1, 2].sort((a, b) => defOf(tor, tor.lineup.defensePairs[b]) - defOf(tor, tor.lineup.defensePairs[a]))[0];
const topLine = new Set(edm.lineup.forwardLines[0].filter((x): x is number => x != null));
const torLine1 = new Set(tor.lineup.forwardLines[0].filter((x): x is number => x != null));
const pairIds = new Set(tor.lineup.defensePairs[bestD].filter((x): x is number => x != null));
function matchStats(me: SimTeam, n = 1200): { pts: number; toi: number; pairToi: number } {
  let pts = 0, toi = 0, pairToi = 0;
  for (let i = 0; i < n; i++) {
    const r = simulateGame(teamForGame(me, edm, true), teamForGame(edm, me, false), 9000 + i);
    for (const sk of r.away.skaters) if (topLine.has(sk.id)) pts += sk.points;
    for (const sk of r.home.skaters) if (torLine1.has(sk.id)) toi += sk.toiSeconds / 60 / 3;
    for (const sk of r.home.skaters) if (pairIds.has(sk.id)) pairToi += sk.toiSeconds / 60 / 2;
  }
  return { pts: pts / n, toi: toi / n, pairToi: pairToi / n };
}
const shadow = (fwd: number | null, def: number | null): SimTeam => ({ ...tor, plans: { EDM: { shadow: { fwd, def } } } });
const plain = matchStats(tor), pair = matchStats(shadow(null, bestD)), fourth = matchStats(shadow(3, null));
console.log(`  Edmonton's top line: ${plain.pts.toFixed(2)} points/game normally, ${pair.pts.toFixed(2)} against shutdown pair ${bestD + 1}, ${fourth.pts.toFixed(2)} against the 4th line`);
console.log(`  shutdown pair ${bestD + 1}: ${plain.pairToi.toFixed(1)} min a game normally, ${pair.pairToi.toFixed(1)} shadowing`);
check(pair.pairToi > plain.pairToi * 1.15, "the shutdown pair logs heavy minutes");
check(pair.pts <= plain.pts * 1.01, "and their top line does no better against it");
check(fourth.pts > plain.pts * 1.05, "throwing the 4th line at them makes it worse");
console.log(`  Toronto's top line: ${plain.toi.toFixed(1)} min a game normally, ${fourth.toi.toFixed(1)} with the 4th line shadowing`);
check(Math.abs(fourth.toi - plain.toi) < plain.toi * 0.12, "every line keeps playing its turn (our lines follow theirs)");
const gdPlain = gd(tor, edm), gdPair = gd(shadow(null, bestD), edm);
console.log(`  Toronto against Edmonton: ${gdPlain.toFixed(3)} goals/game normally, ${gdPair.toFixed(3)} with the shutdown pair`);

// familiarity
const fresh = { ...tor, familiarity: {} as Record<string, number> };
const known = { ...tor, familiarity: { "balanced/normal": 100 } };
const famCost = gd(known, T("BUF")) - gd(fresh, T("BUF"));
console.log(`  an unknown system costs ${famCost.toFixed(3)} goals/game (rating ${familiarityAdj(0)})`);
check(famCost > 0.05, "running a system the players don't know costs games");
const fam: Record<string, number> = { "balanced/normal": 100 };
for (let i = 0; i < 9; i++) learnSystem(fam, "defensive/passive");
check(fam["defensive/passive"] === 100 && fam["balanced/normal"] === 91, `a new system is learned in 9 games, the old one fades (${JSON.stringify(fam)})`);

// AI counters
const cgyVsYou = aiCounter(as(T("BOS"), { forecheck: "normal" }), T("CGY"));
check(cgyVsYou.forecheck === "aggressive", "an AI club forechecks hard against a defence that can't move the puck");
console.log(`  (engine checks took ${Date.now() - t0} ms)`);

// a season: plans in force, logged and saved
const { useGm } = await import("../src/ui/store.ts");
const { getSeason, simWith } = await import("../src/ui/season/seasonSession.ts");
const G = () => useGm.getState();
G().setTeam("TOR");
const season = getSeason(G().seasonEpoch, G().seasonYear);
const next = season.schedule.filter((g) => g.homeTri === "TOR" || g.awayTri === "TOR").slice(0, 3);
const opp = (g: (typeof next)[number]) => (g.homeTri === "TOR" ? g.awayTri : g.homeTri);
G().setGamePlan(opp(next[0]), { forecheck: "aggressive", shadow: { fwd: 2, def: 1 } });
G().setGamePlan(opp(next[1]), { style: "defensive" });
G().setGamePlan("CGY", null);
simWith((s) => { while (s.phase === "regular" && !next[2].result) simDay(s); });
const log = season.planLog ?? [];
console.log(`  plan log: ${log.map((g) => `${g.opp} ${g.sys}${g.plan ? " (plan)" : ""}${g.shadow ? " matched" : ""} ${g.gf}-${g.ga} ${g.res}`).join(", ")}`);
check(log.length === 3, "every one of your games is logged");
check(log[0].plan && log[0].shadow && log[0].sys === "balanced/aggressive", "the first game ran the plan: aggressive forecheck, line matching");
check(log[1].plan && log[1].sys === "defensive/normal" && !log[1].shadow, "the second ran the trap, no matching");
check(!log[2].plan && log[2].sys === "balanced/normal", "the third ran your usual system");
console.log(`  familiarity: ${JSON.stringify(season.familiarity)}`);
check((season.familiarity?.["balanced/aggressive"] ?? 0) === 10 && (season.familiarity?.["defensive/normal"] ?? 0) === 11 && season.familiarity?.["balanced/normal"] === 100, "each system you ran is being learned (and fades a point a game when it isn't)");
const saved = JSON.parse(mem.get([...mem.keys()].find((k) => k.includes("season"))!)!);
check(saved.planLog?.length === 3 && !!saved.familiarity, "the plan log and familiarity are saved with the season");
check(Object.keys(G().gamePlans).length === 2, "plans are kept by opponent; clearing one removes it");
console.log(fails ? `\n${fails} check(s) failed` : "\nall checks passed");
