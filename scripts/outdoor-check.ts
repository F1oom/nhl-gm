/**
 * Outdoor games and the Global Series, headlessly: the 2026-27 slate is the
 * real one, later seasons get a Winter Classic, a Stadium Series, a Heritage
 * Classic about half the time and a Global Series, a bid makes a club a
 * likelier host, each event's game lands on its night with the clubs' days
 * around it clear (and nobody playing three nights running), the weather and
 * the ice follow the venue and the season, worse ice changes the game a
 * little without changing scoring much, and the season covers each event:
 * news, your inbox, a lift for your players and the fans.
 *
 * Run:  node --import tsx scripts/outdoor-check.ts
 */
const mem = new Map<string, string>();
(globalThis as { localStorage?: unknown }).localStorage = {
  getItem: (k: string) => mem.get(k) ?? null, setItem: (k: string, v: string) => void mem.set(k, v), removeItem: (k: string) => void mem.delete(k),
  clear: () => mem.clear(), key: () => null, length: 0,
};
const { LEAGUE } = await import("../src/ui/league.ts");
const { buildSimTeam } = await import("../src/engine/roster.ts");
const { simulateGame } = await import("../src/engine/sim/engine.ts");
const { marqueeGames, weatherFor, conditionsFor, travelBlock, GLOBAL_TRAVEL } = await import("../src/engine/marquee.ts");
const { generateSchedule } = await import("../src/engine/season/schedule.ts");
const { fmtDay } = await import("../src/engine/season/calendar.ts");
const { useGm, SEASON_SAVE_KEY } = await import("../src/ui/store.ts");
const { getSeason, simWith } = await import("../src/ui/season/seasonSession.ts");
const { simDay, currentDay } = await import("../src/engine/season/season.ts");
const { eventsFor, marqueeInfo, MARQUEE_FANS } = await import("../src/ui/marqueeOffice.ts");
type Sched = import("../src/engine/season/types.ts").ScheduledGame;

let fails = 0;
const check = (ok: boolean, what: string) => { if (!ok) fails++; console.log(`  ${ok ? "ok  " : "FAIL"} ${what}`); };
const f2 = (x: number) => x.toFixed(2);
const teams = LEAGUE.teams;

// --- the real 2026-27 slate ------------------------------------------------------------------
const real = marqueeGames(2026, teams);
const line = (e: (typeof real)[number]) => `${fmtDay(2026, e.day)} ${e.name}: ${e.away} at ${e.home}, ${e.venue}`;
for (const e of real) console.log(`    ${line(e)}`);
const want = ["Oct 25 Heritage Classic: MTL at WPG, Princess Auto Stadium", "Nov 12 Global Series: SEA at CAR, Veikkaus Arena", "Nov 14 Global Series: CAR at SEA, Veikkaus Arena",
  "Dec 18 Global Series: CHI at OTT, PSD Bank Dome", "Dec 20 Global Series: OTT at CHI, PSD Bank Dome", "Dec 31 Winter Classic: COL at UTA, Rice-Eccles Stadium", "Feb 20 Stadium Series: VGK at DAL, AT&T Stadium"];
check(real.map(line).join("|") === want.join("|"), "2026-27 has the real Heritage Classic, Global Series, Winter Classic and Stadium Series, on their dates");

// --- the schedule around them -----------------------------------------------------------------
const b2b = (s: Sched[]) => { const m = new Map<string, number[]>(); for (const g of s) for (const t of [g.homeTri, g.awayTri]) (m.get(t) ?? m.set(t, []).get(t)!).push(g.day); let tot = 0, three = 0; for (const d of m.values()) { d.sort((x, y) => x - y); for (let i = 1; i < d.length; i++) { if (d[i] === d[i - 1] + 1) tot++; if (i > 1 && d[i] === d[i - 2] + 2 && d[i - 1] === d[i] - 1) three++; } } return { avg: tot / m.size, three }; };
let placedAll = true, clearAll = true, travelAll = true, countsOk = true, doubles = 0, threeNew = 0, b2bUp = 0;
for (const y of [2026, 2027, 2028, 2029, 2030]) {
  const ev = marqueeGames(y, teams);
  const plain = generateSchedule(teams, y * 1000 + 1, y, false);
  const s = generateSchedule(teams, y * 1000 + 1, y, false, ev);
  const games = (t: string) => s.filter((g) => g.homeTri === t || g.awayTri === t);
  for (const e of ev) {
    const g = s.find((x) => x.day === e.day && x.homeTri === e.home && x.awayTri === e.away);
    if (!g) placedAll = false;
    if (e.kind !== "global") for (const t of [e.home, e.away]) if (games(t).some((x) => x !== g && (x.day === e.day || x.day === e.day - 1))) clearAll = false;
  }
  for (const [t, [from, to]] of travelBlock(ev)) if (games(t).some((x) => x.day >= from && x.day <= to && !ev.some((e) => e.kind === "global" && e.day === x.day && e.home === x.homeTri && e.away === x.awayTri))) travelAll = false;
  const seen = new Set<string>();
  for (const g of s) for (const t of [g.homeTri, g.awayTri]) { const k = `${t}@${g.day}`; if (seen.has(k)) doubles++; seen.add(k); }
  if (teams.some((t) => games(t.tri).length !== 84) || s.length !== plain.length) countsOk = false;
  const a = b2b(plain), b = b2b(s);
  threeNew += Math.max(0, b.three - a.three);
  b2bUp = Math.max(b2bUp, b.avg - a.avg);
}
check(placedAll, "every event's game is on its night (five seasons)");
check(clearAll, "clubs in an outdoor game have the night before it off and nothing else that night");
check(travelAll, `Global Series clubs play nothing else from ${GLOBAL_TRAVEL} days before their first game there to ${GLOBAL_TRAVEL} after their last`);
check(countsOk && doubles === 0, "every club still plays 84, never two in a night");
console.log(`    back-to-backs per club rise by at most ${f2(b2bUp)}`);
check(threeNew === 0 && b2bUp < 1, "moving games around them adds no three-in-three and barely any back-to-backs");

// --- later seasons ----------------------------------------------------------------------------
let wc = 0, ss = 0, hc = 0, gs = 0, overlap = 0, canadaOk = true, confOk = true, wcDateOk = true;
for (let y = 2027; y < 2047; y++) {
  const ev = marqueeGames(y, teams);
  const tris = ev.filter((e) => e.kind !== "global").flatMap((e) => [e.home, e.away]);
  const glob = ev.filter((e) => e.kind === "global");
  if (new Set(tris).size !== tris.length || glob.some((e) => tris.includes(e.home) || tris.includes(e.away))) overlap++;
  for (const e of ev) {
    if (e.kind === "winter") { wc++; const d = new Date(Date.UTC(2000, 0, 1)); void d; const label = fmtDay(y, e.day); if (label !== "Jan 1" && label !== "Jan 2") wcDateOk = false; }
    if (e.kind === "stadium") ss++;
    if (e.kind === "heritage") { hc++; if (![e.home, e.away].every((t) => ["TOR", "MTL", "OTT", "WPG", "CGY", "EDM", "VAN"].includes(t))) canadaOk = false; }
  }
  if (glob.length) { gs++; const c = glob.slice(0, 1).flatMap((e) => [e.home, e.away]).map((t) => teams.find((x) => x.tri === t)!.conference); if (c[0] === c[1]) confOk = false; }
}
console.log(`    20 seasons: ${wc} Winter Classics, ${ss} Stadium Series, ${hc} Heritage Classics, ${gs} Global Series`);
check(wc === 20 && wcDateOk, "a Winter Classic every season, on New Year's Day (the 2nd when the 1st is a Sunday)");
check(ss >= 18 && gs >= 18 && hc >= 5 && hc <= 15, "a Stadium Series and a Global Series nearly every season; a Heritage Classic about half the time");
check(canadaOk && confOk && overlap === 0, "Heritage Classics are all-Canadian, the Global Series pairs the conferences, and no club is in two events");
let withBid = 0, without = 0;
for (let y = 2027; y < 2087; y++) {
  if (marqueeGames(y, teams, { bids: ["NSH"] }).some((e) => e.home === "NSH" && e.kind !== "global")) withBid++;
  if (marqueeGames(y, teams).some((e) => e.home === "NSH" && e.kind !== "global")) without++;
}
console.log(`    Nashville hosts in ${withBid} of 60 seasons with a bid, ${without} without`);
check(withBid >= 3 * Math.max(1, without), "a bid to host makes a club a much likelier host");

// --- weather and ice ----------------------------------------------------------------------------
const wpg = real.find((e) => e.kind === "heritage")!, dal = real.find((e) => e.kind === "stadium")!, hel = real.find((e) => e.kind === "global")!;
const iceAvg = (e: typeof wpg) => { let s = 0; for (let k = 0; k < 200; k++) s += weatherFor(e, k).ice[0]; return s / 200; };
console.log(`    opening ice: Winnipeg in October ${f2(iceAvg(wpg))}, Arlington in February ${f2(iceAvg(dal))}`);
check(iceAvg(wpg) > iceAvg(dal) + 0.08, "cold-weather ice is better than ice in the Texas warmth");
let snowWarm = 0, worse = true;
for (let k = 0; k < 400; k++) { const w = weatherFor(dal, k); if (w.sky === "snow" && w.temp > 1) snowWarm++; if (!(w.ice[2] <= w.ice[0])) worse = false; }
check(snowWarm === 0 && worse, "it only snows at or below freezing, and the ice wears as the game goes");
check(JSON.stringify(weatherFor(wpg, 5)) === JSON.stringify(weatherFor(wpg, 5)) && !conditionsFor(hel, weatherFor(hel, 1)), "the weather is the same every time you look, and indoors there are no conditions");

// --- worse ice in the game sim ----------------------------------------------------------------
const sim = teams.map((t) => buildSimTeam(LEAGUE.players, t));
const N = 800;
const run = (ice: number | null) => {
  let shots = 0, goals = 0, att = 0;
  for (let i = 0; i < N; i++) {
    const h = sim[i % sim.length], a = sim[(i * 7 + 3) % sim.length];
    if (h === a) continue;
    const r = simulateGame(h, a, 9000 + i, undefined, 1, undefined, ice == null ? undefined : { ice: [ice, ice, ice] });
    for (const box of [r.home, r.away]) { shots += box.shots; goals += box.goals; att += box.skaters.reduce((s, k) => s + (k.adv?.icf ?? 0), 0); }
  }
  return { shots: shots / N / 2, goals: goals / N / 2, att: att / N / 2 };
};
const base = run(null), perfect = run(1), slush = run(0.75);
console.log(`    per club a game: perfect ice ${base.shots.toFixed(1)} shots, ${f2(base.goals)} goals; slushy (0.75) ${slush.shots.toFixed(1)} shots, ${f2(slush.goals)} goals`);
check(JSON.stringify(perfect) === JSON.stringify(base), "perfect ice plays exactly like an ordinary rink");
check(slush.shots < base.shots * 0.93 && slush.shots > base.shots * 0.8, "slushy ice: fewer clean shots on goal (pucks bouncing over sticks and rolling wide)");
check(Math.abs(slush.goals / base.goals - 1) < 0.12, "but scoring stays about the same (bad bounces beat goalies too)");
const notes = simulateGame(sim[0], sim[1], 77, undefined, 1, undefined, conditionsFor(wpg, weatherFor(wpg, 3))).events.filter((e) => e.type === "note");
check(notes.length >= 4 && notes.filter((e) => e.type === "note" && /switch ends/.test(e.text)).length === 3, `the game notes the conditions and the teams switch ends in each period (${notes.length} notes)`);

// --- the season covers them --------------------------------------------------------------------
const G = () => useGm.getState();
G().setTeam("WPG");
const season = getSeason(G().seasonEpoch, G().seasonYear);
check((season.marquee?.length ?? 0) === 7, "a new 2026-27 season is built around its seven marquee games");
const hcGame = season.schedule.find((g) => g.day === wpg.day && g.homeTri === "WPG" && g.awayTri === "MTL")!;
check(!!hcGame && marqueeInfo(season, hcGame)?.event.name === "Heritage Classic", "your Heritage Classic game is on the schedule as the Heritage Classic");
const bumps: number[] = [];
const setFans0 = G().setFans;
useGm.setState({ setFans: (v: number, d: number, yr: number) => { bumps.push(v - (G().fans.year === yr ? G().fans.value : 55)); setFans0(v, d, yr); } });
simWith((s) => { while (s.phase === "regular" && currentDay(s) <= wpg.day) simDay(s); });
check(G().inbox.some((m) => m.id === "mq-slate-2026") && G().inbox.some((m) => m.id === "mq-post-heritage-2026"), "your inbox has the season's slate and the result of your Heritage Classic");
check(G().news.some((n) => n.id === "n-2026-mq-post-heritage-2026" && n.cat === "event"), "the news covers the result, the crowd and the weather");
const boost = (G().press?.boosts ?? []).find((b) => /Heritage Classic/.test(b.label));
check(!!boost && Object.keys(boost.ids).length >= 20, `your players get a lift from it (${boost?.label})`);
useGm.setState({ setFans: setFans0 });
check(bumps.includes(MARQUEE_FANS.host), `and the fans enjoyed hosting it (+${MARQUEE_FANS.host})`);
const saved = JSON.parse(localStorage.getItem(SEASON_SAVE_KEY) ?? "{}");
check(Array.isArray(saved.marquee) && saved.marquee.length === 7, "the season's events are saved with it, so a reload builds the same schedule");
check(JSON.stringify(eventsFor(2026)) === JSON.stringify(season.marquee), "and choosing them again gives the same events");
const legacy = generateSchedule(teams, 2026001, 2026, false);
check(legacy.length === season.schedule.length && legacy.some((g, i) => g.day !== season.schedule[i].day), "a season saved before the outdoor games keeps its original schedule (built without them)");

// --- a season already under way gets them from the next night on ----------------------------------
{
  const { createSeason } = await import("../src/engine/season/season.ts");
  const { addMarqueeMidSeason } = await import("../src/ui/season/seasonSession.ts");
  const old = createSeason(LEAGUE.players, teams, 2026, 2026001, {}, false); // built without them, as an older save was
  while (currentDay(old) < 33) simDay(old); // to November 1: past the Heritage Classic, before the Global Series
  const before = old.schedule.slice(0, old.nextGame).map((g) => `${g.id}@${g.day}:${g.result?.homeGoals}-${g.result?.awayGoals}`);
  const nextId = old.schedule[old.nextGame].id;
  addMarqueeMidSeason(old);
  const after = old.schedule.slice(0, old.nextGame).map((g) => `${g.id}@${g.day}:${g.result?.homeGoals}-${g.result?.awayGoals}`);
  console.log(`    joined from ${fmtDay(2026, old.marqueeFrom ?? 0)}: ${(old.marquee ?? []).map((e) => e.name + (e.kind === "global" ? ` (${e.city})` : "")).join(", ")}`);
  check(JSON.stringify(before) === JSON.stringify(after) && old.schedule[old.nextGame].id === nextId, "every game already played keeps its place, night and result, and the next game is still next");
  check((old.marquee ?? []).length === 6 && !(old.marquee ?? []).some((e) => e.kind === "heritage"), "the events still ahead join the season; the Heritage Classic, already past, doesn't");
  const placed = (old.marquee ?? []).every((e) => old.schedule.some((g) => !g.result && g.day === e.day && g.homeTri === e.home && g.awayTri === e.away));
  check(placed && old.schedule.every((g, i) => i === 0 || old.schedule[i - 1].day <= g.day), "each one's game is on its night, and the schedule stays in order");
  const rebuilt = generateSchedule(teams, 2026001, 2026, false, old.marquee, old.marqueeFrom);
  check(rebuilt.every((g, i) => g.id === old.schedule[i].id && g.day === old.schedule[i].day), "a reload rebuilds exactly the same schedule from the saved night, so saved results line up");
  const wc = old.marquee!.find((e) => e.kind === "winter")!;
  while (old.phase === "regular" && currentDay(old) <= wc.day) simDay(old);
  const wcGame = old.schedule.find((g) => g.day === wc.day && g.homeTri === "UTA" && g.awayTri === "COL");
  check(!!wcGame?.result, `the Winter Classic is played on New Year's Eve (Colorado ${wcGame?.result?.awayGoals}, Utah ${wcGame?.result?.homeGoals})`);
  const late = createSeason(LEAGUE.players, teams, 2026, 2026001, {}, false);
  while (currentDay(late) < 150) simDay(late);
  addMarqueeMidSeason(late);
  check(!late.marquee, "a season past its last event is left alone");

  // the real load path: an older save (no events) loads, gains them, saves, and reloads the same
  const { saveSeason } = await import("../src/ui/season/seasonSession.ts");
  const legacy2 = createSeason(LEAGUE.players, teams, 2026, 2026001, {}, false);
  while (currentDay(legacy2) < 33) simDay(legacy2);
  const ep = G().seasonEpoch + 1;
  const ENDED = ["REG", "OT", "SO"];
  localStorage.setItem(SEASON_SAVE_KEY, JSON.stringify({ v: 1, nights: 2, epoch: ep, year: 2026, seed: 2026001, nextGame: legacy2.nextGame, phase: "regular",
    results: legacy2.schedule.map((g) => (g.result ? [g.result.homeGoals, g.result.awayGoals, ENDED.indexOf(g.result.endedIn)] : 0)),
    records: legacy2.records, playerStats: legacy2.playerStats, injuries: legacy2.injuries }));
  useGm.setState({ seasonEpoch: ep });
  const loaded = getSeason(ep, 2026);
  const resultsById = (s: typeof loaded) => s.schedule.filter((g) => g.result).map((g) => `${g.id}:${g.result!.homeGoals}-${g.result!.awayGoals}`).sort().join(",");
  check(loaded.marquee?.length === 6 && loaded.marqueeFrom === legacy2.schedule[legacy2.nextGame].day && resultsById(loaded) === resultsById(legacy2), "an older save loads with the events still ahead added, every result where it was");
  saveSeason();
  const again = JSON.parse(localStorage.getItem(SEASON_SAVE_KEY)!);
  again.epoch = ep + 1;
  localStorage.setItem(SEASON_SAVE_KEY, JSON.stringify(again));
  useGm.setState({ seasonEpoch: ep + 1 });
  const reloaded = getSeason(ep + 1, 2026);
  check(reloaded.schedule.every((g, i) => g.id === loaded.schedule[i].id && g.day === loaded.schedule[i].day) && resultsById(reloaded) === resultsById(loaded) && reloaded.nextGame === loaded.nextGame, "saved and loaded again, it's the same schedule with the same results");
}
console.log(fails ? `\n${fails} check(s) failed` : "\nall checks passed");
