/**
 * A brand-new game, as the app starts one: run the opening cap step and check
 * that no real roster is touched, every club fits under the cap (with the
 * opening-season allowance), and print a club's roster for eyeballing.
 *
 * Run:  node --import tsx scripts/fresh-start-check.ts [TRI]
 */
import { useGm, capUsedFor } from "../src/ui/store.ts";
import { allPlayers, TEAMS } from "../src/ui/league.ts";
import { capForYear, formatCap, OPENING_GRACE } from "../src/engine/contracts.ts";
import { splitRoster, aiAssignments } from "../src/engine/minors.ts";

const G = () => useGm.getState();
G().ensureCapCompliance();
const s = G();
console.log(`opening cap step: ${s.capReport?.released ?? 0} players released, ${Object.keys(s.rosters).length} roster changes`);
const players = allPlayers({ rosters: s.rosters, playerMods: s.playerMods, prospects: s.prospects, contracts: s.contracts, retired: s.retired });
const cap = capForYear(2026);
let over = 0;
for (const t of TEAMS) {
  const used = capUsedFor(t.tri, players, {}, null, {});
  if (used > cap + OPENING_GRACE) { over++; console.log(`  ${t.tri} over: ${formatCap(used)}`); }
}
console.log(`clubs over the cap even with the opening allowance: ${over}`);

const tri = process.argv[2] ?? "NYI";
const roster = players.filter((p) => p.team === tri);
const split = splitRoster(roster, aiAssignments(roster));
const line = (p: (typeof roster)[number]) => `  ${p.pos.padEnd(2)} ${p.name.padEnd(24)} ${String(p.overall).padStart(2)}  age ${p.age}  ${p.contract ? `${formatCap(p.contract.capHit)} x${p.contract.yearsRemaining} ${p.contract.expiryStatus}${p.contract.clause !== "none" ? " " + p.contract.clause : ""}` : ""}${p.injury ? `  [${p.injury}]` : ""}`;
const order = { C: 0, LW: 1, RW: 2, D: 3, G: 4 } as Record<string, number>;
const sort = (a: (typeof roster)[number], b: (typeof roster)[number]) => order[a.pos] - order[b.pos] || b.overall - a.overall;
console.log(`\n${tri}: ${roster.length} players, cap ${formatCap(capUsedFor(tri, players, {}, null, {}))}`);
console.log(" NHL roster:"); split.nhl.sort(sort).forEach((p) => console.log(line(p)));
console.log(" Minors:"); split.minors.sort(sort).forEach((p) => console.log(line(p)));
