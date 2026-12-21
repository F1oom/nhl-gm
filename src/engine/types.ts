/**
 * Core domain model for the NHL GM simulation.
 *
 * Everything else in the game — the match engine, the season loop, trades,
 * the draft, the UI — is built on these types. Attributes are on a 0–100
 * scale (higher is better), chosen over FM's 1–20 for finer granularity when
 * deriving ratings from real statistics.
 */

// ---------------------------------------------------------------------------
// Primitives
// ---------------------------------------------------------------------------

export type PlayerId = number; // NHL player id (stable, from the public API)
export type TeamId = string; // NHL tri-code, e.g. "TOR", "BOS"

export type Position = "C" | "LW" | "RW" | "D" | "G";
export type Handedness = "L" | "R";

/** Which broad role a position plays — used by the engine and lineup logic. */
export type PositionGroup = "F" | "D" | "G";

export function positionGroup(pos: Position): PositionGroup {
  if (pos === "G") return "G";
  if (pos === "D") return "D";
  return "F";
}

// ---------------------------------------------------------------------------
// Attributes
// ---------------------------------------------------------------------------

/** Skater attributes (forwards and defensemen). 0–100. */
export interface SkaterAttributes {
  // Skating
  speed: number; // top-end straight-line speed
  acceleration: number; // first steps, explosiveness
  agility: number; // edgework, pivots, balance

  // Offense
  shooting: number; // shot power + accuracy
  finishing: number; // converting chances, scoring touch
  passing: number; // accuracy and feel for the pass
  puckHandling: number; // stickhandling, puck control
  offensiveIQ: number; // positioning, reading the play with the puck

  // Defense
  defensiveIQ: number; // gap control, reads without the puck
  checking: number; // body checks, physical engagement
  shotBlocking: number;
  faceoffs: number; // meaningful mainly for centers

  // Physical / mental
  strength: number; // board battles, net-front
  stamina: number; // ability to log minutes without dropoff
  discipline: number; // lower = more penalties
  hockeyIQ: number; // general sense; ties the offensive/defensive reads together
}

/** Goaltender attributes. 0–100. */
export interface GoalieAttributes {
  reflexes: number; // reaction saves
  positioning: number; // angles, depth, squaring up
  glove: number;
  blocker: number;
  reboundControl: number;
  puckHandling: number;
  lowShots: number; // five-hole / sliding saves
  composure: number; // holding up under pressure / volume
  stamina: number;
}

/** Hidden/development attributes shared by all players. 0–100. */
export interface HiddenAttributes {
  potential: number; // ceiling the player can develop toward
  consistency: number; // night-to-night variance (higher = steadier)
  durability: number; // resistance to injury (higher = more durable)
  workEthic: number; // drives development speed
}

// ---------------------------------------------------------------------------
// Contracts & draft assets
// ---------------------------------------------------------------------------

export type ContractClause = "NMC" | "NTC" | "none"; // no-move / no-trade

export interface Contract {
  capHit: number; // average annual value, in dollars
  yearsTotal: number;
  yearsRemaining: number;
  signingBonus?: number;
  clause: ContractClause;
  /** True for entry-level contracts (affects buyouts, extensions, etc.). */
  entryLevel: boolean;
  expiryStatus: "UFA" | "RFA"; // status when the deal expires
  /** An unsigned RFA holding out: a placeholder with no salary until he signs. */
  unsigned?: boolean;
  /** An extension he's already signed: it starts when this deal runs out (the data's real ones; beta review B-55). */
  extension?: { capHit: number; years: number; clause: ContractClause; expiryStatus: "UFA" | "RFA" };
}

export interface DraftPick {
  year: number;
  round: number; // 1–7
  originalTeam: TeamId; // whose pick it originally was
  currentOwner: TeamId; // who holds it now (after trades)
  /** Resolved overall slot once the draft order is known (1 = first overall). */
  overallSlot?: number;
}

// ---------------------------------------------------------------------------
// Player
// ---------------------------------------------------------------------------

export interface Player {
  id: PlayerId;
  firstName: string;
  lastName: string;
  position: Position;
  shoots: Handedness; // shoots (skaters) / catches (goalies)

  birthDate: string; // ISO date; age is derived from the sim clock
  heightInInches: number;
  weightInPounds: number;
  birthCountry?: string;

  /** Headshot URL from the NHL API — real likeness; fine for personal use. */
  headshotUrl?: string;

  teamId: TeamId | null; // null = free agent / unsigned
  jerseyNumber?: number;

  // Exactly one of these is populated, matching `position`.
  skater?: SkaterAttributes;
  goalie?: GoalieAttributes;
  hidden: HiddenAttributes;

  contract: Contract | null; // null = unsigned free agent

  /** Cached, engine-ready overall rating (0–100). Recomputed on change. */
  overall: number;

  /** Per-season accumulating stat line; reset each new season. */
  seasonStats: PlayerSeasonStats;
}

export interface PlayerSeasonStats {
  gamesPlayed: number;
  goals: number;
  assists: number;
  points: number;
  shots: number;
  plusMinus: number;
  penaltyMinutes: number;
  timeOnIceSeconds: number;
  // Goalie
  wins: number;
  losses: number;
  otLosses: number;
  shutouts: number;
  goalsAgainst: number;
  shotsAgainst: number;
  saves: number;
}

export function emptySeasonStats(): PlayerSeasonStats {
  return {
    gamesPlayed: 0,
    goals: 0,
    assists: 0,
    points: 0,
    shots: 0,
    plusMinus: 0,
    penaltyMinutes: 0,
    timeOnIceSeconds: 0,
    wins: 0,
    losses: 0,
    otLosses: 0,
    shutouts: 0,
    goalsAgainst: 0,
    shotsAgainst: 0,
    saves: 0,
  };
}

// ---------------------------------------------------------------------------
// Team
// ---------------------------------------------------------------------------

export interface Team {
  id: TeamId; // tri-code
  name: string; // "Maple Leafs"
  fullName: string; // "Toronto Maple Leafs"
  conference: "Eastern" | "Western";
  division: string; // "Atlantic", "Metropolitan", "Central", "Pacific"
  colors: { primary: string; secondary: string };

  rosterIds: PlayerId[]; // all players under contract / in the org
  pickIds: DraftPick[]; // owned draft picks

  /** Lines the GM has set; drives the match engine. */
  lineup: Lineup;

  record: TeamRecord;
}

export interface TeamRecord {
  wins: number;
  losses: number;
  otLosses: number;
  points: number;
  goalsFor: number;
  goalsAgainst: number;
  gamesPlayed: number;
}

export function emptyRecord(): TeamRecord {
  return {
    wins: 0,
    losses: 0,
    otLosses: 0,
    points: 0,
    goalsFor: 0,
    goalsAgainst: 0,
    gamesPlayed: 0,
  };
}

/**
 * A set lineup. Forwards in 4 lines of 3, defense in 3 pairs of 2, plus
 * a starter and backup in net. Values are PlayerIds; null = empty slot.
 */
export interface Lineup {
  forwardLines: [LineF, LineF, LineF, LineF];
  defensePairs: [PairD, PairD, PairD];
  starter: PlayerId | null;
  backup: PlayerId | null;
  // Special teams
  powerPlay1: PlayerId[]; // up to 5 — takes the first ~70s of each power play
  penaltyKill1: PlayerId[]; // up to 4 — kills the first minute
  powerPlay2?: PlayerId[]; // up to 5 — the back half (optional: older saved lineups lack it)
  penaltyKill2?: PlayerId[]; // up to 4
  // Short-handed and odd-man situations (optional: older lineups lack them and get the coach's)
  penaltyKill3?: PlayerId[]; // 3 — killing a 5-on-3
  fourOnFour?: PlayerId[]; // 4 — both sides a man down
  fourOnThree?: PlayerId[]; // 4 — a power play at 4-on-3
  overtime1?: PlayerId[]; // 3 — 3-on-3 overtime, alternating shifts with overtime2
  overtime2?: PlayerId[]; // 3
  shootout?: PlayerId[]; // shooters in order (5)
}

/** The odd-man units and shootout order, by key, for the editor and the coach. */
export const EXTRA_UNITS = ["penaltyKill3", "fourOnFour", "fourOnThree", "overtime1", "overtime2", "shootout"] as const;
export type ExtraUnit = (typeof EXTRA_UNITS)[number];

export type LineF = [PlayerId | null, PlayerId | null, PlayerId | null]; // LW, C, RW
export type PairD = [PlayerId | null, PlayerId | null]; // LD, RD

// ---------------------------------------------------------------------------
// League / world
// ---------------------------------------------------------------------------

export interface League {
  seasonYear: number; // e.g. 2025 for the 2025–26 season
  salaryCap: number;
  teams: Record<TeamId, Team>;
  players: Record<PlayerId, Player>;
  freeAgentIds: PlayerId[];
}
