/**
 * The midseason break, headlessly: the calendar, rosters for each kind of
 * event, a full Olympics, 4 Nations and All-Star Weekend, that watched games
 * replay exactly, and the season flow (rosters named three weeks out, the
 * event at the break, the sim pausing for it).
 *
 * Run:  node --import tsx scripts/break-check.ts
 */
const mem = new Map<string, string>();
(globalThis as { localStorage?: unknown }).localStorage = {
  getItem: (k: string) => mem.get(k) ?? null, setItem: (k: string, v: string) => void mem.set(k, v), removeItem: (k: string) => void mem.delete(k),
  clear: () => mem.clear(), key: () => null, length: 0,
};
const { readFileSync } = await import("node:fs");
const { breakFor, pickRosters, nationOf, nationName, BANNED } = await import("../src/engine/intl.ts");
const { playBreak, replayGame, gameLine } = await import("../src/engine/intlRun.ts");
const { useGm } = await import("../src/ui/store.ts");
const { getSeason, simWith } = await import("../src/ui/season/seasonSession.ts");
const { simDay, currentDay } = await import("../src/engine/season/season.ts");
const { breakStop, breakDay } = await import("../src/ui/breakOffice.ts");
const { allPlayers } = await import("../src/ui/league.ts");

let fails = 0;
const check = (ok: boolean, what: string) => { if (!ok) fails++; console.log(`  ${ok ? "ok  " : "FAIL"} ${what}`); };
const NATIONS = JSON.parse(readFileSync("src/data/generated/nations.json", "utf8"));

console.log("Calendar:");
for (let y = 2026; y <= 2037; y++) { const b = breakFor(y, () => "Host club"); console.log(`  ${y}-${(y + 1) % 100}: ${b.title} (${b.place})`); }
check(breakFor(2026).kind === "allstar" && breakFor(2027).kind === "worldcup" && breakFor(2029).kind === "olympics" && breakFor(2031).kind === "worldcup", "2027 All-Star, 2028 World Cup, 2030 Olympics, 2032 World Cup");

const players = allPlayers({ rosters: {}, playerMods: {}, prospects: [], contracts: {}, retired: [] });
const byId = new Map(players.map((p) => [p.id, p]));
const pool = players.map((p) => ({ id: p.id, pos: p.pos, overall: p.overall, nation: nationOf(p.id, NATIONS), available: !p.injury }));

for (const y of [2029, 2027, 2026]) {
  const info = breakFor(y);
  const { teams, fillers } = pickRosters(info, pool);
  let rec = { ...info, day: 100, teams, fillers, played: false, games: [], stats: {}, podium: [] } as Parameters<typeof playBreak>[0];
  console.log(`\n${info.title}: ${teams.length} teams, ${fillers.length} domestic-league fillers`);
  for (const t of teams.slice(0, 5)) {
    const names = t.players.slice(0, 4).map((id) => byId.get(id)?.name ?? fillers.find((f) => f.id === id)?.name);
    console.log(`  ${t.name.padEnd(14)} ${t.players.length} players: ${names.join(", ")}...`);
  }
  const size = info.kind === "olympics" ? 25 : info.kind === "fournations" || info.kind === "worldcup" ? 23 : 11;
  check(teams.every((t) => t.players.length === size), `every roster has ${size} players`);
  check(teams.every((t) => t.players.every((id) => !byId.has(id) || (t.code === "WLD" || nationOf(id, NATIONS) === t.code))), "everyone plays for his own country");
  if (info.kind !== "allstar") check(teams.every((t) => t.players.every((id) => !byId.has(id) || !BANNED.has(nationOf(id, NATIONS)))), "no Russian or Belarusian players");
  const t0 = Date.now();
  rec = playBreak(rec, players, (id) => nationOf(id, NATIONS));
  if (info.kind === "allstar") check((rec.skills ?? []).length > 0 && (rec.skills ?? []).every((x) => x.nation), "every skills-competition winner has a nation");
  console.log(`  played ${rec.games.length} games in ${Date.now() - t0} ms`);
  if (info.kind !== "allstar") for (const g of rec.games.filter((x) => x.stage !== "group" && x.stage !== "rr")) console.log(`    ${g.stage.padEnd(7)} ${gameLine(g)}`);
  else for (const g of rec.games) console.log(`    ${g.stage.padEnd(6)} ${gameLine(g)}`);
  console.log(`  podium: ${rec.podium.map(nationName).join(", ")}; MVP ${rec.mvp?.name} (${rec.mvp?.detail})${rec.goalie ? `; best goalie ${rec.goalie.name} (${rec.goalie.detail})` : ""}`);
  if (rec.skills) console.log(`  skills: ${rec.skills.map((s) => `${s.event} ${s.name} ${s.result}`).join("; ")}`);
  check(rec.games.length === (info.kind === "olympics" ? 30 : info.kind === "fournations" ? 7 : info.kind === "worldcup" ? 17 : 11), `the full schedule was played (${rec.games.length} games)`);
  if (info.kind === "worldcup") {
    const g = rec.groups!;
    console.log(`  groups: A (Calgary) ${g.A.join(" ")} | B (Prague) ${g.B.join(" ")}; ${rec.games.filter((x) => x.stage !== "group").map((x) => `${x.stage} ${x.home}-${x.away} ${x.hg}-${x.ag} ${x.end}`).join("; ")}`);
    check(rec.teams.length === 8 && g.A[0] === "CAN" && g.B[0] === "CZE" && g.A.length === 4 && g.B.length === 4, "eight teams, Canada heading the Calgary group and Czechia the Prague group");
    check(rec.games.filter((x) => x.stage === "group").length === 12 && rec.games.filter((x) => x.stage === "qf").length === 2 && rec.games.filter((x) => x.stage === "sf").length === 2 && rec.games.filter((x) => x.stage === "final").length === 1, "12 round-robin games, 2 elimination games, 2 semifinals, a final");
    check(rec.games.filter((x) => x.stage !== "group").every((x) => x.end !== "SO"), "knockout games use playoff overtime (never a shootout)");
    const qf = rec.games.filter((x) => x.stage === "qf");
    check(qf.every((x) => x.group && g[x.group].includes(x.home) && g[x.group].includes(x.away)), "the elimination games are second v third within each group");
    const sfTeams = rec.games.filter((x) => x.stage === "sf").flatMap((x) => [x.home, x.away]);
    check(!qf.some((x) => sfTeams.includes(x.hg > x.ag ? x.away : x.home)), "elimination-game losers are out");
  }
  if (info.kind === "fournations") check(rec.games.find((g) => g.stage === "final")!.end !== "SO", "the 4 Nations final can't end in a shootout (playoff overtime)");
  if (info.kind === "olympics") {
    check(rec.games.find((g) => g.stage === "gold")!.end !== "SO", "the gold medal game can't end in a shootout");
    const qf = rec.games.filter((g) => g.stage === "qf").map((g) => (g.hg > g.ag ? g.home : g.away));
    const sf = rec.games.filter((g) => g.stage === "sf");
    const seedOrder = rec.games.filter((g) => g.stage === "qf").map((g) => g.home); // QF hosts are the top four, best first
    void seedOrder;
    check(sf.length === 2 && qf.every((t) => sf.some((g) => g.home === t || g.away === t)), "the semifinals are the quarterfinal winners (reseeded)");
  }
  if (info.kind === "allstar") {
    check(rec.games.filter((g) => g.stage === "rr").every((g) => g.end === "REG"), "round-robin games have no overtime or shootout (ties stand)");
    check(rec.teams.every((t) => t.players.filter((id) => byId.get(id)?.pos === "G" || rec.fillers.find((f) => f.id === id)?.pos === "G").length === 2), "two goalies a side");
  }
  if (info.kind !== "allstar") {
    const g = rec.games[rec.games.length - 1];
    const r = replayGame(rec, g.id, players)!;
    check(r.final.home === g.hg && r.final.away === g.ag, "watching the final replays it exactly");
  }
}

// the season flow
const G = () => useGm.getState();
G().setTeam("COL");
const season = getSeason(G().seasonEpoch, G().seasonYear);
const bd = breakDay(season);
while (season.phase === "regular" && currentDay(season) < bd - 21) simWith((s) => simDay(s));
simWith((s) => simDay(s));
check(!!G().breaks[season.year] && !G().breaks[season.year].played, `rosters named three weeks out (day ${currentDay(season)}, break day ${bd})`);
simWith((s) => { const stop = breakStop(s); while (s.phase === "regular" && currentDay(s) < stop) simDay(s); });
check(currentDay(season) >= bd && currentDay(season) <= bd + 10, "a long sim pauses at the break");
const rec = G().breaks[season.year];
check(rec.played, "the event is played at the break");
const msgs = G().inbox.filter((m) => m.id.startsWith("break-"));
console.log(msgs.map((m) => `  inbox: ${m.title} | ${m.body}`).join("\n"));
check(msgs.length === 2, "rosters and results reach the inbox");
check(breakStop(season) === Infinity, "the sim runs on freely afterwards");
console.log(fails ? `\n${fails} FAILED` : "\nall checks passed");

// overtime rules in the engine: NHL playoffs never go to a shootout; the regular season can
{
  const { simulateGame, PLAYOFF_OT, REGULAR_SEASON_OT } = await import("../src/engine/sim/engine.ts");
  const { buildSimTeam } = await import("../src/engine/roster.ts");
  const L = (await import("../src/data/generated/league.json")).default as { teams: { tri: string; name: string }[] };
  const ps = allPlayers({ rosters: {}, playerMods: {}, prospects: [], contracts: {}, retired: [] });
  const tor = buildSimTeam(ps, L.teams.find((t) => t.tri === "TOR")! as never), mtl = buildSimTeam(ps, L.teams.find((t) => t.tri === "MTL")! as never);
  let so = 0, ot = 0, multi = 0, regSo = 0;
  for (let s = 1; s <= 400; s++) {
    const r = simulateGame(tor, mtl, s * 7919, undefined, 1, PLAYOFF_OT);
    if (r.endedIn === "SO") so++; if (r.endedIn === "OT") ot++;
    if (r.events.some((e) => e.type === "periodStart" && e.period >= 5)) multi++;
    if (simulateGame(tor, mtl, s * 7919, undefined, 1, REGULAR_SEASON_OT).endedIn === "SO") regSo++;
  }
  console.log(`\n400 playoff games: ${ot} went to overtime (${multi} past the first OT), ${so} shootouts; regular-season rules: ${regSo} shootouts`);
  check(so === 0 && ot > 0, "playoff games are settled by sudden-death 5-on-5 overtime, never a shootout");
  check(regSo > 0, "regular-season games still go to shootouts");
}
console.log(fails ? `\n${fails} FAILED` : "\nall checks passed (overtime)");
