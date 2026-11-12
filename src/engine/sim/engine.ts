/**
 * The match engine.
 *
 * Model: a possession-based discrete-event simulation (the Football Manager
 * approach — abstract, attribute-driven, fast — rather than full physics).
 * Play advances one possession at a time; each resolves to a shot, turnover,
 * or drawn penalty using the on-ice units' aggregate ratings. Line changes,
 * special teams, penalties, overtime and shootouts are all modeled.
 *
 * Every meaningful moment is pushed to an event stream, which is reduced into
 * the box score and (later) replayed by the 2D rink viewer.
 *
 * Tuning constants live in CONFIG, calibrated with scripts/balance.ts over
 * full 84-game seasons against recent NHL norms: ~3.0 goals and ~29 shots per
 * team, .900 league save %, ~10% shooting, ~1.65 assists per goal, ~3 power
 * plays at ~21%, a 115–125 point scoring leader, a handful of 100-point and
 * 50-goal players, and goalie save % from ~.870 to ~.923.
 */
import type { Lineup, PlayerId, TeamId, Position, SkaterAttributes, GoalieAttributes, Handedness } from "../types.ts";
import { skaterOffense, skaterDefense, goalieQuality } from "../playerPower.ts";
import { Rng } from "./rng.ts";
import {
  DEFAULT_TACTICS, STYLE_EFFECT, FORECHECK_EFFECT, DEPLOYMENT_SHIFTS, PULL_SECONDS, starterFatigue, skaterFatigue,
  type Tactics, type Style,
  type GamePlan,
} from "../tactics.ts";
import type { GameEvent, SimResult, TeamBox, SkaterLine, GoalieLine, Zone, Strength } from "./events.ts";

// ---------------------------------------------------------------------------
// Inputs
// ---------------------------------------------------------------------------

export interface SimRosterPlayer {
  id: PlayerId;
  name: string;
  pos: Position;
  shoots?: Handedness;
  skater?: SkaterAttributes;
  goalie?: GoalieAttributes;
}

export interface SimTeam {
  id: TeamId;
  name: string;
  lineup: Lineup;
  players: Map<PlayerId, Agg>;
  skaterPool: PlayerId[]; // NHL-roster skaters, best-first (fallback filling)
  reserves: PlayerId[]; // minor-leaguers, best-first — emergency call-ups when short
  goalieOrder: PlayerId[]; // NHL goalies best-first, then minor-league goalies
  tactics: Tactics;
  /** Quality penalty to the lineup's starter from their workload (see tactics). */
  starterFatigue: { id: PlayerId | null; penalty: number };
  /** Coaching on special teams: share of the PP bonus added on the power play / denied on the kill. */
  specialTeams?: number;
  /** Training load: multiplier on the team's injury rate. */
  injuryRisk?: number;
  /** Game plans by opponent (your club): style/forecheck overrides and line matching. */
  plans?: Record<TeamId, GamePlan>;
  /** AI clubs counter-plan against each opponent's roster. */
  smartPlans?: boolean;
  /** Familiarity with each system, "style/forecheck" -> 0..100 (your club). */
  familiarity?: Record<string, number>;
  // --- set per game by teamForGame (gamePlan.ts) ---
  /** Line matching tonight: which of our line / pair goes out against their top line, and whether we have the last change. */
  shadow?: { fwd: number | null; def: number | null; lastChange: boolean };
  /** How well tonight's forecheck and trap suit this opponent, -1..1 (see gamePlan.ts). */
  edge?: { forecheck: number; trap: number };
  /** Rating points lost to running a system the players don't know yet (0 or negative). */
  systemAdj?: number;
}

/** Precomputed per-player aggregates the engine consumes. */
export type SimAgg = Agg;
interface Agg {
  id: PlayerId;
  name: string;
  pos: Position;
  isGoalie: boolean;
  offense: number;
  defense: number;
  shooting: number;
  finishing: number;
  passing: number;
  offensiveIQ: number;
  faceoffs: number;
  discipline: number;
  shotBlocking: number;
  goalie: number; // quality (0 for skaters)
  stamina: number;
  skating: number; // speed, acceleration and agility
  puckHandling: number;
}

export function makeSimTeam(
  id: TeamId, name: string, roster: SimRosterPlayer[], lineup: Lineup, tactics: Tactics = DEFAULT_TACTICS,
  reserveIds: ReadonlySet<PlayerId> = new Set(),
  ratingAdj?: ReadonlyMap<PlayerId, number>, // e.g. morale: rating points added/lost on the ice
): SimTeam {
  const players = new Map<PlayerId, Agg>();
  for (const p of roster) {
    const s = p.skater;
    const g = p.goalie;
    const adj = ratingAdj?.get(p.id) ?? 0;
    players.set(p.id, {
      id: p.id,
      name: p.name,
      pos: p.pos,
      isGoalie: p.pos === "G",
      offense: s ? skaterOffense(s) + adj : 0,
      defense: s ? skaterDefense(s) + adj : 0,
      shooting: s?.shooting ?? 0,
      finishing: s?.finishing ?? 0,
      passing: s?.passing ?? 0,
      offensiveIQ: s?.offensiveIQ ?? 0,
      faceoffs: s?.faceoffs ?? 40,
      discipline: s?.discipline ?? 70,
      shotBlocking: s?.shotBlocking ?? 50,
      goalie: g ? goalieQuality(g) + adj : 0,
      stamina: (s?.stamina ?? g?.stamina) ?? 70,
      skating: s ? (s.speed + s.acceleration + s.agility) / 3 : 0,
      puckHandling: s?.puckHandling ?? 0,
    });
  }
  const bestFirst = [...players.values()]
    .filter((p) => !p.isGoalie)
    .sort((a, b) => b.offense + b.defense - (a.offense + a.defense))
    .map((p) => p.id);
  const skaterPool = bestFirst.filter((id) => !reserveIds.has(id));
  const reserves = [...players.keys()].filter((pid) => reserveIds.has(pid))
    .sort((a, b) => { const A = players.get(a)!, B = players.get(b)!; return (B.offense + B.defense + B.goalie * 2) - (A.offense + A.defense + A.goalie * 2); });
  const starter = lineup.starter != null ? players.get(lineup.starter) : undefined;
  return {
    id, name, lineup, players, skaterPool, reserves, tactics,
    goalieOrder: [...players.values()].filter((p) => p.isGoalie)
      .sort((a, b) => (Number(reserveIds.has(a.id)) - Number(reserveIds.has(b.id))) || b.goalie - a.goalie)
      .map((p) => p.id),
    starterFatigue: { id: starter?.id ?? null, penalty: starter ? starterFatigue(tactics.goalieWorkload, starter.stamina) : 0 },
  };
}

// ---------------------------------------------------------------------------
// Tuning
// ---------------------------------------------------------------------------

const CONFIG = {
  periodLength: 1200, // seconds (20 min)
  otLength: 300,
  fwdShift: 45,
  defShift: 52,
  possMin: 8,
  possMax: 28,
  shotAttemptBase: 0.515,
  shotAttemptPerDiff: 0.003,
  blockBase: 0.2,
  missBase: 0.26,
  goalBase: 0.0665, // shooting % on net for an average shooter vs an average goalie
  shooterSkill: 1 / 380, // per point of finishing above/below SHOOTER_AVG
  goalieSkill: 1 / 850, // per point of goalie quality above/below GOALIE_AVG
  goalPerDiff: 1 / 1500,
  penaltyBase: 0.028,
  ppGoalBonus: 0.102,
  pkGoalPenalty: 0.015,
  // Who gets the puck: star shooters/playmakers get a disproportionate share
  // (exponents > 1 concentrate scoring at the top, like the real league).
  shooterExp: 2.3,
  passerExp: 3.3,
  assist1: 0.92, // share of goals with at least one assist
  // Pulled goalie: the extra attacker adds push; the empty net is a big target.
  extraAttackerOffense: 4,
  extraAttackerAttempt: 0.12,
  emptyNetAttempt: 0.12,
  emptyNetMiss: 0.2,
  emptyNetGoal: 0.88,
  assist2: 0.78, // of those, share with a second
};
/** How much a matchup edge of ±1 is worth (see gamePlan.ts for the edges themselves). */
const MATCHUP = { forecheckAttempt: 0.025, forecheckDefense: 1.2, trapAttempt: 0.006, trapDefense: 0.5 };
const SHOOTER_AVG = 78;
const GOALIE_AVG = 80;

type Side = "home" | "away";
interface Dressed {
  fwd: (PlayerId | null)[][]; // forward lines with tonight's substitutes in place
  def: (PlayerId | null)[][];
  sub: Map<PlayerId, PlayerId>; // injured lineup player → who dresses in his spot
  pool: PlayerId[]; // everyone dressed tonight, best-first
}
interface Penalty { offender: PlayerId; expiresAt: number; minutes: number }

interface Stat {
  g: number; a: number; sh: number; hits: number; blocks: number; pim: number; pm: number; toi: number;
}
interface GStat { sa: number; sv: number; ga: number; toi: number }

// ---------------------------------------------------------------------------
// Simulation
// ---------------------------------------------------------------------------

/**
 * How a tied game is settled. The default is the NHL regular season: five
 * minutes of 3-on-3, then a three-round shootout. The playoffs play 20-minute
 * 5-on-5 periods until someone scores; international tournaments mix and match
 * (longer 3-on-3 overtimes, five-round shootouts, unlimited 3-on-3 for gold).
 */
export interface OvertimeRules { length: number; skaters: 3 | 5; untilGoal: boolean; shootoutRounds: number }
export const REGULAR_SEASON_OT: OvertimeRules = { length: 300, skaters: 3, untilGoal: false, shootoutRounds: 3 };
export const PLAYOFF_OT: OvertimeRules = { length: 1200, skaters: 5, untilGoal: true, shootoutRounds: 0 };

/** `intensity` > 1 makes a game chippier (a rivalry): more penalties, more of them roughing. */
export function simulateGame(home: SimTeam, away: SimTeam, seed = 1, injured?: ReadonlySet<PlayerId>, intensity = 1, ot: OvertimeRules = REGULAR_SEASON_OT): SimResult {
  return new GameSim(home, away, seed, injured, intensity, ot).run();
}

/**
 * A game you coach as it happens: it advances a little at a time (staying just
 * ahead of what you're watching) and takes your decisions between possessions.
 * Played straight through, it's the same game `simulateGame` would produce.
 */
export function startGame(home: SimTeam, away: SimTeam, seed = 1, injured?: ReadonlySet<PlayerId>, intensity = 1, ot: OvertimeRules = REGULAR_SEASON_OT): GameSim {
  return new GameSim(home, away, seed, injured, intensity, ot);
}

export type { GameSim };
export type CoachSide = "home" | "away";
/** How long a timeout's rest and rallying lasts, in game seconds, and what it's worth. */
const TIMEOUT = { seconds: 150, boost: 1.5 };

class GameSim {
  private rng: Rng;
  private clock = 0;
  private period = 1;
  private score = { home: 0, away: 0 };
  private periodScores: { home: number; away: number }[] = [];
  private events: GameEvent[] = [];
  private penalties: Record<Side, Penalty[]> = { home: [], away: [] };
  private stat: Record<Side, Map<PlayerId, Stat>> = { home: new Map(), away: new Map() };
  private gstat: Record<Side, Map<PlayerId, GStat>> = { home: new Map(), away: new Map() };
  private rot: Record<Side, { fwd: number; def: number; nextFwd: number; nextDef: number; lastUnit: string; shifts: number }> = {
    home: { fwd: 0, def: 0, nextFwd: CONFIG.fwdShift, nextDef: CONFIG.defShift, lastUnit: "", shifts: 0 },
    away: { fwd: 0, def: 0, nextFwd: CONFIG.fwdShift, nextDef: CONFIG.defShift, lastUnit: "", shifts: 0 },
  };
  private pulled: Record<Side, boolean> = { home: false, away: false }; // goalie on the bench for an extra attacker
  private pGoals: Record<Side, number> = { home: 0, away: 0 }; // power-play goals
  private manualPull: Record<Side, boolean | null> = { home: null, away: null }; // the coach's call on the goalie (null = by the tactics)
  private timeoutUntil: Record<Side, number> = { home: -1, away: -1 };
  private timeoutUsed: Record<Side, boolean> = { home: false, away: false };
  private flow: Generator<void, SimResult, void> | null = null;
  private atBreak = false; // just after a period ended, before the next faceoff
  private holdBreaks = false; // live games wait at each intermission for the coaches
  private final: SimResult | null = null;
  private ppCount: Record<Side, number> = { home: 0, away: 0 };

  private injured: ReadonlySet<PlayerId>;
  constructor(private home: SimTeam, private away: SimTeam, seed: number, injured?: ReadonlySet<PlayerId>, private intensity = 1, private ot: OvertimeRules = REGULAR_SEASON_OT) {
    this.rng = new Rng(seed);
    this.seed = seed;
    this.injured = injured ?? new Set();
    for (const side of ["home", "away"] as Side[]) {
      const dep = DEPLOYMENT_SHIFTS[this.team(side).tactics.deployment];
      this.rot[side].nextFwd = CONFIG.fwdShift * dep.fwd[0];
      this.rot[side].nextDef = CONFIG.defShift * dep.def[0];
      this.dressed[side] = this.dressLineup(this.team(side));
    }
  }
  private seed: number;
  private dressed = {} as Record<Side, Dressed>;

  /**
   * Tonight's dressed lineup: every empty or injured line slot is filled by a
   * healthy extra of the same position from the NHL roster, then by an
   * emergency call-up from the minors, then by anyone healthy.
   */
  private dressLineup(t: SimTeam): Dressed {
    const healthy = (id: PlayerId | null): id is PlayerId => id != null && !this.injured.has(id) && !!t.players.get(id) && !t.players.get(id)!.isGoalie;
    const used = new Set<PlayerId>([...t.lineup.forwardLines.flat(), ...t.lineup.defensePairs.flat()].filter(healthy));
    const sub = new Map<PlayerId, PlayerId>();
    const bench = [...t.skaterPool, ...t.reserves];
    const pick = (wantD: boolean): PlayerId | null => {
      const ok = (id: PlayerId) => !used.has(id) && !this.injured.has(id) && !t.players.get(id)!.isGoalie;
      const id = bench.find((x) => ok(x) && (t.players.get(x)!.pos === "D") === wantD) ?? bench.find(ok) ?? null;
      if (id != null) used.add(id);
      return id;
    };
    const resolve = (id: PlayerId | null, wantD: boolean): PlayerId | null => {
      if (healthy(id)) return id;
      const r = pick(wantD);
      if (id != null && r != null) sub.set(id, r);
      return r;
    };
    const fwd = t.lineup.forwardLines.map((ln) => ln.map((id) => resolve(id, false)));
    const def = t.lineup.defensePairs.map((pr) => pr.map((id) => resolve(id, true)));
    const pool = bench.filter((id) => used.has(id));
    return { fwd, def, sub, pool };
  }

  private team(side: Side) { return side === "home" ? this.home : this.away; }
  private other(side: Side): Side { return side === "home" ? "away" : "home"; }

  private statOf(side: Side, id: PlayerId): Stat {
    let s = this.stat[side].get(id);
    if (!s) { s = { g: 0, a: 0, sh: 0, hits: 0, blocks: 0, pim: 0, pm: 0, toi: 0 }; this.stat[side].set(id, s); }
    return s;
  }
  private gstatOf(side: Side, id: PlayerId): GStat {
    let s = this.gstat[side].get(id);
    if (!s) { s = { sa: 0, sv: 0, ga: 0, toi: 0 }; this.gstat[side].set(id, s); }
    return s;
  }

  // --- strength / on-ice selection ---------------------------------------

  private activePenalties(side: Side): Penalty[] {
    return this.penalties[side].filter((p) => p.expiresAt > this.clock);
  }
  /** Seconds since the oldest active penalty on `penalizedSide` began. */
  private specialTeamsElapsed(penalizedSide: Side): number {
    const active = this.activePenalties(penalizedSide);
    if (!active.length) return 0;
    const start = Math.min(...active.map((p) => p.expiresAt - p.minutes * 60));
    return this.clock - start;
  }
  /** Skaters a side is allowed by penalties alone. */
  private baseCount(side: Side): number {
    return Math.max(3, 5 - this.activePenalties(side).length);
  }
  /** Skaters on the ice, counting an extra attacker when the goalie is pulled. */
  private skaterCount(side: Side): number {
    return this.baseCount(side) + (this.pulled[side] ? 1 : 0);
  }

  /** Late in the 3rd, a team down one or two pulls its goalie (per its tactics). */
  private updatePull() {
    for (const side of ["home", "away"] as Side[]) {
      const deficit = this.score[this.other(side)] - this.score[side];
      const left = 3 * CONFIG.periodLength - this.clock;
      const when = PULL_SECONDS[this.team(side).tactics.goaliePull ?? "normal"];
      const notShort = this.baseCount(side) >= this.baseCount(this.other(side)); // not while shorthanded
      const call = this.manualPull[side];
      this.pulled[side] = call !== null ? call && notShort && this.period <= 4 : this.period === 3 && (deficit === 1 || deficit === 2)
        && left <= when[deficit as 1 | 2]
        && notShort;
    }
  }

  private goalieOf(side: Side): Agg {
    const t = this.team(side);
    const gid = t.lineup.starter;
    // Prefer the named starter, then any goalie; as an emergency fallback (a team
    // with no goalie at all), press the least-skilled skater into net so the sim
    // never crashes — composition should keep this from happening.
    const goalies = t.goalieOrder.map((id) => t.players.get(id)!); // NHL roster first, then call-ups
    const g = (gid && !this.injured.has(gid) && t.players.get(gid))
      || goalies.find((p) => !this.injured.has(p.id))
      || goalies[0] // every goalie hurt — dress one anyway
      || [...t.players.values()].sort((a, b) => (a.offense + a.defense) - (b.offense + b.defense))[0];
    return g as Agg;
  }

  /** Resolve the current on-ice skaters for a side given strength + rotation. */
  private onIce(side: Side, myCount: number, oppCount: number): Agg[] {
    const t = this.team(side);
    const dr = this.dressed[side];
    const get = (id: PlayerId | null) => {
      if (id == null) return undefined;
      const real = this.injured.has(id) ? dr.sub.get(id) : id; // injured → tonight's substitute
      return real != null && !this.injured.has(real) ? t.players.get(real) : undefined;
    };
    let ids: (PlayerId | null)[];

    if (this.period >= 4 && this.ot.skaters === 3) {
      // 3-on-3 overtime: top offensive skaters
      ids = t.lineup.powerPlay1.slice(0, 3);
    } else if (myCount > oppCount) {
      // power play: PP1 takes the first ~70 seconds, then PP2 comes over the boards
      const second = this.specialTeamsElapsed(this.other(side)) >= 80 && t.lineup.powerPlay2?.length;
      ids = (second ? t.lineup.powerPlay2! : t.lineup.powerPlay1).slice(0, myCount);
    } else if (myCount < oppCount && this.baseCount(side) < this.baseCount(this.other(side))) {
      // penalty kill: PK1 kills the first minute, PK2 the second
      const second = this.specialTeamsElapsed(side) >= 60 && t.lineup.penaltyKill2?.length;
      ids = (second ? t.lineup.penaltyKill2! : t.lineup.penaltyKill1).slice(0, myCount);
    } else if (myCount < 5) {
      ids = t.lineup.penaltyKill1.slice(0, myCount); // 4-on-4
    } else if (myCount < oppCount) {
      // facing an extra attacker (their goalie is pulled): keep rolling the lines
      ids = [...dr.fwd[this.rot[side].fwd], ...dr.def[this.rot[side].def]];
    } else {
      const m = this.matchup(side);
      ids = [...dr.fwd[m.fwd], ...dr.def[m.def]];
    }

    const chosen: Agg[] = [];
    const used = new Set<PlayerId>();
    for (const id of ids) {
      const a = get(id);
      if (a && !a.isGoalie && !used.has(a.id)) { chosen.push(a); used.add(a.id); }
    }
    // fill to required count from the skater pool (handles nulls / short rosters / injuries),
    // then emergency call-ups from the minors
    for (const id of [...dr.pool, ...t.skaterPool, ...t.reserves]) {
      if (chosen.length >= myCount) break;
      const a = t.players.get(id)!;
      if (!a.isGoalie && !used.has(id) && !this.injured.has(id)) { chosen.push(a); used.add(id); }
    }
    // last resort: if injuries left us short, dress anyone healthy-or-not so play continues
    if (chosen.length < myCount) {
      for (const id of t.skaterPool) {
        if (chosen.length >= myCount) break;
        if (!used.has(id)) { chosen.push(t.players.get(id)!); used.add(id); }
      }
    }
    return chosen.slice(0, myCount);
  }

  /**
   * Line matching at even strength. Forwards: our lines follow theirs, offset
   * so the shadow line goes out with their top line (every line still plays a
   * turn each cycle). The shutdown pair jumps on whenever their top line does,
   * on top of its own turns, so it logs heavy minutes. The home side has the
   * last change and always gets the matchup; on the road it only works on
   * every other shift.
   */
  private matchup(side: Side): { fwd: number; def: number } {
    const r = this.rot[side];
    const sh = this.team(side).shadow;
    if (!sh) return { fwd: r.fwd, def: r.def };
    const opp = this.rot[this.other(side)];
    if (!sh.lastChange && opp.shifts % 2 === 1) return { fwd: r.fwd, def: r.def };
    return {
      fwd: sh.fwd != null ? (opp.fwd + sh.fwd) % 4 : r.fwd,
      def: sh.def != null && opp.fwd === 0 ? sh.def : r.def,
    };
  }

  /** Rating lost to tiredness: ice time so far vs. the player's stamina. */
  private fatigue(side: Side, p: Agg): number {
    const toi = this.stat[side].get(p.id)?.toi ?? 0;
    return skaterFatigue(toi, p.stamina, FORECHECK_EFFECT[this.team(side).tactics.forecheck].fatigue);
  }
  private unitOffense(side: Side, sk: Agg[]): number {
    let num = 0, den = 0;
    for (const p of sk) { const w = p.pos === "D" ? 0.6 : 1; num += (p.offense - this.fatigue(side, p)) * w; den += w; }
    return (den ? num / den : 50) + (this.team(side).systemAdj ?? 0) + this.rally(side);
  }
  private unitDefense(side: Side, sk: Agg[]): number {
    let num = 0, den = 0;
    for (const p of sk) { const w = p.pos === "D" ? 1 : 0.7; num += (p.defense - this.fatigue(side, p)) * w; den += w; }
    return (den ? num / den : 50) + (this.team(side).systemAdj ?? 0) + this.rally(side);
  }
  /** Fresh legs and a calmer bench for a couple of minutes after a timeout. */
  private rally(side: Side): number {
    return this.clock < this.timeoutUntil[side] ? TIMEOUT.boost : 0;
  }

  /** Base style, or — if adaptive — chase/protect in the last 10 minutes of the 3rd. */
  private styleOf(side: Side): Style {
    const t = this.team(side).tactics;
    if (t.adaptive && this.period === 3 && this.clock >= 2 * CONFIG.periodLength + 600) {
      const lead = this.score[side] - this.score[this.other(side)];
      if (lead < 0) return "offensive";
      if (lead > 0) return "defensive";
    }
    return t.style;
  }

  /** Goalie quality in this game, less any workload fatigue on the regular starter. */
  private goalieRating(side: Side, g: Agg): number {
    const f = this.team(side).starterFatigue;
    return g.goalie - (f.id === g.id ? f.penalty : 0);
  }

  private emit(e: GameEvent) { this.events.push(e); }

  // --- rotation + TOI -----------------------------------------------------

  private advanceRotation() {
    for (const side of ["home", "away"] as Side[]) {
      const r = this.rot[side];
      const dep = DEPLOYMENT_SHIFTS[this.team(side).tactics.deployment];
      while (this.clock >= r.nextFwd) { r.fwd = (r.fwd + 1) % 4; r.shifts++; r.nextFwd += CONFIG.fwdShift * dep.fwd[r.fwd]; }
      while (this.clock >= r.nextDef) { r.def = (r.def + 1) % 3; r.nextDef += CONFIG.defShift * dep.def[r.def]; }
    }
  }

  private accrueToi(side: Side, skaters: Agg[], seconds: number) {
    for (const p of skaters) this.statOf(side, p.id).toi += seconds;
    if (!this.pulled[side]) this.gstatOf(side, this.goalieOf(side).id).toi += seconds; // on the bench when pulled
  }

  // --- penalties ----------------------------------------------------------

  private drawPenalty(offendingSide: Side, defenders: Agg[]) {
    // less disciplined skaters are likelier to take the penalty
    const offender = this.rng.weightedPick(defenders, (p) => 100 - p.discipline + 10);
    this.penalties[offendingSide].push({ offender: offender.id, expiresAt: this.clock + 120, minutes: 2 });
    this.statOf(offendingSide, offender.id).pim += 2;
    this.ppCount[this.other(offendingSide)]++;
    this.emit({ clock: this.clock, period: this.period, type: "penalty", team: this.team(offendingSide).id, offender: offender.id, minutes: 2, infraction: rivalryInfraction(pickInfraction(this.rng), this.intensity) });
  }

  private endEarliestMinor(side: Side) {
    const active = this.activePenalties(side).filter((p) => p.minutes === 2).sort((a, b) => a.expiresAt - b.expiresAt);
    if (active[0]) active[0].expiresAt = this.clock; // springs the penalized player
  }

  // --- faceoff ------------------------------------------------------------

  private faceoff(zone: Zone): Side {
    const pick = (side: Side) => {
      const my = this.skaterCount(side), opp = this.skaterCount(this.other(side));
      const sk = this.onIce(side, my, opp);
      return sk.reduce((best, p) => (p.faceoffs > best.faceoffs ? p : best), sk[0]);
    };
    const h = pick("home"), a = pick("away");
    const homeWins = this.rng.chance(h.faceoffs / (h.faceoffs + a.faceoffs || 1));
    const winner: Side = homeWins ? "home" : "away";
    const taker = homeWins ? h : a;
    this.emit({ clock: this.clock, period: this.period, type: "faceoff", zone, winner: this.team(winner).id, loser: this.team(this.other(winner)).id, byPlayer: taker.id });
    return winner;
  }

  // --- one possession -----------------------------------------------------

  private possession(attacking: Side): Side {
    const defending = this.other(attacking);
    this.advanceRotation();
    this.updatePull();
    const extraAttacker = this.pulled[attacking];
    const emptyNet = this.pulled[defending];

    const myCount = this.skaterCount(attacking);
    const oppCount = this.skaterCount(defending);
    const atk = this.onIce(attacking, myCount, oppCount);
    const def = this.onIce(defending, oppCount, myCount);
    const goalie = this.goalieOf(defending);

    const periodEnd = this.period >= 4 ? this.ot.length : CONFIG.periodLength;
    const localClock = this.clock - (this.period - 1) * CONFIG.periodLength - (this.period >= 4 ? 0 : 0);
    let dur = this.rng.int(CONFIG.possMin, CONFIG.possMax);
    const periodClockUsed = this.period >= 4 ? this.clock - 3 * CONFIG.periodLength - (this.period - 4) * this.ot.length : this.clock - (this.period - 1) * CONFIG.periodLength;
    dur = Math.min(dur, periodEnd - periodClockUsed);
    if (dur <= 0) return attacking;

    this.accrueToi(attacking, atk, dur);
    this.accrueToi(defending, def, dur);
    this.clock += dur;
    void localClock;

    // manpower strength ignores the extra attacker (6-on-5 is still even strength)
    const bA = this.baseCount(attacking), bD = this.baseCount(defending);
    const strength: Strength = bA > bD ? "PP" : bA < bD ? "PK" : "EV";
    const atkStyle = STYLE_EFFECT[this.styleOf(attacking)];
    const defStyle = STYLE_EFFECT[this.styleOf(defending)];
    const defTeam = this.team(defending);
    const forecheck = FORECHECK_EFFECT[defTeam.tactics.forecheck];
    // matchups: an aggressive forecheck feasts on a defence that can't move the puck
    // (and gets burned by one that can); a trap smothers speed
    const fcEdge = defTeam.tactics.forecheck === "aggressive" ? (defTeam.edge?.forecheck ?? 0) : 0;
    const trapEdge = this.styleOf(defending) === "defensive" ? (defTeam.edge?.trap ?? 0) : 0;
    const O = this.unitOffense(attacking, atk) + atkStyle.offense + (extraAttacker ? CONFIG.extraAttackerOffense : 0);
    const D = this.unitDefense(defending, def) + defStyle.defense + MATCHUP.trapDefense * trapEdge + MATCHUP.forecheckDefense * fcEdge;
    const diff = O - D;

    // drawn penalty? (an aggressive forecheck takes more of them)
    if (this.period < 4 && this.rng.chance((CONFIG.penaltyBase + Math.max(0, diff) * 0.0004) * forecheck.penalty * this.intensity)) {
      this.drawPenalty(defending, def);
      return attacking; // keep pressuring
    }

    // shot attempt?
    const pAttempt = clamp01(
      CONFIG.shotAttemptBase + diff * CONFIG.shotAttemptPerDiff + (strength === "PP" ? 0.12 : strength === "PK" ? -0.12 : 0)
      + (strength === "EV" ? atkStyle.attempt + defStyle.oppAttempt + forecheck.oppAttempt - MATCHUP.forecheckAttempt * fcEdge - MATCHUP.trapAttempt * trapEdge : 0)
      + (extraAttacker ? CONFIG.extraAttackerAttempt : 0) + (emptyNet ? CONFIG.emptyNetAttempt : 0),
    );
    if (!this.rng.chance(pAttempt)) {
      if (this.rng.chance(forecheck.takeaway * (1 + 0.4 * fcEdge))) {
        const taker = this.rng.weightedPick(def, (p) => p.defense);
        this.emit({ clock: this.clock, period: this.period, type: "takeaway", team: this.team(defending).id, byPlayer: taker.id });
      }
      return defending; // turnover
    }

    // at an empty net, whoever has the puck shoots; otherwise the shooters get the puck
    const shooter = emptyNet
      ? atk[this.rng.int(0, atk.length - 1)]
      : this.rng.weightedPick(atk, (p) => (p.pos === "D" ? 0.36 : 1) * Math.pow((p.shooting + p.finishing) / 150, CONFIG.shooterExp));

    // blocked?
    if (this.rng.chance(CONFIG.blockBase + this.unitBlock(def))) {
      const blocker = this.rng.weightedPick(def, (p) => p.shotBlocking);
      this.statOf(defending, blocker.id).blocks++;
      this.emit({ clock: this.clock, period: this.period, type: "shot", team: this.team(attacking).id, shooter: shooter.id, goalie: goalie.id, result: "block", danger: "low" });
      return this.rng.chance(0.6) ? defending : attacking;
    }
    // missed net? (long shots at an empty net miss — and ice it — more often)
    if (this.rng.chance(CONFIG.missBase + (emptyNet ? CONFIG.emptyNetMiss : 0))) {
      this.emit({ clock: this.clock, period: this.period, type: "shot", team: this.team(attacking).id, shooter: shooter.id, goalie: goalie.id, result: "miss", danger: dangerOf(diff, this.rng) });
      return this.rng.chance(0.5) ? defending : attacking;
    }

    // shot on an empty net: almost always in (a defender occasionally gets back to the line)
    if (emptyNet) {
      this.statOf(attacking, shooter.id).sh++;
      if (this.rng.chance(CONFIG.emptyNetGoal)) {
        this.scoreGoal(attacking, defending, shooter, atk, def, goalie, strength, "high", true);
        return this.faceoffAfterGoal();
      }
      return defending;
    }

    // shot on goal
    this.statOf(attacking, shooter.id).sh++;
    this.gstatOf(defending, goalie.id).sa++;
    const danger = dangerOf(diff, this.rng);
    let pGoal =
      CONFIG.goalBase +
      (shooter.finishing - SHOOTER_AVG) * CONFIG.shooterSkill -
      (this.goalieRating(defending, goalie) - GOALIE_AVG) * CONFIG.goalieSkill +
      diff * CONFIG.goalPerDiff +
      (danger === "high" ? 0.05 : danger === "med" ? 0.015 : 0) +
      (strength === "PP" ? CONFIG.ppGoalBonus * (1 + (this.team(attacking).specialTeams ?? 0) - (this.team(defending).specialTeams ?? 0)) : strength === "PK" ? -CONFIG.pkGoalPenalty : 0);
    pGoal = clamp(pGoal, 0.01, 0.4);

    if (this.rng.chance(pGoal)) {
      this.scoreGoal(attacking, defending, shooter, atk, def, goalie, strength, danger);
      return this.faceoffAfterGoal();
    }
    // save
    this.gstatOf(defending, goalie.id).sv++;
    this.emit({ clock: this.clock, period: this.period, type: "shot", team: this.team(attacking).id, shooter: shooter.id, goalie: goalie.id, result: "save", danger });
    return this.rng.chance(0.35) ? attacking : defending; // rebound stays sometimes
  }

  private unitBlock(def: Agg[]): number {
    const avg = def.reduce((s, p) => s + p.shotBlocking, 0) / (def.length || 1);
    return (avg - 60) * 0.002;
  }

  private scoreGoal(attacking: Side, defending: Side, shooter: Agg, atk: Agg[], def: Agg[], goalie: Agg, strength: Strength, danger: "low" | "med" | "high", emptyNet = false) {
    this.score[attacking]++;
    this.statOf(attacking, shooter.id).g++;
    if (!emptyNet) this.gstatOf(defending, goalie.id).ga++; // empty-net goals aren't on the goalie
    if (strength === "PP") { this.pGoals[attacking]++; this.endEarliestMinor(defending); }
    this.manualPull = { home: null, away: null }; // after a goal the goalie goes back by the book

    // assists: 0–2, weighted by passing/offIQ of the other attackers
    const helpers = atk.filter((p) => p.id !== shooter.id);
    const assists: PlayerId[] = [];
    const passWeight = (p: Agg) => (p.pos === "D" ? 0.7 : 1) * Math.pow((p.passing + p.offensiveIQ) / 150, CONFIG.passerExp);
    if (helpers.length && this.rng.chance(CONFIG.assist1)) {
      const a1 = this.rng.weightedPick(helpers, passWeight);
      assists.push(a1.id); this.statOf(attacking, a1.id).a++;
      const rest = helpers.filter((p) => p.id !== a1.id);
      if (rest.length && this.rng.chance(CONFIG.assist2)) {
        const a2 = this.rng.weightedPick(rest, passWeight);
        assists.push(a2.id); this.statOf(attacking, a2.id).a++;
      }
    }

    // plus/minus at even strength
    if (strength === "EV") {
      for (const p of atk) this.statOf(attacking, p.id).pm++;
      for (const p of def) this.statOf(defending, p.id).pm--;
    }

    this.emit({ clock: this.clock, period: this.period, type: "goal", team: this.team(attacking).id, scorer: shooter.id, assists, goalie: goalie.id, strength, ...(emptyNet ? { emptyNet: true } : {}) });
    void danger;
  }

  private faceoffAfterGoal(): Side {
    return this.faceoff("NZ");
  }

  // --- period / game flow -------------------------------------------------

  private *runPeriod(length: number): Generator<void, boolean, void> {
    // returns true if a sudden-death goal ended the game (OT)
    const startScore = { ...this.score };
    let possessor = this.faceoff("NZ");
    const periodStart = this.clock;
    while (this.clock - periodStart < length) {
      const before = this.score.home + this.score.away;
      possessor = this.possession(possessor);
      if (this.period >= 4 && this.score.home + this.score.away > before) return true; // OT sudden death
      yield;
    }
    this.periodScores.push({ home: this.score.home - startScore.home, away: this.score.away - startScore.away });
    return false;
  }

  /** Play the whole game. */
  run(): SimResult {
    this.advance(Infinity);
    return this.final!;
  }

  /** Play on until the game clock reaches `until` (or the game ends). */
  advance(until: number) {
    this.flow ??= this.play();
    while (!this.final && this.clock < until && !(this.holdBreaks && this.atBreak)) {
      const step = this.flow.next();
      if (step.done) this.final = step.value;
    }
  }

  /** Live games: stop at every intermission until `resume()`. */
  holdAtBreaks() { this.holdBreaks = true; }
  /** At an intermission (a period just ended and the next hasn't started). */
  get onBreak() { return this.holdBreaks && this.atBreak && !this.final; }
  resume() { this.atBreak = false; }
  get done() { return !!this.final; }
  get otLength() { return this.ot.length; }
  get result() { return this.final; }
  get gameClock() { return this.clock; }
  get liveEvents(): readonly GameEvent[] { return this.events; }
  get currentPeriod() { return this.period; }
  get scoreNow() { return { ...this.score }; }

  // --- the coach's decisions (take effect from the next possession) --------

  /** What a coach can see from the bench. */
  bench(side: CoachSide) {
    const t = this.team(side);
    const dr = this.dressed[side];
    const tired = (ids: (PlayerId | null)[]) => {
      const ps = ids.map((id) => (id != null ? t.players.get(id) : undefined)).filter((p): p is Agg => !!p);
      return ps.length ? ps.reduce((s, p) => s + this.fatigue(side, p), 0) / ps.length : 0;
    };
    const g = this.goalieOf(side);
    const gs = this.gstat[side].get(g.id);
    return {
      tactics: t.tactics,
      shadow: t.shadow ?? null,
      lines: dr.fwd.map(tired), // rating lost to tiredness, per forward line
      pairs: dr.def.map(tired),
      goalie: { id: g.id, name: g.name, saves: gs?.sv ?? 0, shots: gs?.sa ?? 0, rating: Math.round(this.goalieRating(side, g)) },
      backup: t.lineup.backup != null && t.lineup.backup !== g.id && !this.injured.has(t.lineup.backup) ? { id: t.lineup.backup, name: t.players.get(t.lineup.backup)?.name ?? "" } : null,
      pulled: this.pulled[side],
      pullCall: this.manualPull[side],
      timeoutUsed: this.timeoutUsed[side],
      shots: [...this.stat[side].values()].reduce((s, x) => s + x.sh, 0),
    };
  }

  private note(side: Side, text: string) {
    this.emit({ clock: this.clock, period: this.period, type: "coach", team: this.team(side).id, text });
  }
  private setTeam(side: Side, t: SimTeam) { if (side === "home") this.home = t; else this.away = t; }

  /** Change the system, forecheck, deployment or pulling plan mid-game. */
  setTactics(side: CoachSide, patch: Partial<Tactics>, text?: string) {
    const t = this.team(side);
    this.setTeam(side, { ...t, tactics: { ...t.tactics, ...patch } });
    if (text) this.note(side, text);
  }
  /** Line matching on or off. */
  setShadow(side: CoachSide, shadow: { fwd: number | null; def: number | null } | null) {
    const t = this.team(side);
    this.setTeam(side, { ...t, shadow: shadow && (shadow.fwd != null || shadow.def != null) ? { ...shadow, lastChange: side === "home" } : undefined });
  }
  /** Pull the goalie now (true), keep him in (false), or go by the tactics (null). */
  callGoalie(side: CoachSide, call: boolean | null) {
    this.manualPull[side] = call;
    if (call === true) this.note(side, "pulls the goalie for an extra attacker");
    if (call === false && this.pulled[side]) this.note(side, "sends the goalie back in");
    this.updatePull();
  }
  /** Put the backup in. */
  changeGoalie(side: CoachSide): boolean {
    const t = this.team(side);
    const out = this.goalieOf(side);
    const inId = t.lineup.backup;
    if (inId == null || inId === out.id || this.injured.has(inId) || !t.players.get(inId)) return false;
    this.setTeam(side, { ...t, lineup: { ...t.lineup, starter: inId, backup: out.id } });
    this.note(side, `${t.players.get(inId)!.name} replaces ${out.name} in goal`);
    return true;
  }
  /** One timeout a game: a breather and a word on the bench. */
  callTimeout(side: CoachSide): boolean {
    if (this.timeoutUsed[side] || this.final) return false;
    this.timeoutUsed[side] = true;
    this.timeoutUntil[side] = this.clock + TIMEOUT.seconds;
    this.note(side, "calls a timeout");
    return true;
  }

  private *play(): Generator<void, SimResult, void> {
    for (let p = 1; p <= 3; p++) {
      this.period = p;
      this.emit({ clock: this.clock, period: p, type: "periodStart", label: `Period ${p}` });
      yield* this.runPeriod(CONFIG.periodLength);
      this.emit({ clock: this.clock, period: p, type: "periodEnd", label: `Period ${p}` });
      if (p < 3 || this.score.home === this.score.away) this.atBreak = true; // intermission (or the break before overtime)
      yield;
    }

    let endedIn: "REG" | "OT" | "SO" = "REG";
    if (this.score.home === this.score.away) {
      // overtime: one period, or (playoffs, gold medal games) as many as it takes
      for (let p = 4; ; p++) {
        this.period = p;
        const label = p === 4 ? "Overtime" : `Overtime ${p - 3}`;
        this.emit({ clock: this.clock, period: p, type: "periodStart", label });
        const decided = yield* this.runPeriod(this.ot.length);
        this.emit({ clock: this.clock, period: p, type: "periodEnd", label });
        if (!decided && this.ot.untilGoal && p < 12) { this.atBreak = true; yield; } // playoff overtime intermissions
        if (decided) { endedIn = "OT"; break; }
        if (!this.ot.untilGoal || p >= 12) { this.shootout(this.ot.shootoutRounds || 3); endedIn = "SO"; break; }
      }
    }

    const winnerSide: Side = this.score.home > this.score.away ? "home" : "away";
    this.emit({ clock: this.clock, period: this.period, type: "gameEnd", winner: this.team(winnerSide).id });

    return {
      home: this.buildBox("home", endedIn, winnerSide === "home"),
      away: this.buildBox("away", endedIn, winnerSide === "away"),
      winner: this.team(winnerSide).id,
      final: { home: this.score.home, away: this.score.away },
      endedIn,
      periods: this.periodScores,
      events: this.events,
      seed: this.seed,
      otLength: this.ot.length,
    };
  }

  private shootout(rounds = 3) {
    // the best finishers take the rounds (three in the NHL, five internationally), then sudden death
    const shooters = (side: Side) =>
      this.team(side).skaterPool.map((id) => this.team(side).players.get(id)!).sort((a, b) => b.finishing - a.finishing);
    const hShoot = shooters("home"), aShoot = shooters("away");
    const hG = this.goalieOf("home"), aG = this.goalieOf("away");
    let hGoals = 0, aGoals = 0, round = 0;
    const attempt = (sh: Agg, g: number) => this.rng.chance(clamp(0.33 + (sh.finishing - g) / 300, 0.1, 0.6));
    const hQ = this.goalieRating("home", hG), aQ = this.goalieRating("away", aG);
    while (round < rounds || hGoals === aGoals) {
      if (attempt(hShoot[round % hShoot.length], aQ)) hGoals++;
      if (attempt(aShoot[round % aShoot.length], hQ)) aGoals++;
      round++;
      if (round >= rounds && hGoals !== aGoals) break;
    }
    if (hGoals > aGoals) this.score.home++; else this.score.away++;
  }

  // --- box score ----------------------------------------------------------

  private buildBox(side: Side, endedIn: "REG" | "OT" | "SO", won: boolean): TeamBox {
    const t = this.team(side);
    const skaters: SkaterLine[] = [];
    const goalies: GoalieLine[] = [];
    let shots = 0, hits = 0, blocks = 0, pim = 0, faceoffWins = 0;

    for (const [id, s] of this.stat[side]) {
      const agg = t.players.get(id)!;
      if (agg.isGoalie) continue;
      shots += s.sh; hits += s.hits; blocks += s.blocks; pim += s.pim;
      skaters.push({ id, name: agg.name, pos: agg.pos, goals: s.g, assists: s.a, points: s.g + s.a, shots: s.sh, hits: s.hits, blocks: s.blocks, pim: s.pim, plusMinus: s.pm, toiSeconds: Math.round(s.toi) });
    }
    // the decision goes to the goalie who played the most (a pulled starter gets none)
    const most = [...this.gstat[side].entries()].filter(([, g]) => g.toi > 0).sort((a, b) => b[1].toi - a[1].toi)[0]?.[0];
    for (const [id, g] of this.gstat[side]) {
      if (g.toi <= 0) continue;
      const agg = t.players.get(id)!;
      goalies.push({
        id, name: agg.name, shotsAgainst: g.sa, saves: g.sv, goalsAgainst: g.ga, toiSeconds: Math.round(g.toi),
        decision: id !== most ? null : won ? "W" : endedIn === "REG" ? "L" : "OTL",
      });
    }
    faceoffWins = this.events.filter((e) => e.type === "faceoff" && e.winner === t.id).length;
    skaters.sort((a, b) => b.points - a.points || b.toiSeconds - a.toiSeconds);

    return {
      teamId: t.id,
      goals: side === "home" ? this.score.home : this.score.away,
      shots, hits, blocks, pim,
      powerPlays: this.ppCount[side],
      powerPlayGoals: this.pGoals[side],
      faceoffWins,
      skaters, goalies,
    };
  }
}

// ---------------------------------------------------------------------------
// helpers
// ---------------------------------------------------------------------------

const clamp = (x: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, x));
const clamp01 = (x: number) => clamp(x, 0, 1);

function dangerOf(diff: number, rng: Rng): "low" | "med" | "high" {
  const r = rng.next() + diff * 0.01;
  return r > 0.8 ? "high" : r > 0.45 ? "med" : "low";
}

/** In a heated game the clutch-and-grab calls turn into roughing (no extra dice, so replays still match). */
function rivalryInfraction(inf: string, intensity: number): string {
  return intensity >= 1.1 && (inf === "Holding" || inf === "Interference") ? "Roughing" : inf;
}
const INFRACTIONS = ["Tripping", "Hooking", "Slashing", "Interference", "High-sticking", "Holding", "Cross-checking", "Roughing"];
function pickInfraction(rng: Rng): string {
  return INFRACTIONS[rng.int(0, INFRACTIONS.length - 1)];
}
