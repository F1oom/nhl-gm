/**
 * The locker room, headlessly: how a grievance escalates (frustrated, a
 * private request with a deadline, public), promises kept and broken,
 * meetings by personality, the room's effects, and a season where a star
 * buried in the minors goes public, his trade is a relief, and promises are
 * kept or broken.
 *
 * Run:  node --import tsx scripts/locker-check.ts
 */
const mem = new Map<string, string>();
(globalThis as { localStorage?: unknown }).localStorage = {
  getItem: (k: string) => mem.get(k) ?? null, setItem: (k: string, v: string) => void mem.set(k, v), removeItem: (k: string) => void mem.delete(k),
  clear: () => mem.clear(), key: () => null, length: 0,
};
const L = await import("../src/engine/locker.ts");
const { splitRoster, NHL_ROSTER_MAX } = await import("../src/engine/minors.ts");
let fails = 0;
const check = (ok: boolean, what: string) => { if (!ok) fails++; console.log(`  ${ok ? "ok  " : "FAIL"} ${what}`); };

// the ladder
const base = { wantsOut: false, year: 2026, name: "X", cause: "his role", showman: false, kept: false };
check(!L.stepGrievance(1, undefined, { ...base, scores: [60, 62], day: 7 }).g, "a happy player has nothing to raise");
const s1 = L.stepGrievance(1, undefined, { ...base, scores: [44, 40], day: 14, showman: true });
check(s1.g?.stage === "simmering" && s1.events.includes("leak"), "two unhappy weeks: frustrated (and a showman agent leaks it)");
check(L.stepGrievance(1, s1.g, { ...base, scores: [40, 36], day: 21 }).g?.stage === "simmering", "not a request inside two weeks");
const s2 = L.stepGrievance(1, s1.g, { ...base, scores: [37, 35], day: 28 });
check(s2.g?.stage === "requested" && s2.g.deadline === 38, "another fortnight under 38: a private trade request, ten days to answer");
check(L.stepGrievance(1, s2.g, { ...base, scores: [36, 35], day: 35 }).g?.stage === "requested", "still private before the deadline");
const s3 = L.stepGrievance(1, s2.g, { ...base, scores: [36, 35], day: 42 });
check(s3.g?.stage === "public" && s3.events.includes("public"), "no answer by the deadline: it goes public");
check(!L.stepGrievance(1, s1.g, { ...base, scores: [58, 61], day: 28 }).g, "a frustrated player whose mood recovers lets it go");
// promises
const met = L.meetingOutcome(s2.g!, "role", 30, [], 3);
check(met.g.stage === "promised" && met.g.promise?.by === 44 && met.effect.delta > 0, "a role promise: two weeks to deliver, and he's heartened");
check(L.stepGrievance(1, met.g, { ...base, scores: [50, 52], day: 37, kept: true }).events.includes("kept"), "delivered: promise kept");
const br = L.stepGrievance(1, met.g, { ...base, scores: [50, 52], day: 45 });
check(br.events.includes("broken") && br.g?.stage === "public", "not delivered in time: broken, and public");
check(L.meetingOutcome(s1.g!, "earn", 20, ["volatile"], 3).effect.delta < 0 && L.meetingOutcome(s1.g!, "earn", 20, ["professional"], 3).effect.delta > 0, "told to earn it: a volatile player resents it, a professional respects it");
// the room's effects
const room = { ...L.FRESH_ROOM, year: 2026, effects: [{ year: 2026, until: 50, label: "Distracted", delta: -3, except: [1] }, { year: 2026, until: 50, label: "Kept his word", delta: 8, ids: [2] }, { year: 2026, until: 10, label: "Old news", delta: -5 }] };
check(L.roomFactors(room, 1, 2026, 20).length === 0, "the distraction doesn't count against the player causing it");
check(L.roomFactors(room, 2, 2026, 20).length === 2 && L.roomFactors(room, 3, 2026, 20).length === 1, "room-wide effects reach everyone else; personal ones only him; old ones have passed");

// a season
const { useGm } = await import("../src/ui/store.ts");
const { getSeason, simWith, myTeamMorale } = await import("../src/ui/season/seasonSession.ts");
const { simDay, currentDay } = await import("../src/engine/season/season.ts");
const { allPlayers } = await import("../src/ui/league.ts");
const { meetPlayer, publicRequests, roomFor } = await import("../src/ui/roomOffice.ts");
const { traitsOf } = await import("../src/engine/personality.ts");
const G = () => useGm.getState();
G().setTeam("TOR");
const season = getSeason(G().seasonEpoch, G().seasonYear);
const tor = () => allPlayers(G()).filter((p) => p.team === "TOR");
// bury a top-six forward in the minors (no professionals: they take it in stride)
const fwd = tor().filter((p) => p.pos !== "D" && p.pos !== "G" && !traitsOf(p).includes("professional")).sort((a, b) => b.overall - a.overall);
const three = [fwd[1], fwd[2], fwd[3]];
for (const p of three) G().assignPlayer(p.id, "AHL");
const week = () => simWith((s) => { const stop = currentDay(s) + 7; while (s.phase === "regular" && currentDay(s) < stop) simDay(s); });
week();
// the unhappiest is the one left alone (how far he falls depends on how the team is doing); the others get meetings
const byMood = [...three].sort((a, b) => (myTeamMorale(season)?.get(a.id)?.score ?? 50) - (myTeamMorale(season)?.get(b.id)?.score ?? 50));
const buried = byMood[0], promised = byMood[1], broken = byMood[2];
console.log(`  buried ${buried.name}, ${promised.name} and ${broken.name} in the minors; morale ${[buried, promised, broken].map((p) => myTeamMorale(season)?.get(p.id)?.score).join(", ")}`);
const stages: string[] = [];
let wordLost = false, roleMet = false, distracted = false;
for (let w = 0; w < 13; w++) {
  week();
  const r = roomFor(G(), season.year);
  stages.push(r.grievances[buried.id]?.stage ?? "-");
  // meet the other two once they're frustrated (or have asked); deliver the role straight away
  const open = (id: number) => ["simmering", "requested"].includes(r.grievances[id]?.stage ?? "");
  if (open(promised.id) && !roleMet) {
    roleMet = !meetPlayer(season, promised.id, "role");
    // in season the roster is set: someone goes down to make room (the weakest forward)
    const nhl = splitRoster(tor(), G().assignments).nhl;
    const out = nhl.filter((p) => p.pos !== "D" && p.pos !== "G" && p.id !== promised.id).sort((a, b) => a.overall - b.overall)[0];
    const moved = G().rosterMove({ up: promised.id, down: nhl.length >= NHL_ROSTER_MAX ? out.id : null, day: currentDay(season), waivers: false, downNeedsWaivers: false, emergency: false });
    if (moved) console.log("  call-up refused: " + moved);
    useGm.setState((st) => ({ lineups: { ...st.lineups, TOR: undefined as never } })); // the coach puts him back in his role
  }
  if (open(broken.id)) meetPlayer(season, broken.id, "trade");
  if (!distracted && tor().filter((p) => p.id !== buried.id).some((p) => (myTeamMorale(season)?.get(p.id)?.factors ?? []).some((f) => f.label.startsWith("Distracted by")))) distracted = true;
  if (!wordLost && tor().some((p) => (myTeamMorale(season)?.get(p.id)?.factors ?? []).some((f) => f.label === "The GM’s word isn’t worth much"))) wordLost = true;
}
console.log(`  ${buried.name}, week by week: ${stages.join(" > ")}`);
// the trade promise may have been made late: play on until it comes due (it isn't kept: no trade is made)
for (let w = 0; w < 8 && season.phase === "regular"; w++) {
  const g = roomFor(G(), season.year).grievances[broken.id];
  if (g?.stage === "public" || !g) break;
  if (g.stage === "requested" || g.stage === "simmering") meetPlayer(season, broken.id, "trade");
  week();
}
week(); // a week for the room to hear about it
if (!wordLost && tor().some((p) => (myTeamMorale(season)?.get(p.id)?.factors ?? []).some((f) => f.label === "The GM’s word isn’t worth much"))) wordLost = true;
check(stages.includes("simmering") && stages.includes("requested") && stages.at(-1) === "public", "left alone, a buried star goes from frustrated to a private request to public");
check(G().inbox.some((m) => m.id.startsWith(`room-request-${buried.id}`)) && G().news.some((n) => n.id.startsWith(`n-room-public-${buried.id}`)), "his agent calls you first; then it's in the news");
check(distracted, "the room is distracted by it");
check(publicRequests(G()).has(buried.id), "and every club knows you have to move him (they pay less)");

const rp = roomFor(G(), season.year).grievances[promised.id];
console.log(`  ${promised.name}: ${rp?.stage ?? "settled"} (met: ${roleMet})`);
check(roleMet && G().inbox.some((m) => m.id.startsWith(`room-kept-${promised.id}`)), "a role promise delivered: kept, and he's grateful");
const bk = roomFor(G(), season.year).grievances[broken.id];
console.log(`  ${broken.name}: ${bk?.stage ?? "settled"}`);
check(bk?.stage === "public" && G().inbox.some((m) => m.id.startsWith(`room-broken-${broken.id}`)), "a trade promised and not made: broken, and public");
check((myTeamMorale(season)?.get(broken.id)?.factors ?? []).some((f) => f.label === "You broke your promise"), "he doesn't forget it");
check(wordLost, "and the room trusts your word less");

// trading the public one away: a relief
const sj = allPlayers(G()).filter((p) => p.team === "SJS" && p.contract).sort((a, b) => b.contract!.capHit - a.contract!.capHit)[0];
G().executeTrade({ you: "TOR", partner: "SJS", sendPlayers: [buried.id], recvPlayers: [sj.id], sendPicks: [], recvPicks: [] } as never);
week();
check(tor().some((p) => (myTeamMorale(season)?.get(p.id)?.factors ?? []).some((f) => f.label.includes("saga is over"))), `trading ${buried.name} away is a relief to the room`);
check(!roomFor(G(), season.year).grievances[buried.id], "and his grievance leaves with him");
console.log(fails ? `\n${fails} check(s) failed` : "\nall checks passed");
