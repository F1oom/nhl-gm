/**
 * The American Hockey League: every NHL club's affiliate plays a real season.
 *
 * 2026-27 as it is: 32 clubs in four divisions (the Islanders' affiliate moved
 * from Bridgeport to become the Hamilton Hammers, in the North), 72 games each
 * (36 at home), two points a win and one for an overtime or shootout loss.
 *
 * The Calder Cup playoffs use the format in place since 2022: 23 clubs, a
 * best-of-three first round with byes for the top seeds, best-of-five division
 * semifinals and finals, best-of-seven conference finals and final. The 2026
 * field was the top six of the eight-team Atlantic, the top five of the
 * seven-team North and Central and the top seven of the ten-team Pacific; with
 * Hamilton's move the AHL hasn't announced the 2027 field, so the same rule is
 * applied to the new sizes (top five of seven, top six of eight).
 *
 * Simplified: the season runs on the NHL's calendar (the AHL opens a few days
 * earlier and closes a few days later in reality).
 */
import type { LeaguePlayer, LeagueTeam } from "./roster.ts";
import type { GameResult } from "./season/types.ts";
import { Rng } from "./sim/rng.ts";
import { skaterAttrs, goalieAttrs } from "./offseason/prospects.ts";

export type AhlDiv = "Atlantic" | "North" | "Central" | "Pacific";
export interface AhlClub { id: string; name: string; short: string; nhl: string; div: AhlDiv; conf: "Eastern" | "Western" }

const club = (id: string, name: string, short: string, nhl: string, div: AhlDiv): AhlClub => ({ id, name, short, nhl, div, conf: div === "Atlantic" || div === "North" ? "Eastern" : "Western" });
export const AHL_CLUBS: AhlClub[] = [
  club("CLT", "Charlotte Checkers", "Charlotte", "FLA", "Atlantic"),
  club("HFD", "Hartford Wolf Pack", "Hartford", "NYR", "Atlantic"),
  club("HER", "Hershey Bears", "Hershey", "WSH", "Atlantic"),
  club("LV", "Lehigh Valley Phantoms", "Lehigh Valley", "PHI", "Atlantic"),
  club("PRO", "Providence Bruins", "Providence", "BOS", "Atlantic"),
  club("SPR", "Springfield Thunderbirds", "Springfield", "STL", "Atlantic"),
  club("WBS", "Wilkes-Barre/Scranton Penguins", "Wilkes-Barre/Scranton", "PIT", "Atlantic"),
  club("BEL", "Belleville Senators", "Belleville", "OTT", "North"),
  club("CLE", "Cleveland Monsters", "Cleveland", "CBJ", "North"),
  club("HAM", "Hamilton Hammers", "Hamilton", "NYI", "North"),
  club("LAV", "Laval Rocket", "Laval", "MTL", "North"),
  club("ROC", "Rochester Americans", "Rochester", "BUF", "North"),
  club("SYR", "Syracuse Crunch", "Syracuse", "TBL", "North"),
  club("TOR", "Toronto Marlies", "Toronto", "TOR", "North"),
  club("UTI", "Utica Comets", "Utica", "NJD", "North"),
  club("CHI", "Chicago Wolves", "Chicago", "CAR", "Central"),
  club("GR", "Grand Rapids Griffins", "Grand Rapids", "DET", "Central"),
  club("IA", "Iowa Wild", "Iowa", "MIN", "Central"),
  club("MB", "Manitoba Moose", "Manitoba", "WPG", "Central"),
  club("MIL", "Milwaukee Admirals", "Milwaukee", "NSH", "Central"),
  club("RFD", "Rockford IceHogs", "Rockford", "CHI", "Central"),
  club("TEX", "Texas Stars", "Texas", "DAL", "Central"),
  club("ABB", "Abbotsford Canucks", "Abbotsford", "VAN", "Pacific"),
  club("BAK", "Bakersfield Condors", "Bakersfield", "EDM", "Pacific"),
  club("CGY", "Calgary Wranglers", "Calgary", "CGY", "Pacific"),
  club("CV", "Coachella Valley Firebirds", "Coachella Valley", "SEA", "Pacific"),
  club("COL", "Colorado Eagles", "Colorado", "COL", "Pacific"),
  club("HSK", "Henderson Silver Knights", "Henderson", "VGK", "Pacific"),
  club("ONT", "Ontario Reign", "Ontario", "LAK", "Pacific"),
  club("SD", "San Diego Gulls", "San Diego", "ANA", "Pacific"),
  club("SJ", "San Jose Barracuda", "San Jose", "SJS", "Pacific"),
  club("TUC", "Tucson Roadrunners", "Tucson", "UTA", "Pacific"),
];
export const AHL_DIVS: AhlDiv[] = ["Atlantic", "North", "Central", "Pacific"];
export const ahlClub = (id: string) => AHL_CLUBS.find((c) => c.id === id);
export const affiliateOf = (nhl: string) => AHL_CLUBS.find((c) => c.nhl === nhl);
export const AHL_GAMES = 72;

/** Playoff spots and first-round byes by division size (the AHL's rule since 2022). */
export function playoffSpots(size: number): { spots: number; byes: number } {
  if (size >= 10) return { spots: 7, byes: 1 };
  if (size === 8) return { spots: 6, byes: 2 };
  return { spots: 5, byes: 3 };
}

// --- schedule -------------------------------------------------------------

export interface AhlGame { id: number; day: number; home: string; away: string; result?: GameResult }

/**
 * A 72-game schedule: mostly within the division, some within the conference,
 * a handful across; 36 home games each; spread over the season's days with
 * more games on weekends and no club playing twice in a day.
 */
export function ahlSchedule(seed: number, days: number[], weekend: (day: number) => boolean): AhlGame[] {
  const rng = new Rng(seed);
  const need = new Map(AHL_CLUBS.map((c) => [c.id, AHL_GAMES]));
  const pairs: [string, string][] = [];
  const weight = (a: AhlClub, b: AhlClub) => (a.div === b.div ? 8 : a.conf === b.conf ? 1.6 : 0.12);
  // fill the most-needy club first, against weighted opponents who still need games
  for (let guard = 0; guard < 5000; guard++) {
    const open = AHL_CLUBS.filter((c) => need.get(c.id)! > 0).sort((x, y) => need.get(y.id)! - need.get(x.id)! || x.id.localeCompare(y.id));
    if (open.length < 2) break;
    const a = open[0];
    const opps = open.slice(1);
    const b = rng.weightedPick(opps, (o) => weight(a, o) * (0.5 + need.get(o.id)! / AHL_GAMES));
    pairs.push([a.id, b.id]);
    need.set(a.id, need.get(a.id)! - 1);
    need.set(b.id, need.get(b.id)! - 1);
  }
  // home and away: alternate each pairing, then even out to 36 at home
  const homeCount = new Map(AHL_CLUBS.map((c) => [c.id, 0]));
  const seen = new Map<string, number>();
  const oriented = pairs.map(([a, b]) => {
    const k = a < b ? `${a}-${b}` : `${b}-${a}`;
    const n = seen.get(k) ?? 0;
    seen.set(k, n + 1);
    const [h, w] = n % 2 === 0 ? (homeCount.get(a)! <= homeCount.get(b)! ? [a, b] : [b, a]) : (homeCount.get(a)! < homeCount.get(b)! ? [a, b] : [b, a]);
    homeCount.set(h, homeCount.get(h)! + 1);
    return { home: h, away: w };
  });
  // spread over the days
  for (let i = oriented.length - 1; i > 0; i--) { const j = rng.int(0, i); [oriented[i], oriented[j]] = [oriented[j], oriented[i]]; }
  const games: AhlGame[] = [];
  const lastDay = new Map<string, number>();
  const pending = [...oriented];
  const perDay = Math.ceil(oriented.length / days.length);
  for (let di = 0; di < days.length && pending.length; di++) {
    const day = days[di];
    const left = days.length - di;
    const cap = Math.max(Math.ceil(pending.length / left), Math.round(perDay * (weekend(day) ? 1.6 : 0.7)));
    const busy = new Set<string>();
    for (let k = 0; k < pending.length && busy.size / 2 < cap; ) {
      const g = pending[k];
      const rested = (t: string) => (lastDay.get(t) ?? -9) < day - (pending.length > left * 12 ? 0 : 1);
      if (!busy.has(g.home) && !busy.has(g.away) && rested(g.home) && rested(g.away)) {
        games.push({ id: games.length, day, home: g.home, away: g.away });
        busy.add(g.home); busy.add(g.away); lastDay.set(g.home, day); lastDay.set(g.away, day);
        pending.splice(k, 1);
      } else k++;
    }
  }
  // anything left (a crowded finish) goes on the last days
  for (const g of pending) games.push({ id: games.length, day: days[days.length - 1], home: g.home, away: g.away });
  return games.sort((a, b) => a.day - b.day || a.id - b.id).map((g, i) => ({ ...g, id: i }));
}

// --- standings ------------------------------------------------------------

export interface AhlRecord { id: string; gp: number; w: number; l: number; otl: number; sol: number; pts: number; rw: number; gf: number; ga: number; streak: number; last10: string[] }
export const freshRecord = (id: string): AhlRecord => ({ id, gp: 0, w: 0, l: 0, otl: 0, sol: 0, pts: 0, rw: 0, gf: 0, ga: 0, streak: 0, last10: [] });

export function applyAhlResult(rec: Record<string, AhlRecord>, home: string, away: string, r: GameResult) {
  for (const [id, gf, ga] of [[home, r.homeGoals, r.awayGoals], [away, r.awayGoals, r.homeGoals]] as const) {
    const t = rec[id] ??= freshRecord(id);
    t.gp++; t.gf += gf; t.ga += ga;
    const won = r.winner === id;
    if (won) { t.w++; t.pts += 2; if (r.endedIn === "REG") t.rw++; t.streak = t.streak > 0 ? t.streak + 1 : 1; }
    else if (r.endedIn === "REG") { t.l++; t.streak = t.streak < 0 ? t.streak - 1 : -1; }
    else { if (r.endedIn === "SO") t.sol++; else t.otl++; t.pts++; t.streak = t.streak < 0 ? t.streak - 1 : -1; }
    t.last10 = [...t.last10, won ? "W" : r.endedIn === "REG" ? "L" : "O"].slice(-10);
  }
}

/** AHL tiebreakers: points percentage, then regulation wins, then goal difference. */
export function rankAhl(ids: string[], rec: Record<string, AhlRecord>): string[] {
  const r = (id: string) => rec[id] ?? freshRecord(id);
  const pct = (id: string) => (r(id).gp ? r(id).pts / (2 * r(id).gp) : 0);
  return [...ids].sort((a, b) => pct(b) - pct(a) || r(b).rw - r(a).rw || (r(b).gf - r(b).ga) - (r(a).gf - r(a).ga) || a.localeCompare(b));
}
export const divisionClubs = (div: AhlDiv) => AHL_CLUBS.filter((c) => c.div === div).map((c) => c.id);

// --- the Calder Cup -------------------------------------------------------

export interface AhlSeries { label: string; high: string; low: string; highWins: number; lowWins: number; bestOf: 3 | 5 | 7; games: GameResult[]; winner?: string; div?: AhlDiv }
export interface CalderCup { round: number; rounds: AhlSeries[][]; names: string[]; seeds: Record<string, number>; champion?: string }
export const ROUND_NAMES = ["First Round", "Division Semifinals", "Division Finals", "Conference Finals", "Calder Cup Finals"];

/** The bracket from the final standings: byes for the top seeds, best-of-three for the rest. */
export function createCalderCup(rec: Record<string, AhlRecord>): CalderCup {
  const seeds: Record<string, number> = {};
  const first: AhlSeries[] = [];
  for (const div of AHL_DIVS) {
    const ids = divisionClubs(div);
    const { spots, byes } = playoffSpots(ids.length);
    const order = rankAhl(ids, rec).slice(0, spots);
    order.forEach((id, i) => (seeds[id] = i + 1));
    const playing = order.slice(byes); // e.g. seeds 3-6 or 4-5 or 2-7
    for (let i = 0; i < playing.length / 2; i++) first.push({ label: `${div} first round`, high: playing[i], low: playing[playing.length - 1 - i], highWins: 0, lowWins: 0, bestOf: 3, games: [], div });
  }
  return { round: 0, rounds: [first], names: ROUND_NAMES, seeds };
}

const needed = (s: AhlSeries) => Math.ceil(s.bestOf / 2);
/** Who hosts game n of a series: the higher seed hosts the whole best-of-three, else 2-2-1 / 2-2-1-1-1. */
export function seriesHost(s: AhlSeries, n: number): string {
  if (s.bestOf === 3) return s.high;
  const order5 = [0, 0, 1, 1, 0], order7 = [0, 0, 1, 1, 0, 1, 0];
  return (s.bestOf === 5 ? order5 : order7)[n] === 0 ? s.high : s.low;
}
export function recordSeriesResult(s: AhlSeries, r: GameResult) {
  s.games.push(r);
  if (r.winner === s.high) s.highWins++; else s.lowWins++;
  if (s.highWins >= needed(s)) s.winner = s.high;
  else if (s.lowWins >= needed(s)) s.winner = s.low;
}

/** When a round is done, draw the next: division rounds reseed (top seed meets the lowest left). */
export function advanceCalderCup(cup: CalderCup, rec: Record<string, AhlRecord>) {
  if (cup.champion) return;
  const cur = cup.rounds[cup.round];
  if (cur.some((s) => !s.winner)) return;
  const pts = (id: string) => rec[id]?.pts ?? 0;
  const pair = (a: string, b: string, label: string, bestOf: 5 | 7, div?: AhlDiv): AhlSeries => {
    const [high, low] = (cup.seeds[a] ?? 99) !== (cup.seeds[b] ?? 99) && div ? ((cup.seeds[a] < cup.seeds[b]) ? [a, b] : [b, a]) : pts(a) >= pts(b) ? [a, b] : [b, a];
    return { label, high, low, highWins: 0, lowWins: 0, bestOf, games: [], div };
  };
  let next: AhlSeries[] = [];
  if (cup.round === 0) {
    for (const div of AHL_DIVS) {
      const ids = divisionClubs(div);
      const { byes } = playoffSpots(ids.length);
      const alive = [...Object.keys(cup.seeds).filter((id) => ids.includes(id) && cup.seeds[id] <= byes), ...cur.filter((s) => s.div === div).map((s) => s.winner!)]
        .sort((a, b) => cup.seeds[a] - cup.seeds[b]);
      next.push(pair(alive[0], alive[3], `${div} semifinal`, 5, div), pair(alive[1], alive[2], `${div} semifinal`, 5, div));
    }
  } else if (cup.round === 1) {
    for (const div of AHL_DIVS) { const w = cur.filter((s) => s.div === div).map((s) => s.winner!); next.push(pair(w[0], w[1], `${div} final`, 5, div)); }
  } else if (cup.round === 2) {
    const champ = (d: AhlDiv) => cur.find((s) => s.div === d)!.winner!;
    next = [pair(champ("Atlantic"), champ("North"), "Eastern Conference final", 7), pair(champ("Central"), champ("Pacific"), "Western Conference final", 7)];
  } else if (cup.round === 3) {
    next = [pair(cur[0].winner!, cur[1].winner!, "Calder Cup Finals", 7)];
  } else {
    cup.champion = cur[0].winner;
    return;
  }
  cup.rounds.push(next);
  cup.round++;
}

// --- rosters --------------------------------------------------------------

/** What an AHL club dresses at least: depth players on AHL contracts fill any gap. */
export const AHL_NEED = { F: 13, D: 7, G: 2 };
const DEPTH_FIRST = ["Austin", "Blake", "Brett", "Chase", "Cody", "Dawson", "Derek", "Drew", "Garrett", "Grant", "Jordan", "Kyle", "Lane", "Mitch", "Parker", "Reid", "Sean", "Shane", "Travis", "Wyatt", "Jonas", "Niklas", "Marek", "Tomas", "Ville", "Kasper", "Alexei", "Mathieu", "Olivier", "Samuel"];
const DEPTH_LAST = ["Abbott", "Barlow", "Cassidy", "Delaney", "Ellison", "Fenwick", "Garland", "Halverson", "Irwin", "Jessop", "Keller", "Lockhart", "Mahoney", "Norwood", "Oakes", "Pruitt", "Quigley", "Rasmussen", "Sheffield", "Thibault", "Upton", "Vasko", "Whitcomb", "Yates", "Ahlqvist", "Brodeur-Lalonde", "Cernak-Hayes", "Dvorsky", "Eklund-Ross", "Fortier"];

/** A club's depth players on AHL contracts for the season (the same ones all year). */
export function depthPlayers(clubId: string, year: number, need: { F: number; D: number; G: number }): LeaguePlayer[] {
  const ci = AHL_CLUBS.findIndex((c) => c.id === clubId);
  const rng = new Rng((year * 977 + ci * 7919 + 3) >>> 0);
  const out: LeaguePlayer[] = [];
  const add = (pos: "C" | "LW" | "RW" | "D" | "G", n: number) => {
    for (let i = 0; i < n; i++) {
      const ovr = rng.int(50, 60);
      const age = rng.int(23, 31);
      out.push({ id: 9_100_000 + ci * 100 + out.length, name: `${DEPTH_FIRST[rng.int(0, DEPTH_FIRST.length - 1)]} ${DEPTH_LAST[rng.int(0, DEPTH_LAST.length - 1)]}`, pos, age, overall: ovr, potential: ovr,
        team: clubId, shoots: rng.chance(0.6) ? "L" : "R", ...(pos === "G" ? { goalie: goalieAttrs(ovr, rng) } : { skater: skaterAttrs(ovr, pos, rng) }) } as LeaguePlayer);
    }
  };
  const fw: ("C" | "LW" | "RW")[] = ["C", "LW", "RW"];
  for (let i = 0; i < need.F; i++) add(fw[i % 3], 1);
  add("D", need.D);
  add("G", need.G);
  return out;
}
export const isDepthPlayer = (id: number) => id >= 9_100_000 && id < 9_200_000;

/**
 * AHL players are rated on the NHL's scale, so they're lifted for the AHL game
 * sim (relative strengths kept): scoring and save percentages then land where
 * the AHL's are.
 */
export function liftForAhl(p: LeaguePlayer, lift: number, club: string, goalieLift = lift): LeaguePlayer {
  if (p.pos === "G") lift = goalieLift;
  const up = (a: Record<string, number> | undefined) => (a ? Object.fromEntries(Object.entries(a).map(([k, v]) => [k, Math.min(99, v + lift)])) : undefined);
  return { ...p, team: club, overall: Math.min(99, p.overall + lift), skater: up(p.skater as unknown as Record<string, number>) as never, goalie: up(p.goalie as unknown as Record<string, number>) as never };
}

export const ahlTeam = (c: AhlClub): LeagueTeam => ({ tri: c.id, name: c.name, short: c.short, conference: c.conf, division: c.div } as unknown as LeagueTeam);
