/**
 * A finished season's yearbook, kept for good: the season itself (its games and box scores) is thrown away when the next
 * one starts, so what's worth remembering is written down here in a few kilobytes. Pure: built from the season (yearbookOffice.ts
 * puts it together with the review, the trades and the awards).
 */
import type { Season } from "./season/season.ts";
import type { GameResult } from "./season/types.ts";
import { homeOf } from "./season/playoffs.ts";

/** [day, the other club, goals for, against, how: 1 = at home, + 2 = overtime, + 4 = a shootout] */
export type BookGame = [number, string, number, number, number];
export const atHome = (g: BookGame) => (g[4] & 1) > 0;
export const extra = (g: BookGame): "OT" | "SO" | "" => (g[4] & 4 ? "SO" : g[4] & 2 ? "OT" : "");
export const won = (g: BookGame) => g[2] > g[3];

export interface BookMoment { order: number; when: string; title: string; text: string; tone?: "good" | "bad" }
export interface BookSeries { round: string; opp: string; w: number; l: number; won: boolean; games: BookGame[]; heroes: (string | null)[] /* who won it in overtime, game by game */ }
export interface BookTrade { when: string; partner: string; got: string; gave: string; key: string /* finds it in your trade log, while it's still there */ }
/** A player's season: skaters [gp, g, a, +/-, pim], goalies [gp, w, l, otl, saves, shots, shutouts]. */
export interface BookPlayer { id: number; name: string; pos: string; s: number[]; po?: number[] }
export interface Yearbook {
  year: number; team: string; result: string;
  record: { w: number; l: number; otl: number; pts: number; gf: number; ga: number };
  leagueRank: number; divRank: number | null; projected?: number | null;
  captain?: string;
  moments: BookMoment[]; honours: string[]; games: BookGame[]; series: BookSeries[]; trades: BookTrade[]; players: BookPlayer[];
  owner?: string;
  early?: true; // from before yearbooks were kept: the record book, career lines and trade log are all there is
}

const entry = (day: number, tri: string, homeTri: string, awayTri: string, r: GameResult): BookGame => {
  const home = homeTri === tri;
  return [day, home ? awayTri : homeTri, home ? r.homeGoals : r.awayGoals, home ? r.awayGoals : r.homeGoals, (home ? 1 : 0) + (r.endedIn === "OT" ? 2 : r.endedIn === "SO" ? 4 : 0)];
};
/** Every game of a club's season, in order. */
export const bookGames = (season: Season, tri: string): BookGame[] =>
  season.schedule.filter((g) => g.result && (g.homeTri === tri || g.awayTri === tri)).sort((a, b) => a.day - b.day).map((g) => entry(g.day, tri, g.homeTri, g.awayTri, g.result!));

/** Its playoff run, series by series, with who ended the overtime games. */
export function bookSeries(season: Season, tri: string, nameOf: (id: number) => string): BookSeries[] {
  const po = season.playoffs, out: BookSeries[] = [];
  po?.rounds.forEach((round, r) => {
    const i = round.findIndex((x) => x.high === tri || x.low === tri), s = round[i];
    if (!s) return;
    const high = s.high === tri;
    out.push({
      round: po.roundNames[r], opp: high ? s.low : s.high, w: high ? s.highWins : s.lowWins, l: high ? s.lowWins : s.highWins, won: s.winner === tri,
      games: s.games.map((g, n) => { const home = homeOf(s, n); return entry(n, tri, home, home === s.high ? s.low : s.high, g); }),
      heroes: s.games.map((g, n) => { const last = g.endedIn === "OT" ? season.boxes[`P${r}-${i}-${n}`]?.goals.at(-1) : undefined; return last ? nameOf(last[3]) : null; }),
    });
  });
  return out;
}

/** The big nights, from the box scores: the best by a player or two, the best comeback, the busiest shutout. */
export function bigNights(season: Season, tri: string, nameOf: (id: number) => string, club: (tri: string) => string, dayText: (day: number) => string): BookMoment[] {
  const out: BookMoment[] = [];
  const one: { size: number; id: number; g: number; a: number; at: BookGame }[] = [];
  let back: { by: number; at: BookGame } | null = null, wall: { id: number; saves: number; at: BookGame } | null = null;
  for (const g of season.schedule) {
    const box = season.boxes[`R${g.id}`];
    if (!g.result || !box || (g.homeTri !== tri && g.awayTri !== tri)) continue;
    const home = g.homeTri === tri, mine = home ? box.h : box.a, at = entry(g.day, tri, g.homeTri, g.awayTri, g.result);
    for (const s of mine.sk) if (s[1] >= 3 || s[1] + s[2] >= 4) one.push({ size: s[1] * 1.5 + s[2], id: s[0], g: s[1], a: s[2], at });
    if (won(at)) {
      let us = 0, them = 0, down = 0;
      for (const x of box.goals) { if ((x[2] === 0) === home) us++; else them++; down = Math.max(down, them - us); }
      if (down >= 2 && (!back || down > back.by)) back = { by: down, at };
      const keeper = mine.gk.length === 1 ? mine.gk[0] : null;
      if (keeper && keeper[3] === 0 && at[3] === 0 && keeper[2] >= 28 && (!wall || keeper[2] > wall.saves)) wall = { id: keeper[0], saves: keeper[2], at };
    }
  }
  const n = (x: number, word: string) => `${x} ${word}${x === 1 ? "" : "s"}`;
  const score = (at: BookGame) => `a ${Math.max(at[2], at[3])}-${Math.min(at[2], at[3])}${extra(at) === "OT" ? " overtime" : extra(at) === "SO" ? " shootout" : ""} ${won(at) ? "win over" : "loss to"} the ${club(at[1])}${atHome(at) ? "" : " on the road"}`;
  const add = (at: BookGame, title: string, text: string) => out.push({ order: at[0], when: dayText(at[0]), title, text, tone: "good" });
  const seen = new Set<number>();
  for (const x of one.sort((a, b) => b.size - a.size || Number(won(b.at)) - Number(won(a.at)))) {
    if (seen.has(x.id) || seen.size >= 3) continue;
    seen.add(x.id);
    const line = [x.g ? n(x.g, "goal") : "", x.a ? n(x.a, "assist") : ""].filter(Boolean).join(" and ");
    add(x.at, x.g >= 4 ? `${nameOf(x.id)} scores ${x.g}` : x.g === 3 ? `A hat trick for ${nameOf(x.id)}` : `${x.g + x.a} points for ${nameOf(x.id)}`, `${line[0].toUpperCase()}${line.slice(1)} in ${score(x.at)}.`);
  }
  const b = back as { by: number; at: BookGame } | null, w = wall as { id: number; saves: number; at: BookGame } | null;
  if (b) add(b.at, `Back from ${b.by} goals down`, `Down by ${b.by}, then ${score(b.at)}.`);
  if (w) add(w.at, `${nameOf(w.id)} stops all ${w.saves}`, `A ${w.saves}-save shutout in ${score(w.at)}.`);
  return out;
}
