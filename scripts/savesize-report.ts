/** How big a career's save grows, season by season, and what it's made of. Run: node --import tsx scripts/savesize-report.ts [seasons=30] */
const mem = new Map<string, string>();
(globalThis as { localStorage?: unknown }).localStorage = {
  getItem: (k: string) => mem.get(k) ?? null, setItem: (k: string, v: string) => void mem.set(k, v), removeItem: (k: string) => void mem.delete(k),
  clear: () => mem.clear(), key: () => null, length: 0,
};
const N = Number(process.argv[2] ?? 30);
const { useGm } = await import("../src/ui/store.ts");
const { getSeason, simWith, saveSeason } = await import("../src/ui/season/seasonSession.ts");
const { simRegularSeason } = await import("../src/engine/season/season.ts");
const { simPlayoffs } = await import("../src/engine/season/playoffs.ts");
const { startOffseason } = await import("../src/ui/reviewOffice.ts");
const G = () => useGm.getState();
G().setTeam("WPG");
const kb = (s: string | undefined) => Math.round((s?.length ?? 0) / 1024);
const report = (label: string) => {
  saveSeason();
  const keys = [...mem.entries()].map(([k, v]) => `${k.replace("nhl-gm-", "")} ${kb(v)}`).join(", ");
  const total = [...mem.values()].reduce((a, v) => a + v.length, 0);
  const main = JSON.parse(mem.get("nhl-gm-v1") ?? "{}").state ?? {};
  const slices = Object.entries(main).map(([k, v]) => [k, JSON.stringify(v)?.length ?? 0] as const).sort((a, b) => b[1] - a[1]).slice(0, 10);
  console.log(`${label}: total ${Math.round(total / 1024)} KB [${keys}]\n   biggest: ${slices.map(([k, n]) => `${k} ${Math.round(n / 1024)}`).join(", ")}`);
};
for (let i = 0; i < N; i++) {
  const t0 = Date.now();
  const season = getSeason(G().seasonEpoch, G().seasonYear);
  simWith((s) => simRegularSeason(s));
  simWith((s) => simPlayoffs(s));
  report(`${season.year} after the Cup`);
  startOffseason(season);
  G().draftSimRest();
  G().openFreeAgency();
  G().startNextSeason();
  G().ensureCapCompliance();
  if (G().owner.fired) { console.log("fired; re-hired for the test"); useGm.setState({ owner: { ...G().owner, fired: undefined, trust: 60 } as never }); }
  console.log(`   (${((Date.now() - t0) / 1000).toFixed(0)} s)`);
}
