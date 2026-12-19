/**
 * Legacies, headlessly: runs eight offseasons back to back (no games, so only
 * real careers count) and reports who retired, which clubs raised whose
 * numbers, and each Hall of Fame class, checking the rules along the way.
 *
 * Run:  node --import tsx scripts/legacy-check.ts
 */
const mem = new Map<string, string>();
(globalThis as { localStorage?: unknown }).localStorage = {
  getItem: (k: string) => mem.get(k) ?? null, setItem: (k: string, v: string) => void mem.set(k, v), removeItem: (k: string) => void mem.delete(k),
  clear: () => mem.clear(), key: () => null, length: 0,
};
const { useGm } = await import("../src/ui/store.ts");
const { playerById } = await import("../src/ui/league.ts");
const { legacyOf, realRetired } = await import("../src/ui/legacyOffice.ts");
const { HOF_WAIT, HOF_CLASS_MAX } = await import("../src/engine/legacy.ts");
const leagueData = (await import("../src/data/generated/league.json")).default as { teams: { tri: string }[] };

const G = () => useGm.getState();
let fails = 0;
const check = (ok: boolean, what: string) => { if (!ok) fails++; console.log(`  ${ok ? "ok  " : "FAIL"} ${what}`); };
console.log(`Real retired numbers: PIT ${realRetired("PIT").map((r) => `#${r.number} ${r.name}`).join(", ")}; LAK upcoming ${realRetired("LAK").filter((r) => r.upcoming).map((r) => `#${r.number} ${r.name}`).join(", ")}`);

G().setTeam("PIT");
const order = leagueData.teams.map((t) => t.tri);
for (let i = 0; i < 8; i++) {
  const before = new Set(G().retired);
  const hallBefore = G().hall.length, numBefore = G().numbers.length;
  G().enterOffseason(order);
  const year = G().draft!.year;
  const gone = G().retired.filter((id) => !before.has(id)).map((id) => ({ id, p: playerById(id) ?? G().prospects.find((x) => x.id === id) }))
    .filter((x) => x.p).map((x) => ({ ...x, score: legacyOf(x.id, x.p!.pos, G().careers, G().history).score })).sort((a, b) => b.score - a.score);
  console.log(`\nSummer ${year}: ${gone.length} retired; notable: ${gone.filter((x) => x.score >= 70).map((x) => `${x.p!.name} (${x.score.toFixed(0)})`).join(", ") || "none"}`);
  for (const n of G().numbers.slice(numBefore)) console.log(`  number: ${n.tri} retires #${n.number} ${n.name}`);
  const cls = G().hall.slice(hallBefore);
  if (cls.length) console.log(`  Hall of Fame class of ${year}: ${cls.map((m) => `${m.name}${m.firstBallot ? " (first ballot)" : ""} [${m.score.toFixed(0)}; ${m.trophies || "no trophies"}]`).join("; ")}`);
  check(cls.length <= HOF_CLASS_MAX, `class of ${year} has at most ${HOF_CLASS_MAX}`);
  check(cls.every((m) => m.retiredYear + HOF_WAIT <= year), "everyone inducted waited three years");
  G().draftSimRest();
  G().openFreeAgency();
  G().startNextSeason();
}
const ids = G().hall.map((h) => h.id);
check(new Set(ids).size === ids.length, "nobody is inducted twice");
const keys = G().numbers.map((n) => `${n.tri}-${n.playerId}`);
check(new Set(keys).size === keys.length, "no club retires the same player's number twice");
check(G().numbers.every((n) => !realRetired(n.tri).some((r) => r.name === n.name)), "no club re-retires a number already in its real rafters");
check(realRetired("DET").some((r) => r.number === 4 && /Kelly/.test(r.name)) && realRetired("TOR").some((r) => r.number === 4 && /Kelly/.test(r.name)), "Red Kelly's 4 hangs in Detroit and Toronto (beta review B-46)");
{
  // real players who retired just before the game began are on the ballot (beta review B-49)
  const { REAL_RETIREES } = await import("../src/ui/legacyOffice.ts");
  const { hofScore: score0, careerTotals: totals0, hofClass } = await import("../src/engine/legacy.ts");
  const L = (await import("../src/data/generated/legacy.json")).default as any;
  const cands = REAL_RETIREES.map((r) => ({ id: r.id, name: r.name, pos: r.pos, retiredYear: r.year, score: score0(totals0(L.players[r.id], [], { aw: {}, cups: 0, allStars: 0 }, r.pos === "G"), r.pos) }));
  console.log("  real retirees: " + cands.map((c) => `${c.name} ${c.retiredYear} (${c.score.toFixed(0)})`).join(", "));
  const fleury = cands.find((c) => /Fleury/.test(c.name));
  check(cands.length >= 10 && !!fleury && fleury.score >= 95, "recent real retirees are seeded, Fleury's case a first-ballot lock");
  check(cands.some((c) => c.retiredYear + HOF_WAIT === 2027 && c.score >= 72), "the class of 2027 has a real candidate with a case (Pavelski)");
  check(hofClass(2027, cands).every((c) => c.retiredYear + HOF_WAIT <= 2027), "nobody is inducted before his waiting period is up (Fleury, retired 2025, waits for 2028)");
}
console.log(fails ? `\n${fails} FAILED` : "\nall checks passed");
