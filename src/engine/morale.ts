/**
 * Player morale. Each player on your club has a mood built from things you
 * control (his role, your deployment, his contract) and one you mostly don't
 * (whether the team is winning). Morale matters three ways:
 *
 *  - On the ice: happy players play a little above their rating, miserable
 *    ones well below it.
 *  - At the table: a happy player gives a hometown discount on a new deal; an
 *    unhappy one wants a premium; a furious one won't negotiate at all.
 *  - In the room: a furious player asks to be traded.
 */
import type { Deployment } from "./tactics.ts";
import { marketAav } from "./offseason/freeagency.ts";
import { has, type Trait } from "./personality.ts";

/** 0 top · 1 middle · 2 bottom · 3 depth/scratch · 4 minors */
export type RoleTier = 0 | 1 | 2 | 3 | 4;
export const ROLE_NAMES = ["a top role", "a middle role", "a bottom role", "the press box", "the minors"] as const;

export interface MoraleInput {
  overall: number;
  age: number;
  capHit: number; // 0 if his deal has lapsed
  entryLevel: boolean;
  expected: RoleTier; // the role his talent says he deserves (0–3)
  actual: RoleTier; // the role you've given him
  teamPtsPct: number | null; // this season's points %, null before ~10 games
  deployment: Deployment;
  traits?: readonly Trait[];
}

export interface MoraleFactor { label: string; delta: number }
export interface Morale { score: number; mood: Mood; factors: MoraleFactor[] }
export type Mood = "Ecstatic" | "Happy" | "Content" | "Unhappy" | "Furious";

const BASE = 62;

export function computeMorale(m: MoraleInput): Morale {
  const factors: MoraleFactor[] = [];
  const traits = m.traits ?? [];

  // Role: the biggest lever. Being buried hurts more than being promoted helps.
  const diff = m.actual - m.expected;
  if (diff > 0) {
    let d = -8 * diff;
    if (m.actual === 4 && m.age <= 21) d = Math.round(d / 2); // kids expect to develop in the minors
    if (m.actual === 4 && m.age >= 28) d -= 6; // veterans hate being sent down
    if (has(traits, "professional")) d = Math.round(d / 2); // takes it in stride
    factors.push({ label: `Expects ${ROLE_NAMES[m.expected]}, given ${ROLE_NAMES[m.actual]}`, delta: d });
  } else if (diff < 0) {
    factors.push({ label: `Enjoying ${ROLE_NAMES[m.actual]} beyond his rank`, delta: Math.min(8, -4 * diff) });
  }

  // Deployment: stars want the big minutes, depth players want a regular shift.
  if (m.actual <= 2) {
    if (m.expected === 0 && m.deployment === "roll") factors.push({ label: "Stars want more ice time than rolling four lines gives", delta: -4 });
    if (m.expected >= 2 && m.deployment === "ride") factors.push({ label: "Barely plays while you ride the top lines", delta: -4 });
    if (m.expected >= 2 && m.deployment === "roll") factors.push({ label: "Likes the regular shifts from rolling four lines", delta: 4 });
  }

  // Winning cures a lot (competitors feel it twice as much; leaders keep their heads when losing).
  if (m.teamPtsPct != null) {
    const p = m.teamPtsPct;
    const k = has(traits, "competitor") ? 2 : 1;
    const loss = has(traits, "leader") ? 0.5 : 1;
    if (p >= 0.62) factors.push({ label: "Team is rolling", delta: 10 * k });
    else if (p >= 0.55) factors.push({ label: "Team is winning", delta: 5 * k });
    else if (p < 0.38) factors.push({ label: "Team is in freefall", delta: Math.round(-10 * k * loss) });
    else if (p < 0.45) factors.push({ label: "Team is losing", delta: Math.round(-6 * k * loss) });
  }

  // Contract: an underpaid star notices.
  if (m.capHit > 0 && !m.entryLevel) {
    const ratio = m.capHit / marketAav(m.overall, m.age);
    const merc = has(traits, "mercenary");
    if (ratio < (merc ? 0.75 : 0.55) && m.overall >= (merc ? 70 : 76)) factors.push({ label: "Feels underpaid", delta: -10 });
    else if (ratio > 1.3) factors.push({ label: "Well paid", delta: merc ? 8 : 4 });
  }

  if (has(traits, "loyal")) factors.push({ label: "Loyal to the club", delta: 5 });
  // a volatile player feels everything more
  if (has(traits, "volatile")) for (const f of factors) f.delta = Math.round(f.delta * 1.5);

  const score = Math.max(0, Math.min(100, BASE + factors.reduce((s, f) => s + f.delta, 0)));
  return { score, mood: moodOf(score), factors };
}

export function moodOf(score: number): Mood {
  return score >= 85 ? "Ecstatic" : score >= 70 ? "Happy" : score >= 50 ? "Content" : score >= 32 ? "Unhappy" : "Furious";
}

/** The colour a mood is shown in: only one that needs you to do something gets any (amber below 60, red once he's furious). */
export const moodTone = (score: number): "" | "warn" | "bad" => (score < 32 ? "bad" : score < 60 ? "warn" : "");

/** Rating points added (or lost) on the ice: about +3 when ecstatic, −5 when furious. */
export function moraleRatingAdj(score: number): number {
  return Math.max(-5, Math.min(3, (score - 60) * 0.12));
}

/** Contract price multiplier for a new deal, or null if he refuses to negotiate. */
export function moralePriceMult(score: number): number | null {
  if (score < 32) return null; // furious — won't talk
  if (score < 50) return 1.12; // unhappy — wants a premium to stay
  if (score >= 70) return 0.93; // happy — hometown discount
  return 1;
}

export const wantsTrade = (score: number) => score < 32;
