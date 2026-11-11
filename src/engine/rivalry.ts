/**
 * Rivalries and storylines.
 *
 * Rivalries start from the league's real ones (the Battle of Alberta, the
 * Original Six feuds, Pennsylvania, New York, Florida...) and run hotter or
 * cooler with what happens: every meeting adds a little heat, close games a
 * bit more, and a playoff series a lot (more for a Game 7 or an upset). Any two
 * clubs can build a rivalry that way, mostly through the playoffs; each summer
 * the heat eases halfway back toward where it started. Heated games are chippier (more penalties), and they
 * matter more to the fans.
 *
 * Storylines: career milestones (real NHL totals plus this league's), chases
 * as a player closes in, a player's first game against his old club, and point
 * streaks on your roster.
 */

/** [club, club, name, starting heat 0-100] */
export const RIVALRIES: [string, string, string, number][] = [
  ["EDM", "CGY", "Battle of Alberta", 90],
  ["BOS", "MTL", "Bruins–Canadiens", 92],
  ["TOR", "MTL", "Original Six: Leafs–Canadiens", 85],
  ["TOR", "BOS", "Original Six: Leafs–Bruins", 78],
  ["TOR", "OTT", "Battle of Ontario", 80],
  ["PIT", "PHI", "Battle of Pennsylvania", 88],
  ["PIT", "WSH", "Crosby–Ovechkin era", 80],
  ["NYR", "NYI", "Battle of New York", 82],
  ["NYR", "NJD", "Hudson River Rivalry", 78],
  ["NJD", "PHI", "Turnpike Rivalry", 72],
  ["NYR", "PHI", "Rangers–Flyers", 70],
  ["NYI", "NJD", "Islanders–Devils", 58],
  ["CHI", "DET", "Original Six: Hawks–Wings", 76],
  ["CHI", "STL", "Blackhawks–Blues", 78],
  ["DET", "COL", "Red Wings–Avalanche", 80],
  ["DET", "TOR", "Original Six: Wings–Leafs", 68],
  ["BOS", "NYR", "Original Six: Bruins–Rangers", 58],
  ["LAK", "ANA", "Freeway Face-Off", 76],
  ["LAK", "SJS", "Kings–Sharks", 70],
  ["ANA", "SJS", "Ducks–Sharks", 58],
  ["VAN", "CGY", "Canucks–Flames", 66],
  ["VAN", "SEA", "Cascadia Rivalry", 60],
  ["VAN", "CHI", "Canucks–Blackhawks", 58],
  ["VAN", "BOS", "Canucks–Bruins", 52],
  ["TBL", "FLA", "Battle of Florida", 84],
  ["BUF", "TOR", "QEW Rivalry", 68],
  ["MTL", "OTT", "Canadiens–Senators", 60],
  ["WSH", "CAR", "Capitals–Hurricanes", 56],
  ["CAR", "NYR", "Hurricanes–Rangers", 55],
  ["CBJ", "PIT", "Blue Jackets–Penguins", 50],
  ["DAL", "COL", "Stars–Avalanche", 60],
  ["DAL", "MIN", "Stars–Wild", 52],
  ["MIN", "WPG", "Wild–Jets", 50],
  ["STL", "NSH", "Blues–Predators", 50],
  ["VGK", "SJS", "Golden Knights–Sharks", 58],
  ["VGK", "LAK", "Golden Knights–Kings", 54],
  ["EDM", "VAN", "Oilers–Canucks", 55],
  ["EDM", "DAL", "Oilers–Stars", 58],
  ["FLA", "BOS", "Panthers–Bruins", 60],
];

export const pairKey = (a: string, b: string) => (a < b ? `${a}-${b}` : `${b}-${a}`);
const BASE = new Map(RIVALRIES.map(([a, b, , h]) => [pairKey(a, b), h]));
const NAME = new Map(RIVALRIES.map(([a, b, n]) => [pairKey(a, b), n]));
export const rivalryName = (a: string, b: string) => NAME.get(pairKey(a, b));
export const baseHeat = (a: string, b: string) => BASE.get(pairKey(a, b)) ?? 0;

export interface RivalryState {
  heat: Record<string, number>; // current heat by pair (pairs without an entry sit at their starting heat)
  h2h: Record<string, Record<string, number>>; // this league's head-to-head: pair -> club -> regular-season wins (and "po:" + club -> series won)
  year: number; // season being tracked
  regIdx: number; // regular-season games processed (schedule index)
  series: string[]; // playoff series already counted ("year-round-a-b")
}
export const FRESH_RIVALRY: RivalryState = { heat: {}, h2h: {}, year: 0, regIdx: 0, series: [] };

export const heatOf = (s: RivalryState, a: string, b: string) => s.heat[pairKey(a, b)] ?? baseHeat(a, b);
/** Heated games are chippier: penalty rates rise with heat above 40 (up to +30%). */
export const intensityOf = (heat: number) => 1 + Math.max(0, heat - 40) / 200;
export function heatLabel(h: number): string {
  return h >= 85 ? "Bad blood" : h >= 70 ? "Heated" : h >= 50 ? "Simmering" : h >= 35 ? "Warming up" : "Cool";
}

/** A regular-season meeting: +1, +1 more for a one-goal or overtime game. */
export function gameHeat(h: number, margin: number, extra: boolean): number {
  return Math.min(100, h + 1 + (margin <= 1 || extra ? 1 : 0));
}
/** A playoff series: +15, +5 for a seventh game, +5 for an upset. */
export function seriesHeat(h: number, games: number, upset: boolean): number {
  return Math.min(100, h + 15 + (games >= 7 ? 5 : 0) + (upset ? 5 : 0));
}
/** Each summer the heat eases halfway back to where the rivalry started (a playoff war lingers a couple of years). */
export function coolOff(state: RivalryState): Record<string, number> {
  const out: Record<string, number> = {};
  for (const [k, h] of Object.entries(state.heat)) {
    const [a, b] = k.split("-");
    const base = baseHeat(a, b);
    const next = base + (h - base) * 0.5;
    if (Math.abs(next - base) >= 1) out[k] = Math.round(next * 10) / 10;
  }
  return out;
}

// ---- milestones ---------------------------------------------------------

export type MilestoneKind = "g" | "a" | "p" | "gp" | "w";
export const MILESTONES: Record<MilestoneKind, { marks: number[]; window: number; noun: string }> = {
  g: { marks: [400, 500, 600, 700, 800, 900, 1000], window: 10, noun: "goals" },
  a: { marks: [600, 700, 800, 900, 1000, 1100, 1200], window: 20, noun: "assists" },
  p: { marks: [1000, 1100, 1200, 1300, 1400, 1500, 1600, 1700, 1800, 1900, 2000], window: 25, noun: "points" },
  gp: { marks: [1000, 1100, 1200, 1300, 1400, 1500, 1600, 1700, 1780], window: 15, noun: "games" },
  w: { marks: [300, 350, 400, 450, 500, 550], window: 10, noun: "wins" },
};
/** The NHL records some of these chase (the 1,780th game would pass Patrick Marleau's 1,779). */
export const RECORD_NOTE: Record<string, string> = { "gp-1780": "an NHL record, passing Patrick Marleau's 1,779 games" };

export interface MilestoneEvent { kind: MilestoneKind; mark: number; total: number; type: "chase" | "reached" }
/**
 * Milestone news for one player: `real` is his NHL total before this league,
 * `total` his career total now. A mark counts only if he reached it in this league.
 */
export function milestoneEvents(kind: MilestoneKind, real: number, total: number): MilestoneEvent[] {
  const m = MILESTONES[kind];
  const out: MilestoneEvent[] = [];
  for (const mark of m.marks) {
    if (real >= mark) continue;
    if (total >= mark) out.push({ kind, mark, total, type: "reached" });
    else if (mark - total <= m.window) { out.push({ kind, mark, total, type: "chase" }); break; }
    else break;
  }
  return out;
}
