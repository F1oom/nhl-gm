/**
 * Waivers. During the season a player can't simply be sent to the minors: unless
 * he's exempt he goes on waivers first, and for a day (two for AI moves) any
 * other team can claim him, contract and all. If several teams claim him, the
 * one lowest in the standings gets him. Training camp and the preseason are
 * free: waivers start with the first game.
 *
 * Exemption follows the CBA (section 13.4): it depends on how old he was when he
 * signed his first NHL contract, and lasts a number of seasons or NHL games,
 * whichever runs out first. A player who clears can go up and down without
 * waivers again until he's played 10 NHL games or spent 30 days on the NHL
 * roster since.
 */
import type { LeaguePlayer } from "./roster.ts";

export interface WaiverEntry {
  playerId: number;
  from: string; // team that placed him
  year: number;
  placed: number; // season day
  resolves: number; // season day claims are settled
  userClaim: boolean; // you've put in a claim
  replacement?: number; // your minor-leaguer who comes up once he's gone (cleared or claimed)
}

export interface WaiverResult {
  playerId: number;
  name: string;
  from: string;
  to: string | null; // claiming team, or null if he cleared
  year: number;
  day: number;
  userClaimed: boolean;
}

export const USER_WAIVER_DAYS = 1;
export const AI_WAIVER_DAYS = 2;
/** After clearing, he can go down freely until he plays this many NHL games… */
export const RECLEAR_GAMES = 10;
/** …or spends this many days on the NHL roster. */
export const RECLEAR_DAYS = 30;
/** Recalls a club may make once the trade deadline has passed, emergencies aside. */
export const DEADLINE_RECALLS = 4;
/** The fewest a club may carry on its NHL roster. */
export const NHL_ROSTER_MIN = 20;

/** Age at first NHL contract -> [skater seasons, skater games, goalie seasons, goalie games]. 25 and older: one season, any number of games. */
const EXEMPTION: Record<number, [number, number, number, number]> = {
  18: [5, 160, 6, 80], 19: [4, 160, 5, 80], 20: [3, 160, 4, 80], 21: [3, 80, 4, 60],
  22: [3, 70, 4, 60], 23: [2, 60, 3, 60], 24: [2, 60, 2, 60],
};

export function exemptionTerms(signAge: number, goalie: boolean): { years: number; games: number } {
  const row = EXEMPTION[Math.max(18, Math.round(signAge))];
  if (!row) return { years: 1, games: Infinity };
  return goalie ? { years: row[2], games: row[3] } : { years: row[0], games: row[1] };
}

/** A cleared player's clock: games and roster days since he cleared. */
export interface ClearMark { year: number; gp: number; day: number; upDays: number; upFrom?: number }
/** The clock if he cleared this season (old saves kept only the season). */
export function clearMarkOf(v: number | ClearMark | undefined, year: number): ClearMark | null {
  if (v == null) return null;
  if (typeof v === "number") return v === year ? { year: v, gp: 0, day: 0, upDays: 0 } : null;
  return v.year === year ? v : null;
}

export type WaiverKind = "exempt" | "cleared" | "needs";
export interface WaiverStatus { kind: WaiverKind; label: string; tip: string }

export interface WaiverFacts {
  signAge: number; // age when he signed his first NHL contract
  seasonsIn: number; // seasons since then, not counting this one
  games: number; // NHL regular-season games, this season included
  mark: ClearMark | null; // cleared this season
  gpNow: number; // NHL games this season
  today: number; // season day
}

const plural = (n: number, w: string) => `${n} ${w}${n === 1 ? "" : "s"}`;

/** Can he go down without waivers, and why. */
export function waiverStatus(goalie: boolean, f: WaiverFacts): WaiverStatus {
  const t = exemptionTerms(f.signAge, goalie);
  const seasonsLeft = t.years - f.seasonsIn;
  const gamesLeft = t.games - f.games;
  if (seasonsLeft > 0 && gamesLeft > 0) {
    const terms = t.games === Infinity ? "for his first season" : `for ${plural(t.years, "season")} or ${t.games} NHL games`;
    const left = t.games === Infinity ? "this season" : `${seasonsLeft === 1 ? "this season" : `${seasonsLeft} seasons including this one`}, or ${plural(gamesLeft, "more NHL game")}`;
    return { kind: "exempt", label: "Exempt", tip: `Waiver-exempt. He signed his first NHL contract at ${f.signAge}, which makes him exempt ${terms}. Left: ${left}.` };
  }
  const why = seasonsLeft <= 0 ? `${plural(f.seasonsIn, "season")} since his first NHL contract` : `${f.games} NHL games`;
  if (f.mark) {
    const games = Math.max(0, f.gpNow - f.mark.gp);
    const days = f.mark.upDays + (f.mark.upFrom != null ? Math.max(0, f.today - f.mark.upFrom) : 0);
    if (games < RECLEAR_GAMES && days < RECLEAR_DAYS)
      return { kind: "cleared", label: "Cleared", tip: `He cleared waivers this season, so he can go down without them until he plays ${plural(RECLEAR_GAMES - games, "more NHL game")} or spends ${plural(RECLEAR_DAYS - days, "more day")} on the NHL roster.` };
    return { kind: "needs", label: "Needs waivers", tip: `He cleared earlier this season but has since played ${plural(games, "NHL game")} and spent ${plural(days, "day")} up, so he needs waivers again.` };
  }
  return { kind: "needs", label: "Needs waivers", tip: `Not exempt (${why}). To go down he must clear waivers: for a day any club can claim him, contract and all.` };
}

/**
 * When a player signed his first NHL contract, as an age: the season he turned
 * pro in North America (from his real career); else his entry-level deal (the
 * seasons it has run here; the league data starts every deal fresh); else a
 * guess that stays fixed for the player.
 */
export function signingAge(p: Pick<LeaguePlayer, "id" | "age" | "contract">, proSince: number | undefined, seasonYear: number, dataSeason: number): number {
  const age = p.age ?? 27;
  const c = p.contract;
  if (proSince != null) return Math.max(18, age - (seasonYear - (proSince - 1))); // proSince is a season's end year; seasonYear a start year
  if (c?.entryLevel && c.yearsTotal) return age - Math.max(0, c.yearsTotal - c.yearsRemaining);
  const u = ((p.id * 2654435761) >>> 0) / 4294967296;
  const guess = u < 0.15 ? 18 : u < 0.6 ? 19 : u < 0.8 ? 20 : u < 0.9 ? 21 : u < 0.96 ? 22 : 23;
  return Math.max(18, Math.min(guess, age - Math.max(1, seasonYear - dataSeason + 1)));
}

/** Yes or no, by age and games only (AI clubs, no current-season clock). */
export function waiverExempt(goalie: boolean, signAge: number, seasonsIn: number, games: number): boolean {
  const t = exemptionTerms(signAge, goalie);
  return seasonsIn < t.years && games < t.games;
}

const groupOf = (p: LeaguePlayer) => (p.pos === "G" ? "G" : p.pos === "D" ? "D" : "F");

/**
 * How likely an AI club is to claim a player: only if he's better than the
 * worst player it dresses at his position, it has the cap room and a contract
 * spot, with big contracts a harder sell.
 */
export function claimChance(p: LeaguePlayer, nhlRoster: LeaguePlayer[], capRoom: number, contracts: number, contractLimit: number): number {
  const capHit = p.contract?.capHit ?? 0;
  if (capHit > capRoom || contracts >= contractLimit) return 0;
  const same = nhlRoster.filter((x) => groupOf(x) === groupOf(p)).sort((a, b) => a.overall - b.overall);
  const worst = same[0]?.overall ?? 0;
  const margin = p.overall - worst;
  if (margin < 2) return 0;
  let chance = Math.min(0.85, 0.15 + margin * 0.1);
  if (capHit > 3e6) chance *= 0.5;
  if ((p.age ?? 27) >= 33) chance *= 0.6;
  return chance;
}

/** Who gets him: the claiming team lowest in the standings (by points percentage). */
export function claimWinner(claimants: string[], pointsPct: (tri: string) => number): string | null {
  if (!claimants.length) return null;
  return [...claimants].sort((a, b) => pointsPct(a) - pointsPct(b))[0];
}

/**
 * The player an AI club would put on waivers to send down: a non-exempt
 * veteran it's already keeping in the minors, who hasn't cleared this season.
 */
export function aiWaiverCandidate(minors: LeaguePlayer[], exempt: (p: LeaguePlayer) => boolean, cleared: (id: number) => boolean): LeaguePlayer | null {
  const pool = minors.filter((p) => !exempt(p) && !cleared(p.id) && p.overall >= 55 && p.pos !== "G");
  if (!pool.length) return null;
  return pool.sort((a, b) => b.overall - a.overall)[0];
}
