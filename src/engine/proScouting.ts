/**
 * Pro scouting: what your club knows about players on other clubs.
 *
 *  - NHL regulars play every night on TV, so their current ability is public;
 *    what you can't see is how good a young player will become. His ceiling
 *    shows as a range, narrower for your division rivals (you see them four
 *    times a season).
 *  - Other clubs' minor-leaguers are a rumour until you scout them: ability
 *    and ceiling are both ranges.
 *  - Players 27 and older have reached their ceiling; free agents' ability is
 *    on the record.
 *  - Your pro scouts' trips to a region (engine/scoutTrips) build your
 *    report on each player they watch, a little every game.
 *
 * The misreads are deterministic per player (the same report every time) and
 * the truth always lies inside the range (scoutReport's rules).
 */
import type { LeaguePlayer } from "./roster.ts";
import { scoutReport, type ScoutReport } from "./offseason/scouting.ts";

export const SCOUT_SLOTS = 4;
export const REPORT_DAYS = 3;
export type Knowledge = 0 | 1 | 2 | 3;
export const KNOWLEDGE_LABEL: Record<Knowledge, string> = { 0: "Rumours only", 1: "Basic", 2: "Good", 3: "Full report" };

export interface Known { ovrExact: boolean; level: Knowledge }

/** How much you know about a player before (or after) scouting him. */
export function knowledgeOf(p: LeaguePlayer, o: { you: string | null; scouted: Record<number, number>; inMinors: boolean; divisionRival: boolean }): Known {
  if (p.team === o.you) return { ovrExact: true, level: 3 };
  const sc = o.scouted[p.id] ?? 0; // what your scouts have built up on him (0-3, a little at a time on their trips)
  if (sc >= 3 - 1e-9) return { ovrExact: true, level: 3 };
  const base = publicKnowledge(p, o);
  return { ovrExact: base.ovrExact, level: Math.max(base.level, Math.floor(sc + 1e-9)) as Knowledge };
}
/** What anyone knows about him without scouting: an NHL regular's ability is on TV every night; a minor-leaguer is a rumour. */
export function publicKnowledge(p: LeaguePlayer, o: { you: string | null; inMinors: boolean; divisionRival: boolean }): Known {
  if (p.team === o.you) return { ovrExact: true, level: 3 };
  const age = p.age ?? 27;
  if (!o.inMinors || !p.team || p.team === "FA") {
    // public ability; the ceiling is the question (and there's none left at 27+)
    if (age >= 27) return { ovrExact: true, level: 3 };
    return { ovrExact: true, level: o.divisionRival ? 2 : 1 };
  }
  return { ovrExact: false, level: age >= 27 ? 1 : 0 };
}

/** What you see: exact where it's known, a range where it isn't. */
export function proReport(p: LeaguePlayer, k: Known): ScoutReport {
  const r = scoutReport(p, k.level);
  if (!k.ovrExact) return r;
  // ability is public: pin it, and keep the ceiling at least that high
  const pot = Math.max(p.overall, r.pot);
  return { ...r, ovr: p.overall, ovrLo: p.overall, ovrHi: p.overall, pot, potLo: Math.max(p.overall, r.potLo), potHi: Math.max(p.overall, r.potHi) };
}

export const rangeText = (lo: number, hi: number) => (lo === hi ? `${lo}` : `${lo}–${hi}`);
