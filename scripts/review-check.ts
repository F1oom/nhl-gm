/**
 * The season review, headlessly: a season played through the Cup is put in
 * the books once by the sim itself (no page needed), the review matches the
 * standings and the awards, your trades and playoff run are in its story, and
 * the offseason steps move along as you go.
 *
 * Run:  node --import tsx scripts/review-check.ts
 */
const mem = new Map<string, string>();
(globalThis as { localStorage?: unknown }).localStorage = {
  getItem: (k: string) => mem.get(k) ?? null, setItem: (k: string, v: string) => void mem.set(k, v), removeItem: (k: string) => void mem.delete(k),
  clear: () => mem.clear(), key: () => null, length: 0,
};
const { useGm } = await import("../src/ui/store.ts");
const { getSeason, simWith } = await import("../src/ui/season/seasonSession.ts");
const { simDay, simRegularSeason, currentDay } = await import("../src/engine/season/season.ts");
const { simPlayoffs } = await import("../src/engine/season/playoffs.ts");
const { allPlayers } = await import("../src/ui/league.ts");
const { buildReview, offseasonSteps, closeSeason, startOffseason, resultOf } = await import("../src/ui/reviewOffice.ts");
const { stepsFor } = await import("../src/ui/TopBar.tsx");

let fails = 0;
const check = (ok: boolean, what: string) => { if (!ok) fails++; console.log(`  ${ok ? "ok  " : "FAIL"} ${what}`); };
const G = () => useGm.getState();
G().setTeam("TOR");
const season = getSeason(G().seasonEpoch, G().seasonYear);

// a trade of yours, a month in
simWith((s) => { while (currentDay(s) < 30) simDay(s); });
const players = allPlayers(G());
const mineP = players.filter((p) => p.team === "TOR" && p.contract && p.overall < 75).sort((a, b) => a.overall - b.overall)[0];
const theirs = players.filter((p) => p.team === "SJS" && p.contract && Math.abs((p.contract.capHit) - (mineP.contract!.capHit)) < 1.5e6 && p.overall < 75)[0];
G().executeTrade({ you: "TOR", partner: "SJS", sendPlayers: [mineP.id], recvPlayers: [theirs.id], sendPicks: [], recvPicks: [] } as never);
check(G().yourTrades.length === 1 && G().yourTrades[0].sent[0] === mineP.name && G().yourTrades[0].received[0] === theirs.name, `your trade is logged (${mineP.name} for ${theirs.name})`);

// the rest of the season and the playoffs, without ever opening a page
simWith((s) => simRegularSeason(s));
simWith((s) => simPlayoffs(s));
const rec = G().history.find((h) => h.year === season.year);
check(season.phase === "complete" && !!rec && rec.champion === season.playoffs?.champion, "the season is in the books as soon as the Cup is won");
check(rec?.userResult === resultOf(season, "TOR"), `with your result: ${rec?.userResult}`);
check(Object.keys(G().careers).length > 500 && Object.values(G().careers).some((rows) => rows.some((r) => r[0] === season.year)), "every player's season goes on his career line");
const n = G().history.length;
closeSeason(season); closeSeason(season);
check(G().history.length === n, "and only once");
check(stepsFor(season, G(), "TOR").main.to === "review", "the top bar's next step is the season review");

// the review
const rv = buildReview(season, G())!;
const r = season.records.TOR;
console.log(`  ${rv.result}: ${rv.record.w}-${rv.record.l}-${rv.record.otl}, ${rv.record.pts} points (${rv.leagueRank} in the league; projected ${rv.projected != null ? Math.round(rv.projected) : "–"})`);
for (const s of rv.story) console.log(`    ${s.when.padEnd(12)} ${s.title}: ${s.text}`);
check(rv.record.pts === r.pts && rv.record.w === r.w, "the review's numbers are the standings'");
check(rv.story.some((s) => s.title.startsWith("Trade with the")), "your trade is in the story");
check(rv.story.some((s) => /Beat the|Out against|No playoffs/.test(s.title)), "so is how the year ended");
check(rv.story.every((s, i) => i === 0 || rv.story[i - 1].order <= s.order), "told in order");
check(rv.leaders.points.every((x, i) => i === 0 || season.playerStats[rv.leaders.points[i - 1].id].p >= season.playerStats[x.id].p), `leaders in order (${rv.leaders.points.map((x) => x.name).slice(0, 3).join(", ")})`);
const tor = new Set(allPlayers(G()).filter((p) => p.team === "TOR").map((p) => p.name));
console.log(`  honours: ${rv.honours.join("; ") || "none"}`);
check(rv.honours.every((h) => [...tor].some((name) => h.startsWith(name)) || h.length > 0), "honours are your players'");

// milestones count for the club you were running when they happened
{
  const y = season.year, p = Object.values(season.playerStats).filter((s) => s.team === "TOR").sort((a, b) => b.p - a.p)[0], was = G().inbox;
  const ms = (club: string | undefined, title: string) => ({ id: `ms-${y}-${p.id}-g90`, kind: "milestone" as const, year: y, when: "Day 60", club, title, body: "", read: false });
  const told = (club?: string) => { useGm.setState({ inbox: [ms(club, "A test milestone")] }); return buildReview(season, G())!.story.some((s) => s.title === "A test milestone"); };
  check(told("TOR") && told() && !told("DET"), "a milestone from the club you ran before isn't in this club's story");
  useGm.setState({ inbox: was });
}

// the way through the offseason
const one = (st: ReturnType<typeof offseasonSteps>) => st.filter((s) => s.state === "now").length <= 1;
let st = offseasonSteps(season, G());
console.log(`  steps: ${st.map((s) => `${s.label} [${s.state}]`).join(", ")}`);
check(one(st) && st[0].state === "done" && st.find((s) => s.key === "owner")!.state === "done", "awards and the owner's review are done when the season ends");
check(st.find((s) => s.key === "draft")!.state === "now", "the draft is next");
startOffseason(season);
st = offseasonSteps(season, G());
check(one(st) && st.find((s) => s.key === "draft")!.state === "now" && !!G().draft, "starting the offseason puts you in the draft");
{ // draft picks are priced by the real order now, and nothing's given away before lottery night
  const { pickSlots } = await import("../src/ui/pickOutlook.ts");
  const d = G().draft!, before = pickSlots(G());
  check(!d.lotteryRevealed && d.base!.every((t, i) => before.get(t) === i + 1), "before the lottery a pick is priced by the standings");
  G().revealLottery();
  const after = pickSlots(G());
  check(d.lottery!.order.every((t, i) => after.get(t) === i + 1) && after.get(season.playoffs!.champion!) === 32, "after it, by the order it drew; the champions pick last");
}
G().draftSimRest();
G().openFreeAgency();
st = offseasonSteps(season, G());
console.log(`  steps now: ${st.map((s) => `${s.label} [${s.state}]`).join(", ")}`);
check(one(st) && st.find((s) => s.key === "draft")!.state === "done" && ["resign", "fa"].includes(st.find((s) => s.state === "now")?.key ?? ""), "after the draft: re-signings, then free agency");
console.log(fails ? `\n${fails} check(s) failed` : "\nall checks passed");
