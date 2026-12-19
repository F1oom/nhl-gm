/**
 * The trade deadline, headlessly: sims to the morning of deadline day (the
 * rumour mill and early deals along the way), runs deadline day an hour at a
 * time, checks the deals (cap-legal, retention within the rules, nobody moved
 * twice, most deals late in the day), then a second season simmed straight
 * through the deadline.
 *
 * Run:  node --import tsx scripts/deadline-check.ts [TEAM]
 */
const mem = new Map<string, string>();
(globalThis as { localStorage?: unknown }).localStorage = {
  getItem: (k: string) => mem.get(k) ?? null, setItem: (k: string, v: string) => void mem.set(k, v), removeItem: (k: string) => void mem.delete(k),
  clear: () => mem.clear(), key: () => null, length: 0,
};
const { useGm, capUsedFor, currentCap, retainedCount } = await import("../src/ui/store.ts");
const { getSeason, simWith } = await import("../src/ui/season/seasonSession.ts");
const { simDay, currentDay } = await import("../src/engine/season/season.ts");
const { simPlayoffs } = await import("../src/engine/season/playoffs.ts");
const { deadlineStop, deadlineDay, deskFor, advanceDeadlineHour, stancesNow, gradeDeadline } = await import("../src/ui/deskOffice.ts");
const { dealLine, hourLabel, tradeBait, CLOSE_HOUR, OPEN_HOUR } = await import("../src/engine/season/deadlineDesk.ts");
const { allPlayers, teamByTri } = await import("../src/ui/league.ts");
const { fmtDay } = await import("../src/engine/season/calendar.ts");
const leagueData = (await import("../src/data/generated/league.json")).default as { teams: { tri: string }[] };

const G = () => useGm.getState();
let fails = 0;
const check = (ok: boolean, what: string) => { if (!ok) fails++; console.log(`  ${ok ? "ok  " : "FAIL"} ${what}`); };
const you = process.argv[2] ?? "BOS";
G().setTeam(you);
const full = (t: string) => teamByTri(t)?.name ?? t;
const season = getSeason(G().seasonEpoch, G().seasonYear);
const dl = deadlineDay(season.year);
console.log(`Deadline: ${fmtDay(season.year, dl, true)} (day ${dl})`);
check(fmtDay(season.year, dl, true) === "Mon, Mar 1", "2026-27's deadline is Monday, March 1");
// sim a week at a time, stopping at the deadline as the app's buttons do
while (season.phase === "regular" && currentDay(season) < deadlineStop(season)) simWith((s) => { const stop = Math.min(deadlineStop(s), currentDay(s) + 7); while (s.phase === "regular" && currentDay(s) < stop) simDay(s); });
check(currentDay(season) === dl, `the sim stops on the morning of deadline day (day ${currentDay(season)})`);
let desk = deskFor(G(), season.year);
check(!G().tradeDeadline.passed, "the window is still open");
check(desk.hour === OPEN_HOUR, "the phones open at 9 a.m.");
console.log(`  ${desk.rumours.length} rumours, ${desk.deals.length} early deals in the three weeks before`);
check(desk.rumours.length >= 20, "the rumour mill ran for three weeks");
for (const r of desk.rumours.slice(-4)) console.log(`    ${r.who}: ${r.text}`);
for (const d of desk.deals) console.log(`    early, ${fmtDay(season.year, d.day)}: ${dealLine(d, full)}`);
const st = stancesNow(G(), season);
console.log(`  buyers ${st.filter((s) => s.stance === "buyer").map((s) => s.tri).join(" ")} | bubble ${st.filter((s) => s.stance === "bubble").map((s) => s.tri).join(" ")} | sellers ${st.filter((s) => s.stance === "seller").map((s) => s.tri).join(" ")}`);
const players0 = allPlayers({ rosters: G().rosters, playerMods: G().playerMods, prospects: G().prospects, contracts: G().contracts, retired: G().retired, ltir: G().ltir });
console.log(`  top trade bait: ${tradeBait(players0, st, you).slice(0, 6).map((c) => `${c.p.name} (${c.p.team}, ${c.p.overall}${c.expiring ? ", UFA" : ""})`).join(", ")}`);

{
  // a seller with only two goalies left (one traded earlier in the season) keeps both (beta review: Montreal sold its last backup)
  const seller = st.find((x) => x.stance === "seller")!;
  const gs = players0.filter((p) => p.team === seller.tri && p.pos === "G").sort((a, b) => b.overall - a.overall);
  const two = players0.filter((p) => !(p.team === seller.tri && p.pos === "G" && gs.indexOf(p) >= 2))
    .map((p) => (p.id === gs[1]?.id ? { ...p, overall: Math.max(p.overall, 78), age: 31, contract: { ...p.contract!, yearsRemaining: 1, expiryStatus: "UFA" as const } } : p));
  const sold = tradeBait(two, st, you).some((c) => c.p.team === seller.tri && c.p.pos === "G");
  check(gs.length >= 2 && !sold, `a seller down to two goalies (${seller.tri}) doesn't shop its backup`);
}

// deadline day, hour by hour
let offersSeen = 0, expiredOk = true, accepted = false;
while (deskFor(G(), season.year).hour < CLOSE_HOUR) {
  const h = deskFor(G(), season.year).hour;
  const before = deskFor(G(), season.year).deals.length;
  advanceDeadlineHour(season);
  const after = deskFor(G(), season.year);
  const offers = G().tradeOffers.filter((o) => o.expires != null);
  offersSeen += offers.filter((o) => o.id.includes(`-h${h}`) || o.id.includes(`-${h}-`)).length;
  if (offers.some((o) => (o.expires ?? 99) <= after.hour)) expiredOk = false;
  console.log(`  ${hourLabel(h)}-${hourLabel(h + 1)}: ${after.deals.length - before} deals; offers on the table: ${offers.map((o) => `${o.from} until ${hourLabel(o.expires!)}${o.retained ? " (retaining)" : ""}`).join(", ") || "none"}`);
  // take the first pitch with retained salary we see (tests the retention path on your side)
  const pitch = offers.find((o) => o.retained) ?? null;
  if (pitch && !accepted && after.hour < CLOSE_HOUR) { accepted = G().executeOffer(pitch); console.log(`    accepted: ${pitch.reason}`); }
}
desk = deskFor(G(), season.year);
const dayDeals = desk.deals.filter((d) => d.hour > 0);
check(G().tradeDeadline.passed, "the deadline passes at 3 p.m.");
check(dayDeals.length >= 12 && dayDeals.length <= 26, `about 20 deals on deadline day (${dayDeals.length})`);
const late = dayDeals.filter((d) => d.hour >= 13).length;
check(late >= dayDeals.length * 0.45, `most of them in the last two hours (${late})`);
const ids = desk.deals.flatMap((d) => [d.player.id, ...d.back.map((b) => b.id)]);
const twice = ids.filter((id, i) => ids.indexOf(id) !== i);
for (const id of twice) console.log("    traded twice: " + desk.deals.filter((d) => d.player.id === id || d.back.some((b) => b.id === id)).map((d) => `day ${d.day} h${d.hour}: ${dealLine(d, full)}`).join(" | "));
check(new Set(ids).size === ids.length, "nobody is traded twice");
check(desk.deals.every((d) => d.retained >= 0 && d.retained <= 0.5), "retention is 50% at most");
const buys: Record<string, number> = {}, goalies: Record<string, number> = {};
for (const d of desk.deals) { buys[d.buyer] = (buys[d.buyer] ?? 0) + 1; if (d.player.pos === "G") goalies[d.buyer] = (goalies[d.buyer] ?? 0) + 1; }
check(Object.values(buys).every((n) => n <= 3) && Object.values(goalies).every((n) => n <= 1), `no club buys more than three players or two goalies (most: ${Math.max(...Object.values(buys))})`);
check(leagueData.teams.every((t) => retainedCount(G().deadCap[t.tri]) <= 3), "no club retains on more than three contracts");
const players = allPlayers({ rosters: G().rosters, playerMods: G().playerMods, prospects: G().prospects, contracts: G().contracts, retired: G().retired, ltir: G().ltir });
const cap = currentCap(G());
const over = [...new Set(desk.deals.map((d) => d.buyer))].filter((t) => capUsedFor(t, players, G().assignments, you, G().deadCap) > cap + 1);
check(over.length === 0, `every buyer is cap-compliant after its deals${over.length ? ` (over: ${over.join(", ")})` : ""}`);
check(expiredOk, "offers come off the table when their hour is up");
console.log(`  offers made to you on deadline day: ${offersSeen}${accepted ? "; accepted one with retained salary" : ""}`);
console.log(`  retained deals: ${desk.deals.filter((d) => d.retained).length}; prospects' rights moved: ${desk.deals.flatMap((d) => d.back).filter((b) => b.kind === "prospect").length}; salary going back: ${desk.deals.flatMap((d) => d.back).filter((b) => b.kind === "player" && (b.capHit ?? 0) > 1_500_000).length}`);
for (const d of dayDeals.slice(-5)) console.log(`    ${hourLabel(d.hour, d.minute)}: ${dealLine(d, full)}`);
const g = gradeDeadline(desk.deals);
console.log(`  winners ${g.winners.join(", ")}; losers ${g.losers.join(", ")}`);
check(G().news.some((n) => n.id === `n-deadline-${season.year}`), "a deadline-day column goes up");
check(G().inbox.some((m) => m.id === `deadline-${season.year}`), "the inbox reports the deadline");
const tl = G().executeOffer({ id: "x", from: dayDeals[0].buyer, youSend: [], youReceive: [], sendPicks: [], recvPicks: [], reason: "", year: season.year, phase: "season", day: dl });
void tl;
simWith((s) => { while (s.phase === "regular") simDay(s); });
simWith((s) => simPlayoffs(s));

// a second season, simmed straight through
G().enterOffseason(leagueData.teams.map((t) => t.tri));
G().draftSimRest(); G().openFreeAgency(); G().startNextSeason();
const s2 = getSeason(G().seasonEpoch, G().seasonYear);
const dl2 = deadlineDay(s2.year);
simWith((s) => { while (s.phase === "regular" && currentDay(s) < dl2 + 3) simDay(s); });
const d2 = deskFor(G(), s2.year);
console.log(`\n${s2.year}-${(s2.year + 1) % 100} deadline ${fmtDay(s2.year, dl2, true)}, simmed through: ${d2.deals.length} deals (${d2.deals.filter((d) => d.hour > 0).length} on the day), ${d2.rumours.length} rumours`);
check(G().tradeDeadline.passed && G().tradeDeadline.year === s2.year, "simming through deadline day plays it out");
check(d2.deals.filter((d) => d.hour > 0).length >= 12, "and the day's deals still happen");
console.log(fails ? `\n${fails} check(s) failed` : "\nall checks passed");
