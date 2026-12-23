/**
 * The owner. Each season they set goals that fit the roster you've got — a
 * contender is expected to go deep, a rebuilding club just to be competitive —
 * plus a payroll limit and a youth goal. At season's end they review you:
 * goals met build trust, goals missed spend it, and a GM who runs out of trust
 * is fired.
 */
import { count } from "./words.ts";

export type OwnerGoal =
  | { kind: "playoffRounds"; rounds: number; text: string } // win N playoff rounds (0 = make the playoffs)
  | { kind: "points"; points: number; text: string }
  | { kind: "payroll"; max: number; min?: number; text: string } // min: the salary floor (goals set before it counted have none)
  | { kind: "youth"; players: number; age: number; games: number; text: string };

export interface OwnerGoals {
  year: number; team: string; tier: Tier; goals: OwnerGoal[]; staffBudget?: number;
  from?: { gp: number; pts: number; youth?: Record<number, number> }; // hired partway through the season: the club's record (and each young player's games) when you arrived; only what follows counts
}

/**
 * Goals for a GM hired partway through a season: the owner judges only the games left. The points
 * target is the full-season target's pace over those games, eased a little (the owner hired you
 * knowing what the club was), and a young player needs his games in proportion.
 */
export function midSeasonGoals(g: OwnerGoals, gp: number, pts: number): OwnerGoals {
  const left = Math.max(1, SEASON_GAMES - gp);
  const share = left / SEASON_GAMES;
  const goals = g.goals.map((x): OwnerGoal => {
    if (x.kind === "points" || x.kind === "playoffRounds") {
      const full = x.kind === "points" ? x.points : 90 + 4 * x.rounds;
      const points = Math.max(1, Math.round(full * share * 0.9));
      return { kind: "points", points, text: `Earn at least ${points} points in your ${count(left, "game")}` };
    }
    if (x.kind === "youth") {
      const games = Math.max(5, Math.round(x.games * share));
      return { ...x, games, text: x.text.replace(/at least \d+ games/, `at least ${games} games`) };
    }
    return x;
  });
  return { ...g, goals, from: { gp, pts } };
}

/** What the owner will spend on coaches each season, by how good the club is. */
export const STAFF_BUDGET: Record<"contender" | "playoff" | "bubble" | "rebuild", number> = { contender: 8.5e6, playoff: 7e6, bubble: 6e6, rebuild: 5e6 };
export const DEFAULT_STAFF_BUDGET = 6e6;
export type Tier = "contender" | "playoff" | "bubble" | "rebuild";

export interface SeasonResult {
  points: number;
  gamesPlayed: number;
  madePlayoffs: boolean;
  roundsWon: number; // playoff series won
  champion: boolean;
  payroll: number;
  youthWithGames: number; // young players who reached the games threshold
}

export interface GoalOutcome { text: string; met: boolean; detail: string; delta: number }
export interface OwnerReview { year: number; team: string; outcomes: GoalOutcome[]; cupBonus: number; trustBefore: number; trustAfter: number; verdict: string; midSeason?: boolean }

export const START_TRUST = 60;
export const HOT_SEAT = 40;
export const FIRED_BELOW = 25;
export const SEASON_GAMES = 84;

const money = (n: number) => `$${(n / 1e6).toFixed(1)}M`;

/**
 * Goals for a team whose roster ranks `rank` (0 = strongest) of `teams`.
 * `committed` is the payroll already on the books (a budget below it would be unfair) and
 * `young` how many players aged 23 or under the club has, NHL and minors, and `elite` how many elite skaters in their
 * prime: a club built around two of them is trying to win now, however thin the rest of the roster is (beta review B-62:
 * Edmonton, with McDavid and Draisaitl, was told to rebuild, and veterans wouldn't talk to it).
 */
export function ownerGoals(year: number, team: string, rank: number, teams: number, cap: number, committed = 0, young = 3, floor = 0, elite = 0): OwnerGoals {
  const pct = teams > 1 ? rank / (teams - 1) : 0.5;
  let tier: Tier = pct <= 0.15 ? "contender" : pct <= 0.45 ? "playoff" : pct <= 0.7 ? "bubble" : "rebuild";
  if (elite >= 2 && tier === "rebuild") tier = "bubble";
  const compete: OwnerGoal =
    tier === "contender" ? { kind: "playoffRounds", rounds: 2, text: "Win two playoff rounds" }
    : tier === "playoff" ? { kind: "playoffRounds", rounds: 1, text: "Win a playoff round" }
    : tier === "bubble" ? { kind: "playoffRounds", rounds: 0, text: "Make the playoffs" }
    : pct >= 0.88 ? { kind: "points", points: 70, text: "Earn at least 70 points" }
    : { kind: "points", points: 78, text: "Earn at least 78 points" };
  // budget clubs (rebuilding / bubble) are asked to leave some cap room unspent
  // ...but never less than what's already committed plus a little room to work
  const budget = tier === "rebuild" ? cap * 0.9 : tier === "bubble" ? cap * 0.96 : cap;
  const max = Math.min(cap, Math.ceil(Math.max(budget, committed + 1e6) / 1e5) * 1e5);
  // and never below the floor: a club that won't spend is breaking the CBA, and the owner pays for it
  const payroll: OwnerGoal = floor > 0
    ? { kind: "payroll", max, min: floor, text: max >= cap ? `Keep payroll between the ${money(floor)} floor and the cap` : `Keep payroll between ${money(floor)} and ${money(max)}` }
    : { kind: "payroll", max, text: max >= cap ? "Stay under the salary cap" : `Keep payroll at or under ${money(max)}` };
  const rebuilding = tier === "rebuild" || tier === "bubble";
  const n = Math.max(1, Math.min(rebuilding ? 3 : 2, young));
  const games = rebuilding ? 50 : 40;
  const youth: OwnerGoal = { kind: "youth", players: n, age: 23, games, text: `Give ${n === 1 ? "a player" : `${["", "one", "two", "three"][n]} players`} aged 23 or under at least ${games} games` };
  return { year, team, tier, goals: [compete, payroll, youth], staffBudget: STAFF_BUDGET[tier] };
}

export const TIER_LABEL: Record<Tier, string> = {
  contender: "a Stanley Cup contender",
  playoff: "a playoff team",
  bubble: "a bubble team",
  rebuild: "a rebuilding club",
};

/** How much a goal weighs when it's met (+) or missed (−). */
function weight(g: OwnerGoal): [number, number] {
  if (g.kind === "playoffRounds" || g.kind === "points") return [14, -20];
  if (g.kind === "payroll") return [5, -12];
  return [6, -6];
}

export function judge(g: OwnerGoal, r: SeasonResult): GoalOutcome {
  const [win, loss] = weight(g);
  let met = false, detail = "";
  if (g.kind === "playoffRounds") {
    met = g.rounds === 0 ? r.madePlayoffs : r.roundsWon >= g.rounds;
    detail = !r.madePlayoffs ? "Missed the playoffs" : r.champion ? "Won the Stanley Cup" : `Won ${r.roundsWon} playoff round${r.roundsWon === 1 ? "" : "s"}`;
    // going well beyond the target earns a little extra
    if (met && r.madePlayoffs) return { text: g.text, met, detail, delta: win + Math.max(0, r.roundsWon - g.rounds) * 4 };
    // made the playoffs but fell short of the target: partial credit
    if (!met && r.madePlayoffs) return { text: g.text, met, detail, delta: Math.max(loss, -6 * (g.rounds - r.roundsWon)) };
  } else if (g.kind === "points") {
    met = r.points >= g.points;
    detail = `${r.points} points`;
    if (met) return { text: g.text, met, detail, delta: win + (r.madePlayoffs ? 8 : 0) };
    // a near miss costs a little, and ten points short costs the lot
    return { text: g.text, met, detail: `${detail}, ${g.points - r.points} short`, delta: Math.max(loss, -2 * (g.points - r.points)) };
  } else if (g.kind === "payroll") {
    met = r.payroll <= g.max && r.payroll >= (g.min ?? 0);
    detail = r.payroll < (g.min ?? 0) ? `Payroll ${money(r.payroll)}, under the ${money(g.min!)} floor` : `Payroll ${money(r.payroll)}`;
  } else {
    met = r.youthWithGames >= g.players;
    detail = `${r.youthWithGames} young player${r.youthWithGames === 1 ? "" : "s"} reached ${g.games} games`;
  }
  return { text: g.text, met, detail, delta: met ? win : loss };
}

/** `extras`: lines beyond the goals (the fans' mood, a promise made to the media). */
export function review(goals: OwnerGoals, r: SeasonResult, trustBefore: number, extras: GoalOutcome[] = [], lossScale = 1): OwnerReview {
  // a missed goal costs more or less with the owner's patience (difficulty.ts); extras are as given
  const outcomes = [...goals.goals.map((g) => judge(g, r)).map((o) => (o.delta < 0 && lossScale !== 1 ? { ...o, delta: Math.round(o.delta * lossScale) } : o)), ...extras];
  const cupBonus = r.champion ? 25 : 0;
  const trustAfter = Math.max(0, Math.min(100, trustBefore + outcomes.reduce((s, o) => s + o.delta, 0) + cupBonus));
  const verdict = r.champion ? "You brought the Cup home. The owner couldn't be happier."
    : trustAfter < FIRED_BELOW ? "The owner has lost confidence in you."
    : trustAfter < HOT_SEAT ? "You're on the hot seat. Another season like this and you're gone."
    : trustAfter >= 80 ? "The owner is thrilled with the direction of the club."
    : trustAfter >= trustBefore ? "The owner is pleased with the progress."
    : "The owner expected more, but you keep your job.";
  return { year: goals.year, team: goals.team, outcomes, cupBonus, trustBefore, trustAfter, verdict };
}

/** Live status while the season is running. */
export type GoalStatus = "met" | "on track" | "at risk" | "missed" | "pending";

export interface LiveState {
  phase: "regular" | "playoffs" | "complete";
  points: number;
  gamesPlayed: number;
  inPlayoffSpot: boolean;
  madePlayoffs: boolean;
  roundsWon: number;
  eliminated: boolean;
  payroll: number;
  youthGames: number[]; // games played by each young player so far
  games?: number; // the games you're judged on: the season, or (hired partway through) the games left when you arrived
}

export function goalStatus(g: OwnerGoal, s: LiveState): { status: GoalStatus; note: string } {
  const games = s.games ?? SEASON_GAMES;
  const left = Math.max(0, games - s.gamesPlayed);
  const notYet = games < SEASON_GAMES ? "Your first game is next" : "Season hasn't started";
  if (g.kind === "playoffRounds") {
    if (s.phase === "regular") {
      if (s.gamesPlayed === 0) return { status: "pending", note: notYet };
      return s.inPlayoffSpot ? { status: "on track", note: "In a playoff spot" } : { status: "at risk", note: "Outside the playoff spots" };
    }
    if (!s.madePlayoffs) return { status: "missed", note: "Missed the playoffs" };
    if (s.roundsWon >= g.rounds) return { status: "met", note: g.rounds === 0 ? "Made the playoffs" : `Won ${s.roundsWon} round${s.roundsWon === 1 ? "" : "s"}` };
    return s.eliminated ? { status: "missed", note: `Out after ${s.roundsWon} round${s.roundsWon === 1 ? "" : "s"}` } : { status: "on track", note: "Still alive" };
  }
  if (g.kind === "points") {
    if (s.points >= g.points) return { status: "met", note: `${s.points} points` };
    if (s.phase !== "regular") return { status: "missed", note: `${s.points} points` };
    if (s.gamesPlayed === 0) return { status: "pending", note: notYet };
    const pace = Math.round((s.points / s.gamesPlayed) * games);
    return { status: pace >= g.points ? "on track" : "at risk", note: `On pace for ${pace}` };
  }
  if (g.kind === "payroll") {
    const under = s.payroll < (g.min ?? 0);
    const ok = s.payroll <= g.max && !under;
    return { status: s.phase === "complete" ? (ok ? "met" : "missed") : ok ? "on track" : "at risk", note: under ? `Payroll ${money(s.payroll)}, under the ${money(g.min!)} floor` : `Payroll ${money(s.payroll)} of ${money(g.max)}` };
  }
  // youth: project each young player's games over the full season
  const reached = s.youthGames.filter((n) => n >= g.games).length;
  if (reached >= g.players) return { status: "met", note: `${reached} have ${g.games}+ games` };
  if (s.phase !== "regular") return { status: "missed", note: `${reached} reached ${g.games} games` };
  if (s.gamesPlayed === 0) return { status: "pending", note: notYet };
  const projected = s.youthGames.filter((n) => n + (n / Math.max(1, s.gamesPlayed)) * left >= g.games).length;
  return { status: projected >= g.players ? "on track" : "at risk", note: `${projected} on pace for ${g.games} games` };
}

/**
 * The owner checks in a third and two-thirds of the way through the season:
 * results against what was expected (the points pace a playoff run needs, or
 * the points goal) and how the fans feel. Losing badly costs trust now, not
 * only at season's end, so a GM can be fired before the season is out.
 * Returns the change before the owner's patience scales the losses.
 */
export const CHECK_INS = [1 / 3, 2 / 3];
export function checkIn(goals: OwnerGoals, s: LiveState, fans: number | null): { delta: number; note: string } {
  const compete = goals.goals.find((g) => g.kind === "playoffRounds" || g.kind === "points");
  // a mid-season hire's points goal covers only his games: as a full-season pace
  const games = SEASON_GAMES - (goals.from?.gp ?? 0);
  const target = !compete ? 90 : compete.kind === "points" ? Math.round((compete.points * SEASON_GAMES) / Math.max(1, games)) : 90 + 4 * compete.rounds;
  const pace = s.gamesPlayed ? Math.round((s.points / s.gamesPlayed) * SEASON_GAMES) : target;
  const diff = pace - target;
  let delta = diff >= 0 ? Math.min(3, Math.floor(diff / 6)) : Math.max(-12, Math.round(diff / 4));
  const parts = [`On pace for ${pace} points; the owner expected about ${target}.`];
  if (fans != null && fans < 20) { delta -= 4; parts.push("The fans are in open revolt."); }
  else if (fans != null && fans < 35) { delta -= 2; parts.push("The fans are restless."); }
  return { delta, note: parts.join(" ") };
}

/** How safe your job is at a given trust level. */
export function jobStatus(trust: number): { label: string; tone: "good" | "warn" | "bad" | "" } {
  if (trust >= 75) return { label: "Secure", tone: "good" };
  if (trust >= 55) return { label: "Stable", tone: "" };
  if (trust >= HOT_SEAT) return { label: "Under pressure", tone: "warn" };
  return { label: "Hot seat", tone: "bad" };
}

/** What a goal is worth when met and when missed, for display. `upTo`: a near miss costs less than that. */
export function goalStakes(g: OwnerGoal, lossScale = 1): { win: number; loss: number; upTo: boolean } {
  const [win, loss] = weight(g);
  return { win, loss: lossScale === 1 ? loss : Math.round(loss * lossScale), upTo: g.kind === "points" || (g.kind === "playoffRounds" && g.rounds > 0) };
}
