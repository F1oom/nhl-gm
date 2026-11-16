/**
 * The Department of Player Safety: after every game it looks at the majors
 * for hits that can hurt (boarding, charging, elbowing, a check to the head,
 * a cross-check or an interference major) and hands out suspensions or the
 * $5,000 fine the CBA allows; a repeat offender (suspended before this
 * season) gets more. An instigator in the last five minutes of a game sits
 * the next one automatically (rule 47.22). Suspended games are his club's
 * games, regular season and playoffs, and they go with him if he's traded;
 * games he hasn't served by the end of the season carry into the next one.
 * A player suspended this season or last is a repeat offender (the CBA's
 * window is 18 months).
 *
 * Salary forfeited follows the CBA: a first offender loses 1/192 of his
 * salary a game (the days of the season), a repeat offender 1/82 (the games).
 */
import type { SimResult } from "../sim/events.ts";
import { Rng } from "../sim/rng.ts";
import { REVIEWABLE } from "../sim/discipline.ts";

export interface Suspension {
  playerId: number; name: string; team: string;
  year?: number; // the season of the play (rulings saved before seasons were recorded: the season they're in)
  day: number; // the day of the play
  infraction: string;
  games: number; // 0: a fine instead
  left: number; // games still to sit
  repeat?: true; // a repeat offender under the CBA
  auto?: true; // automatic (an instigator in the last five minutes), no hearing
}

/** How likely a major of each kind brings a suspension, and its usual length (first offence). */
const REVIEW: Record<string, { p: number; lo: number; hi: number }> = {
  "Illegal check to the head": { p: 0.8, lo: 2, hi: 5 },
  Boarding: { p: 0.55, lo: 1, hi: 4 },
  Charging: { p: 0.5, lo: 1, hi: 3 },
  Elbowing: { p: 0.55, lo: 1, hi: 3 },
  "Cross-checking": { p: 0.45, lo: 1, hi: 3 },
  Interference: { p: 0.4, lo: 1, hi: 2 },
};
export const FINE = 5000; // the most a player can be fined under the CBA

/** The department's rulings on one game. `before`: suspensions already handed out (repeat offenders). */
export function reviewGame(res: SimResult, day: number, seed: number, before: Suspension[], year?: number): Suspension[] {
  const rng = new Rng((seed ^ 0x0d0b5afe) >>> 0);
  const name = (id: number) => [...res.home.skaters, ...res.away.skaters].find((s) => s.id === id)?.name ?? "A player";
  const out: Suspension[] = [];
  for (const e of res.events) {
    if (e.type !== "penalty") continue;
    if (e.kind === "instigator" && e.late) {
      out.push({ playerId: e.offender, name: name(e.offender), team: e.team, ...(year != null ? { year } : {}), day, infraction: "Instigating in the last five minutes", games: 1, left: 1, auto: true });
      continue;
    }
    if (e.kind !== "major" || !REVIEWABLE.has(e.infraction)) continue;
    const r = REVIEW[e.infraction] ?? { p: 0.4, lo: 1, hi: 2 };
    const repeat = before.some((s) => s.playerId === e.offender && s.games > 0) || out.some((s) => s.playerId === e.offender && s.games > 0);
    if (rng.chance(Math.min(0.95, r.p + (repeat ? 0.2 : 0)))) {
      let games = r.lo + Math.floor(rng.next() ** 1.8 * (r.hi - r.lo + 1)); // most are at the short end
      if (repeat) games = Math.ceil(games * 1.5) + 1;
      out.push({ playerId: e.offender, name: name(e.offender), team: e.team, ...(year != null ? { year } : {}), day, infraction: e.infraction, games, left: games, ...(repeat ? { repeat: true as const } : {}) });
    } else {
      out.push({ playerId: e.offender, name: name(e.offender), team: e.team, ...(year != null ? { year } : {}), day, infraction: e.infraction, games: 0, left: 0 });
    }
  }
  return out;
}

/**
 * What a new season inherits from the last: suspensions not yet served (he sits the new season's first games), and
 * last season's suspensions, which make a player a repeat offender if he's suspended again.
 */
export function carryOver(last: Suspension[] | undefined, lastYear: number, newYear: number): Suspension[] {
  return (last ?? []).map((s) => ({ ...s, year: s.year ?? lastYear })).filter((s) => s.left > 0 || (s.games > 0 && s.year >= newYear - 1));
}

/** Salary he gives up (from his annual salary). */
export const forfeited = (s: Suspension, salary: number) => (s.games ? (salary * s.games) / (s.repeat ? 82 : 192) : 0);

/** Who's suspended right now. */
export function suspendedIds(list: Suspension[] | undefined): Set<number> {
  return new Set((list ?? []).filter((s) => s.left > 0).map((s) => s.playerId));
}

/** A game his club played: one fewer to sit. */
export function serveGames(list: Suspension[] | undefined, inGame: (id: number) => boolean) {
  for (const s of list ?? []) if (s.left > 0 && inGame(s.playerId)) s.left--;
}
