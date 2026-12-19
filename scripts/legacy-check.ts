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
console.log(fails ? `\n${fails} FAILED` : "\nall checks passed");
