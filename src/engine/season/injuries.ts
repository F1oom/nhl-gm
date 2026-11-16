/**
 * Injuries.
 *
 * Players get hurt during games and miss time — a few days for a tweak, months
 * for something serious. An injured player sits out every game until his return
 * day, so depth and your lineup choices start to matter. Injuries are rolled
 * deterministically from each game's seed, so a replayed season is identical.
 */
import { Rng } from "../sim/rng.ts";
import { pickInjury, medicalOf, estimateRange, type InjuryType, type Medical } from "../medical.ts";

export interface Injury {
  playerId: number;
  name: string;
  team: string;
  pos: string;
  type: string; // what's hurt
  severity: string; // human label
  day: number; // season day it happened
  returnDay: number; // season day the player is available again (the truth, which the club doesn't know)
  est?: [number, number]; // the club's estimate of days out, from the day it happened
  setbackDay?: number; // a setback: the day it's discovered (when he'd otherwise have been back)
  aggravated?: boolean; // re-injured playing hurt
}

/** Chance each team suffers an injury in a given game: about 25 a club a season, as in the NHL. */
const INJURY_CHANCE_PER_TEAM = 0.3;

export interface InjuryCandidate { id: number; name: string; team: string; pos: string; toi?: number; hits?: number /* hits he took (big ones twice) */ }
export interface InjuryOptions {
  risk?: (team: string) => number; // training load: injury-rate multiplier
  weight?: (c: InjuryCandidate) => number; // who's likeliest to be hurt (minutes, age, durability)
  medical?: (team: string) => Medical | undefined; // the club's medical staff
  prior?: (id: number) => string[]; // what he's hurt already this season
}

const severityOf = (days: number, seasonEnding?: boolean) => (seasonEnding ? "season-ending" : days <= 7 ? "day-to-day" : days <= 16 ? "minor" : days <= 45 ? "moderate" : "major");

/** One new injury: the type, the true recovery (the trainer's skill shortens it), a setback maybe, and the club's estimate. */
export function makeInjury(c: InjuryCandidate, day: number, rng: Rng, med: Medical | undefined, prior: string[], forced?: InjuryType, scale = 1): Injury {
  const t = forced ?? pickInjury(c.pos, prior, rng);
  const m = med ?? medicalOf(60, 60);
  const base = Math.max(1, Math.round(rng.int(t.min, t.max) * m.recovery * scale));
  const setback = rng.chance(m.setback * t.recur) ? Math.round(base * (0.2 + rng.next() * 0.3)) : 0;
  return {
    playerId: c.id, name: c.name, team: c.team, pos: c.pos, type: t.label, severity: severityOf(base, t.seasonEnding),
    day, returnDay: day + base + setback, est: estimateRange(base, m.spread, rng), ...(setback ? { setbackDay: day + base } : {}),
  };
}

/**
 * Roll for new injuries coming out of one game. `injured` is the set of players
 * already hurt (they can't be hurt again); returns any new injuries to record.
 */
export function rollGameInjuries(candidates: InjuryCandidate[], day: number, rng: Rng, injured: ReadonlySet<number>, opts: InjuryOptions = {}): Injury[] {
  const byTeam = new Map<string, InjuryCandidate[]>();
  for (const c of candidates) (byTeam.get(c.team) ?? byTeam.set(c.team, []).get(c.team)!).push(c);

  const out: Injury[] = [];
  for (const [team, players] of byTeam) {
    const med = opts.medical?.(team);
    if (!rng.chance(INJURY_CHANCE_PER_TEAM * (opts.risk?.(team) ?? 1) * (med?.rate ?? 1))) continue;
    const healthy = players.filter((p) => !injured.has(p.id));
    if (!healthy.length) continue;
    const victim = opts.weight ? rng.weightedPick(healthy, opts.weight) : healthy[rng.int(0, healthy.length - 1)];
    out.push(makeInjury(victim, day, rng, med, opts.prior?.(victim.id) ?? []));
  }
  return out;
}
