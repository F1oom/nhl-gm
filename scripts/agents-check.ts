/**
 * Agents, holdouts and demands, headlessly: every player has an agent whose
 * style shapes talks; the real Larkin holdout arrives on October 29, 2026 and
 * Detroit trades him to a club on his list; a holdout of yours sits out games
 * (suspended, he forfeits pay), draws calls only from the clubs he'd accept,
 * and might come round in a meeting; a player who won't re-sign refuses
 * extension talks; an unsigned RFA can sign in season until December 1, then
 * sits out; and free agents weigh where they'd be signing.
 *
 * Run:  node --import tsx scripts/agents-check.ts
 */
const mem = new Map<string, string>();
(globalThis as { localStorage?: unknown }).localStorage = {
  getItem: (k: string) => mem.get(k) ?? null, setItem: (k: string, v: string) => void mem.set(k, v), removeItem: (k: string) => void mem.delete(k),
  clear: () => mem.clear(), key: () => null, length: 0,
};
const { useGm } = await import("../src/ui/store.ts");
const { getSeason, simWith, refreshTradeOffers } = await import("../src/ui/season/seasonSession.ts");
const { simDay, currentDay } = await import("../src/engine/season/season.ts");
const { allPlayers } = await import("../src/ui/league.ts");
const { agentFor, faFit, AGENTS, STYLE_LABEL } = await import("../src/engine/agents.ts");
const { openTalk, respond } = await import("../src/engine/negotiation.ts");
const { suspend, meet, forfeited, rfaDeadline } = await import("../src/ui/agentOffice.ts");
const { tasksFor, simTask } = await import("../src/ui/tasks.ts");
const { adviceFor } = await import("../src/ui/assistant.ts");
const { fmtDay } = await import("../src/engine/season/calendar.ts");

const G = () => useGm.getState();
let fails = 0;
const check = (ok: boolean, what: string) => { if (!ok) fails++; console.log(`  ${ok ? "ok  " : "FAIL"} ${what}`); };
const pool = () => allPlayers({ rosters: G().rosters, playerMods: G().playerMods, prospects: G().prospects, contracts: G().contracts, retired: G().retired, ltir: G().ltir });

// ---- agents ----
const ps = pool();
const counts: Record<string, number> = {};
for (const p of ps) { const a = agentFor(p.id, p.overall); counts[a.style] = (counts[a.style] ?? 0) + 1; }
console.log(`${AGENTS.length} agents; clients by style: ${Object.entries(counts).map(([k, v]) => `${STYLE_LABEL[k as keyof typeof STYLE_LABEL]} ${v}`).join(", ")}`);
check(Object.keys(counts).length === 5, "every style represents players");
const mcd = ps.find((p) => p.name === "Connor McDavid")!;
console.log(`  ${mcd.name}: ${agentFor(mcd.id, mcd.overall).name} (${agentFor(mcd.id, mcd.overall).agency}, ${agentFor(mcd.id, mcd.overall).style})`);
const base = { playerId: 1, kind: "resign" as const, year: 2026, age: 27, askAav: 5e6, askYears: 4, maxYears: 8, moodMult: 1, rivals: [] };
const hard = openTalk({ ...base, agent: { ...AGENTS[0], style: "hardball" } }), deal = openTalk({ ...base, agent: { ...AGENTS[0], style: "dealmaker" } });
check(hard.floor > deal.floor && hard.patience < deal.patience && hard.ask.aav > deal.ask.aav, `a hardball agent asks more, settles higher and walks sooner (floor ${(hard.floor / 1e6).toFixed(2)}M vs ${(deal.floor / 1e6).toFixed(2)}M)`);
const r = respond(hard, { aav: 3e6, years: 4 }, (t) => t);
console.log(`  ${r.rounds[0].line}`);
check(r.rounds[0].line.includes(AGENTS[0].name), "his agent does the talking");
const vet = faFit({ age: 33, overall: 86, style: "hardball", traits: [], club: "SJS", contender: false, rebuilding: true });
const taxFree = faFit({ age: 27, overall: 80, style: "market", traits: [], club: "FLA", contender: true, rebuilding: false });
console.log(`  a star veteran and a rebuilding club: ${vet.why.join("; ")} | a money-first agent and Florida: ${taxFree.why.join("; ")} (x${taxFree.mult.toFixed(2)})`);
check(vet.refuse && taxFree.mult < 1, "veterans shun rebuilds; money-first agents like tax-free markets");

// ---- a season: the Larkin holdout, your holdout, a demand ----
G().setTeam("BOS");
// he was traded to Montréal in November 2026; careers with the rosters from before have him in Detroit still
useGm.setState((s) => ({ rosters: { ...s.rosters, [pool().find((p) => p.name === "Dylan Larkin")!.id]: "DET" } }));
const season = getSeason(G().seasonEpoch, G().seasonYear);
while (currentDay(season) < 35) simWith((s) => simDay(s));
const lark = pool().find((p) => p.name === "Dylan Larkin")!;
const lh = G().holdouts[lark.id];
check(!!lh && lh.kind === "suspended" && lh.team === "DET" && lh.real === true, `Larkin suspended by Detroit from ${fmtDay(season.year, lh?.since ?? 0)}`);
check(G().news.some((n) => n.id.startsWith("n-holdout-Dylan Larkin")), "the league news reports it");
const larkGp = () => season.playerStats[lark.id]?.gp ?? 0;
const gp0 = larkGp();
simWith((s) => { for (let i = 0; i < 5; i++) simDay(s); });
check(larkGp() === gp0 || G().holdouts[lark.id] == null, "a suspended player doesn't play");
// your own star refuses to play
const mine = pool().filter((p) => p.team === "BOS").sort((a, b) => b.overall - a.overall)[0];
G().setHoldout({ id: mine.id, name: mine.name, team: "BOS", year: season.year, since: currentDay(season), kind: "refuses", approved: ["CAR", "COL", "DAL"], meetings: 0 });
const taskFor = () => tasksFor(G()).find((t) => t.kind === "holdout");
const adviceOn = () => adviceFor(G(), season).some((a) => a.id === `holdout:${mine.id}`);
check(!!taskFor()?.title.includes(mine.name) && adviceOn(), "his refusal waits on you, and your assistant raises it");
simTask(taskFor()!);
check(!taskFor() && adviceOn(), "left out for now, he no longer holds the season up; the assistant still has him");
const gpMine = season.playerStats[mine.id]?.gp ?? 0;
simWith((s) => { for (let i = 0; i < 6; i++) simDay(s); });
check((season.playerStats[mine.id]?.gp ?? 0) === gpMine, `${mine.name} sits out while he holds out`);
suspend(mine.id, currentDay(season));
simWith((s) => { for (let i = 0; i < 10; i++) simDay(s); });
const lost = forfeited(G().holdouts[mine.id], mine.contract!.capHit, currentDay(season), season.year);
console.log(`  ${mine.name} has forfeited $${Math.round(lost).toLocaleString()} (cap hit ${mine.contract!.capHit.toLocaleString()})`);
check(lost > 0, "a suspended player forfeits his pay day by day");
for (let i = 0; i < 4; i++) { refreshTradeOffers(); simWith((s) => simDay(s)); }
const offersFor = G().tradeOffers.filter((o) => o.youSend.includes(mine.id));
console.log(`  offers for ${mine.name}: ${offersFor.map((o) => o.from).join(", ") || "none yet"}`);
check(offersFor.every((o) => ["CAR", "COL", "DAL"].includes(o.from)), "only clubs on his list make offers");
const talk = G().startTalks(mine.id, "extend", 1, 3);
check(!!talk && /trade/.test(talk), `no contract talks with a holdout ("${talk}")`);
const m1 = meet(mine.id, season);
console.log(`  meeting: ${m1.text}`);
const m2 = meet(mine.id, season);
check(m2.ok === false && /this week|nothing/.test(m2.text) || m1.ok, "one meeting a week");
// a player who won't re-sign
const second = pool().filter((p) => p.team === "BOS" && p.id !== mine.id).sort((a, b) => b.overall - a.overall)[0];
G().setDemand({ id: second.id, name: second.name, team: "BOS", year: season.year, since: currentDay(season) });
const t2 = G().startTalks(second.id, "extend", 1, 3);
check(!!t2 && /won[’']t re-sign/.test(t2), "a player who won't re-sign refuses extension talks");
// said while you were talking, and then he signs: he's not leaving any more
const third = pool().filter((p) => p.team === "BOS" && p.contract?.yearsRemaining === 1 && !p.contract.extension && !p.contract.unsigned && p.id !== mine.id && p.id !== second.id).sort((a, b) => a.overall - b.overall)[0];
if (!G().startTalks(third.id, "extend", 1, 1)) {
  G().setDemand({ id: third.id, name: third.name, team: "BOS", year: season.year, since: currentDay(season) });
  for (let i = 0; i < 6 && G().talks[third.id].status === "open"; i++) { const t = G().talks[third.id]; const no = G().talkOffer(third.id, { aav: Math.ceil((t.ask.aav * 1.3) / 25_000) * 25_000, years: t.ask.years }); if (no) { console.log("  " + no); break; } }
  check(G().talks[third.id].status === "signed" && !G().demands[third.id], `once ${third.name} signs, nobody says he won't re-sign`);
} else check(false, "talks opened with a depth player in the last year of his deal");

// Detroit deals Larkin to a club on his list
while (season.phase === "regular" && G().holdouts[lark.id] && currentDay(season) < 120) simWith((s) => { for (let i = 0; i < 7; i++) simDay(s); });
const larkNow = pool().find((p) => p.id === lark.id)!;
console.log(`  Larkin by ${fmtDay(season.year, currentDay(season))}: ${larkNow.team}`);
check(!G().holdouts[lark.id] && ["CAR", "COL", "DAL", "NJD", "TBL"].includes(larkNow.team), "Detroit trade Larkin to a club on his list, and the holdout ends");

// ---- an unsigned RFA: sign him by December 1, or he sits ----
const rfa = pool().filter((p) => p.team === "BOS" && p.id !== mine.id && p.id !== second.id && (p.age ?? 30) <= 25).sort((a, b) => b.overall - a.overall)[0];
useGm.setState((s) => ({ contracts: { ...s.contracts, [rfa.id]: { capHit: 0, yearsTotal: 1, yearsRemaining: 1, clause: "none", entryLevel: false, expiryStatus: "RFA", unsigned: true } } }));
G().setHoldout({ id: rfa.id, name: rfa.name, team: "BOS", year: season.year, since: 0, kind: "rfa", approved: [], meetings: 0 });
const err = G().startTalks(rfa.id, "resign", 1);
check(err == null && G().talks[rfa.id]?.status === "open", `talks reopen with an unsigned RFA in season (${rfa.name})`);
const deadline = rfaDeadline(season.year);
console.log(`  RFA deadline: ${fmtDay(season.year, deadline, true)}`);
check(fmtDay(season.year, deadline) === "Dec 1", "the deadline is December 1");
do simWith((s) => simDay(s)); while (currentDay(season) <= deadline); // (Larkin's trade can run past it)
check(G().holdouts[rfa.id]?.kind === "ineligible", "unsigned past December 1: he can't play this season");
check(!!G().startTalks(rfa.id, "resign", 1), "and there are no more talks this season");
console.log(fails ? `\n${fails} check(s) failed` : "\nall checks passed");
