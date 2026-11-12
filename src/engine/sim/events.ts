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

export type Zone = "DZ" | "NZ" | "OZ"; // defensive / neutral / offensive (attacker's view)
export type Strength = "EV" | "PP" | "PK"; // for the team the event belongs to
export type ShotResult = "goal" | "save" | "miss" | "block";

export interface BaseEvent {
  /** Game-clock seconds elapsed since the opening faceoff (0 … ~3600+). */
  clock: number;
  period: number; // 1–3, 4 = OT, 5 = shootout
}

export type GameEvent = BaseEvent &
  (
    | { type: "faceoff"; zone: Zone; winner: TeamId; loser: TeamId; byPlayer: PlayerId }
    | { type: "zoneEntry"; team: TeamId; carrier: PlayerId }
    | { type: "shot"; team: TeamId; shooter: PlayerId; goalie: PlayerId; result: ShotResult; danger: "low" | "med" | "high" }
    | { type: "goal"; team: TeamId; scorer: PlayerId; assists: PlayerId[]; goalie: PlayerId; strength: Strength; emptyNet?: boolean }
    | { type: "penalty"; team: TeamId; offender: PlayerId; minutes: number; infraction: string }
    | { type: "hit"; team: TeamId; byPlayer: PlayerId; onPlayer: PlayerId }
    | { type: "takeaway"; team: TeamId; byPlayer: PlayerId }
    | { type: "lineChange"; team: TeamId; unit: string }
    | { type: "periodStart"; label: string }
    | { type: "periodEnd"; label: string }
    | { type: "gameEnd"; winner: TeamId }
    | { type: "coach"; team: TeamId; text: string } // a coaching decision: timeout, goalie change, pulled goalie, new system
  );

// ---------------------------------------------------------------------------
// Box score
// ---------------------------------------------------------------------------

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
}

export interface GoalieLine {
  id: PlayerId;
  name: string;
  shotsAgainst: number;
  saves: number;
  goalsAgainst: number;
  toiSeconds: number;
  decision: "W" | "L" | "OTL" | null;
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
