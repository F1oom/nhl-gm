/**
 * The draft combine: nothing happens during the season; when the regular season ends the
 * public board's top 100 are tested and interviewed, once. Results are steady, believable
 * and follow the player's real attributes; the interviews show his real traits; every
 * invitee is at least Scouted on your board, and your own scouting is never lowered.
 *
 * Run:  node --import tsx scripts/combine-check.ts
 */
const mem = new Map<string, string>();
(globalThis as { localStorage?: unknown }).localStorage = {
  getItem: (k: string) => mem.get(k) ?? null, setItem: (k: string, v: string) => void mem.set(k, v), removeItem: (k: string) => void mem.delete(k),
  clear: () => mem.clear(), key: () => null, length: 0,
};
const { useGm, scoutLevel, draftClassYear } = await import("../src/ui/store.ts");
const { getSeason, simWith } = await import("../src/ui/season/seasonSession.ts");
const { simDay, simRegularSeason, currentDay } = await import("../src/engine/season/season.ts");
const { ensureCombine, combineDue } = await import("../src/ui/combineOffice.ts");
const { combineClass, combineResults, testField, rankIn, COMBINE_INVITES, SKATER_TESTS, GOALIE_TESTS } = await import("../src/engine/offseason/combine.ts");
const { consensusValue } = await import("../src/engine/offseason/scouting.ts");
const { traitsOf } = await import("../src/engine/personality.ts");

let fails = 0;
const check = (ok: boolean, what: string) => { if (!ok) fails++; console.log(`  ${ok ? "ok  " : "FAIL"} ${what}`); };
const G = () => useGm.getState();
G().setTeam("WPG");
const season = getSeason(G().seasonEpoch, G().seasonYear);
const year = draftClassYear(G());

// --- the results themselves ---
const { all, invited, ids } = combineClass(year);
check(invited.length === COMBINE_INVITES && ids.size === COMBINE_INVITES, `${COMBINE_INVITES} prospects are invited`);
const cut = consensusValue(invited.at(-1)!);
check(all.filter((p) => !ids.has(p.id)).every((p) => consensusValue(p) <= cut), "and they're the top of the public board");
check(invited.every((p) => JSON.stringify(combineResults(p)) === JSON.stringify(combineResults({ ...p }))), "a player's results never change");
const goalies = invited.filter((p) => p.goalie), skaters = invited.filter((p) => !p.goalie);
check(skaters.every((p) => SKATER_TESTS.every((k) => combineResults(p)[k] != null)) && goalies.every((p) => GOALIE_TESTS.every((k) => combineResults(p)[k] != null)), `skaters do the skater tests, goalies the goalie tests (${skaters.length} and ${goalies.length})`);
const range = (k: Parameters<typeof rankIn>[1]) => { const v = invited.map((p) => combineResults(p)[k]).filter((x): x is number => x != null); return [Math.min(...v), Math.max(...v)]; };
const believable: [Parameters<typeof rankIn>[1], number, number][] = [["sprint", 3.9, 4.8], ["agility", 4.0, 5.1], ["strength", 2, 22], ["endurance", 47, 60], ["shot", 78, 100], ["reaction", 160, 260]];
for (const [k, lo, hi] of believable) { const [a, b] = range(k); check(a >= lo && b <= hi, `${k}: ${a} to ${b}, believable`); }
// the tests follow the body: the fastest skaters by attributes sprint faster than the slowest
const corr = (xs: number[], ys: number[]) => { const mx = xs.reduce((a, b) => a + b) / xs.length, my = ys.reduce((a, b) => a + b) / ys.length; let n = 0, dx = 0, dy = 0; xs.forEach((x, i) => { n += (x - mx) * (ys[i] - my); dx += (x - mx) ** 2; dy += (ys[i] - my) ** 2; }); return n / Math.sqrt(dx * dy); };
const cs = corr(skaters.map((p) => p.skater!.speed + p.skater!.acceleration), skaters.map((p) => combineResults(p).sprint!));
const cb = corr(skaters.map((p) => p.skater!.strength), skaters.map((p) => combineResults(p).strength!));
const cv = corr(skaters.map((p) => p.skater!.shooting), skaters.map((p) => combineResults(p).shot!));
check(cs < -0.6 && cb > 0.6 && cv > 0.6, `the tests follow the attributes, with some noise (speed ${cs.toFixed(2)}, strength ${cb.toFixed(2)}, shot ${cv.toFixed(2)})`);
const f = testField(year);
const best = invited.reduce((b, p) => (combineResults(p).sprint != null && combineResults(p).sprint! < (combineResults(b).sprint ?? 99) ? p : b));
check(rankIn(f.sprint, "sprint", combineResults(best).sprint!) === 1 && f.sprint.length === skaters.length, `the fastest sprint ranks first (${best.name}, ${combineResults(best).sprint} s)`);

// --- when it's held ---
const ofMine = invited[5].id, seenMine = invited[7].id;
simWith((s) => { while (currentDay(s) < 20) simDay(s); });
G().addScouting(year, { [seenMine]: 2.5 }, {});
ensureCombine();
check(combineDue(G()) == null && !G().combine, "nothing happens during the regular season");
check(scoutLevel(G(), ofMine) === 0, "and a prospect your scouts haven't seen is still unscouted");
simWith((s) => simRegularSeason(s));
check(season.phase !== "regular" && combineDue(G()) === year, `the regular season over (${season.phase}), the ${year} combine is due`);
ensureCombine();
check(G().combine?.year === year, "and is held");
check(invited.every((p) => scoutLevel(G(), p.id) >= 1), "every invitee is at least Scouted on your board");
check(scoutLevel(G(), seenMine) === 2, "your own scouting is never lowered");
check(all.filter((p) => !ids.has(p.id)).every((p) => scoutLevel(G(), p.id) === 0), "the prospects who weren't invited are untouched");
const note = G().inbox.find((m) => m.id === `combine-${year}`);
check(!!note && note.body.includes(`top ${COMBINE_INVITES}`) && /sprint/i.test(note.body), "your inbox says so, with the standouts");
console.log("   ", note?.body);
const before = JSON.stringify(G().scouting), inboxN = G().inbox.length;
ensureCombine(); ensureCombine();
check(JSON.stringify(G().scouting) === before && G().inbox.length === inboxN, "only once");

// --- the interviews ---
const withTraits = invited.filter((p) => traitsOf(p).length);
check(withTraits.length > 10 && withTraits.length < invited.length, `the interviews turn up traits for some (${withTraits.length} of ${invited.length})`);
const flagged = note!.body.match(/flags on ([^.]*)\./)?.[1] ?? "";
const flagNames = flagged ? invited.filter((p) => flagged.includes(p.name)) : [];
check(flagNames.every((p) => traitsOf(p).some((t) => t === "volatile" || t === "mercenary")), `a red flag in the note is a real trait (${flagNames.length} named)`);

console.log(fails ? `\n${fails} check(s) failed` : "\nall checks passed");
if (fails) process.exit(1);
