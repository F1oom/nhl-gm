/**
 * Rest and goaltending through a season.
 *
 *  - Back-to-backs: the second night of a back-to-back costs a club's skaters
 *    a step (a little more on the road), as in the NHL, where the tired club
 *    gets about 48% of the chances and wins about 45% of the time.
 *  - Who starts in goal: each club's coach picks every night by its goalie
 *    workload setting. The backup usually gets the second night of a
 *    back-to-back, and a starter who has played a long run gets a night off.
 *    You can make the call yourself for your next game.
 *  - A goalie who started last night, or has carried a heavy load lately,
 *    plays below his rating (more so with less stamina).
 *
 * The dice for these calls come from each game's own stream, so a game's
 * choice can be shown before it's played and stays the same when it is.
 */
import type { Season } from "./season.ts";
import type { ScheduledGame } from "./types.ts";
import type { SimTeam } from "../sim/engine.ts";
import type { GoalieWorkload } from "../tactics.ts";
import type { Rng } from "../sim/rng.ts";
import type { PlayerId, TeamId } from "../types.ts";

/** A club's rest before a game. */
export interface Rest { lastDay: number | null; daysOff: number | null; b2b: boolean; roadB2b: boolean }

/** The club's last game before this day (searching back from the games already played). */
export function lastGame(season: Season, tri: TeamId, day: number): ScheduledGame | null {
  for (let i = Math.min(season.nextGame, season.schedule.length) - 1; i >= 0; i--) {
    const g = season.schedule[i];
    if (g.day >= day) continue;
    if (g.homeTri === tri || g.awayTri === tri) return g;
  }
  return null;
}

export function restBefore(season: Season, tri: TeamId, game: ScheduledGame): Rest {
  const prev = lastGame(season, tri, game.day);
  if (!prev) return { lastDay: null, daysOff: null, b2b: false, roadB2b: false };
  const b2b = prev.day === game.day - 1;
  return { lastDay: prev.day, daysOff: game.day - prev.day - 1, b2b, roadB2b: b2b && prev.awayTri === tri && game.awayTri === tri };
}

/** Rating points off every skater on the second night of a back-to-back (a bit more after travelling between road games; less with fitter legs). */
export const LEGS_B2B = 1.3;
export const LEGS_ROAD = 0.5;
export function legsPenalty(rest: Rest, avgStamina = 75): number {
  if (!rest.b2b) return 0;
  return (LEGS_B2B + (rest.roadB2b ? LEGS_ROAD : 0)) * clamp(1 + (75 - avgStamina) / 60, 0.7, 1.3);
}

// --- goaltending -------------------------------------------------------------

/** How often the backup gets the second night of a back-to-back, and a night off otherwise, by workload. */
export const B2B_BACKUP: Record<GoalieWorkload, number> = { heavy: 0.5, normal: 0.8, split: 1 };
export const NIGHT_OFF: Record<GoalieWorkload, number> = { heavy: 0.07, normal: 0.15, split: 0.36 };
/** About how many of 84 starts a healthy No. 1 gets by workload (measured: scripts/rest-check.ts). */
export const TYPICAL_STARTS: Record<GoalieWorkload, number> = { heavy: 63, normal: 58, split: 48 };
/** The longest run of starts before a night off, by workload. */
export const MAX_RUN: Record<GoalieWorkload, number> = { heavy: 14, normal: 8, split: 3 };

/** Rating points off a goalie tonight: started last night (about .012 off his save percentage), or a heavy load over the last ten days. */
export function goalieFatigue(starts: readonly number[] | undefined, day: number, stamina = 75): { penalty: number; why: string | null } {
  const scale = clamp(1 + (75 - stamina) / 60, 0.6, 1.4);
  const recent = (starts ?? []).filter((d) => d < day && d >= day - 10).length;
  const yesterday = (starts ?? []).includes(day - 1);
  const load = Math.max(0, recent - 4) * 1.2;
  // 14: with real stamina ratings (most starters 85+, so scale ~0.8) a second-night start costs about .008 save %, as in the NHL
  const penalty = ((yesterday ? 14 : 0) + load) * scale;
  const why = yesterday ? "played last night" : load ? `${recent} starts in ten days` : null;
  return { penalty: Math.round(penalty * 10) / 10, why };
}

export interface GoalieCall { id: PlayerId; reason: string; penalty: number; why: string | null; yours: boolean }

/**
 * Who starts in goal for this club tonight, and why: your own call if you made
 * one for this game, otherwise the coach's by the workload setting. Returns
 * null when the club has no healthy goalie to choose between.
 */
export function goalieCall(season: Season, team: SimTeam, game: ScheduledGame, hurt: ReadonlySet<number>, rng: Rng): GoalieCall | null {
  // the healthy goalies, the lineup's No. 1 and No. 2 first (a hurt No. 1's backup moves up, a call-up behind him)
  const healthy = [...new Set([team.lineup.starter, team.lineup.backup, ...team.goalieOrder].filter((id): id is PlayerId => id != null && !hurt.has(id) && team.players.has(id)))];
  const starter = healthy[0], backup = healthy[1];
  const stamina = (id: PlayerId) => team.players.get(id)?.stamina ?? 75;
  const starts = season.starts ?? {};
  const call = (id: PlayerId, reason: string, yours = false): GoalieCall => ({ id, reason, yours, ...goalieFatigue(starts[id], game.day, stamina(id)) });
  if (starter == null) {
    // nobody healthy: the first goalie on the depth chart dresses anyway (as the game does)
    const dressed = team.goalieOrder[0] ?? team.lineup.starter;
    return dressed == null ? null : call(dressed, "no healthy goalie, so he plays hurt");
  }
  // the dice are rolled every time, so the coach's call doesn't depend on whether you made one
  const u1 = rng.next(), u2 = rng.next();
  const mine = season.goalieCall;
  if (mine && mine.game === game.id && (mine.id === starter || mine.id === backup)) return call(mine.id, "your call", true);
  if (backup == null) return call(starter, "the only healthy goalie");
  const injuredNo1 = starter !== team.lineup.starter;
  const w = team.tactics.goalieWorkload;
  const rest = restBefore(season, team.id, game);
  const run = season.goalieRun?.[team.id];
  if (rest.b2b && (starts[starter] ?? []).includes(game.day - 1) && u1 < B2B_BACKUP[w]) return call(backup, "the No. 1 played last night");
  if (run && run[0] === starter && run[1] >= MAX_RUN[w]) return call(backup, `the No. 1 gets a night off after ${run[1]} straight starts`);
  // a stand-in for an injured No. 1 gets no regular nights off (he isn't handing the net to a call-up); back-to-backs and long runs still rest him
  if (!rest.b2b && !injuredNo1 && u2 < NIGHT_OFF[w]) return call(backup, "a regular night off for the No. 1");
  return call(starter, injuredNo1 ? "in for the injured No. 1" : !rest.b2b ? "the No. 1" : (starts[starter] ?? []).includes(game.day - 1) ? "the No. 1 plays both nights" : "the No. 1, fresh: the backup played last night");
}

/** The club with tonight's goalie in net (the other on the bench), his fatigue, and its skaters' legs. */
export function readyForTonight(season: Season, team: SimTeam, game: ScheduledGame, hurt: ReadonlySet<number>, rng: Rng): SimTeam {
  const c = goalieCall(season, team, game, hurt, rng);
  const rest = restBefore(season, team.id, game);
  const skaters = [...team.players.values()].filter((p) => !p.isGoalie);
  const stamina = skaters.length ? skaters.reduce((t, p) => t + p.stamina, 0) / skaters.length : 75;
  const legs = legsPenalty(rest, stamina);
  if (!c) return legs ? { ...team, legs } : team;
  const other = [team.lineup.starter, team.lineup.backup, ...team.goalieOrder].find((id) => id != null && id !== c.id && !hurt.has(id)) ?? team.lineup.backup;
  const lineup = { ...team.lineup, starter: c.id, backup: other };
  return { ...team, lineup, starterFatigue: { id: c.id, penalty: c.penalty }, ...(legs ? { legs } : {}) };
}

/** After a regular-season game: who started for each club. */
export function noteStarts(season: Season, home: SimTeam, away: SimTeam, day: number) {
  for (const t of [home, away]) {
    const id = t.lineup.starter;
    if (id == null) continue;
    const list = ((season.starts ??= {})[id] ??= []);
    list.push(day);
    if (list.length > 12) list.splice(0, list.length - 12);
    const run = (season.goalieRun ??= {})[t.id];
    season.goalieRun[t.id] = run && run[0] === id ? [id, run[1] + 1] : [id, 1];
    (season.startCount ??= {})[id] = (season.startCount[id] ?? 0) + 1;
  }
}

function clamp(x: number, lo: number, hi: number) { return Math.max(lo, Math.min(hi, x)); }
