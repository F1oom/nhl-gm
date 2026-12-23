/**
 * Back-to-backs and goalie starts, headlessly: a schedule that shares out
 * back-to-backs (and leaves saved seasons' dates alone), tired legs on the
 * second night, goalies who start both nights playing worse, each club's
 * coach picking its starter by workload over a full season, your own call in
 * goal, and the save keeping it all.
 *
 * Run:  node --import tsx scripts/rest-check.ts
 */
const mem = new Map<string, string>();
(globalThis as { localStorage?: unknown }).localStorage = {
  getItem: (k: string) => mem.get(k) ?? null, setItem: (k: string, v: string) => void mem.set(k, v), removeItem: (k: string) => void mem.delete(k),
  clear: () => mem.clear(), key: () => null, length: 0,
};
const { LEAGUE } = await import("../src/ui/league.ts");
const { generateSchedule } = await import("../src/engine/season/schedule.ts");
const { useGm, SEASON_SAVE_KEY } = await import("../src/ui/store.ts");
const { getSeason, newSeason, simWith, saveSeason, setGoalieCall } = await import("../src/ui/season/seasonSession.ts");
const { simDay, tonightsGoalies, prepareGame } = await import("../src/engine/season/season.ts");
const { restBefore, goalieFatigue } = await import("../src/engine/season/rest.ts");
type Res = import("../src/engine/sim/events.ts").SimResult;
type Game = import("../src/engine/season/types.ts").ScheduledGame;

let fails = 0;
const check = (ok: boolean, what: string) => { if (!ok) fails++; console.log(`  ${ok ? "ok  " : "FAIL"} ${what}`); };
const pct = (a: number, b: number) => (b ? (100 * a) / b : NaN);
const f1 = (x: number) => x.toFixed(1);

// --- the schedule --------------------------------------------------------------
const b2bs = (games: Game[]) => {
  const days = new Map<string, number[]>();
  for (const g of games) for (const t of [g.homeTri, g.awayTri]) (days.get(t) ?? days.set(t, []).get(t)!).push(g.day);
  let three = 0;
  const n = [...days.values()].map((d) => { d.sort((a, b) => a - b); let k = 0; for (let i = 1; i < d.length; i++) { if (d[i] - d[i - 1] === 1) k++; if (i >= 2 && d[i] - d[i - 2] === 2) three++; } return k; });
  return { min: Math.min(...n), max: Math.max(...n), three };
};
for (const [seed, year] of [[2027001, 2027], [424242, 2029]] as const) {
  const s = b2bs(generateSchedule(LEAGUE.teams, seed, year));
  check(s.min >= 11 && s.max <= 18 && s.three <= 3, `${year}: every club gets its share of back-to-backs (${s.min} to ${s.max}; NHL clubs play about 12 to 16), and three nights running is rare (${s.three}, only where the last nights of the season are crammed)`);
}
const old = b2bs(generateSchedule(LEAGUE.teams, 2026001, 2026, true)), fair = b2bs(generateSchedule(LEAGUE.teams, 2026001, 2026));
check(fair.min >= 11 && fair.max <= 18 && old.min < fair.min, `a new 2026-27 season shares them out too (${fair.min} to ${fair.max}, where the old dates ran ${old.min} to ${old.max})`);
const legacyA = generateSchedule(LEAGUE.teams, 2026001, 2026, true), legacyB = generateSchedule(LEAGUE.teams, 2026001, 2026, true);
check(legacyA.length === legacyB.length && legacyA.every((g, i) => g.id === legacyB[i].id && g.day === legacyB[i].day), "a season saved before keeps its original dates, game for game");

// --- a season --------------------------------------------------------------------
const G = () => useGm.getState();
G().setTeam("TOR");
const season = getSeason(G().seasonEpoch, G().seasonYear);
check(season.nights === 2, "a new season is dated the new way");

// your call in goal for the first game
const first = season.schedule.find((g) => g.homeTri === "TOR" || g.awayTri === "TOR")!;
const torTeam = season.simTeams.get("TOR")!;
const backup = torTeam.lineup.backup!;
setGoalieCall(first.id, backup);
const preview = tonightsGoalies(season, first);
const mineP = first.homeTri === "TOR" ? preview.home : preview.away;
check(mineP?.id === backup && mineP.yours, `your call in goal sticks: the backup starts the opener (${torTeam.players.get(backup)?.name})`);
const setup = prepareGame(season, first);
check((first.homeTri === "TOR" ? setup.home : setup.away).lineup.starter === backup, "and the game itself puts him in net");

interface Row { game: Game; res: Res; b2b: [boolean, boolean]; rested: [boolean, boolean]; starter: [number, number]; startedYesterday: [boolean, boolean]; previewOk: boolean }
const rows: Row[] = [];
let previewMiss = 0;
const collect: Parameters<typeof simWith>[0] = (s) => {
  while (s.phase === "regular") {
    const day = s.schedule[s.nextGame]?.day;
    // before the night: each game's rest and the goalies the coaches will pick
    const tonight = s.schedule.filter((g) => g.day === day && !g.result);
    const pre = new Map(tonight.map((g) => {
      const rh = restBefore(s, g.homeTri, g), ra = restBefore(s, g.awayTri, g);
      const p = tonightsGoalies(s, g);
      const yest = (id: number | undefined) => id != null && (s.starts?.[id] ?? []).includes(g.day - 1);
      return [g.id, { b2b: [rh.b2b, ra.b2b] as [boolean, boolean], rested: [(rh.daysOff ?? 9) >= 1, (ra.daysOff ?? 9) >= 1] as [boolean, boolean], p, yest: [yest(p.home?.id), yest(p.away?.id)] as [boolean, boolean] }];
    }));
    simDay(s, (g, res) => {
      const x = pre.get(g.id)!;
      const st = (b: Res["home"]) => [...b.goalies].sort((p, q) => q.toiSeconds - p.toiSeconds)[0]?.id ?? 0;
      const starter: [number, number] = [s.starts ? Number(Object.keys(s.starts).find((id) => s.starts![Number(id)].includes(g.day) && res.home.goalies.some((q) => q.id === Number(id)))) : st(res.home), s.starts ? Number(Object.keys(s.starts).find((id) => s.starts![Number(id)].includes(g.day) && res.away.goalies.some((q) => q.id === Number(id)))) : st(res.away)];
      const ok = starter[0] === x.p.home?.id && starter[1] === x.p.away?.id;
      if (!ok) previewMiss++;
      rows.push({ game: g, res, b2b: x.b2b, rested: x.rested, starter, startedYesterday: x.yest, previewOk: ok });
    });
  }
};
simWith(collect);
check(previewMiss === 0, `the goalie shown before a game is the one who starts it (${rows.length - previewMiss} of ${rows.length})`);



// starts by workload
const starts = season.startCount ?? {};
const byLoad: Record<string, number[]> = { heavy: [], normal: [], split: [] };
for (const [tri, t] of season.simTeams) { void tri; const id = t.lineup.starter; if (id != null && starts[id] != null) byLoad[t.tactics.goalieWorkload].push(starts[id]); }
const avg = (xs: number[]) => xs.reduce((a, b) => a + b, 0) / (xs.length || 1);
console.log(`  the No. 1 goalie's starts out of 84: heavy workload ${byLoad.heavy.length ? f1(avg(byLoad.heavy)) : "-"} (${byLoad.heavy.length} clubs), normal ${byLoad.normal.length ? f1(avg(byLoad.normal)) : "-"} (${byLoad.normal.length}), split ${byLoad.split.length ? f1(avg(byLoad.split)) : "-"} (${byLoad.split.length})`);
console.log(`    (each club: heavy ${[...byLoad.heavy].sort((x, y) => x - y).join(" ")}; normal ${[...byLoad.normal].sort((x, y) => x - y).join(" ")})`);
const all = [...byLoad.heavy, ...byLoad.normal, ...byLoad.split];
check(all.length >= 25 && Math.max(...all) <= 76 && avg(all) >= 50 && avg(all) <= 66, `No. 1 goalies start about as many games as in the NHL: ${Math.min(...all)} to ${Math.max(...all)}, ${f1(avg(all))} on average (an 82-game NHL season: about 50 to 65, workhorses near 70)`);
// medians, and only No. 1s who missed under 10 days hurt: which No. 1s get hurt (a club loses about 11 of his
// starts on average) otherwise swamps the policy's own gap of several starts
const median = (xs: number[]) => { const v = [...xs].sort((x, y) => x - y); return v.length ? (v[(v.length - 1) >> 1] + v[v.length >> 1]) / 2 : 0; };
const hurtDays = (id: number) => (season.injuryLog ?? []).filter((i) => i.playerId === id).reduce((t, i) => t + Math.max(0, i.returnDay - i.day), 0);
const healthyBy: Record<string, number[]> = { heavy: [], normal: [], split: [] };
for (const [, t] of season.simTeams) { const id = t.lineup.starter; if (id != null && starts[id] != null && hurtDays(id) < 10) healthyBy[t.tactics.goalieWorkload].push(starts[id]); }
console.log(`    (healthy No. 1s: heavy ${healthyBy.heavy.join(" ")}; normal ${healthyBy.normal.join(" ")})`);
if (healthyBy.heavy.length && healthyBy.normal.length) check(median(healthyBy.heavy) > median(healthyBy.normal), `a heavy workload means more starts for a healthy No. 1 (medians ${median(healthyBy.heavy)} and ${median(healthyBy.normal)})`);
if (byLoad.split.length && byLoad.normal.length) check(avg(byLoad.split) < avg(byLoad.normal), "a split means fewer");

const games = rows.length, goals = rows.reduce((t, r) => t + r.res.final.home + r.res.final.away, 0);
check(goals / games / 2 >= 2.9 && goals / games / 2 <= 3.4, `league scoring stays where it was (${(goals / games / 2).toFixed(2)} goals a club game)`);
check(goalieFatigue([10], 11, 60).penalty > goalieFatigue([10], 11, 90).penalty && goalieFatigue([5], 11, 75).penalty === 0, "less stamina means a bigger toll for starting both nights; a few days off means none");

// --- the save -----------------------------------------------------------------
saveSeason();
const raw = JSON.parse(mem.get(SEASON_SAVE_KEY) ?? "{}");
check(raw.nights === 2 && raw.starts && raw.startCount && raw.goalieRun, "the save keeps the new dates and every goalie's starts");
getSeason(G().seasonEpoch + 1, G().seasonYear); // drop the season in memory...
const back = getSeason(G().seasonEpoch, G().seasonYear); // ...and load the saved one
check(back.nights === 2 && JSON.stringify(back.startCount) === JSON.stringify(season.startCount) && back.schedule.every((g, i) => g.day === season.schedule[i].day), "and loading it brings back the same dates and starts");
// a second season, for the goalies: one season's shots are too few to see a few points of save percentage
const firstSeason = rows.length;
const again = newSeason(G().seasonEpoch, G().seasonYear);
again.seed = (again.seed ^ 0x5eed) >>> 0;
simWith(collect);
console.log(`  (and a second season for the goalies: ${rows.length - firstSeason} more games)`);
// goalies who start both nights
let svB = 0, saB = 0, svR = 0, saR = 0, b2bNights = 0, backupGot = 0;
const both: { id: number; sv: number; sa: number }[] = [], fresh: typeof both = [];
for (const r of rows) for (const side of [0, 1] as const) {
  const box = side ? r.res.away : r.res.home;
  const g = box.goalies.find((q) => q.id === r.starter[side]);
  if (!g) continue;
  (r.startedYesterday[side] ? both : fresh).push({ id: g.id, sv: g.saves, sa: g.shotsAgainst });
  if (r.b2b[side]) { b2bNights++; if (!r.startedYesterday[side]) backupGot++; }
}
// the same goalies on both kinds of night (against everyone else it would mix in the backups, who are worse anyway)
const twice = new Set(both.map((x) => x.id));
for (const x of both) { svB += x.sv; saB += x.sa; }
for (const x of fresh) if (twice.has(x.id)) { svR += x.sv; saR += x.sa; }
const svPctB = svB / saB, svPctR = svR / saR;
console.log(`  save percentage: ${svPctB.toFixed(3)} for goalies starting both nights (${saB} shots), ${svPctR.toFixed(3)} for the same goalies otherwise (${saR})`);
check(svPctR - svPctB >= 0.005, "a goalie who started last night stops fewer pucks");
check(b2bNights > 600 && pct(backupGot, b2bNights) >= 55, `most second nights go to a fresh goalie (${f1(pct(backupGot, b2bNights))}% of ${b2bNights})`);

// tired clubs against rested ones, over five seasons (one has about 270 such games, where luck alone moves the wins three points either way)
{
  let w = 0, n = 0, xf = 0, xa = 0;
  const tally = () => {
    for (const r of rows) for (const side of [0, 1] as const) {
      const other = side ? 0 : 1;
      if (!r.b2b[side] || r.b2b[other] || !r.rested[other]) continue;
      const me = side ? r.res.away : r.res.home, them = side ? r.res.home : r.res.away;
      n++; if (r.res.winner === me.teamId) w++;
      xf += me.adv?.xgf ?? 0; xa += them.adv?.xgf ?? 0;
    }
  };
  tally();
  const random = Math.random;
  for (let k = 1; k <= 4; k++) { Math.random = () => (k * 7919) / 1e6; const s = newSeason(9000 + k, G().seasonYear); Math.random = random; rows.length = 0; collect(s); tally(); }
  console.log(`  on the second night of a back-to-back against a rested club: ${n} games, won ${f1(pct(w, n))}%, ${f1(pct(xf, xf + xa))}% of the expected goals at 5-on-5`);
  check(n > 1000 && pct(w, n) >= 39 && pct(w, n) <= 48 && pct(xf, xf + xa) < 49.5, "tired clubs lose more than they win, as in the NHL (about 45%), and get fewer of the chances");
}

console.log(fails ? `\n${fails} check(s) failed` : "\nall checks passed");
