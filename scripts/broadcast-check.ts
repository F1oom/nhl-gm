/**
 * The 3D view's broadcast graphics (src/ui/tvGraphics.ts), headlessly, over whole games on the show's clock: one shows
 * at the start, at every goal (the scorer before the replay, the assists after it, never over it), at every penalty
 * and at every period break, and each is up long enough to read and gone by the faceoff. Faster than Live a goal's
 * stays while play is held on it, and the rest keep out of the way. The words and the totals are right.
 *
 * Run:  npx tsx scripts/broadcast-check.ts
 */
import leagueData from "../src/data/generated/league.json" with { type: "json" };
import { buildSimTeam, type LeaguePlayer, type LeagueTeam } from "../src/engine/roster.ts";
import { simulateGame } from "../src/engine/sim/engine.ts";
import type { GameEvent } from "../src/engine/sim/events.ts";
import { PS, REPLAY, SHOOTOUT, brawlAt, deadBefore, highlightsBefore, penaltyShotAt, replayLength, stopCause } from "../src/engine/choreo/choreo.ts";
import type { Stoppage } from "../src/ui/useMatchPlayback.ts";
import { byPeriod, goalTitle, graphicNow, manpower, reviewNow, penaltyRows, periodWords, tally, whistleNow, type GoalEvent, type Graphic, type Moment, type PenaltyEvent, type ScoreBug, type Sent } from "../src/ui/tvGraphics.ts";

let failed = 0;
const check = (what: string, ok: boolean, note = "") => { console.log(`  ${ok ? "ok  " : "FAIL"} ${what}${note ? `  (${note})` : ""}`); if (!ok) failed++; };

const L = leagueData as unknown as { teams: LeagueTeam[]; players: LeaguePlayer[] };
const team = (tri: string) => buildSimTeam(L.players, L.teams.find((t) => t.tri === tri)!);
const HOME = "TOR", AWAY = "NYR", home = team(HOME), away = team(AWAY), STEP = 0.1;

interface Up { key: string; g: Graphic; from: number; to: number }
/** Every graphic of one game at 1× (real time), from the stoppages the app itself would play (useMatchPlayback, Match3D). */
function watch(events: GameEvent[]) {
  const ups: Up[] = [], tabs = new Set<string>(), over: string[] = [];
  let dead = 0, last: Moment["last"] = null, stop = 0;
  const sent: Sent[] = [];
  const base = { speed: 1, done: false, goal: null, introAt: 0, so: null, home: HOME, away: AWAY, short: (t: string) => t, name: (id: number) => `#${id}` };
  events.forEach((f, i) => {
    if (f.type !== "faceoff") return;
    const from = f.clock + dead, len = deadBefore(events, i), cause = stopCause(events, i), ps = penaltyShotAt(events, i), brawl = brawlAt(events, i);
    const goal = events.slice(0, i).reverse().find((e): e is GoalEvent => e.type === "goal" && e.clock === f.clock);
    const why = events.slice(0, i).reverse().find((e) => e.type === "whistle" && e.clock === f.clock);
    const s: Stoppage = brawl ? { cause: brawl.kind } : ps ? { cause: "penaltyShot", team: ps.shot.team, ps: { start: from, shooter: 1, goalie: 2, fouler: 3, infraction: "Hooking", scored: ps.shot.type === "goal" } }
      : cause === "goal" ? { cause, team: goal!.team } : cause === "period" ? { cause } : why?.type === "whistle" ? { cause: why.reason, team: why.team } : { cause: "other" };
    const shot = ps ? from + PS.release : from;
    if (cause === "goal" && goal) sent.push({ from: shot + REPLAY.goalAt, to: shot + REPLAY.goalAt + replayLength(REPLAY.goalSpeed), title: "Replay", line: "", goal });
    if (cause === "period") { let at = from + REPLAY.reelAt; for (const m of highlightsBefore(events, i)) { sent.push({ from: at, to: at + replayLength(REPLAY.reelSpeed), title: "", line: "", tri: m.team }); at += replayLength(REPLAY.reelSpeed) + REPLAY.gap; } }
    const revealed = events.filter((e) => e.clock <= f.clock && !(e === f)), period = f.period;
    let now = null as Up | null; stop++;
    for (let show = from; show < from + len; show += STEP) {
      if (cause === "goal" && goal && show >= shot + 0.6 && last?.goal !== goal) last = { goal, at: show };
      const m: Moment = { ...base, show, period, clock: f.clock, revealed, stoppage: s, stopAt: from, last, sent };
      const g = graphicNow(m), t = whistleNow(m); if (t) tabs.add(t);
      if (g && sent.some((x) => show >= x.from && show < x.to)) over.push(g.key);
      if (g?.key !== now?.key) { if (now) ups.push(now); now = g ? { key: g.key, g, from: show, to: show } : null; }
      if (now) now.to = show;
    }
    if (now) ups.push(now);
    dead += len;
  });
  return { ups, tabs, over, stop };
}

console.log("Whole games at 1×");
let reviews = 0, reviewed = 0, goals = 0, withScorer = 0, withAssists = 0, pens = 0, penShown = 0, breaks = 0, boards = 0, over = 0, starts = 0, short: string[] = [];
const tabs = new Set<string>(), GAMES = 24;
for (let seed = 1; seed <= GAMES; seed++) {
  const E = simulateGame(home, away, seed * 7919).events, w = watch(E);
  w.tabs.forEach((t) => tabs.add(t)); over += w.over.length;
  if (w.ups[0]?.g.kind === "matchup") starts++;
  const face = E.filter((e) => e.type === "faceoff"), stopped = (g: GameEvent) => face.some((f) => f.clock === g.clock);
  const G = E.filter((e): e is GoalEvent => e.type === "goal" && stopped(e)); goals += G.length;
  for (const g of G) { const u = w.ups.filter((x) => x.g.kind === "goal" && x.g.goal === g); if (u.some((x) => x.g.kind === "goal" && !x.g.assists)) withScorer++; if (u.some((x) => x.g.kind === "goal" && x.g.assists)) withAssists++; }
  const P = new Set(E.filter((e) => e.type === "penalty" && e.kind !== "ps" && e.kind !== "awarded" && stopped(e) && !E.some((o) => (o.type === "goal" || o.type === "periodStart" || (o.type === "penalty" && o.kind === "ps")) && o.clock === e.clock)).map((e) => e.clock)); pens += P.size;
  penShown += [...P].filter((c) => w.ups.some((x) => x.key === `pen-${c}`)).length;
  const R = E.filter((e) => e.type === "review" && stopped(e)); reviews += R.length; reviewed += R.filter((e) => w.ups.some((x) => x.key === `review-${e.clock}` && x.to - x.from >= 3)).length;
  const B = E.filter((e) => e.type === "periodStart" && e.period > 1 && e.period < 5 && stopped(e)); breaks += B.length;
  boards += B.filter((e) => w.ups.some((x) => x.g.kind === "board" && x.g.after === e.period - 1)).length;
  for (const u of w.ups) if (u.to - u.from < 3 && u.g.kind !== "shot" && u.g.kind !== "words") short.push(`${u.key} ${(u.to - u.from).toFixed(1)}s`);
}
check("every game opens with the matchup", starts === GAMES, `${starts} of ${GAMES}`);
check("every goal names the scorer, then the assists after the replay", withScorer === goals && withAssists === goals, `${goals} goals, ${withScorer} and ${withAssists}`);
check("every penalty has its graphic", penShown === pens && pens > 20, `${penShown} of ${pens}`);
check("every video review says how it went", reviewed === reviews && reviews > 0, `${reviewed} of ${reviews}`);
check("every period break has its board", boards === breaks, `${boards} of ${breaks}`);
check("nothing covers a replay", over === 0);
check("each stays up at least three seconds", short.length === 0, short.slice(0, 4).join(", "));
check("the bar says why play stopped", ["Opening faceoff", "Start of the 2nd", "Goalie covers the puck"].every((t) => tabs.has(t)) && [...tabs].some((t) => /^Icing, /.test(t)), [...tabs].slice(0, 12).join("; "));

console.log("Faster than Live");
const at = { clock: 100, period: 1 };
const goalOf = (x: Partial<GoalEvent>): GoalEvent => ({ type: "goal", team: HOME, scorer: 10, assists: [11, 12], goalie: 30, strength: "EV", ...at, ...x }) as GoalEvent;
const g1 = goalOf({}), g2 = goalOf({ clock: 200 }), g3 = goalOf({ clock: 300, period: 2 }), g4 = goalOf({ clock: 400, team: AWAY, scorer: 20, assists: [10] });
const m0: Moment = { show: 500, speed: 45, period: 1, clock: 100, done: false, revealed: [g1], stoppage: { cause: "goal", team: HOME }, stopAt: 499, goal: g1, last: { goal: g1, at: 499.5 }, introAt: null, sent: [], so: null, home: HOME, away: AWAY, short: (t) => t, name: (id) => `#${id}` };
const kind = (m: Partial<Moment>) => graphicNow({ ...m0, ...m })?.kind ?? null;
check("a goal shows for as long as play is held on it, with the assists", kind({}) === "goal" && (graphicNow(m0) as { assists: boolean }).assists && kind({ goal: null }) === null);
const pen = { type: "penalty", team: HOME, offender: 5, minutes: 2, infraction: "Hooking", ...at } as PenaltyEvent;
const penalized = { goal: null, last: null, revealed: [pen], stoppage: { cause: "penalty", team: HOME } as Stoppage, show: 501 };
check("a penalty shows at 4×, not at 16×", kind({ ...penalized, speed: 4 }) === "penalties" && kind({ ...penalized, speed: 16 }) === null);
check("the final stays up at any speed", kind({ goal: null, stoppage: null, done: true }) === "board" && kind({ goal: null, stoppage: null, done: true, speed: 1 }) === "board");
check("an overtime winner shows before the final", kind({ done: true, stoppage: null }) === "goal");
{
  const won = goalOf({ clock: 3700, period: 4 }), last = { goal: won, at: 4000.6 }, sent = [{ from: 4006, to: 4017.2, title: "Replay", line: "", goal: won }];
  const seen: string[] = []; for (let show = 4000; show < 4026; show += STEP) { const g = graphicNow({ ...m0, speed: 1, done: show >= 4000.6 /* (GamePlayback) */, period: 4, clock: 3700, revealed: [won], goal: null, last: show < 4000.6 ? null : last, sent, stopAt: 4000, show }), k = g ? (g.kind === "goal" ? (g.assists ? "assists" : "scorer") : g.kind) : "-"; if (k !== seen.at(-1)) seen.push(k); }
  check("at 1× the final waits for the overtime winner's replay", seen.join(" ") === "- scorer - assists board", seen.join(" "));
}
check("a game waiting at an intermission shows the board", [1, 45].every((speed) => kind({ goal: null, stoppage: null, speed, revealed: [g1, { type: "periodEnd", label: "", clock: 1200, period: 1 }] }) === "board"));

console.log("The words and the totals");
{
  const rev = { type: "review", team: AWAY, scorer: 10, kind: "offside", by: "coach", ...at } as const, delay = { ...pen, team: AWAY, kind: "bench", infraction: "Delay of game (unsuccessful challenge)" } as PenaltyEvent;
  const words = (revealed: GameEvent[]) => { const g = reviewNow({ ...m0, revealed }); return g ? `${g.title}: ${g.text}. ${g.line}` : ""; };
  const lost = words([g1, { ...rev, overturned: false } as GameEvent, delay]), won = words([{ ...rev, overturned: true } as GameEvent]);
  check("a failed challenge says what it cost, a good one that the goal's gone", /^The goal stands: .* Delay of game, 2 minutes$/.test(lost) && /^No goal: .*doesn’t count$/.test(won) && words([g1]) === "", `${lost}; ${won}`);
}
const all = [g1, g2, g3, g4], season = { playoffs: false, records: {}, players: { 10: { g: 12, a: 20 } }, goalies: {} };
check("a scorer's total is his season's before tonight and tonight's up to this one", tally(all, g2, 10, "g", season).season === 14 && tally(all, g2, 10, "g").season === undefined && tally(all, g2, 10, "g").tonight === 2);
check("an assist counts on its own", tally(all, g4, 10, "a", season).season === 21);
check("a third goal is a hat trick", goalTitle(g3, 3) === "Goal, and a hat trick" && goalTitle(g1, 1) === "Goal" && goalTitle(goalOf({ period: 4 }), 1) === "Overtime winner");
check("a power-play, short-handed and empty-net goal say so", goalTitle(goalOf({ strength: "PP" }), 1) === "Power-play goal" && goalTitle(goalOf({ strength: "PK", emptyNet: true }), 1) === "Short-handed, empty-net goal");
const rows = penaltyRows([{ ...pen, kind: "fight", minutes: 5, infraction: "Fighting" }, { ...pen, kind: "instigator", infraction: "Instigating" }, { ...pen, team: AWAY, offender: 6, kind: "fight", minutes: 5, infraction: "Fighting" }]);
check("a fighter with an instigator minor has one line", rows.length === 2 && rows[0].line === "Fighting, 5 minutes; instigating, 2 minutes", rows[0].line);
const t = byPeriod(all, HOME, 3, null), so = byPeriod(all, HOME, 4, { phase: "outro", home: [true], away: [false], current: null, winner: AWAY });
check("goals by period add up", t.home.join() === "2,1,0" && t.away.join() === "1,0,0" && t.cols.join() === "1st,2nd,3rd", `${t.home} and ${t.away}`);
check("a shootout has a column of its own", so.cols.join() === "1st,2nd,3rd,OT,SO" && so.away[4] === 1 && so.home[4] === 0);
check("overtimes are named", periodWords(4) === "overtime" && periodWords(5) === "2nd overtime" && periodWords(7) === "4th overtime");
{
  // nothing over a shootout attempt or a penalty shot while he's on his way in, and the opening matchup is gone by the faceoff
  const at = (x: Partial<Moment>): Graphic | null => graphicNow({ show: 0, speed: 1, period: 1, clock: 0, done: false, revealed: [], stoppage: null, stopAt: 0, goal: null, last: null, introAt: null, sent: [], so: null, home: HOME, away: AWAY, short: (t) => t, name: (id) => `#${id}`, ...x });
  const so = (t: number, scored?: boolean) => at({ so: { phase: "attempt", home: [], away: [], current: { round: 1, team: HOME, shooter: 1, goalie: 2, at: t, ...(scored == null ? {} : { scored }) } } });
  check("a shootout attempt: who it is before he goes, nothing while he's on his way, then how it went", so(1)?.kind === "shot" && so(SHOOTOUT.go + 1) === null && so(SHOOTOUT.release) === null && so(SHOOTOUT.release + 1, true)?.kind === "shot");
  const ps = (t: number) => at({ show: 100 + t, stopAt: 100, stoppage: { cause: "penaltyShot", team: HOME, ps: { start: 100, shooter: 1, goalie: 2, fouler: 3, infraction: "Hooking", scored: false } } });
  check("a penalty shot the same", ps(PS.go)?.kind === "shot" && ps(PS.go + 2) === null && ps(PS.release + 1)?.kind === "shot");
  check("the matchup is up before the opening faceoff only, at any speed", [1, 3, 6].every((speed) => at({ speed, introAt: 0, show: 4, stoppage: { cause: "period" } })?.kind === "matchup" && at({ speed, introAt: 0, show: 10 }) === null));
  const to = (t: number) => at({ show: 200 + t, clock: 900, stopAt: 200, stoppage: { cause: "frozen", team: HOME, timeout: { team: HOME, from: 202 } } });
  check("a timeout: whose it is", to(1) === null && to(3)?.kind === "words" && to(12) === null);
}
const bug = (x: Partial<ScoreBug>): ScoreBug => ({ period: 2, remaining: 600, shots: { home: 1, away: 2 }, pp: null, skaters: { home: 5, away: 5 }, done: false, ...x });
const mp = (x: Partial<ScoreBug>) => manpower(bug(x), HOME, AWAY);
check("manpower: even, a power play, a two-man edge, an empty net", mp({}) === null && mp({ pp: { tri: AWAY, left: 60 }, skaters: { home: 4, away: 5 } })?.text === "Power play" && mp({ pp: { tri: HOME, left: 30 }, skaters: { home: 5, away: 3 } })?.text === "5 on 3"
  && mp({ skaters: { home: 5, away: 6 } })?.tri === AWAY && mp({ skaters: { home: 5, away: 6 } })?.text === "Empty net");

console.log(failed ? `\n${failed} check(s) failed` : "\nAll passed");
process.exit(failed ? 1 : 0);
