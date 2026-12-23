/**
 * Injuries and the medical room, headlessly: injury types by position, the
 * trainer's effect on recovery and estimates, a season's injury load, LTIR
 * (eligibility, the relief limit, season-ending full relief, activation only
 * under the cap), rushing a player back, AI clubs using LTIR, and older saves
 * getting a medical staff.
 *
 * Run:  node --import tsx scripts/medical-check.ts
 */
const mem = new Map<string, string>();
(globalThis as { localStorage?: unknown }).localStorage = {
  getItem: (k: string) => mem.get(k) ?? null, setItem: (k: string, v: string) => void mem.set(k, v), removeItem: (k: string) => void mem.delete(k),
  clear: () => mem.clear(), key: () => null, length: 0,
};
const { Rng } = await import("../src/engine/sim/rng.ts");
const M = await import("../src/engine/medical.ts");
const { makeInjury } = await import("../src/engine/season/injuries.ts");

let fails = 0;
const check = (ok: boolean, what: string) => { if (!ok) fails++; console.log(`  ${ok ? "ok  " : "FAIL"} ${what}`); };
const avg = (xs: number[]) => xs.reduce((a, b) => a + b, 0) / (xs.length || 1);

// injury types by position
const rng = new Rng(5);
const share = (pos: string, label: string) => { let n = 0; for (let i = 0; i < 20000; i++) if (M.pickInjury(pos, [], rng).label === label) n++; return n / 20000; };
const gG = share("G", "groin strain"), fG = share("C", "groin strain"), dH = share("D", "broken hand"), fH = share("C", "broken hand");
console.log(`  groin strains: goalies ${(gG * 100).toFixed(1)}%, forwards ${(fG * 100).toFixed(1)}%; broken hands: defencemen ${(dH * 100).toFixed(1)}%, forwards ${(fH * 100).toFixed(1)}%`);
check(gG > fG * 2 && dH > fH * 1.5, "goalies strain groins, defencemen break hands blocking shots");
check(M.pickInjury("C", ["concussion"], new Rng(1)) && share("C", "concussion") < (() => { let n = 0; const r = new Rng(9); for (let i = 0; i < 20000; i++) if (M.pickInjury("C", ["concussion"], r).label === "concussion") n++; return n / 20000; })(), "a second concussion is likelier than the first");

// the trainer
const c = { id: 1, name: "X", team: "TOR", pos: "C" };
const dur = (rating: number) => { const r = new Rng(77); const m = M.medicalOf(rating, 60); return avg(Array.from({ length: 4000 }, () => { const i = makeInjury(c, 0, r, m, [], M.typeOf("MCL sprain")); return i.returnDay - (i.setbackDay ? i.returnDay - i.setbackDay : 0); })); };
const elite = dur(95), vacant = dur(30);
console.log(`  an MCL sprain heals in ${elite.toFixed(1)} days with an elite trainer, ${vacant.toFixed(1)} with nobody`);
check(elite < vacant * 0.85, "a good trainer gets players back sooner");
let covered = 0, n = 0, widthElite = 0, widthBad = 0;
for (const rt of [95, 40]) { const r = new Rng(3); const m = M.medicalOf(rt, 60); for (let i = 0; i < 2000; i++) { const inj = makeInjury(c, 0, r, m, []); if (inj.setbackDay) continue; n++; const base = inj.returnDay; if (inj.est![0] <= base && base <= inj.est![1]) covered++; const w = (inj.est![1] - inj.est![0]) / base; if (rt === 95) widthElite += w; else widthBad += w; } }
check(covered === n, "the trainer's range always holds the truth (setbacks aside)");
check(widthElite < widthBad, "a better trainer gives a tighter estimate");
check(M.rangeLabel([2, 5]) === "Day-to-day" && M.rangeLabel([21, 35]) === "3-5 weeks" && M.rangeLabel([150, 200]).includes("months"), `estimates read like a club's (${M.rangeLabel([21, 35])}, ${M.rangeLabel([150, 200])})`);

// LTIR rules
check(M.ltirLimit(2026, 104e6) === 3_973_228, "the 2026-27 LTIR relief limit is $3,973,228");
check(M.ltirRelief(10e6, 3_973_228, false) === 3_973_228 && M.ltirRelief(10e6, 3_973_228, true) === 10e6 && M.ltirRelief(2e6, 3_973_228, false) === 2e6, "relief is capped at the limit, unless he's out for the season");

// a season
const { useGm, capUsedFor, currentCap } = await import("../src/ui/store.ts");
const { getSeason, simWith, syncSeason } = await import("../src/ui/season/seasonSession.ts");
const { simDay, currentDay, injuredSet } = await import("../src/engine/season/season.ts");
const { allPlayers, LEAGUE } = await import("../src/ui/league.ts");
const { tasksFor, simTask } = await import("../src/ui/tasks.ts");
const { splitRoster, activeCount, onReserve, NHL_ROSTER_MAX } = await import("../src/engine/minors.ts");
const med = await import("../src/ui/medicalOffice.ts");
const G = () => useGm.getState();
G().setTeam("TOR");
const season = getSeason(G().seasonEpoch, G().seasonYear);
const capOf = (tri: string) => capUsedFor(tri, allPlayers(G()), G().assignments, G().teamTri, G().deadCap);
let placed: { id: number; before: number; after: number; relief: number; seasonEnding: boolean } | null = null, rushedId: number | null = null, rushedDay = 0;
while (season.phase === "regular" && currentDay(season) < 120) {
  simWith((s) => { const stop = currentDay(s) + 5; while (s.phase === "regular" && currentDay(s) < stop) simDay(s); });
  const today = currentDay(season);
  for (const i of Object.values(season.injuries)) {
    if (allPlayers(G()).find((p) => p.id === i.playerId)?.team !== "TOR" || i.returnDay <= today) continue;
    if (!placed && med.ltirCheck(season, i.playerId).ok) { const before = capOf("TOR"); const err = med.placeOnLtir(season, i.playerId); if (!err) placed = { id: i.playerId, before, after: capOf("TOR"), relief: G().ltir[i.playerId].relief, seasonEnding: G().ltir[i.playerId].seasonEnding }; }
    else if (rushedId === null && med.rushInfo(season, i.playerId).ok) {
      syncSeason(season);
      const before = season.simTeams.get("TOR")!.players.get(i.playerId)?.offense ?? 0;
      if (!med.rushBack(season, i.playerId)) {
        rushedId = i.playerId; rushedDay = currentDay(season);
        syncSeason(season);
        const after = season.simTeams.get("TOR")!.players.get(i.playerId)?.offense ?? 0;
        console.log(`  rushing ${i.name} back from a ${i.type}: dresses tonight, offence ${before.toFixed(1)} -> ${after.toFixed(1)}`);
        check(!injuredSet(season, currentDay(season)).has(i.playerId) && after < before, "a rushed player dresses, below his best");
      }
    }
  }
}
const log = season.injuryLog ?? [];
const perTeam = log.length / 32;
const lost = LEAGUE.teams.map((t) => log.filter((i) => i.team === t.tri).reduce((a, i) => a + season.schedule.filter((g) => g.day >= i.day && g.day < Math.min(i.returnDay, currentDay(season)) && (g.homeTri === t.tri || g.awayTri === t.tri)).length, 0));
const frac = currentDay(season) / season.totalDays;
console.log(`  ${frac.toFixed(2)} of a season: ${perTeam.toFixed(1)} injuries a club (about ${(perTeam / frac).toFixed(0)} a season), ${avg(lost).toFixed(0)} man-games lost a club (about ${(avg(lost) / frac).toFixed(0)} a season)`);
check(perTeam / frac > 10 && perTeam / frac < 30, "a realistic number of injuries");
check(avg(lost) / frac > 120 && avg(lost) / frac < 420, "a realistic number of man-games lost (the NHL's clubs lose a few hundred)");
const types = new Map<string, number>(); for (const i of log) types.set(i.type, (types.get(i.type) ?? 0) + 1);
console.log(`  most common: ${[...types.entries()].sort((a, b) => b[1] - a[1]).slice(0, 5).map(([t, k]) => `${t} ${k}`).join(", ")}`);
check(log.every((i) => !!i.est), "every injury comes with the trainer's estimate");

if (placed) {
  const spot = placed, after = placed.after;
  console.log(`  LTIR: ${allPlayers(G()).find((p) => p.id === placed!.id)?.name}, relief ${(spot.relief / 1e6).toFixed(2)}M${spot.seasonEnding ? " (season)" : ""}; cap ${(placed.before / 1e6).toFixed(2)}M -> ${(after / 1e6).toFixed(2)}M`);
  check(Math.abs(placed.before - after - spot.relief) < 1 && (spot.seasonEnding || spot.relief <= 3_973_228), "LTIR relieves his cap hit, up to the limit");
} else console.log("  (no Toronto injury qualified for LTIR in this run)");
if (rushedId !== null) {
  syncSeason(season);
  const r = season.rushed?.[rushedId];
  const inj = !injuredSet(season, currentDay(season)).has(rushedId);
  console.log(`  rushed back: ${allPlayers(G()).find((p) => p.id === rushedId)?.name}${r ? ` (${r.type}), plays at -${M.hurtPenalty(r, currentDay(season)).toFixed(1)}` : ", already healed or re-injured"}`);
  check(inj || !!season.injuries[rushedId]?.aggravated || (season.injuries[rushedId]?.day ?? -1) >= rushedDay, "a rushed player dresses (unless he's hurt again since)");
} else console.log("  (no Toronto injury could be rushed in this run)");
// aggravation does happen to rushed players
const agg = M.aggravationChance({ since: 0, until: 30, type: "groin strain", total: 30 }, 5, 1);
check(agg > 0.02 && agg < 0.25, `rushing a groin strain back early: ${(agg * 100).toFixed(1)}% a game to aggravate it`);

// activation needs cap room: a healed LTIR player on a club pushed over the cap stays out
// (healthy now: the injury records keep healed injuries too)
const healthy = allPlayers(G()).filter((p) => p.team === "TOR" && (p.contract?.capHit ?? 0) > 5e6 && !((season.injuries[p.id]?.returnDay ?? 0) > currentDay(season))).sort((a, b) => (b.contract?.capHit ?? 0) - (a.contract?.capHit ?? 0))[0];
for (const id of Object.keys(G().ltir).map(Number)) if (G().ltir[id].team === "TOR") G().setLtir(id, null); // (nobody else waiting for the same room)
G().setLtir(healthy.id, { team: "TOR", year: season.year, since: currentDay(season), relief: 3_973_228, seasonEnding: false });
const room = currentCap(G()) - capOf("TOR");
const filler = allPlayers(G()).filter((p) => p.team === "TOR" && p.id !== healthy.id && p.contract && !p.injury && p.ltirRelief == null).sort((a, b) => b.contract!.capHit - a.contract!.capHit)[0];
useGm.setState((s) => ({ contracts: { ...s.contracts, [filler.id]: { ...filler.contract!, capHit: filler.contract!.capHit + room + 2e6 } } }));
med.afterMedical(season);
check(!!G().ltir[healthy.id] && med.ltirOut(season).includes(healthy.id) && G().inbox.some((m) => m.id === `ltir-stuck-${season.year}-${healthy.id}`), "a healed LTIR player who'd break the cap stays out, and you're told");
check(tasksFor(G()).some((t) => t.id === `ltir:${healthy.id}`), "and it's a task: the season waits for you to make room");
useGm.setState((s) => ({ contracts: { ...s.contracts, [filler.id]: filler.contract! } }));
const still = med.activationShortfall(healthy.id);
useGm.setState((s) => ({ contracts: { ...s.contracts, [filler.id]: { ...filler.contract!, capHit: filler.contract!.capHit - still - 6e6 } } }));
check(!tasksFor(G()).some((t) => t.id === `ltir:${healthy.id}`), "with room made, the task is gone");
med.afterMedical(season);
check(!G().ltir[healthy.id], "once there's room, he comes off LTIR");

const ai = Object.values(G().ltir).filter((s) => s.team !== "TOR");
console.log(`  AI clubs on LTIR now: ${ai.length}`);
// injured reserve: off the 23, back on it when he's healthy, and nobody's relief outlasts his injury
const today = () => currentDay(season);
const mine = () => splitRoster(allPlayers(G()).filter((p) => p.team === "TOR"), G().assignments).nhl;
const trim = tasksFor(G()).find((t) => t.kind === "roster");
const many = activeCount(mine());
if (trim) { simTask(trim); simWith((s) => { for (let i = 0; i < 3; i++) simDay(s); }); } // (the ones who needed waivers are gone after two days)
console.log(`  Toronto had ${many} on the roster with players back from injured reserve, ${activeCount(mine())} once the assistant sent some down`);
const n0 = activeCount(mine());
const star = mine().filter((p) => !onReserve(p) && p.pos !== "G" && !((season.injuries[p.id]?.returnDay ?? 0) > today())).sort((a, b) => a.overall - b.overall)[0];
season.injuries[star.id] = { playerId: star.id, name: star.name, team: "TOR", pos: star.pos, type: "broken hand", severity: "", day: today(), returnDay: today() + 20, est: [18, 25] };
med.syncReserve(season);
check(n0 <= NHL_ROSTER_MAX && activeCount(mine()) === n0 - 1 && mine().some((p) => p.id === star.id), `out three weeks, ${star.name} is on injured reserve and leaves a roster spot open (${n0} to ${activeCount(mine())})`);
while (activeCount(mine()) < NHL_ROSTER_MAX) {
  const up = splitRoster(allPlayers(G()).filter((p) => p.team === "TOR"), G().assignments).minors.filter((p) => p.pos !== "G" && !((season.injuries[p.id]?.returnDay ?? 0) > today())).sort((a, b) => a.overall - b.overall)[0];
  if (G().rosterMove({ up: up.id, down: null, day: today(), waivers: true, downNeedsWaivers: false, emergency: true })) break;
}
check(activeCount(mine()) === NHL_ROSTER_MAX && !tasksFor(G()).some((t) => t.kind === "roster"), "the open spots can be filled");
season.injuries[star.id] = { ...season.injuries[star.id], returnDay: today() };
med.syncReserve(season);
const over = tasksFor(G()).find((t) => t.kind === "roster");
check(activeCount(mine()) === NHL_ROSTER_MAX + 1 && !!over, "healthy again, he counts: one too many is a task");
simTask(over!);
check(!tasksFor(G()).some((t) => t.kind === "roster"), "your assistant sends somebody down");
const hurtNow = injuredSet(season, today());
check(allPlayers(G()).every((p) => !p.injury || hurtNow.has(p.id)), "nobody healthy is still on injured reserve or getting cap relief for how he opened the season");
const overCap = LEAGUE.teams.filter((t) => t.tri !== "TOR" && capOf(t.tri) > currentCap(G())).map((t) => t.tri);
check(overCap.length <= 1, `clubs fit their players back under the cap (over it: ${overCap.join(", ") || "none"})`);

check(ai.every((s) => s.seasonEnding || s.since === 0 || s.relief <= 3_973_228), "AI clubs use LTIR too, within the rules");

// older saves get a medical staff once
const merge = useGm.persist.getOptions().merge!;
const oldStaff = { head: G().staff ? G().staff!.head : undefined };
const merged = merge({ teamTri: "TOR", staff: { head: { id: "x", name: "Old Coach", role: "head", rating: 70, age: 50, salary: 1e6, years: 2 } }, aiStaff: {} }, G()) as ReturnType<typeof G>;
check(!!merged.staff?.trainer && !!merged.staff?.strength && merged.staff.head?.name === "Old Coach" && merged.medicalStaffAdded === true, "an older save's staff gets a trainer and a strength coach");
const again = merge({ teamTri: "TOR", staff: { head: merged.staff!.head }, aiStaff: {}, medicalStaffAdded: true }, G()) as ReturnType<typeof G>;
check(!again.staff?.trainer, "only once: a trainer you've let go stays gone");
void oldStaff;
console.log(fails ? `\n${fails} check(s) failed` : "\nall checks passed");
