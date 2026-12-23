/**
 * Season preview and power rankings.
 *
 * Preview: each club's projected points from its roster makeup (top-six and
 * depth forwards, top-four and depth defence, starting goalie), with weights
 * fit to simulated seasons (scripts/preview-calibrate.ts).
 *
 * Power rankings: a weekly score that starts from the preview and shifts to
 * results as games are played (points percentage, regressed toward the
 * projection early on), plus recent form and goal differential.
 */
import { count } from "./words.ts";
import type { LeaguePlayer } from "./roster.ts";

const grp = (p: LeaguePlayer) => (p.pos === "G" ? "G" : p.pos === "D" ? "D" : "F");
const avg = (xs: number[]) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : 0);

/**
 * [top-6 F, top-4 D, starting G] average overalls. Depth players were tried as
 * inputs but carry no reliable signal in the sim (they play little), so they're
 * left out rather than given a spurious weight.
 */
export function rosterFeatures(nhl: LeaguePlayer[]): number[] {
  const by = (g: string) => nhl.filter((p) => grp(p) === g).map((p) => p.overall).sort((a, b) => b - a);
  const F = by("F"), D = by("D"), G = by("G");
  const pad = (xs: number[], n: number, fill: number) => [...xs, ...Array(Math.max(0, n - xs.length)).fill(fill)];
  const f = pad(F, 12, 50), d = pad(D, 6, 50);
  return [avg(f.slice(0, 6)), avg(d.slice(0, 4)), G[0] ?? 55];
}

// fit by scripts/preview-calibrate.ts: intercept, top-6 F, top-4 D, starting G
// (refit 2026-12 after the stats-only goalie fix: those goalies now rate and play on the sim's scale)
export const WEIGHTS = [-205.104, 2.232, 0.841, 0.406];

/** Projected points over an 84-game season. */
export function projectPoints(nhl: LeaguePlayer[]): number {
  const f = rosterFeatures(nhl);
  return WEIGHTS[0] + f.reduce((s, x, i) => s + x * WEIGHTS[i + 1], 0);
}

export const SEASON_GAMES = 84;

export interface RankLine {
  tri: string;
  rank: number;
  score: number; // expected points percentage x 100
  gp: number; w: number; l: number; otl: number; pts: number; gf: number; ga: number;
  last10: string; // "6-3-1"
  proj: number; // preseason projected points
  blurb: string;
}

/**
 * A club's power score: its points percentage, regressed toward the preseason
 * projection while the sample is small, nudged by the last ten games and goal
 * differential.
 */
export function powerScore(o: { proj: number; gp: number; pts: number; gf: number; ga: number; last10Pct: number | null }): number {
  const prior = o.proj / (2 * SEASON_GAMES);
  const pct = o.gp ? o.pts / (2 * o.gp) : prior;
  const est = (o.gp * pct + 12 * prior) / (o.gp + 12);
  const form = o.last10Pct != null && o.gp >= 5 ? (o.last10Pct - est) * 0.25 : 0;
  const gd = o.gp ? ((o.gf - o.ga) / o.gp) * 0.02 : 0;
  return (est + form + gd) * 100;
}

/** A sentence or two on a club's week, from the facts that matter most. */
export function blurb(f: {
  team: string; rank: number; prev: number | null; projRank: number; gp: number; streak: number;
  topScorer?: { name: string; pts: number; g: number }; goalie?: { name: string; sv: number; gp: number };
  hurt?: string[]; pace: number; proj: number;
}): string {
  const out: string[] = [];
  const move = f.prev != null ? f.prev - f.rank : 0;
  if (f.gp === 0) return `Projected for ${Math.round(f.proj)} points.`;
  if (f.streak >= 4) out.push(`Winners of ${f.streak} straight.`);
  else if (f.streak <= -4) out.push(`Lost ${-f.streak} in a row.`);
  else if (move >= 4) out.push(`Up ${move} spots this week.`);
  else if (move <= -4) out.push(`Down ${-move} spots this week.`);
  if (f.hurt?.length) out.push(`Missing ${f.hurt.slice(0, 2).join(" and ")}.`);
  if (f.rank <= 3 && f.projRank > 10) out.push(`Picked ${ord(f.projRank)} in the preseason; nobody saw this coming.`);
  else if (f.rank >= 28 && f.projRank <= 12) out.push(`Picked ${ord(f.projRank)} in the preseason, a long way from that now.`);
  else if (f.gp >= 20 && f.pace - f.proj >= 12) out.push(`On pace for ${f.pace} points, well ahead of the ${Math.round(f.proj)} projected.`);
  else if (f.gp >= 20 && f.proj - f.pace >= 12) out.push(`On pace for ${f.pace} points, well short of the ${Math.round(f.proj)} projected.`);
  if (out.length < 2 && f.topScorer && f.topScorer.pts > 0 && !f.hurt?.slice(0, 2).includes(f.topScorer.name)) out.push(`${f.topScorer.name} leads the way with ${count(f.topScorer.pts, "point")}.`);
  if (out.length < 2 && f.goalie && f.goalie.gp >= 4) out.push(f.goalie.sv >= 0.915 ? `${f.goalie.name} has been a wall (${f.goalie.sv.toFixed(3).replace(/^0/, "")}).` : f.goalie.sv < 0.89 ? `${f.goalie.name} has struggled (${f.goalie.sv.toFixed(3).replace(/^0/, "")}).` : "");
  return out.filter(Boolean).slice(0, 2).join(" ") || `On pace for ${f.pace} points.`;
}

export const ord = (n: number) => `${n}${n % 100 >= 11 && n % 100 <= 13 ? "th" : ["th", "st", "nd", "rd"][n % 10] ?? "th"}`;
