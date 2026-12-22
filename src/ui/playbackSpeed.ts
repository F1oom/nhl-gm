/**
 * How fast a watched game plays, and how long that leaves.
 *
 * A speed is game seconds per real second, and its button says so: 1× is real time, 4× is four times as fast. The 2D
 * rink and the 3D view each remember their own: real time suits players skating in 3D, and would crawl on the rink.
 */
import { saveStorage } from "./saveStore.ts";

export type PlaybackView = "2d" | "3d";
export const SPEEDS = [1, 2, 4, 8, 16] as const;
export const DEFAULT_SPEED: Record<PlaybackView, number> = { "2d": 16, "3d": 1 };
export const SPEED_KEYS: Record<PlaybackView, string> = { "2d": "nhl-gm-speed-2d", "3d": "nhl-gm-speed-3d" };

/** The speed you last picked for this view (remembered in this browser), else its default. */
export function savedSpeed(view: PlaybackView): number {
  try { const v = Number(saveStorage.getItem(SPEED_KEYS[view])); return (SPEEDS as readonly number[]).includes(v) ? v : DEFAULT_SPEED[view]; } catch { return DEFAULT_SPEED[view]; }
}
export function saveSpeed(view: PlaybackView, v: number) {
  try { saveStorage.setItem(SPEED_KEYS[view], String(v)); } catch { /* not saved: fine */ }
}

/** How long play stops on a goal, in real milliseconds, so you see who scored. */
export const GOAL_HOLD_MS = 2600;
/** Show seconds from a goal (the shot leaving the stick) to the puck in the net and the goal counting on screen. */
export const GOAL_LAG = 0.6;

const PERIOD = 1200, REGULATION = 3 * PERIOD;
/** What a usual game adds to its clock: stoppages (show seconds for each second of play) and goals (scripts/speed-check.ts measures both). */
const DEAD_SHARE = 0.207, GOALS = 6.5, GOAL_DEAD = 26;

/** Real seconds a usual game takes to play out this much of its clock: the play, the stoppages, and the wait on each goal. */
export function realSeconds(play: number, speed: number): number {
  const wait = Math.max(0, GOAL_HOLD_MS / 1000 + GOAL_LAG - GOAL_DEAD / speed); // a goal is held on screen this much longer than its stoppage lasts
  return (play * (1 + DEAD_SHARE)) / speed + GOALS * (play / REGULATION) * wait;
}

/** A length of time in words: "about 9 min". */
export function about(seconds: number): string {
  if (seconds >= 90) return `about ${Math.round(seconds / 60)} min`;
  if (seconds >= 55) return "about a minute";
  return `about ${Math.max(10, Math.round(seconds / 10) * 10)} sec`;
}

/**
 * The time left at this speed, or null when nobody can say (overtime ends when it ends). It's worked out from the clock
 * and a usual game, never from what's still to come: knowing there's an overtime would give the game away.
 */
export function timeLeft(s: { period: number; periodElapsed: number; done: boolean }, speed: number): string | null {
  if (s.done || s.period > 3) return null;
  const play = Math.max(0, (3 - s.period) * PERIOD + PERIOD - s.periodElapsed);
  if (play < 1) return null;
  const t = about(realSeconds(play, speed));
  return `${t[0].toUpperCase()}${t.slice(1)} left`;
}

/** What a speed's button says when you point at it. */
export const speedTitle = (v: number) => `${v === 1 ? "Real time" : `${v} times real speed`}: a whole game takes ${about(realSeconds(REGULATION, v))}`;
