/**
 * Looking back at a trade: what each side has got out of it. A player counts for what he's done for the club that got
 * him since the deal, and for what he's worth now if it still has him; a pick counts as whoever it was used on, or as
 * the pick it still is. Both are on the scale trades are valued on (engine/trades.ts), so an average first is about 34
 * and a star's best season about 40.
 */
import type { Position } from "./types.ts";

/** A player's part of a trade, noted as it's made: who he was that day, and his season so far. */
export interface DealPlayer { id: number; name: string; pos: Position; age: number; ovr: number; val: number; base?: Line }
/** A pick's: its id ("EDM-2027-R1"). `to`: a third club that took it for keeping salary. */
export interface DealPick { pick: string; val: number; top?: number; to?: string }
export type DealAsset = DealPlayer | DealPick;
export const isPick = (a: DealAsset): a is DealPick => "pick" in a;
/** What became of a pick: who it was used on, or the pick given in its place (it landed inside its protection). */
export type PickResult = { id: number; name: string; pos: Position; overall: number; by: string } | { instead: string };

/** Games, goals, assists, saves, shots against, wins. */
export type Line = [number, number, number, number, number, number];
export const addLines = (a: Line, b: Line, sign = 1): Line => a.map((x, i) => Math.max(0, x + sign * b[i])) as Line;
export const NO_LINE: Line = [0, 0, 0, 0, 0, 0];

/** What a stretch of games was worth, past what anybody you could call up would have done: about 25 for a 60-point forward's season. */
export function production(pos: Position, [gp, g, a, saves, sa]: Line): number {
  if (gp <= 0) return 0;
  const v = pos === "G" ? (saves - sa * 0.89) * 0.75 : pos === "D" ? g * 0.8 + a * 0.55 - gp * 0.015 : g * 0.75 + a * 0.5 - gp * 0.12;
  return Math.max(0, v);
}
export function lineText(pos: Position, [gp, g, a, saves, sa, w]: Line): string {
  if (gp <= 0) return "hasn’t played for them";
  const games = `${gp} game${gp === 1 ? "" : "s"}`;
  return pos === "G" ? `${games}, ${w} win${w === 1 ? "" : "s"}, ${sa ? (saves / sa).toFixed(3).replace(/^0/, "") : "no shots"}` : `${games}, ${g} goal${g === 1 ? "" : "s"}, ${a} assist${a === 1 ? "" : "s"}`;
}

export type DealWord = "won" | "ahead" | "even" | "behind" | "lost";
/** Who's come out ahead. `early`: hardly a third of a season's gone by, so it's only the first look. */
export interface DealVerdict { word: DealWord; early: boolean; share: number /* yours of the two together, 0 to 1 */ }
export function verdictOf(yours: number, theirs: number, seasons: number): DealVerdict {
  const all = yours + theirs, share = all < 1 ? 0.5 : yours / all, gap = Math.abs(yours - theirs);
  const word: DealWord = gap < 4 || Math.abs(share - 0.5) < 0.05 ? "even" : share >= 0.65 ? "won" : share > 0.5 ? "ahead" : share <= 0.35 ? "lost" : "behind";
  return { word, early: seasons < 0.35, share };
}
