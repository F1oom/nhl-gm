/**
 * The real league a career started with: every club and player, as of a date. A save keeps only what has
 * changed since then, so a career goes on reading the league it began with, and a roster update is for new
 * careers. main.tsx picks the right one (chooseLeague) before the game loads.
 *
 * Updating the rosters: copy league.json to league-<year>-<month>.json, add it to PAST under the date it has
 * now, and set LATEST to the new pull's date.
 */
import latest from "./generated/league.json";

/** The date of the rosters in league.json. */
export const LATEST = "2026-12-23";
/** Earlier ones, for the careers that started with them. */
const PAST: Record<string, () => Promise<{ default: unknown }>> = {
  "2026-11-10": () => import("./generated/league-2026-11.json"),
};
/** Careers from before a save said which league it has. */
const UNDATED = "2026-11-10";

let league = latest, date = LATEST;
export { league as default };
/** The date of the league in play, for the save. */
export const leagueDate = () => date;

interface Kept { leagueDate?: string; teamTri?: string | null; seasonYear?: number; rosters?: object; history?: unknown[] }
/** Which league a save needs: its own date's, or the latest if there's no career in it yet. */
export function dateFor(save: string | null, season: string | null): string {
  if (!save) return LATEST;
  const dated = /"leagueDate":"([\d-]+)"/.exec(save)?.[1];
  if (dated) return dated === LATEST || PAST[dated] ? dated : LATEST;
  let s: Kept = {};
  try { s = (JSON.parse(save) as { state?: Kept }).state ?? {}; } catch { return LATEST; }
  const empty = !season && !s.teamTri && !s.history?.length && !Object.keys(s.rosters ?? {}).length && (s.seasonYear ?? 2026) === 2026;
  return empty ? LATEST : UNDATED;
}
/** Load the league this career started with. Call once the save has been read and before the game loads. */
export async function chooseLeague(save: string | null, season: string | null): Promise<void> {
  date = dateFor(save, season);
  league = date === LATEST ? latest : ((await PAST[date]()).default as typeof latest);
}
