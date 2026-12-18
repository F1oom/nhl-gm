/**
 * A player's waiver status from what the game knows: when he signed his first
 * NHL contract (his entry-level deal, else when he turned pro), his real NHL
 * games before this league began plus every game since, and whether he's
 * cleared this season.
 */
import nhlGpData from "../data/generated/nhlgp.json";
import proSinceData from "../data/generated/prosince.json";
import { DATA_SEASON } from "../engine/contracts.ts";
import { signingAge, waiverStatus, waiverExempt, clearMarkOf, type ClearMark, type WaiverStatus } from "../engine/waivers.ts";
import type { LeaguePlayer } from "../engine/roster.ts";
import type { CareerRow } from "./store.ts";

const NHL_GP = nhlGpData as unknown as Record<string, [number, number][]>;
const PRO_SINCE = proSinceData as unknown as Record<string, number>;

type P = Pick<LeaguePlayer, "id" | "age" | "pos" | "contract">;
interface Ctx { careers: Record<number, CareerRow[]>; clearedWaivers: Record<number, number | ClearMark>; seasonYear: number }

/** NHL games before this league's first season. */
const realGames = (id: number) => (NHL_GP[id] ?? []).reduce((n, r) => n + r[1], 0);

export function signAgeOf(p: P, seasonYear: number): number {
  return signingAge(p, PRO_SINCE[p.id], seasonYear, DATA_SEASON);
}

/** Every NHL game on record: real ones, finished seasons here, and this one so far. */
export function nhlGamesOf(s: Ctx, id: number, gpNow = 0): number {
  const rows = s.careers[id] ?? [];
  const sim = rows.reduce((n, r) => n + r[2], 0);
  const thisSeasonDone = rows.some((r) => r[0] === s.seasonYear);
  return realGames(id) + sim + (thisSeasonDone ? 0 : gpNow);
}

/** Exempt, cleared, or needs waivers, with the reason. `gpNow`/`today` come from the season in progress. */
export function waiverStatusOf(s: Ctx, p: P, gpNow = 0, today = 0): WaiverStatus {
  const signAge = signAgeOf(p, s.seasonYear);
  return waiverStatus(p.pos === "G", {
    signAge, seasonsIn: Math.max(0, (p.age ?? 27) - signAge), games: nhlGamesOf(s, p.id, gpNow),
    mark: clearMarkOf(s.clearedWaivers[p.id], s.seasonYear), gpNow, today,
  });
}

/** Exempt by age and games alone (AI clubs). */
export function exemptOf(s: Ctx, p: P): boolean {
  const signAge = signAgeOf(p, s.seasonYear);
  return waiverExempt(p.pos === "G", signAge, Math.max(0, (p.age ?? 27) - signAge), nhlGamesOf(s, p.id));
}
