/**
 * Injuries and the medical staff.
 *
 *  - Real injury types with realistic recovery times: day-to-day knocks,
 *    groin and hamstring strains (goalies' groins most of all), back spasms,
 *    concussions, broken hands and feet from blocked shots (defencemen most),
 *    shoulder separations, MCL and high-ankle sprains, and the rare
 *    season-ender (a torn ACL or labrum).
 *  - Who gets hurt: exposure (ice time), age, and a hidden durability every
 *    player has; a player hurt earlier in the season is likelier to hurt the
 *    same thing again.
 *  - The club never knows exactly: the trainer gives a range, a good one a
 *    narrow range; some injuries suffer setbacks.
 *  - Rushing a player back: he plays below his rating until he'd have been
 *    healed, and every game risks aggravating it (worse than the first time).
 *  - Long-term injured reserve under the 2025 MOU: out at least 24 days and 10
 *    games; cap relief limited to the previous season's average salary
 *    ($3,973,228 for 2026-27), unless he's out for the season, which gives full
 *    relief but rules him out of the playoffs.
 *  - The medical staff: a head athletic trainer (recovery time, diagnosis,
 *    setbacks, re-injury risk) and a strength and conditioning coach (how
 *    often players get hurt).
 */
import type { Rng } from "./sim/rng.ts";

export interface InjuryType { label: string; min: number; max: number; weight: number; recur: number; goalie?: number; defence?: number; seasonEnding?: boolean }

/** Recovery in days (min..max), how common, how likely to recur, and who's most exposed. */
export const INJURY_TYPES: InjuryType[] = [
  { label: "lower-body injury", min: 2, max: 7, weight: 16, recur: 0.6 },
  { label: "upper-body injury", min: 2, max: 7, weight: 13, recur: 0.6 },
  { label: "illness", min: 2, max: 5, weight: 5, recur: 0.2 },
  { label: "back spasms", min: 3, max: 14, weight: 5, recur: 1 },
  { label: "groin strain", min: 7, max: 24, weight: 8, recur: 1.4, goalie: 3 },
  { label: "hamstring strain", min: 10, max: 28, weight: 5, recur: 1.2 },
  { label: "concussion", min: 7, max: 45, weight: 7, recur: 1.6 },
  { label: "broken hand", min: 21, max: 42, weight: 5, recur: 0.4, defence: 2 },
  { label: "broken foot", min: 28, max: 56, weight: 3, recur: 0.4, defence: 2 },
  { label: "shoulder separation", min: 21, max: 45, weight: 5, recur: 0.8 },
  { label: "MCL sprain", min: 21, max: 49, weight: 5, recur: 0.8 },
  { label: "high ankle sprain", min: 28, max: 56, weight: 3, recur: 0.8 },
  { label: "torn labrum (surgery)", min: 120, max: 180, weight: 1, recur: 0.3, seasonEnding: true },
  { label: "torn ACL", min: 190, max: 270, weight: 0.7, recur: 0.3, seasonEnding: true },
];
const TYPE = new Map(INJURY_TYPES.map((t) => [t.label, t]));
export const typeOf = (label: string) => TYPE.get(label);

/** How a player holds up: 0.7 (iron man) .. 1.4 (brittle), from who he is. */
export function durabilityOf(id: number): number {
  const h = ((Math.imul(id ^ 0x5bd1e995, 2654435761) >>> 0) % 1000) / 1000;
  return 0.7 + h * h * 0.7 + (h > 0.92 ? 0.15 : 0); // most are sturdy, a few are brittle
}
export const DURABILITY_LABEL = (d: number) => (d < 0.8 ? "Iron man" : d < 1 ? "Durable" : d < 1.15 ? "Average" : d < 1.3 ? "Injury-prone" : "Brittle");

/** Relative chance a player is the one hurt: minutes, age, durability, and an earlier injury. */
export function injuryWeight(o: { toi: number; age: number; durability: number; hurtBefore: boolean }): number {
  const ageF = o.age >= 35 ? 1.45 : o.age >= 32 ? 1.25 : o.age <= 21 ? 0.9 : 1;
  return Math.max(60, o.toi) * ageF * o.durability * (o.hurtBefore ? 1.4 : 1);
}

/** Pick the injury: types weighted by position, the same injury again likelier if he's had it. */
export function pickInjury(pos: string, prior: string[], rng: Rng): InjuryType {
  return rng.weightedPick(INJURY_TYPES, (t) => t.weight * (pos === "G" ? t.goalie ?? (t.label === "broken hand" || t.label === "broken foot" ? 0.2 : 1) : pos === "D" ? t.defence ?? 1 : 1) * (prior.includes(t.label) ? 1 + t.recur : 1));
}

export interface Medical {
  /** Duration multiplier from the trainer (a 100-rated trainer heals 12% faster; an empty chair is 18% slower). */
  recovery: number;
  /** Injury-rate multiplier from the strength and conditioning coach. */
  rate: number;
  /** How far off the trainer's estimate can be (share of the true duration). */
  spread: number;
  /** Chance an injury suffers a setback, before the injury's own tendency. */
  setback: number;
  /** Multiplier on the chance a rushed player aggravates his injury. */
  aggravation: number;
}
const rel = (rating: number) => (rating - 60) / 40;
export function medicalOf(trainer: number, strength: number): Medical {
  const t = rel(trainer), s = rel(strength);
  return { recovery: 1 - t * 0.12, rate: 1 - s * 0.16, spread: Math.max(0.08, 0.3 - t * 0.12), setback: Math.max(0.02, 0.09 - t * 0.04), aggravation: Math.max(0.5, 1 - t * 0.3) };
}

/** A club's range for how long he's out, in days, around the truth (which it doesn't know). */
export function estimateRange(days: number, spread: number, rng: Rng): [number, number] {
  const lo = Math.max(1, Math.round(days * (1 - spread * rng.next())));
  const hi = Math.max(lo + 1, Math.round(days * (1 + spread * rng.next())));
  return [lo, hi];
}

/** How the club words a range of days. */
export function rangeLabel([lo, hi]: [number, number]): string {
  if (hi <= 7) return "Day-to-day";
  if (hi <= 13) return `${lo}-${hi} days`;
  const w = (d: number) => Math.max(1, Math.round(d / 7));
  if (hi <= 70) return w(lo) === w(hi) ? `About ${w(hi)} week${w(hi) === 1 ? "" : "s"}` : `${w(lo)}-${w(hi)} weeks`;
  const m = (d: number) => Math.max(1, Math.round(d / 30));
  return m(lo) === m(hi) ? `About ${m(hi)} months` : `${m(lo)}-${m(hi)} months`;
}

// --- rushing a player back ------------------------------------------------

export interface Rushed { since: number; until: number; type: string; total: number }
/** Share of the recovery still to go when he's rushed back on `day`. */
export const remaining = (r: Rushed, day: number) => Math.max(0, Math.min(1, (r.until - day) / Math.max(1, r.total)));
/** Rating he plays at below his best, playing hurt. */
export const hurtPenalty = (r: Rushed, day: number) => (day >= r.until ? 0 : 1 + 3 * remaining(r, day));
/** Chance one game aggravates it. */
export function aggravationChance(r: Rushed, day: number, aggravation: number): number {
  if (day >= r.until) return 0;
  return Math.min(0.25, 0.045 * (0.4 + remaining(r, day)) * (typeOf(r.type)?.recur ?? 1) * aggravation);
}
/** Can he be rushed back yet? A third of the way through the recovery, and nothing that ends a season. */
export function canRush(i: { day: number; returnDay: number; type: string }, today: number): boolean {
  const t = typeOf(i.type);
  if (t?.seasonEnding || i.returnDay <= today) return false;
  return (today - i.day) / Math.max(1, i.returnDay - i.day) >= 1 / 3;
}

// --- long-term injured reserve --------------------------------------------

/** The LTIR benefit limit (the previous season's average salary): $3,973,228 for 2026-27, growing with the cap after. */
export function ltirLimit(year: number, cap: number, cap2026 = 104_000_000): number {
  return year <= 2026 ? 3_973_228 : Math.round(3_973_228 * (cap / cap2026));
}
export const LTIR_DAYS = 24;
export const LTIR_GAMES = 10;
export interface LtirSpot { team: string; year: number; since: number; relief: number; seasonEnding: boolean; tried?: number /* healed but over the cap: the day his club last tried to make room */; quiet?: number /* yours: not a task again until this day */ }
/** Cap relief from putting him on LTIR: capped at the limit, unless he's out for the season. */
export const ltirRelief = (capHit: number, limit: number, seasonEnding: boolean) => (seasonEnding ? capHit : Math.min(capHit, limit));
