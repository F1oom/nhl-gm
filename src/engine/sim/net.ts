/**
 * The net and the goalie in it: where a shot on goal is aimed (high or low,
 * glove or blocker side, the five-hole) and how the goalie's own ratings
 * stand up to it.
 *
 *  - Each spot is covered by one of his ratings: his glove up high on his
 *    glove side, his blocker up high on the other, his pads (low shots) down
 *    low and through the five-hole. Reflexes matter most on shots from in
 *    tight, tips and rebounds; positioning on shots from distance.
 *  - Shots from in tight and point shots go low more often; shots from the
 *    circles go for the top corners. High shots go in a bit more often.
 *  - A good shooter aims for the goalie's weakest spot more often.
 *  - Rebound control decides how often a save kicks out a second chance, and
 *    so does the save: a glove save is caught, pads and the blocker kick it out.
 *
 * Everything averages out across a league of shots and goalies, so where a
 * shot is aimed changes which goalies give up which goals, not how many.
 */
import type { Rng } from "./rng.ts";
import { shotDistance, type ShotSpot } from "./shotLoc.ts";

export type NetSpot = "hg" | "hb" | "lg" | "lb" | "fh";
export const NET_SPOTS: NetSpot[] = ["hg", "hb", "lg", "lb", "fh"];
export const NET_LABEL: Record<NetSpot, string> = { hg: "high glove", hb: "high blocker", lg: "low glove", lb: "low blocker", fh: "five-hole" };

/** What the net needs to know about a goalie. */
export interface GoalieKit { q: number; reflexes: number; positioning: number; glove: number; blocker: number; lowShots: number; reboundControl: number; composure: number }

type ShotClass = "tight" | "long" | "mid";
interface Flags { rebound?: boolean; rush?: boolean }
function classOf(sp: ShotSpot, f: Flags): ShotClass {
  const d = shotDistance(sp);
  if (f.rebound || sp.type === "tip" || sp.type === "deflected" || d < 12) return "tight";
  if (d > 40 || sp.type === "slap") return "long";
  return "mid";
}
const AIM: Record<ShotClass, Record<NetSpot, number>> = {
  tight: { hg: 12, hb: 13, lg: 25, lb: 25, fh: 25 },
  long: { hg: 15, hb: 15, lg: 30, lb: 30, fh: 10 },
  mid: { hg: 22, hb: 22, lg: 20, lb: 20, fh: 16 },
};
/** How much more often a shot to each spot goes in, before the goalie: the top corners are the hardest to reach. */
const SPOT_GOAL: Record<NetSpot, number> = { hg: 1.15, hb: 1.15, lg: 0.92, lb: 0.92, fh: 1.0 };
const norm = (c: ShotClass) => { const w = AIM[c]; const t = NET_SPOTS.reduce((a, s) => a + w[s], 0); return NET_SPOTS.reduce((a, s) => a + (w[s] / t) * SPOT_GOAL[s], 0); };
const SPOT_NORM: Record<ShotClass, number> = { tight: norm("tight"), long: norm("long"), mid: norm("mid") };

/** The goalie's rating for a spot (and the shot's distance: reflexes in tight, positioning from far out). */
export function spotRating(g: GoalieKit, s: NetSpot, sp: ShotSpot, f: Flags = {}): number {
  const base = s === "hg" ? g.glove : s === "hb" ? g.blocker : g.lowShots;
  const c = classOf(sp, f);
  return c === "tight" ? 0.5 * base + 0.5 * g.reflexes : c === "long" ? 0.5 * base + 0.5 * g.positioning : base;
}

/** His weakest spot, by his ratings. */
export function weakSpot(g: GoalieKit): NetSpot {
  // (a glove and blocker that rate the same are told apart by his reflexes and positioning)
  const by: [NetSpot, number][] = [["hg", g.glove + 0.1 * g.reflexes], ["hb", g.blocker + 0.1 * g.positioning], ["fh", g.lowShots + 0.1 * g.composure + 0.4]];
  return by.sort((a, b) => a[1] - b[1])[0][0];
}

/** How much weaker his weak spot is than the rest of his game (rating points). */
export function weakness(g: GoalieKit): number {
  const w = weakSpot(g), rate = (s: NetSpot) => (s === "hg" ? g.glove : s === "hb" ? g.blocker : g.lowShots);
  const others = (["hg", "hb", "fh"] as NetSpot[]).filter((s) => s !== w).map(rate);
  return others.reduce((a, b) => a + b, 0) / others.length - rate(w);
}

/** Where a shot is aimed: by the kind of shot, and a good shooter goes for a goalie's weak spot more often, the more there is to it. */
export function aimAt(r: Rng, sp: ShotSpot, f: Flags, shooting: number, g?: GoalieKit): NetSpot {
  const u = r.next(), v = r.next(); // both rolled every time, so a shot's aim doesn't shift the rest of the stream
  if (g && u < Math.max(0, Math.min(0.25, (shooting - 78) / 40)) * Math.max(0, Math.min(1, weakness(g) / 4))) return weakSpot(g);
  const w = AIM[classOf(sp, f)];
  let x = v * NET_SPOTS.reduce((a, s) => a + w[s], 0);
  for (const s of NET_SPOTS) { x -= w[s]; if (x < 0) return s; }
  return "lb";
}

/** The spot's own effect on scoring (averages 1 over the shots of a kind). */
export const spotGoal = (s: NetSpot, sp: ShotSpot, f: Flags = {}) => SPOT_GOAL[s] / SPOT_NORM[classOf(sp, f)];

/** The goalie's effective rating on this shot: his overall rating, moved toward his rating for the spot it was aimed at. */
export function goalieOnShot(rating: number, g: GoalieKit | undefined, s: NetSpot, sp: ShotSpot, f: Flags = {}): number {
  return g ? rating + 0.5 * Math.max(-10, Math.min(10, spotRating(g, s, sp, f) - g.q)) : rating;
}

/** How likely a save is to give up a rebound, against the average: his rebound control, and whether he caught it. */
const SAVE_REBOUND: Record<NetSpot, number> = { hg: 0.35, hb: 1.15, lg: 1.2, lb: 1.2, fh: 1.05 };
export function reboundFactor(g: GoalieKit | undefined, s: NetSpot): number {
  const control = g ? Math.max(0.6, Math.min(1.4, 1 - (g.reboundControl - 78) / 60)) : 1;
  return control * SAVE_REBOUND[s];
}

/** A goalie's style and weak spot, from his ratings, for his card and the scouting report: whichever trait stands out most against his own game. */
export function goalieStyle(g: GoalieKit): { name: string; blurb: string; weak: NetSpot } {
  const weak = weakSpot(g);
  const shoot = weakness(g) >= 1.5 ? `Shoot ${NET_LABEL[weak]}.` : "No obvious weak spot.";
  const mean = (g.reflexes + g.positioning + g.lowShots + g.reboundControl + (g.glove + g.blocker) / 2) / 5;
  const traits: [string, number, string][] = [
    ["Athletic", g.reflexes - mean, "Big saves in tight and on rebounds; can be caught out of position from distance."],
    ["Positional", g.positioning - mean, "Square to the shooter and rarely beaten from far out; quick plays in tight are harder for him."],
    ["Butterfly", g.lowShots - mean, "Drops early and takes away the bottom of the net."],
    ["Calm controller", g.reboundControl - mean, "Swallows pucks and leaves little to shoot at a second time."],
    ["Quick hands", (g.glove + g.blocker) / 2 - mean, "Snaps up pucks with his glove and blocker."],
  ];
  const [name, edge, blurb] = traits.sort((a, b) => b[1] - a[1])[0];
  return edge >= 1 ? { name, blurb: `${blurb} ${shoot}`, weak } : { name: "Hybrid", blurb: `A bit of every style. ${shoot}`, weak };
}
