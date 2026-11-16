/**
 * Discipline: who takes penalties, what for, who draws them, and who fights.
 *
 *  - A player's penalty habits come from his real penalty minutes per game
 *    over the last three NHL seasons (scripts/buildDiscipline.ts), shrunk
 *    toward what his ratings suggest when he's played little; a player with
 *    no NHL record (a prospect, a draft pick) gets the ratings' guess.
 *  - Minutes beyond about 0.6 a game are mostly fights and misconducts, so
 *    they make a player more willing to drop the gloves rather than a bigger
 *    risk to take a minor.
 *  - Quick, skilled puck carriers draw penalties.
 *  - What gets called follows the NHL's mix: tripping and hooking most, then
 *    slashing, holding, interference, high-sticking (a double minor when it
 *    draws blood), roughing and cross-checking; delay of game for the puck over
 *    the glass, mostly by defencemen; too many men; and now and then a boarding,
 *    charging or elbowing major with a game misconduct, which the Department
 *    of Player Safety looks at.
 */
import data from "../../data/generated/discipline.json";

/** [PIM per game x100, NHL games since 2023-24, EA fighting (-1: none), EA aggression (-1: none)] */
const REAL = data as unknown as Record<string, [number, number, number, number]>;

export interface DisciplineInput {
  id: number; pos: string;
  skater?: { discipline: number; checking: number; strength: number; speed: number; acceleration: number; agility: number; puckHandling: number; offensiveIQ: number; shooting: number } | null;
}
export interface Discipline {
  /** How often he takes a minor, against the league's average skater (1). */
  pen: number;
  /** How willing he is to fight (0: never looks for one; an enforcer about 1). */
  fight: number;
  /** How well he fights (0-100). */
  fightSkill: number;
  /** How often he draws a penalty, against the average (1). */
  draw: number;
}

/** What his ratings say about his penalty minutes a game (fitted on real players with 60+ NHL games). */
function ratingsGuess(p: DisciplineInput): number {
  const s = p.skater;
  if (!s) return 0.45;
  return Math.max(0.12, 0.45 - 0.069 * (s.discipline - 70) + 0.022 * (s.checking - 70) + 0.014 * (s.strength - 70) + (p.pos === "D" ? 0.05 : 0));
}
const SHRINK = 40; // games of the ratings' guess mixed in with his real record

/** His expected penalty minutes a game. */
export function pimPerGame(p: DisciplineInput): number {
  const r = REAL[p.id];
  const guess = ratingsGuess(p);
  if (!r || !r[1]) return guess;
  return (r[0] / 100 * r[1] + guess * SHRINK) / (r[1] + SHRINK);
}

/** The average skater's minor-penalty minutes a game, from the minutes that are minors (see `minorPim`). */
const MINOR_MEAN = 0.40;
/** The part of his minutes that are minors: beyond about 0.6 a game it's mostly fights and misconducts. */
const minorPim = (pim: number) => (pim <= 0.6 ? pim : 0.6 + 0.3 * (pim - 0.6));

export function disciplineOf(p: DisciplineInput): Discipline {
  if (p.pos === "G" || !p.skater) return { pen: 0.15, fight: 0, fightSkill: 20, draw: 0.3 };
  const s = p.skater;
  const pim = pimPerGame(p);
  const r = REAL[p.id];
  const aggr = r && r[3] >= 0 ? r[3] : null, eaFight = r && r[2] >= 0 ? r[2] : null;
  const strong = Math.max(0.6, Math.min(1.3, 1 + (s.strength - 80) / 40));
  // skilled players are too valuable to spend five minutes in the box: the fighting is left to others
  const skill = (s.offensiveIQ + s.puckHandling + s.shooting) / 3;
  const valued = Math.max(0.25, Math.min(1, 1 - (skill - 74) / 16));
  const fight = Math.min(1, 1.2 * Math.max(0, pim - 0.45)) * strong * valued * (aggr != null ? Math.max(0.85, Math.min(1.15, 1 + (aggr - 80) / 50)) : 1);
  const fightSkill = eaFight ?? Math.round(Math.max(25, Math.min(92, 30 + 0.35 * s.strength + 0.15 * s.checking + 25 * Math.min(1, fight))));
  const skate = (s.speed + s.acceleration + s.agility) / 3;
  const draw = Math.exp(((skate + s.puckHandling + s.offensiveIQ) / 3 - 80) / 20);
  return { pen: minorPim(pim) / MINOR_MEAN, fight, fightSkill, draw };
}

/** Someone known for one thing on the ice, for his card (null: nothing to say). */
export function disciplineLabel(d: Discipline): { name: string; blurb: string } | null {
  if (d.fight >= 0.45) return { name: "Enforcer", blurb: "Drops the gloves to answer for his teammates; expect fights against tough opponents." };
  if (d.fight >= 0.15 && d.pen >= 1.4) return { name: "Agitator", blurb: "Plays on the edge: takes his share of penalties and will fight." };
  if (d.pen >= 1.55) return { name: "Takes penalties", blurb: "Spends more time in the box than most; expect his club to kill more penalties with him in the lineup." };
  if (d.pen <= 0.55 && d.draw >= 1.7) return { name: "Clean and slippery", blurb: "Rarely in the box, and his speed and hands draw calls the other way." };
  if (d.pen <= 0.42) return { name: "Disciplined", blurb: "Rarely takes a penalty." };
  if (d.draw >= 1.9) return { name: "Draws penalties", blurb: "His speed and hands force defenders to hook and hold." };
  return null;
}

// --- what gets called -------------------------------------------------------------

export interface Infraction {
  name: string;
  w: number; // share of minors (the NHL's mix)
  d?: number; // how much likelier a defenceman is to take it than a forward
  double?: number; // share called as a double minor (high-sticking that draws blood)
  major?: number; // share called as a major and a game misconduct
  bench?: true; // a bench minor (served by a forward, on no one's record)
  carrier?: true; // a foul on the puck carrier (he draws it; on a breakaway it can be a penalty shot)
}
export const INFRACTIONS: Infraction[] = [
  { name: "Tripping", w: 16, carrier: true },
  { name: "Hooking", w: 13, carrier: true },
  { name: "Slashing", w: 10, carrier: true },
  { name: "Holding", w: 9, d: 1.4, carrier: true },
  { name: "Interference", w: 9, major: 0.01 },
  { name: "High-sticking", w: 9, double: 0.15 },
  { name: "Roughing", w: 8 },
  { name: "Cross-checking", w: 7, d: 1.5, major: 0.015 },
  { name: "Delay of game", w: 5, d: 3 },
  { name: "Holding the stick", w: 2 },
  { name: "Too many men on the ice", w: 1.6, bench: true },
  { name: "Boarding", w: 1.6, major: 0.12 },
  { name: "Unsportsmanlike conduct", w: 1.4 },
  { name: "Elbowing", w: 0.8, major: 0.1 },
  { name: "Charging", w: 0.6, major: 0.15 },
  { name: "Illegal check to the head", w: 0.4, major: 0.45 },
];
/** Offensive-zone penalties, taken by the side with the puck (a little more than one call in eight). */
export const ATTACKER_INFRACTIONS: Infraction[] = [
  { name: "Goaltender interference", w: 30 },
  { name: "Hooking", w: 18 },
  { name: "Holding", w: 14 },
  { name: "Slashing", w: 14 },
  { name: "High-sticking", w: 12, double: 0.15 },
  { name: "Interference", w: 12 },
];
/** After-the-whistle scrums: a minor each. */
export const SCRUM_INFRACTIONS: [string, string, number][] = [["Roughing", "Roughing", 70], ["Cross-checking", "Roughing", 15], ["Slashing", "Slashing", 15]];
/** Calls the Department of Player Safety reviews when they come with a major. */
export const REVIEWABLE = new Set(["Boarding", "Charging", "Elbowing", "Illegal check to the head", "Cross-checking", "Interference"]);

export function pickInfraction(list: Infraction[], u: number): Infraction {
  const total = list.reduce((a, x) => a + x.w, 0);
  let x = u * total;
  for (const inf of list) { x -= inf.w; if (x < 0) return inf; }
  return list[0];
}
