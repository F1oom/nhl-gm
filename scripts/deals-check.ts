/**
 * Who won the trade? (engine/dealLookback.ts, ui/dealOffice.ts): a trade keeps everything in it, a player counts only for
 * what he's done for the club that got him since the deal, a pick turns into the player it was used on (or the pick given
 * instead of a protected one), what you trade on is worth what it was when it went, and a save from before still opens.
 *
 * Run:  node --import tsx scripts/deals-check.ts
 */
const mem = new Map<string, string>();
(globalThis as { localStorage?: unknown }).localStorage = {
  getItem: (k: string) => mem.get(k) ?? null, setItem: (k: string, v: string) => void mem.set(k, v), removeItem: (k: string) => void mem.delete(k),
  clear: () => mem.clear(), key: () => null, length: 0,
};
const { useGm } = await import("../src/ui/store.ts");
const { getSeason, simWith } = await import("../src/ui/season/seasonSession.ts");
const { simRegularSeason, simDay } = await import("../src/engine/season/season.ts");
const { simPlayoffs } = await import("../src/engine/season/playoffs.ts");
const { allPlayers } = await import("../src/ui/league.ts");
const { startOffseason } = await import("../src/ui/reviewOffice.ts");
const { lookBack, verdictText } = await import("../src/ui/dealOffice.ts");
const { production, verdictOf } = await import("../src/engine/dealLookback.ts");
const { valueOfPlayer } = await import("../src/engine/trades.ts");
let fails = 0, n = 0;
const check = (ok: boolean, what: string) => { n++; if (!ok) fails++; console.log(`  ${ok ? "ok  " : "FAIL"} ${what}`); };
const G = () => useGm.getState(), near = (a: number, b: number) => Math.abs(a - b) < 0.6;

console.log("The scale");
const sixty = production("C", [82, 25, 35, 0, 0, 0]), fourth = production("W" as never, [82, 7, 9, 0, 0, 0]), goalie = production("G", [55, 0, 0, 1480, 1620, 30]), dman = production("D", [82, 8, 32, 0, 0, 0]);
check(sixty > 20 && sixty < 32 && fourth < 4 && goalie > 20 && goalie < 45 && dman > 15 && dman < 30, `a 60-point forward's season is worth ${sixty.toFixed(0)}, a fourth-liner's ${fourth.toFixed(0)}, a good goalie's ${goalie.toFixed(0)}, a 40-point defenceman's ${dman.toFixed(0)}`);
check(verdictOf(50, 50, 2).word === "even" && verdictOf(80, 20, 2).word === "won" && verdictOf(20, 80, 2).word === "lost" && verdictOf(57, 43, 2).word === "ahead" && verdictOf(1, 0, 3).word === "even" && verdictOf(80, 20, 0.1).early, "the words follow the numbers, and a new deal is only a first look");

console.log("A deal in season");
G().setTeam("BOS"); useGm.setState({ pickTop: {}, pickOwners: {} });
const y = G().seasonYear, season = getSeason(G().seasonEpoch, y);
simWith((s) => { for (let d = 0; d < 60; d++) simDay(s); });
const of = (tri: string) => allPlayers(G()).filter((p) => p.team === tri).sort((a, b) => b.overall - a.overall);
const skater = (tri: string, i: number) => of(tri).filter((p) => p.pos !== "G")[i];
const mine = skater("BOS", 3), theirs = skater("TOR", 3), before = { ...season.playerStats[theirs.id] };
G().executeTrade({ you: "BOS", partner: "TOR", sendPlayers: [mine.id], recvPlayers: [theirs.id], sendPicks: [`BOS-${y + 1}-R1`], recvPicks: [`TOR-${y + 1}-R1`, `TOR-${y + 1}-R3`], protect: { [`BOS-${y + 1}-R1`]: 16 } });
let x = lookBack(G(), season)[0];
check(!x.partial && x.got.length === 3 && x.gave.length === 2 && x.got[0].player?.id === theirs.id, "it keeps the players and the exact picks");
check(x.verdict.early && /^Early days/.test(verdictText(x)) && x.got[0].did === "hasn’t played for them" && near(x.got[0].worth, valueOfPlayer(theirs)), "on the day a player counts for what he's worth, and nothing he did before");
check(!!x.then && x.then.yours > 10 && x.then.theirs > 10 && /top-16 protected/.test(x.gave[1].label), "what it looked like on the day is kept, protection and all");
simWith((s) => simRegularSeason(s));
const after = season.playerStats[theirs.id]; x = lookBack(G(), season)[0];
check(after.team === "BOS" && x.got[0].did.startsWith(`${after.gp - before.gp} game`) && x.got[0].did.includes(`${after.g - before.g} goal`), `by the end only his games with you count (${x.got[0].did}, of ${after.gp} in all)`);
const live = x.got[0].worth;
simWith((s) => simPlayoffs(s)); startOffseason(season);
x = lookBack(G(), null)[0];
check(Math.abs(x.got[0].worth - live) < 25 && x.got[0].did.startsWith(`${after.gp - before.gp} game`), "the same once the season's in the books");

console.log("The draft");
G().draftSimRest();
const d = G().draft!, res = G().pickResults ?? {}; x = lookBack(G(), null)[0];
const third = res[`TOR-${y + 1}-R3`];
check(!!third && "name" in third && third.by === "BOS" && d.picks.some((p) => p.playerId === third.id && p.overall === third.overall) && x.got[2].player?.name === third.name, `your pick is who it was used on (${"name" in third ? `${third.name}, ${third.overall} overall` : "?"})`);
check(x.got[2].now === "in your system" && x.got[2].worth > 0, "and he's worth something in your system already");
const first = res[`BOS-${y + 1}-R1`], keptIt = d.kept?.some((k) => k.id === `BOS-${y + 1}-R1`);
check(!!first && ("instead" in first) === !!keptIt, `the protected first is noted either way (${keptIt ? "kept, a later one goes instead" : "it changed hands"})`);
check(Object.keys(res).length <= 4, `only the picks in your trades are kept (${Object.keys(res).length})`);

console.log("Moving on");
G().openFreeAgency(); G().startNextSeason(); G().ensureCapCompliance();
const s2 = getSeason(G().seasonEpoch, G().seasonYear); simWith((s) => { for (let i = 0; i < 40; i++) simDay(s); });
const back = allPlayers(G()).find((p) => p.id === theirs.id);
if (back?.team === "BOS") {
  const got2 = skater("MTL", 9), sold = valueOfPlayer(back), pre = lookBack(G(), s2)[0].got[0].did;
  G().executeTrade({ you: "BOS", partner: "MTL", sendPlayers: [back.id], recvPlayers: [got2.id], sendPicks: [], recvPicks: [] });
  const [b, a] = lookBack(G(), s2);
  check(a.got[0].now === "traded on to the Canadiens" && a.got[0].did === pre && near(b.gave[0].worth, sold), `traded on, he keeps what he did for you and is worth what he was that day (${a.got[0].did}; ${a.got[0].now})`);
  const was = a.got[0].worth; simWith((s) => { for (let i = 0; i < 60; i++) simDay(s); });
  check(near(lookBack(G(), s2)[1].got[0].worth, was), "and nothing he does for them after that counts for you");
} else check(true, "(he didn't stay: nothing to trade on)");
check(lookBack(G(), s2).every((z) => Number.isFinite(z.yours) && Number.isFinite(z.theirs) && !/undefined|NaN/.test(JSON.stringify([z.got, z.gave, z.when]))), "every line reads right");

console.log("A save from before");
useGm.setState({ yourTrades: [{ year: y, offseason: false, team: "BOS", partner: "TOR", sent: [mine.name], received: [theirs.name, "Nobody Atall"], picksSent: 1, picksReceived: 2 }], pickResults: undefined });
const o = lookBack(G(), s2)[0];
check(o.partial && o.got.length === 3 && o.gave.length === 2 && o.got[0].player?.id === theirs.id && /no longer in the league/.test(o.got[1].did), "an older trade opens with the names it has, and says what it can't know");
useGm.setState({ yourTrades: [] }); check(lookBack(G(), s2).length === 0, "no trades, nothing to show");
console.log(`\n${n - fails} of ${n} passed.`);
if (fails) process.exit(1);
