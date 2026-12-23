/**
 * The prospect report: what your development staff says about a player in
 * your system (an unsigned draft pick in junior, college or Europe, or a young
 * pro in your minors). Where he projects in the NHL, how far away he is, and
 * a month-by-month read on his play against what a player of his ability
 * should be doing in that league.
 */
import { count } from "./words.ts";
import type { Position } from "./types.ts";
import { leaguePace, leagueOf, leagueName } from "./pipeline.ts";

/** Where his ceiling puts him in an NHL lineup. */
export function projection(pos: Position, pot: number): string {
  if (pos === "G") return pot >= 86 ? "an NHL starter" : pot >= 80 ? "an NHL backup who could push for starts" : pot >= 74 ? "a third goalie, an injury call-up" : "a minor-league goalie";
  if (pos === "D") return pot >= 88 ? "a No. 1 defenceman" : pot >= 82 ? "a top-pair defenceman" : pot >= 77 ? "a second-pair defenceman" : pot >= 72 ? "a third-pair defenceman" : "minor-league depth";
  return pot >= 88 ? "a first-line forward" : pot >= 82 ? "a top-six forward" : pot >= 77 ? "a middle-six forward" : pot >= 72 ? "a bottom-six forward" : "minor-league depth";
}

/** The rating a player needs to hold down an NHL job (a little higher for goalies). */
export const NHL_READY: Record<"G" | "S", number> = { G: 76, S: 73 };

/** How far from the NHL he is: seasons of growth until he's ready (yearly growth from the development curve). */
export function eta(ovr: number, pot: number, age: number, pos: Position, yearly: (ovr: number, age: number) => number): { years: number | null; text: string } {
  const need = Math.min(pot, NHL_READY[pos === "G" ? "G" : "S"]);
  if (pot < NHL_READY[pos === "G" ? "G" : "S"] - 1) return { years: null, text: "unlikely to be an NHL regular" };
  let o = ovr, a = age, y = 0;
  while (o < need && y < 8) { o = Math.min(pot, o + Math.max(0.5, yearly(o, a))); a++; y++; }
  if (y === 0) return { years: 0, text: "ready for the NHL now" };
  return { years: y, text: y === 1 ? "about a season away from the NHL" : y <= 3 ? `about ${y} seasons away from the NHL` : "a long-term project, four or more seasons away" };
}

/** One stretch of a season (games, goals, assists; for a goalie, shots and saves). */
export interface Stretch { gp: number; g: number; a: number; sa?: number; sv?: number }

/** How he did over a stretch, against what a player of his ability does in that league. */
export function monthRead(name: string, pos: Position, ovr: number, league: string, club: string, s: Stretch): { text: string; tone?: "good" | "bad" } | null {
  if (s.gp < 3) return null;
  const where = `${club} (${leagueName(league)})`;
  if (pos === "G") {
    if (!s.sa) return null;
    const sv = (s.sv ?? 0) / s.sa, par = leagueOf(league).svp + (ovr - 72) * 0.0015;
    const pct = sv.toFixed(3).replace(/^0/, "");
    if (sv >= par + 0.012) return { text: `${name} was outstanding for ${where}: a ${pct} save percentage in ${count(s.gp, "game")}.`, tone: "good" };
    if (sv <= par - 0.015) return { text: `A rough month for ${name} in ${where}: ${pct} in ${count(s.gp, "game")}. The staff wants to see him settle.`, tone: "bad" };
    return { text: `${name} gave ${where} steady goaltending: ${pct} in ${count(s.gp, "game")}.` };
  }
  const p = s.g + s.a, ppg = p / s.gp, par = leaguePace(ovr, pos, league);
  const line = `${s.g}-${s.a}-${p} in ${count(s.gp, "game")}`;
  if (ppg >= par * 1.35 && p >= 4) return { text: `${name} is on a tear for ${where}: ${line}. He's playing above what we expected of him.`, tone: "good" };
  if (ppg <= par * 0.6) return { text: `A quiet month for ${name} with ${where}: ${line}. The staff is working with him on ${pos === "D" ? "moving the puck up ice" : "getting to the net"}.`, tone: "bad" };
  return { text: `${name} had a solid month for ${where}: ${line}, about what we'd expect.` };
}
