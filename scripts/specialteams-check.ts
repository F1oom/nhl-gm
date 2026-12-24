/**
 * Special teams, headlessly: the coach's units for every situation (power
 * play, penalty kill, a three-man kill, 4-on-4, a 4-on-3 power play, 3-on-3
 * overtime, the shootout order), which unit goes out when, older lineups
 * picking up the new units, and real games using your overtime units and your
 * shootout order.
 *
 * Run:  node --import tsx scripts/specialteams-check.ts
 */
const { LEAGUE } = await import("../src/ui/league.ts");
const { autoLineupFor, withCoachUnits, buildSimTeam } = await import("../src/engine/roster.ts");
const { specialUnit, simulateGame } = await import("../src/engine/sim/engine.ts");
const { EXTRA_UNITS } = await import("../src/engine/types.ts");
type Lineup = import("../src/engine/types.ts").Lineup;

let fails = 0;
const check = (ok: boolean, what: string) => { if (!ok) fails++; console.log(`  ${ok ? "ok  " : "FAIL"} ${what}`); };
const players = LEAGUE.players;
const byId = new Map(players.map((p) => [p.id, p]));
const l = autoLineupFor(players, "TOR");
const pos = (ids?: number[]) => (ids ?? []).map((id) => byId.get(id)!.pos);
const nm = (ids?: number[]) => (ids ?? []).map((id) => byId.get(id)!.name.split(" ").slice(-1)[0]).join(", ");
const d = (ids?: number[]) => pos(ids).filter((p) => p === "D").length;

// the coach's units
console.log(`  PK 3-man: ${nm(l.penaltyKill3)} | 4-on-4: ${nm(l.fourOnFour)} | 4-on-3: ${nm(l.fourOnThree)} | OT1: ${nm(l.overtime1)} | OT2: ${nm(l.overtime2)} | shootout: ${nm(l.shootout)}`);
check(l.penaltyKill3?.length === 3 && d(l.penaltyKill3) === 2, "a three-man kill: two defencemen and a forward");
check(l.fourOnFour?.length === 4 && d(l.fourOnFour) === 2, "4-on-4: two forwards, two defencemen");
check(l.fourOnThree?.length === 4 && d(l.fourOnThree) === 1, "a 4-on-3 power play: three forwards and a defenceman");
check(l.overtime1?.length === 3 && l.overtime2?.length === 3 && d(l.overtime1) === 1 && d(l.overtime2) === 1 && !l.overtime1!.some((id) => l.overtime2!.includes(id)), "two 3-on-3 overtime units, two forwards and a defenceman each, no one on both");
check(l.shootout?.length === 5 && !pos(l.shootout).includes("G"), "five shooters for the shootout");
const hands = (id: number) => { const s = byId.get(id)!.skater!; return s.finishing * 1.2 + s.puckHandling + s.shooting * 0.6; };
check(l.shootout!.every((id, i) => i === 0 || hands(l.shootout![i - 1]) >= hands(id)), "in order of their hands");

// which unit goes out when
const base = { ot3: false, otElapsed: 0, myBase: 5, oppBase: 5, myCount: 5, oppCount: 5, ppElapsed: 0, pkElapsed: 0 };
const sit = (x: Partial<typeof base>) => specialUnit(l, { ...base, ...x });
check(sit({}) === null, "5-on-5: the regular lines");
check(sit({ ot3: true, myBase: 3, oppBase: 3, myCount: 3, oppCount: 3, otElapsed: 10 })?.situation === "ot" && sit({ ot3: true, myCount: 3, oppCount: 3, otElapsed: 10 })!.ids.join() === l.overtime1!.join(), "3-on-3 overtime: OT1 first");
check(sit({ ot3: true, myCount: 3, oppCount: 3, otElapsed: 50 })!.ids.join() === l.overtime2!.join() && sit({ ot3: true, myCount: 3, oppCount: 3, otElapsed: 95 })!.ids.join() === l.overtime1!.join(), "then OT2, then OT1 again");
check(sit({ myBase: 5, oppBase: 3, myCount: 5, oppCount: 3 })?.situation === "pp1", "a 5-on-3 power play: PP1");
check(sit({ myBase: 3, oppBase: 5, myCount: 3, oppCount: 5 })?.ids.join() === l.penaltyKill3!.join(), "killing a 5-on-3: the three-man unit");
check(sit({ myBase: 4, oppBase: 4, myCount: 4, oppCount: 4 })?.ids.join() === l.fourOnFour!.join(), "4-on-4: the 4-on-4 unit");
check(sit({ myBase: 4, oppBase: 3, myCount: 4, oppCount: 3 })?.ids.join() === l.fourOnThree!.join(), "a 4-on-3 power play: the 4-on-3 unit");
check(sit({ myBase: 3, oppBase: 4, myCount: 3, oppCount: 4 })?.ids.join() === l.penaltyKill3!.join(), "killing a 4-on-3: the three-man unit");
check(sit({ myBase: 5, oppBase: 4, myCount: 5, oppCount: 4, ppElapsed: 30 })?.situation === "pp1" && sit({ myBase: 5, oppBase: 4, myCount: 5, oppCount: 4, ppElapsed: 90 })?.situation === "pp2", "a power play: PP1, then PP2 after about 80 seconds");
check(sit({ myBase: 4, oppBase: 5, myCount: 4, oppCount: 5, pkElapsed: 20 })?.situation === "pk1" && sit({ myBase: 4, oppBase: 5, myCount: 4, oppCount: 5, pkElapsed: 70 })?.situation === "pk2", "a kill: PK1, then PK2 after a minute");

// an older saved lineup (no odd-man units) picks up the coach's
const old: Lineup = { forwardLines: l.forwardLines, defensePairs: l.defensePairs, starter: l.starter, backup: l.backup, powerPlay1: l.powerPlay1, penaltyKill1: l.penaltyKill1 };
const upgraded = withCoachUnits(old, l);
check(EXTRA_UNITS.every((k) => (upgraded[k]?.length ?? 0) > 0) && !!upgraded.powerPlay2?.length, "an older lineup gets the coach's units for every new situation");
const custom = { ...upgraded, shootout: [...l.shootout!].reverse() };
check(withCoachUnits(custom, l).shootout!.join() === custom.shootout.join(), "and a unit you've set is kept");

// real games: your shootout order, your overtime units
const tri = LEAGUE.teams.find((t) => t.tri === "TOR")!, opp = LEAGUE.teams.find((t) => t.tri === "MTL")!;
const mine = { ...l, shootout: [...l.shootout!].reverse(), overtime1: l.overtime2, overtime2: l.overtime1 };
const tor = buildSimTeam(players, tri, mine), mtl = buildSimTeam(players, opp);
const { boxAt } = await import("../src/engine/sim/penaltyBox.ts");
let barred = 0, shootouts = 0, inOrder = 0, otGoals = 0, otFromUnits = 0;
for (let i = 0; i < 1500 && (shootouts < 25 || otGoals < 25); i++) {
  const r = simulateGame(tor, mtl, 4000 + i);
  const so = r.events.filter((e) => e.type === "shootout" && e.team === "TOR") as { shooter: number }[];
  if (so.length) {
    // (a man thrown out, or still in the box when overtime ended, can't shoot: the next one up goes)
    const end = r.events.find((e) => e.type === "periodEnd" && e.period === 4)!.clock;
    const out = new Set([...boxAt(r.events, end).map((x) => x.offender), ...r.events.flatMap((e) => (e.type === "penalty" && e.ejected ? [e.offender] : []))]);
    const can = mine.shootout.filter((id) => !out.has(id)); if (can.length < mine.shootout.length) barred++;
    shootouts++; if (so.slice(0, 3).every((e, k) => e.shooter === can[k])) inOrder++;
  }
  // at even strength: a penalty carried into overtime sends out the kill or the power play instead
  for (const e of r.events) if (e.type === "goal" && e.period === 4 && e.team === "TOR" && e.strength === "EV") { otGoals++; if ([...mine.overtime1!, ...mine.overtime2!].includes(e.scorer)) otFromUnits++; }
}
console.log(`  ${shootouts} shootouts (${inOrder} in your order, ${barred} with one of your five barred); ${otGoals} overtime goals (${otFromUnits} by your OT units)`);
check(shootouts > 10 && inOrder === shootouts, "the shootout goes down your order");
check(otGoals > 5 && otFromUnits === otGoals, "overtime goals at even strength come from your overtime units");
console.log(fails ? `\n${fails} check(s) failed` : "\nall checks passed");
