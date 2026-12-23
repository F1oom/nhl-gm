/**
 * Scouting, headlessly: what you know about players on other clubs (public
 * ability for NHL regulars, ranges for ceilings and for minor-leaguers, the
 * truth always inside the range); your scouting staff and their trips to the
 * hockey world's regions (a week of games in season, a report that builds a
 * little every game, your scouting list watched first, the report in your
 * inbox); the draft class scouted region by region; the scouting director
 * running it all through a long sim; one trip per scout in each stretch of
 * the offseason; and the shortlist.
 *
 * Run:  node --import tsx scripts/scouting-check.ts
 */
const mem = new Map<string, string>();
(globalThis as { localStorage?: unknown }).localStorage = {
  getItem: (k: string) => mem.get(k) ?? null, setItem: (k: string, v: string) => void mem.set(k, v), removeItem: (k: string) => void mem.delete(k),
  clear: () => mem.clear(), key: () => null, length: 0,
};
const { useGm, draftClassYear } = await import("../src/ui/store.ts");
const { getSeason, simWith } = await import("../src/ui/season/seasonSession.ts");
const { simDay, currentDay } = await import("../src/engine/season/season.ts");
const { allPlayers, LEAGUE } = await import("../src/ui/league.ts");
const { knower, availabilityOf, cornerstones, deskOf, sendScout, setAutoScouting, draftClass, prospectRegionOf, targetsIn } = await import("../src/ui/scoutingOffice.ts");
const { makeScouts, REGION } = await import("../src/engine/scoutTrips.ts");
const { consensusValue, scoutReport } = await import("../src/engine/offseason/scouting.ts");
const { minorsSet } = await import("../src/engine/minors.ts");

const G = () => useGm.getState();
let fails = 0;
const check = (ok: boolean, what: string) => { if (!ok) fails++; console.log(`  ${ok ? "ok  " : "FAIL"} ${what}`); };
G().setTeam("TOR");
const season = getSeason(G().seasonEpoch, G().seasonYear);
const players = allPlayers({ rosters: G().rosters, playerMods: G().playerMods, prospects: G().prospects, contracts: G().contracts, retired: G().retired, ltir: G().ltir });
const see = knower(G(), players);
const minors = new Set<number>(); for (const t of LEAGUE.teams) for (const id of minorsSet(players, G().assignments, t.tri)) minors.add(id);
const div = new Set(LEAGUE.teams.filter((t) => t.division === "Atlantic").map((t) => t.tri));

// --- what you know without scouting ------------------------------------------------------------
const mine = players.filter((p) => p.team === "TOR");
check(mine.every((p) => see(p).known.level === 3 && see(p).report.ovr === p.overall && see(p).report.pot === (p.potential ?? p.overall)), "your own players: everything exact");
const youngNhl = players.filter((p) => p.team !== "TOR" && p.team !== "FA" && !minors.has(p.id) && (p.age ?? 30) < 25);
check(youngNhl.every((p) => see(p).known.ovrExact && see(p).report.ovr === p.overall), `young NHL regulars elsewhere: ability public (${youngNhl.length})`);
const rangeOf = (p: (typeof players)[number]) => see(p).report.potHi - see(p).report.potLo;
const rivals = youngNhl.filter((p) => div.has(p.team)), far = youngNhl.filter((p) => !div.has(p.team));
const avg = (xs: number[]) => xs.reduce((a, b) => a + b, 0) / Math.max(1, xs.length);
check(avg(rivals.map(rangeOf)) < avg(far.map(rangeOf)), "division rivals' ceilings are narrower (you see them more)");
const farmhands = players.filter((p) => p.team !== "TOR" && minors.has(p.id) && (p.age ?? 30) < 27);
check(farmhands.length > 10 && /* (with the hurt on injured reserve, most of the data's players start in the NHL) */ farmhands.every((p) => !see(p).known.ovrExact), `other clubs' young minor-leaguers: ability is a range too (${farmhands.length})`);
const inside = (k: ReturnType<typeof knower>) => players.every((p) => { const r = k(p).report; return r.ovrLo <= p.overall && p.overall <= r.ovrHi && r.potLo <= (p.potential ?? p.overall) && (p.potential ?? p.overall) <= r.potHi; });
check(inside(see), "the truth always lies inside the range");
const core = cornerstones(players);
const mcd = players.find((p) => p.name === "Connor McDavid")!;
check(availabilityOf(mcd, { you: "TOR", holdout: false, bait: new Set(), core })?.label === "Untouchable", "a club's cornerstone is untouchable");

// --- your staff ----------------------------------------------------------------------------------------
const desk = deskOf(G());
check(desk.scouts.length === 5 && desk.scouts.filter((s) => s.kind === "amateur").length === 3 && JSON.stringify(makeScouts("TOR").map((s) => s.name)) === JSON.stringify(desk.scouts.map((s) => s.name)), `five scouts, three amateur and two pro, the same staff every time (${desk.scouts.map((s) => `${s.name} ${s.rating} ${REGION[s.home].name}`).join(", ")})`);
const pro = desk.scouts.find((s) => s.kind === "pro")!, am = desk.scouts.find((s) => s.kind === "amateur")!;
check(!!sendScout(pro.id, "OHL") && !!sendScout(am.id, "NHLE"), "pro scouts cover the pros, amateur scouts the draft");

// --- a pro trip, with a player on your list -----------------------------------------------------------
const ex = farmhands.sort((a, b) => (b.potential ?? 0) - (a.potential ?? 0))[5];
G().toggleWatch(ex.id);
const day0 = currentDay(season);
check(sendScout(pro.id, "MIN") == null && deskOf().scouts.find((s) => s.id === pro.id)!.trip?.until === day0 + 7, "a trip is a week of games");
check(!!sendScout(pro.id, "NHLW"), "and he can't be in two places at once");
simWith((s) => { const stop = currentDay(s) + 3; while (currentDay(s) < stop) simDay(s); });
const mid = { ...G().proScout.known };
const midN = Object.keys(mid).length;
check(midN > 0 && Object.values(mid).every((v) => v < 3) && !!deskOf().scouts.find((s) => s.id === pro.id)!.trip, `three days in: reports building on ${midN} players, none finished, the scout still out`);
simWith((s) => { const stop = currentDay(s) + 4; while (currentDay(s) < stop) simDay(s); });
const back = deskOf().scouts.find((s) => s.id === pro.id)!;
const known = G().proScout.known;
const others = farmhands.filter((p) => p.id !== ex.id && known[p.id] != null);
console.log(`  after a week in the minors: ${Object.keys(known).length} players scouted; ${ex.name} (on your list) at ${known[ex.id]?.toFixed(2)}, the others ${avg(others.map((p) => known[p.id])).toFixed(2)} on average`);
check(!back.trip, "back after the week");
check((known[ex.id] ?? 0) > 2 * avg(others.map((p) => known[p.id])), "the player on your scouting list got watched first");
check(inside(knower(G(), players)), "the truth still lies inside the range as reports sharpen");
const msg = G().inbox.find((m) => m.id.startsWith("scouts-"));
check(!!msg && deskOf().log.length === 1, `his report is in your inbox and on the scouting page: "${msg?.title}"`);
console.log(`  ${msg?.body}`);

// --- the draft class, region by region ---------------------------------------------------------------
const cls = draftClass(G());
const regions = new Map<string, number>(); for (const p of cls) regions.set(prospectRegionOf(p), (regions.get(prospectRegionOf(p)) ?? 0) + 1);
console.log(`  ${cls.length} prospects: ${[...regions].sort((a, b) => b[1] - a[1]).map(([r, n]) => `${REGION[r as keyof typeof REGION].name} ${n}`).join(", ")}`);
check((regions.get("OHL") ?? 0) + (regions.get("WHL") ?? 0) + (regions.get("QMJHL") ?? 0) > 0.3 * cls.length && regions.size >= 8, "the class plays all over: the Canadian junior leagues most, then the US and Europe");
// the scouting director takes it from here: the rest of the season in one long sim
setAutoScouting(true);
const scoutMsgs = () => G().inbox.filter((m) => m.id.startsWith("scouts-")).length;
const inboxBefore = scoutMsgs();
simWith((s) => { while (s.phase === "regular") simDay(s); });
const year = draftClassYear(G());
const lv = (id: number) => (G().scouting.year === year ? G().scouting.levels[id] ?? 0 : 0);
const cons = [...cls].sort((a, b) => consensusValue(b) - consensusValue(a));
const fullN = cls.filter((p) => lv(p.id) >= 3 - 1e-9).length, scouted = cls.filter((p) => lv(p.id) >= 1).length;
const top40 = cons.slice(0, 40).filter((p) => lv(p.id) >= 1).length;
console.log(`  a season of the scouting director: ${fullN} full reports and ${scouted} prospects scouted of ${cls.length}; ${top40} of the consensus top 40 scouted; ${deskOf().log.length} trip reports`);
check(fullN >= 8 && fullN <= 80 && scouted >= 60, "a season's scouting gets to know the class: full reports on the best, a read on many more");
check(top40 >= 30, "the best prospects are the ones seen most");
check(deskOf().log.length >= 40 && scoutMsgs() - inboxBefore <= 3, "the scouts kept going all season (trips chained through one long sim), without flooding your inbox");
check(deskOf().log.some((l) => l.body.includes("Better than people think") || l.body.includes("Not sold")), "and their reports pick out the players the consensus has wrong");
const r0 = scoutReport(cons[0], Math.floor(lv(cons[0].id) + 1e-9));
check(cls.every((p) => { const r = scoutReport(p, Math.floor(lv(p.id) + 1e-9)); return r.potLo <= (p.potential ?? p.overall) && (p.potential ?? p.overall) <= r.potHi; }), `the truth is inside every prospect's range (the consensus No. 1: ${r0.ovr}/${r0.pot}${r0.exact ? ", full report" : ""})`);

// --- the offseason: one trip each per stretch, done at once ---------------------------------------
setAutoScouting(false);
useGm.setState({ fa: { year: 2027, yourExpiring: [], signed: [], rfa: {}, rfaPool: [], qoDone: true } as never });
const before = targetsIn(G(), "MIN").targets.reduce((t, x) => t + x.level, 0);
check(sendScout(pro.id, "MIN") == null && !deskOf().scouts.find((s) => s.id === pro.id)!.trip, "in the offseason a trip is done at once");
const after = targetsIn(G(), "MIN").targets.reduce((t, x) => t + x.level, 0);
check(after > before && !!sendScout(pro.id, "NHLE"), "it adds to your reports, and he's done for this stretch of the offseason");

// --- the shortlist --------------------------------------------------------------------------------------
G().toggleShortlist(ex.id); check(G().proScout.shortlist.includes(ex.id), "add to the shortlist");
G().toggleShortlist(ex.id); check(!G().proScout.shortlist.includes(ex.id), "and take him off");
{
  // the draft board ranks by the player he'll become, not the gap to his ceiling (beta review B-47)
  const { draftValue } = await import("../src/engine/offseason/scouting.ts");
  const order = [[71, 98, "LW"], [71, 91, "D"], [65, 92, "C"], [51, 95, "C"], [48, 90, "G"]].map(([o, p, pos]) => ({ k: `${o}/${p} ${pos}`, v: draftValue(o as number, p as number, pos as string) }));
  console.log("  draft values: " + order.map((x) => `${x.k} ${x.v}`).join(", "));
  check(order.every((x, i) => i === 0 || order[i - 1].v > x.v), "a 71/98 skater goes ahead of a 51/95 one, and a raw 48/90 goalie goes last");
}

console.log(fails ? `\n${fails} check(s) failed` : "\nall checks passed");
