/**
 * A player's whole career for the Hall of Fame and retired numbers: his real
 * NHL career (legacy.json) plus his seasons and honours in this league. Kept
 * free of the store so the store can use it in the offseason.
 */
import legacyData from "../data/generated/legacy.json";
import { careerTotals, hofScore, clubsToHonour, type LegacyData, type CareerTotals, type LeagueSeason, type LeagueHonours, type RealRetired } from "../engine/legacy.ts";
import type { SeasonAwards } from "../engine/season/awards.ts";

export const LEGACY = legacyData as unknown as LegacyData;

interface HistoryLike { year: number; champion: string; awards: SeasonAwards }
const AWARD_KEYS = ["hart", "artRoss", "rocket", "norris", "vezina", "calder", "selke", "ladyByng", "connSmythe"] as const;

/** His honours in this league: trophies, Cups (on the champion's roster that year) and first-team All-Star picks. */
export function leagueHonours(id: number, seasons: LeagueSeason[], history: HistoryLike[]): LeagueHonours {
  const aw: Record<string, number> = {};
  let cups = 0, allStars = 0;
  for (const h of history) {
    for (const k of AWARD_KEYS) if (h.awards[k]?.playerId === id) aw[k] = (aw[k] ?? 0) + 1;
    if (h.awards.allStars?.first.some((x) => x.playerId === id)) allStars++;
    if (seasons.some((s) => s[0] === h.year && s[1] === h.champion && s[2] > 0)) cups++;
  }
  return { aw, cups, allStars };
}

/** His career totals and Hall of Fame score. */
/** Real players who retired just before the game begins (Fleury, Pavelski, Kopitar...): Hall of Fame candidates with no league profile. */
export const REAL_RETIREES = LEGACY.retirees ?? [];
export const isRealRetiree = (id: number) => REAL_RETIREES.some((r) => r.id === id);

export function legacyOf(id: number, pos: string, careers: Record<number, LeagueSeason[]>, history: HistoryLike[]): { totals: CareerTotals; score: number } {
  const seasons = careers[id] ?? [];
  const totals = careerTotals(LEGACY.players[id], seasons, leagueHonours(id, seasons, history), pos === "G");
  return { totals, score: hofScore(totals, pos) };
}

/** Clubs that will raise his number when he retires. */
export function honouringClubs(id: number, pos: string, careers: Record<number, LeagueSeason[]>, history: HistoryLike[]): string[] {
  const { totals, score } = legacyOf(id, pos, careers, history);
  return clubsToHonour(totals, pos, score);
}

/** A club's real retired numbers (newest first). */
export function realRetired(tri: string): RealRetired[] {
  return LEGACY.retired.filter((r) => r.tri === tri).sort((a, b) => b.year - a.year || a.number - b.number);
}
