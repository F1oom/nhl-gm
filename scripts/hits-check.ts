/**
 * Hits and physical play, headlessly: every skater hits and blocks shots at his
 * real rate, so the league's totals and leaders look like the NHL's; an
 * aggressive forecheck hits more; each hit taken wears a player down; players
 * who took a pounding get hurt more often; and box scores and season stats keep
 * the hits and blocks.
 *
 * Run:  node --import tsx scripts/hits-check.ts
 */
const mem = new Map<string, string>();
(globalThis as { localStorage?: unknown }).localStorage = {
  getItem: (k: string) => mem.get(k) ?? null, setItem: (k: string, v: string) => void mem.set(k, v), removeItem: (k: string) => void mem.delete(k),
  clear: () => mem.clear(), key: () => null, length: 0,
};
const { LEAGUE } = await import("../src/ui/league.ts");
const { buildSimTeam } = await import("../src/engine/roster.ts");
const { simulateGame } = await import("../src/engine/sim/engine.ts");
const { physicalOf } = await import("../src/engine/sim/physical.ts");
const { compactBox, expandTeam } = await import("../src/engine/season/boxscore.ts");
const { useGm } = await import("../src/ui/store.ts");
const { getSeason, simWith } = await import("../src/ui/season/seasonSession.ts");
const { simDay } = await import("../src/engine/season/season.ts");
const realHits = (await import("../src/data/generated/physical.json")).default as unknown as Record<string, [number, number, number]>;
type Team = ReturnType<typeof buildSimTeam>;

let fails = 0;
const check = (ok: boolean, what: string) => { if (!ok) fails++; console.log(`  ${ok ? "ok  " : "FAIL"} ${what}`); };
const f1 = (x: number) => x.toFixed(1), f2 = (x: number) => x.toFixed(2);
const nameOf = (id: number) => LEAGUE.players.find((p) => p.id === id)?.name ?? `#${id}`;

// --- a season of games --------------------------------------------------------------
const teams = LEAGUE.teams.map((t) => buildSimTeam(LEAGUE.players, t));
let g = 0, hits = 0, blocks = 0, goals = 0, big = 0, books = true;
const by: Record<number, { hits: number; blocks: number; gp: number; toi: number }> = {};
let sample: import("../src/engine/sim/events.ts").SimResult | null = null;
for (let i = 0; i < 1312; i++) {
  const h = teams[i % 32], a = teams[(i * 7 + 5) % 32];
  if (h === a) continue;
  const r = simulateGame(h, a, 90000 + i); g++;
  sample ??= r;
  hits += r.home.hits + r.away.hits; blocks += r.home.blocks + r.away.blocks; goals += r.final.home + r.final.away;
  for (const e of r.events) if (e.type === "hit" && e.big) big++;
  for (const b of [r.home, r.away]) {
    if (b.skaters.reduce((t, s) => t + s.hits, 0) !== b.hits) books = false;
    for (const s of b.skaters) { const x = (by[s.id] ??= { hits: 0, blocks: 0, gp: 0, toi: 0 }); x.hits += s.hits; x.blocks += s.blocks; x.gp++; x.toi += s.toiSeconds; }
  }
}
console.log(`  ${g} games: ${f1(hits / g / 2)} hits and ${f1(blocks / g / 2)} blocked shots a club game, ${f2(big / g)} big hits a game, ${f2(goals / g / 2)} goals`);
check(hits / g / 2 >= 18 && hits / g / 2 <= 24 && blocks / g / 2 >= 13 && blocks / g / 2 <= 17, "hits and blocks like the NHL's (about 20 and 15 a club game)");
check(goals / g / 2 >= 2.9 && goals / g / 2 <= 3.4, "scoring stays where it was");
check(books, "a club's hits add up from its players'");
const per82 = (v: number, gp: number) => (v / gp) * 82;
const regs = Object.entries(by).filter(([, v]) => v.gp >= 30).map(([id, v]) => ({ id: Number(id), ...v }));
const topH = [...regs].sort((a, b) => b.hits / b.gp - a.hits / a.gp), topB = [...regs].sort((a, b) => b.blocks / b.gp - a.blocks / a.gp);
console.log(`  hits per 82: ${topH.slice(0, 6).map((x) => `${nameOf(x.id)} ${per82(x.hits, x.gp).toFixed(0)}`).join(", ")}`);
console.log(`  blocks per 82: ${topB.slice(0, 6).map((x) => `${nameOf(x.id)} ${per82(x.blocks, x.gp).toFixed(0)}`).join(", ")}`);
// (the NHL's record for blocks is 283, Kris Russell in 2014-15)
check(per82(topH[0].hits, topH[0].gp) >= 250 && per82(topH[0].hits, topH[0].gp) <= 460 && per82(topB[0].blocks, topB[0].gp) >= 160 && per82(topB[0].blocks, topB[0].gp) <= 290, "the leaders have NHL-like totals (about 300 hits and 200 blocks)");
// the real leaders lead here too
const realTop = Object.entries(realHits).filter(([id, v]) => v[2] >= 100 && by[Number(id)]?.gp >= 30).sort((a, b) => b[1][0] - a[1][0]).slice(0, 15).map(([id]) => Number(id));
const simTop = new Set(topH.slice(0, 25).map((x) => x.id));
const overlap = realTop.filter((id) => simTop.has(id)).length;
check(overlap >= 8, `the real big hitters are the big hitters here (${overlap} of the real top 15 by hits per 60 are in the top 25)`);
// each player's hits follow his real rate
const pairs = regs.map((x) => [x.hits / (x.toi / 3600), physicalOf({ id: x.id, pos: LEAGUE.players.find((p) => p.id === x.id)?.pos ?? "C" }).hits60]);
const mean = (xs: number[]) => xs.reduce((a, b) => a + b, 0) / xs.length;
const mx = mean(pairs.map((p) => p[0])), my = mean(pairs.map((p) => p[1]));
const corr = pairs.reduce((t, [x, y]) => t + (x - mx) * (y - my), 0) / Math.sqrt(pairs.reduce((t, [x]) => t + (x - mx) ** 2, 0) * pairs.reduce((t, [, y]) => t + (y - my) ** 2, 0));
check(corr > 0.85, `a player's hits per 60 follow his real rate (correlation ${f2(corr)})`);
const mcd = by[LEAGUE.players.find((p) => p.name === "Connor McDavid")!.id];
check(per82(mcd.hits, mcd.gp) < 0.4 * per82(topH[0].hits, topH[0].gp), `stars don't run people over: McDavid ${per82(mcd.hits, mcd.gp).toFixed(0)} hits per 82`);

// --- the forecheck, and the toll --------------------------------------------------------
const buf = teams[LEAGUE.teams.findIndex((t) => t.tri === "BUF")], tbl = teams[LEAGUE.teams.findIndex((t) => t.tri === "TBL")];
const fc = (t: Team, f: "passive" | "aggressive"): Team => ({ ...t, tactics: { ...t.tactics, forecheck: f, adaptive: false } });
const hitsBy = (t: Team) => { let n = 0; for (let i = 0; i < 300; i++) n += simulateGame(t, tbl, 71000 + i).home.hits; return n / 300; };
const agg = hitsBy(fc(buf, "aggressive")), pas = hitsBy(fc(buf, "passive"));
check(agg > pas * 1.25, `an aggressive forecheck finishes more checks (${f1(agg)} hits a game, ${f1(pas)} sitting back)`);
// a lineup of bruisers against one that doesn't hit: the side taking the hits wears down
const bruisers = (t: Team, k: number): Team => { const players = new Map(t.players); for (const [id, p] of players) players.set(id, { ...p, phys: { ...p.phys, hits60: p.phys.hits60 * k } }); return { ...t, players }; };
const xgShare = (opp: Team) => { let f = 0, a = 0; for (let i = 0; i < 1200; i++) { const r = simulateGame(buf, opp, 81000 + i); f += r.home.xg ?? 0; a += r.away.xg ?? 0; } return (100 * f) / (f + a); };
const soft = xgShare(bruisers(tbl, 0)), hard = xgShare(bruisers(tbl, 5));
console.log(`  Buffalo's expected-goal share against a Tampa hitting five times as much ${f1(hard)}%, against one that never hits ${f1(soft)}%`);
check(soft > hard + 0.4 && soft - hard < 3, "taking a pounding wears a club down a little, but hitting doesn't win games on its own (as the research finds)");

// --- the box score keeps them ----------------------------------------------------------
const cb = JSON.parse(JSON.stringify(compactBox(sample!)));
const info = (id: number) => ({ name: nameOf(id), pos: "C" as const });
const ex = expandTeam(cb.h, info, cb.pens?.filter((p: number[]) => p[2] === 0));
check(ex.hits === sample!.home.hits && ex.skaters.reduce((t, s) => t + s.hits + s.blocks, 0) === sample!.home.skaters.reduce((t, s) => t + s.hits + s.blocks, 0), "a saved box score keeps the hits and blocks");

// --- a season: injuries follow the pounding ------------------------------------------------
const G = () => useGm.getState();
G().setTeam("BOS");
getSeason(G().seasonEpoch, G().seasonYear);
let victims = 0, victimTaken = 0, all = 0, allTaken = 0, hurtGames = 0;
simWith((s) => {
  while (s.phase === "regular") {
    const day = s.schedule[s.nextGame]?.day;
    const before = new Set((s.injuryLog ?? []).map((i) => `${i.playerId}-${i.day}`));
    const taken = new Map<number, number>();
    simDay(s, (_g, res) => { hurtGames += 2; for (const b of [res.home, res.away]) for (const sk of b.skaters) if (sk.toiSeconds > 0) { taken.set(sk.id, (sk.taken ?? 0) + (sk.bigTaken ?? 0)); all++; allTaken += (sk.taken ?? 0) + (sk.bigTaken ?? 0); } });
    for (const inj of s.injuryLog ?? []) if (inj.day === day && !before.has(`${inj.playerId}-${inj.day}`) && taken.has(inj.playerId)) { victims++; victimTaken += taken.get(inj.playerId)!; }
  }
});
console.log(`  injured players had taken ${f2(victimTaken / victims)} hits in that game (big ones twice), against ${f2(allTaken / all)} for everyone; ${f2(victims / hurtGames)} injuries a club game`);
check(victimTaken / victims > 1.15 * (allTaken / all), "the players who took a pounding are the ones getting hurt"); // (about 1.25 times as many, give or take 0.05 in a season)
check(victims / hurtGames >= 0.25 && victims / hurtGames <= 0.4, "and about as many injuries as before (about 0.3 a club game)");
const season = getSeason(G().seasonEpoch, G().seasonYear);
const st = Object.values(season.playerStats).filter((x) => x.pos !== "G");
check(st.some((x) => (x.hits ?? 0) > 150) && st.some((x) => (x.blocks ?? 0) > 100), "season stats keep each player's hits and blocks");
console.log(fails ? `\n${fails} check(s) failed` : "\nall checks passed");
