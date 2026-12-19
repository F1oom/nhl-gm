/**
 * Team tactics: the coaching dials a GM sets on top of the lineup. Each one is
 * a trade-off, not a free upgrade —
 *
 *  - Style:      offensive teams create more but give up odd-man rushes;
 *                defensive teams choke games down and protect the slot at the
 *                cost of their own chances.
 *  - Forecheck:  an aggressive forecheck forces turnovers and pins the other
 *                side in, but draws more penalties, tires skaters faster and
 *                gives up rushes when it's beaten; passive is the reverse.
 *  - Deployment: how ice time is spread. Riding the top lines puts your stars
 *                out more, but they fatigue late in games; rolling four lines
 *                keeps legs fresh but gives the 4th line real minutes.
 *  - Goalie workload: how often the starter plays. In a season the coach picks
 *                each night's goalie by it (season/rest.ts): the backup gets
 *                second nights of back-to-backs and nights off, and a goalie
 *                starting both nights plays worse. Outside a season (a single
 *                game) a heavy workload just means a slightly tired starter.
 *  - Adaptive:   late in the 3rd, chase the game when trailing and shut it
 *                down when leading, regardless of base style.
 */
export type Style = "offensive" | "balanced" | "defensive";
export type Forecheck = "passive" | "normal" | "aggressive";
export type Deployment = "ride" | "balanced" | "roll";
export type GoalieWorkload = "heavy" | "normal" | "split";
export type GoaliePull = "conservative" | "normal" | "aggressive";

export interface Tactics {
  style: Style;
  forecheck: Forecheck;
  deployment: Deployment;
  goalieWorkload: GoalieWorkload;
  adaptive: boolean;
  goaliePull?: GoaliePull; // optional: older saved tactics predate it (treated as "normal")
}

/**
 * A game plan against one opponent: a different style or forecheck for that
 * club, and line matching (which of your lines and pairs shadow their top line).
 */
export interface GamePlan {
  style?: Style;
  forecheck?: Forecheck;
  shadow?: { fwd: number | null; def: number | null };
}

/** A system is a style and a forecheck; players learn each one with games played. */
export const systemKey = (t: { style: Style; forecheck: Forecheck }) => `${t.style}/${t.forecheck}`;

export const DEFAULT_TACTICS: Tactics = {
  style: "balanced",
  forecheck: "normal",
  deployment: "balanced",
  goalieWorkload: "normal",
  adaptive: true,
  goaliePull: "normal",
};

/**
 * Seconds left in the 3rd when a trailing team pulls its goalie for an extra
 * attacker, by deficit. Modern NHL coaches pull around two minutes down one.
 */
export const PULL_SECONDS: Record<GoaliePull, { 1: number; 2: number }> = {
  conservative: { 1: 75, 2: 120 },
  normal: { 1: 130, 2: 190 },
  aggressive: { 1: 200, 2: 270 },
};

/**
 * Style, applied from each side's point of view: `offense`/`attempt` when it
 * has the puck, `defense`/`oppAttempt`/`rushAgainst` when the other team does.
 * `rushAgainst` shifts how dangerous the other side's chances are: pinching
 * defencemen give up odd-man rushes; a team sitting back protects the slot.
 */
export const STYLE_EFFECT: Record<Style, { offense: number; defense: number; attempt: number; oppAttempt: number; rushAgainst: number }> = {
  offensive: { offense: 2, defense: -3, attempt: 0.035, oppAttempt: 0.025, rushAgainst: 0.045 },
  balanced: { offense: 0, defense: 0, attempt: 0, oppAttempt: 0, rushAgainst: 0 },
  defensive: { offense: -2, defense: 3.5, attempt: -0.03, oppAttempt: -0.04, rushAgainst: -0.025 },
};

/**
 * Applied from the DEFENDING team's forecheck to the attacking possession. An
 * aggressive forecheck pins the other side (fewer attempts) but when they get
 * out, it's often an odd-man rush (`rushAgainst`: more dangerous chances).
 */
export const FORECHECK_EFFECT: Record<Forecheck, { oppAttempt: number; penalty: number; fatigue: number; takeaway: number; rushAgainst: number }> = {
  passive: { oppAttempt: 0.02, penalty: 0.7, fatigue: 0.8, takeaway: 0.18, rushAgainst: -0.01 },
  normal: { oppAttempt: 0, penalty: 1, fatigue: 1, takeaway: 0.25, rushAgainst: 0 },
  aggressive: { oppAttempt: -0.03, penalty: 1.35, fatigue: 1.2, takeaway: 0.35, rushAgainst: 0.015 },
};

/** Shift-length multipliers per forward line / defense pair (each set averages 1). */
export const DEPLOYMENT_SHIFTS: Record<Deployment, { fwd: [number, number, number, number]; def: [number, number, number] }> = {
  ride: { fwd: [1.24, 1.08, 0.92, 0.76], def: [1.2, 1.0, 0.8] }, // top line about 31% of even-strength time, the fourth 19% (was 34% and 16%: too many 50-goal scorers once shot choice spread out)
  balanced: { fwd: [1.12, 1.04, 0.96, 0.88], def: [1.1, 1.0, 0.9] },
  roll: { fwd: [1, 1, 1, 1], def: [1, 1, 1] },
};

/** Share of regular-season starts handed to the backup. */
export const BACKUP_SHARE: Record<GoalieWorkload, number> = { heavy: 0.12, normal: 0.28, split: 0.45 };

/** Per-point-of-missing-stamina quality penalty to an overworked starter. */
const WORKLOAD_FATIGUE: Record<GoalieWorkload, number> = { heavy: 0.1, normal: 0.03, split: 0 };

/** How much the starter's quality drops under a workload, given their stamina. */
export function starterFatigue(workload: GoalieWorkload, stamina: number): number {
  return Math.max(0, 90 - stamina) * WORKLOAD_FATIGUE[workload];
}

/**
 * In-game skater fatigue: a rating penalty once a player's ice time passes a
 * stamina-based threshold (≈15 min at 60 stamina, ≈18 min at 90).
 */
export function skaterFatigue(toiSeconds: number, stamina: number, rate = 1): number {
  const threshold = 12 + stamina * 0.065; // minutes
  return Math.max(0, toiSeconds / 60 - threshold) * 1.0 * rate;
}

export const TACTIC_LABELS = {
  style: { offensive: "Offensive", balanced: "Balanced", defensive: "Defensive" },
  forecheck: { passive: "Passive", normal: "Normal", aggressive: "Aggressive" },
  deployment: { ride: "Ride top lines", balanced: "Balanced", roll: "Roll four lines" },
  goalieWorkload: { heavy: "Heavy", normal: "Normal", split: "Split" },
  goaliePull: { conservative: "Late", normal: "Normal", aggressive: "Early" },
} as const;
