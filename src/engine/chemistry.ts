/**
 * Captaincy and team chemistry.
 *
 * Captaincy: a captain and up to two alternates. The room judges the captain
 * by respect: a leader, a veteran, one of the team's best players earns it; a
 * volatile or mercenary player, or a kid, loses it. A respected captain lifts
 * everyone, a doubtful choice costs morale, and changing captains mid-season
 * shakes the room (and the stripped captain takes it hard).
 *
 * Chemistry (0-100, 50 is neutral) builds over time: it drifts toward a target
 * set by winning, the room's mood and how stable the roster is, and every
 * reshuffled line or pair knocks it down. It's worth up to about a rating
 * point either way for every player on the ice.
 */
import type { Lineup } from "./types.ts";
import type { LeaguePlayer } from "./roster.ts";
import { traitsOf, has } from "./personality.ts";

export interface Captaincy { captain: number | null; alternates: number[]; real?: boolean /* the club's real letters */ }
export interface Part { label: string; delta: number }

/** How much the room respects a player as captain (about -3 to +6). */
export function captainRespect(p: LeaguePlayer, roster: LeaguePlayer[]): { score: number; parts: Part[] } {
  const t = traitsOf(p);
  const parts: Part[] = [];
  const age = p.age ?? 27;
  const top = [...roster].sort((a, b) => b.overall - a.overall).slice(0, 5).some((x) => x.id === p.id);
  if (has(t, "leader")) parts.push({ label: "A natural leader", delta: 3 });
  if (age >= 28) parts.push({ label: "A veteran", delta: 1 });
  if (age <= 22) parts.push({ label: "Young for the job", delta: -1 });
  if (top) parts.push({ label: "One of the team's best", delta: 1 });
  if (has(t, "professional")) parts.push({ label: "A professional", delta: 1 });
  if (has(t, "volatile")) parts.push({ label: "Volatile", delta: -2 });
  if (has(t, "mercenary")) parts.push({ label: "Seen as in it for himself", delta: -1 });
  return { score: parts.reduce((s, x) => s + x.delta, 0), parts };
}

export const respectLabel = (score: number) => (score >= 4 ? "Highly respected" : score >= 3 ? "Respected" : score >= 1 ? "Accepted" : "Doubted");

/** The letters a club hands out on its own: the three most respected skaters (best players break ties). */
export function autoCaptaincy(roster: LeaguePlayer[]): Captaincy {
  // the club's real letters, as worn when the data was pulled (some clubs have no captain)
  const wears = (p: LeaguePlayer, l: "C" | "A") => p.letter === l && p.letterTeam === p.team;
  if (roster.some((p) => wears(p, "C") || wears(p, "A"))) {
    return { captain: roster.find((p) => wears(p, "C"))?.id ?? null, alternates: roster.filter((p) => wears(p, "A")).map((p) => p.id), real: true };
  }
  const skaters = roster.filter((p) => p.pos !== "G");
  const ranked = skaters
    .map((p) => ({ p, r: captainRespect(p, roster).score }))
    .sort((a, b) => b.r - a.r || b.p.overall - a.p.overall);
  return { captain: ranked[0]?.p.id ?? null, alternates: ranked.slice(1, 3).map((x) => x.p.id) };
}

/** Morale effects of the captaincy on one player. */
export function captaincyFactors(p: LeaguePlayer, c: Captaincy, captainScore: number | null, captainName: string, o: { stripped?: number | null; shakeUp?: boolean; captainIsLeader: boolean }): Part[] {
  const out: Part[] = [];
  if (c.captain == null) { if (!c.real) out.push({ label: "The team has no captain", delta: -2 }); } // a club that really goes without one is used to it
  else if (p.id === c.captain) out.push({ label: "Proud to wear the C", delta: 6 });
  else if (captainScore != null) {
    if (captainScore >= 3) out.push({ label: `${captainName} leads the room`, delta: 3 });
    else if (captainScore >= 1) out.push({ label: `${captainName} as captain`, delta: 1 });
    else out.push({ label: `Doubts about ${captainName} as captain`, delta: -2 });
  }
  if (c.alternates.includes(p.id)) out.push({ label: "Wears an A", delta: 3 });
  if (p.pos !== "G" && has(traitsOf(p), "leader") && p.id !== c.captain && !c.alternates.includes(p.id) && !o.captainIsLeader) out.push({ label: "A leader passed over for a letter", delta: -3 });
  if (o.stripped === p.id) out.push({ label: "Stripped of the captaincy", delta: -10 });
  if (o.shakeUp) out.push({ label: "Captaincy shake-up", delta: -2 });
  return out;
}

/** Games after a captaincy change during which the room is unsettled. */
export const SHAKE_UP_GAMES = 15;

// ---------------------------------------------------------------- chemistry

/** One key per forward line and defence pair (order within a unit doesn't matter). */
export function lineKeys(l: Lineup): string[] {
  const key = (ids: (number | null)[]) => ids.filter((x): x is number => x != null).sort((a, b) => a - b).join("-");
  return [...l.forwardLines.map(key), ...l.defensePairs.map(key)];
}

/** How many of the current lines and pairs weren't together before. */
export function linesChanged(prev: string[], next: string[]): number {
  if (!prev.length) return 0;
  const had = new Set(prev);
  return next.filter((k) => k && !had.has(k)).length;
}

/** Chemistry lost per reshuffled line or pair. */
export const LINE_CHANGE_COST = 2;

export function chemistryTarget(o: { ptsPct: number | null; avgMorale: number | null; newFaces: number }): { target: number; parts: Part[] } {
  const parts: Part[] = [];
  if (o.ptsPct != null) {
    const d = Math.round(Math.max(-15, Math.min(15, (o.ptsPct - 0.5) * 60)));
    if (d) parts.push({ label: d > 0 ? "Winning together" : "Losing", delta: d });
  }
  if (o.avgMorale != null) {
    const d = Math.round(Math.max(-10, Math.min(10, (o.avgMorale - 60) * 0.5)));
    if (d) parts.push({ label: d > 0 ? "A happy room" : "An unhappy room", delta: d });
  }
  if (o.newFaces > 0) parts.push({ label: `${o.newFaces} new face${o.newFaces === 1 ? "" : "s"} since opening night`, delta: -Math.min(12, o.newFaces * 2) });
  return { target: Math.max(10, Math.min(90, 50 + parts.reduce((s, x) => s + x.delta, 0))), parts };
}

/** Drift toward the target as days pass (about a third of the gap per week). */
export function driftChemistry(value: number, target: number, days: number): number {
  return value + (target - value) * (1 - Math.pow(0.94, Math.max(0, days)));
}

/** On-ice rating points from chemistry: -1 at 0, +1 at 100. */
export const chemistryAdj = (value: number) => (value - 50) / 50;

export const chemistryLabel = (v: number) => (v >= 75 ? "Excellent" : v >= 60 ? "Good" : v >= 42 ? "Average" : v >= 28 ? "Poor" : "Fractured");
