/**
 * The other front offices: AI clubs change coaches and general managers.
 *
 *  - In season, a club well behind its preseason projection (or sliding on a
 *    long losing streak) puts its head coach on the hot seat; past a point it
 *    fires him. Real seasons see a handful of firings, so the league caps them,
 *    and no club fires two coaches in a season.
 *  - In the summer, clubs that missed the playoffs (or flopped against high
 *    expectations) may change coaches, and a club that has missed the playoffs
 *    two years running may change GMs. A new GM often brings in a new coach.
 *  - A fired coach joins the pool of coaches looking for work, where other
 *    clubs (and you) can hire him.
 */
import { Rng } from "./sim/rng.ts";
import { coachMarket, coachSalary, type Coach } from "./coaches.ts";

export interface Gm { name: string; since: number }
export interface FrontOfficeMove { year: number; when: string; tri: string; kind: "coach" | "gm"; out: string; in: string; reason: string; interim?: boolean }

const FIRST = ["Bill", "Chris", "Don", "Greg", "Jason", "Ken", "Mark", "Nick", "Pete", "Tom", "Brian", "Joel", "Kyle", "Eric", "Julien", "Jarmo", "Stan", "Kent", "Brad", "Rob", "Patrik", "Mathieu", "Tyler", "Dean"];
const LAST = ["Armstrong", "Bergeron", "Callahan", "Dorsey", "Ellison", "Fitzgerald", "Gould", "Harrington", "Iverson", "Jarvis", "Keating", "Lafontaine", "Mahoney", "Nordstrom", "Oakes", "Pratt", "Quigley", "Renfrew", "Stanton", "Tolliver", "Underwood", "Varga", "Whelan", "Zimmer"];
const hash = (s: string) => { let h = 2166136261; for (const c of s) h = Math.imul(h ^ c.charCodeAt(0), 16777619); return h >>> 0; };

/** A club's GM when nothing has changed (every club starts with one). */
export function defaultGm(tri: string): Gm {
  const rng = new Rng((hash(`gm-${tri}`) || 1));
  return { name: `${FIRST[rng.int(0, FIRST.length - 1)]} ${LAST[rng.int(0, LAST.length - 1)]}`, since: 2026 };
}
export function newGm(tri: string, year: number): Gm {
  const rng = new Rng((hash(`gm-${tri}-${year}`) || 1));
  return { name: `${FIRST[rng.int(0, FIRST.length - 1)]} ${LAST[rng.int(0, LAST.length - 1)]}`, since: year };
}

/** Most in-season firings the league sees in a year. */
export const MAX_FIRINGS = 5;

/**
 * How hot a coach's seat is (0 = safe; 30+ = in danger). Pace against the
 * preseason projection matters most, then a losing streak, then how good he is.
 */
export function seatHeat(o: { gp: number; pts: number; proj: number; streak: number; rating: number }): number {
  if (o.gp < 10) return 0;
  const pace = (o.pts / o.gp) * 84;
  const behind = Math.max(0, o.proj - pace);
  const pct = o.pts / (2 * o.gp);
  return behind * 1.4 + Math.max(0, -o.streak - 3) * 4 + (pct < 0.4 && o.gp >= 25 ? 12 : 0) - (o.rating - 60) * 0.3;
}
export const seatLabel = (h: number) => (h >= 30 ? "Hot seat" : h >= 18 ? "Under pressure" : h >= 8 ? "Watched" : "Safe");

/** A weekly verdict: fire him now? (once a club is 20 games in) */
export function fireNow(heat: number, gp: number, seed: number): boolean {
  if (gp < 20 || heat < 30) return false;
  return new Rng(seed || 1).chance(Math.min(0.45, 0.07 + (heat - 30) / 90)); // (checked weekly, about 25 times a season)
}

/**
 * The replacement: usually the best coach out of work who'll take the job
 * (fired coaches included), sometimes an interim promoted from the bench.
 */
export function pickCoach(pool: Coach[], year: number, taken: Set<string>, seed: number, midseason: boolean): { coach: Coach; interim: boolean } {
  const rng = new Rng(seed || 1);
  if (midseason && rng.chance(0.35)) {
    const r = 50 + rng.int(0, 14);
    return { coach: { id: `interim-${year}-${seed}`, name: `${["Dave", "Jim", "Mike", "Rick", "Scott"][rng.int(0, 4)]} ${["Ashby", "Corrigan", "Dafoe", "Pruitt", "Yeager"][rng.int(0, 4)]}`, role: "head", rating: r, age: rng.int(42, 60), salary: coachSalary("head", r), years: 1, system: (["offensive", "balanced", "defensive"] as const)[rng.int(0, 2)] }, interim: true };
  }
  const options = [...pool, ...coachMarket(year).filter((c) => c.role === "head")].filter((c) => c.role === "head" && !taken.has(c.id));
  options.sort((a, b) => b.rating - a.rating);
  // the top few are in play; better ones are likelier to land the job
  const pick = options[Math.min(options.length - 1, Math.floor(rng.next() ** 2 * Math.min(5, options.length)))];
  return { coach: { ...pick, years: 3 + rng.int(0, 1), salary: Math.max(pick.salary, coachSalary("head", pick.rating)) }, interim: false };
}

/** Summer verdicts for one club. */
export function summerCalls(o: {
  madePlayoffs: boolean; roundsWon: number; pts: number; proj: number | null; contender: boolean; missedLastYear: boolean; coachRating: number; seed: number;
}): { fireCoach: boolean; fireGm: boolean; reason: string } {
  const rng = new Rng(o.seed || 1);
  const short = o.proj != null ? o.proj - o.pts : 0;
  let pCoach = 0, reason = "";
  if (!o.madePlayoffs) { pCoach = 0.25 + Math.max(0, short) * 0.02 + (o.missedLastYear ? 0.15 : 0); reason = o.missedLastYear ? "a second straight season without the playoffs" : "missing the playoffs"; }
  else if (o.contender && o.roundsWon === 0) { pCoach = 0.2; reason = "a first-round exit for a contender"; }
  pCoach -= (o.coachRating - 60) * 0.01;
  const pGm = !o.madePlayoffs && o.missedLastYear ? 0.35 + Math.max(0, short) * 0.01 : 0;
  const fireGm = rng.chance(Math.max(0, pGm));
  return { fireCoach: fireGm ? rng.chance(0.6) : rng.chance(Math.max(0, Math.min(0.75, pCoach))), fireGm, reason };
}
