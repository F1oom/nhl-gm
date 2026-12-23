/**
 * Trading later years' draft picks: the next draft's and the three after it are on the market,
 * priced for the wait and with less said about where they'll fall; general managers don't
 * mortgage the future; a new career starts with the picks clubs have really traded; late rounds aren't free; and a pick traded on draft day is used by the
 * club that got it, this summer and in the summers to come.
 *
 * Run:  node --import tsx scripts/picks-check.ts
 */
const mem = new Map<string, string>();
(globalThis as { localStorage?: unknown }).localStorage = {
  getItem: (k: string) => mem.get(k) ?? null, setItem: (k: string, v: string) => void mem.set(k, v), removeItem: (k: string) => void mem.delete(k),
  clear: () => mem.clear(), key: () => null, length: 0,
};
const { pickValue, picksInPlay, picksAhead, planPickFactor, PICK_YEARS_AHEAD } = await import("../src/engine/trades.ts");
const { tradeTolerance } = await import("../src/engine/difficulty.ts");
const { useGm, tradablePicks } = await import("../src/ui/store.ts");
const { LEAGUE } = await import("../src/ui/league.ts");
const { REAL_PICKS } = await import("../src/ui/realPicks.ts");
const { usedPicks } = await import("../src/ui/pickOutlook.ts");

let fails = 0;
const check = (ok: boolean, what: string) => { if (!ok) fails++; console.log(`  ${ok ? "ok  " : "FAIL"} ${what}`); };
const G = () => useGm.getState();
const tris = LEAGUE.teams.map((t) => t.tri);
const years = () => [...new Set(tradablePicks(G()).map((p) => p.year))].join(", ");

console.log("Value");
const aways = [0, 1, 2, 3];
check(PICK_YEARS_AHEAD === 3 && [1, 2, 3, 4, 5, 6, 7].every((r) => aways.slice(1).every((a) => pickValue(r, undefined, a) < pickValue(r, undefined, a - 1))), `each year of waiting costs a little (an average first: ${aways.map((a) => pickValue(1, undefined, a).toFixed(0)).join(", ")})`);
const gap = aways.map((a) => pickValue(1, 1, a) / pickValue(1, 32, a));
check(gap.every((g, i) => g > 1 && (!i || g < gap[i - 1])), `the last club's first against the best club's: ${gap.map((g) => g.toFixed(2)).join(", ")} times, less the further off it is`);
check(planPickFactor("rebuilding", 3) < planPickFactor("rebuilding", 0) && planPickFactor("contender", 3) > planPickFactor("contender", 0), "a club's plan today counts for less in three years");
check(tradeTolerance("normal", 1.3, { forNothing: true, onlyPicks: true }) === 0 && tradeTolerance("normal", 1.3, { onlyPicks: true }) < 1 && tradeTolerance("normal", 34, { onlyPicks: true }) === 3 && tradeTolerance("easier", 1, { forNothing: true }) === 0 && tradeTolerance("harder", 34, { onlyPicks: true }) < 0, "late rounds aren't free for the asking, on any difficulty; a fair deal for a first has the usual margin");

console.log("What general managers bring up");
{
  const all = picksAhead(["AAA", "BBB"], 2027), own = (_id: string, orig: string) => orig;
  const mine = picksInPlay(all, own, "AAA", 7);
  check(mine.length === 11 && mine.every((p) => p.originalTeam === "AAA" && (p.away ?? 0) <= 2), "the next draft, the first three rounds of the one after, and the first after that");
  const gone = new Set(["AAA-2028-R1", "AAA-2030-R1"]);
  const left = picksInPlay(all, (id, orig) => (gone.has(id) ? "BBB" : orig), "AAA", 7);
  check(left.every((p) => p.round !== 1) && left.length === 8, "with two of its own firsts gone, a club won't offer another");
}

console.log("A new career");
{
  const real = Object.entries(REAL_PICKS), firsts = real.filter(([id]) => id.endsWith("-R1"));
  check(real.length > 80 && real.every(([id, tri]) => /^[A-Z]{3}-20(2[7-9]|3[01])-R[1-7]$/.test(id) && tris.includes(id.slice(0, 3)) && tris.includes(tri) && !id.startsWith(tri)), `${real.length} picks have really changed hands (${firsts.length} firsts)`);
  check(real.every(([id, tri]) => G().pickOwners[id] === tri) && Object.keys(G().pickOwners).length === real.length, "it starts with them");
  // two the news made plain: Toronto's 2027 first (Scott Laughton) and Edmonton's
  check(G().pickOwners["TOR-2027-R1"] === "PHI" && G().pickOwners["EDM-2027-R1"] === "CHI", "Philadelphia hold Toronto's 2027 first, and Chicago Edmonton's");
  const own = (id: string, orig: string) => G().pickOwners[id] ?? orig;
  check(picksInPlay(tradablePicks(G()), own, "TOR", 7).every((p) => p.round > 1 || p.originalTeam !== "TOR"), "Toronto, two firsts down already, won't offer another");
  useGm.setState({ pickOwners: {}, teamTri: "MTL" });
  await new Promise((r) => setTimeout(r, 50));
  await useGm.persist.rehydrate();
  check(G().teamTri === "MTL" && Object.keys(G().pickOwners).length === 0, "a career already under way keeps the picks it has");
  G().resetFranchise();
  check(Object.keys(G().pickOwners).length === real.length, "starting over brings the real ones back");
}

console.log("On the market");
G().setTeam("BOS");
const y = G().seasonYear;
check(tradablePicks(G()).length === 32 * 7 * 4 && years() === [1, 2, 3, 4].map((k) => y + k).join(", "), `in ${y}: ${years()}`);
const swap = (sendPicks: string[], recvPicks: string[], partner = "TOR") => G().executeTrade({ you: "BOS", partner, sendPlayers: [], recvPlayers: [], sendPicks, recvPicks });
swap([`BOS-${y + 4}-R1`], [`TOR-${y + 2}-R2`]);
check(G().pickOwners[`BOS-${y + 4}-R1`] === "TOR" && G().pickOwners[`TOR-${y + 2}-R2`] === "BOS", "a pick three years past the next draft changes hands");

console.log("At the draft");
const base = [...tris];
G().enterOffseason(base, 16);
check(G().draft!.order.filter((t, i) => i >= 32 && t !== base[i % 32]).length === Object.keys(REAL_PICKS).filter((id) => id.includes(`-${y + 1}-`) && !id.endsWith("R1")).length, "the clubs that hold traded picks make them");
const d0 = G().draft!, at = (id: string) => { const [tri, , r] = id.split("-"), n = Number(r.slice(1)); return (n === 1 ? [...(d0.lottery?.order ?? []), ...base.slice(d0.lottery?.order.length ?? 0)] : base).indexOf(tri) + (n - 1) * 32; };
check(d0.year === y + 1 && years() === [1, 2, 3, 4].map((k) => y + k).join(", "), "on draft day this summer's picks are still on the market");
const theirs = tris.find((t) => t !== "BOS" && t !== "TOR" && at(`${t}-${y + 1}-R1`) > 5 && !G().pickOwners[`${t}-${y + 1}-R1`])!, want = `${theirs}-${y + 1}-R1`;
swap([`BOS-${y + 2}-R1`], [want], theirs);
check(G().draft!.order[at(want)] === "BOS" && G().draft!.order.filter((t, i) => t !== d0.order[i]).length === 1, "trade next year's first for one in this draft, and you're on the board in its spot");
for (let i = 0; i < 3; i++) G().draftAdvance();
const used = usedPicks(G().draft);
check(used.size === 3 && tradablePicks(G()).length === 32 * 7 * 4 - 3 && tradablePicks(G()).every((p) => !used.has(p.id)), "picks already used are off the market");
G().draftSimRest();
check(G().draft!.picks.length === 224 && G().draft!.picks[at(want)].team === "BOS", "you made the selection");
check(years() === [2, 3, 4, 5].map((k) => y + k).join(", "), `with the draft held, the market moves on a year: ${years()}`);

console.log("A summer later");
G().openFreeAgency(); G().startNextSeason();
G().enterOffseason(base, 16);
{
  const d = G().draft!, first = [...(d.lottery?.order ?? []), ...base.slice(d.lottery?.order.length ?? 0)];
  check(d.year === y + 2 && d.order[first.indexOf("BOS")] === theirs, "the club you traded next year's first to picks in your spot");
  check(d.order[32 + base.indexOf("TOR")] === "BOS", "and the second you got two years ahead is yours to use");
  check(G().pickOwners[`BOS-${y + 4}-R1`] === "TOR", "the pick further out is still owed");
}
console.log(fails ? `\n${fails} check(s) failed` : "\nall checks passed");
