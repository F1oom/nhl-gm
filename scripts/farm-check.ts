/**
 * Prospect reports, headlessly: who's in your system (your draft picks in
 * junior, college and Europe, and your young pros in the minors), a first note
 * on each, a monthly read through the season that matches his line, World
 * Junior notes, a summer note when a new season starts, the projection and NHL
 * timeline on his card, and a card for an unsigned prospect.
 *
 * Run:  node --import tsx scripts/farm-check.ts
 */
const mem = new Map<string, string>();
(globalThis as { localStorage?: unknown }).localStorage = {
  getItem: (k: string) => mem.get(k) ?? null, setItem: (k: string, v: string) => void mem.set(k, v), removeItem: (k: string) => void mem.delete(k),
  clear: () => mem.clear(), key: () => null, length: 0,
};
const { useGm } = await import("../src/ui/store.ts");
const { getSeason, simWith } = await import("../src/ui/season/seasonSession.ts");
const { simDay, currentDay } = await import("../src/engine/season/season.ts");
const { dateOf } = await import("../src/engine/season/calendar.ts");
const { ensurePipeline } = await import("../src/ui/prospectOffice.ts");
const { farmPlayers, afterFarm, pipelinePlayer, noteFarm } = await import("../src/ui/farmOffice.ts");
const { projection, eta } = await import("../src/engine/farmReport.ts");

const G = () => useGm.getState();
let fails = 0;
const check = (ok: boolean, what: string) => { if (!ok) fails++; console.log(`  ${ok ? "ok  " : "FAIL"} ${what}`); };
G().setTeam("TOR");
const season = getSeason(G().seasonEpoch, G().seasonYear);
ensurePipeline();

// --- who's in the system --------------------------------------------------------------------------
const farm0 = farmPlayers(G(), season);
const pipe = farm0.filter((f) => f.kind === "pipeline"), minors = farm0.filter((f) => f.kind === "minors");
console.log(`  Toronto's system: ${pipe.length} draft picks (${[...new Set(pipe.map((f) => f.league))].join(", ")}), ${minors.length} young pros in the minors`);
check(pipe.length > 0 && minors.length > 0, "your system: draft picks wherever they play, and your young pros in the minors");
const card = pipelinePlayer(G(), pipe[0].id);
check(!!card && card.name === pipe[0].name && card.team === "TOR" && !!card.skater !== (card.pos === "G"), `an unsigned prospect gets a card (${pipe[0].name})`);

// --- a season of notes -------------------------------------------------------------------------------
const month = (s: typeof season) => dateOf(s.year, currentDay(s)).getUTCMonth();
simWith((s) => { simDay(s); });
const joined = farmPlayers(G(), season).every((f) => (G().farm.notes[f.id] ?? []).length >= 1);
check(joined, "everyone in the system gets a first note");
console.log(`  e.g. ${G().farm.notes[pipe[0].id]?.[0]?.text}`);
// through to the end of January, week by week
while (season.phase === "regular" && !(month(season) === 1 && dateOf(season.year, currentDay(season)).getUTCDate() >= 7)) simWith((s) => { const stop = currentDay(s) + 7; while (s.phase === "regular" && currentDay(s) < stop) simDay(s); });
const farm = farmPlayers(G(), season);
const notes = (id: number) => G().farm.notes[id] ?? [];
const playing = farm.filter((f) => f.line.gp >= 20);
const monthly = playing.filter((f) => notes(f.id).filter((n) => /^(October|November|December|January):/.test(n.text)).length >= 3);
console.log(`  by February: ${playing.length} of the system playing regularly, ${monthly.length} with three or more monthly reads`);
check(playing.length > 0 && monthly.length >= 0.7 * playing.length, "a read on each player every month of the season");
const all = farm.flatMap((f) => notes(f.id));
check(all.some((n) => n.tone === "good") && all.some((n) => n.tone === "bad") && all.some((n) => !n.tone), "some months are hot, some quiet, most about what's expected");
const named = farm.filter((f) => notes(f.id).every((n) => !/^(October|November|December|January):/.test(n.text) || n.text.includes(f.club)));
check(named.length === farm.length, "each read is about his own club and league");
const ex = playing.find((f) => f.pos !== "G")!;
console.log(`  ${ex.name}: ${notes(ex.id).map((n) => `[${n.when}] ${n.text}`).join(" | ")}`);
const wjc = G().wjc?.[season.year];
const wjcMine = wjc ? Object.entries(wjc.who ?? {}).filter(([, w]) => w.org === "TOR").map(([id]) => Number(id)) : [];
check(wjcMine.every((id) => notes(id).some((n) => n.when === "World Juniors")), `your World Junior players' cards note the tournament (${wjcMine.length})`);

// a long sim catches up month by month
const pf = farm.find((f) => f.kind === "pipeline" && f.line.gp >= 20)!;
const n0 = notes(pf.id).length;
useGm.setState({ farm: { ...G().farm, marks: { ...G().farm.marks, [pf.id]: { ...G().farm.marks[pf.id], month: 9, gp: 0, g: 0, a: 0, sa: 0, sv: 0 } } } });
afterFarm(season);
const caught = notes(pf.id).slice(n0).map((n) => n.text.split(":")[0]);
check(caught.join() === "October,November,December,January", `after a long sim the staff writes up each month he missed (${caught.join(", ")})`);

// --- a new season: what the summer did ------------------------------------------------------------
const f0 = farm[0];
const mark = G().farm.marks[f0.id];
useGm.setState({ farm: { ...G().farm, marks: { ...G().farm.marks, [f0.id]: { ...mark, year: mark.year - 1, ovr: f0.ovr - 2 } } } });
afterFarm(season);
check(notes(f0.id).at(-1)!.text.startsWith(`A good summer: up 2 to ${f0.ovr}`), `a new season brings a summer note ("${notes(f0.id).at(-1)!.text}")`);
noteFarm(f0.id, "Signed his entry-level deal.", "good");
check(notes(f0.id).at(-1)!.text === "Signed his entry-level deal.", "signing and promotions go on his card too");

// --- the projection and timeline ----------------------------------------------------------------------
check(projection("C", 90) === "a first-line forward" && projection("D", 83) === "a top-pair defenceman" && projection("G", 81).startsWith("an NHL backup"), "where his ceiling puts him in a lineup");
const grow = () => 2;
check(eta(75, 85, 20, "C", grow).years === 0 && eta(69, 85, 19, "C", grow).years === 2 && eta(60, 70, 19, "C", grow).years === null, "how far from the NHL he is (ready now; two seasons; unlikely to make it)");
console.log(fails ? `\n${fails} check(s) failed` : "\nall checks passed");
