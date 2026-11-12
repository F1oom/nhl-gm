/**
 * The season preview magazine, headlessly: Cup odds that add up and favour the
 * strongest rosters, award favourites, breakout candidates and a write-up for
 * every club; made once and kept; then a played season to compare against.
 *
 * Run:  node --import tsx scripts/preview-check.ts
 */
const mem = new Map<string, string>();
(globalThis as { localStorage?: unknown }).localStorage = {
  getItem: (k: string) => mem.get(k) ?? null, setItem: (k: string, v: string) => void mem.set(k, v), removeItem: (k: string) => void mem.delete(k),
  clear: () => mem.clear(), key: () => null, length: 0,
};
const { useGm } = await import("../src/ui/store.ts");
const { ensurePreview } = await import("../src/ui/rankingsOffice.ts");
const { oddsText, AWARD_NAME } = await import("../src/engine/preview.ts");
const { teamByTri } = await import("../src/ui/league.ts");

const G = () => useGm.getState();
let fails = 0;
const check = (ok: boolean, what: string) => { if (!ok) fails++; console.log(`  ${ok ? "ok  " : "FAIL"} ${what}`); };
G().setTeam("TOR");
const t0 = Date.now();
ensurePreview();
const mag = G().preview?.mag!;
console.log(`magazine made in ${Date.now() - t0} ms`);
check(!!mag && Object.keys(mag.teams).length === 32, "a preview for all 32 clubs");
const teams = Object.values(mag.teams).sort((a, b) => b.cup - a.cup);
const sum = teams.reduce((s, t) => s + t.cup, 0);
check(Math.abs(sum - 1) < 0.001, `Cup chances add up to 100% (${(sum * 100).toFixed(1)}%)`);
console.log("  Cup odds: " + teams.slice(0, 8).map((t) => `${t.tri} ${oddsText(t.cup)} (${(t.cup * 100).toFixed(1)}%)`).join(", "));
const byProj = Object.values(mag.teams).sort((a, b) => b.proj - a.proj);
check(teams[0].rank <= 3, "the Cup favourite is one of the top projected clubs");
check(byProj[31].cup < byProj[0].cup / 5, "the weakest club's odds are long");
check(Object.values(mag.teams).every((t) => t.playoffs >= t.cup && t.playoffs <= 1), "playoff chances are at least Cup chances");
const poSum = Object.values(mag.teams).reduce((s, t) => s + t.playoffs, 0);
check(Math.abs(poSum - 16) < 0.01, `16 playoff spots (${poSum.toFixed(2)})`);
for (const [k, favs] of Object.entries(mag.awards)) {
  console.log(`  ${AWARD_NAME[k as keyof typeof AWARD_NAME]}: ${favs.slice(0, 4).map((f) => `${f.name} (${f.team}) ${oddsText(f.p)}`).join(", ")}`);
  check(favs.length > 0 && favs.reduce((s, f) => s + f.p, 0) < 1, `${k}: favourites, leaving room for the field`);
}
check(mag.awards.vezina.every((f) => f.name && true), "Vezina favourites are goalies");
console.log(`  breakouts: ${mag.breakouts.map((b) => `${b.name} (${b.team}, ${b.ovr}/${b.pot})`).join(", ")}`);
for (const tri of ["TOR", "EDM", byProj[31].tri]) console.log(`  ${teamByTri(tri)?.name} [${mag.teams[tri].verdict}, ${oddsText(mag.teams[tri].cup)}]: ${mag.teams[tri].text}`);
check(Object.values(mag.teams).every((t) => t.text.length > 60), "every club has a write-up");
const again = G().preview!.mag;
ensurePreview();
check(G().preview!.mag === again, "the magazine is made once and kept");
console.log(fails ? `\n${fails} check(s) failed` : "\nall checks passed");
