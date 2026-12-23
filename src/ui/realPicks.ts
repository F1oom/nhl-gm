/**
 * The coming draft picks that have really changed hands, by who holds them ("DET-2027-R2": "ANA"), and the
 * firsts among them with a protection ("EDM-2027-R1": 12, top-12 protected), as of the day the rosters are
 * from (scripts/fetchPicks.ts). A new career starts with these.
 */
import data from "../data/generated/picks.json";

export const REAL_PICKS: Readonly<Record<string, string>> = data.owners;
export const REAL_PROTECTED: Readonly<Record<string, number>> = data.protected;
