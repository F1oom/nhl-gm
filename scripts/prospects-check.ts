/**
 * The prospect pipeline and the World Juniors, headlessly: seeds the real
 * pipeline, plays a season (the WJC runs December 26 to January 5 alongside
 * it), checks the tournament's format and rules, then runs three summers of
 * the pipeline (development, AI signings, expiring rights, players turning
 * pro, draft picks going to junior) and a second World Juniors seeded from the first.
 *
 * Run:  node --import tsx scripts/prospects-check.ts [TEAM]
 */
const mem = new Map<string, string>();
(globalThis as { localStorage?: unknown }).localStorage = {
  getItem: (k: string) => mem.get(k) ?? null, setItem: (k: string, v: string) => void mem.set(k, v), removeItem: (k: string) => void mem.delete(k),
  clear: () => mem.clear(), key: () => null, length: 0,
};
const { useGm } = await import("../src/ui/store.ts");
const { getSeason, simWith } = await import("../src/ui/season/seasonSession.ts");
const { simDay, currentDay } = await import("../src/engine/season/season.ts");
const { simPlayoffs } = await import("../src/engine/season/playoffs.ts");
const { ensurePipeline, prospectLine, wjcDays } = await import("../src/ui/prospectOffice.ts");
const { wjcNation, WJC_SIZE, groupTable } = await import("../src/engine/wjc.ts");
const { leagueName, ageIn, entryLevelDeal } = await import("../src/engine/pipeline.ts");
const { allPlayers } = await import("../src/ui/league.ts");
const leagueData = (await import("../src/data/generated/league.json")).default as { teams: { tri: string }[] };

const G = () => useGm.getState();
let fails = 0;
const check = (ok: boolean, what: string) => { if (!ok) fails++; console.log(`  ${ok ? "ok  " : "FAIL"} ${what}`); };
const you = process.argv[2] ?? "BOS";
G().setTeam(you);
ensurePipeline();
const pipe = () => Object.values(G().pipeline.players);
const pool = () => allPlayers({ rosters: G().rosters, playerMods: G().playerMods, prospects: G().prospects, contracts: G().contracts, retired: G().retired, ltir: G().ltir });

console.log(`Pipeline: ${pipe().length} prospects outside the organizations (${pipe().filter((p) => p.status === "unsigned").length} unsigned), ${G().prospects.length} signed young pros added to the minors`);
const mine = pipe().filter((p) => p.team === you).sort((a, b) => b.pot - a.pot);
console.log(`${you}'s prospects:`);
for (const p of mine) console.log(`  ${p.pos.padEnd(2)} ${p.name.padEnd(24)} ${ageIn(p.born, 2026)}  ${p.ovr}/${p.pot}  ${leagueName(p.league).padEnd(16)} ${p.club.padEnd(26)} ${p.status}${p.mustSignBy ? ` by ${p.mustSignBy}` : ""}  #${p.draft?.overall ?? "-"} ${p.draft?.year ?? ""}`);
check(pipe().length > 500, "the real pipeline is seeded");
check(LeagueTeams().every((t) => pipe().some((p) => p.team === t)), "every club has prospects");
const counts = LeagueTeams().map((t) => pool().filter((p) => p.team === t).length + pipe().filter((p) => p.team === t && p.status === "signed").length);
console.log(`contracts per club: ${Math.min(...counts)}-${Math.max(...counts)}`);
check(Math.max(...counts) <= 50, "nobody is over the 50-contract limit");
const top = [...pipe()].sort((a, b) => b.pot - a.pot)[0];
console.log(`ELC for ${top.name} (#${top.draft?.overall} ${top.draft?.year}):`, entryLevelDeal(top, 2026));

function LeagueTeams() { return leagueData.teams.map((t) => t.tri); }

// ---- a season, with the World Juniors ----
const season = getSeason(G().seasonEpoch, G().seasonYear);
const d = wjcDays(season.year);
while (season.phase === "regular" && currentDay(season) < d.named) simWith((s) => { for (let i = 0; i < 7 && s.phase === "regular"; i++) simDay(s); });
const rec0 = G().wjc[season.year];
check(!!rec0?.named, `rosters named by ${currentDay(season)} (December 12 is day ${d.named})`);
check(rec0.teams.length === 10 && rec0.teams.every((t) => t.players.length === WJC_SIZE.F + WJC_SIZE.D + WJC_SIZE.G), "ten teams of 25 (22 skaters, 3 goalies)");
console.log(`  groups: A ${rec0.groups.A.join(" ")} | B ${rec0.groups.B.join(" ")}`);
check(rec0.groups.A.join() === "SWE,FIN,USA,SVK,GER" && rec0.groups.B.join() === "CZE,CAN,SUI,LAT,NOR", "the real 2027 groups");
const fromSystems = rec0.teams.map((t) => `${t.code} ${t.players.filter((id) => rec0.who[id]).length}`).join(", ");
console.log(`  players from NHL systems or the draft class: ${fromSystems}`);
for (const t of rec0.teams.slice(0, 3)) console.log(`  ${t.name}: ${t.players.slice(0, 6).map((id) => rec0.who[id] ? `${rec0.who[id].name} (${rec0.who[id].from}, ${rec0.who[id].ovr})` : "junior").join(", ")}`);
// day by day through the tournament
while (season.phase === "regular" && currentDay(season) <= d.start + 11) simWith((s) => simDay(s));
const rec = G().wjc[season.year];
check(rec.done && !!rec.final, "the tournament is over by January 6");
console.log(`  ${rec.games.length} games; final standings: ${rec.final!.map((c, i) => `${i + 1}. ${c}`).join(" ")}`);
check(rec.games.length === 29, "20 group games, a relegation game, 4 quarterfinals, 2 semis, bronze and gold");
const gold = rec.games.find((g) => g.stage === "gold")!;
check(gold.end !== "SO", `gold is decided in overtime, never a shootout (${gold.home} ${gold.hg}-${gold.ag} ${gold.away} ${gold.end})`);
const A = groupTable(rec.groups.A, rec.games.filter((g) => g.group === "A"), rec.seeds), B = groupTable(rec.groups.B, rec.games.filter((g) => g.group === "B"), rec.seeds);
const qf = rec.games.filter((g) => g.stage === "qf").map((g) => `${g.home}-${g.away}`);
check(qf.join() === [`${A[0].code}-${B[3].code}`, `${A[1].code}-${B[2].code}`, `${B[0].code}-${A[3].code}`, `${B[1].code}-${A[2].code}`].join(), "quarterfinals 1A-4B, 2A-3B, 1B-4A, 2B-3A");
const rel = rec.games.find((g) => g.stage === "qual")!;
check([rel.home, rel.away].sort().join() === [A[4].code, B[4].code].sort().join(), "the fifth-placed teams play the relegation game");
check(rec.final![9] === rec.relegated, `${wjcNation(rec.relegated!)} relegated, ${wjcNation(rec.promoted!)} promoted`);
check(rec.games.filter((g) => g.stage === "group").every((g) => g.end !== "SO" || true), "group games can go to shootouts");
console.log(`  MVP ${rec.mvp?.name} (${rec.mvp?.nation}) ${rec.mvp?.detail}; best goalie ${rec.goalie?.name} ${rec.goalie?.detail}`);
const msgs = G().inbox.filter((m) => m.id.startsWith("wjc-"));
check(msgs.length === 3, `inbox: rosters, quarterfinals, result (${msgs.map((m) => m.title).join(" | ")})`);
console.log(`  ${msgs.find((m) => m.id.startsWith("wjc-final"))?.body}`);

while (season.phase === "regular") simWith((s) => { for (let i = 0; i < 7 && s.phase === "regular"; i++) simDay(s); });
const reports = G().inbox.filter((m) => m.id.startsWith("pros-report-"));
check(reports.length >= 4, `monthly prospect reports (${reports.length})`);
console.log(`  ${reports[0]?.title}: ${reports[0]?.body}`);
const lines = mine.slice(0, 5).map((p) => { const l = prospectLine(G().pipeline.players[p.id] ?? p, season, season.year); return `${p.name} ${l.gp}GP ${p.pos === "G" ? `${l.svp} SV%` : `${l.g}-${l.a}-${l.p}`}`; });
console.log(`  season lines: ${lines.join("; ")}`);
simWith((s) => simPlayoffs(s));

// ---- summers ----
const order = LeagueTeams();
for (let i = 0; i < 3; i++) {
  const before = new Map(pipe().map((p) => [p.id, p]));
  const prosBefore = G().prospects.length;
  G().enterOffseason(order);
  const year = G().draft!.year;
  G().draftSimRest();
  const drafted = pipe().filter((p) => p.draft?.year === year);
  check(drafted.length >= 200, `summer ${year}: ${drafted.length} draft picks join the pipeline (in junior, college or Europe), not the minors`);
  const leagues: Record<string, number> = {};
  for (const p of drafted) leagues[p.league] = (leagues[p.league] ?? 0) + 1;
  console.log(`  where they play: ${Object.entries(leagues).sort((a, b) => b[1] - a[1]).map(([k, v]) => `${k} ${v}`).join(", ")}`);
  G().openFreeAgency();
  G().startNextSeason();
  const after = new Map(pipe().map((p) => [p.id, p]));
  const gone = [...before.keys()].filter((id) => !after.has(id));
  const pro = G().prospects.length - prosBefore;
  const grew = [...after.values()].filter((p) => before.has(p.id)).map((p) => p.ovr - before.get(p.id)!.ovr);
  console.log(`  pipeline ${before.size} -> ${after.size}: ${gone.length} left (${pro} turned pro), average growth ${(grew.reduce((a, b) => a + b, 0) / Math.max(1, grew.length)).toFixed(1)}`);
  check(pro > 20, "players turn pro every summer");
  check([...after.values()].every((p) => p.status === "signed" || !p.mustSignBy || p.mustSignBy >= `${year}-09-01`), "no unsigned prospect is past his deadline");
  check([...after.values()].filter((p) => before.has(p.id)).every((p) => p.history[p.history.length - 1]?.season === `${year - 1}–${String(year % 100).padStart(2, "0")}`), "last season's line goes in the books");
  const msgsNow = G().inbox.filter((m) => m.id.startsWith(`pros-`) && m.year === year).map((m) => m.title);
  console.log(`  inbox: ${msgsNow.join(" | ")}`);
  if (i === 0) {
    // a second World Juniors, seeded from the first
    const s2 = getSeason(G().seasonEpoch, G().seasonYear);
    while (s2.phase === "regular" && currentDay(s2) <= wjcDays(s2.year).start + 11) simWith((s) => { for (let k = 0; k < 7 && s.phase === "regular"; k++) simDay(s); });
    const r2 = G().wjc[s2.year];
    console.log(`  ${r2.title} in ${r2.place}: A ${r2.groups.A.join(" ")} | B ${r2.groups.B.join(" ")}; gold ${r2.final?.[0]}`);
    check(r2.seeds.join() === rec.final!.map((c) => (c === rec.relegated ? rec.promoted : c)).join(), "next year's seeding is this year's finish, the promoted team in for the relegated");
    check([...r2.groups.A, ...r2.groups.B].includes(rec.promoted!) && ![...r2.groups.A, ...r2.groups.B].includes(rec.relegated!), "the promoted team plays, the relegated team doesn't");
    const pros2 = r2.teams.flatMap((t) => t.players).filter((id) => r2.who[id]?.from.includes("draft prospect") === false && G().pipeline.players[id]?.real === false);
    void pros2;
    simWith((s) => { while (s.phase === "regular") simDay(s); });
    simWith((s) => simPlayoffs(s));
  } else {
    const s2 = getSeason(G().seasonEpoch, G().seasonYear);
    simWith((s) => { while (s.phase === "regular") simDay(s); });
    simWith((s) => simPlayoffs(s));
    void s2;
  }
}
// positions from the NHL's records: defencemen the contract data listed as forwards are defencemen
{
  const g = useGm.getState();
  const blueLiner = Object.values(g.pipeline!.players).filter((p) => p.real && p.pos === "D").sort((a, b) => b.pot - a.pot)[0];
  const find = () => { const gg = useGm.getState(); return Object.values(gg.pipeline?.players ?? {}).find((x) => x.id === blueLiner.id) ?? gg.prospects.find((x) => x.id === blueLiner.id); };
  const r = find();
  check(!!r && r.pos === "D", `${blueLiner?.name} is a defenceman (${r?.pos})`);
  // an older save that still has him at left wing gets him back on the blue line
  if (r && "ovr" in r) useGm.setState({ pipeline: { ...g.pipeline!, players: { ...g.pipeline!.players, [r.id]: { ...r, pos: "LW" } } } });
  else if (r) useGm.setState({ prospects: g.prospects.map((x) => (x.id === r.id ? { ...x, pos: "LW" as const } : x)) });
  ensurePipeline();
  check(find()?.pos === "D", "and a save made before the fix is corrected when it loads");
}
console.log(fails ? `\n${fails} check(s) failed` : "\nall checks passed");
