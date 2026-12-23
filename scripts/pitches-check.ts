/**
 * Calls from other clubs' plans, headlessly: a rebuilder shopping a veteran to
 * you when you contend (for picks and youth, a little cheap), nothing when
 * you're rebuilding yourself, a club against the cap offering a contract and a
 * pick for your room, a contender asking for your spare goalie, and a season
 * where these calls come in, can be accepted, and go in your trade log.
 *
 * Run:  node --import tsx scripts/pitches-check.ts
 */
const mem = new Map<string, string>();
(globalThis as { localStorage?: unknown }).localStorage = {
  getItem: (k: string) => mem.get(k) ?? null, setItem: (k: string, v: string) => void mem.set(k, v), removeItem: (k: string) => void mem.delete(k),
  clear: () => mem.clear(), key: () => null, length: 0,
};
const { LEAGUE } = await import("../src/ui/league.ts");
const P = await import("../src/engine/season/pitches.ts");
const { clubs } = await import("../src/engine/season/aiGm.ts");
const { generatePicks, valueOfPlayer, pickValue } = await import("../src/engine/trades.ts");
const { Rng } = await import("../src/engine/sim/rng.ts");
type LeaguePlayer = import("../src/engine/roster.ts").LeaguePlayer;
type OfferContext = import("../src/engine/season/offers.ts").OfferContext;

let fails = 0;
const check = (ok: boolean, what: string) => { if (!ok) fails++; console.log(`  ${ok ? "ok  " : "FAIL"} ${what}`); };
const tris = LEAGUE.teams.map((t) => t.tri);
const names = Object.fromEntries(LEAGUE.teams.map((t) => [t.tri, t.short]));
const cap = 104_000_000;
const players0 = LEAGUE.players.filter((p) => p.team && p.team !== "FA");
const capOf = (players: LeaguePlayer[]) => (tri: string) => players.filter((p) => p.team === tri).reduce((s, p) => s + (p.contract?.capHit ?? 0), 0) * 0.9;
const recordsWith = (top: string, bottom = false) => Object.fromEntries(tris.map((t, i) => [t, { tri: t, gp: 40, w: 20, l: 20, otl: 0, pts: t === top ? (bottom ? 10 : 90) : 30 + (i * 37) % 40, gf: 0, ga: 0, streak: 0 }]));
const ctxOf = (o: Partial<OfferContext> = {}): OfferContext => ({
  you: "TOR", players: players0, aiTeams: tris.filter((t) => t !== "TOR"), teamNames: names, picks: generatePicks(tris, 2027), pickOwner: (_i, orig) => orig,
  capUsed: capOf(players0), cap, records: recordsWith("TOR"), year: 2026, phase: "season", day: 60, ...o,
});

// a rebuilder shops a veteran to you
let sell: ReturnType<typeof P.sellPitch> = null;
// with cap room to take on a veteran's salary (a club near the cap gets no such calls: it couldn't take him)
const roomy = (t: string) => (t === "TOR" ? cap - 12_000_000 : capOf(players0)(t));
{
  // with no room, only a pitch that sends back as much salary as it brings in (Brent Burns at $850K for a $900K prospect fits)
  const tight = Array.from({ length: 80 }, (_, i) => P.sellPitch(ctxOf({ capUsed: (t) => (t === "TOR" ? cap - 500_000 : capOf(players0)(t)) }), new Rng(i))).filter((o): o is NonNullable<typeof o> => !!o);
  const hit = (ids: number[]) => ids.reduce((t, id) => t + (players0.find((p) => p.id === id)?.contract?.capHit ?? 0), 0);
  const over = tight.filter((o) => hit(o.youReceive) - hit(o.youSend) > 500_000);
  check(!over.length, `a club with no cap room gets no sales pitch it couldn't fit (${tight.length} of 80 fit, ${over.length} wouldn't)`);
}
for (let i = 0; i < 300 && !sell; i++) sell = P.sellPitch(ctxOf({ capUsed: roomy }), new Rng(i));
console.log(`  ${sell ? `${names[sell.from]}: ${sell.reason}` : "no sales pitch"}`);
check(!!sell, "contending, you get a call from a rebuilder selling a veteran");
if (sell) {
  const cs = clubs({ players: players0, teams: tris, names, capUsed: capOf(players0), cap, year: 2026, phase: "season", day: 60, records: recordsWith("TOR"), picks: [], pickOwner: (_i, o) => o, minors: new Set() });
  const vet = players0.find((p) => p.id === sell!.youReceive[0])!;
  const send = sell.youSend.map((id) => players0.find((p) => p.id === id)!);
  const paid = send.reduce((s, p) => s + valueOfPlayer(p), 0) + sell.sendPicks.reduce((s, id) => s + pickValue(Number(id.split("-R")[1])), 0);
  console.log(`    ${vet.name} (${vet.age}, value ${valueOfPlayer(vet).toFixed(0)}) for ${[...send.map((p) => `${p.name} (${p.age})`), ...sell.sendPicks].join(", ")} (value ${paid.toFixed(0)})`);
  check(cs.get(sell.from)!.plan === "rebuilding" && (vet.age ?? 27) >= 28, "from a rebuilding club, a veteran");
  check(send.every((p) => (p.age ?? 27) <= 23), "they want picks and young players back");
  check(paid <= valueOfPlayer(vet) * 1.1 && paid >= valueOfPlayer(vet) * 0.75, "priced a little under his value (rebuilders let veterans go)");
}
check(!Array.from({ length: 60 }, (_, i) => P.sellPitch(ctxOf({ records: recordsWith("TOR", true) }), new Rng(i))).some(Boolean), "rebuilding yourself, nobody tries to sell you veterans");
check(!P.sellPitch(ctxOf({ day: 10 }), new Rng(3)), "not in the first weeks of the season");

// a club against the cap
const tight = "BOS";
const capUsed = (t: string) => (t === tight ? cap + 1_500_000 : t === "TOR" ? cap - 9_000_000 : capOf(players0)(t));
let dump: ReturnType<typeof P.capPitch> = null;
for (let i = 0; i < 200 && !dump; i++) { const d = P.capPitch(ctxOf({ capUsed }), new Rng(500 + i)); if (d?.from === tight) dump = d; }
console.log(`  ${dump ? `${names[dump.from]}: ${dump.reason}` : "no cap pitch"}`);
check(!!dump && dump.youSend.length === 0 && dump.sendPicks.length === 0, "a club over the cap offers you a contract and asks nothing back");
if (dump) {
  const p = players0.find((x) => x.id === dump!.youReceive[0])!;
  check((p.contract?.capHit ?? 0) <= 9_000_000 - 250_000 && (p.contract?.capHit ?? 0) >= 2_500_000, `and it fits your room (${p.name}, $${((p.contract?.capHit ?? 0) / 1e6).toFixed(2)}M of your $9M)`);
}

// your spare goalie
const torG = players0.filter((p) => p.team === "TOR" && p.pos === "G");
const extra = players0.filter((p) => p.pos === "G" && p.team !== "TOR" && p.overall >= 84).sort((a, b) => a.overall - b.overall)[0];
const contender = tris.find((t) => t !== "TOR" && t !== extra.team)!;
const strip = new Set(players0.filter((p) => p.team === contender && p.pos === "G" && p.overall >= 75).map((p) => p.id));
const weak = players0.filter((p) => p.pos === "G" && p.overall < 74 && p.team !== "TOR")[0];
const gPlayers = players0.map((p) => (p.id === extra.id ? { ...p, team: "TOR" } : strip.has(p.id) ? { ...p, team: extra.team } : p.id === weak.id ? { ...p, team: contender } : p));
const gRecords = Object.fromEntries(tris.map((t) => [t, { tri: t, gp: 40, w: 20, l: 20, otl: 0, pts: t === contender ? 95 : t === "TOR" ? 85 : 40, gf: 0, ga: 0, streak: 0 }]));
let gp: ReturnType<typeof P.goaliePitch> = null;
for (let i = 0; i < 200 && !gp; i++) { const o = P.goaliePitch(ctxOf({ players: gPlayers, capUsed: (t) => (t === "TOR" ? cap - 9_000_000 : capOf(gPlayers)(t)), records: gRecords }), new Rng(900 + i)); if (o?.from === contender) gp = o; } // Toronto has room for whatever comes back
console.log(`  ${gp ? `${names[gp.from]}: ${gp.reason}` : "no goalie call"}`);
if (!gp) console.log(`    (contender ${contender}: goalies ${gPlayers.filter((p) => p.team === contender && p.pos === "G").map((p) => `${p.name} ${p.overall}`).join(", ")}; TOR ${gPlayers.filter((p) => p.team === "TOR" && p.pos === "G").map((p) => `${p.name} ${p.overall}`).join(", ")})`);
check(torG.length >= 2 && !!gp, "a contender without a starter calls about your third goalie");
if (gp) {
  const mineG = gPlayers.filter((p) => p.team === "TOR" && p.pos === "G").sort((a, b) => b.overall - a.overall);
  check(gp.youSend.length === 1 && gp.youSend[0] !== mineG[0].id, `they want your spare, not your starter (${gPlayers.find((p) => p.id === gp!.youSend[0])?.name})`);
}

// a season of calls, counted without taking any (the first veteran you take can use up the cap room later ones need), then one accepted in a second
const { useGm } = await import("../src/ui/store.ts");
const { getSeason, newSeason, simWith } = await import("../src/ui/season/seasonSession.ts");
const { simDay, currentDay } = await import("../src/engine/season/season.ts");
const G = () => useGm.getState();
G().setTeam("CAR"); // a contender all season (a middling club can slide out of it, and then rebuilders don't call; Colorado gets only one or two)
const seen = new Map<string, string>(), each: number[] = [];
let accepted: string | null = null;
for (const n of [0, 1]) {
  const random = Math.random;
  Math.random = () => 0.4321; // the second season from a set seed
  const season = n ? newSeason(G().seasonEpoch, G().seasonYear) : getSeason(G().seasonEpoch, G().seasonYear), had = seen.size;
  Math.random = random;
  for (let w = 0; w < 30 && season.phase === "regular"; w++) {
    simWith((s) => { const stop = currentDay(s) + 7; while (s.phase === "regular" && currentDay(s) < stop) simDay(s); });
    for (const o of G().tradeOffers) if (o.kind) seen.set(`${n} ${o.id}`, o.kind);
    const pitch = G().tradeOffers.find((o) => o.kind);
    if (n && pitch && !accepted) { const before = G().yourTrades.length; if (G().executeOffer(pitch) && G().yourTrades.length === before + 1) accepted = pitch.kind!; }
  }
  each.push(seen.size - had);
}
const kinds = [...new Set(seen.values())];
console.log(`  two seasons: ${each.join(" and ")} calls from clubs' plans (${kinds.join(", ") || "none"}); accepted a ${accepted ?? "none"}`);
check(each[0] >= 2, "clubs' plans bring calls through the season");
check(!!accepted, "accepting one goes through, and it's in your trade log");
console.log(fails ? `\n${fails} check(s) failed` : "\nall checks passed");
