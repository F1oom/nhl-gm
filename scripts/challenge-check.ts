/**
 * Coach's challenges and video review, headlessly: about as many challenges as
 * the NHL sees and about as many overturned (offside nearly always, goaltender
 * interference about half the time); a failed challenge costs a delay-of-game
 * minor; the league reviews late goals itself; an overturned goal never
 * counts anywhere; and in a live game a goal against you waits for your call,
 * the video coach's confidence means what it says, and calling it the AI's
 * way plays the same game as a simmed one.
 *
 * Run:  node --import tsx scripts/challenge-check.ts
 */
const mem = new Map<string, string>();
(globalThis as { localStorage?: unknown }).localStorage = {
  getItem: (k: string) => mem.get(k) ?? null, setItem: (k: string, v: string) => void mem.set(k, v), removeItem: (k: string) => void mem.delete(k),
  clear: () => mem.clear(), key: () => null, length: 0,
};
const { LEAGUE } = await import("../src/ui/league.ts");
const { buildSimTeam } = await import("../src/engine/roster.ts");
const { simulateGame, startGame } = await import("../src/engine/sim/engine.ts");
type Res = import("../src/engine/sim/events.ts").SimResult;

let fails = 0;
const check = (ok: boolean, what: string) => { if (!ok) fails++; console.log(`  ${ok ? "ok  " : "FAIL"} ${what}`); };
const f2 = (x: number) => x.toFixed(2), pct = (a: number, b: number) => (b ? (100 * a) / b : NaN);

const teams = LEAGUE.teams.map((t) => buildSimTeam(LEAGUE.players, t));
let g = 0, goals = 0, leagueRev = 0, leagueLate = true, upheld = 0, penalties = 0, penaltyRight = true, books = true;
const kinds: Record<string, [number, number]> = {};
for (let i = 0; i < 2624; i++) {
  const h = teams[i % 32], a = teams[(i * 7 + 5) % 32];
  if (h === a) continue;
  const r = simulateGame(h, a, 90000 + i); g++;
  goals += r.final.home + r.final.away;
  // an overturned goal never counts: the score is the goals on the sheet (plus a shootout winner), and every goalie's books balance
  const sheet = (tri: string) => r.events.filter((e) => e.type === "goal" && e.team === tri).length;
  const so = r.endedIn === "SO" ? 1 : 0;
  if (sheet(r.home.teamId) + (so && r.winner === r.home.teamId ? 1 : 0) !== r.final.home || sheet(r.away.teamId) + (so && r.winner === r.away.teamId ? 1 : 0) !== r.final.away) books = false;
  for (const b of [r.home, r.away]) for (const gl of b.goalies) if (gl.shotsAgainst !== gl.saves + gl.goalsAgainst) books = false;
  for (let k = 0; k < r.events.length; k++) {
    const e = r.events[k];
    if (e.type === "penalty" && e.infraction.startsWith("Delay of game (unsuccessful")) penalties++;
    if (e.type !== "review") continue;
    if (e.by === "league") { leagueRev++; if (!(e.period >= 4 || e.clock >= 3540)) leagueLate = false; continue; }
    const x = (kinds[e.kind] ??= [0, 0]); x[0]++;
    if (e.overturned) x[1]++;
    else {
      upheld++;
      const next = r.events.slice(k + 1, k + 4).find((n) => n.type === "penalty");
      if (!next || next.type !== "penalty" || next.team !== e.team) penaltyRight = false;
    }
  }
}
const tot = Object.values(kinds).reduce((t, x) => t + x[0], 0), over = Object.values(kinds).reduce((t, x) => t + x[1], 0);
const rate = (k: string) => pct(kinds[k]?.[1] ?? 0, kinds[k]?.[0] ?? 0);
console.log(`  ${g} games: ${f2(tot / g)} challenges a game, ${pct(over, tot).toFixed(0)}% overturned (offside ${kinds.offside?.[0]}, ${rate("offside").toFixed(0)}%; interference ${kinds.interference?.[0]}, ${rate("interference").toFixed(0)}%; missed stoppage ${kinds.stoppage?.[0]}, ${rate("stoppage").toFixed(0)}%); ${leagueRev} goals taken back by the league's own reviews`);
check(tot / g >= 0.13 && tot / g <= 0.25 && pct(over, tot) >= 60 && pct(over, tot) <= 80, "about as many challenges as the NHL (about 0.18 a game), two in three or so overturned");
check(rate("offside") >= 80 && rate("interference") >= 40 && rate("interference") <= 70, "offside challenges nearly always win; interference is a judgment call");
check(penalties === upheld && penaltyRight, `every failed challenge is a delay-of-game penalty on the side that challenged (${penalties})`);
check(leagueRev > 0 && leagueLate, "the league reviews goals itself only in the last minute and in overtime");
check(books, "an overturned goal never counts: not on the scoreboard, not against the goalie");
check(goals / g / 2 >= 2.9 && goals / g / 2 <= 3.4, `scoring stays NHL-like (${f2(goals / g / 2)} goals a club game)`);

// --- your call ----------------------------------------------------------------------------
const T = (tri: string) => teams[LEAGUE.teams.findIndex((t) => t.tri === tri)];
const play = (i: number, call: (r: { sure: number; aiWould: boolean }) => boolean, log?: { sure: number; won: boolean }[]) => {
  const s = startGame(T("BUF"), T("TBL"), 30000 + i);
  s.coachChallenges("home");
  let asked = 0;
  while (!s.done) {
    s.advance(Infinity);
    const p = s.pendingReview;
    if (p) {
      asked++;
      const c = call(p);
      const before = s.liveEvents.length;
      s.decideChallenge(c);
      const rev = s.liveEvents.slice(before).find((e) => e.type === "review");
      if (c && log && rev?.type === "review") log.push({ sure: p.sure, won: rev.overturned });
    }
  }
  return { res: s.result as Res, asked };
};
let same = 0, askedGames = 0, asks = 0;
for (let i = 0; i < 60; i++) {
  const a = play(i, (p) => p.aiWould), b = simulateGame(T("BUF"), T("TBL"), 30000 + i);
  if (a.res.final.home === b.final.home && a.res.final.away === b.final.away && a.res.events.length === b.events.length) same++;
  if (a.asked) askedGames++;
  asks += a.asked;
}
console.log(`  60 live games: asked ${asks} times in ${askedGames} games`);
check(same === 60, `calling every review the AI's way plays the same game as a simmed one (${same}/60)`);
check(asks > 0, "a goal against you waits for your call when the video coach sees something");
const log: { sure: number; won: boolean }[] = [];
// 4,500 games: 1,500 gave only about 70 low-confidence calls, and a calibrated coach (26% said, 27% won over 4,500) could miss by 13 points
for (let i = 0; i < 4500; i++) play(i + 100, () => true, log);
const lo = log.filter((x) => x.sure < 0.5), hi = log.filter((x) => x.sure >= 0.5);
const expLo = lo.reduce((t, x) => t + x.sure, 0) / lo.length, expHi = hi.reduce((t, x) => t + x.sure, 0) / hi.length;
const wonLo = lo.filter((x) => x.won).length / lo.length, wonHi = hi.filter((x) => x.won).length / hi.length;
console.log(`  challenging everything: when he's under 50% sure (${lo.length}) he says ${(100 * expLo).toFixed(0)}% and it wins ${(100 * wonLo).toFixed(0)}%; when he's surer (${hi.length}) he says ${(100 * expHi).toFixed(0)}% and it wins ${(100 * wonHi).toFixed(0)}%`);
check(Math.abs(wonLo - expLo) < 0.12 && Math.abs(wonHi - expHi) < 0.12 && wonHi > wonLo + 0.3, "the video coach's confidence means what it says");
// leaving a pending call alone (resume, or leaving the game early) goes the AI's way
let resumed = 0, finished = false;
for (let i = 0; i < 300 && !resumed; i++) {
  const s = startGame(T("BUF"), T("TBL"), 30000 + i);
  s.coachChallenges("home"); s.holdAtBreaks();
  while (!s.done) { s.advance(Infinity); if (s.pendingReview) resumed++; s.resume(); }
  finished = resumed > 0 && s.done;
}
check(finished, "a review left waiting (leaving the game early) is settled for you and the game plays on to the end");
console.log(fails ? `\n${fails} check(s) failed` : "\nall checks passed");
