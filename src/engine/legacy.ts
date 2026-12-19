/**
 * Legacies: the Hockey Hall of Fame and retired numbers.
 *
 * A player's career is his real NHL career (legacy.json, from his NHL player
 * page) plus his seasons in this league: games, points (or a goalie's wins and
 * shutouts), trophies, Stanley Cups, All-Star nods, and his games and points
 * with each club.
 *
 *  - Hall of Fame: a player is eligible three years after he retires (the real
 *    waiting period). Each summer the selection committee inducts up to four
 *    players. His case is a score from his career: around 85 is a coin flip
 *    in any year, 95+ is close to a first-ballot lock, and a borderline case
 *    can wait years for his call.
 *  - Retired numbers: when a player retires, every club where he was a
 *    franchise great (a long career with big numbers there, or a Hall of Fame
 *    career with a solid stretch there) raises his number the next season.
 */
import { Rng } from "./sim/rng.ts";
import type { Position } from "./types.ts";

/** Real NHL career in brief: [gp, g, a, w, so] regular season; [gp, p] playoffs; trophies; Cups; per club [gp, points or wins]. */
/** clubs: per club [games, points or wins, last season there (its end year)] */
export interface RealLegacy { r: [number, number, number, number, number]; po: [number, number]; aw: Record<string, number>; cups: number; clubs: Record<string, [number, number, number?]> }
export interface RealRetired { tri: string; number: number; name: string; year: number; hof: boolean; upcoming?: boolean; neverPlayed?: boolean }
/** A real player who retired just before the game begins: on the Hall of Fame ballot once his waiting period is up. year: when his last NHL season ended. */
export interface RealRetiree { id: number; name: string; pos: Position; year: number }
export interface LegacyData { players: Record<string, RealLegacy>; retired: RealRetired[]; retirees?: RealRetiree[] }

export interface CareerTotals {
  gp: number; g: number; a: number; w: number; so: number;
  aw: Record<string, number>; // trophies (real and this league's)
  cups: number;
  allStars: number; // first-team All-Star selections in this league
  clubs: Record<string, [number, number]>; // per club: games, points (goalies: wins)
  firstYear?: number; lastYear?: number;
}

/** This league's seasons, as recorded: [year, team, gp, g, a, pm, pim, sh, gW, gL, gOtl, saves, sa, so]. */
export type LeagueSeason = [number, string, number, number, number, number, number, number, number, number, number, number, number, number];
/** This league's honours for one player: award keys won, Cups, first-team All-Star selections. */
export interface LeagueHonours { aw: Record<string, number>; cups: number; allStars: number }

/** A whole career: the real one plus this league's seasons and honours. */
export function careerTotals(real: RealLegacy | undefined, seasons: LeagueSeason[], honours: LeagueHonours, isG: boolean): CareerTotals {
  const t: CareerTotals = { gp: 0, g: 0, a: 0, w: 0, so: 0, aw: {}, cups: 0, allStars: honours.allStars, clubs: {} };
  if (real) {
    [t.gp, t.g, t.a, t.w, t.so] = real.r;
    t.aw = { ...real.aw };
    t.cups = real.cups;
    for (const [tri, [gp, x]] of Object.entries(real.clubs)) t.clubs[tri] = [gp, x];
  }
  for (const s of seasons) {
    t.gp += s[2]; t.g += s[3]; t.a += s[4]; t.w += s[8]; t.so += s[13];
    const c = (t.clubs[s[1]] ??= [0, 0]);
    c[0] += s[2];
    c[1] += isG ? s[8] : s[3] + s[4];
  }
  for (const [k, n] of Object.entries(honours.aw)) t.aw[k] = (t.aw[k] ?? 0) + n;
  t.cups += honours.cups;
  return t;
}

const TROPHY_WEIGHT: Record<string, number> = { hart: 15, norris: 12, vezina: 12, connSmythe: 10, artRoss: 8, rocket: 6, selke: 6, lindsay: 6, calder: 3, jennings: 3, messier: 2, ladyByng: 1 };
export const TROPHY_NAME: Record<string, string> = {
  hart: "Hart", norris: "Norris", vezina: "Vezina", connSmythe: "Conn Smythe", artRoss: "Art Ross", rocket: "Rocket Richard", selke: "Selke",
  lindsay: "Ted Lindsay", calder: "Calder", jennings: "Jennings", messier: "Messier Leadership", ladyByng: "Lady Byng", masterton: "Masterton", clancy: "King Clancy",
};

/** How strong his Hall of Fame case is. ~85: a coin flip in any year; 95+: close to a first-ballot lock. */
export function hofScore(t: CareerTotals, pos: string): number {
  const base = pos === "G" ? t.w / 5 + t.so * 0.3 : (t.g + t.a) / (pos === "D" ? 11 : 15) + t.g / 100;
  const trophies = Object.entries(t.aw).reduce((s, [k, n]) => s + (TROPHY_WEIGHT[k] ?? 0) * n, 0);
  return base + trophies + t.cups * 4 + t.allStars * 3;
}

export const HOF_WAIT = 3; // years after retirement
export const HOF_CLASS_MAX = 4;

export function hofOutlook(score: number): { label: string; tone: "good" | "warn" | "" } {
  return score >= 95 ? { label: "First-ballot lock", tone: "good" } : score >= 85 ? { label: "Strong case", tone: "good" }
    : score >= 72 ? { label: "Borderline", tone: "warn" } : { label: "Long shot", tone: "" };
}

export interface Candidate { id: number; name: string; pos: string; retiredYear: number; score: number }
export interface Inductee extends Candidate { firstBallot: boolean }

/** This summer's class: the committee's picks among the eligible, at most four. */
export function hofClass(year: number, cands: Candidate[]): Inductee[] {
  // the committee never reaches below a borderline case (72)
  const eligible = cands.filter((c) => c.retiredYear + HOF_WAIT <= year && c.score >= 72).sort((a, b) => b.score - a.score);
  const out: Inductee[] = [];
  for (const c of eligible) {
    if (out.length >= HOF_CLASS_MAX) break;
    const p = 1 / (1 + Math.exp(-(c.score - 85) / 5));
    if (new Rng(((c.id * 2971 + year * 131) >>> 0) || 1).next() < p) out.push({ ...c, firstBallot: c.retiredYear + HOF_WAIT === year });
  }
  return out;
}

/** Clubs that will retire his number: where he was a franchise great. */
export function clubsToHonour(t: CareerTotals, pos: string, score: number): string[] {
  return Object.entries(t.clubs).filter(([, [gp, x]]) => {
    // clubs are stingy: a long, big career there and a real Hall of Fame case, or a true franchise icon
    if (pos === "G") return (gp >= 500 && x >= 260 && score >= 90) || (score >= 115 && gp >= 400);
    if (pos === "D") return (gp >= 800 && x >= 400 && score >= 75) || (score >= 95 && gp >= 500);
    return (gp >= 700 && x >= 650 && score >= 75) || x >= 900 || (score >= 95 && gp >= 450);
  }).map(([tri]) => tri);
}

/** "1,420 GP, 654 G, 1,107 A, 1,761 P" or "575 W, 76 SO" */
export function careerLine(t: CareerTotals, pos: string): string {
  const n = (x: number) => x.toLocaleString("en-US");
  return pos === "G" ? `${n(t.gp)} GP, ${n(t.w)} W, ${t.so} SO` : `${n(t.gp)} GP, ${n(t.g)} G, ${n(t.a)} A, ${n(t.g + t.a)} P`;
}
export function trophyLine(t: CareerTotals): string {
  const parts = Object.entries(t.aw).filter(([k]) => TROPHY_NAME[k]).sort((a, b) => (TROPHY_WEIGHT[b[0]] ?? 0) - (TROPHY_WEIGHT[a[0]] ?? 0))
    .map(([k, n]) => `${n > 1 ? `${n}x ` : ""}${TROPHY_NAME[k]}`);
  if (t.cups) parts.unshift(`${t.cups > 1 ? `${t.cups}x ` : ""}Stanley Cup`);
  if (t.allStars) parts.push(`${t.allStars > 1 ? `${t.allStars}x ` : ""}First-team All-Star`);
  return parts.join(", ");
}
