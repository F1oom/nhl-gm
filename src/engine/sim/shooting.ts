/**
 * How much of his line's shots a skater takes (beta review B-54). For a player with an NHL record it's his real
 * shot rate (shots per 60 minutes over the last three seasons, scripts/fetchShooting.ts), shrunk toward his
 * position's average when he's played little, set against what his ratings alone would give him: in the engine
 * his share comes out at his real rate. Ratings can't say it (EA puts nearly every star's passing at or above his
 * shooting, so a gap between the two made McDavid, Draisaitl and MacKinnon shy shooters). With no record, his
 * ratings decide and a shoot-first player (shooting above passing) looks for his shot a little more.
 */
import data from "../../data/generated/shooting.json";

/** [shots, goals, assists, games, minutes] */
const REAL = data as unknown as Record<string, [number, number, number, number, number]>;

/** The league's shots per 60 and shooting-plus-finishing rating (2023-24 to 2025-26, players with 40+ games). */
const AVG = { F: { s60: 7.1, rating: 147.6 }, D: { s60: 4.2, rating: 156.7 } };
const SHRINK = 300; // minutes of his position's average mixed in with his real rate (about 20 games)

/** His real shots per 60 minutes, shrunk toward his position's average; undefined with no NHL record. */
export function realShotRate(id: number, pos: string): number | undefined {
  const r = REAL[id];
  if (!r || !r[4]) return undefined;
  const avg = pos === "D" ? AVG.D.s60 : AVG.F.s60;
  return (r[0] / r[4] * 60 * r[4] + avg * SHRINK) / (r[4] + SHRINK);
}

/** The multiplier on his shooter weight, given the engine's weight on skill ((shooting + finishing) / 150, to `exp`). */
export function shotAppetiteOf(p: { id: number; pos: string; shooting: number; finishing: number; passing: number }, exp: number): number {
  if (p.pos === "G") return 1;
  const avg = p.pos === "D" ? AVG.D : AVG.F;
  const s60 = realShotRate(p.id, p.pos);
  if (s60 == null) return Math.min(1.25, Math.max(0.75, 1 + (p.shooting - p.passing) / 30));
  const skill = Math.pow((p.shooting + p.finishing) / avg.rating, exp); // what his ratings already give him
  return Math.min(2.2, Math.max(0.4, s60 / avg.s60 / skill));
}
