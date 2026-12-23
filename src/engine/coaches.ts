/**
 * Coaching staff. Every club has four coaches, each rated 1-100:
 *  - Head coach: lifts (or drags) the whole team's play a little, more when
 *    your tactics suit his system.
 *  - Special-teams assistant: power-play and penalty-kill results.
 *  - Development coach: how fast players 25 and under grow each offseason.
 *  - Goalie coach: your goalies' play, and their development.
 *  - Head athletic trainer: how fast injured players recover, how sure the
 *    diagnosis is, setbacks and the risk of rushing a player back.
 *  - Strength and conditioning coach: how often players get hurt.
 * A 60 is a league-average coach and changes nothing; a 90 is a real edge.
 * Coaches are paid out of the owner's staff budget, not the salary cap.
 */
import { Rng } from "./sim/rng.ts";
import type { Style } from "./tactics.ts";

export type StaffRole = "head" | "assistant" | "development" | "goalie" | "trainer" | "strength";
export const ROLES: StaffRole[] = ["head", "assistant", "development", "goalie", "trainer", "strength"];
export const MEDICAL_ROLES: StaffRole[] = ["trainer", "strength"];

export interface Coach {
  id: string;
  name: string;
  role: StaffRole;
  rating: number; // 1-100, 60 = league average
  age: number;
  salary: number; // per season
  years: number; // seasons left on the deal
  system?: Style; // head coaches only: the style of play he coaches best
}

export type Staff = Partial<Record<StaffRole, Coach>>;

export const ROLE_LABEL: Record<StaffRole, string> = {
  head: "Head coach",
  assistant: "Special-teams assistant",
  development: "Development coach",
  goalie: "Goalie coach",
  trainer: "Head athletic trainer",
  strength: "Strength and conditioning coach",
};

export const ROLE_EFFECT: Record<StaffRole, string> = {
  head: "Lifts the whole team's play, more when your style of play suits his system.",
  assistant: "Runs the power play and penalty kill.",
  development: "Speeds up the growth of players 25 and under each offseason.",
  goalie: "Sharpens your goalies in games and helps young goalies develop.",
  trainer: "Gets injured players back sooner, gives surer diagnoses, and cuts setbacks and the risk of rushing a player back.",
  strength: "Keeps players healthy: fewer injuries.",
};

export const AVG = 60;
/** Rating of an empty chair: a vacant role is worse than any real hire. */
export const VACANT = 30;

const rel = (rating: number) => (rating - AVG) / 40; // -1.5 (vacant) .. +1 (100)

// ---------------------------------------------------------------- effects

/** Rating points added to every player on the ice (head coach), before system fit. */
const HEAD_MAX = 1.2;
/** Extra (or lost) points when your style matches (or opposes) the head coach's system. */
const SYSTEM_FIT = 0.4;
/** Extra rating points for goalies from the goalie coach. */
const GOALIE_MAX = 1.6;
/** Share of the power-play scoring bonus a 100-rated assistant adds (or a weak one removes). */
const SPECIAL_MAX = 0.16;

export function ratingOf(staff: Staff, role: StaffRole): number {
  return staff[role]?.rating ?? VACANT;
}

/** How well a style of play suits the head coach's system: +1 match, -1 opposite, 0 otherwise. */
export function systemFit(staff: Staff, style: Style | undefined): number {
  const sys = staff.head?.system;
  if (!sys || !style) return 0;
  if (sys === style) return 1;
  if (sys === "balanced" || style === "balanced") return 0;
  return -1;
}

/** On-ice rating adjustments a staff gives: [skaters, goalies]. */
export function staffRatingAdj(staff: Staff, style?: Style): { skater: number; goalie: number } {
  const head = rel(ratingOf(staff, "head")) * HEAD_MAX + systemFit(staff, style) * SYSTEM_FIT;
  return { skater: head, goalie: head + rel(ratingOf(staff, "goalie")) * GOALIE_MAX };
}

/** Special-teams effect: a share of the PP bonus gained on the power play and denied on the kill. */
export function specialTeams(staff: Staff): number {
  return rel(ratingOf(staff, "assistant")) * SPECIAL_MAX;
}

/**
 * Chance a young player gains (positive) or misses (negative) an extra rating
 * point of growth this offseason, from the development coach (goalie coach
 * for goalies). Only players 25 and under with room to grow are affected.
 */
export function devChance(staff: Staff, pos: string, age: number, room: number): number {
  if (age > 25 || room <= 0) return 0;
  const coach = pos === "G" ? ratingOf(staff, "goalie") : ratingOf(staff, "development");
  return rel(coach) * 0.45; // a 100-rated coach: +45% chance of an extra point
}

// ---------------------------------------------------------------- people

const FIRST = ["Mark", "Dave", "Jim", "Paul", "Rick", "Bob", "Kevin", "Scott", "Mike", "Dan", "Glen", "Terry", "Brent", "Doug", "Craig", "Todd", "Jeff", "Rob", "Gary", "Steve", "Pat", "Ron", "Bruce", "Lindy", "Marc", "Andre", "Luc", "Jari", "Mikko", "Lars", "Anders", "Pavel", "Viktor", "Sean", "Shane", "Wade", "Derek", "Kirk", "Neil", "Ryan"];
const LAST = ["Holloway", "Bergman", "Tremblay", "MacLean", "Kowalski", "Sutherland", "Lindqvist", "Desrosiers", "Halvorsen", "O'Rourke", "Brennan", "Gagnon", "Mackenzie", "Pelletier", "Novak", "Strand", "Whitfield", "Carver", "Dunleavy", "Ostrowski", "Lapointe", "Ferland", "Graves", "Hartigan", "Kettering", "Morrow", "Nyberg", "Pruitt", "Rasmussen", "Sorensen", "Thibault", "Vachon", "Winslow", "Yeager", "Ashby", "Belisle", "Corrigan", "Dafoe", "Engstrom", "Falkner"];
const SYSTEMS: Style[] = ["offensive", "balanced", "defensive"];

/** What a coach of this role and rating earns per season. */
export function coachSalary(role: StaffRole, rating: number): number {
  const t = Math.max(0, Math.min(1, (rating - 35) / 60));
  const [lo, hi] = role === "head" ? [0.9e6, 5.5e6] : role === "assistant" ? [0.35e6, 1.4e6] : role === "development" ? [0.3e6, 1.2e6] : role === "trainer" ? [0.2e6, 0.8e6] : role === "strength" ? [0.15e6, 0.6e6] : [0.25e6, 1.0e6];
  return Math.round((lo + (hi - lo) * t * t) / 25e3) * 25e3;
}

function makeCoach(rng: Rng, role: StaffRole, rating: number, idBase: string): Coach {
  const name = `${FIRST[rng.int(0, FIRST.length - 1)]} ${LAST[rng.int(0, LAST.length - 1)]}`;
  const r = Math.max(25, Math.min(95, Math.round(rating)));
  return {
    id: `${idBase}-${role}`,
    name, role, rating: r,
    age: rng.int(36, 66),
    salary: coachSalary(role, r),
    years: rng.int(1, 4),
    system: role === "head" ? SYSTEMS[rng.int(0, 2)] : undefined,
  };
}

const hash = (s: string) => { let h = 2166136261; for (const c of s) h = Math.imul(h ^ c.charCodeAt(0), 16777619); return h >>> 0; };
const normal = (rng: Rng) => { let x = 0; for (let i = 0; i < 4; i++) x += rng.next(); return (x - 2) / 0.577; }; // ~N(0,1)

/** A club's coaching staff when the GM hasn't hired one (every AI club, and yours at the start). */
export function defaultStaff(tri: string): Staff {
  const rng = new Rng(hash(tri) || 1);
  const staff: Staff = {};
  for (const role of ROLES) staff[role] = makeCoach(rng, role, AVG + normal(rng) * 9, `staff-${tri}`);
  return staff;
}

/** Coaches looking for work this year: a handful per role, from journeymen to stars. */
export function coachMarket(year: number): Coach[] {
  const rng = new Rng(year * 977 + 13);
  const out: Coach[] = [];
  for (const role of ROLES) {
    const ratings = [rng.int(38, 50), rng.int(48, 60), rng.int(55, 66), rng.int(62, 74), rng.int(70, 82), rng.int(78, 92)];
    ratings.forEach((r, i) => out.push(makeCoach(rng, role, r, `mkt-${year}-${i}`)));
  }
  return out;
}

/** Staff salaries for the season. */
export const staffPayroll = (staff: Staff) => ROLES.reduce((s, r) => s + (staff[r]?.salary ?? 0), 0);

/** What a coach wants to stay on for more years: a raise for good ones. */
export function extensionSalary(c: Coach): number {
  return Math.round(Math.max(c.salary, coachSalary(c.role, c.rating)) * 1.05 / 25e3) * 25e3;
}

/** One-line grade for a rating. */
export function grade(rating: number): string {
  if (rating >= 85) return "Elite";
  if (rating >= 72) return "Very good";
  if (rating >= 62) return "Good";
  if (rating >= 52) return "Average";
  if (rating >= 40) return "Below average";
  return "Poor";
}

/** Plain-language effect of one role on your staff right now. */
export function describeEffect(staff: Staff, role: StaffRole, style?: Style): string {
  const r = ratingOf(staff, role);
  const sign = (n: number, d = 1) => `${n >= 0 ? "+" : "−"}${Math.abs(n).toFixed(d)}`;
  const more = (n: number, up: string, down: string) => `${Math.abs(n).toFixed(0)}% ${n >= 0 ? up : down}`;
  if (role === "head") {
    const base = rel(r) * HEAD_MAX, fit = systemFit(staff, style) * SYSTEM_FIT;
    return `${sign(base + fit)} rating for every player on the ice${fit ? ` (${fit > 0 ? "includes" : "after"} ${sign(fit)} for system fit)` : ""}`;
  }
  if (role === "assistant") return `Power play and penalty kill ${sign(specialTeams(staff) * 100, 0)}%`;
  if (role === "goalie") return `${sign(rel(r) * GOALIE_MAX)} rating for your goalies; ${sign(rel(r) * 45, 0)}% chance young goalies grow an extra point`;
  if (role === "trainer") return `Injured players back ${more(rel(r) * 12, "sooner", "later")}; ${more(-rel(r) * 30, "more risk", "less risk")} when rushing one back`;
  if (role === "strength") return more(-rel(r) * 16, "more injuries", "fewer injuries");
  return `${sign(rel(r) * 45, 0)}% chance each skater 25 and under grows an extra point each summer`;
}
