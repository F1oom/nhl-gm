/**
 * The coming draft picks that have really changed hands, by who holds them ("DET-2027-R2": "ANA"),
 * as of the day the rosters are from (scripts/fetchPicks.ts). A new career starts with these.
 */
import data from "../data/generated/picks.json";

export const REAL_PICKS: Readonly<Record<string, string>> = data.owners;
