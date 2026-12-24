/**
 * The stadiums the outdoor games are played in, as the 3D match view builds them (unity/Assets/Scripts/Stadium.cs): the football
 * grounds and ballparks each club would host at (engine/marquee.ts has their names and capacities). The rink is laid in the middle
 * of the field, or across the infield.
 *
 * What each has round the field is from what's generally known of it, and simplified: which sides have an upper deck, suites or a
 * roof, which end is open and what you'd see past it, and one or two things nobody would mistake (the wall in left at Fenway, the
 * ivy at Wrigley, the arches and the great screen at AT&T Stadium). This season's three were looked up (December 2026): Princess
 * Auto Stadium's field sits 25 feet below the concourse under a rolling canopy on both sides (winnipegarchitecture.ca,
 * walterpmoore.com); Rice-Eccles Stadium's south end was closed in 2021 with suites, loges and a rooftop terrace (utah.edu,
 * populous.com); AT&T Stadium's roof hangs from two arches 292 feet high over a screen 160 by 72 feet, with glass doors 120 feet
 * high at each end (architectmagazine.com, aisc.org). Colours are estimates.
 */
import type { TeamId } from "./types.ts";
import type { MarqueeGame, Weather } from "./marquee.ts";

/** What stands past the last row, by where you'd see it from the main camera. */
export type Backdrop = "mountains" | "foothills" | "city" | "flat" | "trees" | "palms" | "arch" | "lake";
export type StadiumExtra =
  | "wave" // a rolling canopy (Winnipeg)
  | "bigscreen" // the screen hung over the field (Arlington)
  | "glassends" // great glass doors behind both ends
  | "tower" // a press tower of suites over one side
  | "monster" | "ivy" | "frieze" | "waterfall" | "apple" | "zigzag" | "rooftops" | "petco" // ballparks
  | "ship" | "cauldron" | "horseshoe" | "veil";

/**
 * A stadium. Its stands are written from the field up, a letter for each level: L the lower deck, S a ring of suites, C a small club
 * deck, U an upper deck, R a roof over the last of them; "" nothing there.
 */
export interface StadiumProfile {
  kind: "football" | "baseball";
  /** Football: the far side (opposite the main camera), the near side, the left end and the right. */
  sides?: [far: string, near: string, left: string, right: string];
  /** Whether the upper decks carry on round the corners between two sides that have them. */
  wrap?: boolean;
  /** Baseball: the stand behind home and along both lines, and how much of it has its upper levels (0 to 3: left field's end, home, right field's). */
  main?: string; upper?: [number, number];
  /** Baseball: the outfield seats, each from right field (0) round to left (1): from, to, rows, feet up. */
  outfield?: [number, number, number, number][];
  fence?: number; // the outfield wall, in feet
  rows?: number; // in the lower deck
  upperRows?: number;
  roof?: "open" | "arches" | "closed";
  seat: string; wall: string; steel: string;
  back: Backdrop[];
  extras?: StadiumExtra[];
}

const GREEN = "#2f5a43", NAVY = "#1f3358", GREY = "#6f757d", STEEL = "#8b9098", WHITE = "#d9dce0", BRICK = "#7d4b3a", STONE = "#a89c88", CONCRETE = "#8f9196";

export const STADIUMS: Record<TeamId, StadiumProfile> = {
  WPG: { kind: "football", sides: ["LSUR", "LSUR", "L", "L"], rows: 30, upperRows: 22, seat: "#24406e", wall: "#5d6672", steel: WHITE, back: ["flat", "trees"], extras: ["wave"] },
  UTA: { kind: "football", sides: ["LU", "LSSS", "L", "LSC"], rows: 34, upperRows: 20, seat: "#8f1d24", wall: STONE, steel: "#7a7d83", back: ["mountains", "city"], extras: ["tower", "cauldron"] },
  DAL: { kind: "football", sides: ["LSCSU", "LSCSU", "LSCS", "LSCS"], wrap: true, rows: 28, upperRows: 24, roof: "arches", seat: "#8d949d", wall: "#c9cdd2", steel: WHITE, back: ["flat", "city"], extras: ["bigscreen", "glassends"] },
  TOR: { kind: "football", sides: ["LUR", "LSUR", "L", "L"], rows: 24, upperRows: 16, seat: "#7c1f28", wall: GREY, steel: "#b3262f", back: ["city", "lake"] },
  MTL: { kind: "football", sides: ["LU", "LS", "L", ""], rows: 26, upperRows: 16, seat: "#7d232b", wall: STONE, steel: STEEL, back: ["foothills", "trees", "city"] },
  OTT: { kind: "football", sides: ["LUR", "LSUR", "L", ""], rows: 24, upperRows: 18, seat: "#8a2026", wall: "#a07a52", steel: "#c8ccd1", back: ["trees", "city"], extras: ["veil"] },
  CGY: { kind: "football", sides: ["LU", "LSU", "L", ""], rows: 30, upperRows: 20, seat: "#9c2a2c", wall: CONCRETE, steel: STEEL, back: ["mountains", "flat"] },
  EDM: { kind: "football", sides: ["LSU", "LSU", "LU", "L"], wrap: true, rows: 32, upperRows: 22, seat: "#2c6b46", wall: CONCRETE, steel: STEEL, back: ["flat", "city"] },
  VAN: { kind: "football", sides: ["LSCU", "LSCU", "LSCU", "LSCU"], wrap: true, rows: 26, upperRows: 22, roof: "closed", seat: "#5a636e", wall: WHITE, steel: WHITE, back: ["mountains"] },
  NJD: { kind: "football", sides: ["LSCSU", "LSCSU", "LSCU", "LSCU"], wrap: true, rows: 30, upperRows: 24, seat: "#5b6068", wall: "#9fa4aa", steel: STEEL, back: ["flat", "city"] },
  PHI: { kind: "football", sides: ["LSCUR", "LSCUR", "LU", "L"], rows: 30, upperRows: 22, seat: "#1f4f4a", wall: BRICK, steel: STEEL, back: ["city", "flat"] },
  PIT: { kind: "football", sides: ["LSCU", "LSCU", "LSU", ""], wrap: true, rows: 30, upperRows: 24, seat: "#c9a227", wall: BRICK, steel: "#5c6169", back: ["city", "foothills"], extras: ["horseshoe"] },
  CAR: { kind: "football", sides: ["LU", "LSSS", "L", "L"], rows: 34, upperRows: 22, seat: "#8d2229", wall: BRICK, steel: GREY, back: ["trees"], extras: ["tower"] },
  CBJ: { kind: "football", sides: ["LCU", "LSSU", "LCU", "L"], wrap: true, rows: 36, upperRows: 26, seat: "#7c7f86", wall: STONE, steel: GREY, back: ["trees", "city"], extras: ["horseshoe"] },
  DET: { kind: "football", sides: ["LSS", "LSSS", "L", "L"], rows: 66, seat: "#1f3a68", wall: BRICK, steel: GREY, back: ["trees"], extras: ["tower"] },
  BUF: { kind: "football", sides: ["LSCUR", "LSCUR", "LSUR", "LSUR"], wrap: true, rows: 26, upperRows: 24, seat: "#23407c", wall: "#6d737b", steel: "#30353c", back: ["flat", "trees"] },
  TBL: { kind: "football", sides: ["LSU", "LSU", "L", "L"], rows: 32, upperRows: 24, seat: "#8c2a2b", wall: STONE, steel: STEEL, back: ["palms", "flat"], extras: ["ship"] },
  NSH: { kind: "football", sides: ["LSCU", "LSCU", "L", "LU"], rows: 30, upperRows: 24, seat: "#2c4e7d", wall: CONCRETE, steel: STEEL, back: ["city", "foothills"] },
  VGK: { kind: "football", sides: ["LSCU", "LSCU", "LSCU", "LS"], wrap: true, rows: 28, upperRows: 22, roof: "closed", seat: "#4b4e54", wall: "#26282c", steel: "#3a3d42", back: ["city", "mountains"] },
  SJS: { kind: "football", sides: ["LU", "LSSSS", "LU", "LU"], wrap: true, rows: 36, upperRows: 18, seat: "#8f2126", wall: WHITE, steel: WHITE, back: ["foothills", "palms"], extras: ["tower"] },
  BOS: { kind: "baseball", main: "LSU", upper: [0.55, 2.45], rows: 32, upperRows: 8, outfield: [[0.02, 0.28, 24, 5], [0.3, 0.58, 30, 9]], fence: 10, seat: "#8e2f33", wall: GREEN, steel: GREEN, back: ["city"], extras: ["monster"] },
  CHI: { kind: "baseball", main: "LSU", upper: [0.15, 2.85], rows: 34, upperRows: 16, outfield: [[0.02, 0.44, 18, 12], [0.56, 0.98, 18, 12]], fence: 12, seat: "#2d5b45", wall: GREEN, steel: "#3d6b55", back: ["city", "trees"], extras: ["ivy", "rooftops"] },
  NYR: { kind: "baseball", main: "LSCUR", upper: [0.2, 2.8], rows: 32, upperRows: 20, outfield: [[0.03, 0.42, 22, 8], [0.6, 0.97, 22, 8]], fence: 8, seat: NAVY, wall: "#c9c4b6", steel: WHITE, back: ["city"], extras: ["frieze"] },
  NYI: { kind: "baseball", main: "LSCU", upper: [0.12, 2.8], rows: 28, upperRows: 20, outfield: [[0.03, 0.3, 20, 14], [0.6, 0.95, 20, 10]], fence: 9, seat: "#23513f", wall: BRICK, steel: NAVY, back: ["city", "flat"], extras: ["apple"] },
  WSH: { kind: "baseball", main: "LSCU", upper: [0.15, 2.75], rows: 30, upperRows: 20, outfield: [[0.03, 0.4, 20, 10], [0.55, 0.96, 20, 8]], fence: 9, seat: "#233f6d", wall: STONE, steel: WHITE, back: ["city", "trees"] },
  STL: { kind: "baseball", main: "LSCU", upper: [0.1, 2.85], rows: 30, upperRows: 20, outfield: [[0.03, 0.42, 26, 8], [0.58, 0.97, 26, 8]], fence: 8, seat: "#a3252b", wall: BRICK, steel: "#5b2f2a", back: ["arch", "city"] },
  MIN: { kind: "baseball", main: "LSCUR", upper: [0.1, 2.85], rows: 28, upperRows: 18, outfield: [[0.03, 0.4, 14, 20], [0.58, 0.97, 24, 8]], fence: 9, seat: "#2f4d3f", wall: "#c2a878", steel: "#c9ccd0", back: ["city"] },
  COL: { kind: "baseball", main: "LSCU", upper: [0.2, 2.95], rows: 30, upperRows: 24, outfield: [[0.03, 0.4, 24, 14], [0.58, 0.97, 28, 8]], fence: 10, seat: "#2c5a49", wall: BRICK, steel: "#3c6a58", back: ["mountains", "trees"] },
  ANA: { kind: "baseball", main: "LSCU", upper: [0.1, 2.9], rows: 30, upperRows: 20, outfield: [[0.03, 0.38, 22, 14], [0.75, 0.97, 18, 8]], fence: 8, seat: "#2d5a48", wall: "#b98e6a", steel: STEEL, back: ["foothills", "palms"], extras: ["waterfall"] },
  LAK: { kind: "baseball", main: "LSCU", upper: [0.1, 2.9], rows: 30, upperRows: 22, outfield: [[0.04, 0.44, 26, 9], [0.56, 0.96, 26, 9]], fence: 8, seat: "#d9a441", wall: "#8fb4c4", steel: "#5f93a8", back: ["foothills", "palms"], extras: ["zigzag"] },
  SEA: { kind: "baseball", main: "LSCU", upper: [0.1, 2.9], rows: 30, upperRows: 20, outfield: [[0.03, 0.4, 20, 12], [0.6, 0.97, 16, 12]], fence: 8, seat: "#235f5b", wall: "#5f6b6c", steel: "#3f6f6b", back: ["city", "mountains"] },
  FLA: { kind: "baseball", main: "LSCU", upper: [0.1, 2.9], rows: 30, upperRows: 18, outfield: [[0.03, 0.4, 18, 8], [0.62, 0.97, 18, 8]], fence: 8, seat: "#2a5f9c", wall: WHITE, steel: WHITE, back: ["palms", "city"] },
};

/** How the match view builds an outdoor game's ground, from the home club's stadium, the event and the night's weather. */
export function stadiumForUnity(g: MarqueeGame, w: Weather, year: number) {
  const p = STADIUMS[g.home];
  const roofed = !!g.roof || p.roof === "closed";
  const cold = Math.max(0, Math.min(1, (14 - w.temp) / 14));
  return {
    kind: p.kind, capacity: g.capacity, name: g.venue, city: g.city, title: g.name.toUpperCase(), year: String(year + (g.kind === "heritage" ? 0 : 1)),
    cfl: p.kind === "football" && ["TOR", "MTL", "OTT", "WPG", "CGY", "EDM", "VAN"].includes(g.home), sides: p.sides ?? [], wrap: !!p.wrap, main: p.main ?? "", upper: p.upper ?? [0, 3], outfield: (p.outfield ?? []).flat(), fence: p.fence ?? 8,
    rows: p.rows ?? 30, upperRows: p.upperRows ?? 20, roof: roofed ? "closed" : p.roof ?? "open", seat: p.seat, wall: p.wall, steel: p.steel, back: p.back, extras: p.extras ?? [],
    sky: roofed ? "clear" : w.sky, day: !roofed && w.afternoon, temp: w.temp, cold: Math.round(cold * 100) / 100,
    // snow lying about: a lot of it when it's coming down, a little left over whenever it's well below freezing
    snow: roofed || p.back.includes("palms") ? 0 : w.sky === "snow" ? 0.85 : w.temp <= -6 ? 0.42 : w.temp <= -1 ? 0.2 : 0,
  };
}
export type StadiumForUnity = ReturnType<typeof stadiumForUnity>;
