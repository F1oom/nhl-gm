/**
 * Pro scouting, headlessly: what you know about players on other clubs (public
 * ability for NHL regulars, ranges for ceilings and for minor-leaguers, the
 * truth always inside the range), scouting assignments (a full report three
 * days later in season, four at once at most, instant in the offseason), the
 * report in your inbox, and the shortlist.
 *
 * Run:  node --import tsx scripts/scouting-check.ts
 */
const mem = new Map<string, string>();
(globalThis as { localStorage?: unknown }).localStorage = {
  getItem: (k: string) => mem.get(k) ?? null, setItem: (k: string, v: string) => void mem.set(k, v), removeItem: (k: string) => void mem.delete(k),
  clear: () => mem.clear(), key: () => null, length: 0,
};
const { useGm } = await import("../src/ui/store.ts");
const { getSeason, simWith } = await import("../src/ui/season/seasonSession.ts");
const { simDay, currentDay } = await import("../src/engine/season/season.ts");
const { allPlayers, LEAGUE } = await import("../src/ui/league.ts");
const { knower, sendScout, availabilityOf, cornerstones } = await import("../src/ui/scoutingOffice.ts");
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

const mine = players.filter((p) => p.team === "TOR");
check(mine.every((p) => see(p).known.level === 3 && see(p).report.ovr === p.overall && see(p).report.pot === (p.potential ?? p.overall)), "your own players: everything exact");
const youngNhl = players.filter((p) => p.team !== "TOR" && p.team !== "FA" && !minors.has(p.id) && (p.age ?? 30) < 25);
check(youngNhl.every((p) => see(p).known.ovrExact && see(p).report.ovr === p.overall), `young NHL regulars elsewhere: ability public (${youngNhl.length})`);
const rangeOf = (p: (typeof players)[number]) => see(p).report.potHi - see(p).report.potLo;
const rivals = youngNhl.filter((p) => div.has(p.team)), far = youngNhl.filter((p) => !div.has(p.team));
const avg = (xs: number[]) => xs.reduce((a, b) => a + b, 0) / Math.max(1, xs.length);
console.log(`  ceiling range: division rivals ${avg(rivals.map(rangeOf)).toFixed(1)}, elsewhere ${avg(far.map(rangeOf)).toFixed(1)}`);
check(avg(rivals.map(rangeOf)) < avg(far.map(rangeOf)), "division rivals' ceilings are narrower (you see them more)");
const farmhands = players.filter((p) => p.team !== "TOR" && minors.has(p.id) && (p.age ?? 30) < 27);
check(farmhands.length > 50 && farmhands.every((p) => !see(p).known.ovrExact), `other clubs' young minor-leaguers: ability is a range too (${farmhands.length})`);
const inside = players.every((p) => { const r = see(p).report; return r.ovrLo <= p.overall && p.overall <= r.ovrHi && r.potLo <= (p.potential ?? p.overall) && (p.potential ?? p.overall) <= r.potHi; });
check(inside, "the truth always lies inside the range");
const ex = farmhands.sort((a, b) => (b.potential ?? 0) - (a.potential ?? 0))[0];
console.log(`  e.g. ${ex.name} (${ex.team} minors): you see ${see(ex).report.ovrLo}-${see(ex).report.ovrHi}, ceiling ${see(ex).report.potLo}-${see(ex).report.potHi}; truth ${ex.overall}/${ex.potential}`);

// availability
const core = cornerstones(players);
const mcd = players.find((p) => p.name === "Connor McDavid")!;
check(availabilityOf(mcd, { you: "TOR", holdout: false, bait: new Set(), core })?.label === "Untouchable", "a club's cornerstone is untouchable");
const fa = players.find((p) => p.team === "FA");
if (fa) check(availabilityOf(fa, { you: "TOR", holdout: false, bait: new Set(), core })?.label === "Free agent", "free agents are free agents");

// assignments in season: three days, four at once
const targets = farmhands.slice(0, 5);
const day0 = currentDay(season);
const errs = targets.map((p) => sendScout(p.id));
check(errs.slice(0, 4).every((e) => e == null) && !!errs[4], `four scouts at once; the fifth assignment waits ("${errs[4]}")`);
check(G().proScout.queue.every((q) => q.due === day0 + 3), "each report is due in three days");
simWith((s) => { for (let i = 0; i < 2; i++) simDay(s); });
check(G().proScout.queue.length === 4, "not back yet after two days");
simWith((s) => { while (currentDay(s) < day0 + 3) simDay(s); });
check(G().proScout.queue.length === 0 && targets.slice(0, 4).every((p) => G().proScout.known[p.id] === 3), "back on the third day: full reports");
const see2 = knower(G(), players);
check(targets.slice(0, 4).every((p) => see2(p).report.ovr === p.overall && see2(p).report.pot === (p.potential ?? p.overall)), "a full report shows the truth");
const msg = G().inbox.find((m) => m.id.startsWith("scout-"));
check(!!msg, `the reports come to your inbox: "${msg?.title}"`);
console.log(`  ${msg?.body}`);
// the shortlist
G().toggleShortlist(ex.id); check(G().proScout.shortlist.includes(ex.id), "add to the shortlist");
G().toggleShortlist(ex.id); check(!G().proScout.shortlist.includes(ex.id), "and take him off");
// the offseason: instant
useGm.setState({ fa: { year: 2027, yourExpiring: [], signed: [], rfa: {}, rfaPool: [], qoDone: true } as never });
const t5 = targets[4];
check(sendScout(t5.id) == null && G().proScout.known[t5.id] === 3, "in the offseason a report comes back straight away");
console.log(fails ? `\n${fails} check(s) failed` : "\nall checks passed");
