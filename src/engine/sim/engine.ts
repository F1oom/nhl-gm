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
import type { GameEvent, SimResult, TeamBox, SkaterLine, GoalieLine, Zone, Strength, OnIce, ShotResult, Whistle } from "./events.ts";
import { emptyOnIce } from "./events.ts";
import { xgOf, type Danger } from "./xg.ts";
import { sampleShot, sampleEmptyNetShot, sampleRebound, spotFactor, shooterGrade, zoneIndex, shotDistance, shooterStyle, NEUTRAL_STYLE, SHOT_TYPES, type ShotSpot, type ShooterStyle } from "./shotLoc.ts";
import type { ShotFlags } from "./xg.ts";
import { shotAppetiteOf } from "./shooting.ts";
import { physicalOf, type Physical } from "./physical.ts";
import { readGoal, posterior, type ReviewKind, type GoalRead } from "./review.ts";
import { disciplineOf, INFRACTIONS, ATTACKER_INFRACTIONS, SCRUM_INFRACTIONS, pickInfraction, type Discipline } from "./discipline.ts";
import { aimAt, goalieOnShot, spotGoal, reboundFactor, NET_SPOTS, type GoalieKit, type NetSpot } from "./net.ts";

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
  /** The coach's lineup (no saved one of yours): the roster it's built from, so it can be rebuilt around whoever's hurt tonight. */
  coachFrom?: import("../lineup.ts").RosterPlayer[];
  /** Game plans by opponent (your club): style/forecheck overrides and line matching. */
  plans?: Record<TeamId, GamePlan>;
  /** AI clubs counter-plan against each opponent's roster. */
  smartPlans?: boolean;
  /** Familiarity with each system, "style/forecheck" -> 0..100 (your club). */
  familiarity?: Record<string, number>;
  /** Line chemistry: rating points for each forward line and defence pair on the ice together ("F:ids" / "D:ids", see lineChem.ts). */
  unitChem?: ReadonlyMap<string, number>;
  /** Rating points off every skater tonight: tired legs on the second night of a back-to-back (season/rest.ts). */
  legs?: number;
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
  style: ShooterStyle; // how he shoots: where from and what kind (shotLoc.shooterStyle)
  appetite: number; // how much of his line's shots he takes (shooting.ts)
  gk?: GoalieKit; // a goalie's ratings spot by spot (net.ts)
  disc: Discipline; // his penalty habits and willingness to fight (discipline.ts)
  phys: Physical; // how often he hits and blocks shots, per 60 minutes (physical.ts)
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
      ...(g ? { gk: { q: goalieQuality(g), reflexes: g.reflexes, positioning: g.positioning, glove: g.glove, blocker: g.blocker, lowShots: g.lowShots, reboundControl: g.reboundControl, composure: g.composure } } : {}),
      stamina: (s?.stamina ?? g?.stamina) ?? 70,
      skating: s ? (s.speed + s.acceleration + s.agility) / 3 : 0,
      puckHandling: s?.puckHandling ?? 0,
      disc: disciplineOf({ id: p.id, pos: p.pos, skater: s }),
      phys: physicalOf({ id: p.id, pos: p.pos }),
      appetite: s ? shotAppetiteOf({ id: p.id, pos: p.pos, shooting: s.shooting, finishing: s.finishing, passing: s.passing }, CONFIG.shooterExp) : 1,
      style: s ? shooterStyle({ pos: p.pos, shoots: p.shoots, shooting: s.shooting, finishing: s.finishing, passing: s.passing, puckHandling: s.puckHandling, skating: (s.speed + s.acceleration + s.agility) / 3, strength: s.strength, checking: s.checking }) : NEUTRAL_STYLE,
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

/** Outdoors, per unit of ice short of perfect (about 0.05 on a good night, 0.3 on a slushy one). */
const ICE = { attempt: 0.3, miss: 0.2, goal: 0.15, rebound: 2 };

export const CONFIG = {
  periodLength: 1200, // seconds (20 min)
  otLength: 300,
  fwdShift: 45,
  defShift: 52,
  shiftJitter: 0.4, // shifts vary ±40% in length
  possMin: 8,
  possMax: 28,
  shotAttemptBase: 0.548,
  shotAttemptPerDiff: 0.0055,
  blockBase: 0.205,
  dBlocked: 0.07, // a defenceman's shot from the point runs into more bodies
  dShooter: 0.68, // how often a defenceman takes the shot, against a forward of the same shooting skill
  reboundBase: 0.05, // how often a save kicks out a second chance (more from long shots, less off a good goalie)
  reboundMiss: 0.25, // rebounds hurried wide
  reboundGoal: 1.25, // a rebound goes in more often than a settled shot from the same spot: the goalie is down or across
  rushBase: 0.32, // how often a possession won in open play becomes a rush (more against a pinching, forechecking side; faster legs help)
  rushGoal: 1.15, // a rush chance goes in more often: the goalie is moving and the defence isn't set
  missBase: 0.293,
  goalBase: 0.0915, // shooting % on net for an average shooter vs an average goalie (before video review takes back about 2%)
  // per point of finishing above/below SHOOTER_AVG: kept modest, so elite finishers score 40 to 50 a season rather than 60 (scoring-check)
  shooterSkill: 0.0005,
  goalieSkill: 1 / 850, // per point of goalie quality above/below GOALIE_AVG
  goalPerDiff: 1 / 2200,
  dangerPerDiff: 0.008, // how much a better unit's chances are more dangerous
  // how much more often a chance goes in by danger grade (inner slot and crease vs the outer slot and circles vs the point and the perimeter),
  // before where exactly it came from (shotLoc.spotFactor): as in the NHL, a high-danger chance goes in about five times as often as a low one
  gradeGoal: { low: 0.41, med: 0.885, high: 1.98 } as Record<"low" | "med" | "high", number>,
  penaltyBase: 0.0245, // how often the defending side takes a penalty in a possession (times the on-ice skaters' habits)
  attackerPenalty: 0.0038, // how often the side with the puck takes one (goaltender interference, offensive-zone stick work)
  scrum: 0.0016, // an after-the-whistle scrum: a minor each (4-on-4 at full strength)
  // regular-season overtime, 3-on-3: open ice, so quicker trips up and down, more shots and better looks (about 70% of
  // overtimes end before the shootout, as in the NHL); the referees call about a third as much in overtime
  // late in the third: how many fewer attempts in a tied game, and how many more from a club a goal down (stateOfPlay)
  tiedLate: -0.35, chaseLate: 0.2,
  ot3Poss: 0.7, ot3Attempt: 0.1, ot3Goal: 1.4, otPenalty: 0.35,
  fightBase: 0.0006, // two willing fighters on the ice at 5-on-5: how often they go in a possession
  instigator: 0.06, // share of fights with an instigator (two more minutes and a misconduct to the one who started it)
  fightLift: 0.6, // the winner's bench, for a few minutes: a small lift, as the research finds
  penaltyShot: 0.017, // a foul on the puck carrier off the rush: how often it's a penalty shot instead of a minor (the NHL sees 30 to 50 a season)
  psGoal: 0.32, // penalty shots go in about a third of the time
  hitToll: 0.15, // rating points a skater loses for each hit he's taken (they add up over a game)...
  hitTollMax: 2, // ...to at most this
  bigHit: 0.05, // share of hits that are big ones (more from the heavy hitters): they count double toward injuries
  ppGoalBonus: 0.097,
  pkGoalPenalty: 0.015,
  // Who gets the puck: star shooters/playmakers get a disproportionate share
  // (exponents > 1 concentrate scoring at the top, like the real league).
  shooterExp: 1.3, // (2.3 gave a dozen 50-goal scorers a season)
  passerExp: 4.5, // the best passers draw most of the assists: the NHL's top 30 scorers average about 58 assists (3.3 gave 48)
  dPasser: 0.5, // how often a defenceman draws an assist, against a forward of the same passing (the NHL: defencemen about 31% of assists; 0.7 gave 37%)
  assistAppetite: 1.25, // the set-up man who passes up his shot (low shotAppetite) makes more of the passes that lead to goals
  assist1: 0.92, // share of goals with at least one assist
  // Pulled goalie: the extra attacker adds push; the empty net is a big target.
  extraAttackerOffense: 4,
  extraAttackerAttempt: 0.12,
  emptyNetAttempt: 0.12,
  emptyNetMiss: 0.2,
  emptyNetGoal: 0.88,
  assist2: 0.78, // of those, share with a second
};
/** A goal under review, waiting on the coach's call. */
interface PendingReview { side: Side; read: GoalRead; sure: number; ai: boolean; scorer: PlayerId; apply: () => void; nullify: () => void; sp: ShotSpot; shooter: Agg }
/** Hits by forecheck: hounding the puck means finishing checks. */
const HIT_FORECHECK: Record<string, number> = { passive: 0.85, normal: 1, aggressive: 1.2 };
/** How much a matchup edge of ±1 is worth (see gamePlan.ts for the edges themselves). */
const MATCHUP = { forecheckAttempt: 0.025, forecheckDefense: 1.2, trapAttempt: 0.006, trapDefense: 0.5 };
const SHOOTER_AVG = 78;
/**
 * How much he looks for his own shot (shooting.ts): his real shot rate where he has one, so linemates of the same
 * skill don't all finish near 30 goals (beta review B-06) and the league's stars shoot like they do (B-54).
 */
const shotAppetite = (p: Agg) => p.appetite;
const GOALIE_AVG = 84; // the league's shot-weighted goalie, so an average one leaves goals at expected (was 80 while stats-only goalies all played like 69)

type Side = "home" | "away";
interface Dressed {
  fwd: (PlayerId | null)[][]; // forward lines with tonight's substitutes in place
  def: (PlayerId | null)[][];
  sub: Map<PlayerId, PlayerId>; // injured lineup player → who dresses in his spot
  pool: PlayerId[]; // everyone dressed tonight, best-first
}
/** A player in the box. counts: his side plays a man short (not for fights, misconducts, or matching minors once someone's already short). */
interface Penalty { offender: PlayerId; expiresAt: number; minutes: number; counts: boolean; kind: "minor" | "double" | "major" | "misc" }

interface Stat {
  g: number; a: number; sh: number; hits: number; blocks: number; pim: number; pm: number; toi: number; pd: number; fights: number;
  taken: number; big: number; // hits he took, and how many were big ones
  icf: number; ixg: number; ig: number; on: OnIce; // own shot attempts, xG and goals on them; on-ice at 5-on-5
  z: number[]; // unblocked attempts (0-7) and goals (8-15) by zone, not at an empty net
  t: number[]; // unblocked attempts by kind of shot (SHOT_TYPES order), not at an empty net
}
interface GStat { sa: number; sv: number; ga: number; toi: number; xga: number; nt: number[] /* shots on goal (0-4) and goals (5-9) by spot on the net (NET_SPOTS order) */ }
const r3 = (x: number) => Math.round(x * 1000) / 1000;
const roundOn = (o: OnIce): OnIce => ({ ...o, xgf: r3(o.xgf), xga: r3(o.xga), toi: Math.round(o.toi) });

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

export type SpecialSituation = "ot" | "4v3" | "pk3" | "4v4" | "pp1" | "pp2" | "pk1" | "pk2" | "short";
/**
 * Who goes over the boards in a special situation (null: regular lines).
 * 3-on-3 overtime: the overtime units take turns, about 45 seconds a shift;
 * 4-on-3: the 4-on-3 unit; killing a 5-on-3 (or 4-on-3): the three-man unit;
 * 4-on-4: the 4-on-4 unit; a power play: PP1 for ~80 seconds, then PP2; a
 * kill: PK1 for a minute, then PK2.
 */
export function specialUnit(l: Lineup, x: { ot3: boolean; otElapsed: number; myBase: number; oppBase: number; myCount: number; oppCount: number; ppElapsed: number; pkElapsed: number }): { ids: (PlayerId | null)[]; situation: SpecialSituation } | null {
  if (x.ot3 && x.myBase === x.oppBase) {
    const units = [l.overtime1, l.overtime2].filter((u): u is PlayerId[] => !!u?.length);
    return { ids: units.length ? units[Math.floor(Math.max(0, x.otElapsed) / 45) % units.length].slice(0, x.myCount) : l.powerPlay1.slice(0, 3), situation: "ot" };
  }
  if (x.myBase === 4 && x.oppBase === 3) return { ids: (l.fourOnThree?.length ? l.fourOnThree : l.powerPlay1).slice(0, x.myCount), situation: "4v3" };
  if (x.myBase === 3 && x.oppBase > 3 && l.penaltyKill3?.length) return { ids: l.penaltyKill3.slice(0, x.myCount), situation: "pk3" };
  if (x.myBase === 4 && x.oppBase === 4 && l.fourOnFour?.length) return { ids: l.fourOnFour.slice(0, x.myCount), situation: "4v4" };
  if (x.myCount > x.oppCount) {
    const second = x.ppElapsed >= 80 && !!l.powerPlay2?.length;
    return { ids: (second ? l.powerPlay2! : l.powerPlay1).slice(0, x.myCount), situation: second ? "pp2" : "pp1" };
  }
  if (x.myCount < x.oppCount && x.myBase < x.oppBase) {
    const second = x.pkElapsed >= 60 && !!l.penaltyKill2?.length;
    return { ids: (second ? l.penaltyKill2! : l.penaltyKill1).slice(0, x.myCount), situation: second ? "pk2" : "pk1" };
  }
  if (x.myCount < 5 && x.myCount >= x.oppCount) return { ids: l.penaltyKill1.slice(0, x.myCount), situation: "short" };
  return null;
}

/**
 * Where the game is played, when it isn't an ordinary rink: an outdoor game's
 * ice by period (1 = perfect; worse ice means fewer clean shots, more pucks
 * rolling wide and more rebounds) and what to note as the game goes (the
 * weather, the teams switching ends), at a second of a period.
 */
export interface GameConditions { ice: number[]; notes?: { period: number; at: number; text: string }[] }

/** `intensity` > 1 makes a game chippier (a rivalry): more penalties, more of them roughing. */
export function simulateGame(home: SimTeam, away: SimTeam, seed = 1, injured?: ReadonlySet<PlayerId>, intensity = 1, ot: OvertimeRules = REGULAR_SEASON_OT, cond?: GameConditions): SimResult {
  return new GameSim(home, away, seed, injured, intensity, ot, cond).run();
}

/**
 * A game you coach as it happens: it advances a little at a time (staying just
 * ahead of what you're watching) and takes your decisions between possessions.
 * Played straight through, it's the same game `simulateGame` would produce.
 */
export function startGame(home: SimTeam, away: SimTeam, seed = 1, injured?: ReadonlySet<PlayerId>, intensity = 1, ot: OvertimeRules = REGULAR_SEASON_OT, cond?: GameConditions): GameSim {
  return new GameSim(home, away, seed, injured, intensity, ot, cond);
}

export type { GameSim };
export type CoachSide = "home" | "away";
/** How long a timeout's rest and rallying lasts, in game seconds, and what it's worth. */
const TIMEOUT = { seconds: 150, boost: 1.5 };
/**
 * When a coach calls it, as the chance at each stoppage. The NHL's clubs called 3,908 in the five seasons to 2018-19, about
 * three in every ten they had: most in the last five minutes of regulation, by the club that's behind, most often by one;
 * the others to stop a run of goals, or to settle things down.
 */
const TIMEOUT_CALL = {
  behind: { 1: { last2: 0.8, last5: 0.2 }, 2: { last2: 0.5, last5: 0.2 }, 3: { last2: 0.05, last5: 0.06 } } as Record<number, { last2: number; last5: number }>,
  ahead: 0.1, // up one, in the last two minutes
  level: 0.05, // tied, in the last two minutes
  run: { goals: 2, seconds: 300, chance: 0.17 }, // goals against with none for, this close together
  overtime: 0.03,
};

class GameSim {
  private rng: Rng;
  private shiftRng: Rng; // shift lengths: its own stream, so line changes don't reshuffle the rest of the game's dice
  private spotRng: Rng; // where shots come from and what kind: its own stream too
  private breakout: Side | null = null; // the side that just won the puck in open play (its next possession can be a rush)
  private clock = 0;
  private period = 1;
  private score = { home: 0, away: 0 };
  private periodScores: { home: number; away: number }[] = [];
  private events: GameEvent[] = [];
  private penalties: Record<Side, Penalty[]> = { home: [], away: [] };
  private stat: Record<Side, Map<PlayerId, Stat>> = { home: new Map(), away: new Map() };
  private gstat: Record<Side, Map<PlayerId, GStat>> = { home: new Map(), away: new Map() };
  private teamOn: Record<Side, OnIce> = { home: emptyOnIce(), away: emptyOnIce() };
  private unitsOn: Record<Side, Map<string, OnIce>> = { home: new Map(), away: new Map() };
  private xgFor = { home: 0, away: 0 };
  private xgGoals = { home: 0, away: 0 };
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
  private penRng: Rng; // what gets called, who takes it and who fights: its own stream
  private hitRng: Rng; // who hits whom: its own stream too
  private revRng: Rng; // what video review finds on a goal: its own stream
  private ownTimeouts = new Set<Side>(); // benches whose coach (you) calls the timeout
  private timeoutRng: Rng; // when the coaches call their timeouts: its own stream too
  private whistleRng: Rng; // whistles (frozen pucks, icing, offside) and the faceoffs after them: its own stream, so they change nothing else
  private reviewing: PendingReview | null = null; // a goal against a bench you coach, waiting on your call
  private coached = new Set<Side>(); // benches whose challenges are the coach's own call (live games)
  private failedChallenges: Record<Side, number> = { home: 0, away: 0 };
  private called: Record<Side, number> = { home: 0, away: 0 }; // penalties that put each side a man short
  private ejected: Record<Side, Set<PlayerId>> = { home: new Set(), away: new Set() }; // thrown out (a major and a game misconduct)
  private benchPim: Record<Side, number> = { home: 0, away: 0 }; // bench minors: on the club's record, no one's own
  private liftUntil: Record<Side, number> = { home: -1, away: -1 }; // the bench after its man won a fight
  private answerUntil: Record<Side, number> = { home: -1, away: -1 }; // after a dirty hit on one of theirs, someone wants to answer
  private fights = 0;

  private injured: ReadonlySet<PlayerId>;
  private noted = new Set<number>(); // the conditions' notes already made
  constructor(private home: SimTeam, private away: SimTeam, seed: number, injured?: ReadonlySet<PlayerId>, private intensity = 1, private ot: OvertimeRules = REGULAR_SEASON_OT, private cond?: GameConditions) {
    this.rng = new Rng(seed);
    this.shiftRng = new Rng((seed ^ 0x5f3759df) >>> 0);
    this.spotRng = new Rng((seed ^ 0x2545f491) >>> 0);
    this.penRng = new Rng((seed ^ 0x7f4a7c15) >>> 0);
    this.hitRng = new Rng((seed ^ 0x3c6ef372) >>> 0);
    this.revRng = new Rng((seed ^ 0x1b873593) >>> 0);
    this.whistleRng = new Rng((seed ^ 0x6a09e667) >>> 0);
    this.timeoutRng = new Rng((seed ^ 0x3c6ef372) >>> 0);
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
    if (!s) { s = { g: 0, a: 0, sh: 0, hits: 0, blocks: 0, pim: 0, pm: 0, toi: 0, pd: 0, fights: 0, taken: 0, big: 0, icf: 0, ixg: 0, ig: 0, on: emptyOnIce(), z: new Array(16).fill(0), t: new Array(SHOT_TYPES.length).fill(0) }; this.stat[side].set(id, s); }
    return s;
  }
  private gstatOf(side: Side, id: PlayerId): GStat {
    let s = this.gstat[side].get(id);
    if (!s) { s = { sa: 0, sv: 0, ga: 0, toi: 0, xga: 0, nt: new Array(10).fill(0) }; this.gstat[side].set(id, s); }
    return s;
  }

  // --- strength / on-ice selection ---------------------------------------

  /** Penalties that have a side playing short right now. */
  private activePenalties(side: Side): Penalty[] {
    return this.penalties[side].filter((p) => p.counts && p.expiresAt > this.clock);
  }
  /** Who can't go over the boards: in the box, or thrown out. */
  private boxed(side: Side): Set<PlayerId> {
    const out = new Set(this.ejected[side]);
    for (const p of this.penalties[side]) if (p.expiresAt > this.clock) out.add(p.offender);
    return out;
  }
  /** Seconds since the oldest active penalty on `penalizedSide` began. */
  private specialTeamsElapsed(penalizedSide: Side): number {
    const active = this.activePenalties(penalizedSide);
    if (!active.length) return 0;
    const start = Math.min(...active.map((p) => p.expiresAt - p.minutes * 60));
    return this.clock - start;
  }
  /** Skaters a side is allowed by penalties alone. In 3-on-3 overtime a penalty gives the other side a fourth skater (and a fifth for a second one). */
  private baseCount(side: Side): number {
    if (this.ot3) return Math.min(5, 3 + Math.max(0, this.activePenalties(this.other(side)).length - this.activePenalties(side).length));
    return Math.max(3, 5 - this.activePenalties(side).length);
  }
  /**
   * How the score changes the shooting late: from the middle of the third period a tied game tightens up (a point is in
   * hand and neither side wants to lose it), and a club a goal down presses. So more games
   * reach overtime than chance alone would give, as in the NHL (about 21 to 24% of them).
   */
  private stateOfPlay(side: Side): number {
    if (this.period !== 3) return 1;
    const late = clamp((this.clock - 2 * CONFIG.periodLength - 300) / 600, 0, 1); // from 15 minutes left, in full by 5 left
    const lead = this.score[side] - this.score[this.other(side)];
    return 1 + late * (lead === 0 ? CONFIG.tiedLate : lead === -1 ? CONFIG.chaseLate : 0);
  }
  /** Regular-season overtime: 3-on-3. */
  private get ot3() { return this.period >= 4 && this.ot.skaters === 3; }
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
    const box = this.boxed(side);
    const get = (id: PlayerId | null) => {
      if (id == null) return undefined;
      const real = this.injured.has(id) ? dr.sub.get(id) : id; // injured → tonight's substitute
      return real != null && !this.injured.has(real) && !box.has(real) ? t.players.get(real) : undefined;
    };
    let ids: (PlayerId | null)[];

    const special = specialUnit(t.lineup, {
      ot3: this.ot3,
      otElapsed: this.clock - 3 * CONFIG.periodLength - (this.period - 4) * this.ot.length,
      myBase: this.baseCount(side), oppBase: this.baseCount(this.other(side)), myCount, oppCount,
      ppElapsed: this.specialTeamsElapsed(this.other(side)), pkElapsed: this.specialTeamsElapsed(side),
    });
    if (special) ids = special.ids;
    else if (myCount < oppCount) {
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
      if (!a.isGoalie && !used.has(id) && !this.injured.has(id) && !box.has(id)) { chosen.push(a); used.add(id); }
    }
    // last resort: if injuries left us short, dress anyone healthy-or-not so play continues
    if (chosen.length < myCount) {
      for (const id of t.skaterPool) {
        if (chosen.length >= myCount) break;
        if (!used.has(id) && !box.has(id)) { chosen.push(t.players.get(id)!); used.add(id); }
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
    const st = this.stat[side].get(p.id);
    return skaterFatigue(st?.toi ?? 0, p.stamina, FORECHECK_EFFECT[this.team(side).tactics.forecheck].fatigue) + Math.min(CONFIG.hitTollMax, CONFIG.hitToll * (st?.taken ?? 0));
  }

  /**
   * Hits in a stretch of play: every skater out there throws them at his own rate (per 60 minutes, from his real
   * numbers), more with an aggressive forecheck and in a rivalry, fewer sitting back. Defencemen retrieving pucks
   * take the most. Each hit he takes wears a player down a little more.
   */
  private throwHits(side: Side, ps: Agg[], opp: Agg[], seconds: number) {
    if (!opp.length) return;
    const other = this.other(side);
    const mult = HIT_FORECHECK[this.team(side).tactics.forecheck] * this.intensity;
    for (const p of ps) {
      if (!this.hitRng.chance((p.phys.hits60 / 3600) * seconds * mult)) continue;
      const v = this.hitRng.weightedPick(opp, (q) => (q.pos === "D" ? 1.35 : 1));
      this.statOf(side, p.id).hits++;
      const vs = this.statOf(other, v.id); vs.taken++;
      const big = this.hitRng.chance(CONFIG.bigHit * Math.sqrt(p.phys.hits60 / 5.6));
      if (big) vs.big++;
      // every hit goes in the stream (the 3D view shows them; the play-by-play only the big ones)
      this.emit({ clock: this.clock, period: this.period, type: "hit", team: this.team(side).id, byPlayer: p.id, onPlayer: v.id, ...(big ? { big: true as const } : {}) });
    }
  }
  private unitOffense(side: Side, sk: Agg[]): number {
    let num = 0, den = 0;
    for (const p of sk) { const w = p.pos === "D" ? 0.6 : 1; num += (p.offense - this.fatigue(side, p)) * w; den += w; }
    return (den ? num / den : 50) + (this.team(side).systemAdj ?? 0) + this.rally(side) + this.lift(side) + this.chemOf(side, sk) - (this.team(side).legs ?? 0);
  }
  private unitDefense(side: Side, sk: Agg[]): number {
    let num = 0, den = 0;
    for (const p of sk) { const w = p.pos === "D" ? 1 : 0.7; num += (p.defense - this.fatigue(side, p)) * w; den += w; }
    return (den ? num / den : 50) + (this.team(side).systemAdj ?? 0) + this.rally(side) + this.lift(side) + this.chemOf(side, sk) - (this.team(side).legs ?? 0);
  }
  /** Line chemistry of the forward line and the pair out there (weighted like the unit: a line counts more up front, a pair at the back). */
  private chemOf(side: Side, sk: Agg[]): number {
    const m = this.team(side).unitChem;
    if (!m || !m.size) return 0;
    const fw: PlayerId[] = [], dm: PlayerId[] = [];
    for (const p of sk) (p.pos === "D" ? dm : fw).push(p.id);
    const f = fw.length === 3 ? m.get("F:" + fw.sort((a, b) => a - b).join()) ?? 0 : 0;
    const d = dm.length === 2 ? m.get("D:" + dm.sort((a, b) => a - b).join()) ?? 0 : 0;
    return 0.6 * f + 0.4 * d;
  }
  /** Fresh legs and a calmer bench for a couple of minutes after a timeout. */
  private rally(side: Side): number {
    return this.clock < this.timeoutUntil[side] ? TIMEOUT.boost : 0;
  }
  /** A bench whose man just won a fight plays with a little more jump for a few minutes. */
  private lift(side: Side): number {
    return this.clock < this.liftUntil[side] ? CONFIG.fightLift : 0;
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

  private shiftKey: Record<Side, string> = { home: "", away: "" };
  /** For the 3D view: who's on the ice when it changes, and who has the puck as each possession starts (no dice: the game plays the same). */
  private tellShifts(attacking: Side, atk: Agg[], defending: Side, def: Agg[], rush: boolean) {
    for (const [side, ps] of [[attacking, atk], [defending, def]] as const) {
      const g = this.pulled[side] ? null : this.goalieOf(side).id;
      const key = `${ps.map((p) => p.id).join(",")}|${g}`;
      if (key === this.shiftKey[side]) continue;
      this.shiftKey[side] = key;
      this.emit({ clock: this.clock, period: this.period, type: "lineChange", team: this.team(side).id, unit: `${ps.length} skaters`, ids: ps.map((p) => p.id), goalie: g });
    }
    this.emit({ clock: this.clock, period: this.period, type: "possession", team: this.team(attacking).id, ...(rush ? { rush: true as const } : {}) });
  }

  // --- rotation + TOI -----------------------------------------------------

  /** A shift's length relative to the usual: 0.6 to 1.4. */
  private shiftJitter(): number { return 1 + CONFIG.shiftJitter * (2 * this.shiftRng.next() - 1); }

  private advanceRotation() {
    for (const side of ["home", "away"] as Side[]) {
      const r = this.rot[side];
      const dep = DEPLOYMENT_SHIFTS[this.team(side).tactics.deployment];
      // shifts run long or short (a whistle, a change on the fly), so lines don't stay locked against the same opposing line
      while (this.clock >= r.nextFwd) { r.fwd = (r.fwd + 1) % 4; r.shifts++; r.nextFwd += CONFIG.fwdShift * dep.fwd[r.fwd] * this.shiftJitter(); }
      while (this.clock >= r.nextDef) { r.def = (r.def + 1) % 3; r.nextDef += CONFIG.defShift * dep.def[r.def] * this.shiftJitter(); }
    }
  }

  /** Apply f to the on-ice numbers of everyone out there, the club, and the forward line and defence pair. */
  private onIceAll(side: Side, sk: Agg[], f: (o: OnIce) => void) {
    for (const p of sk) f(this.statOf(side, p.id).on);
    f(this.teamOn[side]);
    const fw: PlayerId[] = [], dm: PlayerId[] = [];
    for (const p of sk) (p.pos === "D" ? dm : fw).push(p.id);
    if (fw.length !== 3 || dm.length !== 2) return;
    for (const key of ["F:" + fw.sort((a, b) => a - b).join(), "D:" + dm.sort((a, b) => a - b).join()]) {
      let u = this.unitsOn[side].get(key);
      if (!u) { u = emptyOnIce(); this.unitsOn[side].set(key, u); }
      f(u);
    }
  }

  private accrueToi(side: Side, skaters: Agg[], seconds: number) {
    for (const p of skaters) this.statOf(side, p.id).toi += seconds;
    if (!this.pulled[side]) this.gstatOf(side, this.goalieOf(side).id).toi += seconds; // on the bench when pulled
  }

  // --- penalties ----------------------------------------------------------

  /** How readily the referees call one: more in the second period, fewer in the third, and the whistles go away late in a close game. */
  private refs(): number {
    const per = [0.96, 1.08, 0.96][this.period - 1] ?? 1;
    const late = this.period === 3 && this.clock >= 3 * CONFIG.periodLength - 180 && Math.abs(this.score.home - this.score.away) <= 1;
    return per * (late ? 0.6 : 1);
  }
  /** Referees even things up: the side that's been called more is a little less likely to be called next. */
  private evenUp(side: Side): number {
    return clamp(1 - 0.15 * (this.called[side] - this.called[this.other(side)]), 0.55, 1.6);
  }

  /** Into the box (and onto the record). counts: his side plays a man short. bench: a bench minor, on no one's record. */
  private sitOut(side: Side, offender: PlayerId, minutes: number, kind: Penalty["kind"], counts: boolean, pim = minutes, bench = false) {
    this.penalties[side].push({ offender, expiresAt: this.clock + minutes * 60, minutes, counts, kind });
    if (bench) this.benchPim[side] += pim; else this.statOf(side, offender).pim += pim;
  }
  /** A call that gives the other side a power play. */
  private powerPlayFor(side: Side) { this.ppCount[side]++; this.called[this.other(side)]++; }
  private penaltyEvent(side: Side, offender: PlayerId, minutes: number, infraction: string, extra: Partial<Extract<GameEvent, { type: "penalty" }>> = {}) {
    this.emit({ clock: this.clock, period: this.period, type: "penalty", team: this.team(side).id, offender, minutes, infraction, ...extra });
  }

  /** The defending side takes a penalty. Returns who has the puck next. */
  private drawPenalty(offendingSide: Side, defenders: Agg[], attackers: Agg[], transition: boolean): Side {
    const drawing = this.other(offendingSide);
    const inf = pickInfraction(INFRACTIONS, this.rng.next());
    let offender = this.rng.weightedPick(defenders, (p) => p.disc.pen * (p.pos === "D" ? inf.d ?? 1 : 1));
    if (inf.bench) { const fw = defenders.filter((p) => p.pos !== "D"); if (fw.length) offender = this.penRng.weightedPick(fw, () => 1); } // a forward serves it
    const drawer = inf.bench || inf.name === "Delay of game" ? undefined : this.penRng.weightedPick(attackers, (p) => p.disc.draw);
    if (drawer) this.statOf(drawing, drawer.id).pd++;
    const by = drawer ? { drawnBy: drawer.id } : {};
    // hauled down from behind on a breakaway: a penalty shot instead of a minor
    // (with their goalie pulled there's no one to shoot on: the goal is awarded)
    if (transition && inf.carrier && drawer && this.penRng.chance(CONFIG.penaltyShot)) {
      return this.pulled[offendingSide] ? this.awardedGoal(drawing, offendingSide, drawer, offender, inf.name) : this.penaltyShot(drawing, offendingSide, drawer, offender, inf.name);
    }
    const roll = this.penRng.next();
    if (inf.major && roll < inf.major) {
      // a major and a game misconduct: five minutes short, whatever happens, and he's gone
      this.sitOut(offendingSide, offender.id, 5, "major", true, 15);
      this.ejected[offendingSide].add(offender.id);
      this.powerPlayFor(drawing);
      this.answerUntil[drawing] = this.clock + 900; // someone will want a word with him... or a teammate
      this.penaltyEvent(offendingSide, offender.id, 5, inf.name, { kind: "major", ejected: true, ...by });
      return drawing;
    }
    const double = !!inf.double && roll < inf.double;
    const name = rivalryInfraction(inf.name, this.intensity);
    this.sitOut(offendingSide, offender.id, double ? 4 : 2, double ? "double" : "minor", true, double ? 4 : 2, !!inf.bench);
    this.powerPlayFor(drawing);
    this.penaltyEvent(offendingSide, offender.id, double ? 4 : 2, name, { ...(double ? { kind: "double" as const } : inf.bench ? { kind: "bench" as const } : {}), ...by });
    return drawing; // keep pressuring
  }

  /** The side with the puck takes one: goaltender interference, a hook or a high stick in the offensive zone. */
  private attackerPenalty(attacking: Side, atk: Agg[], def: Agg[]) {
    const defending = this.other(attacking);
    const inf = pickInfraction(ATTACKER_INFRACTIONS, this.penRng.next());
    const gi = inf.name === "Goaltender interference";
    const offender = this.penRng.weightedPick(atk, (p) => p.disc.pen * (gi && p.pos === "D" ? 0.25 : 1));
    const drawer = gi ? undefined : this.penRng.weightedPick(def, (p) => p.disc.draw);
    if (drawer) this.statOf(defending, drawer.id).pd++;
    const double = !!inf.double && this.penRng.chance(inf.double);
    this.sitOut(attacking, offender.id, double ? 4 : 2, double ? "double" : "minor", true);
    this.powerPlayFor(defending);
    this.penaltyEvent(attacking, offender.id, double ? 4 : 2, inf.name, { ...(double ? { kind: "double" as const } : {}), ...(drawer ? { drawnBy: drawer.id } : {}) });
  }

  /** After the whistle: shoving at the net, a minor each. At full strength they play 4-on-4; otherwise the minors just offset. */
  private scrum(atkSide: Side, atk: Agg[], def: Agg[]) {
    const defSide = this.other(atkSide);
    const pair = SCRUM_INFRACTIONS[this.penRng.weightedIndex(SCRUM_INFRACTIONS.map((x) => x[2]))];
    const w = (p: Agg) => p.disc.pen * (1 + 3 * p.disc.fight);
    const a = this.penRng.weightedPick(atk, w), d = this.penRng.weightedPick(def, w);
    const full = !this.activePenalties(atkSide).length && !this.activePenalties(defSide).length;
    const [ia, id] = this.penRng.chance(0.5) ? [pair[0], pair[1]] : [pair[1], pair[0]];
    this.sitOut(atkSide, a.id, 2, "minor", full); this.sitOut(defSide, d.id, 2, "minor", full);
    const tag = { offsetting: true as const, ...(full ? { fourOnFour: true as const } : {}) };
    this.penaltyEvent(atkSide, a.id, 2, ia, tag);
    this.penaltyEvent(defSide, d.id, 2, id, tag);
    if (this.penRng.chance(0.12)) { // one of them keeps at it: ten minutes to cool off
      const [side, p] = this.penRng.chance(0.5) ? [atkSide, a] : [defSide, d];
      this.sitOut(side, p.id, 10, "misc", false);
      this.penaltyEvent(side, p.id, 10, "Misconduct", { kind: "misconduct" });
    }
  }

  /** The gloves come off: five minutes each, no one short. The coach sends out his willing man, so it's the tough guys who go, whatever their minutes. */
  private fight() {
    // one side's willing man goes looking; someone on the other side answers
    const atkSide: Side = this.penRng.chance((this.toughness("home") + 0.05) / (this.toughness("home") + this.toughness("away") + 0.1)) ? "home" : "away";
    const defSide = this.other(atkSide);
    const pick = (side: Side, floor: number) => { const c = this.fighters(side); return c.length ? this.penRng.weightedPick(c, (p) => p.disc.fight + floor) : undefined; };
    const a = pick(atkSide, 0.01), d = pick(defSide, 0.04);
    if (!a || !d) return;
    const aWins = this.penRng.chance(1 / (1 + Math.exp(-(a.disc.fightSkill - d.disc.fightSkill) / 10)));
    this.fights++;
    this.sitOut(atkSide, a.id, 5, "misc", false); this.sitOut(defSide, d.id, 5, "misc", false);
    this.statOf(atkSide, a.id).fights++; this.statOf(defSide, d.id).fights++;
    this.penaltyEvent(atkSide, a.id, 5, "Fighting", { kind: "fight", with: d.id, ...(aWins ? { won: true as const } : {}) });
    this.penaltyEvent(defSide, d.id, 5, "Fighting", { kind: "fight", with: a.id, ...(!aWins ? { won: true as const } : {}) });
    this.liftUntil[aWins ? atkSide : defSide] = this.clock + 180;
    this.answerUntil = { home: -1, away: -1 }; // answered
    // the one who went looking for it: an instigator minor and a misconduct
    if (this.penRng.chance(CONFIG.instigator)) {
      const [side, p] = a.disc.fight >= d.disc.fight ? [atkSide, a] : [defSide, d];
      this.sitOut(side, p.id, 2, "minor", true);
      this.powerPlayFor(this.other(side));
      const late = this.period === 3 && this.clock >= 3 * CONFIG.periodLength - 300;
      this.penaltyEvent(side, p.id, 2, "Instigating", { kind: "instigator", ...(late ? { late: true as const } : {}) });
      this.sitOut(side, p.id, 10, "misc", false);
      this.penaltyEvent(side, p.id, 10, "Misconduct", { kind: "misconduct" });
    } else if (this.period === 3 && Math.abs(this.score.home - this.score.away) >= 3 && this.penRng.chance(0.25)) {
      // a message sent late in a lopsided game: misconducts all round
      for (const [side, p] of [[atkSide, a], [defSide, d]] as [Side, Agg][]) { this.sitOut(side, p.id, 10, "misc", false); this.penaltyEvent(side, p.id, 10, "Misconduct", { kind: "misconduct" }); }
    }
  }

  /** Who on the bench could go: dressed, healthy, not in the box. */
  private fighters(side: Side): Agg[] {
    const t = this.team(side), box = this.boxed(side);
    return this.dressed[side].pool.filter((id) => !this.injured.has(id) && !box.has(id)).map((id) => t.players.get(id)!).filter((p) => !p.isGoalie);
  }
  /** How tough a dressed lineup is: everyone's willingness to fight, added up. */
  private toughness(side: Side): number {
    return (this.tough[side] ??= this.dressed[side].pool.reduce((t, id) => t + (this.team(side).players.get(id)?.disc.fight ?? 0), 0));
  }
  private tough: Partial<Record<Side, number>> = {};

  /** Before the puck drops: a fight or a scrum, at 5-on-5. Returns true if play stopped for one. */
  private stoppage(attacking: Side, atk: Agg[], def: Agg[]): boolean {
    if (this.period >= 4 || atk.length !== 5 || def.length !== 5 || this.pulled.home || this.pulled.away) return false;
    if (this.activePenalties("home").length || this.activePenalties("away").length) return false;
    let p = CONFIG.fightBase * (this.toughness("home") + this.toughness("away") + 0.1) * this.intensity ** 2 * Math.pow(0.5, this.fights);
    if (this.period === 3 && Math.abs(this.score.home - this.score.away) >= 3) p *= 3; // a lopsided game turns ugly late
    if (this.clock < this.answerUntil.home || this.clock < this.answerUntil.away) p *= 6; // answering for a dirty hit
    if (this.penRng.chance(p)) { this.fight(); return true; }
    if (this.penRng.chance(CONFIG.scrum * this.intensity)) { this.scrum(attacking, atk, def); return true; }
    return false;
  }

  /** A penalty shot: the fouled player alone against the goalie. Returns who has the puck next. */
  private penaltyShot(shooting: Side, defending: Side, shooter: Agg, fouler: Agg, infraction: string): Side {
    this.penaltyEvent(defending, fouler.id, 0, infraction, { kind: "ps", drawnBy: shooter.id });
    const goalie = this.goalieOf(defending);
    const q = this.goalieRating(defending, goalie);
    const sp: ShotSpot = { x: 80 + this.penRng.int(0, 5), y: this.penRng.int(-5, 5), type: this.penRng.chance(0.3) ? "backhand" : "wrist" };
    const target = aimAt(this.penRng, sp, {}, shooter.shooting, goalie.gk);
    const nt = this.gstatOf(defending, goalie.id).nt, ti = NET_SPOTS.indexOf(target);
    this.statOf(shooting, shooter.id).sh++;
    this.gstatOf(defending, goalie.id).sa++;
    nt[ti]++;
    if (this.penRng.chance(clamp(CONFIG.psGoal + (shooter.finishing - goalieOnShot(q, goalie.gk, target, sp)) / 300, 0.15, 0.55))) {
      nt[5 + ti]++;
      this.scoreGoal(shooting, defending, shooter, [shooter], [], goalie, "EV", "high", sp, false, { penaltyShot: true, net: target });
      return this.faceoffAfterGoal();
    }
    this.gstatOf(defending, goalie.id).sv++;
    this.emit({ clock: this.clock, period: this.period, type: "shot", team: this.team(shooting).id, shooter: shooter.id, goalie: goalie.id, result: "save", danger: "high", x: sp.x, y: sp.y, shotType: sp.type, net: target, penaltyShot: true });
    return this.faceoff("NZ", defending); // stopped: the faceoff is at a dot in the end it was taken at
  }

  /** The foul a penalty shot would follow, with the goalie pulled: the goal is awarded to the man fouled (no shot, not on the goalie). */
  private awardedGoal(shooting: Side, defending: Side, shooter: Agg, fouler: Agg, infraction: string): Side {
    this.penaltyEvent(defending, fouler.id, 0, infraction, { kind: "awarded", drawnBy: shooter.id });
    const bA = this.baseCount(shooting), bD = this.baseCount(defending);
    const strength: Strength = bA > bD ? "PP" : bA < bD ? "PK" : "EV";
    this.scoreGoal(shooting, defending, shooter, [shooter], [], this.goalieOf(defending), strength, "high", { x: 84, y: 0, type: "wrist" }, true, { awarded: true });
    return this.faceoffAfterGoal();
  }

  /**
   * A goal goes up, and video review may take it back: offside on the way in, goaltender interference, a missed
   * stoppage. The defending bench's video coach gets a read on it and the coach challenges when it looks strong (a
   * failed challenge costs a minor, a second one a double minor); in the last minute and in overtime the league
   * reviews every goal itself. A goal against a bench you coach in a live game waits for your call when the video
   * coach sees something. Returns who has the puck next (the faceoff), or the scorers while your call is pending.
   */
  private goalOnReview(attacking: Side, defending: Side, shooter: Agg, goalie: Agg, sp: ShotSpot, f: ShotFlags, apply: () => void): Side {
    const read = readGoal(this.revRng, sp, f);
    const nullify = () => { this.statOf(attacking, shooter.id).sh--; this.gstatOf(defending, goalie.id).sa--; };
    const late = this.period >= 4 || (this.period === 3 && this.clock >= 3 * CONFIG.periodLength - 60);
    if (late) {
      const found = read.all.find((x) => x.flaw);
      if (found) { nullify(); this.reviewEvent(defending, shooter, sp, found.kind, true, "league"); }
      else apply();
      return this.faceoffAfterGoal();
    }
    const close = this.period === 3 && this.clock >= 3 * CONFIG.periodLength - 600 && Math.abs(this.score.home - this.score.away) <= 1;
    const edge = read.best.margin + (close ? 0.3 : 0) - 0.6 * this.failedChallenges[defending];
    const r: PendingReview = { side: defending, read: read.best, sure: posterior(read.best), ai: edge > 0, scorer: shooter.id, apply, nullify, sp, shooter };
    if (this.coached.has(defending) && r.sure >= 0.12) { this.reviewing = r; return attacking; }
    this.settle(r, r.ai);
    return this.faceoffAfterGoal();
  }
  private settle(r: PendingReview, challenge: boolean) {
    if (!challenge) { r.apply(); return; }
    if (r.read.flaw) { r.nullify(); this.reviewEvent(r.side, r.shooter, r.sp, r.read.kind, true, "coach"); return; }
    r.apply();
    this.reviewEvent(r.side, r.shooter, r.sp, r.read.kind, false, "coach");
    // an unsuccessful challenge: delay of game, a minor (a double minor after the first), served by a forward
    const double = this.failedChallenges[r.side]++ > 0;
    const fw = this.fighters(r.side).filter((p) => p.pos !== "D");
    const server = fw[0] ?? this.fighters(r.side)[0];
    if (!server) return;
    this.sitOut(r.side, server.id, double ? 4 : 2, double ? "double" : "minor", true, double ? 4 : 2, true);
    this.powerPlayFor(this.other(r.side));
    this.penaltyEvent(r.side, server.id, double ? 4 : 2, "Delay of game (unsuccessful challenge)", { kind: "bench" });
  }
  private reviewEvent(challenger: Side, shooter: Agg, sp: ShotSpot, kind: ReviewKind, overturned: boolean, by: "coach" | "league") {
    this.emit({ clock: this.clock, period: this.period, type: "review", team: this.team(challenger).id, scorer: shooter.id, kind, overturned, by, x: sp.x, y: sp.y, shotType: sp.type });
  }

  /** A power-play goal frees the earliest minor (a major runs its full five; a double minor's first half ends and the second starts fresh). */
  private endEarliestMinor(side: Side) {
    const p = this.activePenalties(side).filter((x) => x.kind === "minor" || x.kind === "double").sort((a, b) => a.expiresAt - b.expiresAt)[0];
    if (!p) return;
    p.expiresAt = p.kind === "double" && p.expiresAt - this.clock > 120 ? this.clock + 120 : this.clock;
  }

  // --- faceoff ------------------------------------------------------------

  /** Each side's best man on the dot among the skaters out there. */
  private faceoffTaker(side: Side): Agg {
    const my = this.skaterCount(side), opp = this.skaterCount(this.other(side));
    const sk = this.onIce(side, my, opp);
    return sk.reduce((best, p) => (p.faceoffs > best.faceoffs ? p : best), sk[0]);
  }

  /** A faceoff: in `zone` of the winner's (or, given `end`, at a dot in that side's defensive zone). */
  private faceoff(zone: Zone, end?: Side): Side {
    const h = this.faceoffTaker("home"), a = this.faceoffTaker("away");
    const homeWins = this.rng.chance(h.faceoffs / (h.faceoffs + a.faceoffs || 1));
    const winner: Side = homeWins ? "home" : "away";
    if (end) zone = winner === end ? "DZ" : "OZ";
    const taker = homeWins ? h : a;
    this.emit({ clock: this.clock, period: this.period, type: "faceoff", zone, winner: this.team(winner).id, loser: this.team(this.other(winner)).id, byPlayer: taker.id });
    return winner;
  }

  // --- one possession -----------------------------------------------------

  private possession(attacking: Side): Side {
    const defending = this.other(attacking);
    const transition = this.breakout === attacking; // won the puck in open play last time
    this.breakout = null;
    this.advanceRotation();
    this.updatePull();
    const extraAttacker = this.pulled[attacking];
    const emptyNet = this.pulled[defending];

    const myCount = this.skaterCount(attacking);
    const oppCount = this.skaterCount(defending);
    const bad = this.cond ? 1 - (this.cond.ice[Math.min(this.period, this.cond.ice.length) - 1] ?? 1) : 0; // outdoors: how far the ice is from perfect
    const atk = this.onIce(attacking, myCount, oppCount);
    const def = this.onIce(defending, oppCount, myCount);
    const goalie = this.goalieOf(defending);
    this.tellShifts(attacking, atk, defending, def, transition);

    const periodEnd = this.period >= 4 ? this.ot.length : CONFIG.periodLength;
    const localClock = this.clock - (this.period - 1) * CONFIG.periodLength - (this.period >= 4 ? 0 : 0);
    let dur = this.rng.int(CONFIG.possMin, CONFIG.possMax);
    if (this.ot3) dur = Math.max(CONFIG.possMin - 2, Math.round(dur * CONFIG.ot3Poss));
    const periodClockUsed = this.period >= 4 ? this.clock - 3 * CONFIG.periodLength - (this.period - 4) * this.ot.length : this.clock - (this.period - 1) * CONFIG.periodLength;
    dur = Math.min(dur, periodEnd - periodClockUsed);
    if (dur <= 0) return attacking;
    // a whistle first? the gloves come off, or a scrum at the net
    if (this.stoppage(attacking, atk, def)) return this.faceoff("NZ");

    this.accrueToi(attacking, atk, dur);
    this.accrueToi(defending, def, dur);
    this.throwHits(attacking, atk, def, dur);
    this.throwHits(defending, def, atk, dur);
    const even5 = atk.length === 5 && def.length === 5 && !extraAttacker && !emptyNet;
    if (even5) { this.onIceAll(attacking, atk, (o) => { o.toi += dur; }); this.onIceAll(defending, def, (o) => { o.toi += dur; }); }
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
    // odd-man rushes: the defending side's pinching and forechecking make the attacker's chances more dangerous
    const rushAgainst = defStyle.rushAgainst + forecheck.rushAgainst;

    // penalties: the defending side hooks and holds, more so an aggressive forecheck and an undisciplined group, against
    // quick puck carriers; the referees call fewer late in a close game (and in overtime) and even things up; and now and
    // then the side with the puck takes one
    {
      const avg = (ps: Agg[], f: (p: Agg) => number) => (ps.length ? ps.reduce((t, p) => t + f(p), 0) / ps.length : 1);
      const refs = this.refs() * (this.period >= 4 ? CONFIG.otPenalty : 1);
      if (this.rng.chance((CONFIG.penaltyBase + Math.max(0, diff) * 0.0004) * forecheck.penalty * this.intensity * refs * this.evenUp(defending) * avg(def, (p) => p.disc.pen) * Math.sqrt(avg(atk, (p) => p.disc.draw)))) {
        return this.drawPenalty(defending, def, atk, transition);
      }
      if (this.penRng.chance(CONFIG.attackerPenalty * this.intensity * refs * this.evenUp(attacking) * avg(atk, (p) => p.disc.pen))) {
        this.attackerPenalty(attacking, atk, def);
        return defending;
      }
    }

    // shot attempt?
    const pAttempt = clamp01(
      CONFIG.shotAttemptBase + diff * CONFIG.shotAttemptPerDiff + (strength === "PP" ? 0.12 : strength === "PK" ? -0.12 : 0)
      + (strength === "EV" ? atkStyle.attempt + defStyle.oppAttempt + forecheck.oppAttempt - MATCHUP.forecheckAttempt * fcEdge - MATCHUP.trapAttempt * trapEdge : 0)
      + (extraAttacker ? CONFIG.extraAttackerAttempt : 0) + (emptyNet ? CONFIG.emptyNetAttempt : 0) + (this.ot3 ? CONFIG.ot3Attempt : 0),
    ) * (1 - ICE.attempt * bad); // bad ice: the puck bounces over sticks and plays die
    if (!this.rng.chance(clamp01(pAttempt * this.stateOfPlay(attacking)))) {
      if (this.rng.chance(forecheck.takeaway * (1 + 0.4 * fcEdge))) {
        const taker = this.rng.weightedPick(def, (p) => p.defense);
        this.emit({ clock: this.clock, period: this.period, type: "takeaway", team: this.team(defending).id, byPlayer: taker.id });
      }
      this.breakout = defending;
      return defending; // turnover
    }

    // at an empty net, whoever has the puck shoots; otherwise the shooters get the puck
    const shooter = emptyNet
      ? atk[this.rng.int(0, atk.length - 1)]
      : this.rng.weightedPick(atk, (p) => (p.pos === "D" ? CONFIG.dShooter : 1) * Math.pow((p.shooting + p.finishing) / 150, CONFIG.shooterExp) * shotAppetite(p));
    const dman = shooter.pos === "D";
    // off the rush? a possession won in open play, against a side caught pinching or forechecking, with the legs to go
    const legs = (ps: Agg[]) => ps.reduce((t, p) => t + p.skating, 0) / (ps.length || 1);
    const rush = transition && !emptyNet && this.spotRng.chance(clamp(CONFIG.rushBase + 1.5 * rushAgainst + (legs(atk) - legs(def)) / 50, 0.1, 0.65));
    const flags: ShotFlags = rush ? { rush: true } : {};
    const tags = rush ? { rush: true as const } : {};
    // advanced stats for the attempt (no dice: replays stay the same)
    const shotAdv = (result: ShotResult, danger: Danger, sp: ShotSpot, who: Agg = shooter, f: ShotFlags = flags) => {
      if (emptyNet) return;
      const xg = xgOf(result, sp, even5 || strength !== "EV" ? strength : "EVO", danger, f);
      const st = this.statOf(attacking, who.id); st.icf++; st.ixg += xg;
      this.xgFor[attacking] += xg;
      if (result !== "block") { const zi = zoneIndex(sp); st.z[zi]++; if (result === "goal") st.z[8 + zi]++; st.t[SHOT_TYPES.indexOf(sp.type)]++; }
      if (result === "goal") { st.ig++; this.xgGoals[attacking]++; }
      if (result !== "block") this.gstatOf(defending, goalie.id).xga += xg;
      if (!even5) return;
      const onGoal = result === "save" || result === "goal", goal = result === "goal";
      this.onIceAll(attacking, atk, (o) => { o.cf++; o.xgf += xg; if (onGoal) o.sf++; if (goal) o.gf++; });
      this.onIceAll(defending, def, (o) => { o.ca++; o.xga += xg; if (onGoal) o.sa++; if (goal) o.ga++; });
    };

    // blocked?
    if (this.rng.chance(CONFIG.blockBase + this.unitBlock(def) + (dman ? CONFIG.dBlocked : 0))) {
      const blocker = this.rng.weightedPick(def, (p) => p.phys.blocks60); // the real shot blockers get in front of it
      this.statOf(defending, blocker.id).blocks++;
      const sp = emptyNet ? sampleEmptyNetShot(this.spotRng) : sampleShot(this.spotRng, "block", dman, shooter.style, rush);
      shotAdv("block", "low", sp);
      this.emit({ clock: this.clock, period: this.period, type: "shot", team: this.team(attacking).id, shooter: shooter.id, goalie: goalie.id, result: "block", danger: "low", x: sp.x, y: sp.y, shotType: sp.type, blocker: blocker.id, ...tags });
      const next = this.rng.chance(0.6) ? defending : attacking;
      if (next === defending) this.breakout = defending;
      return next;
    }
    // missed net? (long shots at an empty net miss — and ice it — more often)
    if (this.rng.chance(CONFIG.missBase + ICE.miss * bad + (emptyNet ? CONFIG.emptyNetMiss : 0))) {
      const missDanger = shooterGrade(this.spotRng, dangerOf(diff, this.rng, rushAgainst), dman);
      const sp = emptyNet ? sampleEmptyNetShot(this.spotRng) : sampleShot(this.spotRng, missDanger, dman, shooter.style, rush);
      shotAdv("miss", missDanger, sp);
      this.emit({ clock: this.clock, period: this.period, type: "shot", team: this.team(attacking).id, shooter: shooter.id, goalie: goalie.id, result: "miss", danger: missDanger, x: sp.x, y: sp.y, shotType: sp.type, ...tags });
      const next = this.rng.chance(0.5) ? defending : attacking;
      if (next === defending) this.breakout = defending;
      return next;
    }

    // shot on an empty net: almost always in (a defender occasionally gets back to the line)
    if (emptyNet) {
      this.statOf(attacking, shooter.id).sh++;
      if (this.rng.chance(CONFIG.emptyNetGoal)) {
        this.scoreGoal(attacking, defending, shooter, atk, def, goalie, strength, "high", sampleEmptyNetShot(this.spotRng), true);
        return this.faceoffAfterGoal();
      }
      return defending;
    }

    // shot on goal
    this.statOf(attacking, shooter.id).sh++;
    this.gstatOf(defending, goalie.id).sa++;
    const danger = shooterGrade(this.spotRng, dangerOf(diff, this.rng, rushAgainst), dman);
    // where it came from and what kind of shot: a closer, straighter look (or a tip) beats a long one from a bad angle
    const sp = sampleShot(this.spotRng, danger, dman, shooter.style, rush);
    const ppTerm = strength === "PP" ? CONFIG.ppGoalBonus * (1 + (this.team(attacking).specialTeams ?? 0) - (this.team(defending).specialTeams ?? 0)) : strength === "PK" ? -CONFIG.pkGoalPenalty : 0;
    // where on the net it's aimed, and how this goalie stands up to it there
    const target = aimAt(this.spotRng, sp, flags, shooter.shooting, goalie.gk);
    const goalieTerm = (goalieOnShot(this.goalieRating(defending, goalie), goalie.gk, target, sp, flags) - GOALIE_AVG) * CONFIG.goalieSkill;
    const net = (t: NetSpot, goal: boolean) => { const n = this.gstatOf(defending, goalie.id).nt, i = NET_SPOTS.indexOf(t); n[i]++; if (goal) n[5 + i]++; };
    let pGoal = (
      CONFIG.goalBase +
      (shooter.finishing - SHOOTER_AVG) * CONFIG.shooterSkill -
      goalieTerm +
      diff * CONFIG.goalPerDiff +
      ppTerm
    ) * CONFIG.gradeGoal[danger] * spotFactor(sp, danger) * (rush ? CONFIG.rushGoal : 1) * spotGoal(target, sp, flags) * (1 + ICE.goal * bad) * (this.ot3 ? CONFIG.ot3Goal : 1);
    pGoal = clamp(pGoal, 0.01, 0.45);

    if (this.rng.chance(pGoal)) {
      return this.goalOnReview(attacking, defending, shooter, goalie, sp, flags, () => {
        shotAdv("goal", danger, sp);
        net(target, true);
        this.scoreGoal(attacking, defending, shooter, atk, def, goalie, strength, danger, sp, false, { rush, net: target });
      });
    }
    // save
    shotAdv("save", danger, sp);
    net(target, false);
    this.gstatOf(defending, goalie.id).sv++;
    this.emit({ clock: this.clock, period: this.period, type: "shot", team: this.team(attacking).id, shooter: shooter.id, goalie: goalie.id, result: "save", danger, x: sp.x, y: sp.y, shotType: sp.type, net: target, ...tags });

    // a rebound: sometimes the save kicks out a second chance in tight (the location stream's dice, so the rest of the game's stay put)
    const pRebound = clamp(CONFIG.reboundBase * (shotDistance(sp) > 35 ? 1.3 : 1) * reboundFactor(goalie.gk, target) * (1 + ICE.rebound * bad), 0.005, 0.15);
    if (this.spotRng.chance(pRebound)) {
      // whoever is around the net: forwards, the net-front kind most of all
      const pool = atk.some((p) => p.pos !== "D") ? atk.filter((p) => p.pos !== "D") : atk;
      const weight = (p: Agg) => 0.3 + p.style.inside;
      let v = this.spotRng.next() * pool.reduce((t, p) => t + weight(p), 0), who = pool[0];
      for (const p of pool) { v -= weight(p); if (v < 0) { who = p; break; } }
      const rsp = sampleRebound(this.spotRng, who.style);
      const rf: ShotFlags = { rebound: true };
      const ev = { clock: this.clock, period: this.period, type: "shot" as const, team: this.team(attacking).id, shooter: who.id, goalie: goalie.id, danger: "high" as const, x: rsp.x, y: rsp.y, shotType: rsp.type, rebound: true as const };
      if (this.spotRng.chance(CONFIG.reboundMiss)) {
        shotAdv("miss", "high", rsp, who, rf);
        this.emit({ ...ev, result: "miss" });
      } else {
        this.statOf(attacking, who.id).sh++;
        this.gstatOf(defending, goalie.id).sa++;
        const t2 = aimAt(this.spotRng, rsp, rf, who.shooting, goalie.gk);
        const g2 = (goalieOnShot(this.goalieRating(defending, goalie), goalie.gk, t2, rsp, rf) - GOALIE_AVG) * CONFIG.goalieSkill;
        const p2 = clamp((CONFIG.goalBase + (who.finishing - SHOOTER_AVG) * CONFIG.shooterSkill - g2 + ppTerm) * CONFIG.gradeGoal.high * spotFactor(rsp, "high") * CONFIG.reboundGoal * spotGoal(t2, rsp, rf), 0.02, 0.6);
        if (this.spotRng.chance(p2)) {
          return this.goalOnReview(attacking, defending, who, goalie, rsp, rf, () => {
            shotAdv("goal", "high", rsp, who, rf);
            net(t2, true);
            this.scoreGoal(attacking, defending, who, atk, def, goalie, strength, "high", rsp, false, { rebound: true, assistRng: this.spotRng, firstAssist: shooter.id, net: t2 });
          });
        }
        shotAdv("save", "high", rsp, who, rf);
        net(t2, false);
        this.gstatOf(defending, goalie.id).sv++;
        this.emit({ ...ev, result: "save", net: t2 });
      }
    }
    return this.rng.chance(0.35) ? attacking : defending; // the puck stays in the zone sometimes
  }

  private unitBlock(def: Agg[]): number {
    const avg = def.reduce((s, p) => s + p.shotBlocking, 0) / (def.length || 1);
    return (avg - 60) * 0.002;
  }

  private scoreGoal(attacking: Side, defending: Side, shooter: Agg, atk: Agg[], def: Agg[], goalie: Agg, strength: Strength, danger: "low" | "med" | "high", sp: ShotSpot, emptyNet = false,
    opts: { rebound?: boolean; rush?: boolean; assistRng?: Rng; firstAssist?: PlayerId; net?: NetSpot; penaltyShot?: boolean; awarded?: boolean } = {}) {
    this.score[attacking]++;
    this.statOf(attacking, shooter.id).g++;
    if (!emptyNet) this.gstatOf(defending, goalie.id).ga++; // empty-net goals aren't on the goalie
    if (strength === "PP") { this.pGoals[attacking]++; this.endEarliestMinor(defending); }
    this.manualPull = { home: null, away: null }; // after a goal the goalie goes back by the book

    // assists: 0–2, weighted by passing/offIQ of the other attackers
    const helpers = atk.filter((p) => p.id !== shooter.id);
    const assists: PlayerId[] = [];
    const passWeight = (p: Agg) => (p.pos === "D" ? CONFIG.dPasser : 1) * Math.pow((p.passing + p.offensiveIQ) / 150, CONFIG.passerExp) * Math.pow(shotAppetite(p), -CONFIG.assistAppetite);
    const ar = opts.assistRng ?? this.rng; // a rebound's assists come from the location stream, like the rebound itself
    const first = opts.firstAssist != null && opts.firstAssist !== shooter.id ? helpers.find((p) => p.id === opts.firstAssist) : undefined;
    if (first) {
      // a rebound goal: the first assist is the shot that made it
      assists.push(first.id); this.statOf(attacking, first.id).a++;
      const rest = helpers.filter((p) => p.id !== first.id);
      if (rest.length && ar.chance(CONFIG.assist2)) {
        const a2 = ar.weightedPick(rest, passWeight);
        assists.push(a2.id); this.statOf(attacking, a2.id).a++;
      }
    } else if (helpers.length && ar.chance(CONFIG.assist1)) {
      const a1 = ar.weightedPick(helpers, passWeight);
      assists.push(a1.id); this.statOf(attacking, a1.id).a++;
      const rest = helpers.filter((p) => p.id !== a1.id);
      if (rest.length && ar.chance(CONFIG.assist2)) {
        const a2 = ar.weightedPick(rest, passWeight);
        assists.push(a2.id); this.statOf(attacking, a2.id).a++;
      }
    }

    // plus/minus at even strength (not on a penalty shot)
    if (strength === "EV" && !opts.penaltyShot && !opts.awarded) {
      for (const p of atk) this.statOf(attacking, p.id).pm++;
      for (const p of def) this.statOf(defending, p.id).pm--;
    }

    this.emit({ clock: this.clock, period: this.period, type: "goal", team: this.team(attacking).id, scorer: shooter.id, assists, goalie: goalie.id, strength, danger, x: sp.x, y: sp.y, shotType: sp.type, ...(emptyNet ? { emptyNet: true } : {}), ...(opts.rebound ? { rebound: true as const } : {}), ...(opts.rush ? { rush: true as const } : {}), ...(opts.net ? { net: opts.net } : {}), ...(opts.penaltyShot ? { penaltyShot: true as const } : {}), ...(opts.awarded ? { awarded: true as const } : {}) });
  }

  private faceoffAfterGoal(): Side {
    this.benchTimeouts();
    return this.faceoff("NZ");
  }

  /**
   * Did the referee blow the whistle at the end of this possession? Goalies freeze a little over four saves in ten, a shot
   * wide now and then goes out of play, dump-ins get iced and zone entries go offside, and every penalty stops play
   * (once the offending side touches the puck). A faceoff follows: in the end of the club responsible, or for offside
   * at the neutral-zone dot outside the blue line. About 50 whistles a game: with the period starts and the goals,
   * close to the NHL's 58 faceoffs. Its own dice and no effect on who has the puck next: every game plays out the same.
   */
  private whistle(from: number) {
    const evs = this.events;
    let poss: TeamId | undefined, last: GameEvent | undefined;
    for (let i = from; i < evs.length; i++) {
      const e = evs[i];
      if (e.type === "faceoff" || e.type === "goal" || e.type === "periodEnd" || e.type === "gameEnd") return; // already stopped
      if (e.type === "possession") poss = e.team;
      if (e.type === "shot" || e.type === "penalty" || e.type === "takeaway") last = e;
    }
    if (!poss) return;
    const sideOf = (id: TeamId): Side => (id === this.home.id ? "home" : "away");
    const atk = sideOf(poss), def = this.other(atk);
    const r = this.whistleRng.next();
    let reason: Whistle | null = null, by: Side = atk, end: Side | null = null; // end: whose defensive zone the faceoff is in (null: neutral zone)
    if (last?.type === "penalty") { reason = "penalty"; by = sideOf(last.team); end = by; }
    else if (last?.type === "shot") {
      if (last.result === "save" && r < 0.43) { reason = "frozen"; by = def; end = def; }
      else if ((last.result === "miss" && r < 0.15) || (last.result === "block" && r < 0.06)) { reason = "out"; by = def; end = def; }
    } else if (!last) {
      // the possession died without a shot or a takeaway: a dump-in iced, or an entry offside
      if (r < 0.13) { reason = "icing"; by = atk; end = atk; }
      else if (r < 0.23) { reason = "offside"; by = atk; end = null; }
    }
    if (!reason) return;
    this.emit({ clock: this.clock, period: this.period, type: "whistle", team: this.team(by).id, reason });
    this.benchTimeouts(reason === "icing" ? by : null);
    const h = this.faceoffTaker("home"), a = this.faceoffTaker("away");
    if (!h || !a) return;
    const winner: Side = this.whistleRng.chance(h.faceoffs / (h.faceoffs + a.faceoffs || 1)) ? "home" : "away";
    const zone: Zone = end == null ? "NZ" : winner === end ? "DZ" : "OZ";
    this.emit({ clock: this.clock, period: this.period, type: "faceoff", zone, winner: this.team(winner).id, loser: this.team(this.other(winner)).id, byPlayer: (winner === "home" ? h : a).id });
  }

  // --- period / game flow -------------------------------------------------

  private *runPeriod(length: number): Generator<void, boolean, void> {
    // returns true if a sudden-death goal ended the game (OT)
    const startScore = { ...this.score };
    const periodStart = this.clock;
    this.sceneNotes(0);
    let possessor = this.faceoff("NZ");
    while (this.clock - periodStart < length) {
      const before = this.score.home + this.score.away;
      const from = this.events.length;
      possessor = this.possession(possessor);
      if (!this.reviewing && this.clock - periodStart < length) this.whistle(from);
      if (this.cond) this.sceneNotes(this.clock - periodStart);
      if (this.reviewing) { yield; possessor = this.faceoffAfterGoal(); } // a goal against your bench: wait for your call, then the faceoff
      if (this.period >= 4 && this.score.home + this.score.away > before) return true; // OT sudden death
      yield;
    }
    this.periodScores.push({ home: this.score.home - startScore.home, away: this.score.away - startScore.away });
    return false;
  }

  /** The conditions' notes due by this second of the period (no dice: the game plays the same). */
  private sceneNotes(into: number) {
    this.cond?.notes?.forEach((n, i) => {
      if (n.period !== this.period || n.at > into || this.noted.has(i)) return;
      this.noted.add(i);
      this.emit({ clock: this.clock, period: this.period, type: "note", text: n.text });
    });
  }

  /** Play the whole game. */
  run(): SimResult {
    this.advance(Infinity);
    return this.final!;
  }

  /** Play on until the game clock reaches `until` (or the game ends). */
  advance(until: number) {
    this.flow ??= this.play();
    while (!this.final && this.clock < until && !(this.holdBreaks && this.atBreak) && !this.reviewing) this.step();
  }
  private steps = 0;
  private step() { this.steps++; const step = this.flow!.next(); if (step.done) this.final = step.value; }
  /** How far the game has been played, in steps: a coach's call made now can be replayed at exactly this point. */
  get stepCount() { return this.steps; }
  /** Rebuild a game after a reload: play to exactly step `n` (the saved calls, made in order, put back the breaks and reviews). */
  replayTo(n: number) {
    this.flow ??= this.play();
    while (!this.final && this.steps < n) this.step();
  }

  /** Live games: stop at every intermission until `resume()`. */
  holdAtBreaks() { this.holdBreaks = true; }
  /** At an intermission (a period just ended and the next hasn't started). */
  get onBreak() { return this.holdBreaks && (this.atBreak || !!this.reviewing) && !this.final; }
  /** Play on (a review still waiting on your call goes the way the AI would have called it). */
  resume() { this.atBreak = false; if (this.reviewing) this.decideChallenge(this.reviewing.ai); }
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
  /** Challenges against this bench are the coach's own call: the game stops on a goal against it when the video coach sees something. */
  coachChallenges(side: CoachSide) { this.coached.add(side); }
  /** This bench's timeout is the coach's own call too: it's never taken for them. */
  ownTimeout(side: CoachSide) { this.ownTimeouts.add(side); }
  /** A goal against your bench, waiting on your call: what the video coach saw and how sure he is (0-1). */
  get pendingReview() {
    const r = this.reviewing;
    return r ? { side: r.side, team: this.team(this.other(r.side)).id, scorer: r.scorer, kind: r.read.kind, sure: r.sure, failed: this.failedChallenges[r.side], aiWould: r.ai } : null;
  }
  /** Your call on the goal: challenge it, or let it stand. */
  decideChallenge(challenge: boolean) {
    const r = this.reviewing;
    if (!r) return;
    this.reviewing = null;
    this.settle(r, challenge);
  }

  /** Play's stopped: does either coach call his timeout? (A club you're coaching leaves it to you; one that's just iced the puck may not.) */
  private benchTimeouts(iced: Side | null = null) {
    for (const side of ["home", "away"] as Side[]) {
      const r = this.timeoutRng.next();
      if (this.timeoutUsed[side] || this.ownTimeouts.has(side) || side === iced) continue;
      if (r < this.timeoutChance(side)) { this.callTimeout(side); return; }
    }
  }
  private timeoutChance(side: Side): number {
    const C = TIMEOUT_CALL;
    if (this.period >= 4) return C.overtime;
    const lead = this.score[side] - this.score[this.other(side)], left = 3 * CONFIG.periodLength - this.clock;
    // a run against them: the last goals all the other club's, close together, and the latest one just now
    let run = 0;
    for (let i = this.events.length - 1; i >= 0 && this.events[i].clock >= this.clock - C.run.seconds; i--) { const e = this.events[i]; if (e.type !== "goal") continue; if (!run && e.clock !== this.clock || e.team === this.team(side).id) break; run++; }
    const stop = run >= C.run.goals ? C.run.chance : 0;
    if (left > 300) return stop;
    const late = left <= 120;
    if (lead < 0) { const b = C.behind[-lead]; return Math.max(stop, b ? (late ? b.last2 : b.last5) : 0); }
    return Math.max(stop, late ? (lead === 0 ? C.level : lead === 1 ? C.ahead : 0) : 0);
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
        if (!this.ot.untilGoal || p >= 12) { this.shootoutNext = true; this.atBreak = true; yield; this.shootoutNext = false; /* (the coaches name their shooters) */ this.shootout(this.ot.shootoutRounds || 3); endedIn = "SO"; break; }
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

  private shootoutNext = false; // overtime's over and it's still tied: the shootout's next
  private soOrder: Partial<Record<Side, PlayerId[]>> = {}; // a coach's order for tonight's shootout
  /** Everyone who can shoot in a shootout, in the order they'd go: the coach's order (tonight's if he's set one, or his lineup's), then the best finishers left. Only men dressed tonight, and nobody still in the penalty box when overtime ended (as the rules have it). */
  private shooters(side: Side): Agg[] {
    const t = this.team(side), ok = (id: PlayerId) => !this.injured.has(id) && !!t.players.get(id) && !t.players.get(id)!.isGoalie;
    const box = this.boxed(side), on = this.dressed[side].pool.filter((id) => ok(id) && !box.has(id)), can = on.length ? on : t.skaterPool.filter(ok);
    const order = [...new Set(this.soOrder[side] ?? t.lineup.shootout ?? [])].filter((id) => can.includes(id));
    const rest = can.filter((id) => !order.includes(id)).map((id) => t.players.get(id)!).sort((a, b) => b.finishing - a.finishing);
    return [...order.map((id) => t.players.get(id)!), ...rest];
  }
  private soChance(sh: Agg, g: number) { return clamp(0.33 + (sh.finishing - g) / 300, 0.1, 0.6); }
  /** Live games: stopped after overtime, before the shootout. */
  get beforeShootout() { return this.onBreak && this.shootoutNext; }
  /** The shootout as this bench sees it: who can shoot, in the order they'd go, with each man's chance on their goalie, and how many the coach has named. */
  shootoutBench(side: CoachSide) {
    const them = this.other(side), g = this.goalieOf(them), rating = this.goalieRating(them, g), all = this.shooters(side);
    const named = (this.soOrder[side] ?? this.team(side).lineup.shootout ?? []).filter((id) => all.some((p) => p.id === id)).length;
    return { named, rounds: this.ot.shootoutRounds || 3, first: side === "home", goalie: { id: g.id, name: g.name }, out: [...this.boxed(side)].map((id) => ({ name: this.team(side).players.get(id)?.name ?? "", box: this.penalties[side].some((p) => p.offender === id && p.expiresAt > this.clock) })).filter((x) => x.name), shooters: all.map((p) => ({ id: p.id, name: p.name, pos: p.pos, finishing: Math.round(p.finishing), chance: this.soChance(p, rating) })) };
  }
  /** Name tonight's shooters, in order (after them, the best finishers left). */
  setShooters(side: CoachSide, ids: PlayerId[]) { this.soOrder[side] = [...ids]; }

  private shootout(rounds = 3) {
    // three rounds in the NHL, five internationally, then sudden death
    const hShoot = this.shooters("home"), aShoot = this.shooters("away");
    const hG = this.goalieOf("home"), aG = this.goalieOf("away");
    let hGoals = 0, aGoals = 0, round = 0;
    const attempt = (sh: Agg, g: number) => this.rng.chance(this.soChance(sh, g));
    const hQ = this.goalieRating("home", hG), aQ = this.goalieRating("away", aG);
    // the home side shoots first; the regulation rounds stop as soon as one side can't be caught (sudden death
    // rounds are always shot in full). Both attempts are drawn every round all the same, so the dice fall as before.
    let hTaken = 0, aTaken = 0;
    const settled = () => round < rounds && (hGoals > aGoals + (rounds - aTaken) || aGoals > hGoals + (rounds - hTaken));
    while (round < rounds || hGoals === aGoals) {
      const hs = hShoot[round % hShoot.length], as = aShoot[round % aShoot.length];
      const hIn = attempt(hs, aQ), aIn = attempt(as, hQ);
      if (!settled()) {
        hTaken++; if (hIn) hGoals++;
        this.emit({ clock: this.clock, period: this.period + 1, type: "shootout", team: this.home.id, shooter: hs.id, goalie: aG.id, scored: hIn });
      }
      if (!settled()) {
        aTaken++; if (aIn) aGoals++;
        this.emit({ clock: this.clock, period: this.period + 1, type: "shootout", team: this.away.id, shooter: as.id, goalie: hG.id, scored: aIn });
      }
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
      skaters.push({ id, name: agg.name, pos: agg.pos, goals: s.g, assists: s.a, points: s.g + s.a, shots: s.sh, hits: s.hits, blocks: s.blocks, pim: s.pim, plusMinus: s.pm, toiSeconds: Math.round(s.toi), ...(s.pd ? { pd: s.pd } : {}), ...(s.fights ? { fights: s.fights } : {}), ...(s.taken ? { taken: s.taken } : {}), ...(s.big ? { bigTaken: s.big } : {}), adv: { ...roundOn(s.on), icf: s.icf, ixg: r3(s.ixg), ig: s.ig, z: s.z, t: s.t } });
    }
    // the decision goes to the goalie who played the most (a pulled starter gets none)
    const most = [...this.gstat[side].entries()].filter(([, g]) => g.toi > 0).sort((a, b) => b[1].toi - a[1].toi)[0]?.[0];
    for (const [id, g] of this.gstat[side]) {
      if (g.toi <= 0) continue;
      const agg = t.players.get(id)!;
      goalies.push({
        id, name: agg.name, shotsAgainst: g.sa, saves: g.sv, goalsAgainst: g.ga, toiSeconds: Math.round(g.toi),
        decision: id !== most ? null : won ? "W" : endedIn === "REG" ? "L" : "OTL",
        xga: r3(g.xga),
        net: g.nt,
      });
    }
    faceoffWins = this.events.filter((e) => e.type === "faceoff" && e.winner === t.id).length;
    skaters.sort((a, b) => b.points - a.points || b.toiSeconds - a.toiSeconds);

    return {
      teamId: t.id,
      goals: side === "home" ? this.score.home : this.score.away,
      shots, hits, blocks, pim: pim + this.benchPim[side],
      powerPlays: this.ppCount[side],
      powerPlayGoals: this.pGoals[side],
      faceoffWins,
      skaters, goalies,
      xg: r3(this.xgFor[side]),
      xgGoals: this.xgGoals[side],
      adv: roundOn(this.teamOn[side]),
      units: Object.fromEntries([...this.unitsOn[side]].map(([k, o]) => [k, roundOn(o)])),
    };
  }
}

// ---------------------------------------------------------------------------
// helpers
// ---------------------------------------------------------------------------

const clamp = (x: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, x));
const clamp01 = (x: number) => clamp(x, 0, 1);

function dangerOf(diff: number, rng: Rng, rush = 0): "low" | "med" | "high" {
  const r = rng.next() + diff * CONFIG.dangerPerDiff + rush;
  return r > 0.8 ? "high" : r > 0.45 ? "med" : "low";
}

/** In a heated game the clutch-and-grab calls turn into roughing (no extra dice, so replays still match). */
function rivalryInfraction(inf: string, intensity: number): string {
  return intensity >= 1.1 && (inf === "Holding" || inf === "Interference") ? "Roughing" : inf;
}

