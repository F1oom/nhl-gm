/**
 * The AHL, headlessly: the real 2026-27 alignment, a 72-game schedule, a
 * season played day by day alongside the NHL (scoring at AHL levels), call-ups
 * leaving the affiliate, the Calder Cup in the AHL's format, AHL seasons on the
 * record, and AHL production feeding development.
 *
 * Run:  node --import tsx scripts/ahl-check.ts
 */
const mem = new Map<string, string>();
(globalThis as { localStorage?: unknown }).localStorage = {
  getItem: (k: string) => mem.get(k) ?? null, setItem: (k: string, v: string) => void mem.set(k, v), removeItem: (k: string) => void mem.delete(k),
  clear: () => mem.clear(), key: () => null, length: 0,
};
const { LEAGUE, allPlayers } = await import("../src/ui/league.ts");
const { AHL_CLUBS, AHL_DIVS, affiliateOf, divisionClubs, playoffSpots, isDepthPlayer } = await import("../src/engine/ahl.ts");
const { useGm } = await import("../src/ui/store.ts");
const { splitRoster, NHL_ROSTER_MAX } = await import("../src/engine/minors.ts");
const { getSeason, simWith } = await import("../src/ui/season/seasonSession.ts");
const { simDay, currentDay } = await import("../src/engine/season/season.ts");
const { simPlayoffs } = await import("../src/engine/season/playoffs.ts");
const ahl = await import("../src/ui/ahlSession.ts");
const { ahlPerformance } = await import("../src/engine/arcs.ts");

let fails = 0;
const check = (ok: boolean, what: string) => { if (!ok) fails++; console.log(`  ${ok ? "ok  " : "FAIL"} ${what}`); };
const G = () => useGm.getState();

// the league
check(AHL_CLUBS.length === 32 && new Set(AHL_CLUBS.map((c) => c.nhl)).size === 32 && LEAGUE.teams.every((t) => !!affiliateOf(t.tri)), "32 clubs, one affiliate for every NHL club");
console.log("  divisions: " + AHL_DIVS.map((d) => `${d} ${divisionClubs(d).length}`).join(", "));
check(divisionClubs("Atlantic").length === 7 && divisionClubs("North").length === 8 && divisionClubs("Central").length === 7 && divisionClubs("Pacific").length === 10, "2026-27 divisions: 7, 8, 7, 10");
check(affiliateOf("NYI")?.name === "Hamilton Hammers" && affiliateOf("NYI")?.div === "North", "the Islanders' affiliate is in Hamilton now, in the North");
check(AHL_DIVS.reduce((n, d) => n + playoffSpots(divisionClubs(d).length).spots, 0) === 23, "23 clubs make the Calder Cup playoffs");

G().setTeam("TOR");
const season = getSeason(G().seasonEpoch, G().seasonYear);
const a = ahl.getAhl(season);
const per = new Map<string, { n: number; home: number }>();
for (const g of a.games) { for (const t of [g.home, g.away]) { const x = per.get(t) ?? { n: 0, home: 0 }; x.n++; if (t === g.home) x.home++; per.set(t, x); } }
check([...per.values()].every((x) => x.n === 72), `72 games each (${a.games.length} in all)`);
const homes = [...per.values()].map((x) => x.home);
check(Math.min(...homes) >= 33 && Math.max(...homes) <= 39, `about 36 at home each (${Math.min(...homes)}-${Math.max(...homes)})`);
const byDay = new Map<number, string[]>();
for (const g of a.games) byDay.set(g.day, [...(byDay.get(g.day) ?? []), g.home, g.away]);
check([...byDay.values()].every((ts) => new Set(ts).size === ts.length), "no club plays twice in a day");
const divGames = a.games.filter((g) => AHL_CLUBS.find((c) => c.id === g.home)!.div === AHL_CLUBS.find((c) => c.id === g.away)!.div).length;
check(divGames / a.games.length > 0.55, `mostly division games (${Math.round(100 * divGames / a.games.length)}%)`);

// the season, a week at a time
const marlies = affiliateOf("TOR")!;
const roster0 = ahl.ahlRosters(season.year)[marlies.id];
const torMinors = roster0.filter((p) => !isDepthPlayer(p.id) && p.contract);
console.log(`  Marlies: ${roster0.length} players (${torMinors.length} on Toronto deals, ${roster0.filter((p) => !isDepthPlayer(p.id) && !p.contract).length} prospects, ${roster0.filter((p) => isDepthPlayer(p.id)).length} on AHL deals)`);
check(torMinors.length > 0 && roster0.filter((p) => p.pos === "G").length >= 2, "the Marlies dress Toronto's minor-leaguers and two goalies at least");
let called: number | null = null, calledGp = 0, behind = 0;
while (season.phase === "regular") {
  simWith((s) => { const stop = currentDay(s) + 7; while (s.phase === "regular" && currentDay(s) < stop) simDay(s); });
  const s = ahl.peekAhl()!;
  const nhlDay = currentDay(season);
  if (season.phase === "regular" && !s.games.every((g) => (g.day < nhlDay) === !!g.result)) behind++;
  if (called === null && s.next > 300) {
    const best = torMinors.filter((p) => p.pos !== "G").sort((x, y) => (s.stats[y.id]?.p ?? 0) - (s.stats[x.id]?.p ?? 0))[0];
    called = best.id; calledGp = s.stats[best.id]?.gp ?? 0;
    // in season the roster is set: the weakest forward goes down to make room
    const tor = allPlayers({ rosters: G().rosters, playerMods: G().playerMods, prospects: G().prospects, contracts: G().contracts, retired: G().retired, ltir: G().ltir }).filter((p) => p.team === "TOR");
    const nhl = splitRoster(tor, G().assignments).nhl;
    const out = nhl.filter((p) => p.pos !== "D" && p.pos !== "G").sort((x, y) => x.overall - y.overall)[0];
    const why = G().rosterMove({ up: best.id, down: nhl.length >= NHL_ROSTER_MAX ? out.id : null, day: nhlDay, waivers: false, downNeedsWaivers: false, emergency: false });
    if (why) console.log("  call-up refused: " + why);
    console.log(`  calling up ${best.name} (${s.stats[best.id]?.p ?? 0} points in ${calledGp} AHL games)`);
  }
}
check(behind === 0, "every week the AHL is played up to the NHL's day, no further");
const s = ahl.peekAhl()!;
check(s.games.every((g) => !!g.result), "the whole AHL schedule is played with the NHL's");
const gp = Object.values(s.records).reduce((n, r) => n + r.gp, 0), gf = Object.values(s.records).reduce((n, r) => n + r.gf, 0);
const st = Object.values(s.stats), sv = st.reduce((n, x) => n + x.sv, 0), sa = st.reduce((n, x) => n + x.sa, 0);
const top = Object.entries(s.stats).filter(([, x]) => x.pos !== "G").sort((x, y) => y[1].p - x[1].p)[0];
console.log(`  ${(gf / gp).toFixed(2)} goals a team a game, ${(sv / sa).toFixed(3)} save percentage; scoring leader ${s.names[+top[0]]} (${top[1].club}) ${top[1].g}-${top[1].a}-${top[1].p}`);
check(gf / gp > 2.7 && gf / gp < 3.3 && sv / sa > 0.895 && sv / sa < 0.915, "scoring at AHL levels (about 3 goals a team, .905)");
check(top[1].p >= 60 && top[1].p <= 110, "a realistic scoring leader");
if (called !== null) {
  const after = s.stats[called]?.gp ?? 0;
  check(!ahl.ahlRosters(season.year)[marlies.id].some((p) => p.id === called), "a called-up player leaves the affiliate");
  check(after <= calledGp + 7, `and stops piling up AHL games (${calledGp} then ${after})`);
}
check(!!s.cup && s.cup.rounds[0].length === 7 && Object.keys(s.cup.seeds).length === 23, "the Calder Cup bracket: 23 clubs, 7 best-of-three series (16 left after them)");
check(Object.keys(G().ahlCareers).length > 300, `AHL seasons go on players' records (${Object.keys(G().ahlCareers).length} players)`);
const finalMsg = G().inbox.find((m) => m.id === `ahl-final-${season.year}`);
console.log(`  your affiliate: ${finalMsg?.title} ${finalMsg?.body ?? ""}`);
check(!!finalMsg, "you hear how your affiliate finished");

// AHL production as a development signal
const players = allPlayers(G());
const perfs = players.filter((p) => (s.stats[p.id]?.gp ?? 0) >= 25 && p.pos !== "G").map((p) => ahlPerformance(p, { gp: s.stats[p.id].gp, p: s.stats[p.id].p })!).sort((x, y) => x - y);
const q = (f: number) => perfs[Math.floor(f * (perfs.length - 1))];
console.log(`  AHL production against expectation: 10th ${q(0.1).toFixed(2)}, median ${q(0.5).toFixed(2)}, 90th ${q(0.9).toFixed(2)} (${perfs.length} skaters)`);
check(q(0.5) > 0.6 && q(0.5) < 1.4, "AHL production is judged on a sensible scale");

// the playoffs
simWith((x) => simPlayoffs(x));
const cup = ahl.peekAhl()!.cup!;
const champ = AHL_CLUBS.find((c) => c.id === cup.champion);
console.log(`  Calder Cup: ${champ?.name}; rounds ${cup.rounds.map((r) => r.length).join("-")}`);
check(!!champ && cup.rounds.map((r) => r.length).join("-") === "7-8-4-2-1", "the Calder Cup is played to a champion: 7, 8, 4, 2, 1 series");
check(cup.rounds.every((r) => r.every((x) => x.games.length <= x.bestOf && Math.max(x.highWins, x.lowWins) === Math.ceil(x.bestOf / 2))), "best-of-three, five and seven series end at 2, 3 and 4 wins");
check(cup.rounds[0].every((x) => x.bestOf === 3) && cup.rounds[1].every((x) => x.bestOf === 5) && cup.rounds[4][0].bestOf === 7, "the right series lengths by round");
check(G().ahlCups.length === 1 && G().news.some((n) => n.id === `n-ahl-cup-${season.year}`), "the champion is recorded and makes the news");
const saved = JSON.parse(mem.get(ahl.AHL_SAVE_KEY)!);
check(saved.results.length === 1152 && !!saved.cup?.champion, "the AHL season is saved");

// the summer: AHL players' turns use their AHL seasons
G().recordCareers(season.year, season.playerStats);
G().enterOffseason(LEAGUE.teams.map((t) => t.tri));
const summer = G().arcs.log.filter((e) => e.when === "Offseason" && !(G().careers[e.id] ?? []).some((r) => r[0] === season.year && r[2] >= 25) && (G().ahlCareers[e.id] ?? []).some((r) => r[0] === season.year && r[2] >= 25));
console.log(`  summer turns judged on AHL seasons: ${summer.length}, e.g. ${summer.slice(0, 4).map((e) => `${e.name} ${e.kind}`).join(", ")}`);
check(summer.length > 0, "AHL seasons count in the summer's development");
console.log(fails ? `\n${fails} check(s) failed` : "\nall checks passed");
