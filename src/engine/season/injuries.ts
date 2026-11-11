/**
 * Injuries.
 *
 * Players get hurt during games and miss time — a few days for a tweak, months
 * for something serious. An injured player sits out every game until his return
 * day, so depth and your lineup choices start to matter. Injuries are rolled
 * deterministically from each game's seed, so a replayed season is identical.
 */
import { Rng } from "../sim/rng.ts";

export interface Injury {
  playerId: number;
  name: string;
  team: string;
  pos: string;
  type: string; // body part / nature, for flavor
  severity: string; // human label
  day: number; // season day it happened
  returnDay: number; // season day the player is available again
}

/** Chance each team suffers an injury in a given game (~0.4 per game total). */
const INJURY_CHANCE_PER_TEAM = 0.2;

const SEVERITIES = [
  { label: "day-to-day", min: 2, max: 6, weight: 46 },
  { label: "minor", min: 8, max: 16, weight: 29 },
  { label: "moderate", min: 20, max: 45, weight: 18 },
  { label: "major", min: 60, max: 130, weight: 7 },
];
const BODY = ["lower body", "upper body", "concussion", "illness", "undisclosed", "knee", "shoulder", "hand"];

export interface InjuryCandidate { id: number; name: string; team: string; pos: string }

/**
 * Roll for new injuries coming out of one game. `injured` is the set of players
 * already hurt (they can't be hurt again); returns any new injuries to record.
 */
export function rollGameInjuries(
  candidates: InjuryCandidate[],
  day: number,
  rng: Rng,
  injured: ReadonlySet<number>,
  risk: (team: string) => number = () => 1, // training load: injury-rate multiplier
): Injury[] {
  const byTeam = new Map<string, InjuryCandidate[]>();
  for (const c of candidates) (byTeam.get(c.team) ?? byTeam.set(c.team, []).get(c.team)!).push(c);

  const out: Injury[] = [];
  for (const [team, players] of byTeam) {
    if (!rng.chance(INJURY_CHANCE_PER_TEAM * risk(team))) continue;
    const healthy = players.filter((p) => !injured.has(p.id));
    if (!healthy.length) continue;
    const victim = healthy[rng.int(0, healthy.length - 1)];
    const sev = rng.weightedPick(SEVERITIES, (s) => s.weight);
    const duration = rng.int(sev.min, sev.max);
    out.push({
      playerId: victim.id,
      name: victim.name,
      team,
      pos: victim.pos,
      type: BODY[rng.int(0, BODY.length - 1)],
      severity: sev.label,
      day,
      returnDay: day + duration,
    });
  }
  return out;
}
