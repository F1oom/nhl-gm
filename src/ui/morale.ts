/**
 * Computes morale for your club from the live state: the lineup you've set
 * (custom or auto), who's in the minors, your deployment, the season's
 * standings and each player's contract. See engine/morale.ts for the model.
 */
import type { LeaguePlayer } from "../engine/roster.ts";
import { autoLineupFor } from "../engine/roster.ts";
import type { Lineup } from "../engine/types.ts";
import type { TeamRecord } from "../engine/season/types.ts";
import { splitRoster, type Assignment } from "../engine/minors.ts";
import { computeMorale, moraleRatingAdj, moodOf, type Morale, type RoleTier } from "../engine/morale.ts";
import { traitsOf, has, leadershipLift, DISRUPTION } from "../engine/personality.ts";
import { captainRespect, captaincyFactors, type Captaincy } from "../engine/chemistry.ts";
import { trainingMorale, type Intensity } from "../engine/training.ts";
import { DEFAULT_TACTICS, type Tactics } from "../engine/tactics.ts";

export interface MoraleContext {
  tri: string;
  players: LeaguePlayer[]; // the whole composed league
  assignments: Record<number, Assignment>;
  lineup?: Lineup; // your custom lineup, if any
  tactics?: Tactics;
  record?: TeamRecord | null; // this season's record so far
  captaincy?: Captaincy; // the letters
  stripped?: number | null; // a captain you took the C from this season
  shakeUp?: boolean; // the captaincy changed recently
  intensity?: Intensity; // training load
  grudges?: Record<number, string>; // a sour contract summer he holds against you (this season)
  press?: Record<number, { label: string; delta: number }[]>; // what you've said about him (or the team) to the media lately
  room?: Record<number, { label: string; delta: number }[]>; // the locker room: promises, distractions, a lost leader
}

/** Morale cost of a grudge (an arbitration hearing, being forced onto a qualifying offer). */
export const GRUDGE = 8;

const groupOf = (p: LeaguePlayer) => (p.pos === "G" ? "G" : p.pos === "D" ? "D" : "F");

/** The role a player's talent says he deserves, by rank within his position group. */
function expectedTier(group: "F" | "D" | "G", rank: number): RoleTier {
  if (group === "F") return rank < 6 ? 0 : rank < 9 ? 1 : rank < 12 ? 2 : 3;
  if (group === "D") return rank < 2 ? 0 : rank < 4 ? 1 : rank < 6 ? 2 : 3;
  return rank === 0 ? 0 : rank === 1 ? 2 : 3;
}

export function teamMorale(ctx: MoraleContext): Map<number, Morale> {
  const roster = ctx.players.filter((p) => p.team === ctx.tri);
  const { minors: minorList } = splitRoster(roster, ctx.assignments);
  const minors = new Set(minorList.map((p) => p.id));
  const onNhl = new Set(roster.filter((p) => !minors.has(p.id)).map((p) => p.id));
  const lineup = ctx.lineup ?? autoLineupFor(ctx.players, ctx.tri, minors);

  // the role you've given each player
  const actual = new Map<number, RoleTier>();
  const give = (id: number | null, t: RoleTier) => { if (id != null && onNhl.has(id) && !actual.has(id)) actual.set(id, t); };
  const lineTier: RoleTier[] = [0, 0, 1, 2];
  lineup.forwardLines.forEach((ln, i) => ln.forEach((id) => give(id, lineTier[i])));
  lineup.defensePairs.forEach((pr, i) => pr.forEach((id) => give(id, i as RoleTier)));
  give(lineup.starter, 0);
  give(lineup.backup, 2);

  // the role each deserves, ranked within position across the whole organisation
  const expected = new Map<number, RoleTier>();
  for (const g of ["F", "D", "G"] as const) {
    roster.filter((p) => groupOf(p) === g).sort((a, b) => b.overall - a.overall)
      .forEach((p, i) => expected.set(p.id, expectedTier(g, i)));
  }

  const rec = ctx.record;
  const ptsPct = rec && rec.gp >= 10 ? rec.pts / (2 * rec.gp) : null;
  const deployment = (ctx.tactics ?? DEFAULT_TACTICS).deployment;

  const out = new Map<number, Morale>();
  for (const p of roster) {
    out.set(p.id, computeMorale({
      overall: p.overall,
      age: p.age ?? 27,
      capHit: p.contract && p.contract.yearsRemaining > 0 ? Math.max(p.contract.capHit, p.contract.extension?.capHit ?? 0) : 0, // (a raise he's signed for settles him now)
      entryLevel: !!p.contract?.entryLevel,
      expected: expected.get(p.id) ?? 3,
      actual: minors.has(p.id) ? 4 : (actual.get(p.id) ?? 3),
      teamPtsPct: ptsPct,
      deployment,
      traits: traitsOf(p),
    }));
  }

  // the room: leaders on the NHL roster lift everyone else; an unhappy volatile player drags them down
  const nhl = roster.filter((p) => onNhl.has(p.id));
  const leaders = nhl.filter((p) => has(traitsOf(p), "leader"));
  const disruptors = nhl.filter((p) => has(traitsOf(p), "volatile") && (out.get(p.id)?.score ?? 60) < 50).slice(0, 2);
  const cap = ctx.captaincy;
  const captain = cap?.captain != null ? roster.find((p) => p.id === cap.captain) : undefined;
  const capScore = captain ? captainRespect(captain, roster).score : null;
  const capName = captain ? captain.name.split(" ").slice(-1)[0] : "";
  for (const p of roster) {
    const mo = out.get(p.id)!;
    const extra = cap ? captaincyFactors(p, cap, capScore, capName, { stripped: ctx.stripped, shakeUp: ctx.shakeUp, captainIsLeader: !!captain && has(traitsOf(captain), "leader") }) : [];
    const tm = ctx.intensity ? trainingMorale(ctx.intensity, p.age ?? 27) : null;
    if (tm) extra.push(tm);
    const grudge = ctx.grudges?.[p.id];
    if (grudge) extra.push({ label: grudge, delta: -GRUDGE });
    for (const f of ctx.press?.[p.id] ?? []) extra.push(f);
    for (const f of ctx.room?.[p.id] ?? []) extra.push(f);
    const others = leaders.filter((l) => l.id !== p.id).length;
    if (others) extra.push({ label: `Leadership in the room (${leaders.filter((l) => l.id !== p.id).map((l) => l.name.split(" ").pop()).join(", ")})`, delta: leadershipLift(others) });
    for (const d of disruptors) if (d.id !== p.id) extra.push({ label: `${d.name} is unsettling the room`, delta: -DISRUPTION });
    if (!extra.length) continue;
    const factors = [...mo.factors, ...extra];
    const score = Math.max(0, Math.min(100, mo.score + extra.reduce((s, f) => s + f.delta, 0)));
    out.set(p.id, { score, mood: moodOf(score), factors });
  }
  return out;
}

/** Morale as on-ice rating adjustments, for the sim. */
export function moraleAdjustments(m: Map<number, Morale>): Map<number, number> {
  const adj = new Map<number, number>();
  for (const [id, mo] of m) { const a = moraleRatingAdj(mo.score); if (a) adj.set(id, a); }
  return adj;
}
