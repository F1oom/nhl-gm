/**
 * Where a shot comes from and what kind of shot it is.
 *
 * Coordinates are the NHL's, in feet: centre ice is (0, 0), every shot is
 * turned to attack the net on the right (the goal line at x = 89, the blue
 * line at x = 25, the end boards at x = 100), and y runs from -42.5 to 42.5
 * with +y on the shooter's left as he faces the net.
 *
 * The engine grades each chance low, medium or high danger; that picks the
 * part of the ice (high danger is the inner slot and the crease, medium the
 * outer slot and the circles, low the point, the half-wall, sharp angles and
 * behind the net), and the spot within it is drawn here from the game's own
 * location stream (its own dice, so a shot's spot never reshuffles the rest of
 * the game). Defencemen shoot from farther out.
 *
 * Within its danger grade a closer, straighter shot, or a tip, goes in more
 * often than a long one from a bad angle. `spotFactor` is that edge, scaled so
 * each grade keeps the same scoring rate on average over a league's mix of
 * forwards' and defencemen's shots: where a shot comes from changes which
 * shots go in, and a defenceman's shots from the point go in far less often
 * than a forward's from the slot, as in the NHL.
 */
import { Rng } from "./rng.ts";

export type ShotType = "wrist" | "snap" | "slap" | "backhand" | "tip" | "deflected" | "wrap";
export const SHOT_TYPES: ShotType[] = ["wrist", "snap", "slap", "backhand", "tip", "deflected", "wrap"];
export const SHOT_TYPE_LABEL: Record<ShotType, string> = {
  wrist: "wrist shot", snap: "snap shot", slap: "slap shot", backhand: "backhand", tip: "tip-in", deflected: "deflection", wrap: "wraparound",
};
export interface ShotSpot { x: number; y: number; type: ShotType }
export type SpotGrade = "low" | "med" | "high";

export const NET_X = 89;
export const BLUE_X = 25;

/** Distance to the centre of the net, in feet. */
export const shotDistance = (s: { x: number; y: number }) => Math.hypot(NET_X - s.x, s.y);
/** Angle off the line straight out from the net, in degrees: 0 dead centre, 90 on the goal line, more from behind the net. */
export const shotAngle = (s: { x: number; y: number }) => (Math.atan2(Math.abs(s.y), NET_X - s.x) * 180) / Math.PI;

/** Inside the boards (the corners are rounded, 28 ft). */
export function inRink(x: number, y: number): boolean {
  if (Math.abs(y) > 41 || x > 99 || x < -99) return false;
  const cx = 72, cy = 42.5 - 28;
  if (x > cx && Math.abs(y) > cy) return (x - cx) ** 2 + (Math.abs(y) - cy) ** 2 <= 27 ** 2;
  return true;
}

const gauss = (r: Rng) => Math.sqrt(-2 * Math.log(1 - r.next())) * Math.cos(2 * Math.PI * r.next());
const between = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));
const side = (r: Rng) => (r.next() < 0.5 ? -1 : 1);

/** A spot by how far out from the goal line (dx) and how far across (y), redrawn until it's on the ice. */
function spot(_r: Rng, draw: () => [number, number]): { x: number; y: number } {
  for (let i = 0; i < 12; i++) {
    const [dx, y] = draw();
    const x = Math.round(NET_X - dx), yy = Math.round(y);
    if (inRink(x, yy)) return { x, y: yy };
  }
  return { x: 60, y: 0 };
}

/** Where an attempt of this grade comes from, for a forward or a defenceman. */
function place(r: Rng, grade: SpotGrade | "block", d: boolean): { x: number; y: number } {
  const u = r.next();
  if (grade === "high") {
    if (d) return spot(r, () => [between(14 + 5 * gauss(r), 4, 26), between(6 * gauss(r), -12, 12)]);
    if (u < 0.6) return spot(r, () => [between(11 + 5 * gauss(r), 2, 24), between(5.5 * gauss(r), -12, 12)]); // the slot
    if (u < 0.82) return spot(r, () => [between(5 + 2.5 * gauss(r), 1, 10), between(3.5 * gauss(r), -7, 7)]); // the crease
    return spot(r, () => [between(8 + 4 * gauss(r), 1, 18), side(r) * between(12 + 3 * gauss(r), 8, 19)]); // back door
  }
  if (grade === "med") {
    if (d) {
      if (u < 0.5) return spot(r, () => [between(50 + 5 * gauss(r), 44, 62), between(12 * gauss(r), -24, 24)]); // the middle of the point, through traffic
      if (u < 0.8) return spot(r, () => [between(36 + 6 * gauss(r), 24, 44), between(9 * gauss(r), -16, 16)]); // walking down into the high slot
      return spot(r, () => [between(30 + 6 * gauss(r), 18, 44), side(r) * between(20 + 5 * gauss(r), 12, 32)]);
    }
    if (u < 0.5) return spot(r, () => [between(28 + 6 * gauss(r), 18, 42), between(7 * gauss(r), -14, 14)]); // outer slot
    return spot(r, () => [between(20 + 7 * gauss(r), 6, 38), side(r) * between(21 + 5 * gauss(r), 12, 32)]); // the circles
  }
  // low danger, and blocked attempts (which are mostly long shots)
  if (grade === "block" && !d && u < 0.45) return place(r, "med", false);
  if (d || u < 0.3) {
    if (!d || u < 0.9) return spot(r, () => [between(55 + 5 * gauss(r), 45, 64), 36 * (2 * r.next() - 1)]); // the point
    return spot(r, () => [between(35 + 8 * gauss(r), 20, 55), side(r) * (22 + 16 * r.next())]); // the half-wall
  }
  if (u < 0.68) return spot(r, () => [between(18 + 10 * gauss(r), -2, 40), side(r) * (26 + 12 * r.next())]); // along the wall
  if (u < 0.96) return spot(r, () => [between(5 + 4 * gauss(r), 1, 12), side(r) * between(17 + 5 * gauss(r), 9, 30)]); // sharp angle
  return spot(r, () => [-(1 + 7 * r.next()), between(9 * gauss(r), -16, 16)]); // behind the net
}

function pickType(r: Rng, s: { x: number; y: number }, d: boolean): ShotType {
  const dist = shotDistance(s);
  const w: [ShotType, number][] =
    s.x > NET_X ? [["wrap", 70], ["backhand", 30]]
      : dist < 12 ? [["wrist", 37], ["snap", 12], ["backhand", 22], ["tip", 25], ["deflected", 4]]
        : dist < 25 ? [["wrist", 50], ["snap", 25], ["slap", 7], ["backhand", 10], ["tip", 6], ["deflected", 2]]
          : dist < 45 ? [["wrist", 50], ["snap", 25], ["slap", 17], ["backhand", 5], ["tip", 2], ["deflected", 1]]
            : d ? [["wrist", 48], ["snap", 17], ["slap", 35]] : [["wrist", 58], ["snap", 22], ["slap", 16], ["backhand", 4]];
  const total = w.reduce((t, [, x]) => t + x, 0);
  let v = r.next() * total;
  for (const [t, x] of w) { v -= x; if (v < 0) return t; }
  return w[0][0];
}

/**
 * A defenceman's chance is usually a grade worse than the play around it: he
 * shoots from the point, through traffic, while the forwards are in tight
 * (high becomes medium or low, medium often becomes low).
 */
export function shooterGrade(r: Rng, grade: SpotGrade, defenceman: boolean): SpotGrade {
  if (!defenceman || grade === "low") return grade;
  const u = r.next();
  if (grade === "high") return u < 0.15 ? "low" : u < 0.7 ? "med" : "high";
  return u < 0.55 ? "low" : "med";
}

/** The spot and kind of one attempt. */
export function sampleShot(r: Rng, grade: SpotGrade | "block", defenceman: boolean): ShotSpot {
  const s = place(r, grade, defenceman);
  return { ...s, type: pickType(r, s, defenceman) };
}

/** A shot at an empty net: from anywhere, often from its own end. */
export function sampleEmptyNetShot(r: Rng): ShotSpot {
  const s = spot(r, () => [30 + 120 * r.next(), 34 * (2 * r.next() - 1)]);
  return { ...s, type: r.next() < 0.85 ? "wrist" : "backhand" };
}

const TYPE_EDGE: Record<ShotType, number> = { wrist: 0, snap: 0.12, slap: 0.08, backhand: -0.2, tip: 0.3, deflected: 0.15, wrap: -0.35 };
/** How dangerous a spot and a kind of shot are on their own (roughly an NHL scoring rate). */
export function spotQuality(s: ShotSpot): number {
  const z = -0.95 - 0.052 * shotDistance(s) - 0.018 * Math.min(100, shotAngle(s)) + TYPE_EDGE[s.type];
  return 1 / (1 + Math.exp(-z));
}

// the average quality of each grade's spots, so spotFactor averages 1 within a grade
// (a fixed sample: the same numbers every time the game loads)
const NORM: Record<string, [number, number]> = {};
const FACTOR_MAX = 3;
/** About how many of a league's unblocked attempts are a defenceman's. */
export const D_SHARE = 0.27;
{
  const r = new Rng(0x51ab);
  for (const g of ["low", "med", "high"] as SpotGrade[]) {
    const n = 40000, qs: number[] = [];
    for (let i = 0; i < n; i++) qs.push(spotQuality(sampleShot(r, g, i < n * D_SHARE)));
    const mean = qs.reduce((t, q) => t + q, 0) / n;
    const capped = qs.reduce((t, q) => t + Math.min(FACTOR_MAX, q / mean), 0) / n;
    NORM[g] = [mean, capped];
  }
}
/** How much this spot and shot raise or lower the chance of scoring, against the average shot of its grade (averages 1 over the league's shots). */
export function spotFactor(s: ShotSpot, grade: SpotGrade): number {
  const [mean, capped] = NORM[grade];
  return Math.min(FACTOR_MAX, spotQuality(s) / mean) / capped;
}

// --- zones -------------------------------------------------------------------

export type ShotZone = "front" | "slot" | "high" | "left" | "right" | "point" | "wall" | "behind";
export const SHOT_ZONES: ShotZone[] = ["front", "slot", "high", "left", "right", "point", "wall", "behind"];
export const ZONE_LABEL: Record<ShotZone, string> = {
  front: "in front of the net", slot: "the slot", high: "the high slot", left: "the left circle", right: "the right circle",
  point: "the point", wall: "the wall", behind: "behind the net",
};
export const ZONE_NAME: Record<ShotZone, string> = {
  front: "Net front", slot: "Slot", high: "High slot", left: "Left circle", right: "Right circle", point: "Point", wall: "Wall", behind: "Behind the net",
};

/** Which part of the zone a shot came from. */
export function zoneOf(s: { x: number; y: number }): ShotZone {
  const ay = Math.abs(s.y);
  if (s.x > NET_X) return "behind";
  if (s.x < 45) return "point";
  if (ay <= 9 && s.x >= 76) return "front";
  if (ay <= 9 && s.x >= 60) return "slot";
  if (ay <= 12 && s.x < 60) return "high";
  if (ay <= 30) return s.y > 0 ? "left" : "right";
  return "wall";
}
export const zoneIndex = (s: { x: number; y: number }) => SHOT_ZONES.indexOf(zoneOf(s));
