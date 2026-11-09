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
 * Tuning constants live in CONFIG and were calibrated against NHL averages
 * (~3.0 goals, ~30 shots on goal, ~9.5% shooting, ~3.3 power plays per team).
 */
import type { Lineup, PlayerId, TeamId, Position, SkaterAttributes, GoalieAttributes, Handedness } from "../types.ts";
import { skaterOffense, skaterDefense, goalieQuality } from "../playerPower.ts";
import { Rng } from "./rng.ts";
import {
  DEFAULT_TACTICS, STYLE_EFFECT, FORECHECK_EFFECT, DEPLOYMENT_SHIFTS, starterFatigue, skaterFatigue,
  type Tactics, type Style,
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
  skaterPool: PlayerId[]; // all skaters, best-first (fallback filling)
  tactics: Tactics;
  /** Quality penalty to the lineup's starter from their workload (see tactics). */
  starterFatigue: { id: PlayerId | null; penalty: number };
}

/** Precomputed per-player aggregates the engine consumes. */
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
}

export function makeSimTeam(id: TeamId, name: string, roster: SimRosterPlayer[], lineup: Lineup, tactics: Tactics = DEFAULT_TACTICS): SimTeam {
  const players = new Map<PlayerId, Agg>();
  for (const p of roster) {
    const s = p.skater;
    const g = p.goalie;
    players.set(p.id, {
      id: p.id,
      name: p.name,
      pos: p.pos,
      isGoalie: p.pos === "G",
      offense: s ? skaterOffense(s) : 0,
      defense: s ? skaterDefense(s) : 0,
      shooting: s?.shooting ?? 0,
      finishing: s?.finishing ?? 0,
      passing: s?.passing ?? 0,
      offensiveIQ: s?.offensiveIQ ?? 0,
      faceoffs: s?.faceoffs ?? 40,
      discipline: s?.discipline ?? 70,
      shotBlocking: s?.shotBlocking ?? 50,
      goalie: g ? goalieQuality(g) : 0,
      stamina: (s?.stamina ?? g?.stamina) ?? 70,
    });
  }
  const skaterPool = [...players.values()]
    .filter((p) => !p.isGoalie)
    .sort((a, b) => b.offense + b.defense - (a.offense + a.defense))
    .map((p) => p.id);
  const starter = lineup.starter != null ? players.get(lineup.starter) : undefined;
  return {
    id, name, lineup, players, skaterPool, tactics,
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
  shotAttemptBase: 0.5,
  shotAttemptPerDiff: 0.004,
  blockBase: 0.2,
  missBase: 0.26,
  goalBase: 0.0885, // league shooting % on net (backups now get ~28% of starts)
  goalPerSkill: 1 / 540,
  goalPerDiff: 1 / 1100,
  penaltyBase: 0.03,
  ppGoalBonus: 0.058,
  pkGoalPenalty: 0.015,
};

type Side = "home" | "away";
interface Penalty { offender: PlayerId; expiresAt: number; minutes: number }

interface Stat {
  g: number; a: number; sh: number; hits: number; blocks: number; pim: number; pm: number; toi: number;
}
interface GStat { sa: number; sv: number; ga: number; toi: number }

// ---------------------------------------------------------------------------
// Simulation
// ---------------------------------------------------------------------------

export function simulateGame(home: SimTeam, away: SimTeam, seed = 1, injured?: ReadonlySet<PlayerId>): SimResult {
  return new GameSim(home, away, seed, injured).run();
}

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
  private rot: Record<Side, { fwd: number; def: number; nextFwd: number; nextDef: number; lastUnit: string }> = {
    home: { fwd: 0, def: 0, nextFwd: CONFIG.fwdShift, nextDef: CONFIG.defShift, lastUnit: "" },
    away: { fwd: 0, def: 0, nextFwd: CONFIG.fwdShift, nextDef: CONFIG.defShift, lastUnit: "" },
  };
  private pGoals: Record<Side, number> = { home: 0, away: 0 }; // power-play goals
  private ppCount: Record<Side, number> = { home: 0, away: 0 };

  private injured: ReadonlySet<PlayerId>;
  constructor(private home: SimTeam, private away: SimTeam, seed: number, injured?: ReadonlySet<PlayerId>) {
    this.rng = new Rng(seed);
    this.seed = seed;
    this.injured = injured ?? new Set();
    for (const side of ["home", "away"] as Side[]) {
      const dep = DEPLOYMENT_SHIFTS[this.team(side).tactics.deployment];
      this.rot[side].nextFwd = CONFIG.fwdShift * dep.fwd[0];
      this.rot[side].nextDef = CONFIG.defShift * dep.def[0];
    }
  }
  private seed: number;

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
  private skaterCount(side: Side): number {
    return Math.max(3, 5 - this.activePenalties(side).length);
  }

  private goalieOf(side: Side): Agg {
    const t = this.team(side);
    const gid = t.lineup.starter;
    // Prefer the named starter, then any goalie; as an emergency fallback (a team
    // with no goalie at all), press the least-skilled skater into net so the sim
    // never crashes — composition should keep this from happening.
    const g = (gid && !this.injured.has(gid) && t.players.get(gid))
      || [...t.players.values()].find((p) => p.isGoalie && !this.injured.has(p.id))
      || [...t.players.values()].find((p) => p.isGoalie) // last healthy goalie unavailable — dress anyone
      || [...t.players.values()].sort((a, b) => (a.offense + a.defense) - (b.offense + b.defense))[0];
    return g as Agg;
  }

  /** Resolve the current on-ice skaters for a side given strength + rotation. */
  private onIce(side: Side, myCount: number, oppCount: number): Agg[] {
    const t = this.team(side);
    const get = (id: PlayerId | null) => (id && !this.injured.has(id) ? t.players.get(id) : undefined);
    let ids: (PlayerId | null)[];

    if (this.period >= 4) {
      // 3-on-3 overtime: top offensive skaters
      ids = t.lineup.powerPlay1.slice(0, 3);
    } else if (myCount > oppCount) {
      ids = t.lineup.powerPlay1.slice(0, myCount); // power play
    } else if (myCount < oppCount || myCount < 5) {
      ids = t.lineup.penaltyKill1.slice(0, myCount); // penalty kill / 4v4
    } else {
      const line = t.lineup.forwardLines[this.rot[side].fwd];
      const pair = t.lineup.defensePairs[this.rot[side].def];
      ids = [...line, ...pair];
    }

    const chosen: Agg[] = [];
    const used = new Set<PlayerId>();
    for (const id of ids) {
      const a = get(id);
      if (a && !a.isGoalie && !used.has(a.id)) { chosen.push(a); used.add(a.id); }
    }
    // fill to required count from the skater pool (handles nulls / short rosters / injuries)
    for (const id of t.skaterPool) {
      if (chosen.length >= myCount) break;
      if (!used.has(id) && !this.injured.has(id)) { chosen.push(t.players.get(id)!); used.add(id); }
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

  /** Rating lost to tiredness: ice time so far vs. the player's stamina. */
  private fatigue(side: Side, p: Agg): number {
    const toi = this.stat[side].get(p.id)?.toi ?? 0;
    return skaterFatigue(toi, p.stamina, FORECHECK_EFFECT[this.team(side).tactics.forecheck].fatigue);
  }
  private unitOffense(side: Side, sk: Agg[]): number {
    let num = 0, den = 0;
    for (const p of sk) { const w = p.pos === "D" ? 0.6 : 1; num += (p.offense - this.fatigue(side, p)) * w; den += w; }
    return den ? num / den : 50;
  }
  private unitDefense(side: Side, sk: Agg[]): number {
    let num = 0, den = 0;
    for (const p of sk) { const w = p.pos === "D" ? 1 : 0.7; num += (p.defense - this.fatigue(side, p)) * w; den += w; }
    return den ? num / den : 50;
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
      while (this.clock >= r.nextFwd) { r.fwd = (r.fwd + 1) % 4; r.nextFwd += CONFIG.fwdShift * dep.fwd[r.fwd]; }
      while (this.clock >= r.nextDef) { r.def = (r.def + 1) % 3; r.nextDef += CONFIG.defShift * dep.def[r.def]; }
    }
  }

  private accrueToi(side: Side, skaters: Agg[], seconds: number) {
    for (const p of skaters) this.statOf(side, p.id).toi += seconds;
    this.gstatOf(side, this.goalieOf(side).id).toi += seconds;
  }

  // --- penalties ----------------------------------------------------------

  private drawPenalty(offendingSide: Side, defenders: Agg[]) {
    // less disciplined skaters are likelier to take the penalty
    const offender = this.rng.weightedPick(defenders, (p) => 100 - p.discipline + 10);
    this.penalties[offendingSide].push({ offender: offender.id, expiresAt: this.clock + 120, minutes: 2 });
    this.statOf(offendingSide, offender.id).pim += 2;
    this.ppCount[this.other(offendingSide)]++;
    this.emit({ clock: this.clock, period: this.period, type: "penalty", team: this.team(offendingSide).id, offender: offender.id, minutes: 2, infraction: pickInfraction(this.rng) });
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

    const myCount = this.skaterCount(attacking);
    const oppCount = this.skaterCount(defending);
    const atk = this.onIce(attacking, myCount, oppCount);
    const def = this.onIce(defending, oppCount, myCount);
    const goalie = this.goalieOf(defending);

    const periodEnd = this.period >= 4 ? CONFIG.otLength : CONFIG.periodLength;
    const localClock = this.clock - (this.period - 1) * CONFIG.periodLength - (this.period >= 4 ? 0 : 0);
    let dur = this.rng.int(CONFIG.possMin, CONFIG.possMax);
    const periodClockUsed = this.period >= 4 ? this.clock - 3 * CONFIG.periodLength : this.clock - (this.period - 1) * CONFIG.periodLength;
    dur = Math.min(dur, periodEnd - periodClockUsed);
    if (dur <= 0) return attacking;

    this.accrueToi(attacking, atk, dur);
    this.accrueToi(defending, def, dur);
    this.clock += dur;
    void localClock;

    const strength: Strength = myCount > oppCount ? "PP" : myCount < oppCount ? "PK" : "EV";
    const atkStyle = STYLE_EFFECT[this.styleOf(attacking)];
    const defStyle = STYLE_EFFECT[this.styleOf(defending)];
    const forecheck = FORECHECK_EFFECT[this.team(defending).tactics.forecheck];
    const O = this.unitOffense(attacking, atk) + atkStyle.offense;
    const D = this.unitDefense(defending, def) + defStyle.defense;
    const diff = O - D;

    // drawn penalty? (an aggressive forecheck takes more of them)
    if (this.period < 4 && this.rng.chance((CONFIG.penaltyBase + Math.max(0, diff) * 0.0004) * forecheck.penalty)) {
      this.drawPenalty(defending, def);
      return attacking; // keep pressuring
    }

    // shot attempt?
    const pAttempt = clamp01(
      CONFIG.shotAttemptBase + diff * CONFIG.shotAttemptPerDiff + (strength === "PP" ? 0.12 : strength === "PK" ? -0.12 : 0)
      + (strength === "EV" ? atkStyle.attempt + defStyle.oppAttempt + forecheck.oppAttempt : 0),
    );
    if (!this.rng.chance(pAttempt)) {
      if (this.rng.chance(forecheck.takeaway)) {
        const taker = this.rng.weightedPick(def, (p) => p.defense);
        this.emit({ clock: this.clock, period: this.period, type: "takeaway", team: this.team(defending).id, byPlayer: taker.id });
      }
      return defending; // turnover
    }

    const shooter = this.rng.weightedPick(atk, (p) => (p.pos === "D" ? 0.4 : 1) * (p.shooting + p.finishing));

    // blocked?
    if (this.rng.chance(CONFIG.blockBase + this.unitBlock(def))) {
      const blocker = this.rng.weightedPick(def, (p) => p.shotBlocking);
      this.statOf(defending, blocker.id).blocks++;
      this.emit({ clock: this.clock, period: this.period, type: "shot", team: this.team(attacking).id, shooter: shooter.id, goalie: goalie.id, result: "block", danger: "low" });
      return this.rng.chance(0.6) ? defending : attacking;
    }
    // missed net?
    if (this.rng.chance(CONFIG.missBase)) {
      this.emit({ clock: this.clock, period: this.period, type: "shot", team: this.team(attacking).id, shooter: shooter.id, goalie: goalie.id, result: "miss", danger: dangerOf(diff, this.rng) });
      return this.rng.chance(0.5) ? defending : attacking;
    }

    // shot on goal
    this.statOf(attacking, shooter.id).sh++;
    this.gstatOf(defending, goalie.id).sa++;
    const danger = dangerOf(diff, this.rng);
    let pGoal =
      CONFIG.goalBase +
      (shooter.finishing - this.goalieRating(defending, goalie)) * CONFIG.goalPerSkill +
      diff * CONFIG.goalPerDiff +
      (danger === "high" ? 0.05 : danger === "med" ? 0.015 : 0) +
      (strength === "PP" ? CONFIG.ppGoalBonus : strength === "PK" ? -CONFIG.pkGoalPenalty : 0);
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

  private scoreGoal(attacking: Side, defending: Side, shooter: Agg, atk: Agg[], def: Agg[], goalie: Agg, strength: Strength, danger: "low" | "med" | "high") {
    this.score[attacking]++;
    this.statOf(attacking, shooter.id).g++;
    this.gstatOf(defending, goalie.id).ga++;
    if (strength === "PP") { this.pGoals[attacking]++; this.endEarliestMinor(defending); }

    // assists: 0–2, weighted by passing/offIQ of the other attackers
    const helpers = atk.filter((p) => p.id !== shooter.id);
    const assists: PlayerId[] = [];
    if (helpers.length && this.rng.chance(0.82)) {
      const a1 = this.rng.weightedPick(helpers, (p) => p.passing + p.offensiveIQ);
      assists.push(a1.id); this.statOf(attacking, a1.id).a++;
      const rest = helpers.filter((p) => p.id !== a1.id);
      if (rest.length && this.rng.chance(0.55)) {
        const a2 = this.rng.weightedPick(rest, (p) => p.passing + p.offensiveIQ);
        assists.push(a2.id); this.statOf(attacking, a2.id).a++;
      }
    }

    // plus/minus at even strength
    if (strength === "EV") {
      for (const p of atk) this.statOf(attacking, p.id).pm++;
      for (const p of def) this.statOf(defending, p.id).pm--;
    }

    this.emit({ clock: this.clock, period: this.period, type: "goal", team: this.team(attacking).id, scorer: shooter.id, assists, goalie: goalie.id, strength });
    void danger;
  }

  private faceoffAfterGoal(): Side {
    return this.faceoff("NZ");
  }

  // --- period / game flow -------------------------------------------------

  private runPeriod(length: number): boolean {
    // returns true if a sudden-death goal ended the game (OT)
    const startScore = { ...this.score };
    let possessor = this.faceoff("NZ");
    const periodStart = this.clock;
    while (this.clock - periodStart < length) {
      const before = this.score.home + this.score.away;
      possessor = this.possession(possessor);
      if (this.period >= 4 && this.score.home + this.score.away > before) return true; // OT sudden death
    }
    this.periodScores.push({ home: this.score.home - startScore.home, away: this.score.away - startScore.away });
    return false;
  }

  run(): SimResult {
    for (let p = 1; p <= 3; p++) {
      this.period = p;
      this.emit({ clock: this.clock, period: p, type: "periodStart", label: `Period ${p}` });
      this.runPeriod(CONFIG.periodLength);
      this.emit({ clock: this.clock, period: p, type: "periodEnd", label: `Period ${p}` });
    }

    let endedIn: "REG" | "OT" | "SO" = "REG";
    if (this.score.home === this.score.away) {
      this.period = 4;
      this.emit({ clock: this.clock, period: 4, type: "periodStart", label: "Overtime" });
      const decided = this.runPeriod(CONFIG.otLength);
      this.emit({ clock: this.clock, period: 4, type: "periodEnd", label: "Overtime" });
      if (decided) endedIn = "OT";
      else { this.shootout(); endedIn = "SO"; }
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
    };
  }

  private shootout() {
    // simplified: 3 rounds + sudden death, top finishers vs goalie
    const shooters = (side: Side) =>
      [...this.team(side).players.values()].filter((p) => !p.isGoalie).sort((a, b) => b.finishing - a.finishing);
    const hShoot = shooters("home"), aShoot = shooters("away");
    const hG = this.goalieOf("home"), aG = this.goalieOf("away");
    let hGoals = 0, aGoals = 0, round = 0;
    const attempt = (sh: Agg, g: number) => this.rng.chance(clamp(0.33 + (sh.finishing - g) / 300, 0.1, 0.6));
    const hQ = this.goalieRating("home", hG), aQ = this.goalieRating("away", aG);
    while (round < 3 || hGoals === aGoals) {
      if (attempt(hShoot[round % hShoot.length], aQ)) hGoals++;
      if (attempt(aShoot[round % aShoot.length], hQ)) aGoals++;
      round++;
      if (round >= 3 && hGoals !== aGoals) break;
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
    for (const [id, g] of this.gstat[side]) {
      if (g.toi <= 0) continue;
      const agg = t.players.get(id)!;
      goalies.push({
        id, name: agg.name, shotsAgainst: g.sa, saves: g.sv, goalsAgainst: g.ga, toiSeconds: Math.round(g.toi),
        decision: won ? "W" : endedIn === "REG" ? "L" : "OTL",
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

const INFRACTIONS = ["Tripping", "Hooking", "Slashing", "Interference", "High-sticking", "Holding", "Cross-checking", "Roughing"];
function pickInfraction(rng: Rng): string {
  return INFRACTIONS[rng.int(0, INFRACTIONS.length - 1)];
}
