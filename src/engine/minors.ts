/**
 * The minor-league affiliate. Every team carries an NHL roster of at most 23
 * (players on injured reserve don't count toward it, until they're back);
 * everyone else under contract plays in the minors. The coach fills open NHL
 * spots automatically (best players, by position), and the GM can pin any
 * player up or down.
 *
 * Why it matters:
 *  - Only the NHL roster dresses. When injuries pile up, a team makes an
 *    emergency call-up of its best healthy minor-leaguer.
 *  - Buried cap relief: a player in the minors only counts against the cap for
 *    the part of his salary above BURIED_ALLOWANCE (the real NHL rule).
 *  - Development: young players get big minutes in the minors; young players
 *    stuck as NHL healthy scratches develop more slowly.
 */
import type { LeaguePlayer } from "./roster.ts";
import type { Lineup } from "./types.ts";

export const NHL_ROSTER_MAX = 23;
/** Contracts a team may carry (NHL + minors + signed prospects back in junior): the NHL's 50-contract limit. The surplus is cut at camp. */
export const CONTRACT_LIMIT = 50;
export const BURIED_ALLOWANCE = 1_150_000;

export type Assignment = "NHL" | "AHL";

const QUOTA = { F: 14, D: 7, G: 2 } as const;
type Group = keyof typeof QUOTA;
const groupOf = (p: LeaguePlayer): Group => (p.pos === "G" ? "G" : p.pos === "D" ? "D" : "F");

/** The club with everybody healthy: who a newcomer has to beat (a call-up filling in for a month isn't the bar). */
export const fullStrength = (players: LeaguePlayer[]) => players.map((p) => (onReserve(p) ? { ...p, injury: undefined, ltirRelief: undefined } : p));

export interface RosterSplit { nhl: LeaguePlayer[]; minors: LeaguePlayer[] } // nhl: the active roster and anyone on injured reserve

/** On injured reserve (IR or LTIR): still with the club, but he doesn't take one of the 23 spots. */
export const onReserve = (p: Pick<LeaguePlayer, "injury" | "ltirRelief">) => p.injury != null || p.ltirRelief != null;
/** How many of an NHL roster count toward the limit. */
export const activeCount = (nhl: LeaguePlayer[]) => nhl.reduce((n, p) => n + (onReserve(p) ? 0 : 1), 0);

/**
 * Split one team's players into NHL roster and minors. Pinned assignments are
 * honoured; everyone else is placed best-first into the remaining spots
 * (14 F / 7 D / 2 G, then best available).
 */
export function splitRoster(players: LeaguePlayer[], pinned: Record<number, Assignment> = {}): RosterSplit {
  const nhl: LeaguePlayer[] = [];
  const minors: LeaguePlayer[] = [];
  const free: LeaguePlayer[] = [];
  for (const p of players) {
    const a = pinned[p.id] ?? (p.startsInMinors ? "AHL" : undefined); // real assignment until someone moves him
    if (a === "NHL") nhl.push(p);
    else if (a === "AHL") minors.push(p);
    else if (onReserve(p)) nhl.push(p); // on injured reserve: with the club, taking nobody's spot
    else free.push(p);
  }
  free.sort((a, b) => b.overall - a.overall);

  const left: Record<Group, number> = { ...QUOTA };
  let active = 0; // of the 23
  for (const p of nhl) if (!onReserve(p)) { left[groupOf(p)]--; active++; }
  const goalies = () => nhl.filter((p) => p.pos === "G" && !onReserve(p)).length;
  const placed = new Set<number>();
  for (const p of free) {
    if (active >= NHL_ROSTER_MAX) break;
    const g = groupOf(p);
    if (left[g] > 0) { nhl.push(p); active++; left[g]--; placed.add(p.id); }
  }
  for (const p of free) {
    if (active >= NHL_ROSTER_MAX) break;
    if (placed.has(p.id)) continue;
    if (groupOf(p) === "G" && goalies() >= 3) continue; // no 4th goalie
    nhl.push(p); active++; placed.add(p.id);
  }
  for (const p of free) if (!placed.has(p.id)) minors.push(p);
  // every club dresses two goalies: one sent down only by an old assignment flag (not by you) comes up,
  // and the weakest unpinned skater makes room
  while (goalies() < 2) {
    const g = minors.filter((p) => p.pos === "G" && !onReserve(p) && pinned[p.id] !== "AHL").sort((a, b) => b.overall - a.overall)[0];
    if (!g) break;
    minors.splice(minors.indexOf(g), 1);
    nhl.push(g);
    if (activeCount(nhl) > NHL_ROSTER_MAX) {
      const out = nhl.filter((p) => p.pos !== "G" && !onReserve(p) && pinned[p.id] !== "NHL").sort((a, b) => a.overall - b.overall)[0];
      if (out) { nhl.splice(nhl.indexOf(out), 1); minors.push(out); }
    }
  }
  return { nhl, minors };
}

/**
 * How an AI club manages its own call-ups: young, high-upside players who'd
 * only be healthy scratches in the NHL go down to play big minutes instead
 * (the next-best minor-leaguer takes the spot).
 */
export function aiAssignments(roster: LeaguePlayer[]): Record<number, Assignment> {
  const base = splitRoster(roster);
  const dressed = dressedSet(base.nhl);
  const pins: Record<number, Assignment> = {};
  for (const p of base.nhl) {
    if (dressed.has(p.id) || p.pos === "G") continue;
    if ((p.age ?? 27) <= 21 && (p.potential ?? p.overall) - p.overall >= 4) pins[p.id] = "AHL";
  }
  return pins;
}

/** Ids of every player currently in the minors, league-wide. Your pins apply to `pinTeam`; AI clubs manage their own. */
export function minorsSet(players: LeaguePlayer[], pinned: Record<number, Assignment>, pinTeam: string | null): Set<number> {
  const byTeam = new Map<string, LeaguePlayer[]>();
  for (const p of players) {
    if (!p.team || p.team === "FA") continue;
    let arr = byTeam.get(p.team);
    if (!arr) byTeam.set(p.team, (arr = []));
    arr.push(p);
  }
  const out = new Set<number>();
  for (const [tri, roster] of byTeam) {
    for (const p of splitRoster(roster, tri === pinTeam ? pinned : aiAssignments(roster)).minors) out.add(p.id);
  }
  return out;
}

/** What a contract counts against the cap, given where the player is. */
export function capCharge(capHit: number, inMinors: boolean): number {
  return inMinors ? Math.max(0, capHit - BURIED_ALLOWANCE) : capHit;
}

/**
 * A team's cap total with buried relief applied (dead cap not included).
 * Players who opened the season on long-term injured reserve don't count
 * (LTIR relief), as in the NHL.
 */
export function teamCapCharge(roster: LeaguePlayer[], minors: ReadonlySet<number>): number {
  return roster.reduce((s, p) => s + (p.ltirRelief != null ? Math.max(0, (p.contract?.capHit ?? 0) - p.ltirRelief) : onLtir(p) ? 0 : capCharge(p.contract?.capHit ?? 0, minors.has(p.id))), 0);
}

/** On long-term injured reserve this season: his cap hit is relieved. */
export const onLtir = (p: Pick<LeaguePlayer, "injury">) => p.injury === "LTIR" || p.injury === "OUT";

/**
 * Who dresses on a typical night: top 12 F, 6 D and the starting goalie of the
 * NHL roster. Young players outside this group are healthy scratches.
 */
export function dressedSet(nhl: LeaguePlayer[]): Set<number> {
  const by = (g: Group, n: number) => nhl.filter((p) => groupOf(p) === g).sort((a, b) => b.overall - a.overall).slice(0, n);
  return new Set([...by("F", 12), ...by("D", 6), ...by("G", 1)].map((p) => p.id));
}

/** Everyone a lineup dresses: its lines, pairs and goalies, and anyone who's only on a special unit. */
export function dressedIn(l: Lineup): Set<number> {
  return new Set([...l.forwardLines.flat(), ...l.defensePairs.flat(), l.starter, l.backup, ...(l.powerPlay1 ?? []), ...(l.powerPlay2 ?? []), ...(l.penaltyKill1 ?? []), ...(l.penaltyKill2 ?? [])].filter((id): id is number => id != null));
}

/**
 * Playing-time effect on a young player's development for the year, added to
 * the age-curve delta: +1 for a 21-or-under getting big minutes in the minors,
 * −1 for a 23-or-under scratched in the NHL press box.
 */
export function playingTimeDev(age: number, where: "dressed" | "scratch" | "minors", baseDelta: number, room: number): number {
  if (where === "minors" && age <= 21 && room > baseDelta) return 1;
  if (where === "scratch" && age <= 23 && baseDelta > 0) return -1;
  return 0;
}
