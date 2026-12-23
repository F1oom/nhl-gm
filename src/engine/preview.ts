/**
 * The preseason magazine: Stanley Cup odds, the award favourites, players to
 * watch and a write-up for every club, made once when the season opens and
 * kept, so you can see at the end how the predictions held up.
 *
 *  - Cup odds: 4,000 simulated seasons. Each club's points are drawn around
 *    its projection (real results land within about 10 points either way),
 *    the top three in each division and two wild cards per conference make
 *    the playoffs, and every series is decided best-of-seven from the two
 *    clubs' strength. The odds are quoted the way a sportsbook would.
 *  - Award favourites: expected points from each player's rating and last
 *    season's scoring (Art Ross), points plus a contender's spotlight (Hart),
 *    defencemen's rating and scoring (Norris), starting goalies' rating and
 *    the defence in front of them (Vezina), and rookies (Calder).
 */
import type { LeaguePlayer, LeagueTeam } from "./roster.ts";
import { Rng } from "./sim/rng.ts";
import { nhlPace } from "./pipeline.ts";
import { skaterOffense } from "./playerPower.ts";

export interface Favourite { id: number; name: string; team: string; p: number; detail: string }
export interface TeamPreview { tri: string; rank: number; divRank: number; proj: number; verdict: string; text: string; cup: number; playoffs: number }
/** Bumped when the magazine's contents change, so a saved one is remade. */
export const MAG_VERSION = 4;
export interface Magazine {
  v?: number;
  year: number;
  late: boolean; // made after the season started
  teams: Record<string, TeamPreview>;
  awards: { artRoss: Favourite[]; hart: Favourite[]; norris: Favourite[]; vezina: Favourite[]; calder: Favourite[] };
  breakouts: { id: number; name: string; team: string; pos: string; age: number; ovr: number; pot: number }[];
}

export const AWARD_NAME: Record<keyof Magazine["awards"], string> = { artRoss: "Art Ross Trophy", hart: "Hart Trophy", norris: "Norris Trophy", vezina: "Vezina Trophy", calder: "Calder Trophy" };
export const AWARD_FOR: Record<keyof Magazine["awards"], string> = { artRoss: "the scoring title", hart: "MVP", norris: "best defenceman", vezina: "best goalie", calder: "rookie of the year" };

/** Odds the way a sportsbook quotes them (American): +450, -120. */
export function oddsText(p: number): string {
  if (p >= 0.5) return `-${Math.round((100 * p) / (1 - p) / 5) * 5}`;
  if (p < 0.002) return "+50000"; // the longest odds a book posts
  const v = (100 * (1 - p)) / p;
  return `+${v >= 2000 ? Math.round(v / 500) * 500 : v >= 1000 ? Math.round(v / 100) * 100 : v >= 300 ? Math.round(v / 25) * 25 : Math.round(v / 10) * 10}`;
}

/** The chance the stronger club wins a best-of-seven, given its chance in a single game. */
function seriesWin(g: number): number {
  let p = 0;
  for (let k = 0; k <= 3; k++) p += binom(3 + k, k) * g ** 4 * (1 - g) ** k;
  return p;
}
const binom = (n: number, k: number) => { let r = 1; for (let i = 1; i <= k; i++) r = (r * (n - k + i)) / i; return r; };

/** Stanley Cup and playoff chances from simulated seasons. */
export function cupOdds(teams: LeagueTeam[], proj: Record<string, number>, seed: number, runs = 4000): Record<string, { cup: number; playoffs: number }> {
  const rng = new Rng(seed);
  const cup: Record<string, number> = {}, po: Record<string, number> = {};
  const normal = () => { let u = 0, v = 0; while (!u) u = rng.next(); while (!v) v = rng.next(); return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v); };
  const game = (a: number, b: number) => 1 / (1 + Math.exp(-(a - b) / 28)); // a single game, from the two clubs' season strength
  for (let r = 0; r < runs; r++) {
    const pts: Record<string, number> = {};
    for (const t of teams) pts[t.tri] = (proj[t.tri] ?? 92) + normal() * 9;
    const champs: string[] = [];
    for (const conf of ["Eastern", "Western"]) {
      const ct = teams.filter((t) => t.conference === conf);
      const divs = [...new Set(ct.map((t) => t.division))];
      const tops = divs.map((d) => ct.filter((t) => t.division === d).sort((a, b) => pts[b.tri] - pts[a.tri]).slice(0, 3).map((t) => t.tri));
      const inn = new Set(tops.flat());
      const wc = ct.filter((t) => !inn.has(t.tri)).sort((a, b) => pts[b.tri] - pts[a.tri]).slice(0, 2).map((t) => t.tri);
      for (const t of [...inn, ...wc]) po[t] = (po[t] ?? 0) + 1;
      // the NHL bracket: the better division winner meets the second wild card
      const [d1, d2] = tops[0][0] && pts[tops[0][0]] >= pts[tops[1][0]] ? [tops[0], tops[1]] : [tops[1], tops[0]];
      const play = (a: string, b: string) => (rng.next() < seriesWin(game(pts[a], pts[b])) ? a : b);
      const sideA = play(play(d1[0], wc[1]), play(d1[1], d1[2]));
      const sideB = play(play(d2[0], wc[0]), play(d2[1], d2[2]));
      champs.push(play(sideA, sideB));
    }
    const winner = rng.next() < seriesWin(game(pts[champs[0]], pts[champs[1]])) ? champs[0] : champs[1];
    cup[winner] = (cup[winner] ?? 0) + 1;
  }
  const out: Record<string, { cup: number; playoffs: number }> = {};
  for (const t of teams) out[t.tri] = { cup: (cup[t.tri] ?? 0) / runs, playoffs: (po[t.tri] ?? 0) / runs };
  return out;
}

/** Turn scores into chances: the clear favourite gets the lion's share, a deep field spreads them. */
function chances<T>(rows: { x: T; score: number }[], spread: number, top = 8): { x: T; p: number }[] {
  const best = rows.sort((a, b) => b.score - a.score).slice(0, top * 2);
  const w = best.map((r) => Math.exp((r.score - best[0].score) / spread));
  const sum = w.reduce((a, b) => a + b, 0) * 1.08; // a little left for the field
  return best.slice(0, top).map((r, i) => ({ x: r.x, p: w[i] / sum }));
}

export interface PreviewInput {
  year: number;
  late: boolean;
  teams: LeagueTeam[];
  proj: Record<string, number>;
  nhl: Record<string, LeaguePlayer[]>; // each club's NHL roster
  lastSeason: (id: number) => { gp: number; p: number; team: string } | null; // last season's line
  rookie: (p: LeaguePlayer) => boolean;
}

/** Expected points over a season, from his rating and last season's scoring. */
function expectedPoints(p: LeaguePlayer, last: { gp: number; p: number } | null): number {
  // his overall, nudged by how offensive his game is (a playmaker outscores a shutdown man of the same rating)
  const off = p.skater ? skaterOffense(p.skater) : p.overall;
  const byRating = nhlPace(p.overall + (off - p.overall) * 0.5, p.pos) * 82;
  if (!last || last.gp < 25) return byRating;
  return 0.5 * byRating + 0.5 * (last.p / last.gp) * 82;
}

export function buildMagazine(o: PreviewInput): Magazine {
  const odds = cupOdds(o.teams, o.proj, o.year * 7919 + 13);
  const ranked = [...o.teams].sort((a, b) => o.proj[b.tri] - o.proj[a.tri]);
  const all = o.teams.flatMap((t) => (o.nhl[t.tri] ?? []).map((p) => ({ p, team: t.tri })));
  const fmt = (n: number) => Math.round(n);

  // awards
  const skaters = all.filter(({ p }) => p.pos !== "G").map(({ p, team }) => ({ p, team, xp: expectedPoints(p, o.lastSeason(p.id)) }));
  const fav = (rows: { x: { p: LeaguePlayer; team: string; detail: string }; score: number }[], spread: number): Favourite[] =>
    chances(rows, spread).map(({ x, p }) => ({ id: x.p.id, name: x.p.name, team: x.team, p, detail: x.detail }));
  const artRoss = fav(skaters.map((s) => ({ x: { ...s, detail: `about ${fmt(s.xp)} points` }, score: s.xp })), 7);
  const hart = fav(skaters.map((s) => ({ x: { ...s, detail: `about ${fmt(s.xp)} points for a ${fmt(o.proj[s.team])}-point club` }, score: s.xp + (o.proj[s.team] - 92) * 0.35 + (s.p.pos === "D" ? -6 : 0) })), 8);
  const norris = fav(skaters.filter((s) => s.p.pos === "D").map((s) => ({ x: { ...s, detail: `${s.p.overall} rated, about ${fmt(s.xp)} points` }, score: s.p.overall * 1.4 + s.xp * 0.5 })), 4);
  const starters = o.teams.map((t) => ({ t: t.tri, g: (o.nhl[t.tri] ?? []).filter((p) => p.pos === "G").sort((a, b) => b.overall - a.overall)[0] })).filter((x) => x.g);
  const vezina = fav(starters.map(({ t, g }) => ({ x: { p: g!, team: t, detail: `${g!.overall} rated, behind a ${fmt(o.proj[t])}-point club` }, score: g!.overall * 2 + (o.proj[t] - 92) * 0.25 })), 4);
  const calder = fav(all.filter(({ p }) => o.rookie(p)).map(({ p, team }) => ({ x: { p, team, detail: `${p.overall} rated at ${p.age}, potential ${p.potential ?? p.overall}` }, score: p.overall + ((p.potential ?? p.overall) - p.overall) * 0.3 + (p.pos === "G" ? -4 : 0) })), 3);

  const breakouts = all.filter(({ p }) => (p.age ?? 30) <= 23 && (p.potential ?? p.overall) - p.overall >= 5 && p.overall >= 70)
    .sort((a, b) => ((b.p.potential ?? 0) - b.p.overall) * 2 + b.p.overall * 0.2 - (((a.p.potential ?? 0) - a.p.overall) * 2 + a.p.overall * 0.2)).slice(0, 8)
    .map(({ p, team }) => ({ id: p.id, name: p.name, team, pos: p.pos, age: p.age ?? 20, ovr: p.overall, pot: p.potential ?? p.overall }));

  // depth: the bottom six forwards, ranked across the league (1 = deepest)
  const bottomSix = (tri: string) => { const f = (o.nhl[tri] ?? []).filter((p) => p.pos !== "D" && p.pos !== "G").sort((a, b) => b.overall - a.overall).slice(6, 12); return f.length ? f.reduce((s, p) => s + p.overall, 0) / 6 : 0; };
  const byDepth = [...o.teams].sort((a, b) => bottomSix(b.tri) - bottomSix(a.tri)).map((t) => t.tri);

  // a write-up for every club
  const teams: Record<string, TeamPreview> = {};
  for (const t of o.teams) {
    const rank = ranked.findIndex((x) => x.tri === t.tri) + 1;
    const div = o.teams.filter((x) => x.division === t.division).sort((a, b) => o.proj[b.tri] - o.proj[a.tri]);
    const divRank = div.findIndex((x) => x.tri === t.tri) + 1;
    teams[t.tri] = { tri: t.tri, rank, divRank, proj: o.proj[t.tri], cup: odds[t.tri].cup, playoffs: odds[t.tri].playoffs, ...writeUp(t, rank, divRank, o, odds[t.tri].cup, odds[t.tri].playoffs, byDepth.indexOf(t.tri) + 1, o.teams.length) };
  }
  return { v: MAG_VERSION, year: o.year, late: o.late, teams, awards: { artRoss, hart, norris, vezina, calder }, breakouts };
}

/** The headline verdict, from the simulated odds. */
const verdictOf = (cup: number, playoffs: number) =>
  cup >= 0.08 ? "Cup favourites" : cup >= 0.03 ? "Contenders" : playoffs >= 0.6 ? "A playoff team" : playoffs >= 0.3 ? "On the bubble" : playoffs >= 0.08 ? "Long shots" : "Rebuilding";
const ord = (n: number) => `${n}${n % 100 >= 11 && n % 100 <= 13 ? "th" : ["th", "st", "nd", "rd"][n % 10] ?? "th"}`;

function writeUp(t: LeagueTeam, rank: number, divRank: number, o: PreviewInput, cup: number, playoffs: number, depthRank: number, clubs: number): { verdict: string; text: string } {
  const verdict = verdictOf(cup, playoffs);
  const roster = [...(o.nhl[t.tri] ?? [])].sort((a, b) => b.overall - a.overall);
  const rng = new Rng((o.year * 131 + t.tri.charCodeAt(0) * 17 + t.tri.charCodeAt(2)) >>> 0);
  const pick = <T,>(xs: T[]) => xs[rng.int(0, xs.length - 1)];
  const parts: string[] = [];
  parts.push(pick([
    `Picked ${ord(divRank)} in the ${t.division} and ${ord(rank)} in the league, with about ${Math.round(o.proj[t.tri])} points`,
    `Our projection: about ${Math.round(o.proj[t.tri])} points, ${ord(divRank)} in the ${t.division}`,
  ]) + ".");
  const star = roster.find((p) => p.pos !== "G");
  if (star) parts.push(pick([`Everything runs through ${star.name} (${star.overall}).`, `${star.name} (${star.overall}) is the player the others build around.`, `It starts with ${star.name}, rated ${star.overall}.`]));
  const g = roster.filter((p) => p.pos === "G")[0];
  if (g) parts.push(g.overall >= 88 ? `${g.name} gives them one of the best goalies in the league.` : g.overall <= 78 ? `Goaltending is the worry: ${g.name} (${g.overall}) has to steal some games.` : `${g.name} (${g.overall}) is a solid starter in goal.`);
  const newcomer = roster.filter((p) => { const l = o.lastSeason(p.id); return l && l.team !== t.tri; })[0];
  if (newcomer) parts.push(pick([`The newcomer to watch: ${newcomer.name}.`, `${newcomer.name} is new this season.`, `Keep an eye on ${newcomer.name}, new to the club.`]));
  const top9 = roster.filter((p) => p.pos !== "G").slice(0, 9);
  const age = top9.reduce((s, p) => s + (p.age ?? 27), 0) / Math.max(1, top9.length);
  if (age >= 30) parts.push("An old core: the window is now.");
  else if (age <= 25.5) parts.push("One of the youngest groups in the league, and getting better.");
  if (depthRank > clubs - 5) parts.push("The question is depth: the bottom six is among the thinnest in the league.");
  else if (depthRank <= 4) parts.push("Four lines deep: few clubs can match their bottom six.");
  return { verdict, text: parts.join(" ") };
}
