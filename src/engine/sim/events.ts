/**
 * The game event stream and box score.
 *
 * The engine emits a chronological list of GameEvents (every faceoff, shot,
 * goal, penalty, hit, line change). This single stream is the source of truth:
 *  - reduce it → the box score (goals, assists, TOI, +/-, saves)
 *  - replay it → the 2D rink viewer (each event carries a game-clock time and,
 *    where relevant, the zone, so the renderer can animate the play)
 */
import type { PlayerId, TeamId, Position } from "../types.ts";
import type { ShotType } from "./shotLoc.ts";
import type { NetSpot } from "./net.ts";

export type Zone = "DZ" | "NZ" | "OZ"; // defensive / neutral / offensive (attacker's view)
export type Strength = "EV" | "PP" | "PK"; // for the team the event belongs to
export type ShotResult = "goal" | "save" | "miss" | "block";
/**
 * Why the referee blew the whistle: the goalie froze the puck, icing, offside, the puck out of play (over the glass,
 * off the netting, deflected into the bench), or a penalty called. The faceoff follows in the end of the club
 * responsible (`team`: the goalie's, the icing or penalized club's, the shooter's victim for a puck out of play), or
 * for offside, at the neutral-zone dot outside the blue line the attackers crossed.
 */
export type Whistle = "frozen" | "icing" | "offside" | "out" | "penalty";

/** Where a shot came from (feet, turned to attack the net at x = 89; +y is the shooter's left) and what kind it was. */
/**
 * What kind of call it was (a plain minor has none): a double minor, a major (and a game misconduct: ejected), a fight
 * (with whom, and whether he won it), an instigator minor (late: in the last five minutes, which brings a suspension),
 * a ten-minute misconduct, a bench minor, a penalty shot (no minutes), or the foul a penalty shot would follow with the
 * goalie pulled, which gets the goal awarded instead (no minutes). offsetting: matching minors that leave no one
 * a man short (or both, 4-on-4). drawnBy: the player fouled.
 */
export interface PenaltyAt {
  kind?: "double" | "major" | "fight" | "instigator" | "misconduct" | "bench" | "ps" | "awarded";
  ejected?: true; offsetting?: true; fourOnFour?: true; drawnBy?: PlayerId; with?: PlayerId; won?: true; late?: true;
}
export interface ShotAt { x?: number; y?: number; shotType?: ShotType; rebound?: true; rush?: true; net?: NetSpot /* where on the net a shot on goal was aimed */; penaltyShot?: true; awarded?: true /* a goal awarded for a foul on a breakaway with the goalie pulled (no shot) */; blocker?: PlayerId /* who blocked it */ }

export interface BaseEvent {
  /** Game-clock seconds elapsed since the opening faceoff (0 … ~3600+). */
  clock: number;
  period: number; // 1–3, 4 = OT, 5 = shootout
}

export type GameEvent = BaseEvent &
  (
    | { type: "faceoff"; zone: Zone; winner: TeamId; loser: TeamId; byPlayer: PlayerId }
    | { type: "whistle"; team: TeamId; reason: Whistle } // play stopped (a faceoff follows at the same clock)
    | { type: "zoneEntry"; team: TeamId; carrier: PlayerId }
    | ({ type: "shot"; team: TeamId; shooter: PlayerId; goalie: PlayerId; result: ShotResult; danger: "low" | "med" | "high" } & ShotAt)
    | ({ type: "goal"; team: TeamId; scorer: PlayerId; assists: PlayerId[]; goalie: PlayerId; strength: Strength; emptyNet?: boolean; danger?: "low" | "med" | "high" } & ShotAt)
    | { type: "penalty"; team: TeamId; offender: PlayerId; minutes: number; infraction: string } & PenaltyAt
    | { type: "hit"; team: TeamId; byPlayer: PlayerId; onPlayer: PlayerId; big?: true } // a hit (big: one that rocks him, the kind the play-by-play mentions)
    | { type: "takeaway"; team: TeamId; byPlayer: PlayerId }
    | { type: "lineChange"; team: TeamId; unit: string; ids?: PlayerId[]; goalie?: PlayerId | null } // who's on the ice now (forwards, then defence; the goalie, or null when he's pulled)
    | { type: "possession"; team: TeamId; rush?: true } // a possession starts (rush: won in open play, off the transition)
    | { type: "periodStart"; label: string }
    | { type: "periodEnd"; label: string }
    | { type: "gameEnd"; winner: TeamId }
    | { type: "coach"; team: TeamId; text: string } // a coaching decision: timeout, goalie change, pulled goalie, new system
    | { type: "shootout"; team: TeamId; shooter: PlayerId; goalie: PlayerId; scored: boolean } // one shootout attempt
    // video review of a goal (team: the side that challenged, or was scored on when the league reviewed): overturned, it never counted
    | ({ type: "review"; team: TeamId; scorer: PlayerId; kind: "offside" | "interference" | "stoppage"; overturned: boolean; by: "coach" | "league" } & ShotAt)
    | { type: "note"; text: string } // the scene: an outdoor game's weather, the teams switching ends, the crew clearing snow
  );

// ---------------------------------------------------------------------------
// Box score
// ---------------------------------------------------------------------------

/**
 * On-ice shot share at 5-on-5 (no pulled goalie): shot attempts (Corsi: on
 * goal, missed or blocked), shots on goal, expected goals and goals, for and
 * against, while a player (or a line, or a club) is out there.
 */
export interface OnIce { cf: number; ca: number; sf: number; sa: number; xgf: number; xga: number; gf: number; ga: number; toi: number }
export const emptyOnIce = (): OnIce => ({ cf: 0, ca: 0, sf: 0, sa: 0, xgf: 0, xga: 0, gf: 0, ga: 0, toi: 0 });
export function addOnIce(into: OnIce, x: OnIce) {
  into.cf += x.cf; into.ca += x.ca; into.sf += x.sf; into.sa += x.sa; into.xgf += x.xgf; into.xga += x.xga; into.gf += x.gf; into.ga += x.ga; into.toi += x.toi;
}
/** A skater's 5-on-5 on-ice numbers plus his own attempts and expected goals (every strength, not at an empty net). */
export interface SkaterAdv extends OnIce {
  icf: number; ixg: number; ig: number; // his attempts, their expected goals and his goals on them (not into an empty net)
  z?: number[]; // his unblocked attempts (0-7) and goals (8-15) by zone (SHOT_ZONES order), not at an empty net
  t?: number[]; // his unblocked attempts by kind of shot (SHOT_TYPES order), not at an empty net
}

export interface SkaterLine {
  id: PlayerId;
  name: string;
  pos: Position;
  goals: number;
  assists: number;
  points: number;
  shots: number;
  hits: number;
  blocks: number;
  pim: number;
  plusMinus: number;
  toiSeconds: number;
  pd?: number; // penalties he drew
  fights?: number;
  taken?: number; // hits he took
  bigTaken?: number; // big hits he took
  adv?: SkaterAdv;
}

export interface GoalieLine {
  id: PlayerId;
  name: string;
  shotsAgainst: number;
  saves: number;
  goalsAgainst: number;
  toiSeconds: number;
  decision: "W" | "L" | "OTL" | null;
  xga?: number; // expected goals of the unblocked attempts he faced (goals saved above expected = xga - goalsAgainst)
  net?: number[]; // shots on goal he faced (0-4) and goals (5-9) by spot on the net (net.ts NET_SPOTS order)
}

export interface TeamBox {
  teamId: TeamId;
  goals: number;
  shots: number;
  hits: number;
  blocks: number;
  pim: number;
  powerPlays: number;
  powerPlayGoals: number;
  faceoffWins: number;
  skaters: SkaterLine[];
  goalies: GoalieLine[];
  xg?: number; // expected goals, every strength (not at an empty net)
  xgGoals?: number; // the goals scored on those attempts (no empty-net goals, no shootout)
  adv?: OnIce; // the club at 5-on-5
  units?: Record<string, OnIce>; // at 5-on-5: forward lines ("F:id,id,id") and defence pairs ("D:id,id"), ids sorted
}

export interface SimResult {
  home: TeamBox;
  away: TeamBox;
  winner: TeamId;
  final: { home: number; away: number };
  endedIn: "REG" | "OT" | "SO";
  periods: { home: number; away: number }[]; // per-period goals
  events: GameEvent[];
  seed: number;
  otLength?: number; // seconds per overtime period (5 min regular season, 20 in the playoffs...)
}
