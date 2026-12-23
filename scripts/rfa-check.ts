/**
 * Runs restricted free agency through the store headlessly: qualifying offers,
 * a rival's offer sheet, an arbitration hearing, talks that break down with a
 * non-eligible RFA, and offer sheets you tender to other clubs' RFAs. Also
 * prints the compensation scale and how often AI clubs tender offer sheets.
 *
 * Run:  node --import tsx scripts/rfa-check.ts [TEAM]
 */
import { useGm, talkFor, capUsedFor, currentCap } from "../src/ui/store.ts";
import { allPlayers } from "../src/ui/league.ts";
import { compensation, describeComp, compTiers, qualifyingOffer, aiSheetFor, walkAwayThreshold, comparables, arbValue, playerFiling } from "../src/engine/rfa.ts";
import { marketAav } from "../src/engine/offseason/freeagency.ts";
import leagueData from "../src/data/generated/league.json";

const teams = (leagueData as { teams: { tri: string }[] }).teams.map((t) => t.tri);
const G = () => useGm.getState();
const pool = () => { const s = G(); return allPlayers({ rosters: s.rosters, playerMods: s.playerMods, prospects: s.prospects, contracts: s.contracts, retired: s.retired }); };
const byId = (id: number) => pool().find((p) => p.id === id)!;
const m = (n: number) => "$" + (n / 1e6).toFixed(2) + "M";
let fails = 0;
const check = (ok: boolean, what: string) => { if (!ok) fails++; console.log(`  ${ok ? "ok  " : "FAIL"} ${what}`); };

console.log("Compensation scale, 2027 offseason (indexed to the cap):");
for (const [top, r] of compTiers(2027)) console.log(`  up to ${top === Infinity ? "and over" : m(top)}: ${r.length ? r.map((x) => ["", "1st", "2nd", "3rd"][x]).join(", ") : "none"}`);
console.log("  $6.00M x 7 counts as", m(6e6 * 7 / 5), "->", describeComp(compensation(6e6, 7, 2027)));
console.log("  $6.00M x 5 ->", describeComp(compensation(6e6, 5, 2027)));
console.log("  $13.0M x 6 ->", describeComp(compensation(13e6, 6, 2027)));
console.log("QO: $0.95M ->", m(qualifyingOffer(950_000)), "| $1.5M ->", m(qualifyingOffer(1_500_000)), "| $3M ->", m(qualifyingOffer(3_000_000)));
console.log("Walk-away threshold 2027:", m(walkAwayThreshold(2027)));

const team = process.argv[2] ?? (() => {
  const c: Record<string, number> = {};
  for (const p of pool()) if (p.contract?.yearsRemaining === 1 && p.contract.expiryStatus === "RFA") c[p.team] = (c[p.team] ?? 0) + 1;
  return Object.entries(c).sort((a, b) => b[1] - a[1])[0][0];
})();
G().setTeam(team);
useGm.setState({ pickOwners: {} }); // every club with its own picks to pay for a sheet (the real Rangers have traded two firsts)
G().enterOffseason(teams);
G().draftSimRest();
G().openFreeAgency();
const fa = () => G().fa!;
const rfaIds = Object.keys(fa().rfa ?? {}).map(Number);
console.log(`\n${team}: ${fa().yourExpiring.length} expiring, ${rfaIds.length} RFAs; ${Object.keys(fa().rfaPool ?? {}).length} AI RFAs open to offer sheets`);
for (const id of rfaIds) { const p = byId(id), r = fa().rfa![id]; console.log(`  ${p.name} ${p.pos} ${p.overall} age ${p.age}: QO ${m(r.qo)}, worth ${m(marketAav(p.overall, p.age ?? 25, fa().year))}, arbitration ${r.arb ? "eligible" : "no"}`); }
check(G().startTalks(rfaIds[0], "resign", 1) === "Submit your qualifying offers first.", "talks wait for qualifying offers");

// a player whose contract has run out can't be traded, whichever screen the deal comes from
{
  const { tradeTerms } = await import("../src/ui/tradeOffice.ts");
  const id = fa().yourExpiring[0], him = byId(id), other = teams.find((t) => t !== team)!;
  const under = pool().find((p) => p.team === team && (p.contract?.clause ?? "none") === "none" && !fa().yourExpiring.includes(p.id))!;
  const terms = tradeTerms(G(), null);
  check(/contract has run out/.test(terms.block(him, other) ?? "") && terms.block(under, other) === null, `${him.name} can't be traded with his contract run out, and ${under.name}, under contract, can`);
  G().executeTrade({ you: team, partner: other, sendPlayers: [id], recvPlayers: [], sendPicks: [], recvPicks: [] });
  const done = G().executeOffer({ id: "x", from: other, youSend: [id], youReceive: [], sendPicks: [], recvPicks: [], reason: "", year: G().seasonYear, phase: "offseason", day: 0 });
  check(!done && byId(id).team === team && fa().yourExpiring.includes(id), "and a deal that includes him doesn't go through");
}

// qualify all but the weakest
const sorted = [...rfaIds].sort((a, b) => byId(b).overall - byId(a).overall);
const dropped = sorted.length > 1 ? sorted[sorted.length - 1] : null;
G().submitQualifyingOffers(sorted.filter((id) => id !== dropped));
if (dropped) check(byId(dropped).team === "FA" && fa().rfa![dropped].done === "ufa", `unqualified ${byId(dropped).name} is a UFA`);
for (const id of rfaIds) { const r = fa().rfa![id]; if (r.sheet) console.log(`  SHEET: ${byId(id).name} from ${r.sheet.team}: ${m(r.sheet.aav)} x ${r.sheet.years}, comp ${describeComp(r.sheet.picks)}`); if (r.filed) console.log(`  FILED: ${byId(id).name}`); }

// a rival sheet: take the picks
const sheeted = rfaIds.find((id) => fa().rfa![id].sheet && !fa().rfa![id].done);
if (sheeted) {
  const sh = fa().rfa![sheeted].sheet!;
  G().answerSheet(sheeted, false);
  check(byId(sheeted).team === sh.team && byId(sheeted).contract!.capHit === sh.aav, "declined: he joins the rival on the sheet's terms");
  check(sh.picks.every((pk) => G().pickOwners[`${sh.team}-${pk.year}-R${pk.round}`] === team), "their picks are now yours");
}

// arbitration: force a filing if none happened
let filed = rfaIds.find((id) => fa().rfa![id].filed && !fa().rfa![id].done);
if (!filed) {
  const cand = rfaIds.find((id) => fa().rfa![id].arb && fa().rfa![id].qualified && !fa().rfa![id].done && !fa().rfa![id].sheet);
  if (cand) { useGm.setState({ fa: { ...fa(), rfa: { ...fa().rfa, [cand]: { ...fa().rfa![cand], filed: true } } } }); filed = cand; console.log(`  (forced a filing for ${byId(cand).name})`); }
}
if (filed) {
  const p = byId(filed), r = fa().rfa![filed];
  const comps = comparables(p, pool().filter((x) => x.team !== "FA"));
  const v = arbValue(p, comps, fa().year, r.qo);
  console.log(`\nHearing for ${p.name}: comparables ${comps.map((c) => `${c.name} ${c.overall} ${m(c.capHit)}`).join("; ")}`);
  console.log(`  arbitrator's value ${m(v)}, his filing ${m(playerFiling(p, v, fa().year))}`);
  G().arbitrate(filed, r.qo, 2);
  const h = fa().rfa![filed].hearing!;
  console.log(`  you filed ${m(h.club)} (lowball), award ${m(h.award)} x ${h.years}${h.canWalk ? " (over the walk-away line)" : ""}`);
  check(h.award >= h.club && h.award <= h.player, "award lands between the filings");
  if (h.canWalk) G().settleAward(filed, true);
  check(byId(filed).contract!.capHit === h.award && fa().rfa![filed].done === "award", "he signs the award");
  check(G().grudges[filed]?.year === fa().year, "a hearing leaves a grudge");
}

// talks that break down with a non-eligible RFA: he signs his QO
const kid = rfaIds.find((id) => !fa().rfa![id].arb && fa().rfa![id].qualified && !fa().rfa![id].done && !fa().rfa![id].sheet);
if (kid) {
  G().startTalks(kid, "resign", 1);
  for (let i = 0; i < 6 && talkFor(G(), kid, "resign")?.status === "open"; i++) G().talkOffer(kid, { aav: 800_000, years: 3 });
  const t = talkFor(G(), kid, "resign")!;
  console.log(`\nLowballing ${byId(kid).name}: ${t.rounds.at(-1)!.line}`);
  const heldOut = fa().rfa![kid].done === "holdout";
  check(t.status === "walked" && byId(kid).team === team && (heldOut
    ? byId(kid).contract!.unsigned === true && G().holdouts[kid]?.kind === "rfa"
    : byId(kid).contract!.capHit === fa().rfa![kid].qo && byId(kid).contract!.yearsRemaining === 1),
    heldOut ? "his agent won't let him sign the qualifying offer: he holds out, unsigned (he must sign by December 1)" : "he signs his one-year qualifying offer and stays");
}

// your offer sheets to AI RFAs
const targets = Object.keys(fa().rfaPool!).map(Number).map(byId).filter((p) => p.team !== team && p.team !== "FA").sort((a, b) => b.overall - a.overall);
console.log(`\nTop AI RFAs: ${targets.slice(0, 6).map((p) => `${p.name} (${p.team}, ${p.overall})`).join(", ")}`);
const room = currentCap(G()) - capUsedFor(team, pool(), G().assignments, team, G().deadCap);
console.log(`Your cap room: ${m(room)}`);
const t1 = targets.find((p) => marketAav(p.overall, p.age ?? 25, fa().year) * 1.3 < room)!;
const worth = marketAav(t1.overall, t1.age ?? 25, fa().year);
const low = G().tenderSheet(t1.id, { aav: worth * 0.8, years: 3 });
console.log(`  lowball to ${t1.name}: ${low.text}`);
check(!low.ok, "a lowball sheet is refused by the player");
const hi = G().tenderSheet(t1.id, { aav: worth * 1.3, years: 5 });
console.log(`  ${m(worth * 1.3)} x 5 to ${t1.name}: ${hi.text}`);
check(hi.ok, "a generous sheet is signed");
const again = G().tenderSheet(t1.id, { aav: worth * 1.3, years: 5 });
check(!again.ok, "no second sheet for the same player");
if (hi.ok && !hi.matched) {
  const picks = compensation(Math.round(worth * 1.3 / 25000) * 25000, 5, fa().year);
  check(byId(t1.id).team === team && picks.every((pk) => G().pickOwners[`${team}-${pk.year}-R${pk.round}`] === fa().rfaPool![t1.id].team), "he's yours and your picks went to his club");
}

// match rates over many sheets (pure engine)
{
  let n = 0, matched = 0;
  const { aiMatches } = await import("../src/engine/rfa.ts");
  for (const p of targets) for (const mult of [1.0, 1.15, 1.3, 1.5]) { n++; if (aiMatches(p, { aav: marketAav(p.overall, p.age ?? 25, fa().year) * mult, years: 5 }, fa().year, 50e6).match) matched++; }
  console.log(`\nAI match rate over ${n} hypothetical sheets (1.0x-1.5x market): ${Math.round((matched / n) * 100)}%`);
}

// how often AI clubs would come after an RFA: expected sheets per club per summer
{
  const all = pool().filter((p) => p.contract?.expiryStatus === "RFA" && p.team !== "FA");
  let hits = 0;
  for (let seed = 0; seed < 20; seed++) for (const p of all) if (aiSheetFor(p, 2027, 5e6, seed)) hits++;
  console.log(`AI offer sheets: about ${(hits / 20 / 32).toFixed(2)} per club per summer if every RFA on the books were qualified`);
}

// season start: undecided RFAs sign QOs, undecided UFAs leave
const pendingRfa = fa().yourExpiring.filter((id) => fa().rfa?.[id]?.qualified && !fa().rfa![id].done && !fa().rfa![id].filed && !fa().rfa![id].sheet);
const pendingUfa = fa().yourExpiring.filter((id) => !fa().rfa?.[id]);
// clear any remaining hearing so the season can start
for (const id of fa().yourExpiring) { const r = fa().rfa?.[id]; if (r?.filed && !r.done) { G().arbitrate(id, r.qo * 1.2, 1); if (fa().rfa![id].hearing?.canWalk) G().settleAward(id, true); } }
G().startNextSeason();
check(pendingRfa.every((id) => byId(id).team === team && byId(id).contract!.yearsRemaining === 1), `${pendingRfa.length} undecided qualified RFAs signed their QOs`);
check(pendingUfa.every((id) => byId(id)?.team !== team), `${pendingUfa.length} undecided UFAs left`);
console.log(fails ? `\n${fails} FAILED` : "\nall checks passed");
