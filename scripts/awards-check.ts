/**
 * Awards night, headlessly: plays a full season and runs the vote, printing
 * each trophy's top five (points, first-place votes), the All-Star and
 * All-Rookie teams, and checks rookie eligibility against known careers and
 * the contract premium for award winners.
 *
 * Run:  node --import tsx scripts/awards-check.ts
 */
const mem = new Map<string, string>();
(globalThis as { localStorage?: unknown }).localStorage = {
  getItem: (k: string) => mem.get(k) ?? null, setItem: (k: string, v: string) => void mem.set(k, v), removeItem: (k: string) => void mem.delete(k),
  clear: () => mem.clear(), key: () => null, length: 0,
};
const { useGm } = await import("../src/ui/store.ts");
const { getSeason, simWith } = await import("../src/ui/season/seasonSession.ts");
const { simRegularSeason } = await import("../src/engine/season/season.ts");
const { simPlayoffs } = await import("../src/engine/season/playoffs.ts");
const { computeAwards, computeConnSmythe, awardPremium, TROPHIES } = await import("../src/engine/season/awards.ts");
const { awardContext, isRookie } = await import("../src/ui/awardsOffice.ts");
const { allPlayers } = await import("../src/ui/league.ts");
const { ensurePreview } = await import("../src/ui/rankingsOffice.ts");

const G = () => useGm.getState();
let fails = 0;
const check = (ok: boolean, what: string) => { if (!ok) fails++; console.log(`  ${ok ? "ok  " : "FAIL"} ${what}`); };
G().setTeam("TOR");
ensurePreview();
const players = allPlayers({ rosters: {}, playerMods: {}, prospects: [], contracts: {}, retired: [] });
const named = (n: string) => players.find((p) => p.name === n)!;

console.log("Rookie eligibility for 2026-27:");
for (const [n, want] of [["Auston Matthews", false], ["Macklin Celebrini", false], ["Gavin McKenna", true], ["Matvei Michkov", false], ["Ivan Demidov", false]] as const) {
  const p = named(n);
  if (!p) { console.log(`  (${n} not in the league)`); continue; }
  check(isRookie(p, 2026, {}) === want, `${n}: ${want ? "rookie" : "not a rookie"}`);
}

const season = getSeason(G().seasonEpoch, G().seasonYear);
simWith((s) => simRegularSeason(s));
simWith((s) => simPlayoffs(s));
const t0 = Date.now();
const ctx = awardContext(season);
const a = { ...computeAwards(season.playerStats, season.records, ctx), connSmythe: computeConnSmythe(season.playoffStats ?? {}, season.playoffs?.champion ?? null) };
console.log(`\n${season.year}-${(season.year + 1) % 100} awards (voted in ${Date.now() - t0} ms)`);
for (const t of TROPHIES) {
  const lines = a.ballots?.[t.key] ?? [];
  console.log(`\n${t.name} (${t.what})`);
  for (const l of lines.slice(0, 5)) console.log(`  ${String(l.points).padStart(5)} ${String(l.first).padStart(4)}  ${l.name} ${l.team} ${l.pos} | ${l.detail}`);
}
console.log(`\nConn Smythe: ${a.connSmythe?.name} (${a.connSmythe?.team}) ${a.connSmythe?.detail}`);
console.log("\nAll-Stars:");
a.allStars!.first.forEach((s, i) => console.log(`  ${s.slot.padEnd(3)} ${s.name} (${s.team})  |  ${a.allStars!.second[i]?.name} (${a.allStars!.second[i]?.team})`));
console.log("All-Rookie: " + a.allStars!.rookies.map((s) => `${s.slot} ${s.name} (${s.team})`).join(", "));

check(TROPHIES.every((t) => (a.ballots?.[t.key]?.length ?? 0) >= 3), "every trophy has at least three names on the ballot");
check((a.ballots?.calder ?? []).every((l) => ctx.rookie!(l.id)), "every Calder vote-getter is a rookie");
check((a.ballots?.selke ?? []).every((l) => ["C", "LW", "RW"].includes(l.pos)), "Selke votes go to forwards");
check((a.ballots?.norris ?? []).every((l) => l.pos === "D"), "Norris votes go to defencemen");
check(a.allStars!.first.length === 6 && a.allStars!.second.length === 6, "two full All-Star teams");
check(a.allStars!.rookies.length === 6, "a full All-Rookie team");
const again = computeAwards(season.playerStats, season.records, ctx);
check(JSON.stringify(again.ballots) === JSON.stringify(a.ballots), "the vote is repeatable");
const hart = a.hart!;
const prem = awardPremium([{ year: season.year, awards: a }], hart.playerId, season.year + 1);
console.log(`\nHart winner ${hart.name} asks ${Math.round((prem.mult - 1) * 100)}% more next summer (${prem.why.join(", ")})`);
check(prem.mult > 1.05 && prem.mult <= 1.12, "award winners ask for a premium, capped at 12%");
console.log(fails ? `\n${fails} FAILED` : "\nall checks passed");
