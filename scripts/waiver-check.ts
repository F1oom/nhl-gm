/**
 * Exercises the waiver wire headlessly: runs the store's daily processing over
 * a season's worth of days with neutral standings, then puts one of your
 * veterans on waivers and claims an AI player, and reports what happened.
 *
 * Run:  node --import tsx scripts/waiver-check.ts
 */
import { useGm, needsWaivers, waiverStatusFor, capUsedFor, currentCap, recallsLeft } from "../src/ui/store.ts";
import { splitRoster, activeCount, onReserve, NHL_ROSTER_MAX } from "../src/engine/minors.ts";
import { exemptionTerms, waiverStatus } from "../src/engine/waivers.ts";
import { allPlayers } from "../src/ui/league.ts";
import type { TeamRecord } from "../src/engine/season/types.ts";
import leagueData from "../src/data/generated/league.json";

let fails = 0;
const check = (ok: boolean, what: string) => { if (!ok) fails++; console.log(`  ${ok ? "ok  " : "FAIL"} ${what}`); };
const teams = (leagueData as { teams: { tri: string }[] }).teams.map((t) => t.tri);
const records: Record<string, TeamRecord> = {};
teams.forEach((t, i) => { records[t] = { tri: t, gp: 40, w: 10 + i, l: 30 - i, otl: 0, pts: 2 * (10 + i), gf: 0, ga: 0, streak: 0 }; });

const g = useGm.getState();
g.setTeam("TOR");
const pool = () => { const s = useGm.getState(); return allPlayers({ rosters: s.rosters, playerMods: s.playerMods, prospects: s.prospects, contracts: s.contracts, retired: s.retired }); };

for (let day = 1; day <= 160; day++) useGm.getState().processWaivers({ day, records });
const s1 = useGm.getState();
const claimed = s1.waiverLog.filter((r) => r.to).length;
console.log(`AI waivers over 160 days: ${s1.waiverLog.length} settled (${claimed} claimed, ${s1.waiverLog.length - claimed} cleared), ${s1.waivers.length} still on the wire`);
console.log("examples:", s1.waiverLog.slice(0, 6).map((r) => `${r.name} ${r.from} -> ${r.to ?? "cleared"}`).join("; "));
check(s1.waiverLog.length > 0 && claimed > 0 && claimed < s1.waiverLog.length, "AI clubs waive players over a season; some are claimed, most clear");
check(s1.waiverLog.filter((r) => r.to).every((r) => r.to !== r.from), "nobody claims his own player back");
{ // a club that claims a player doesn't put him straight back on the wire (a veteran was claimed twice and waived three times in a week)
  const back = s1.waiverLog.filter((r) => s1.waiverLog.some((c) => c.to === r.from && c.playerId === r.playerId && c.year === r.year && c.day < r.day && r.day - c.day < 30 + 2));
  check(back.length === 0, `nobody claimed is waived again by his new club within a month (${back.map((r) => `${r.name} ${r.from} day ${r.day}`).join(", ") || "none"})`);
}

// your veteran on waivers
const mine = pool().filter((p) => p.team === "TOR").sort((a, b) => a.overall - b.overall);
const vet = mine.find((p) => needsWaivers(useGm.getState(), p))!;
console.log(`\nWaiving ${vet.name} (${vet.pos}, ${vet.overall}, age ${vet.age})`);
useGm.getState().waivePlayer(vet.id, 161);
useGm.getState().processWaivers({ day: 162, records });
const r = useGm.getState().waiverLog.at(-1)!;
console.log(` -> ${r.to ? `claimed by ${r.to}` : "cleared; assignment " + useGm.getState().assignments[vet.id]}`);
console.log(` needs waivers again this season? ${needsWaivers(useGm.getState(), vet)}`);
if (r.to) check(pool().find((p) => p.id === vet.id)?.team === r.to, "a claimed player joins the claiming club");
else check(useGm.getState().assignments[vet.id] === "AHL" && !needsWaivers(useGm.getState(), vet), "a player who clears goes down, and moves freely after that");

// claim an AI player, as the club with the most cap room
const room = (t: string) => { const s = useGm.getState(); return currentCap(s) - capUsedFor(t, pool(), s.assignments, s.teamTri, s.deadCap); };
const roomiest = teams.filter((t) => t !== "SJS").sort((a, b) => room(b) - room(a))[0];
useGm.getState().setTeam(roomiest);
console.log(`
Now running ${roomiest} (${(room(roomiest) / 1e6).toFixed(2)}M in cap room)`);
useGm.setState({ waivers: [], waiverClock: { year: useGm.getState().seasonYear, day: 162 } });
const target = pool().filter((p) => p.team === "SJS").sort((a, b) => a.overall - b.overall)[0];
useGm.setState({ waivers: [{ playerId: target.id, from: "SJS", year: useGm.getState().seasonYear, placed: 162, resolves: 163, userClaim: false }] });
const err = useGm.getState().claimWaiver(target.id);
console.log(`\nClaiming ${target.name} (${target.overall}) from SJS: ${err ?? "claim in"}`);
useGm.getState().processWaivers({ day: 163, records });
const r2 = useGm.getState().waiverLog.at(-1)!;
const nowTeam = pool().find((p) => p.id === target.id)?.team;
console.log(` -> ${r2.to ?? "cleared"}; he now plays for ${nowTeam}; pinned: ${useGm.getState().assignments[target.id] ?? "no"}`);
check(nowTeam === (r2.to ?? "SJS"), "the wire's result is where he plays");
check(!r2.to || r2.to === roomiest || records[r2.to].pts <= records[roomiest].pts, "only a club lower in the standings beats your claim");

// ---- exemption follows the CBA table, with real NHL games ----
console.log("\nExemption");
check(exemptionTerms(18, false).years === 5 && exemptionTerms(18, false).games === 160 && exemptionTerms(21, false).games === 80 && exemptionTerms(26, false).games === Infinity, "the skater table: 18 -> 5 seasons / 160 games, 21 -> 80 games, 25+ -> one season");
check(exemptionTerms(18, true).years === 6 && exemptionTerms(18, true).games === 80, "goalies signed at 18: 6 seasons / 80 games");
const league = pool().filter((p) => p.team && p.team !== "FA");
const st = (p: (typeof league)[number]) => waiverStatusFor(useGm.getState(), p);
const byName = (n: string) => league.find((p) => p.name === n);
for (const n of ["Connor Bedard", "Macklin Celebrini", "Matvei Michkov", "Lane Hutson", "Auston Matthews", "Ivan Demidov"]) { const p = byName(n); if (p) console.log(`  ${n} (${p.age}): ${st(p).label}. ${st(p).tip}`); }
const share = (lo: number, hi: number) => { const xs = league.filter((p) => (p.age ?? 27) >= lo && (p.age ?? 27) <= hi); return xs.filter((p) => st(p).kind === "exempt").length / Math.max(1, xs.length); };
console.log(`  exempt by age: 18-20 ${(share(18, 20) * 100).toFixed(0)}%, 21-22 ${(share(21, 22) * 100).toFixed(0)}%, 23-24 ${(share(23, 24) * 100).toFixed(0)}%, 25-27 ${(share(25, 27) * 100).toFixed(0)}%, 28+ ${(share(28, 99) * 100).toFixed(0)}%`);
check(share(18, 20) > 0.6 && share(28, 99) < 0.02, "most 18-20-year-olds are exempt, almost nobody 28 or older is");
const vetFacts = { signAge: 20, seasonsIn: 8, games: 400, today: 20 };
const mark = { year: 2026, gp: 30, day: 10, upDays: 0 };
check(waiverStatus(false, { ...vetFacts, mark, gpNow: 39 }).kind === "cleared" && waiverStatus(false, { ...vetFacts, mark, gpNow: 40 }).kind === "needs", "after clearing: free to go down until 10 more NHL games");
check(waiverStatus(false, { ...vetFacts, mark: { ...mark, upDays: 20, upFrom: 30 }, gpNow: 30, today: 39 }).kind === "cleared" && waiverStatus(false, { ...vetFacts, mark: { ...mark, upDays: 20, upFrom: 30 }, gpNow: 30, today: 40 }).kind === "needs", "…or 30 days on the NHL roster, counted across stints");
const mat = byName("Auston Matthews"); if (mat) check(st(mat).kind === "needs", "a veteran star needs waivers");

// ---- roster moves: pick who goes the other way ----
console.log("\nRoster moves");
useGm.getState().setTeam("TOR");
useGm.setState({ waivers: [], tradeDeadline: { year: useGm.getState().seasonYear, passed: false, report: [] } });
useGm.getState().lockRoster();
const tor = () => pool().filter((p) => p.team === "TOR");
const split = () => splitRoster(tor(), useGm.getState().assignments);
check(Object.keys(useGm.getState().assignments).length >= tor().length - 1 && activeCount(split().nhl) <= NHL_ROSTER_MAX, "the first game freezes your roster: every player has his place");
const fullUp = split().minors.find((p) => p.pos !== "G" && p.contract)!;
const err1 = activeCount(split().nhl) >= NHL_ROSTER_MAX ? useGm.getState().rosterMove({ up: fullUp.id, down: null, day: 10, waivers: true, downNeedsWaivers: false, emergency: false }) : "skip";
check(!!err1, `a call-up with a full roster needs someone going down (${err1})`);
const exemptDown = split().nhl.filter((p) => p.pos !== "G" && st(p).kind === "exempt").sort((a, b) => a.overall - b.overall)[0];
if (exemptDown) {
  const e = useGm.getState().rosterMove({ up: fullUp.id, down: exemptDown.id, day: 10, waivers: true, downNeedsWaivers: false, emergency: false });
  const a = useGm.getState().assignments;
  console.log(`  swap: ${fullUp.name} up, ${exemptDown.name} (exempt) down -> ${e ?? "done"}`);
  check(!e && a[fullUp.id] === "NHL" && a[exemptDown.id] === "AHL" && activeCount(split().nhl) <= NHL_ROSTER_MAX, "an exempt player goes straight down and the call-up comes straight up");
}
const vetDown = split().nhl.filter((p) => p.pos !== "G" && needsWaivers(useGm.getState(), p)).sort((a, b) => a.overall - b.overall)[0];
const nextUp = split().minors.find((p) => p.pos !== "G" && p.contract && p.id !== exemptDown?.id) ?? split().minors.find((p) => p.pos !== "G" && p.contract)!;
const e2 = useGm.getState().rosterMove({ up: nextUp.id, down: vetDown.id, day: 20, waivers: true, downNeedsWaivers: true, emergency: false });
const w = useGm.getState().waivers.find((x) => x.playerId === vetDown.id);
console.log(`  waive: ${vetDown.name} (${vetDown.overall}) on waivers, ${nextUp.name} waiting -> ${e2 ?? "placed"}`);
check(!e2 && !!w && w.replacement === nextUp.id && useGm.getState().assignments[nextUp.id] === "AHL", "a veteran goes on waivers and the call-up waits");
useGm.getState().processWaivers({ day: 21, records, gpOf: () => 30 });
const res = useGm.getState().waiverLog.at(-1)!;
console.log(`  -> ${res.to ? `claimed by ${res.to}` : "cleared"}; ${nextUp.name} is ${useGm.getState().assignments[nextUp.id]}`);
check(useGm.getState().assignments[nextUp.id] === "NHL" && activeCount(split().nhl) <= NHL_ROSTER_MAX, "once he's gone (cleared or claimed) the call-up joins the NHL roster");
if (!res.to) {
  const mk = useGm.getState().clearedWaivers[vetDown.id];
  check(typeof mk === "object" && mk.gp === 30 && waiverStatusFor(useGm.getState(), vetDown, 35, 25).kind === "cleared" && waiverStatusFor(useGm.getState(), vetDown, 40, 25).kind === "needs", "a cleared player can go down freely until he's played 10 more NHL games");
}

// ---- recalls after the deadline ----
useGm.setState({ tradeDeadline: { year: useGm.getState().seasonYear, passed: true, report: [] }, recalls: { year: 0, used: 0 } });
check(recallsLeft(useGm.getState()) === 4, "four regular recalls after the trade deadline");
let lastErr: string | null = null;
for (let i = 0; i < 5; i++) {
  const sp = split();
  const dn = sp.nhl.filter((p) => p.pos !== "G" && !onReserve(p) && st(p).kind !== "needs").sort((a, b) => a.overall - b.overall)[0];
  const upP = sp.minors.filter((p) => p.pos !== "G" && p.contract && !useGm.getState().waivers.some((x) => x.replacement === p.id)).sort((a, b) => b.overall - a.overall)[0];
  if (!dn || !upP) break;
  lastErr = useGm.getState().rosterMove({ up: upP.id, down: dn.id, day: 140 + i, waivers: true, downNeedsWaivers: false, emergency: false });
}
console.log(`  fifth recall: ${lastErr ?? "allowed"}`);
check(!!lastErr && recallsLeft(useGm.getState()) === 0, "the fifth regular recall after the deadline is refused");

console.log(fails ? `\n${fails} check(s) failed` : "\nall checks passed");
