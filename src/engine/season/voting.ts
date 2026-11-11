/**
 * Award voting. Each trophy has a panel (the writers for the Hart, Norris,
 * Calder, Selke and Lady Byng; the GMs for the Vezina and GM of the Year;
 * broadcasters for the Jack Adams), and each voter ranks the candidates their
 * own way: the same résumé, seen with a little personal noise. Places score
 * on the league's scales (10-7-5-3-1 for five-place ballots, 5-3-1 for three),
 * and the top three are the finalists.
 */
import { Rng } from "../sim/rng.ts";

export interface BallotLine {
  id: number; // player id (or -1 for a coach / GM)
  name: string;
  team: string;
  pos: string;
  points: number;
  first: number; // first-place votes
  detail: string;
}
export interface Candidate { id: number; name: string; team: string; pos: string; score: number; detail: string }
export interface Panel { voters: number; scale: number[]; noise: number }

export const WRITERS: Panel = { voters: 190, scale: [10, 7, 5, 3, 1], noise: 0.07 };
export const GMS: Panel = { voters: 32, scale: [5, 3, 1], noise: 0.06 };
export const BROADCASTERS: Panel = { voters: 60, scale: [5, 3, 1], noise: 0.1 };
export const BYNG: Panel = { voters: 190, scale: [10, 7, 5, 3, 1], noise: 0.18 }; // sportsmanship is in the eye of the beholder

const gauss = (rng: Rng) => Math.sqrt(-2 * Math.log(1 - rng.next())) * Math.cos(2 * Math.PI * rng.next());

/** Run the vote. Returns everyone who got a vote, most points first (ties: first-place votes). */
export function runVote(cands: Candidate[], panel: Panel, seed: number): BallotLine[] {
  const pool = [...cands].sort((a, b) => b.score - a.score).slice(0, 25);
  if (!pool.length) return [];
  const rng = new Rng((seed >>> 0) || 1);
  // spread is relative to the field: a voter's noise is a share of the top score's size
  const scale = Math.max(1, Math.abs(pool[0].score));
  const tally = new Map<number, { c: Candidate; points: number; first: number }>(pool.map((c, i) => [i, { c, points: 0, first: 0 }]));
  for (let v = 0; v < panel.voters; v++) {
    const ranked = pool.map((c, i) => ({ i, s: c.score + gauss(rng) * panel.noise * scale })).sort((a, b) => b.s - a.s);
    ranked.slice(0, panel.scale.length).forEach((r, place) => {
      const t = tally.get(r.i)!;
      t.points += panel.scale[place];
      if (place === 0) t.first++;
    });
  }
  return [...tally.values()].filter((t) => t.points > 0)
    .sort((a, b) => b.points - a.points || b.first - a.first)
    .map((t) => ({ id: t.c.id, name: t.c.name, team: t.c.team, pos: t.c.pos, points: t.points, first: t.first, detail: t.c.detail }));
}

/** Stat titles (Art Ross, Rocket Richard) aren't voted: the leaders, with the stat as their "points". */
export function leaders(cands: Candidate[], n = 3): BallotLine[] {
  return [...cands].sort((a, b) => b.score - a.score).slice(0, n).map((c) => ({ id: c.id, name: c.name, team: c.team, pos: c.pos, points: Math.round(c.score), first: 0, detail: c.detail }));
}
