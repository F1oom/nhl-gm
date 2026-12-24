/**
 * The 32 NHL arenas as the 3D match view builds them (2026-27 names and
 * hockey capacities). Each profile drives a procedural arena: the seating
 * tiers, suite rings, gondolas or bridges, the scoreboard, the roof, and the
 * main broadcast camera.
 *
 * The broadcast camera: in the NHL the game camera sits at centre ice on the
 * side opposite the benches, at press level, and most of a game is seen from
 * it. Where a source places an arena's press box or camera it's marked
 * "reported" (the Bell Centre's press gondola, the Foster Hewitt gondola at
 * Scotiabank Arena, the United Center press box above the 300 level, Ball
 * Arena's near the 300 level, Madison Square Garden's centred camera
 * positions after its renovation); elsewhere it's "estimated" from the press
 * level (just above the lower bowl and suites in most arenas). Heights and
 * distances are in feet: above the ice, and back from the near boards.
 *
 * Seat colours were not researched: the home club's colour stands in.
 * Capacities are the hockey figures most sources give (several vary).
 */
import type { TeamId } from "./types.ts";
import type { StadiumForUnity } from "./stadiums.ts";

export type Tier = "lower" | "club" | "upper" | "gondola" | "bridge";
export type PressSpot = "gondola" | "press-level" | "top" | "bridge";
export interface ArenaProfile {
  tri: TeamId;
  name: string;
  city: string;
  opened: number;
  capacity: number; // hockey
  tiers: Tier[]; // from the ice up
  suiteRings: number; // rings of suites between or above the tiers
  scoreboard: "center" | "dual" | "offset"; // dual: two boards over the ends (Climate Pledge Arena); offset: hung off centre for hockey
  scoreboardSize: "medium" | "large" | "huge";
  roof: "flat" | "saddle" | "truss" | "historic" | "glass";
  press: PressSpot;
  camera: { height: number; back: number; source: "reported" | "estimated" };
  intimacy: number; // 0..1: how steep and close the bowl is (a steep, tight bowl puts the crowd on top of the ice)
  features: string[];
  /** Where the building's scoreboard differs from a plain one of its size. */
  board?: Partial<Board>;
  /** How the roof's trusses run (across the rink if not given). Only the special roofs are known; the rest is our guess. */
  steel?: "across" | "along" | "grid";
  /** Rows in the lowest tier, where it's known to be unusual. */
  lowerRows?: number;
  extras?: Extra[];
}

/**
 * The scoreboard as the 3D view hangs it, in feet: along the rink, across it, and from top to bottom. The published figures are
 * Edmonton's 46 x 46, Detroit's 5,100 sq ft and New Jersey's 9,585; the others are estimates from the board's size class.
 */
export interface Board {
  shape: "box" | "round" | "stack" | "wedge"; // round: one screen all the way round; stack: a second row of screens below; wedge: three-sided
  w: number; d: number; h: number;
  rings: 0 | 1 | 2; // rings of lamps: below, and above
  ringWide: number; // how wide a ring is beside the board
  under: boolean; // screens on the underside
}
const BOARDS: Record<ArenaProfile["scoreboardSize"], Board> = {
  medium: { shape: "box", w: 28, d: 24, h: 15, rings: 1, ringWide: 0.9, under: false },
  large: { shape: "box", w: 34, d: 26, h: 18, rings: 1, ringWide: 0.92, under: false },
  huge: { shape: "box", w: 44, d: 30, h: 24, rings: 1, ringWide: 0.92, under: true },
};

/**
 * What a building has that no other does, built by unity/Assets/Scripts/Landmarks.cs (and "overhang" and "loge" by Bowl.cs). From the
 * features below, or from the clubs' and arenas' own pages (read December 2026): the shark's head lowered from the rafters (nhl.com/sharks),
 * the VGK castle on the mezzanine (nhl.com/goldenknights), Tampa's Tesla coils in the roof and its organ on the terrace level
 * (walterpmoore.com, amaliearena.com), Minnesota's lighthouse (nhl.com/wild), Nashville's band stage behind a goal (nhl.com). Which end or
 * corner each is at is a guess, except where the features say.
 */
export type Extra = "cannon" | "shark" | "castle" | "coils" | "organ" | "lighthouse" | "stage" | "bar" | "press-gondola" | "gondolas" | "bridges" | "overhang" | "loge";

/** Where the main camera sits, by press location (estimates, scaled for a typical bowl). */
const CAM: Record<PressSpot, { height: number; back: number }> = {
  "press-level": { height: 48, back: 88 }, // above the lower bowl and the first ring of suites
  gondola: { height: 82, back: 46 }, // hung out over the seats, close to the ice
  top: { height: 96, back: 140 }, // above the upper bowl
  bridge: { height: 88, back: 60 }, // a bridge over the seats
};
const cam = (p: PressSpot, source: "reported" | "estimated" = "estimated", adj: Partial<{ height: number; back: number }> = {}) => ({ ...CAM[p], ...adj, source });

export const ARENAS: Record<TeamId, ArenaProfile> = {
  ANA: { tri: "ANA", name: "Honda Center", city: "Anaheim", opened: 1993, capacity: 17_174, tiers: ["lower", "club", "upper"], suiteRings: 1, scoreboard: "center", scoreboardSize: "large", roof: "flat", press: "press-level", camera: cam("press-level"), intimacy: 0.5, features: ["Suites between the 200 and 300 levels", "Under a multi-year renovation through about 2027"] },
  BOS: { tri: "BOS", name: "TD Garden", city: "Boston", opened: 1995, capacity: 17_850, tiers: ["lower", "club", "upper"], suiteRings: 1, scoreboard: "center", scoreboardSize: "large", roof: "flat", press: "press-level", camera: cam("press-level"), intimacy: 0.65, features: ["Loge (lower) and balcony (upper) levels with a club level between", "Centre-hung board replaced for 2021-22"] },
  BUF: { tri: "BUF", name: "KeyBank Center", city: "Buffalo", opened: 1996, capacity: 19_070, tiers: ["lower", "club", "upper"], suiteRings: 1, scoreboard: "center", scoreboardSize: "huge", roof: "flat", press: "press-level", camera: cam("press-level"), intimacy: 0.55, features: ["Club seats in the 200 level", "One of the largest centre-hung boards in an indoor arena (2024)"], board: { w: 52, d: 34, h: 27 } },
  CGY: { tri: "CGY", name: "Scotiabank Saddledome", city: "Calgary", opened: 1983, capacity: 19_289, tiers: ["lower", "upper"], suiteRings: 1, scoreboard: "center", scoreboardSize: "medium", roof: "saddle", press: "press-level", camera: cam("press-level", "estimated", { height: 52 }), intimacy: 0.6, features: ["The saddle-shaped hyperbolic paraboloid roof", "Press level and suites ringing the bowl", "Its last season: Scotia Place opens for 2027-28"], board: { w: 30 } },
  CAR: { tri: "CAR", name: "Lenovo Center", city: "Raleigh", opened: 1999, capacity: 18_547, tiers: ["lower", "club", "upper"], suiteRings: 1, scoreboard: "center", scoreboardSize: "large", roof: "flat", press: "press-level", camera: cam("press-level"), intimacy: 0.5, features: ["New lower-bowl seating for 2026-27 in a $300M renovation", "View Bar at sections 317 and 319"], steel: "along", extras: ["bar"] },
  CHI: { tri: "CHI", name: "United Center", city: "Chicago", opened: 1994, capacity: 19_717, tiers: ["lower", "club", "upper"], suiteRings: 2, scoreboard: "center", scoreboardSize: "huge", roof: "flat", press: "top", camera: cam("top", "reported"), intimacy: 0.45, features: ["Press box above the 300 level (section 320 sits just below it)", "The 300 level is nearly half the building", "Mitsubishi board (2019), the largest in a dual NHL/NBA arena when unveiled"], board: { w: 50, d: 30, h: 26 }, steel: "grid" },
  COL: { tri: "COL", name: "Ball Arena", city: "Denver", opened: 1999, capacity: 18_007, tiers: ["lower", "club", "upper"], suiteRings: 2, scoreboard: "center", scoreboardSize: "large", roof: "flat", press: "top", camera: cam("top", "reported", { height: 88, back: 120 }), intimacy: 0.5, features: ["Club level between the 100 and 300 levels, suites on two levels", "70,000-pound four-sided Daktronics board (2013)", "Press box near the 300 level"], board: { rings: 2 }, steel: "grid" },
  CBJ: { tri: "CBJ", name: "Nationwide Arena", city: "Columbus", opened: 2000, capacity: 18_500, tiers: ["lower", "club", "upper"], suiteRings: 1, scoreboard: "center", scoreboardSize: "large", roof: "flat", press: "press-level", camera: cam("press-level"), intimacy: 0.6, features: ["The cannon (an 1857 Napoleon field gun replica) by section 111, fired for goals and wins", "A press level among six levels"], extras: ["cannon"] },
  DAL: { tri: "DAL", name: "American Airlines Center", city: "Dallas", opened: 2001, capacity: 18_532, tiers: ["lower", "club", "upper"], suiteRings: 2, scoreboard: "center", scoreboardSize: "huge", roof: "flat", press: "press-level", camera: cam("press-level"), intimacy: 0.5, features: ["New LED board with a 360-degree ring and underside screens", "Suites above the 200 level"], board: { shape: "round", rings: 1, ringWide: 1.12 }, steel: "along" },
  DET: { tri: "DET", name: "Little Caesars Arena", city: "Detroit", opened: 2017, capacity: 19_515, tiers: ["lower", "club", "upper", "gondola"], suiteRings: 1, scoreboard: "center", scoreboardSize: "huge", roof: "glass", press: "press-level", camera: cam("press-level", "estimated", { height: 55 }), intimacy: 0.6, features: ["Two-storey gondola seating suspended about 100 feet above the floor", "The largest seamless centre-hung board in the world (5,100+ sq ft)", "\"Deconstructed\" design under a glass concourse roof"], board: { shape: "round", w: 50, d: 38, h: 30, rings: 0 }, extras: ["gondolas"] },
  EDM: { tri: "EDM", name: "Rogers Place", city: "Edmonton", opened: 2016, capacity: 18_347, tiers: ["lower", "club", "upper"], suiteRings: 1, scoreboard: "center", scoreboardSize: "huge", roof: "flat", press: "press-level", camera: cam("press-level"), intimacy: 0.65, features: ["46 x 46 ft four-sided HD cube, the largest true HD board in the NHL when built", "Loge level: two tiers of table seating between the decks"], board: { w: 46, d: 46, h: 26 }, steel: "grid", extras: ["loge"] },
  FLA: { tri: "FLA", name: "Amerant Bank Arena", city: "Sunrise", opened: 1998, capacity: 19_250, tiers: ["lower", "upper"], suiteRings: 1, scoreboard: "center", scoreboardSize: "large", roof: "flat", press: "press-level", camera: cam("press-level"), intimacy: 0.5, features: ["Two seating levels with a suite-only level between them", "70 suites, 2,623 club seats"] },
  LAK: { tri: "LAK", name: "Crypto.com Arena", city: "Los Angeles", opened: 1999, capacity: 18_145, tiers: ["lower", "club", "upper"], suiteRings: 3, scoreboard: "center", scoreboardSize: "huge", roof: "flat", press: "press-level", camera: cam("press-level"), intimacy: 0.45, features: ["Three suite levels (A, B, C)", "Two-thirds of the seats in the lower bowl", "The Bob Miller Press Box"], steel: "grid", lowerRows: 26 },
  MIN: { tri: "MIN", name: "Grand Casino Arena", city: "St. Paul", opened: 2000, capacity: 17_954, tiers: ["lower", "club", "upper"], suiteRings: 1, scoreboard: "center", scoreboardSize: "large", roof: "flat", press: "press-level", camera: cam("press-level"), intimacy: 0.65, features: ["Four seating levels plus a press level", "Renamed from Xcel Energy Center in 2025"], steel: "grid", extras: ["lighthouse"] },
  MTL: { tri: "MTL", name: "Bell Centre", city: "Montréal", opened: 1996, capacity: 21_105, tiers: ["lower", "club", "upper", "upper"], suiteRings: 2, scoreboard: "center", scoreboardSize: "large", roof: "flat", press: "gondola", camera: cam("gondola", "reported", { height: 95, back: 70 }), intimacy: 0.75, features: ["The NHL's largest arena: 100, 200, 300 and 400 levels with two rings of suites", "A press gondola in front of the 300 level, with its own boards on the back for sections 318-320", "Four-screen centre-hung board"], board: { h: 20 }, extras: ["press-gondola"] },
  NSH: { tri: "NSH", name: "Bridgestone Arena", city: "Nashville", opened: 1996, capacity: 17_159, tiers: ["lower", "club", "upper"], suiteRings: 1, scoreboard: "center", scoreboardSize: "large", roof: "flat", press: "press-level", camera: cam("press-level"), intimacy: 0.7, features: ["FangVision board over centre ice (2019)", "Ribbon boards between the levels"], steel: "along", extras: ["stage"] },
  NJD: { tri: "NJD", name: "Prudential Center", city: "Newark", opened: 2007, capacity: 16_514, tiers: ["lower", "upper"], suiteRings: 2, scoreboard: "center", scoreboardSize: "huge", roof: "flat", press: "press-level", camera: cam("press-level"), intimacy: 0.6, features: ["The 200 level overhangs the back rows of the 100 level", "A 9,585 sq ft board, billed as the largest hanging in-arena board"], board: { shape: "round", w: 58, d: 40, h: 34, rings: 2, ringWide: 1.02 }, extras: ["overhang"] },
  NYI: { tri: "NYI", name: "UBS Arena", city: "Elmont", opened: 2021, capacity: 17_255, tiers: ["lower", "club", "upper"], suiteRings: 1, scoreboard: "center", scoreboardSize: "huge", roof: "truss", press: "press-level", camera: cam("press-level"), intimacy: 0.75, features: ["A column-free bowl designed for hockey sightlines (Populous)", "Upholstered seats", "A 100,000-pound board that retracts into the roof"], board: { rings: 2, ringWide: 1 } },
  NYR: { tri: "NYR", name: "Madison Square Garden", city: "New York", opened: 1968, capacity: 18_006, tiers: ["lower", "upper", "bridge"], suiteRings: 1, scoreboard: "center", scoreboardSize: "large", roof: "historic", press: "bridge", camera: cam("bridge", "reported", { height: 80, back: 55 }), intimacy: 0.7, features: ["The Chase Bridges over the north and south ends of the 10th level, with boards on their backs", "The circular cable-suspended roof", "Main camera positions centred and moved closer in the 2011-13 renovation"], board: { rings: 2 }, extras: ["bridges"] },
  OTT: { tri: "OTT", name: "Canadian Tire Centre", city: "Ottawa", opened: 1996, capacity: 18_652, tiers: ["lower", "club", "upper"], suiteRings: 2, scoreboard: "center", scoreboardSize: "large", roof: "flat", press: "press-level", camera: cam("press-level"), intimacy: 0.5, features: ["Club level in sections 201-228", "Suites on the 100 and 200 levels, a mezzanine above the 300 level"] },
  PHI: { tri: "PHI", name: "Xfinity Mobile Arena", city: "Philadelphia", opened: 1996, capacity: 19_538, tiers: ["lower", "club", "upper"], suiteRings: 1, scoreboard: "center", scoreboardSize: "huge", roof: "flat", press: "press-level", camera: cam("press-level"), intimacy: 0.55, features: ["Kinetic 4K centre-hung board (2019)", "Renamed from Wells Fargo Center; a $300M transformation"], board: { rings: 2, ringWide: 1.1 } },
  PIT: { tri: "PIT", name: "PPG Paints Arena", city: "Pittsburgh", opened: 2010, capacity: 18_387, tiers: ["lower", "upper"], suiteRings: 1, scoreboard: "center", scoreboardSize: "large", roof: "flat", press: "press-level", camera: cam("press-level"), intimacy: 0.6, features: ["Suites wrapping the bowl between the 100 and 200 levels", "236 loge boxes above the 100 level"], steel: "along", extras: ["loge"] },
  SJS: { tri: "SJS", name: "SAP Center", city: "San Jose", opened: 1993, capacity: 17_562, tiers: ["lower", "upper"], suiteRings: 1, scoreboard: "center", scoreboardSize: "large", roof: "flat", press: "press-level", camera: cam("press-level"), intimacy: 0.6, features: ["\"The Shark Tank\"", "Two seating levels sharing one concourse", "New board for 2022-23"], steel: "grid", extras: ["shark"] },
  SEA: { tri: "SEA", name: "Climate Pledge Arena", city: "Seattle", opened: 2021, capacity: 17_100, tiers: ["lower", "club", "upper"], suiteRings: 1, scoreboard: "dual", scoreboardSize: "large", roof: "historic", press: "press-level", camera: cam("press-level"), intimacy: 0.7, features: ["The 1962 roof kept and the bowl dug out about 60 feet below grade beneath it", "The first dual suspended boards (over the ends) and no centre-hung board"], board: { shape: "wedge", w: 34, d: 34, h: 17, rings: 0 } },
  STL: { tri: "STL", name: "Enterprise Center", city: "St. Louis", opened: 1994, capacity: 18_096, tiers: ["lower", "club", "upper"], suiteRings: 1, scoreboard: "center", scoreboardSize: "large", roof: "flat", press: "press-level", camera: cam("press-level"), intimacy: 0.55, features: ["Rinkside Club behind sections 105-114", "Twelve-screen centre-hung board from the 2017-19 renovation"], board: { shape: "stack", h: 27, rings: 0 }, steel: "grid" },
  TBL: { tri: "TBL", name: "Benchmark International Arena", city: "Tampa", opened: 1996, capacity: 19_092, tiers: ["lower", "club", "upper"], suiteRings: 1, scoreboard: "center", scoreboardSize: "large", roof: "flat", press: "press-level", camera: cam("press-level"), intimacy: 0.5, features: ["Promenade, club, suite and terrace levels", "Renamed in August 2025 (its fifth name)"], board: { shape: "round", rings: 1, ringWide: 1.1 }, extras: ["organ", "coils"] },
  TOR: { tri: "TOR", name: "Scotiabank Arena", city: "Toronto", opened: 1999, capacity: 18_800, tiers: ["lower", "club", "upper"], suiteRings: 3, scoreboard: "center", scoreboardSize: "huge", roof: "flat", press: "gondola", camera: cam("gondola", "reported", { height: 92, back: 80 }), intimacy: 0.55, features: ["The Foster Hewitt Memorial Gondola (press) hung in front of the banners", "Suites on the 200, 400, 500 and 600 levels, gondola boxes at the north end"], extras: ["press-gondola"] },
  UTA: { tri: "UTA", name: "Delta Center", city: "Salt Lake City", opened: 1991, capacity: 16_020, tiers: ["lower", "upper"], suiteRings: 1, scoreboard: "offset", scoreboardSize: "large", roof: "flat", press: "press-level", camera: cam("press-level"), intimacy: 0.5, features: ["Built for basketball and being rebuilt for hockey: new lower-bowl risers (2025), end-zone upper decks rebuilt in the 2026 and 2027 off-seasons", "Obstructed upper-bowl seats remain on the southwest end"], board: { h: 17 } },
  VAN: { tri: "VAN", name: "Rogers Arena", city: "Vancouver", opened: 1995, capacity: 18_910, tiers: ["lower", "upper"], suiteRings: 3, scoreboard: "center", scoreboardSize: "large", roof: "flat", press: "press-level", camera: cam("press-level"), intimacy: 0.55, features: ["Plaza (100) and balcony (300) levels", "Suites on the 200, 400 and 500 levels; Club 500 on the penthouse level"], steel: "along" },
  VGK: { tri: "VGK", name: "T-Mobile Arena", city: "Las Vegas", opened: 2016, capacity: 17_500, tiers: ["lower", "club", "upper"], suiteRings: 1, scoreboard: "center", scoreboardSize: "huge", roof: "flat", press: "press-level", camera: cam("press-level"), intimacy: 0.6, features: ["A lower bowl set steep for hockey (shallower for basketball)", "Three-storey centre-hung board", "Premium balconies overlooking the Strip"], board: { h: 30 }, extras: ["castle"] },
  WSH: { tri: "WSH", name: "Capital One Arena", city: "Washington", opened: 1997, capacity: 18_573, tiers: ["lower", "club", "upper"], suiteRings: 2, scoreboard: "center", scoreboardSize: "huge", roof: "flat", press: "press-level", camera: cam("press-level"), intimacy: 0.5, features: ["A phased renovation (2025 on) with a new board about twice the size of the old one"], board: { w: 48, h: 25 } },
  WPG: { tri: "WPG", name: "Canada Life Centre", city: "Winnipeg", opened: 2004, capacity: 15_225, tiers: ["lower", "upper"], suiteRings: 1, scoreboard: "center", scoreboardSize: "medium", roof: "flat", press: "press-level", camera: cam("press-level", "estimated", { height: 44, back: 75 }), intimacy: 0.85, features: ["The NHL's smallest arena: a steep, tight bowl that amplifies the noise", "Lower bowl, upper bowl and a premium level"] },
};

/** An arena for any club (a fallback for a club the table doesn't have). */
export function arenaFor(tri: TeamId): ArenaProfile {
  return ARENAS[tri] ?? { ...ARENAS.WPG, tri, name: `${tri} arena`, city: "", features: [] };
}

/** The arena as Unity is told of it (unity/Assets/Scripts/MatchData.cs, ArenaData). */
export function arenaForUnity(tri: TeamId, banners: { kind: string; top: string; big: string }[], outdoor?: StadiumForUnity) {
  const a = arenaFor(tri);
  return {
    name: a.name, city: a.city, capacity: a.capacity, tiers: a.tiers, suiteRings: a.suiteRings, scoreboard: a.scoreboard, scoreboardSize: a.scoreboardSize, roof: a.roof, press: a.press,
    camHeight: a.camera.height, camBack: a.camera.back, intimacy: a.intimacy, banners,
    board: { ...BOARDS[a.scoreboardSize], ...a.board }, steel: a.steel ?? "across", lowerRows: a.lowerRows ?? 0, extras: a.extras ?? [],
    // an outdoor game's stadium stands in for the building (stadiums.ts)
    ...(outdoor ? { name: outdoor.name, city: outdoor.city, capacity: outdoor.capacity, camHeight: 50, camBack: 88, banners: [], stadium: outdoor } : {}),
  };
}
