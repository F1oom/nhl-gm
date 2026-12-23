/**
 * The trade market, headlessly: clubs value players by their plans
 * (contenders pay for help now, rebuilders for youth and picks), demand builds
 * over the month before the deadline, a third club will broker a deal by
 * keeping a quarter of a contract for a pick, your trades can have the other
 * club retain salary or bring in a broker, and deadline day's three-way deals
 * keep every club within the retention rules and the cap.
 *
 * Run:  node --import tsx scripts/trades-check.ts
 */
const mem = new Map<string, string>();
(globalThis as { localStorage?: unknown }).localStorage = {
  getItem: (k: string) => mem.get(k) ?? null, setItem: (k: string, v: string) => void mem.set(k, v), removeItem: (k: string) => void mem.delete(k),
  clear: () => mem.clear(), key: () => null, length: 0,
};
const { useGm, capUsedFor, currentCap, retainedCount } = await import("../src/ui/store.ts");
const { getSeason, simWith } = await import("../src/ui/season/seasonSession.ts");
const { simDay, currentDay } = await import("../src/engine/season/season.ts");
const { deadlineStop, deadlineDay, deskFor, advanceDeadlineHour } = await import("../src/ui/deskOffice.ts");
const { dealLine, CLOSE_HOUR, makeDeadlineDeal, deadlinePremium } = await import("../src/engine/season/deadlineDesk.ts");
const { Rng } = await import("../src/engine/sim/rng.ts");
const { generatePicks, pickValue } = await import("../src/engine/trades.ts");
const { pickSlots } = await import("../src/ui/pickOutlook.ts");
const { deadlineDemand, marketValue, pickMarket, findBroker, retentionCost } = await import("../src/engine/tradeMarket.ts");
const { marketNow } = await import("../src/ui/tradeOffice.ts");
const { allPlayers, teamByTri, LEAGUE } = await import("../src/ui/league.ts");

const G = () => useGm.getState();
let fails = 0;
const check = (ok: boolean, what: string) => { if (!ok) fails++; console.log(`  ${ok ? "ok  " : "FAIL"} ${what}`); };
const f1 = (x: number) => x.toFixed(1);
const pool = () => allPlayers({ rosters: G().rosters, playerMods: G().playerMods, prospects: G().prospects, contracts: G().contracts, retired: G().retired, ltir: G().ltir });

// --- how clubs value things --------------------------------------------------------------------
check(deadlineDemand(100, 140) === 0 && deadlineDemand(125, 140) === 0.5 && deadlineDemand(140, 140) === 1 && deadlineDemand(141, 140) === 0, "the deadline market heats up over the last month and cools off after it");
const vet = pool().find((p) => p.overall >= 82 && (p.age ?? 0) >= 30 && (p.contract?.yearsRemaining ?? 9) <= 1 && !p.contract?.extension)!; // (one who has signed an extension isn't a rental)
const kid = pool().find((p) => (p.age ?? 30) <= 21 && (p.potential ?? 0) >= p.overall + 8)!;
console.log(`  ${vet.name} (${vet.age}, ${vet.overall}, a rental): a contender pays ${f1(marketValue("contender", vet, 0, "in"))} a month out, ${f1(marketValue("contender", vet, 1, "in"))} on deadline day; a rebuilder ${f1(marketValue("rebuilding", vet, 1, "in"))}`);
check(marketValue("contender", vet, 1, "in") > 1.35 * marketValue("contender", vet, 0, "in") && marketValue("rebuilding", vet, 1, "in") < marketValue("contender", vet, 0, "in"), "contenders pay a growing premium for a rental as the deadline nears; rebuilders don't want him");
check(marketValue("rebuilding", kid, 0, "in") > marketValue("contender", kid, 0, "in"), `rebuilders pay more for a young player like ${kid.name}`);
// a pick is worth what the club's finish makes it worth
{
  const mean = (r: number) => Array.from({ length: 32 }, (_, i) => pickValue(r, i + 1)).reduce((s, x) => s + x, 0) / 32;
  check([1, 2, 3, 4].every((r) => Math.abs(mean(r) / pickValue(r) - 1) < 0.05) && pickValue(1, 1) > 2 * pickValue(1, 32) && pickValue(1, 32) > pickValue(2, 1), `an early first is worth over twice a late one (${f1(pickValue(1, 1))} and ${f1(pickValue(1, 32))}), and an average slot what the round was`);
  const early = pickSlots(G()), tris = LEAGUE.teams.map((t) => t.tri);
  const rec = (gp: number) => Object.fromEntries(tris.map((tri, i) => [tri, { tri, gp, w: 0, l: 0, otl: 0, pts: Math.round(gp * (0.6 + i * 0.03)), gf: 0, ga: 0, streak: 0 }]));
  const late = pickSlots(G(), rec(80));
  const spread = (m: Map<string, number>) => Math.max(...m.values()) - Math.min(...m.values());
  check(spread(early) < 20 && spread(late) > 30.9, `before the season the guess stays near the middle (${f1(Math.min(...early.values()))} to ${f1(Math.max(...early.values()))}); late on it's the standings`);
  check(late.get(tris[0])! < 4 && late.get(tris[31])! > 28, "the worst club picks near the top and the best near the end");
}
check(pickMarket("rebuilding", 1, 0) > pickMarket("contender", 1, 0) && pickMarket("contender", 1, 1) < pickMarket("contender", 1, 0), "rebuilders prize picks; contenders spend theirs more freely at the deadline");
const br = findBroker([{ tri: "AAA", room: 9e6, slots: 1, plan: "contender" }, { tri: "BBB", room: 4e6, slots: 2, plan: "rebuilding" }, { tri: "CCC", room: 1e5, slots: 3, plan: "rebuilding" }, { tri: "DDD", room: 9e6, slots: 0, plan: "rebuilding" }], 8_000_000, 1, []);
check(br?.tri === "BBB" && br.kept === 2_000_000 && Math.abs(br.price - retentionCost(2_000_000, 1)) < 1e-9, "a broker: a rebuilder with the room and a free retention slot takes a quarter of the contract, for a pick worth it");

// --- your trade: they retain, and a third club takes a quarter ------------------------------------
G().setTeam("BOS");
const season = getSeason(G().seasonEpoch, G().seasonYear);
const m0 = marketNow(G(), season);
const partner = LEAGUE.teams.find((t) => t.tri !== "BOS" && m0.plans.get(t.tri) === "rebuilding")!.tri;
const target = pool().filter((p) => p.team === partner && (p.contract?.capHit ?? 0) >= 4_000_000 && p.pos !== "G").sort((a, b) => b.contract!.capHit - a.contract!.capHit)[0];
const hit = target.contract!.capHit;
const brk = findBroker(m0.brokers, hit, target.contract!.yearsRemaining, ["BOS", partner])!;
const pick = `BOS-${G().seasonYear + 1}-R4`;
G().executeTrade({ you: "BOS", partner, sendPlayers: [], recvPlayers: [target.id], sendPicks: [`BOS-${G().seasonYear + 1}-R2`], recvPicks: [], theirRetain: { id: target.id, pct: 0.5 }, broker: { tri: brk.tri, id: target.id, kept: brk.kept, pickId: pick } });
const after = G().contracts[target.id]?.capHit ?? 0;
console.log(`  ${target.name} (${formatM(hit)}) to Boston: ${partner} keep half, ${brk.tri} a quarter; Boston pays ${formatM(after)}`);
check(Math.abs(after - hit * 0.25) <= 5_000, "the other club keeps half and the broker a quarter: you carry a quarter of his cap hit");
check((G().deadCap[partner] ?? []).some((c) => c.retained && c.id === target.id) && (G().deadCap[brk.tri] ?? []).some((c) => c.retained && c.id === target.id), "both carry their share as retained salary for the rest of his deal");
check(G().pickOwners[pick] === brk.tri && G().rosters[target.id] === "BOS", "the broker gets your pick, and the player is yours");
{ // your trades go in the league's transactions too, beside the AI clubs' (beta review B-56)
  const tx = G().transactions.at(-1);
  check(!!tx && tx.teams[0] === "BOS" && tx.teams[1] === partner && tx.text.includes(target.name) && /a pick/.test(tx.text), `your trade is in the league's transactions ("${tx?.text}")`);
}

// --- deadline day: three-way deals keep everyone legal ---------------------------------------------
while (season.phase === "regular" && currentDay(season) < deadlineStop(season)) simWith((s) => { const stop = Math.min(deadlineStop(s), currentDay(s) + 7); while (s.phase === "regular" && currentDay(s) < stop) simDay(s); });
check(currentDay(season) === deadlineDay(season.year), "the sim stops on deadline day");
const m1 = marketNow(G(), season);
check(m1.demand === 1 && m1.daysLeft === 0, "and the market's at its hottest");
while (deskFor(G(), season.year).hour < CLOSE_HOUR) advanceDeadlineHour(season);
const desk = deskFor(G(), season.year);
const threeWay = desk.deals.filter((d) => d.broker);
for (const d of threeWay) console.log(`    ${dealLine(d, (t) => teamByTri(t)?.name ?? t)}`);
check(desk.deals.every((d) => d.retained + (d.broker?.share ?? 0) <= 0.75 + 1e-9), "no more than three quarters of a contract is ever kept (half by the seller, a quarter by a broker)");
check(LEAGUE.teams.every((t) => retainedCount(G().deadCap[t.tri]) <= 3), "no club retains on more than three contracts");
const cap = currentCap(G());
const players = pool();
const over = [...new Set(desk.deals.flatMap((d) => [d.buyer, ...(d.broker ? [d.broker.tri] : [])]))].filter((t) => t !== "BOS" && capUsedFor(t, players, G().assignments, "BOS", G().deadCap) > cap + 1);
check(over.length === 0, `buyers and brokers stay under the cap${over.length ? ` (over: ${over.join(", ")})` : ""}`);
check(threeWay.every((d) => (G().deadCap[d.broker!.tri] ?? []).some((c) => c.id === d.player.id && c.retained)), `every three-way deal's broker carries its share (${threeWay.length} three-way deals)`);
// a staged one: a buyer with room for only a third of a big contract; the seller keeps half, a broker a quarter
{
  const star = { ...vet, id: 991, team: "SEL", overall: 80, potential: 80, age: 31, contract: { ...vet.contract!, capHit: 8_000_000, yearsRemaining: 1, expiryStatus: "UFA" as const, clause: "none" as const } };
  const st = (tri: string, stance: "buyer" | "bubble" | "seller", room: number) => ({ tri, conf: "E", stance, rank: 1, back: 0, room, need: "D" as const });
  const d = makeDeadlineDeal({
    players: [star], prospects: [], minors: new Set(), picks: generatePicks(["BUY", "SEL", "MID"], 2027), pickOwner: (_id, orig) => orig,
    capUsed: (tri) => (tri === "BUY" ? 95_000_000 - 2_500_000 : 60_000_000), cap: 95_000_000,
    stances: [st("BUY", "buyer", 2_500_000), st("SEL", "seller", 30_000_000), st("MID", "seller", 30_000_000)],
    retainedCount: () => 0, moved: new Set(), done: [], you: null, year: 2026, day: 140,
  }, new Rng(7), 14, { chip: star, buyers: ["BUY"] });
  console.log(`    staged: ${d ? dealLine(d, (t) => t) : "no deal"}`);
  check(!!d && d.retained === 0.5 && d.broker?.tri === "MID" && d.broker.share === 0.25 && !!d.broker.pick, "when the seller's half isn't enough, a third club keeps another quarter for one of the buyer's picks");
}
const day = desk.deals.filter((d) => d.hour > 0), early = desk.deals.filter((d) => d.hour === 0);
const ratio = (ds: typeof day) => ds.reduce((s, d) => s + d.value.got, 0) / Math.max(1, ds.reduce((s, d) => s + d.value.sent, 0));
console.log(`  return for value: deadline day ${ratio(day).toFixed(2)}, the weeks before ${ratio(early).toFixed(2)}`);
// the premium itself (a season's few, varied deals, each paid in whole picks and prospects, are too coarse to show it)
{
  const [before, mid, late, bubble] = [deadlinePremium("buyer", 0), deadlinePremium("buyer", 10), deadlinePremium("buyer", CLOSE_HOUR - 1), deadlinePremium("bubble", 10)];
  console.log(`  a contender pays ${before.toFixed(2)}x the price a month out, ${mid.toFixed(2)}x on deadline day, ${late.toFixed(2)}x in its last hours; a bubble club ${bubble.toFixed(2)}x`);
  check(mid > before && late > mid && bubble > before && bubble < mid, "sellers get more on deadline day than in the weeks before, and most in its last hours");
}

// ---- contracts and clauses (beta review B-01, B-02) ----
console.log("\nContracts and clauses");
{
  const { contractBurden, clauseBlock } = await import("../src/engine/tradeMarket.ts");
  const { evaluateTrade, valueOfPlayer } = await import("../src/engine/trades.ts");
  const all = pool().filter((p) => p.team && p.team !== "FA" && p.contract && !p.contract.unsigned);
  const dead = all.filter((p) => !p.contract!.entryLevel).sort((a, b) => contractBurden(a, G().seasonYear) - contractBurden(b, G().seasonYear))[0];
  const depth = all.filter((p) => p.team !== dead.team && p.overall >= 70 && p.overall <= 74 && (p.contract?.capHit ?? 9e6) <= 1.5e6)[0];
  const deadV = marketValue("bubble", dead, 0, "in", { year: G().seasonYear });
  const depthV = marketValue("bubble", depth, 0, "out", { year: G().seasonYear });
  console.log(`  worst contract: ${dead.name} (${dead.age}, ${dead.overall}, ${formatM(dead.contract!.capHit)} x${dead.contract!.yearsRemaining}): rating value ${f1(valueOfPlayer(dead))}, with his contract ${f1(deadV)}; ${depth.name} ${f1(depthV)}`);
  const v = evaluateTrade({ youSend: [dead], youReceive: [depth], youSendValue: deadV, youReceiveValue: depthV, yourCapBefore: 80e6, partnerCapBefore: 70e6, cap: 104e6 });
  check(deadV < 0 && !v.accept, "an overpaid veteran on a long deal can't be dumped for a cheap depth player");
  const fair = all.find((p) => p.overall >= 85 && (p.age ?? 30) <= 28 && contractBurden(p, G().seasonYear) === 0)!;
  check(marketValue("bubble", fair, 0, "in", { year: G().seasonYear }) === marketValue("bubble", fair, 0, "in"), `a fairly paid player is valued as before (${fair.name})`);
  const hurt = all.find((p) => contractBurden(p, G().seasonYear) < 0 && (p.contract?.capHit ?? 0) > 5e6)!;
  check(contractBurden(hurt, G().seasonYear, 0.8) < contractBurden(hurt, G().seasonYear), "the season he'll miss hurt makes his contract a bigger burden");
  const nmc = all.find((p) => p.contract!.clause === "NMC")!;
  const tris = LEAGUE.teams.map((t) => t.tri);
  const blockedTo = tris.filter((t) => t !== nmc.team && clauseBlock(nmc, t, [], tris));
  console.log(`  ${nmc.name} (no-move) would refuse ${blockedTo.length} of ${tris.length - 1} clubs`);
  check(blockedTo.length >= 20 && !!clauseBlock(nmc, blockedTo[0], [], tris) && clauseBlock({ ...nmc, contract: { ...nmc.contract!, clause: "none" } }, blockedTo[0], [], tris) === null, "a no-move clause blocks most destinations; without one he goes anywhere");
}

// ---- every trade path uses the same terms (beta review 2: B-01, B-02) ----
console.log("\nThe trade block, asking prices and AI offers");
{
  const { tradeTerms } = await import("../src/ui/tradeOffice.ts");
  const { offerContext } = await import("../src/ui/store.ts");
  const { shopPlayer, askingPrice, makeOffers } = await import("../src/engine/season/offers.ts");
  const { contractBurden } = await import("../src/engine/tradeMarket.ts");
  const you = G().teamTri!;
  const players = pool();
  const season = getSeason(G().seasonEpoch, G().seasonYear);
  const terms = tradeTerms(G(), season);
  const ctx = offerContext(G(), players, "season", currentDay(season), season.records, terms);
  // one of yours with a no-move clause: no club on his blocked list calls about him
  const mineNmc = players.filter((p) => p.team === you && p.contract?.clause === "NMC" && p.overall >= 75);
  let shopped = 0, bad = 0;
  for (const p of mineNmc.slice(0, 3)) {
    const offers = shopPlayer(ctx, p.id, 7 + p.id);
    shopped += offers.length;
    bad += offers.filter((o) => terms.block(p, o.from)).length;
  }
  console.log(`  ${mineNmc.length} of yours with a no-move clause; ${shopped} shopped offers, all to clubs on their lists`);
  check(mineNmc.length === 0 || bad === 0, "the trade block's offers only come from clubs a no-move player would go to");
  // an asking price for a player whose clause won't let him come to you
  const theirs = players.find((p) => p.team && p.team !== you && p.team !== "FA" && p.contract?.clause === "NMC" && terms.block(p, you))!;
  const ask = askingPrice(ctx, theirs.id);
  check(!ask.offer && /won.t waive/.test(ask.reason), `asking for ${theirs.name} (no-move): "${ask.reason}"`);
  // and the backstop: a deal that moves him anyway is refused
  const forced = { id: "forced", from: theirs.team, youSend: [], youReceive: [theirs.id], sendPicks: [], recvPicks: [], reason: "", year: G().seasonYear, phase: "season" as const, day: 0 };
  check(G().executeOffer(forced, terms) === false && G().rosters[theirs.id] !== you, "a deal that moves a player against his clause doesn't go through");
  { // one from the block's best offers goes in the transactions too
    const n0 = G().transactions.length;
    const free = { ...forced, id: "free" };
    const ok = G().executeOffer(free); // no clause terms: the deal goes through
    check(ok && G().transactions.length === n0 + 1 && G().transactions.at(-1)!.text.includes(theirs.name), `a trade from the block's offers is in the league's transactions ("${G().transactions.at(-1)?.text}")`);
  }
  // AI calls never price a player above his value with his contract counted
  const calls = makeOffers(ctx, new Rng(99), 12);
  const leaks = calls.flatMap((o) => [...o.youSend.map((id) => [id, o.from] as const), ...o.youReceive.map((id) => [id, you] as const)]).filter(([id, to]) => { const p = players.find((q) => q.id === id); return p && terms.block(p, to); });
  check(leaks.length === 0, `AI calls never move a player against his clause (${calls.length} calls)`);
  // the worst contract of yours draws no fair offer: it isn't worth a package
  const worst = players.filter((p) => p.team === you && p.contract && !p.contract.entryLevel).sort((a, b) => contractBurden(a, terms.year) - contractBurden(b, terms.year))[0];
  if (worst && terms.worth(worst) < 3) check(shopPlayer({ ...ctx, terms: { ...terms, block: () => null } }, worst.id, 3).length === 0, `nobody gives value for ${worst.name}'s contract on the trade block (worth ${f1(terms.worth(worst))})`);
  // opening-day injured reserve counts as time missed before a season is live
  const ir = { ...players[0], injury: "OUT" as const };
  check(tradeTerms({ ...G(), draft: null, fa: null }, null).miss(ir) === 1, "a player out for the season counts as missing all of it, before a season is live too");
}

console.log("\nThe cap after a trade, counted the way the game counts it (beta review B-36)");
{
  const { capAfterTrade } = await import("../src/ui/store.ts");
  const { evaluateTrade } = await import("../src/engine/trades.ts");
  const all = pool();
  // a player who opened the season on LTIR counts nothing against his club: trading him away frees nothing
  const hurt = all.find((p) => p.injury === "LTIR" && p.team && p.team !== G().teamTri && (p.contract?.capHit ?? 0) > 1e6);
  if (hurt) {
    const other = LEAGUE.teams.map((t) => t.tri).find((t) => t !== hurt.team)!;
    const before = capUsedFor(hurt.team, all, G().assignments, G().teamTri, G().deadCap);
    const after = capAfterTrade(all, hurt.team, other, [hurt], [], G().assignments, G().deadCap);
    console.log(`  ${hurt.name} (${hurt.team}, on LTIR, ${formatM(hurt.contract!.capHit)}): ${formatM(before)} before, ${formatM(after.you)} after he's gone`);
    check(after.you >= before - 1, "trading away a player on LTIR doesn't free cap he wasn't using");
  } else console.log("  (no player opened on LTIR with a sizeable deal)");
  // and a deal that would really leave you over the cap is refused
  const you = G().teamTri!, cap = currentCap(G());
  const mine = all.filter((p) => p.team === you);
  const big = all.filter((p) => p.team && p.team !== you && (p.contract?.capHit ?? 0) >= 9e6).sort((x, y) => y.contract!.capHit - x.contract!.capHit)[0];
  const room = cap - capUsedFor(you, all, G().assignments, you, G().deadCap);
  const after = capAfterTrade(all, you, big.team, [], [big], G().assignments, G().deadCap);
  const v = evaluateTrade({ youSend: [], youReceive: [big], youSendValue: 999, youReceiveValue: 0, yourCapBefore: cap - room, partnerCapBefore: 0, cap, capAfter: after });
  console.log(`  taking ${big.name} (${formatM(big.contract!.capHit)}) with ${formatM(room)} of room: you'd carry ${formatM(after.you)}`);
  check(mine.length > 0 && after.you > cap && !v.yourCapLegal && v.yourCapAfter === after.you, "the cap check uses the counted total, so a deal that leaves you over is refused");
}

console.log("\nQuantity for quality (beta review B-40)");
{
  const { packageWorth } = await import("../src/engine/tradeMarket.ts");
  const four = packageWorth([9, 85, -3, 101], 1), two = packageWorth([101, 85], 2);
  console.log(`  Domi, Roslovic, Blueger and Cowan for one player: ${f1(four)} (added up: 192); two for two: ${f1(two)}`);
  check(four < 166, "four players don't buy a 169-value franchise player");
  check(two === 186, "two players for two count in full");
  check(packageWorth([50, -10], 1) === 40, "a bad contract always counts in full");
}

console.log(fails ? `\n${fails} check(s) failed` : "\nall checks passed");
function formatM(x: number) { return `$${(x / 1e6).toFixed(2)}M`; }
