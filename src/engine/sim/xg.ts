/**
 * Expected goals: how often an unblocked shot attempt (on goal or missed) goes
 * in for an average shooter against an average goalie, from what a public NHL
 * model knows about it: how far out it was taken, the angle, the kind of shot
 * (a tip, a slap shot, a backhand...), the strength (5-on-5, a power play,
 * short-handed, 4-on-4 or 3-on-3), and whether it was a rebound or came off
 * the rush.
 *
 * It's a logistic model fitted to the engine's own shots over full seasons (scripts/fit-xg.ts),
 * so league expected goals add up to league goals, by situation and by
 * distance. Blocked attempts carry no xG, and shots at an empty net are left
 * out, as in public NHL models.
 */
import type { Strength } from "./events.ts";
import { shotDistance, shotAngle, type ShotSpot, type ShotType } from "./shotLoc.ts";

export type Danger = "low" | "med" | "high";
/** EV is 5-on-5; EVO is the other even strengths (4-on-4, 3-on-3 overtime, an extra attacker on both sides' count). */
export type XgSituation = Strength | "EVO";

/** What else is known about a shot: a rebound (a second chance right after a save), or off the rush. */
export interface ShotFlags { rebound?: boolean; rush?: boolean }
/** The model's features for a shot: [1 per situation..., distance, close-in distance, angle, kind of shot..., rebound, rush]. */
export const XG_SITUATIONS: XgSituation[] = ["EV", "EVO", "PP", "PK"];
export const XG_TYPES: ShotType[] = ["snap", "slap", "backhand", "tip", "deflected", "wrap"]; // wrist shots are the baseline
export function xgFeatures(sp: { x: number; y: number; type: ShotType }, sit: XgSituation, flags: ShotFlags = {}): number[] {
  const d = shotDistance(sp), a = Math.min(100, shotAngle(sp));
  return [...XG_SITUATIONS.map((s) => (s === sit ? 1 : 0)), d / 10, Math.min(d, 10) / 10, Math.min(d, 25) / 10, a / 30, ...XG_TYPES.map((t) => (t === sp.type ? 1 : 0)), flags.rebound ? 1 : 0, flags.rush ? 1 : 0];
}

/** Fitted coefficients, in xgFeatures order (scripts/fit-xg.ts prints them). */
export const XG_COEF: number[] = [-0.9109, -0.7754, -0.1018, -0.9271, -0.5232, -0.1331, 0.1237, -0.5391, 0.1092, 0.1313, -0.1785, 0.377, 0.1205, -0.3104, 0.3314, 0.1533];

/** When on, every unblocked attempt is recorded (features and whether it went in): how the fit and the check measure the model. */
export const XG_TALLY: { on: boolean; rows: { f: number[]; g: 0 | 1; sit: XgSituation; d: number; type: ShotType; danger: Danger; rebound?: boolean; rush?: boolean }[] } = { on: false, rows: [] };

const sigmoid = (z: number) => 1 / (1 + Math.exp(-z));
/** The model's xG for a shot from this spot, of this kind, at this strength. */
export function xgModel(sp: { x: number; y: number; type: ShotType }, sit: XgSituation, flags: ShotFlags = {}): number {
  const f = xgFeatures(sp, sit, flags);
  let z = 0;
  for (let i = 0; i < f.length; i++) z += f[i] * XG_COEF[i];
  return sigmoid(z);
}

/** The expected goals of one shot attempt. */
export function xgOf(result: "goal" | "save" | "miss" | "block", sp: ShotSpot, sit: XgSituation, danger: Danger = "med", flags: ShotFlags = {}): number {
  if (result === "block") return 0;
  if (XG_TALLY.on) XG_TALLY.rows.push({ f: xgFeatures(sp, sit, flags), g: result === "goal" ? 1 : 0, sit, d: shotDistance(sp), type: sp.type, danger, ...flags });
  return xgModel(sp, sit, flags);
}
