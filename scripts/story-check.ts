/**
 * Rivalries and storylines, headlessly: plays a season for one club and
 * reports how the big rivalries' heat moved, whether heated games run
 * chippier and how they're billed, then checks the summer cool-off. (The
 * league's storylines are checked by news-check.ts.)
 *
 * Run:  node --import tsx scripts/story-check.ts [TEAM]
 */
const mem = new Map<string, string>();
(globalThis as { localStorage?: unknown }).localStorage = {
  getItem: (k: string) => mem.get(k) ?? null, setItem: (k: string, v: string) => void mem.set(k, v), removeItem: (k: string) => void mem.delete(k),
  clear: () => mem.clear(), key: () => null, length: 0,
};
const { useGm } = await import("../src/ui/store.ts");
const { getSeason, simWith } = await import("../src/ui/season/seasonSession.ts");
const { simDay } = await import("../src/engine/season/season.ts");
const { simPlayoffs } = await import("../src/engine/season/playoffs.ts");
const { heatOf, baseHeat, pairKey, RIVALRIES, FRESH_RIVALRY } = await import("../src/engine/rivalry.ts");
const leagueData = (await import("../src/data/generated/league.json")).default as { teams: { tri: string }[] };

const G = () => useGm.getState();
const team = process.argv[2] ?? "PIT";
let fails = 0;
const check = (ok: boolean, what: string) => { if (!ok) fails++; console.log(`  ${ok ? "ok  " : "FAIL"} ${what}`); };

G().setTeam(team);
const season = getSeason(G().seasonEpoch, G().seasonYear);
// day by day for a few weeks (point streaks and revenge games are told as they happen), then the rest
for (let i = 0; i < 25 && season.phase === "regular"; i++) simWith((s) => simDay(s));
simWith((s) => { while (s.phase === "regular") simDay(s); });
simWith((s) => simPlayoffs(s));

const st = G().rivalry;
console.log(`${team}: rivalry heat after the season (start -> now)`);
for (const [a, b, name] of RIVALRIES.slice(0, 12)) console.log(`  ${name.padEnd(34)} ${String(baseHeat(a, b)).padStart(3)} -> ${heatOf(st, a, b).toFixed(0)}`);
check(RIVALRIES.every(([a, b]) => heatOf(st, a, b) >= baseHeat(a, b)), "every rivalry heated up over the season");
check(Object.values(st.h2h).some((r) => Object.keys(r).some((k) => k.startsWith("po:"))), "playoff series are on the head-to-head record");
const built = Object.entries(st.heat).filter(([k, h]) => { const [a, b] = k.split("-"); return baseHeat(a, b) === 0 && h >= 20; }).sort((a, b) => b[1] - a[1]).slice(0, 3);
console.log(`  hottest new rivalries: ${built.map(([k, h]) => `${k} ${h.toFixed(0)}`).join(", ") || "none"}`);

// chippier games: penalties per game in heated pairs vs the rest (your games' box scores)
let hot = 0, hotN = 0, cool = 0, coolN = 0;
for (const b of Object.values(season.boxes)) {
  const pim = b.h.pim + b.a.pim;
  if (heatOf(FRESH_RIVALRY, b.h.t, b.a.t) >= 70) { hot += pim; hotN++; } else { cool += pim; coolN++; }
}
console.log(`  PIM per game: heated rivalry games ${(hot / Math.max(1, hotN)).toFixed(1)} (${hotN} games), others ${(cool / Math.max(1, coolN)).toFixed(1)} (${coolN})`);

const rivalryGames = G().headlines.filter((h) => h.source === "game" && h.text.includes(": ")).slice(0, 3);
console.log(`  rivalry billing: ${rivalryGames.map((h) => h.text).join(" | ")}`);

// the summer cool-off
const before = heatOf(G().rivalry, "PIT", "PHI");
G().enterOffseason(leagueData.teams.map((t) => t.tri));
G().draftSimRest(); G().openFreeAgency(); G().startNextSeason();
const after = heatOf(G().rivalry, "PIT", "PHI");
console.log(`\nBattle of Pennsylvania over the summer: ${before.toFixed(1)} -> ${after.toFixed(1)} (starts at ${baseHeat("PIT", "PHI")})`);
check(after < before && after >= baseHeat("PIT", "PHI"), "rivalries cool toward where they started");
check(pairKey("PHI", "PIT") === pairKey("PIT", "PHI"), "pairs are order-free");
console.log(fails ? `\n${fails} FAILED` : "\nall checks passed");
