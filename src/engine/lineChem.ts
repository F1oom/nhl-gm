/**
 * Line chemistry: how well a forward line or a defence pair plays together
 * (0-100, 50 is neutral). Three things build it:
 *  - fit, known before they play a shift: a centre, someone to make plays and
 *    someone to finish them, a two-way presence; a pair with a left and a right
 *    shot, a puck-mover beside a defender;
 *  - time together at 5-on-5 (it comes quickly, then levels off);
 *  - how they actually play together: their expected-goal share at 5-on-5
 *    against their club's (a line doing better than the rest of the team is
 *    clicking), trusted more as their minutes pile up.
 * Fit is about roles, not talent (the ratings already count talent), and the
 * play is judged against the club, so chemistry doesn't make strong clubs
 * stronger and weak ones weaker.
 * Good chemistry is worth up to about a rating point and a half for that unit
 * on the ice; a line that doesn't fit plays below its parts.
 */
import type { OnIce } from "./sim/events.ts";
import { xgfPct } from "./advstats.ts";

export type UnitKind = "F" | "D";
export interface ChemPart { label: string; delta: number }
/** What chemistry needs to know about a player. */
export interface ChemPlayer {
  id: number;
  pos: string;
  shoots?: "L" | "R";
  skater?: { finishing: number; shooting: number; passing: number; offensiveIQ: number; defensiveIQ: number } | null;
}

/** The key a unit's 5-on-5 numbers are kept under (ids sorted): "F:1,2,3" or "D:4,5". */
export const unitKey = (kind: UnitKind, ids: number[]) => `${kind}:${[...ids].sort((a, b) => a - b).join()}`;

/** How well the players suit each other, before they've played together. */
export function fitParts(kind: UnitKind, ps: ChemPlayer[]): ChemPart[] {
  const out: ChemPart[] = [];
  const sk = ps.map((p) => p.skater).filter((s): s is NonNullable<ChemPlayer["skater"]> => !!s);
  if (sk.length < ps.length || !ps.length) return out;
  const playmaking = (s: (typeof sk)[number]) => (s.passing + s.offensiveIQ) / 2;
  if (kind === "F") {
    const maker = Math.max(...sk.map(playmaking)), finisher = Math.max(...sk.map((s) => (s.finishing + s.shooting) / 2));
    if (!ps.some((p) => p.pos === "C")) out.push({ label: "No natural centre", delta: -4 });
    // roles: one who sets it up, another who finishes (each standing out on the line)
    const avgMake = sk.reduce((t, s) => t + playmaking(s), 0) / sk.length, avgFin = sk.reduce((t, s) => t + (s.finishing + s.shooting) / 2, 0) / sk.length;
    const mi = sk.findIndex((s) => playmaking(s) === maker), fi = sk.findIndex((s) => (s.finishing + s.shooting) / 2 === finisher);
    if (mi !== fi && maker - avgMake >= 2 && finisher - avgFin >= 2) out.push({ label: "A playmaker and a finisher", delta: 4 });
    else if (maker - avgMake < 1.5 && finisher - avgFin < 1.5) out.push({ label: "Three of a kind: no clear roles", delta: -2 });
    if (sk.some((s) => s.defensiveIQ >= 80)) out.push({ label: "A two-way presence", delta: 2 });
    else if (sk.every((s) => s.defensiveIQ < 66)) out.push({ label: "No one minding the defence", delta: -2 });
  } else {
    const hands = new Set(ps.map((p) => p.shoots ?? "L"));
    out.push(hands.size === 2 ? { label: "A left and a right shot", delta: 3 } : { label: `Both shoot ${[...hands][0] === "R" ? "right" : "left"}`, delta: -2 });
    const mover = sk.some((s) => playmaking(s) >= 78), stay = sk.some((s) => s.defensiveIQ >= 80);
    if (mover && stay) out.push({ label: "A puck-mover beside a defender", delta: 3 });
    else if (!stay) out.push({ label: "No shutdown defender", delta: -2 });
    else if (!mover) out.push({ label: "No one to move the puck", delta: -2 });
  }
  return out;
}

/** Time together at 5-on-5: up to +12, most of it in the first few hundred minutes. */
export function timeBonus(toiSeconds: number): number {
  return Math.round(12 * (1 - Math.exp(-toiSeconds / 60 / 250)));
}

/** How they've played together: their xGF% against their club's (50 without one), trusted more with minutes (up to ±12). */
export function playBonus(o: OnIce | undefined, club?: OnIce): number {
  if (!o || o.toi < 10 * 60) return 0;
  const trust = o.toi / (o.toi + 150 * 60);
  const base = club && club.toi > o.toi ? xgfPct(club) : 50;
  const v = (xgfPct(o) - (Number.isFinite(base) ? base : 50)) * 0.9 * trust;
  return Math.round(Math.max(-12, Math.min(12, Number.isFinite(v) ? v : 0)));
}

/** A unit's chemistry and what's behind it. */
export function lineChemistry(kind: UnitKind, ps: ChemPlayer[], together?: OnIce, club?: OnIce): { value: number; parts: ChemPart[] } {
  const parts = fitParts(kind, ps);
  const t = timeBonus(together?.toi ?? 0);
  if (t) parts.push({ label: `${Math.round((together?.toi ?? 0) / 60)} minutes together`, delta: t });
  const p = playBonus(together, club);
  if (p) parts.push({ label: p > 0 ? "Outplaying the rest of the team" : "Behind the rest of the team", delta: p });
  return { value: Math.max(10, Math.min(90, 50 + parts.reduce((s, x) => s + x.delta, 0))), parts };
}

/** On-ice rating points for a unit's chemistry: about ±1.5 at the extremes. */
export const lineChemRating = (value: number) => ((value - 50) / 40) * 1.5;

export const lineChemLabel = (v: number) => (v >= 70 ? "Clicking" : v >= 58 ? "Good" : v >= 45 ? "Settling" : v >= 35 ? "Awkward" : "Not working");
