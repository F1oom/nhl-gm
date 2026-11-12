/**
 * AI general managers, headlessly: clubs' plans, a contender without a starter
 * buying one, a rebuilder selling a veteran to a contender for picks and youth,
 * a club against the cap dumping a contract with a sweetener, deals that look
 * fair to both sides and fit both caps, and a real season's AI trades.
 *
 * Run:  node --import tsx scripts/aigm-check.ts
 */
const mem = new Map<string, string>();
(globalThis as { localStorage?: unknown }).localStorage = {
  getItem: (k: string) => mem.get(k) ?? null, setItem: (k: string, v: string) => void mem.set(k, v), removeItem: (k: string) => void mem.delete(k),
  clear: () => mem.clear(), key: () => null, length: 0,
};
const { LEAGUE, allPlayers } = await import("../src/ui/league.ts");
const A = await import("../src/engine/season/aiGm.ts");
const { generatePicks, valueOfPlayer, pickValue } = await import("../src/engine/trades.ts");
const { minorsSet } = await import("../src/engine/minors.ts");
const { Rng } = await import("../src/engine/sim/rng.ts");
type LeaguePlayer = import("../src/engine/roster.ts").LeaguePlayer;

let fails = 0;
const check = (ok: boolean, what: string) => { if (!ok) fails++; console.log(`  ${ok ? "ok  " : "FAIL"} ${what}`); };
const tris = LEAGUE.teams.map((t) => t.tri);
const names = Object.fromEntries(LEAGUE.teams.map((t) => [t.tri, t.short]));
const cap = 104_000_000;
const capOf = (players: LeaguePlayer[]) => (tri: string) => players.filter((p) => p.team === tri).reduce((s, p) => s + (p.contract?.capHit ?? 0), 0) * 0.92;
const base = (players: LeaguePlayer[], over: Partial<Parameters<typeof A.clubs>[0]> = {}) => ({
  players, teams: tris, names, capUsed: capOf(players), cap, year: 2026, phase: "season" as const, day: 60,
  picks: generatePicks(tris, 2027), pickOwner: (_id: string, orig: string) => orig, minors: minorsSet(players, {}, null), ...over,
});
const players0 = LEAGUE.players.filter((p) => p.team && p.team !== "FA");
// standings by roster strength, so plans are clear
const strengthOrder = [...tris].sort((a, b) => A.clubs(base(players0, { phase: "offseason" })).get(b)!.roster.reduce((s, p) => s + p.overall, 0) - A.clubs(base(players0, { phase: "offseason" })).get(a)!.roster.reduce((s, p) => s + p.overall, 0));
const records = Object.fromEntries(tris.map((t) => { const i = strengthOrder.indexOf(t); const pts = 70 - i; return [t, { tri: t, gp: 40, w: 20, l: 20, otl: 0, pts, gf: 0, ga: 0, streak: 0 }]; }));
const cs = A.clubs(base(players0, { records }));
const plans = [...cs.values()].reduce((m, c) => ({ ...m, [c.plan]: (m[c.plan] ?? 0) + 1 }), {} as Record<string, number>);
console.log(`  plans: ${JSON.stringify(plans)}`);
check(plans.contender === 10 && plans.rebuilding === 8, "ten contenders, eight rebuilding clubs, the rest on the bubble");

// a contender without a starter
const contender = [...cs.values()].find((c) => c.plan === "contender")!;
const starter = contender.starter!;
const rich = tris.find((t) => t !== contender.tri && cs.get(t)!.plan !== "contender")!;
const spareG = players0.filter((p) => p.pos === "G" && p.team !== contender.tri && p.team !== rich && p.overall >= starter.overall - 2 && p.overall >= 80).sort((a, b) => b.overall - a.overall)[0];
const weakG = players0.filter((p) => p.pos === "G" && p.overall < 74)[0];
// every good goalie Carolina has goes to a club that then has three good ones; Carolina gets a weak one
const strip = new Set(players0.filter((p) => p.team === contender.tri && p.pos === "G" && p.overall >= 75).map((p) => p.id));
const gPlayers = players0.map((p) => (strip.has(p.id) || p.id === spareG.id ? { ...p, team: rich } : p.id === weakG.id ? { ...p, team: contender.tri } : p));
let gdeal: ReturnType<typeof A.goalieDeal> = null;
for (let i = 0; i < 300 && !gdeal; i++) { const c2 = A.clubs(base(gPlayers, { records })); const d = A.goalieDeal(base(gPlayers, { records }), c2, new Rng(i)); if (d && d.teams[1] === contender.tri) gdeal = d; }
console.log(`  ${gdeal?.text ?? "no goalie deal"}`);
check(!!gdeal, `${names[contender.tri]}, stripped of ${starter.name} and every good goalie, buy one`);
if (gdeal) {
  const got = gPlayers.find((p) => p.id === gdeal!.moves.find((m) => m.to === contender.tri && gPlayers.find((q) => q.id === m.id)?.pos === "G")!.id)!;
  const cBefore = A.clubs(base(gPlayers, { records })).get(contender.tri)!;
  check(got.overall >= (cBefore.starter?.overall ?? 0) + 4, `a real upgrade: ${got.name} (${got.overall}) over ${cBefore.starter?.name} (${cBefore.starter?.overall})`);
  const seller = gdeal.teams[0];
  const left = gPlayers.filter((p) => p.team === seller && p.pos === "G" && !gdeal!.moves.some((m) => m.id === p.id)).length;
  check(left >= 2, `the seller keeps two goalies (${left})`);
}

// a rebuilder selling a veteran
let sdeal: ReturnType<typeof A.sellDeal> = null;
for (let i = 0; i < 300 && !sdeal; i++) sdeal = A.sellDeal(base(players0, { records }), cs, new Rng(1000 + i));
console.log(`  ${sdeal?.text ?? "no sale"}`);
check(!!sdeal, "a rebuilding club sells a veteran");
if (sdeal) {
  const [seller, buyer] = sdeal.teams;
  const vet = players0.find((p) => p.id === sdeal!.moves.find((m) => m.to === buyer)!.id)!;
  check(cs.get(seller)!.plan === "rebuilding" && cs.get(buyer)!.plan === "contender" && (vet.age ?? 27) >= 28, `rebuilder to contender, a veteran (${vet.name}, ${vet.age})`);
  const back = sdeal.moves.filter((m) => m.to === seller).map((m) => players0.find((p) => p.id === m.id)!);
  check(back.every((p) => (p.age ?? 27) <= 23) && (sdeal.pickMoves.length > 0 || back.length > 0), `picks and youth come back (${sdeal.pickMoves.length} picks, ${back.map((p) => `${p.name} ${p.age}`).join(", ") || "no players"})`);
  const sellerGets = sdeal.pickMoves.reduce((s, m) => s + pickValue(Number(m.id.split("-R")[1])) * 1.3, 0) + back.reduce((s, p) => s + A.perceived(cs.get(seller)!, p), 0);
  check(sellerGets >= A.perceived(cs.get(seller)!, vet) * 0.95, "the rebuilder gets fair value as it sees it");
}
check(!A.sellDeal(base(players0, { records, day: 10 }), cs, new Rng(5)), "nobody sells three weeks into the season");

// a club over the cap
const tight = tris[3];
const capUsed = (tri: string) => (tri === tight ? cap + 2_000_000 : capOf(players0)(tri));
let cdeal: ReturnType<typeof A.capDeal> = null;
for (let i = 0; i < 200 && !cdeal; i++) { const c3 = A.clubs({ ...base(players0, { records }), capUsed }); const d = A.capDeal({ ...base(players0, { records }), capUsed }, c3, new Rng(2000 + i)); if (d?.teams[0] === tight) cdeal = d; }
console.log(`  ${cdeal?.text ?? "no cap dump"}`);
check(!!cdeal, `${names[tight]}, over the cap, move a contract`);
if (cdeal) {
  const out = players0.find((p) => p.id === cdeal!.moves[0].id)!;
  check((out.contract?.capHit ?? 0) >= 3_000_000 && cdeal.moves.every((m) => m.to === cdeal!.teams[1]), `salary goes out (${out.name}, $${((out.contract?.capHit ?? 0) / 1e6).toFixed(2)}M), nothing comes back`);
}

// many deals: fair, cap-legal, and nobody short of goalies
const deals = A.makeGmTrades(base(players0, { records }), new Rng(77), 4).concat(A.makeGmTrades(base(players0, { records, phase: "offseason" }), new Rng(78), 4));
console.log(`  a batch: ${deals.map((d) => `${d.kind}: ${d.text}`).join(" | ")}`);
check(deals.length >= 4 && new Set(deals.map((d) => d.kind)).size >= 2, `deals of more than one kind (${[...new Set(deals.map((d) => d.kind))].join(", ")})`);
const after = (d: (typeof deals)[number]) => players0.map((p) => { const m = d.moves.find((x) => x.id === p.id); return m ? { ...p, team: m.to } : p; });
check(deals.every((d) => d.teams.every((t) => after(d).filter((p) => p.team === t && p.pos === "G").length >= Math.min(2, players0.filter((p) => p.team === t && p.pos === "G").length))), "no deal leaves a club short of goalies");
check(deals.every((d) => d.teams.every((t) => { const before = capOf(players0)(t), aft = capOf(after(d))(t); return aft <= cap || aft <= before + 1; })), "every deal fits both caps");

// a real season
const { useGm } = await import("../src/ui/store.ts");
const { getSeason, simWith } = await import("../src/ui/season/seasonSession.ts");
const { simDay, currentDay } = await import("../src/engine/season/season.ts");
const G = () => useGm.getState();
G().setTeam("TOR");
const season = getSeason(G().seasonEpoch, G().seasonYear);
for (let w = 0; w < 30 && season.phase === "regular"; w++) simWith((s) => { const stop = currentDay(s) + 7; while (s.phase === "regular" && currentDay(s) < stop) simDay(s); });
const tx = G().transactions as { kind?: string; text: string }[];
console.log(`  this season: ${tx.length} AI trades; ${tx.slice(-4).map((t) => t.text).join(" | ")}`);
check(tx.length >= 5, "AI clubs trade through the season");
check(Object.keys(G().pickOwners).length > 0, "picks change hands");
const players = allPlayers(G());
check(tris.filter((t) => t !== "TOR").every((t) => players.filter((p) => p.team === t && p.pos === "G").length >= 2), "every AI club still has two goalies");
void valueOfPlayer;
console.log(fails ? `\n${fails} check(s) failed` : "\nall checks passed");
