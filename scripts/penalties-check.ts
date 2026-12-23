/**
 * Penalties and fighting, headlessly: players' penalty habits come from their
 * real penalty minutes, calls follow the NHL's mix (double minors, majors,
 * bench minors, matching minors and 4-on-4, misconducts, penalty shots), the
 * tough guys do the fighting, nobody plays while he's in the box or after
 * he's thrown out, the referees even things up, and the Department of Player
 * Safety suspends players who then sit their club's games. Scoring and the
 * power play stay NHL-like.
 *
 * Run:  node --import tsx scripts/penalties-check.ts
 */
const mem = new Map<string, string>();
(globalThis as { localStorage?: unknown }).localStorage = {
  getItem: (k: string) => mem.get(k) ?? null, setItem: (k: string, v: string) => void mem.set(k, v), removeItem: (k: string) => void mem.delete(k),
  clear: () => mem.clear(), key: () => null, length: 0,
};
const { LEAGUE } = await import("../src/ui/league.ts");
const { buildSimTeam } = await import("../src/engine/roster.ts");
const { simulateGame } = await import("../src/engine/sim/engine.ts");
const { disciplineOf, disciplineLabel, pimPerGame } = await import("../src/engine/sim/discipline.ts");
const { boxAt } = await import("../src/engine/sim/penaltyBox.ts");
const { compactBox, expandTeam, unpackPens } = await import("../src/engine/season/boxscore.ts");
const { useGm, SEASON_SAVE_KEY } = await import("../src/ui/store.ts");
const { getSeason, simWith, saveSeason } = await import("../src/ui/season/seasonSession.ts");
const { simDay } = await import("../src/engine/season/season.ts");
const { suspendedIds, carryOver, reviewGame } = await import("../src/engine/season/safety.ts");
const { injuredSet: injSet } = await import("../src/engine/season/season.ts");
const { pimOf } = await import("../src/ui/penaltyText.ts");
type Res = import("../src/engine/sim/events.ts").SimResult;
type Team = ReturnType<typeof buildSimTeam>;

let fails = 0;
const check = (ok: boolean, what: string) => { if (!ok) fails++; console.log(`  ${ok ? "ok  " : "FAIL"} ${what}`); };
const f2 = (x: number) => x.toFixed(2), f1 = (x: number) => x.toFixed(1);

// --- habits from the real record -----------------------------------------------------
const byName = (n: string) => LEAGUE.players.find((p) => p.name === n)!;
const dOf = (n: string) => { const p = byName(n); return disciplineOf({ id: p.id, pos: p.pos, skater: p.skater }); };
const label = (n: string) => disciplineLabel(dOf(n))?.name ?? "none";
console.log(`  Olivier: ${label("Mathieu Olivier")}, Xhekaj: ${label("Arber Xhekaj")}, Tom Wilson: ${label("Tom Wilson")}, McDavid: ${label("Connor McDavid")}`);
check(dOf("Mathieu Olivier").fight > 0.5 && dOf("Arber Xhekaj").fight > 0.5 && dOf("Connor McDavid").fight === 0, "the willing fighters are the real ones (Olivier, Xhekaj), and McDavid doesn't fight");
const regulars = LEAGUE.players.filter((p) => p.skater && p.team && p.overall >= 65);
const labels: Record<string, number> = {};
for (const p of regulars) { const l = disciplineLabel(disciplineOf({ id: p.id, pos: p.pos, skater: p.skater }))?.name ?? "none"; labels[l] = (labels[l] ?? 0) + 1; }
console.log(`  ${regulars.length} NHL skaters: ${Object.entries(labels).sort((a, b) => b[1] - a[1]).map(([k, v]) => `${k} ${v}`).join(", ")}`);
check((labels.Enforcer ?? 0) >= 3 && (labels.Enforcer ?? 0) <= 0.06 * regulars.length && (labels.none ?? 0) >= 0.5 * regulars.length, "a few enforcers, most players unremarkable");

// --- a season of games ------------------------------------------------------------------
const teams = LEAGUE.teams.map((t) => buildSimTeam(LEAGUE.players, t));
const N = 1312;
let games = 0, pp = 0, ppg = 0, pim = 0, goals = 0, fights = 0, majors = 0, ps = 0, psg = 0, dbl = 0, fourOnFour = 0, misc = 0, bench = 0, att = 0;
let inBoxPlays = 0, ejectedPlays = 0, pimBooks = true, nextToFewer = 0, nextChances = 0;
const inf: Record<string, number> = {}, fighter: Record<number, number> = {}, simPim: Record<number, [number, number]> = {};
const per = [0, 0, 0];
const results: Res[] = [], psRes: Res[] = [];
for (let i = 0; i < N; i++) {
  const h = teams[i % 32], a = teams[(i * 7 + 5) % 32];
  if (h === a) continue;
  const r = simulateGame(h, a, 90000 + i); games++;
  if (r.events.some((e) => e.type === "penalty" && e.kind === "ps")) psRes.push(r);
  if (i < 60) results.push(r);
  pp += r.home.powerPlays + r.away.powerPlays; ppg += r.home.powerPlayGoals + r.away.powerPlayGoals; pim += r.home.pim + r.away.pim; goals += r.final.home + r.final.away;
  for (const b of [r.home, r.away]) for (const s of b.skaters) { const x = (simPim[s.id] ??= [0, 0]); x[0] += s.pim; x[1]++; }
  const ejected = new Map<number, number>();
  const called: Record<string, number> = { [r.home.teamId]: 0, [r.away.teamId]: 0 };
  const teamPim: Record<string, number> = { [r.home.teamId]: 0, [r.away.teamId]: 0 };
  for (const e of r.events) {
    if (e.type === "shot" || e.type === "goal") {
      const who = e.type === "goal" ? e.scorer : e.shooter;
      if (boxAt(r.events, e.clock - 0.5).some((p) => p.offender === who && p.endsAt > e.clock)) inBoxPlays++;
      if ((ejected.get(who) ?? Infinity) < e.clock) ejectedPlays++;
    }
    if (e.type !== "penalty") continue;
    teamPim[e.team] += pimOf(e) + (e.kind === "bench" ? e.minutes : 0);
    if (e.kind === "fight") { fights += 0.5; fighter[e.offender] = (fighter[e.offender] ?? 0) + 1; continue; }
    if (e.kind === "ps") { ps++; continue; }
    if (e.kind === "misconduct") { misc++; continue; }
    if (e.kind === "major") { majors++; if (e.ejected) ejected.set(e.offender, e.clock); }
    if (e.kind === "double") dbl++;
    if (e.kind === "bench") bench++;
    if (e.fourOnFour) fourOnFour += 0.5;
    if (e.infraction === "Goaltender interference") att++;
    if (!e.offsetting && e.kind !== "instigator") {
      per[Math.min(2, e.period - 1)]++;
      inf[e.infraction] = (inf[e.infraction] ?? 0) + 1;
      // the referees even it up: after one side's been called more, who gets the next one?
      const other = e.team === r.home.teamId ? r.away.teamId : r.home.teamId;
      if (called[e.team] !== called[other]) { nextChances++; if (called[e.team] < called[other]) nextToFewer++; }
      called[e.team]++;
    }
  }
  for (const b of [r.home, r.away]) if (Math.abs(teamPim[b.teamId] - b.pim) > 0) pimBooks = false;
}
const g = games;
console.log(`  ${g} games: ${f2(pp / g / 2)} power plays a club game (${f1((100 * ppg) / pp)}%), ${f2(pim / g / 2)} PIM, ${f2(goals / g / 2)} goals; ${f2(fights / g)} fights, ${f2(majors / g)} majors, ${f2(dbl / g)} double minors, ${f2(fourOnFour / g)} 4-on-4s, ${f2(misc / g)} misconducts, ${f2(ps / g)} penalty shots a game`);
check(pp / g / 2 >= 2.8 && pp / g / 2 <= 3.3 && (100 * ppg) / pp >= 18 && (100 * ppg) / pp <= 23, "power plays and the power play stay NHL-like (about 3 a club game, about 20%)");
check(pim / g / 2 >= 7 && pim / g / 2 <= 9.5 && goals / g / 2 >= 2.9 && goals / g / 2 <= 3.4, "penalty minutes NHL-like (7 to 9.5 a club game), scoring where it was");
check(fights / g >= 0.12 && fights / g <= 0.27, "fights about one game in five, as in today's NHL");
check(majors / g >= 0.02 && majors / g <= 0.08 && dbl / g >= 0.04 && dbl / g <= 0.16 && fourOnFour / g >= 0.1 && misc / g >= 0.03 && bench / g >= 0.02 && att / g >= 0.05, "the rest of the scoresheet: majors, double minors, 4-on-4 matching minors, misconducts, too many men, goaltender interference");
for (const e of psRes.flatMap((r) => r.events)) if (e.type === "goal" && e.penaltyShot) psg++;
check(ps / g >= 0.015 && ps / g <= 0.07, `penalty shots are rare: ${ps} in ${g} games (the NHL sees 30 to 50 a season)`);
check(psg >= 0.15 * ps && psg <= 0.55 * ps, `about a third of penalty shots go in: ${psg} of ${ps}`);
const tot = Object.values(inf).reduce((a, b) => a + b, 0), share = (k: string) => (100 * (inf[k] ?? 0)) / tot;
console.log(`  calls: ${Object.entries(inf).sort((a, b) => b[1] - a[1]).slice(0, 8).map(([k, v]) => `${k} ${f1((100 * v) / tot)}%`).join(", ")}; by period ${per.map((x) => `${Math.round((100 * x) / tot)}%`).join(" / ")}`);
check(share("Tripping") >= 10 && share("Hooking") >= 9 && share("Tripping") > share("Cross-checking") && share("Illegal check to the head") < 1.5, "the NHL's mix: tripping and hooking lead, head shots are rare");
check(per[1] > per[0] && per[1] > per[2], "more calls in the second period (the long change), fewer in the third");
check(nextToFewer / nextChances > 0.53, `referees even things up: the next call goes to the side called less ${f1((100 * nextToFewer) / nextChances)}% of the time`);
check(inBoxPlays === 0 && ejectedPlays === 0, `no one shoots from the penalty box or after he's thrown out (${inBoxPlays}, ${ejectedPlays})`);
{ // every penalty the engine can call has its own name in a saved box score (beta review B-71: a failed challenge read "Tripping")
  const { PEN_NAMES, compactBox, unpackPens } = await import("../src/engine/season/boxscore.ts");
  const { INFRACTIONS, ATTACKER_INFRACTIONS, SCRUM_INFRACTIONS } = await import("../src/engine/sim/discipline.ts");
  const { readFileSync } = await import("node:fs");
  const src = readFileSync(new URL("../src/engine/sim/engine.ts", import.meta.url), "utf8");
  const literal = [...src.matchAll(/penaltyEvent\((?:[^,"\n]+, ){3}"([^"]+)"/g)].map((m) => m[1]);
  const all = new Set([...INFRACTIONS.map((x) => x.name), ...ATTACKER_INFRACTIONS.map((x) => x.name), ...SCRUM_INFRACTIONS.flatMap(([a, b]) => [a, b]), ...literal]);
  const missing = [...all].filter((n) => !PEN_NAMES.includes(n));
  check(literal.some((n) => /unsuccessful challenge/.test(n)) && missing.length === 0, `every penalty the engine can call is named in saved box scores (${all.size} of them${missing.length ? `; missing: ${missing.join(", ")}` : ""})`);
  const failed = "Delay of game (unsuccessful challenge)";
  let wrong = 0, pens = 0;
  for (const r of results) {
    const called = r.events.filter((e) => e.type === "penalty"), read = unpackPens(compactBox(r));
    called.forEach((e, i) => { pens++; if (read[i]?.infraction !== e.infraction) wrong++; });
  }
  check(pens > 100 && wrong === 0, `and a box score reads back what was called (${pens} penalties in ${results.length} games)`);
  const base = compactBox(results[0]);
  const one = (inf: number) => unpackPens({ ...base, pens: [[2, 855, 0, 1, 2, inf, 6, 0, 0]] })[0].infraction;
  check(one(0) === failed && one(PEN_NAMES.indexOf(failed)) === failed && one(10) === "Too many men on the ice", "a failed challenge saved as Tripping before the fix reads right too, and too many men is left alone");
}
check(pimBooks, "a club's penalty minutes add up from its penalties (a major and a game misconduct is 15, a bench minor on the club)");

const nameOf = (id: number) => LEAGUE.players.find((p) => p.id === id)?.name ?? `#${id}`;
const scale = 82 / ((g * 2) / 32);
const top = Object.entries(fighter).sort((a, b) => b[1] - a[1]);
console.log(`  fights per 82 games: ${top.slice(0, 8).map(([id, v]) => `${nameOf(Number(id))} ${f1(v * scale)}`).join(", ")}; ${top.length} players fought`);
check(top[0][1] * scale >= 7 && top[0][1] * scale <= 20 && top.length >= 90, "the fight leaders have about 8 to 20 a season, and it's spread over a hundred-odd players");
const stars = LEAGUE.players.filter((p) => p.overall >= 92 && p.skater);
const starFights = stars.reduce((t, p) => t + (fighter[p.id] ?? 0), 0) * scale / stars.length;
const starTop = stars.map((p) => [p.name, (fighter[p.id] ?? 0) * scale] as const).filter((x) => x[1] > 0).sort((x, y) => y[1] - x[1]).slice(0, 3);
check(starFights < 1, `stars rarely fight: ${f2(starFights)} a season on average among the ${stars.length} best skaters (most: ${starTop.map(([n, v]) => `${n} ${f1(v)}`).join(", ")})`);
// simulated PIM tracks real PIM
const pairs = Object.entries(simPim).filter(([, v]) => v[1] >= 30).map(([id, v]) => { const p = LEAGUE.players.find((x) => x.id === Number(id))!; return [v[0] / v[1], pimPerGame({ id: p.id, pos: p.pos, skater: p.skater })]; });
const mean = (xs: number[]) => xs.reduce((a, b) => a + b, 0) / xs.length;
const mx = mean(pairs.map((p) => p[0])), my = mean(pairs.map((p) => p[1]));
const corr = pairs.reduce((t, [x, y]) => t + (x - mx) * (y - my), 0) / Math.sqrt(pairs.reduce((t, [x]) => t + (x - mx) ** 2, 0) * pairs.reduce((t, [, y]) => t + (y - my) ** 2, 0));
check(corr > 0.5, `players' penalty minutes follow their real ones (correlation ${f2(corr)} over ${pairs.length} players)`);

// --- an undisciplined lineup pays for it ---------------------------------------------------
const buf = teams[LEAGUE.teams.findIndex((t) => t.tri === "BUF")], tbl = teams[LEAGUE.teams.findIndex((t) => t.tri === "TBL")];
const withPen = (t: Team, k: number): Team => { const players = new Map(t.players); for (const [id, p] of players) players.set(id, { ...p, disc: { ...p.disc, pen: p.disc.pen * k } }); return { ...t, players }; };
const ppAgainst = (t: Team) => { let n = 0; for (let i = 0; i < 400; i++) n += simulateGame(t, tbl, 61000 + i).away.powerPlays; return n / 400; };
const clean = ppAgainst(withPen(buf, 0.7)), dirty = ppAgainst(withPen(buf, 1.4));
check(dirty > clean + 0.6, `an undisciplined lineup gives the other side more power plays (${f2(dirty)} a game against ${f2(clean)})`);

// --- the scoresheet survives the save -----------------------------------------------------
const withPens = results.find((r) => r.events.some((e) => e.type === "penalty" && e.kind === "fight"))!;
const cb = JSON.parse(JSON.stringify(compactBox(withPens)));
const info = (id: number) => ({ name: nameOf(id), pos: "C" as const });
const exp = expandTeam(cb.h, info, cb.pens.filter((p: number[]) => p[2] === 0));
const live = withPens.home.skaters.reduce((t, s) => t + s.pim, 0);
check(exp.skaters.reduce((t, s) => t + s.pim, 0) === live && cb.pens.length === withPens.events.filter((e) => e.type === "penalty").length, "a saved box score keeps every penalty and each player's minutes");

// --- penalty shots and awarded goals ---------------------------------------------------------
// every penalty shot is taken by the man fouled, on the fouling club's goalie, at the moment of the foul, and it goes in the box score as such
type Ev = Res["events"][number];
const attemptOf = (r: Res, p: Extract<Ev, { type: "penalty" }>) => r.events.find((e): e is Extract<Ev, { type: "shot" | "goal" }> =>
  (e.type === "shot" || e.type === "goal") && !!e.penaltyShot && e.clock === p.clock);
let psPaired = 0, psSaved = 0, psBoxed = 0, psTotal = 0;
for (const r of psRes) {
  const box = compactBox(r);
  const back = unpackPens(JSON.parse(JSON.stringify(box)));
  for (const p of r.events) {
    if (p.type !== "penalty" || p.kind !== "ps") continue;
    psTotal++;
    const a = attemptOf(r, p);
    const goalies = (p.team === r.home.teamId ? r.home : r.away).goalies.map((x) => x.id);
    const shooter = a ? (a.type === "goal" ? a.scorer : a.shooter) : -1;
    if (a && shooter === p.drawnBy && a.team !== p.team && goalies.includes(a.goalie) && p.minutes === 0) psPaired++;
    if (a?.type === "shot" && a.result === "save") psSaved++;
    const sec = Math.round(p.clock - (p.period - 1) * 1200);
    const saved = back.find((x) => x.kind === "ps" && x.sec === sec && x.offender === p.offender && x.drawnBy === p.drawnBy);
    const flagged = a?.type !== "goal" || box.goals.some((g) => g[1] === sec && g[3] === a.scorer && g[7] === 2);
    if (saved && flagged) psBoxed++;
  }
}
check(psTotal > 0 && psPaired === psTotal, `each penalty shot is taken by the player fouled, on the other club's goalie, when the foul is called (${psPaired} of ${psTotal})`);
check(psSaved + psg === psTotal, `a penalty shot is either scored or saved, never missed or blocked (${psSaved} saved, ${psg} scored)`);
check(psBoxed === psTotal, `the saved box score keeps each penalty shot, who was fouled, and the goals marked PS (${psBoxed} of ${psTotal})`);

// the same foul with the goalie pulled: the goal is awarded. Rare (none in 30,000 ordinary games), so search among clubs that can't keep their sticks down.
const wild = teams.map((t) => withPen(t, 6));
let awardRes: Res | null = null;
for (let k = 0; k < 20000 && !awardRes; k++) {
  const i = k, h = wild[i % 32], a = wild[(i * 7 + 5) % 32];
  if (h === a) continue;
  const r = simulateGame(h, a, 300000 + i);
  if (r.events.some((e) => e.type === "penalty" && e.kind === "awarded")) awardRes = r;
}
if (!awardRes) check(false, "found a game with an awarded goal (searched 20,000)");
else {
  const r = awardRes;
  const p = r.events.find((e): e is Extract<Ev, { type: "penalty" }> => e.type === "penalty" && e.kind === "awarded")!;
  const goal = r.events.find((e): e is Extract<Ev, { type: "goal" }> => e.type === "goal" && !!e.awarded)!;
  const att = p.team === r.home.teamId ? r.away : r.home, def = p.team === r.home.teamId ? r.home : r.away;
  const scorerBox = att.skaters.find((s) => s.id === goal?.scorer);
  const onGoal = r.events.filter((e) => (e.type === "shot" && e.team === att.teamId && e.result === "save") || (e.type === "goal" && e.team === att.teamId && !e.awarded)).length;
  const gaDef = def.goalies.reduce((t, x) => t + x.goalsAgainst, 0);
  const goalsAgainst = r.events.filter((e) => e.type === "goal" && e.team === att.teamId && !e.emptyNet).length;
  console.log(`  awarded goal: ${nameOf(goal.scorer)} for ${att.teamId}, hauled down by ${nameOf(p.offender)} (${p.infraction.toLowerCase()}), ${Math.floor((goal.clock % 1200) / 60)}:${String(Math.round(goal.clock % 60)).padStart(2, "0")} of period ${goal.period}`);
  check(!!goal && goal.clock === p.clock && goal.scorer === p.drawnBy && goal.assists.length === 0 && !!goal.emptyNet && p.minutes === 0,
    "with the goalie pulled, the player fouled is awarded the goal (unassisted, into the empty net) and no one goes to the box");
  check(att.shots === onGoal && gaDef === goalsAgainst && (scorerBox?.goals ?? 0) >= 1, `an awarded goal counts for the scorer but isn't a shot, and isn't on the goalie (${att.shots} shots, ${gaDef} goals against)`);
  const box = compactBox(r), back = unpackPens(JSON.parse(JSON.stringify(box)));
  const sec = Math.round(p.clock - (p.period - 1) * 1200);
  const exp2 = expandTeam(p.team === r.home.teamId ? box.h : box.a, info, (box.pens ?? []).filter((x) => x[2] === (p.team === r.home.teamId ? 0 : 1)));
  check(box.goals.some((g) => g[1] === sec && g[3] === goal.scorer && g[7] === 3) && back.some((x) => x.kind === "awarded" && x.drawnBy === p.drawnBy)
    && (exp2.skaters.find((s) => s.id === p.offender)?.pim ?? 0) === def.skaters.find((s) => s.id === p.offender)!.pim && pimOf(p) === 0,
    "the saved box score marks it an awarded goal, and the foul adds no penalty minutes");
}

// --- the Department of Player Safety ---------------------------------------------------------
const G = () => useGm.getState();
G().setTeam("BOS");
getSeason(G().seasonEpoch, G().seasonYear);
let playedSuspended = 0, served = 0;
simWith((s) => {
  while (s.phase === "regular") {
    const out = suspendedIds(s.suspensions);
    simDay(s, (_g, res) => { for (const b of [res.home, res.away]) for (const sk of b.skaters) if (out.has(sk.id) && sk.toiSeconds > 0) playedSuspended++; });
  }
});
const season = getSeason(G().seasonEpoch, G().seasonYear);
const rulings = season.suspensions ?? [];
const susp = rulings.filter((r) => r.games > 0), fines = rulings.filter((r) => r.games === 0);
served = susp.filter((r) => r.left === 0).length;
console.log(`  a season: ${susp.length} suspensions (${susp.reduce((t, r) => t + r.games, 0)} games; ${susp.filter((r) => r.repeat).length} repeat offenders, ${susp.filter((r) => r.auto).length} automatic), ${fines.length} fines`);
check(susp.length >= 12 && susp.length <= 60, "a season brings a few dozen suspensions, as in the NHL");
check(playedSuspended === 0 && served >= susp.length - 6, `suspended players sit their club's games until they've served them (${playedSuspended} games played while suspended; ${served} of ${susp.length} served)`);
check(susp.every((r) => r.games >= 1 && r.games <= 15) && susp.some((r) => r.games >= 2), "most suspensions are short; some are longer");
saveSeason();
const raw = JSON.parse(mem.get(SEASON_SAVE_KEY) ?? "{}");
check(Array.isArray(raw.suspensions) && raw.suspensions.length === rulings.length, "the save keeps the rulings");
// --- into next season ----------------------------------------------------------------------------
const Y = season.year;
const sus = (id: number, left: number, games: number, year: number) => ({ playerId: id, name: `#${id}`, team: "BOS", year, day: 100, infraction: "Boarding", games, left });
const carried = carryOver([sus(1, 2, 3, Y), sus(2, 0, 2, Y), sus(3, 0, 2, Y - 1), sus(4, 0, 0, Y), sus(5, 1, 4, Y - 1)], Y, Y + 1);
check(carried.map((x) => x.playerId).join() === "1,2,5", "a new season inherits the games still to serve, and last season's suspensions (fines and older ones drop off)");
// a player suspended last season is a repeat offender
let repeatOk = 0, firstOk = 0;
for (const r of results) {
  for (const e of r.events) {
    if (e.type !== "penalty" || e.kind !== "major") continue;
    for (let k = 0; k < 6; k++) {
      const fresh = reviewGame(r, 50, 1000 + k, [], Y + 1).find((x) => x.playerId === e.offender && x.games > 0);
      const again = reviewGame(r, 50, 1000 + k, [sus(e.offender, 0, 2, Y)], Y + 1).find((x) => x.playerId === e.offender && x.games > 0);
      if (fresh && !fresh.repeat) firstOk++;
      if (again && again.repeat) repeatOk++;
    }
  }
}
check(firstOk > 0 && repeatOk > 0, `last season's suspension makes him a repeat offender this season (${repeatOk} rulings as a repeat offender, ${firstOk} as a first offender)`);
// the rollover itself: the next season opens with him out
const bad = Object.values(season.playerStats).find((x) => x.team === "BOS" && x.pos !== "G")!;
(season.suspensions ??= []).push(sus(bad.id, 3, 5, Y)); // three games left when the season ends
useGm.setState({ seasonYear: Y + 1, seasonEpoch: G().seasonEpoch + 1 });
const next = getSeason(G().seasonEpoch, Y + 1);
check(next.year === Y + 1 && (next.suspensions ?? []).some((x) => x.playerId === bad.id && x.left === 3) && injSet(next, next.schedule[0].day).has(bad.id), `the next season opens with ${bad.name} still suspended (3 games to go)`);
console.log(fails ? `\n${fails} check(s) failed` : "\nall checks passed");
