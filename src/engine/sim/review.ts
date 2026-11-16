/**
 * Video review of a goal. Now and then a goal shouldn't count: the play was
 * offside on the way in (likelier off the rush), the goalie was interfered with
 * (likelier on tips, rebounds and goals from the crease), or play should have
 * been stopped (a puck out of play, a hand pass). The defending bench's video
 * coach gets a noisy read on each, clearer for offside than for interference;
 * coaches challenge when the read is strong.
 *
 * Tuned to the NHL (2022-23 and 2023-24): about 0.18 coach's challenges a game,
 * two in three overturning the goal; offside challenges succeed nearly nine
 * times in ten, interference about half the time.
 */
import type { Rng } from "./rng.ts";
import { shotDistance, type ShotSpot } from "./shotLoc.ts";

export type ReviewKind = "offside" | "interference" | "stoppage";
export const REVIEW_LABEL: Record<ReviewKind, string> = { offside: "offside", interference: "goaltender interference", stoppage: "a missed stoppage" };

/** One kind of review on one goal: whether it really should come back, the video coach's read (s), and his bar to challenge (t). */
export interface GoalRead { kind: ReviewKind; flaw: boolean; s: number; t: number; mu: number; prior: number; margin: number }

const KINDS: { kind: ReviewKind; prior: number; mu: number; t: number; lean: (sp: ShotSpot, f: { rebound?: boolean; rush?: boolean }) => number }[] = [
  { kind: "offside", prior: 0.017, mu: 3.9, t: 2.9, lean: (_sp, f) => (f.rush ? 2.2 : 0.75) },
  { kind: "interference", prior: 0.009, mu: 2.85, t: 2.5, lean: (sp, f) => (f.rebound || sp.type === "tip" || sp.type === "deflected" || shotDistance(sp) < 15 ? 2.2 : 0.6) },
  { kind: "stoppage", prior: 0.0015, mu: 4.1, t: 3.1, lean: () => 1 },
];

function normal(r: Rng): number {
  const u = r.next() || 1e-9, v = r.next();
  return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v);
}

/** What review would find on a goal. The same number of dice every time, so a goal's review never shifts the rest of the stream. */
export function readGoal(r: Rng, sp: ShotSpot, f: { rebound?: boolean; rush?: boolean }): { all: GoalRead[]; best: GoalRead } {
  const all = KINDS.map((k) => {
    const prior = Math.min(0.2, k.prior * k.lean(sp, f));
    const flaw = r.next() < prior;
    const s = normal(r) + (flaw ? k.mu : 0);
    return { kind: k.kind, flaw, s, t: k.t, mu: k.mu, prior, margin: s - k.t };
  });
  return { all, best: all.reduce((a, b) => (b.margin > a.margin ? b : a)) };
}

const phi = (x: number) => Math.exp(-0.5 * x * x);
/** How sure the video coach is that it should come back (0-1). */
export function posterior(g: GoalRead): number {
  const yes = g.prior * phi(g.s - g.mu), no = (1 - g.prior) * phi(g.s);
  return yes / (yes + no);
}
