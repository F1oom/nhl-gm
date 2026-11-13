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

/** A spot by how far out from the goal line (dx) and how far across (y), redrawn until it's on the ice. */
function spot(_r: Rng, draw: () => [number, number]): { x: number; y: number } {
  for (let i = 0; i < 12; i++) {
    const [dx, y] = draw();
    const x = Math.round(NET_X - dx), yy = Math.round(y);
    if (inRink(x, yy)) return { x, y: yy };
  }
  return { x: 60, y: 0 };
}

// --- shooting styles -----------------------------------------------------------

/**
 * How a player shoots, from his ratings and handedness (0 to 1 unless noted):
 *  - side: the circle he likes for one-timers, -1 the right to +1 the left as he
 *    faces the net (a right-handed shot one-times from the left circle, a
 *    left-handed shot from the right; a defenceman stays on his strong side);
 *  - inside: how much he goes to the net (power forwards, grinders);
 *  - range: how often he shoots from distance (snipers);
 *  - slap: slap-shot tendency (big shots from the point);
 *  - dangle: hands and feet to carry it into the slot (more backhands).
 */
export interface ShooterStyle { side: number; inside: number; range: number; slap: number; dangle: number }
export const NEUTRAL_STYLE: ShooterStyle = { side: 0, inside: 0.5, range: 0.5, slap: 0.5, dangle: 0.5 };
export interface StyleInput { pos: string; shoots?: "L" | "R"; shooting: number; finishing: number; passing: number; puckHandling: number; skating: number; strength?: number; checking?: number }
const c01 = (x: number) => Math.max(0, Math.min(1, x));
export function shooterStyle(p: StyleInput): ShooterStyle {
  const d = p.pos === "D", right = p.shoots === "R";
  // each trait compares a player with himself (physical against skilled, shooter against passer), so the league averages out
  const phys = ((p.strength ?? 75) + (p.checking ?? 70)) / 2, hands = (p.puckHandling + p.skating) / 2;
  const skill = (p.shooting + p.puckHandling + p.skating) / 3;
  const inside = d ? c01(0.25 + (phys - skill + 4) / 30) : c01(0.5 + (phys - skill + 4.5) / 13);
  const range = c01(0.4 + (p.shooting - (p.passing + p.puckHandling) / 2) / 10 + (skill - phys) / 40);
  const slap = d ? c01(0.56 + (p.shooting - p.passing) / 10 + ((p.strength ?? 75) - 74) / 40) : c01(0.5 + ((p.strength ?? 75) - hands) / 15 + (p.shooting - 82) / 60);
  const dangle = c01(0.45 + (hands - p.shooting) / 10 + (hands - 80) / 40);
  const side = d ? (right ? -0.7 : 0.7) : right ? 0.6 : -0.6;
  return { side, inside, range, slap, dangle };
}

/** The kind of shooter, in a few words, for his card. */
export function styleName(st: ShooterStyle, p: StyleInput): { name: string; blurb: string } {
  const circle = st.side > 0 ? "left" : "right";
  if (p.pos === "D") {
    if (st.slap >= 0.62) return { name: "Point cannon", blurb: `Winds up from the ${circle} point: slap shots for the forwards to tip or the goalie to kick out.` };
    if (st.dangle >= 0.62) return { name: "Joins the rush", blurb: "Carries it in and walks down from the point into the high slot." };
    return { name: "Gets pucks through", blurb: "Quick wristers from the point, low and on net for tips and rebounds." };
  }
  if (st.inside >= 0.9 && p.shooting < 88) return { name: "Net-front presence", blurb: "Lives in front of the net: tips, rebounds and backhands from in tight." };
  if (p.shooting >= 85 && st.range >= 0.5 && p.shooting >= p.passing - 2) return { name: "Sniper", blurb: `Shoots from anywhere, one-timers from the ${circle} circle.` };
  if (st.inside >= 0.68) return { name: "Net-front presence", blurb: "Lives in front of the net: tips, rebounds and backhands from in tight." };
  if (st.dangle >= 0.7) return { name: "Dangler", blurb: "Carries it into the slot and finishes in tight, forehand or backhand." };
  if (p.passing - p.shooting >= 4) return { name: "Playmaker", blurb: "Looks to pass first; when he shoots, it's from the slot." };
  return { name: "All-round shooter", blurb: `A bit of everything, with a liking for the ${circle} circle.` };
}

/** A side of the ice, leaning toward a preferred one (-1 right ... +1 left). */
const leanSide = (r: Rng, pref: number) => (r.next() < 0.5 + 0.35 * pref ? 1 : -1);

/** Where an attempt of this grade comes from, for a forward or a defenceman of this style (a rush: a more central look). */
function place(r: Rng, grade: SpotGrade | "block", d: boolean, st: ShooterStyle, rush = false): { x: number; y: number } {
  const u = r.next();
  const sideOf = () => leanSide(r, st.side);
  if (grade === "high") {
    if (d) return spot(r, () => [between(14 + 5 * gauss(r), 4, 26), between(6 * gauss(r), -12, 12)]);
    const crease = rush ? 0.12 : 0.22 + 0.3 * (st.inside - 0.5), slot = 0.6 - 0.15 * (st.inside - 0.5);
    if (u < slot) return spot(r, () => [between(11 + 5 * gauss(r), 2, 24), between((rush ? 4 : 5.5) * gauss(r), -12, 12)]); // the slot
    if (u < slot + crease) return spot(r, () => [between(5 + 2.5 * gauss(r), 1, 10), between(3.5 * gauss(r), -7, 7)]); // the crease
    return spot(r, () => [between(8 + 4 * gauss(r), 1, 18), -sideOf() * between(12 + 3 * gauss(r), 8, 19)]); // back door, the far side
  }
  if (grade === "med") {
    if (d) {
      if (u < 0.5) return spot(r, () => [between(50 + 5 * gauss(r), 44, 62), between(12 * gauss(r), -24, 24)]); // the middle of the point, through traffic
      if (u < 0.8) return spot(r, () => [between(36 + 6 * gauss(r), 24, 44), between(9 * gauss(r), -16, 16)]); // walking down into the high slot
      return spot(r, () => [between(30 + 6 * gauss(r), 18, 44), sideOf() * between(20 + 5 * gauss(r), 12, 32)]);
    }
    const circles = rush ? 0.3 : 0.5 + 0.3 * (st.range - 0.5) - 0.2 * (st.inside - 0.5);
    if (u >= circles) return spot(r, () => [between(28 + 6 * gauss(r), 18, 42), between((rush ? 5 : 7) * gauss(r), -14, 14)]); // outer slot
    return spot(r, () => [between(20 + 7 * gauss(r), 6, 38), sideOf() * between(21 + 5 * gauss(r), 12, 32)]); // the circles
  }
  // low danger, and blocked attempts (which are mostly long shots)
  if (grade === "block" && !d && u < 0.45) return place(r, "med", false, st, rush);
  if (rush && !d) return spot(r, () => [between(40 + 6 * gauss(r), 30, 56), between(10 * gauss(r), -22, 22)]); // a shot off the rush from the top of the circles
  const point = 0.3 + 0.2 * (st.range - 0.5) - 0.15 * (st.inside - 0.5);
  if (d || u < point) {
    const pointSide = () => (r.next() < 0.5 + 0.3 * Math.abs(st.side) ? Math.sign(st.side || 1) : -Math.sign(st.side || 1));
    if (!d || u < 0.9) return spot(r, () => [between(55 + 5 * gauss(r), 45, 64), (d ? pointSide() : 2 * r.next() - 1 < 0 ? -1 : 1) * 36 * r.next()]); // the point
    return spot(r, () => [between(35 + 8 * gauss(r), 20, 55), sideOf() * (22 + 16 * r.next())]); // the half-wall
  }
  if (u < 0.68) return spot(r, () => [between(18 + 10 * gauss(r), -2, 40), sideOf() * (26 + 12 * r.next())]); // along the wall
  if (u < 0.96) return spot(r, () => [between(5 + 4 * gauss(r), 1, 12), sideOf() * between(17 + 5 * gauss(r), 9, 30)]); // sharp angle
  return spot(r, () => [-(1 + 7 * r.next()), between(9 * gauss(r), -16, 16)]); // behind the net
}

function pickType(r: Rng, s: { x: number; y: number }, d: boolean, st: ShooterStyle = NEUTRAL_STYLE): ShotType {
  const dist = shotDistance(s);
  const w: [ShotType, number][] =
    s.x > NET_X ? [["wrap", 70], ["backhand", 30]]
      : dist < 12 ? [["wrist", 37], ["snap", 12], ["backhand", 22], ["tip", 25], ["deflected", 4]]
        : dist < 25 ? [["wrist", 50], ["snap", 25], ["slap", 7], ["backhand", 10], ["tip", 6], ["deflected", 2]]
          : dist < 45 ? [["wrist", 50], ["snap", 25], ["slap", 17], ["backhand", 5], ["tip", 2], ["deflected", 1]]
            : d ? [["wrist", 48], ["snap", 17], ["slap", 35]] : [["wrist", 58], ["snap", 22], ["slap", 16], ["backhand", 4]];
  const lean: Partial<Record<ShotType, number>> = { tip: 0.15 + 2.1 * st.inside, deflected: 0.15 + 2.1 * st.inside, backhand: 0.7 + 0.6 * st.dangle, slap: 0.4 + 1.2 * st.slap, snap: 0.8 + 0.4 * st.range };
  const ww = w.map(([t, x]) => [t, x * (lean[t] ?? 1)] as [ShotType, number]);
  const total = ww.reduce((t, [, x]) => t + x, 0);
  let v = r.next() * total;
  for (const [t, x] of ww) { v -= x; if (v < 0) return t; }
  return ww[0][0];
}

/** A rebound: a second chance from in tight, a moment after the save. */
export function sampleRebound(r: Rng, st: ShooterStyle = NEUTRAL_STYLE): ShotSpot {
  const s = spot(r, () => [between(5 + 3 * gauss(r), 1, 13), between(5 * gauss(r), -10, 10)]);
  const w: [ShotType, number][] = [["wrist", 40], ["backhand", 25 + 15 * st.dangle], ["tip", 15 + 15 * st.inside], ["snap", 10]];
  const total = w.reduce((t, [, x]) => t + x, 0);
  let v = r.next() * total, type: ShotType = "wrist";
  for (const [t, x] of w) { v -= x; if (v < 0) { type = t; break; } }
  return { ...s, type };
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

/** The spot and kind of one attempt, for a shooter of this style (a rush: a more central look). */
export function sampleShot(r: Rng, grade: SpotGrade | "block", defenceman: boolean, style: ShooterStyle = NEUTRAL_STYLE, rush = false): ShotSpot {
  const s = place(r, grade, defenceman, style, rush);
  return { ...s, type: pickType(r, s, defenceman, style) };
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
