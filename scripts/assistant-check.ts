/**
 * The assistant GM's advice, over a full year (season, playoffs, draft, free agency) with the strongest club and the
 * weakest, each in a process of its own: every piece of advice is true when it's shown (worked out again here, another
 * way), goes away once it's dealt with, isn't nagging, stays away when it's waved off, and changes nothing by being read.
 *
 * Run:  node --import tsx scripts/assistant-check.ts [strong|weak|a club, as EDM]
 */
import { spawn } from "node:child_process";
import { fileURLToPath } from "node:url";
const which = process.argv[2];
if (!which) {
  const outs = await Promise.all(["strong", "weak"].map((w) => new Promise<{ code: number | null; out: string }>((done) => {
    const c = spawn(process.execPath, ["--import", "tsx", fileURLToPath(import.meta.url), w], { stdio: ["ignore", "pipe", "pipe"] });
    let out = "";
    c.stdout.on("data", (d) => (out += d)); c.stderr.on("data", (d) => (out += d));
    c.on("close", (code) => done({ code, out }));
  })));
  for (const o of outs) console.log(o.out.trimEnd());
  const bad = outs.filter((o) => o.code !== 0 || !/^all checks passed/m.test(o.out)).length;
  console.log(bad ? `\n${bad} check(s) failed` : "\nall checks passed");
  process.exit(bad ? 1 : 0);
}

const mem = new Map<string, string>();
(globalThis as { localStorage?: unknown }).localStorage = {
  getItem: (k: string) => mem.get(k) ?? null, setItem: (k: string, v: string) => void mem.set(k, v), removeItem: (k: string) => void mem.delete(k),
  clear: () => mem.clear(), key: () => null, length: 0,
};
const { useGm, capUsedFor, currentCap, staffFor } = await import("../src/ui/store.ts");
const { getSeason, simWith, myTeamMorale } = await import("../src/ui/season/seasonSession.ts");
const { simDay, simRegularSeason, currentDay } = await import("../src/engine/season/season.ts");
const { simPlayoffDay } = await import("../src/engine/season/playoffs.ts");
const { adviceFor, assistantAdvice, dismissAdvice, restoreAdvice, isQuiet, stretchOf, ADVICE_MAX, QUIET_DAYS } = await import("../src/ui/assistant.ts");
const { strengthRank } = await import("../src/ui/ownerOffice.ts");
const { allPlayers, LEAGUE, teamByTri } = await import("../src/ui/league.ts");
const { splitRoster } = await import("../src/engine/minors.ts");
const { startOffseason } = await import("../src/ui/reviewOffice.ts");
const { deadlineDay } = await import("../src/ui/deskOffice.ts");
const { placeOnLtir } = await import("../src/ui/medicalOffice.ts");
const { meetPlayer } = await import("../src/ui/roomOffice.ts");
const { setAutoScouting, deskOf } = await import("../src/ui/scoutingOffice.ts");
const { prospectDate } = await import("../src/ui/prospectOffice.ts");
const { tasksFor } = await import("../src/ui/tasks.ts");
const { PAGE_HELP, FIRST_WEEK } = await import("../src/ui/helpContent.ts");
type Advice = ReturnType<typeof adviceFor>[number];

let fails = 0;
const check = (ok: boolean, what: string) => { if (!ok) fails++; console.log(`  ${ok ? "ok  " : "FAIL"} ${what}`); };
const G = () => useGm.getState();
const pool = () => allPlayers(G());
const ranked = LEAGUE.teams.map((t) => ({ tri: t.tri, r: strengthRank(t.tri, pool()) })).sort((a, b) => a.r - b.r);
const you = which === "weak" ? ranked.at(-1)!.tri : which === "strong" ? ranked[0].tri : which.toUpperCase();
G().setTeam(you);
G().ensureCapCompliance();
let season = getSeason(G().seasonEpoch, G().seasonYear);
console.log(`${teamByTri(you)!.name} (${which})`);

const grp = (pos: string) => (pos === "G" ? "G" : pos === "D" ? "D" : "F");
const mine = () => pool().filter((p) => p.team === you);
const named = (a: Advice) => mine().filter((p) => a.title.includes(p.name) || a.why.includes(p.name));
const money = (t: string) => [...t.matchAll(/\$([\d.]+)(M|K)?/g)].map((m) => Number(m[1]) * (m[2] === "M" ? 1e6 : m[2] === "K" ? 1e3 : 1));
const near = (a: number, b: number) => Math.abs(a - b) <= 6_000;
const room = () => currentCap(G()) - capUsedFor(you, pool(), G().assignments, you, G().deadCap);
const cantPlay = (id: number) => {
  const p = pool().find((x) => x.id === id)!;
  return (season.injuries[id]?.returnDay ?? 0) > currentDay(season) || (season.suspensions ?? []).some((x) => x.playerId === id && x.left > 0) || !!G().holdouts[id] || !!p.contract?.unsigned || !!G().ltir[id] || p.injury === "LTIR" || p.injury === "OUT";
};
const mood = (id: number) => myTeamMorale(season, pool())?.get(id)?.score ?? 60; // under 32 he won't negotiate (the roster and free agency pages refuse too)
const inField = () => { // the eight that are in: the top three of each division and the next two, worked out from the points
  const conf = LEAGUE.teams.filter((x) => x.conference === teamByTri(you)!.conference), by = (a: string, b: string) => { const x = season.records[a], y = season.records[b]; return y.pts - x.pts || y.w - x.w || y.gf - y.ga - (x.gf - x.ga) || y.gf - x.gf; };
  const top = [...new Set(conf.map((t) => t.division))].flatMap((d) => conf.filter((t) => t.division === d).map((t) => t.tri).sort(by).slice(0, 3));
  return { top, wild: conf.map((t) => t.tri).filter((t) => !top.includes(t)).sort(by).slice(0, 2) };
};
const lastYearUfa = (p: ReturnType<typeof pool>[number]) => p.contract?.yearsRemaining === 1 && !p.contract.extension && p.contract.expiryStatus === "UFA";

/** Is it so? Worked out from the game itself, not the way assistant.ts does it (null: it is; else what's wrong). */
function wrong(a: Advice): string | null {
  const no = (ok: boolean, why: string) => (ok ? null : why);
  const r = season.records[you], nums = (a.title + " " + a.why).match(/\d+/g)?.map(Number) ?? [];
  switch (a.kind) {
    case "cover": {
      const g = a.id.split(":")[1], up = splitRoster(mine(), G().assignments).nhl.filter((p) => grp(p.pos) === g);
      const fit = up.filter((p) => !cantPlay(p.id)).length;
      return no(fit < { F: 12, D: 6, G: 2 }[g]! && (fit === 0 || a.title.includes(`Only ${fit} `)), `${fit} can play`);
    }
    case "lines": return no(!!G().lineups[you], "no lines of yours");
    case "cap": return no(room() < 0 && near(money(a.title)[0], -room()), `room ${room()}`);
    case "ltir": case "ltirBack": return no(season.phase === "regular" && named(a).length > 0, "nobody named");
    case "rfa": return no(G().holdouts[Number(a.id.split(":")[1])]?.kind === "rfa", "not holding out");
    case "holdout": { const h = G().holdouts[Number(a.id.split(":")[1])]; return no(!!h && (h.kind === "refuses" || h.kind === "suspended") && a.why.includes(`${pool().find((p) => p.id === h.id)!.overall} overall`), "he's playing"); }
    case "leaving": return no(!G().tradeDeadline.passed && named(a).length > 0 && named(a).every((p) => !!G().demands[p.id] || G().talks[p.id]?.status === "walked"), "he hasn't said so");
    case "expiring": return no(named(a).length > 0 && named(a).every((p) => lastYearUfa(p) && !G().demands[p.id] && mood(p.id) >= 32), "a deal with longer to run, or he won't talk");
    case "upset": return no(named(a).filter((p) => a.id.includes(String(p.id))).length > 0 && a.id.split(":")[1].split("-").every((id) => { const p = mine().find((x) => x.id === Number(id)); return !!p && lastYearUfa(p) && mood(p.id) < 32; }), "he would talk");
    case "ownerWin": {
      if (/points goal/.test(a.title)) return no(r.pts / r.gp * 84 < (G().owner.goals!.goals.find((g) => g.kind === "points") as { points: number }).points, "on pace");
      const t = teamByTri(you)!, conf = LEAGUE.teams.filter((x) => x.conference === t.conference), above = (xs: typeof conf) => xs.filter((x) => season.records[x.tri].pts > r.pts).length;
      const level = conf.some((x) => x.tri !== you && season.records[x.tri].pts === r.pts);
      const { top, wild } = inField(), them = conf.find((x) => a.why.includes(`the ${x.short}`)), gap = them ? season.records[them.tri].pts - r.pts : -1;
      if ([...top, ...wild].includes(you)) return "you're in";
      if (!them || gap < 0 || !(wild.includes(them.tri) || (top.includes(them.tri) && them.division === t.division))) return `${them?.tri} isn't a club you could pass for a spot`;
      if (gap === 0 ? !a.why.includes("level with") : !a.why.includes(`${gap} behind`)) return `${gap} behind ${them.tri}`;
      return no(nums.includes(r.pts) && nums.includes(r.gp) && (level || (above(conf.filter((x) => x.division === t.division)) >= 3 && above(conf) >= 6)), `${above(conf)} clubs above in the conference`);
    }
    case "ownerYouth": {
      const g = G().owner.goals!.goals.find((x) => x.kind === "youth") as { players: number; age: number; games: number };
      const kids = Object.values(season.playerStats).filter((s) => s.team === you && (pool().find((p) => p.id === s.id)?.age ?? 99) <= g.age && s.gp >= g.games);
      return no(kids.length < g.players, `${kids.length} there already`);
    }
    case "ownerPay": return no(room() >= 0, "over the cap, not just the limit");
    case "slump": {
      const last = season.schedule.filter((g) => g.result && (g.homeTri === you || g.awayTri === you)).slice(-10);
      const w = last.filter((g) => g.result!.winner === you).length, l = last.filter((g) => g.result!.winner !== you && g.result!.endedIn === "REG").length;
      return no(a.title.includes(`${w}-${l}-${10 - w - l} `) && w <= 3, `${w}-${l}`);
    }
    case "unit": {
      const ids = named(a).map((p) => p.id).sort((x, y) => x - y), on = season.unitAdv?.[`${ids.length === 3 ? "F" : "D"}:${ids.join()}`];
      return no(!!on && a.why.includes(`${Math.round((100 * on.xgf) / (on.xgf + on.xga))}%`) && on.xgf < on.xga, "their numbers don't say so");
    }
    case "goalie": {
      const [x, y] = a.id.split(":")[1].split("-").map((id) => season.playerStats[Number(id)]);
      return no(y.saves / y.shotsAgainst > x.saves / x.shotsAgainst && y.team === you, "he isn't");
    }
    case "plan": { const opp = a.id.split(":")[1]; return no(season.phase === "playoffs" && !G().gamePlans[opp] && season.playoffs!.rounds[season.playoffs!.currentRound].some((x) => !x.winner && [x.high, x.low].includes(you) && [x.high, x.low].includes(opp)), "not who you're playing"); }
    case "room": { const g = G().room.grievances[Number(a.id.split(":")[1].split("-")[0])]; return no(!!g && !g.promise, "settled"); }
    case "staff": return no(a.id.split(":")[1].split("-").every((role) => !(staffFor(G(), you) as Record<string, unknown>)[role]), "somebody has the job");
    case "scouts": return no(!G().scoutDesk.auto && G().scoutDesk.scouts.filter((x) => !x.trip).length >= (nums[0] ?? 1), "they're out");
    case "deadline": { const d = deadlineDay(season.year) - currentDay(season); return no(d >= 0 && d <= 21 && !G().tradeDeadline.passed && (d === 0 || nums[0] === d), `${d} days`); }
    case "rights": {
      const cut = `${G().seasonYear + 1}-09-01`, ps = Object.values(G().pipeline.players).filter((p) => a.title.includes(p.name) || a.why.includes(p.name));
      return no(ps.length > 0 && ps.every((p) => p.team === you && p.status === "unsigned" && !!p.mustSignBy && p.mustSignBy < cut), "no need to sign him yet");
    }
    case "draft": { const d = G().draft!; const nextUp = d.order.findIndex((t, i) => t === you && i >= d.onClock); return no(d.lottery && !d.lotteryRevealed ? !/\d/.test(a.title + a.why) : nextUp === d.onClock || nums[0] === nextUp + 1, `next pick ${nextUp + 1}`); }
    case "qualify": return no(!G().fa!.qoDone && nums[0] === Object.values(G().fa!.rfa!).filter((x) => !x.done).length, "count");
    case "resign": return no(named(a).length > 0 && named(a).every((p) => G().fa!.yourExpiring.includes(p.id) && !G().demands[p.id] && mood(p.id) >= 32), "not one of yours, or he won't talk");
    case "thin": {
      const have = (g: string) => mine().filter((p) => grp(p.pos) === g && p.overall >= 72 && !G().fa!.yourExpiring.includes(p.id)).length, need: Record<string, number> = { F: 12, D: 6, G: 2 }, word: Record<string, string> = { F: "forwards", D: "defencemen", G: "goalies" };
      const short = ["G", "D", "F"].filter((g) => have(g) < need[g]);
      return no(a.id === `thin:${short.join("-")}` && short.every((g) => a.title.includes(word[g]) && a.why.includes(`${have(g)} of the ${need[g]} ${word[g]}`)) && near(money(a.why)[0], room()), `short: ${short.map((g) => `${g} ${have(g)}`).join(", ")}`);
    }
    case "sheet": return no(!!G().fa!.rfa![Number(a.id.split(":")[1])].sheet, "no sheet");
    case "week": return no(!G().onboarding.done.includes(a.id.slice(5)), "done already");
    default: return `nothing here checks "${a.kind}"`;
  }
}

const shownKinds = new Map<string, number>(), untrue: string[] = [], odd: string[] = [];
const handled = new Map<string, boolean>(); // kind -> did it go away once dealt with
let looks = 0, most = 0, fresh = 0, back = 0, weeksOfSeason = 0;
const lastSeen = new Map<string, number>();
const present = (kind: string, id: string) => adviceFor(G(), season).some((x) => x.kind === kind && x.id === id);

/** Deal with it the way you would; true if you could. */
function handle(a: Advice): boolean {
  const day = currentDay(season), about = a.id.split(":")[1];
  switch (a.kind) {
    case "cover": {
      const { nhl, minors } = splitRoster(mine(), G().assignments);
      const up = minors.filter((p) => grp(p.pos) === about && !cantPlay(p.id)).sort((x, y) => y.overall - x.overall)[0];
      const down = nhl.filter((p) => cantPlay(p.id) && grp(p.pos) === about).sort((x, y) => x.overall - y.overall)[0];
      if (!up || splitRoster(mine(), G().assignments).nhl.filter((p) => grp(p.pos) === about && !cantPlay(p.id)).length !== { F: 11, D: 5, G: 1 }[about]) return false;
      return G().rosterMove({ up: up.id, down: null, day, waivers: true, downNeedsWaivers: false, emergency: true }) == null || (!!down && G().rosterMove({ up: up.id, down: down.id, day, waivers: true, downNeedsWaivers: false, emergency: true }) == null);
    }
    case "ltir": return placeOnLtir(season, Number(about)) == null;
    case "scouts": setAutoScouting(true); return true;
    case "plan": G().setGamePlan(about, { forecheck: "aggressive" }); return true;
    case "room": return meetPlayer(season, Number(about.split("-")[0]), "role") == null;
    case "rights": { let ok = true; for (const id of about.split("-")) ok = G().signProspect(Number(id), { date: prospectDate(season, G().seasonYear, !!G().draft || !!G().fa), offseason: !!G().draft || !!G().fa }) == null && ok; return ok; }
    case "expiring": {
      let ok = true;
      for (const id of about.split("-").map(Number)) {
        if (G().startTalks(id, "extend")) { ok = false; continue; }
        const t = G().talks[id]; G().talkOffer(id, { aav: Math.round((t.ask.aav * 1.05) / 25_000) * 25_000, years: t.ask.years });
        if (G().talks[id]?.status !== "signed") ok = false;
      }
      return ok;
    }
    case "qualify": G().submitQualifyingOffers(Object.keys(G().fa!.rfa!).map(Number)); return true;
    case "week": G().onboard({ step: about.includes("visit") ? a.id.slice(5) : a.id.slice(5) }); return true;
    default: return false;
  }
}
function look(when: number, act: boolean) {
  const before = JSON.stringify([G().advice, G().scoutDesk, G().room, G().lineups]), ref = G();
  const all = adviceFor(G(), season), shown = assistantAdvice(G(), season);
  if (G() !== ref || JSON.stringify([G().advice, G().scoutDesk, G().room, G().lineups]) !== before) odd.push("reading it changed the game");
  looks++; most = Math.max(most, shown.length);
  if (new Set(all.map((a) => a.id)).size !== all.length) odd.push(`the same id twice: ${all.map((a) => a.id).join(" ")}`);
  for (const a of all) {
    if (/undefined|NaN|null|\$-|  |Infinity/.test(a.title + a.why)) odd.push(`${a.title} | ${a.why}`);
    if (/lines|goalies/i.test(a.action) !== (a.tab === "lines")) odd.push(`"${a.action}" opens the wrong part of the roster page`);
    if (!PAGE_HELP[a.view]) odd.push(`${a.id} goes to a page that isn't there`);
    const why = wrong(a);
    if (process.env.SHOW?.split(",").includes(a.kind)) console.log(`  day ${when}: ${a.title} | ${a.why}`);
    if (why) untrue.push(`day ${when}: ${a.title} | ${a.why} (${why})`);
    if (!shownKinds.has(a.kind)) shownKinds.set(a.kind, when);
  }
  if (season.phase === "regular" && !G().draft && !G().fa) {
    weeksOfSeason++;
    for (const a of shown) { const l = lastSeen.get(a.id); if (l == null) fresh++; else if (l !== looks - 1) back++; lastSeen.set(a.id, looks); }
  }
  if (tasksFor(G()).some((t) => all.some((a) => a.title === t.title))) odd.push("it repeats a task");
  if (act) for (const a of all) if (!handled.has(a.kind) && handle(a)) { const gone = !present(a.kind, a.id); handled.set(a.kind, gone); if (!gone) odd.push(`still there once dealt with: ${a.title}`); }
}

// ---- the season, a few days at a time -------------------------------------------------------
const first = assistantAdvice(G(), season);
check(first.slice(0, 3).every((a) => a.kind === "week") || first.some((a) => a.weight > 65), `a new GM starts with where things are (${first.slice(0, 3).map((a) => a.title).join("; ")})`);
check(FIRST_WEEK.every((w) => adviceFor(G(), season).some((a) => a.id === `week:${w.key}`)), "the whole first week is in there");
deskOf(); // the scouting page opened: the scouts are on the books
let dismissed: { id: string; day: number } | null = null, stayedAway = true, cameBack = false, watched = 0;
for (let i = 0; i < 120 && season.phase === "regular"; i++) {
  look(currentDay(season), i > 12);
  if (!dismissed && i > 4) { // wave one off, and see that it stays away for three weeks
    const a = assistantAdvice(G(), season).find((x) => x.kind === "expiring" || x.kind === "scouts");
    if (a) { dismissAdvice(season, a.id); dismissed = { id: a.id, day: currentDay(season) }; }
  } else if (dismissed && currentDay(season) - dismissed.day < QUIET_DAYS) { watched++; if (assistantAdvice(G(), season).some((x) => x.id === dismissed!.id)) stayedAway = false; }
  else if (dismissed && assistantAdvice(G(), season).some((x) => x.id === dismissed!.id)) cameBack = true;
  simWith((s) => { for (let k = 0; k < 3; k++) if (s.phase === "regular") simDay(s); });
}
if (season.phase === "regular") simWith((s) => simRegularSeason(s));
const weekGone = !adviceFor(G(), season).some((a) => a.kind === "week");
for (let i = 0; i < 80 && season.phase === "playoffs"; i++) { look(1000 + i, true); simWith((s) => simPlayoffDay(s)); }
look(2000, false);
check(weekGone, "the first week is long gone by the spring");
check(!!dismissed && stayedAway && watched > 2, `waved off ("${dismissed?.id}"), it stays away for ${QUIET_DAYS} days (${watched} looks)`);
check(cameBack || !adviceFor(G(), season).some((a) => a.id === dismissed?.id), "and comes back after that only if it still holds");

// ---- the summer -------------------------------------------------------------------------------
startOffseason(season);
look(3000, false);
if (G().draft?.lottery) { G().revealLottery(); look(3001, false); }
G().draftAutoTo(you); look(3002, false);
G().draftSimRest(); look(3100, true);
const owed = !!G().fa && !G().fa!.qoDone;
if (owed) { G().submitQualifyingOffers(Object.keys(G().fa!.rfa ?? {}).map(Number)); look(3101, true); }
const summer = adviceFor(G(), season).map((a) => a.title);
G().openFreeAgency(); look(3102, true);
G().startNextSeason();
season = getSeason(G().seasonEpoch, G().seasonYear);
look(4000, false);
check(!adviceFor(G(), season).some((a) => a.kind === "week" || a.kind === "draft" || a.kind === "resign"), "a new season starts clean of last summer's jobs and the first week");

if (G().owner.fired) { // a bad enough year and the owner lets you go: nothing to advise then, so take the job back for the rest
  check(adviceFor(G(), season).length === 0, "fired, there's no advice");
  useGm.setState({ owner: { ...G().owner, fired: null } } as never);
}

// ---- a key player too unhappy to talk (beta review B-74): made so here, as it's rare --------------
{
  const key = [...mine()].filter((p) => p.pos !== "G").sort((a, b) => b.overall - a.overall).slice(0, 8)[0], pressWas = G().press, contractsWas = G().contracts, about = (kind: string) => adviceFor(G(), season).some((a) => a.kind === kind && a.id.split(":")[1].split("-").includes(String(key.id)));
  useGm.setState({ contracts: { ...contractsWas, [key.id]: { ...key.contract!, yearsRemaining: 1, expiryStatus: "UFA", extension: undefined } } } as never);
  const calm = about("expiring") && !about("upset");
  useGm.setState({ press: { ...pressWas, boosts: [...(pressWas?.boosts ?? []), { year: season.year, until: 999, label: "A test grievance", ids: { [key.id]: -90 } }] } } as never);
  const cross = adviceFor(G(), season).filter((a) => ["expiring", "upset"].includes(a.kind));
  check(calm && mood(key.id) < 32 && about("upset") && !about("expiring") && cross.every((a) => !wrong(a)), `${key.name} in his last year: talk to him while he'll listen, fix his mood when he won't (${cross.find((a) => a.kind === "upset")?.title})`);
  useGm.setState({ press: pressWas, contracts: contractsWas });
}

// ---- waving off, by subject --------------------------------------------------------------------
const id3 = "expiring:1-2-3";
dismissAdvice(season, id3);
check(isQuiet(G(), season, id3) && isQuiet(G(), season, "expiring:1-3") && !isQuiet(G(), season, "expiring:1-4") && !isQuiet(G(), season, "leaving:1-2-3"), "waving off three players covers what's left of them, but not someone new or another subject");
restoreAdvice(season, "expiring:1-3");
check(!isQuiet(G(), season, id3) && stretchOf(G(), season) === "regular", "and it can be brought back");
useGm.setState({ advice: undefined });
check(Array.isArray(assistantAdvice(G(), season)) && !isQuiet(G(), season, id3), "a save from before the assistant loads and works");
const theirs = G().teamTri; useGm.setState({ teamTri: null });
check(adviceFor(G(), season).length === 0, "without a club, there's nothing to say");
useGm.setState({ teamTri: theirs });

// ---- the tally ----------------------------------------------------------------------------------
console.log(`  ${looks} looks; kinds: ${[...shownKinds.keys()].join(", ")}; dealt with: ${[...handled.keys()].join(", ")}; summer: ${summer.join("; ")}`);
check(untrue.length === 0, `every piece of advice was true when shown${untrue.length ? `: ${untrue.length} weren't, e.g. ${untrue.slice(0, 3).join(" // ")}` : ""}`);
check(odd.length === 0, `each reads properly, goes to a real page, clears once dealt with, and reading it changes nothing${odd.length ? `: ${[...new Set(odd)].slice(0, 3).join(" // ")}` : ""}`);
check(most <= ADVICE_MAX, `never more than ${ADVICE_MAX} at once (${most})`);
const perWeek = ((fresh + back) / Math.max(1, weeksOfSeason)) * (7 / 3);
check(perWeek <= 2.5, `it isn't nagging: ${perWeek.toFixed(1)} new or returning a week (${fresh} new, ${back} back)`);
check(handled.size >= 3, `several were dealt with on the way (${handled.size})`);
check(shownKinds.size >= 8, `it covers a year: ${shownKinds.size} kinds`);
console.log(fails ? `${fails} check(s) failed` : "all checks passed");
process.exit(0);
