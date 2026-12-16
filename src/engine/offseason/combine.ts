/**
 * The draft combine. When the regular season ends, the top 100 prospects on the public
 * board are tested and interviewed by every club.
 *
 *  - The tests measure the body, not the hockey: a sprint, an agility drill, strength,
 *    endurance, and shot speed for skaters (reaction time in place of shot speed for
 *    goalies). Each follows the player's real attributes, with a bad day or a good one
 *    mixed in, so a strong showing hints at real ability without proving it.
 *  - The interviews show who a kid is: his personality traits (leader, volatile,
 *    mercenary...) are known from then on, the ones he carries into the pros (a leader
 *    can still emerge later, as players grow into veterans).
 *  - Every club sees what you see, so an invitee counts as at least "Scouted" on your
 *    board even if your scouts never went to see him.
 *
 * Everything is deterministic per prospect: the combine never re-rolls.
 */
import type { LeaguePlayer } from "../roster.ts";
import { consensusValue } from "./scouting.ts";
import { generateProspectClass } from "./prospects.ts";

export const COMBINE_INVITES = 100;

export type TestKey = "sprint" | "agility" | "strength" | "endurance" | "shot" | "reaction";

export interface CombineTest {
  key: TestKey;
  label: string; // the drill as it's called
  unit: string; // how it's measured
  lowerIsBetter: boolean;
  about: string; // what it tells you
}

export const TESTS: Record<TestKey, CombineTest> = {
  sprint: { key: "sprint", label: "30-metre sprint", unit: "s", lowerIsBetter: true, about: "Straight-line speed and the first few strides." },
  agility: { key: "agility", label: "Pro agility", unit: "s", lowerIsBetter: true, about: "Turns, edges and balance." },
  strength: { key: "strength", label: "Bench press", unit: "reps", lowerIsBetter: false, about: "Reps at 70% of body weight: strength on the boards and at the net." },
  endurance: { key: "endurance", label: "VO2 max", unit: "ml/kg/min", lowerIsBetter: false, about: "Aerobic engine: how long he can go before he fades." },
  shot: { key: "shot", label: "Shot speed", unit: "mph", lowerIsBetter: false, about: "His hardest slap shot on the radar." },
  reaction: { key: "reaction", label: "Reaction time", unit: "ms", lowerIsBetter: true, about: "How fast his eyes and hands answer a light." },
};

/** A result as it's written: times to the hundredth, VO2 and shot speed to a tenth. */
export function showResult(k: TestKey, v: number): string {
  return k === "sprint" || k === "agility" ? v.toFixed(2) : k === "endurance" || k === "shot" ? v.toFixed(1) : String(Math.round(v));
}

export const SKATER_TESTS: TestKey[] = ["sprint", "agility", "strength", "endurance", "shot"];
export const GOALIE_TESTS: TestKey[] = ["agility", "reaction", "strength", "endurance"];

/** Deterministic value in [-1, 1] from an id and a salt. */
function unit(id: number, salt: number): number {
  let h = (id ^ Math.imul(salt, 0x9e3779b1)) >>> 0;
  h = Math.imul(h ^ (h >>> 16), 0x85ebca6b) >>> 0;
  h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35) >>> 0;
  h = (h ^ (h >>> 16)) >>> 0;
  return (h / 0xffffffff) * 2 - 1;
}

const round = (x: number, dp: number) => Math.round(x * 10 ** dp) / 10 ** dp;

/** A prospect's combine results: test → measurement. Strength in the attributes moves each one; the day's form adds a little noise. */
export function combineResults(p: LeaguePlayer): Partial<Record<TestKey, number>> {
  const n = (salt: number) => unit(p.id, salt); // the day's form, about ±1 attribute-tenths of a spread
  if (p.goalie) {
    const g = p.goalie;
    return {
      agility: round(4.95 - ((g.positioning + g.lowShots) / 2) * 0.008 + n(301) * 0.08, 2),
      reaction: Math.round(265 - g.reflexes * 0.9 + n(302) * 9),
      strength: Math.max(2, Math.round(4 + g.composure * 0.08 + n(303) * 3)),
      endurance: round(44 + g.stamina * 0.14 + n(304) * 1.8, 1),
    };
  }
  const s = p.skater;
  if (!s) return {};
  return {
    sprint: round(4.75 - ((s.speed + s.acceleration) / 2) * 0.0075 + n(311) * 0.05, 2),
    agility: round(4.85 - s.agility * 0.0085 + n(312) * 0.06, 2),
    strength: Math.max(2, Math.round(1 + s.strength * 0.17 + n(313) * 2.5)),
    endurance: round(45 + s.stamina * 0.13 + n(314) * 1.8, 1),
    shot: round(70 + s.shooting * 0.25 + n(315) * 2.5, 1),
  };
}

const classCache = new Map<number, { all: LeaguePlayer[]; invited: LeaguePlayer[]; ids: Set<number> }>();
/** The draft class of a year, and who the combine invites: the public board's top 100. */
export function combineClass(year: number) {
  let c = classCache.get(year);
  if (!c) {
    const all = generateProspectClass(year, 240, year);
    const invited = [...all].sort((a, b) => consensusValue(b) - consensusValue(a)).slice(0, COMBINE_INVITES);
    c = { all, invited, ids: new Set(invited.map((p) => p.id)) };
    classCache.set(year, c);
  }
  return c;
}

/** Each test's measurements across the invitees who did it, best first, for ranking a result. */
export function testField(year: number): Record<TestKey, number[]> {
  const out = Object.fromEntries((Object.keys(TESTS) as TestKey[]).map((k) => [k, [] as number[]])) as Record<TestKey, number[]>;
  for (const p of combineClass(year).invited) {
    const r = combineResults(p);
    for (const k of Object.keys(r) as TestKey[]) out[k].push(r[k]!);
  }
  for (const k of Object.keys(out) as TestKey[]) out[k].sort((a, b) => (TESTS[k].lowerIsBetter ? a - b : b - a));
  return out;
}

/** Where a result ranks among the invitees who did the test: 1 = best. */
export function rankIn(field: number[], key: TestKey, v: number): number {
  const better = field.filter((x) => (TESTS[key].lowerIsBetter ? x < v : x > v)).length;
  return better + 1;
}
