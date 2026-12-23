/**
 * The owner during the season (beta review B-08) and the salary floor (B-05):
 * in-season check-ins that move trust and can fire you, broken media-day
 * promises that cost real trust, a payroll goal that fails under the floor,
 * and the opening-night task that holds a club under the floor.
 *
 * Run:  node --import tsx scripts/owner-check.ts
 */
const mem = new Map<string, string>();
(globalThis as { localStorage?: unknown }).localStorage = {
  getItem: (k: string) => mem.get(k) ?? null, setItem: (k: string, v: string) => void mem.set(k, v), removeItem: (k: string) => void mem.delete(k),
  clear: () => mem.clear(), key: () => null, length: 0,
};
const { useGm } = await import("../src/ui/store.ts");
const { getSeason } = await import("../src/ui/season/seasonSession.ts");
const { checkIn, judge, ownerGoals, SEASON_GAMES } = await import("../src/engine/owner.ts");
const { promiseVerdict } = await import("../src/engine/press.ts");
const { runOwnerCheckIn, ensureOwnerGoals, floorShortfall, payrollOf, strengthRank, eliteCount } = await import("../src/ui/ownerOffice.ts");
const { tasksFor, simTask } = await import("../src/ui/tasks.ts");
const { askMultFor } = await import("../src/ui/store.ts");
const { faAsk, lapsedContract } = await import("../src/engine/offseason/freeagency.ts");
const { splitRoster, activeCount } = await import("../src/engine/minors.ts");
const { capFloorForYear } = await import("../src/engine/contracts.ts");
const { allPlayers } = await import("../src/ui/league.ts");

const G = () => useGm.getState();
let fails = 0;
const check = (ok: boolean, what: string) => { if (!ok) fails++; console.log(`  ${ok ? "ok  " : "FAIL"} ${what}`); };

console.log("Check-ins and promises (engine)");
const goals = ownerGoals(2026, "CHI", 2, 32, 95.5e6, 80e6, 4, 70.6e6);
const live = (gp: number, pts: number) => ({ phase: "regular" as const, points: pts, gamesPlayed: gp, inPlayoffSpot: false, madePlayoffs: false, roundsWon: 0, eliminated: false, payroll: 80e6, youthGames: [] });
const awful = checkIn(goals, live(28, 8), 10);
const good = checkIn(goals, live(28, 40), 70);
console.log(`  a 3-win start with mutinous fans: ${awful.delta} (${awful.note}); a hot start: ${good.delta}`);
check(awful.delta <= -14 && good.delta > 0 && good.delta <= 3, "a collapse costs a lot of trust at a check-in; a hot start earns a little");
const cup = promiseVerdict("cup", { madePlayoffs: true, champion: false });
check(cup.trust <= -10 && promiseVerdict("cup", { madePlayoffs: false, champion: false }).trust <= -15, `a broken Cup promise costs ${cup.trust} even with a playoff run`);
const pay = goals.goals.find((g) => g.kind === "payroll")!;
const pts = { kind: "points" as const, points: 70, text: "Earn at least 70 points" };
const got = (points: number) => judge(pts, { points, gamesPlayed: 84, madePlayoffs: false, roundsWon: 0, champion: false, payroll: 80e6, youthWithGames: 0 }).delta;
check(got(70) === 14 && got(69) === -2 && got(65) === -10 && got(60) === -20 && got(40) === -20, `a near miss of the points goal costs a little, a big one 20 (69: ${got(69)}, 65: ${got(65)}, 40: ${got(40)})`);
const under = judge(pay, { points: 90, gamesPlayed: 84, madePlayoffs: true, roundsWon: 0, champion: false, payroll: 58.5e6, youthWithGames: 0 });
check(!under.met && under.delta < 0 && /floor/.test(under.detail), `the payroll goal fails under the floor: "${pay.text}" → ${under.detail}`);

console.log("\nIn the store");
// Edmonton (McDavid and Draisaitl, thin behind them) ranks near the bottom on a roster average, but isn't told to rebuild (B-62)
{
  const ps = allPlayers({ rosters: G().rosters, playerMods: G().playerMods, prospects: G().prospects, contracts: G().contracts, retired: G().retired, ltir: G().ltir });
  G().setTeam("EDM");
  ensureOwnerGoals();
  const og = G().owner.goals!;
  console.log(`  Edmonton: rank ${strengthRank("EDM", ps) + 1} of 32, ${eliteCount("EDM", ps)} elite skaters, tier ${og.tier}: ${og.goals.map((x) => x.text).join("; ")}`);
  check(og.tier !== "rebuild" && og.goals[0].kind === "playoffRounds", "a club built around two elite stars is asked to make the playoffs, not to rebuild");
  const vet = ps.find((p) => p.name === "Justin Faulk");
  if (vet) check(askMultFor(G(), { ...vet, team: "FA" }, "fa") != null, "and a veteran free agent will talk to it");
  useGm.setState((st) => ({ owner: { ...st.owner, goals: null } }));
}
G().setTeam("CHI");
const season = getSeason(G().seasonEpoch, G().seasonYear);
ensureOwnerGoals();
// the floor: strip payroll well under it and opening night has a task waiting
const floor = capFloorForYear(G().seasonYear);
const pool = () => allPlayers({ rosters: G().rosters, playerMods: G().playerMods, prospects: G().prospects, contracts: G().contracts, retired: G().retired, ltir: G().ltir });
const mine = pool().filter((p) => p.team === "CHI" && p.contract).sort((a, b) => b.contract!.capHit - a.contract!.capHit);
const rosters = { ...G().rosters };
for (const p of mine) { if (payrollOf(G(), pool()) < floor - 15e6) break; rosters[p.id] = "GONE_TEST"; useGm.setState({ rosters: { ...rosters } }); }
{ // an October market: veterans nobody kept and each club's best minor-leaguer (the test league starts with none)
  const contracts = { ...G().contracts };
  const others = pool().filter((p) => p.team && p.team !== "CHI" && p.team !== "FA" && p.team !== "GONE_TEST" && p.contract);
  const byTeam = new Map<string, typeof others>();
  for (const p of others) byTeam.set(p.team!, [...(byTeam.get(p.team!) ?? []), p]);
  const market = others.filter((p) => (p.age ?? 0) >= 32 && p.overall >= 75 && p.overall <= 88);
  for (const [, ps] of byTeam) { const m = splitRoster(ps, {}).minors.sort((a, b) => b.overall - a.overall)[0]; if (m) market.push(m); }
  for (const p of market) { rosters[p.id] = "FA"; contracts[p.id] = lapsedContract(p.contract!); }
  useGm.setState({ rosters: { ...rosters }, contracts });
  console.log(`  market: ${market.length} free agents, the best ${[...market].sort((a, b) => b.overall - a.overall).slice(0, 4).map((p) => `${p.name} ${p.pos}${p.overall} (${p.age})`).join(", ")}`);
}
const short = floorShortfall();
const t = tasksFor(G()).find((x) => x.kind === "floor");
console.log(`  payroll ${(payrollOf(G(), pool()) / 1e6).toFixed(1)}M against a ${(floor / 1e6).toFixed(1)}M floor: ${t?.title}`);
check(short > 0 && !!t, "a club under the floor has a task waiting before opening night");
const before = new Set(pool().filter((p) => p.team === "CHI").map((p) => p.id));
const beforeAssign = { ...G().assignments };
const preSim = { rosters: G().rosters, contracts: G().contracts, assignments: G().assignments, deadCap: G().deadCap, inbox: G().inbox };
const beforeNhl = new Set(splitRoster(pool().filter((p) => p.team === "CHI"), G().assignments).nhl.map((p) => p.id));
simTask(t!);
// simmed, the front office signs free agents to reach it (the user's call after the final beta pass), not a penalty
const added = pool().filter((p) => p.team === "CHI" && !before.has(p.id));
{ // B-64: each signs at his ask, and only the one that closes the gap is paid over it. B-65: whoever goes down to make room
  // plays the same job as the man signed, and is no better than him
  const job = (pos: string) => (pos === "G" ? "G" : pos === "D" ? "D" : pos === "C" ? "C" : "W");
  const order = G().inbox.find((m) => m.id === `floor-${G().seasonYear}-CHI`)?.body ?? "";
  const seq = [...added].sort((a, b) => order.indexOf(a.name) - order.indexOf(b.name));
  const over = seq.filter((p) => p.contract!.capHit > faAsk(p, G().seasonYear, 1).capHit + 25_000);
  check(over.length <= 1 && (over.length === 0 || over[0].id === seq.at(-1)!.id), `only the last signing is paid over his ask (${seq.map((p) => `${p.name} ${(p.contract!.capHit / 1e6).toFixed(2)}M, asked ${(faAsk(p, G().seasonYear, 1).capHit / 1e6).toFixed(2)}M`).join("; ")})`);
  const down = pool().filter((p) => before.has(p.id) && p.team === "CHI" && G().assignments[p.id] === "AHL" && beforeAssign[p.id] !== "AHL" && beforeNhl.has(p.id));
  console.log(`  sent down: ${down.map((p) => `${p.name} ${p.pos} ${p.overall}`).join(", ") || "nobody"}`);
  const fits = (["C", "W", "D", "G"] as const).every((j) => down.filter((p) => job(p.pos) === j).length <= added.filter((p) => job(p.pos) === j).length
    && down.filter((p) => job(p.pos) === j).every((d) => added.some((a) => job(a.pos) === j && a.overall >= d.overall)));
  check(fits, "each send-down plays the same job as a signing, and is rated no higher");
}
console.log(`  simmed: signed ${added.map((p) => `${p.name} (${(p.contract!.capHit / 1e6).toFixed(2)}M)`).join(", ")}; payroll now ${(payrollOf(G(), pool()) / 1e6).toFixed(1)}M`);
check(added.length > 0 && added.every((p) => p.contract?.yearsRemaining === 1 && G().assignments[p.id] === "NHL"), "simming it signs free agents to one-year deals, on the NHL roster");
check(floorShortfall() === 0 && !tasksFor(G()).some((x) => x.kind === "floor") && payrollOf(G(), pool()) >= floor && !(G().deadCap.CHI ?? []).some((c) => c.floor), "payroll reaches the floor with no penalty, and the task clears");
check(G().inbox.some((m) => m.id === `floor-${G().seasonYear}-CHI` && /salary floor/.test(m.body)), "and the inbox says who was signed");
// a full NHL roster (B-65): each signing sends down a man at his own job, no better than him, the one whose deal comes off
// the cap least, and the signings still close the gap
{
  const keep = { rosters: G().rosters, contracts: G().contracts, assignments: G().assignments, deadCap: G().deadCap, inbox: G().inbox };
  useGm.setState(preSim);
  const rs = { ...G().rosters }, cs = { ...G().contracts }, as = { ...G().assignments };
  const template = pool().find((p) => p.team === "CHI" && p.contract)!.contract!;
  const nhlNow = () => activeCount(splitRoster(pool().filter((p) => p.team === "CHI"), as).nhl);
  // as Pittsburgh's was (beta review B-66): a full NHL roster with two $4M depth deals at the bottom, and minor-leaguers
  // left to the coach, who move up when a spot opens
  let n4 = 0, extra = 0;
  for (const p of pool().filter((p) => p.team === "FA").sort((a, b) => a.overall - b.overall)) {
    const full = nhlNow() >= 23;
    if (full && extra >= 4) break;
    rs[p.id] = "CHI"; cs[p.id] = { ...template, capHit: !full && n4 < 2 ? 4_000_000 : 800_000, yearsTotal: 1, yearsRemaining: 1, clause: "none", extension: undefined };
    if (!full) { as[p.id] = "NHL"; if (n4 < 2) n4++; } else extra++;
    useGm.setState({ rosters: { ...rs }, contracts: { ...cs }, assignments: { ...as } });
  }
  const nhl0 = new Set(splitRoster(pool().filter((p) => p.team === "CHI"), G().assignments).nhl.map((p) => p.id));
  const short0 = floorShortfall();
  const r = G().reachFloor();
  const got = r.signed.map((x) => pool().find((p) => p.id === x.id)!);
  const nhl1 = new Set(splitRoster(pool().filter((p) => p.team === "CHI"), G().assignments).nhl.map((p) => p.id));
  const down = pool().filter((p) => nhl0.has(p.id) && !nhl1.has(p.id));
  console.log(`  full roster, ${(short0 / 1e6).toFixed(2)}M short: signed ${got.map((p) => `${p.name} ${p.pos}${p.overall} ${(p.contract!.capHit / 1e6).toFixed(2)}M`).join(", ")}; sent down ${down.map((p) => `${p.name} ${p.pos}${p.overall} ${((p.contract?.capHit ?? 0) / 1e6).toFixed(2)}M`).join(", ")}; penalty ${(r.penalty / 1e6).toFixed(2)}M`);
  // (who goes is the coach's call by forward, defence and goal unless the front office names someone, then by job)
  const grp = (pos: string) => (pos === "G" ? "G" : pos === "D" ? "D" : "F");
  check(down.length === got.length && (["F", "D", "G"] as const).every((j) => down.filter((p) => grp(p.pos) === j).length <= got.filter((p) => grp(p.pos) === j).length && down.filter((p) => grp(p.pos) === j).every((d) => got.some((a) => grp(a.pos) === j && a.overall >= d.overall))), "with the roster full, one man leaves the NHL roster per signing, at his position and rated no higher");
  check(down.every((p) => (p.contract?.capHit ?? 0) < 4_000_000), "and the $4M depth deals stay on it");
  check(r.penalty === 0 && floorShortfall() === 0, "and the signings still reach the floor");
  const over = got.filter((p) => p.contract!.capHit > faAsk(p, G().seasonYear, 1).capHit + 25_000);
  check(over.length <= 1 && (over.length === 0 || over[0].id === got.at(-1)!.id), "only the last of them is paid over his ask");
  const payroll = payrollOf(G(), pool());
  check(payroll >= floor && payroll - floor < (got.at(-1)?.contract?.capHit ?? 0), `payroll lands on the floor, not past it by a whole signing (${(payroll / 1e6).toFixed(2)}M against ${(floor / 1e6).toFixed(2)}M)`);
  check(got.every((p) => G().assignments[p.id] === "NHL"), "and no floor signing is sent down by a later one");
  useGm.setState(keep);
}
// with no one left worth signing, the rest is still paid as the penalty
{
  const keep = { rosters: G().rosters, contracts: G().contracts, assignments: G().assignments, deadCap: G().deadCap, inbox: G().inbox };
  const rs = { ...G().rosters };
  for (const p of pool().filter((p) => p.team === "CHI").sort((a, b) => (b.contract?.capHit ?? 0) - (a.contract?.capHit ?? 0)).slice(0, 8)) rs[p.id] = "RETIRED_TEST";
  for (const p of pool().filter((p) => p.team === "FA")) rs[p.id] = "RETIRED_TEST";
  useGm.setState({ rosters: rs });
  const r = G().reachFloor();
  check(r.signed.length === 0 && r.penalty > 0 && (G().deadCap.CHI ?? []).some((c) => c.floor) && payrollOf(G(), pool()) < floor, `with no free agents left, the ${(r.penalty / 1e6).toFixed(1)}M gap is the league penalty, which doesn't count as payroll`);
  useGm.setState(keep);
}

// a collapse: the first check-in comes a third of the way in
useGm.setState((s) => ({ owner: { ...s.owner, trust: 50 }, fans: { year: s.seasonYear, value: 8, day: 0 } }));
const third = Math.round(SEASON_GAMES / 3);
season.records.CHI = { ...season.records.CHI, gp: third, w: 3, l: third - 5, otl: 2, pts: 8 };
runOwnerCheckIn(season);
const c1 = G().owner.checkIns?.at(-1);
console.log(`  after ${third} games at 3-${third - 5}-2: trust 50 → ${G().owner.trust} (${c1?.note})`);
check(!!c1 && c1.mark === 1 && G().owner.trust <= 36 && !G().owner.fired, "the first check-in costs trust, but one bad third isn't a firing from 50");
runOwnerCheckIn(season);
check((G().owner.checkIns ?? []).length === 1, "each check-in runs once");
check(G().inbox.some((m) => m.id.startsWith("owner-checkin-")), "and it lands in your inbox");
season.records.CHI = { ...season.records.CHI, gp: Math.round(SEASON_GAMES * 2 / 3), w: 7, l: 45, otl: 4, pts: 18 };
runOwnerCheckIn(season);
console.log(`  two-thirds in at 7-45-4: trust ${G().owner.trust}; fired: ${!!G().owner.fired}`);
check(!!G().owner.fired && G().owner.fired!.midSeason === true, "a second collapse gets you fired mid-season");

// hired by another club partway through (beta review 2, B-27): judged on your own games, not on the old club's promise
{
  const { runOwnerReview } = await import("../src/ui/ownerOffice.ts");
  useGm.setState((s) => ({ press: { ...s.press, promise: { year: s.seasonYear, kind: "cup", team: "CHI" } } }));
  season.records.WPG = { ...season.records.WPG, gp: 55, w: 20, l: 31, otl: 4, pts: 44 };
  // three young Jets with 55 games each before you arrive
  {
    const kids = allPlayers(G()).filter((p) => p.team === "WPG" && (p.age ?? 99) <= 23).slice(0, 3);
    for (const p of kids) season.playerStats[p.id] = { ...(season.playerStats[p.id] ?? {}), id: p.id, team: "WPG", gp: 55 } as never;
    // and a veteran on LTIR, due back this season (his relief leaves payroll until he returns)
    const vet = allPlayers(G()).find((p) => p.team === "WPG" && (p.contract?.capHit ?? 0) > 3e6)!;
    useGm.setState((s) => ({ ltir: { ...(s.ltir ?? {}), [vet.id]: { team: "WPG", year: s.seasonYear, since: 20, relief: 3e6, seasonEnding: false } } }));
  }
  G().acceptJob({ tri: "WPG", years: 5, salary: 2.1e6, trust: 71 } as never);
  check(G().press.promise === null, "a promise made to the old owner leaves with you");
  ensureOwnerGoals();
  const g = G().owner.goals!;
  const compete = g.goals.find((x) => x.kind === "points");
  console.log(`  Winnipeg at 20-31-4: "${compete?.text}"`);
  check(g.team === "WPG" && g.from?.gp === 55 && compete?.kind === "points" && compete.points < 30, "the new owner's goals cover only the games left");
  // the payroll goal leaves a hire room for call-ups and players coming back (beta review 2 recheck)
  {
    const { payrollOf } = await import("../src/ui/ownerOffice.ts");
    const { capForYear } = await import("../src/engine/contracts.ts");
    const pg = g.goals.find((x) => x.kind === "payroll");
    const pay = payrollOf(G(), allPlayers(G())), cap = capForYear(G().seasonYear);
    console.log(`  payroll at the hire ${(pay / 1e6).toFixed(1)}M; goal: "${pg?.text}"`);
    check(!!pg && pg.kind === "payroll" && pg.max >= Math.min(cap, pay + 3e6 + 4e6 - 1e5), "a hire's payroll goal covers the player coming back from LTIR, plus about $4M of room (or the cap)");
  }
  // the youth goal counts only games since the hire, not the season's first 55
  {
    const { liveState } = await import("../src/ui/ownerOffice.ts");
    const { goalStatus } = await import("../src/engine/owner.ts");
    const yg = g.goals.find((x) => x.kind === "youth");
    const before = Object.values(season.playerStats).filter((st) => st.team === "WPG" && (g.from?.youth?.[st.id] ?? 0) > 0).length;
    const ls = liveState(season)!;
    const st = yg ? goalStatus(yg, ls) : null;
    console.log(`  ${before} young Jets had games before the hire; youth goal: ${st?.status ?? "none"} (${st?.note ?? ""})`);
    check(before > 0 && (!yg || (ls.youthGames.every((n) => n <= 0) && st?.status !== "met")), "a hire's youth goal counts only games played after the hire");
  }
  season.records.WPG = { ...season.records.WPG, gp: 62, pts: 48 };
  runOwnerCheckIn(season);
  check(!(G().owner.checkIns ?? []).some((c) => c.team === "WPG"), "no check-in for a mark passed before you arrived");
  // a decent finish from there: 13-12-4 (30 points in 29 games), so 74 on the season
  season.records.WPG = { ...season.records.WPG, gp: 84, w: 33, l: 43, otl: 8, pts: 74 };
  const phase = season.phase; season.phase = "complete";
  runOwnerReview(season);
  season.phase = phase;
  const r = G().owner.reviews.find((x) => x.team === "WPG")!;
  console.log(`  review: ${r.outcomes.map((o) => `${o.text} (${o.delta >= 0 ? "+" : ""}${o.delta})`).join("; ")}; trust ${r.trustBefore} → ${r.trustAfter}`);
  check(!!r && !r.outcomes.some((o) => /Cup|promise/i.test(o.text)), "the old club's Cup promise isn't in the new owner's review");
  check(r.outcomes.find((o) => /points/.test(o.text))?.met === true && !G().owner.fired, "your 30 points in 29 games meet the goal, and you keep the job");
}

console.log(fails ? `\n${fails} check(s) failed` : "\nall checks passed");
if (fails) process.exit(1);
