/**
 * Physical play: how often a skater throws a hit and blocks a shot, per 60
 * minutes, from his real numbers over the last three NHL seasons
 * (scripts/fetchPhysical.ts), shrunk toward his position's average when he's
 * played little. Ratings don't predict hitting (the league's best players hit
 * less, not more), so a player with no NHL record gets his position's average,
 * spread out a little player to player so the next generation has its own
 * grinders and its own shot blockers.
 */
import data from "../../data/generated/physical.json";

/** [hits per 60 x10, blocked shots per 60 x10, NHL games] */
const REAL = data as unknown as Record<string, [number, number, number]>;

/** The league's averages per 60 minutes (2023-24 to 2025-26, players with 40+ games). */
export const AVG = { F: { hits: 5.6, blocks: 2.1 }, D: { hits: 3.7, blocks: 4.5 } };
const SHRINK = 30; // games of the position average mixed in with his real rate

export interface Physical { hits60: number; blocks60: number }

/** A steady per-player spread for players with no record (the same every time for the same id). */
function spread(id: number, salt: number): number {
  let h = (id * 2654435761 + salt * 40503) >>> 0;
  h ^= h >>> 15; h = Math.imul(h, 0x2c1b3c6d) >>> 0; h ^= h >>> 12;
  const u = ((h >>> 0) % 100000) / 100000 + 0.000005, v = (((h * 48271) >>> 0) % 100000) / 100000 + 0.000005;
  return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v); // a standard normal
}

export function physicalOf(p: { id: number; pos: string }): Physical {
  const avg = p.pos === "D" ? AVG.D : AVG.F;
  if (p.pos === "G") return { hits60: 0, blocks60: 0 };
  const r = REAL[p.id];
  if (!r || !r[2]) {
    // the position average, spread like real players (hitting varies far more than blocking)
    return { hits60: avg.hits * Math.exp(0.7 * spread(p.id, 1) - 0.245), blocks60: avg.blocks * Math.exp(0.3 * spread(p.id, 2) - 0.045) };
  }
  const n = r[2];
  return { hits60: (r[0] / 10 * n + avg.hits * SHRINK) / (n + SHRINK), blocks60: (r[1] / 10 * n + avg.blocks * SHRINK) / (n + SHRINK) };
}

/** What he's known for physically, for his card (null: nothing to say). */
export function physicalLabel(p: { pos: string }, x: Physical): { name: string; blurb: string } | null {
  const avg = p.pos === "D" ? AVG.D : AVG.F;
  if (x.hits60 >= 2.2 * avg.hits) return { name: "Heavy hitter", blurb: "Finishes every check; opponents who take his hits tire faster and get hurt more often." };
  if (x.blocks60 >= 1.35 * avg.blocks) return { name: "Shot blocker", blurb: "Gets in front of everything." };
  if (x.hits60 <= 0.3 * avg.hits) return { name: "Avoids contact", blurb: "Rarely throws a hit." };
  return null;
}
