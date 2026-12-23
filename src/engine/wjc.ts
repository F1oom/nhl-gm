/**
 * The IIHF World Junior Championship, every December 26 to January 5, played
 * alongside the NHL season (the league doesn't stop for it).
 *
 * The rules, from the IIHF and the 2027 tournament (Edmonton and Red Deer):
 *  - Ten under-20 national teams (players born in the year the tournament
 *    ends minus 20, or later: 2007 or later for 2027), up to 22 skaters and 3
 *    goalies each.
 *  - Two groups of five, drawn by the previous year's finish (a snake: 1, 4,
 *    5, 8, 9 in Group A; 2, 3, 6, 7, 10 in Group B, with the promoted team
 *    taking the relegated team's place). Each team plays the others in its
 *    group once: 3 points for a regulation win, 2 for an overtime or shootout
 *    win, 1 for an overtime or shootout loss.
 *  - The top four in each group go to the quarterfinals (1A v 4B, 2A v 3B,
 *    1B v 4A, 2B v 3A); the two last-placed teams play one relegation game,
 *    and the loser drops to Division I A for next year.
 *  - The semifinals are reseeded (best remaining team, by group placement,
 *    points, goal difference and goals, plays the worst), then the bronze and
 *    gold medal games.
 *  - Overtime: 5 minutes of 3-on-3 and a five-round shootout in the group
 *    stage; 10 minutes of 3-on-3 and a shootout in the relegation game,
 *    quarterfinals, semifinals and bronze game; 20-minute 3-on-3 periods until
 *    a goal for gold.
 *
 * The 2027 field, groups and day-by-day schedule are the real ones; later
 * years follow from each tournament's results.
 */
import { count } from "./words.ts";
import type { LeaguePlayer, LeagueTeam } from "./roster.ts";
import { buildSimTeam } from "./roster.ts";
import type { Position } from "./types.ts";
import { Rng } from "./sim/rng.ts";
import { simulateGame, type OvertimeRules } from "./sim/engine.ts";
import type { SimResult } from "./sim/events.ts";
import { skaterAttrs, goalieAttrs } from "./offseason/prospects.ts";
import { nationName, type IntlGame, type IntlLine, type IntlTeam, type Stage, type TableRow } from "./intl.ts";

/** Hosts announced by the IIHF (keyed by the season the tournament starts in: 2026 = the 2027 WJC). */
const HOSTS: Record<number, { place: string; nation: string; venues: [string, string] }> = {
  2026: { place: "Edmonton and Red Deer, Alberta", nation: "CAN", venues: ["Marchant Crane Centrium, Red Deer", "Rogers Place, Edmonton"] },
  2027: { place: "Tampere and Turku, Finland", nation: "FIN", venues: ["Gatorade Center, Turku", "Nokia Arena, Tampere"] },
  2028: { place: "Quebec City and Trois-Rivières, Quebec", nation: "CAN", venues: ["Colisée Vidéotron, Trois-Rivières", "Centre Vidéotron, Quebec City"] },
};
/** Later hosts, in rotation (not yet announced by the IIHF). */
const ROTATION = ["SWE", "CZE", "USA", "CAN", "SUI", "SVK", "FIN"];

/** The 2026 finish, with promoted Norway in relegated Denmark's place: the seeding for 2027. */
export const WJC_SEEDS_2027 = ["SWE", "CZE", "CAN", "FIN", "USA", "SUI", "LAT", "SVK", "GER", "NOR"];
/** Division I A nations that can win promotion. */
const DIV1A = ["DEN", "KAZ", "AUT", "FRA", "SLO", "HUN", "UKR", "JPN", "ITA"];

export const WJC_NATION_NAME: Record<string, string> = { HUN: "Hungary", JPN: "Japan" };
export const wjcNation = (c: string) => WJC_NATION_NAME[c] ?? nationName(c);

/** Days from December 26: the 2027 schedule (Dec 26-31 groups, Jan 2 quarterfinals and relegation, Jan 4 semis, Jan 5 medals). */
export const WJC_DAYS = { groupDays: [0, 1, 2, 3, 4, 5], qf: 7, sf: 9, medals: 10 };
/** The group-stage schedule by seed slot (A1-A5, B1-B5), the real 2027 order of games; home team first. */
const GROUP_TEMPLATE: [number, string, string][] = [
  [0, "B1", "B5"], [0, "A1", "A2"], [0, "B2", "B3"], [0, "A3", "A5"],
  [1, "B4", "B1"], [1, "A4", "A1"], [1, "B3", "B5"], [1, "A5", "A2"],
  [2, "A4", "A3"], [2, "B2", "B4"],
  [3, "B3", "B1"], [3, "A2", "A3"], [3, "B5", "B2"], [3, "A1", "A5"],
  [4, "B5", "B4"], [4, "A5", "A4"],
  [5, "B4", "B3"], [5, "A2", "A4"], [5, "B1", "B2"], [5, "A3", "A1"],
];

export interface WjcInfo { year: number; title: string; place: string; host: string; venues: [string, string]; seeds: string[]; groups: { A: string[]; B: string[] } }

/** The tournament that starts on December 26 of `seasonYear`. `seeds` is the field in seeding order (last year's finish). */
export function wjcFor(seasonYear: number, seeds: string[] = WJC_SEEDS_2027): WjcInfo {
  const h = HOSTS[seasonYear];
  const host = h?.nation ?? ROTATION[seasonYear % ROTATION.length];
  const A = [seeds[0], seeds[3], seeds[4], seeds[7], seeds[8]];
  const B = [seeds[1], seeds[2], seeds[5], seeds[6], seeds[9]];
  return {
    year: seasonYear, title: `${seasonYear + 1} World Junior Championship`,
    place: h?.place ?? `${wjcNation(host)} (host city to be decided)`, host,
    venues: h?.venues ?? ["Group A arena", "Group B arena"], seeds, groups: { A, B },
  };
}

/** Birth year cutoff: players born in this year or later are eligible. */
export const wjcBornFrom = (seasonYear: number) => seasonYear + 1 - 20;

// ---- rosters ------------------------------------------------------------

export const WJC_SIZE = { F: 14, D: 8, G: 3 } as const;
/** Under-20 depth by nation: how good a nation's best homegrown juniors outside our pool are. */
const U20_DEPTH: Record<string, number> = { CAN: 64, USA: 64, SWE: 62, FIN: 61, RUS: 62, CZE: 60, SVK: 58, SUI: 57, GER: 56, LAT: 54, NOR: 53, DEN: 53, KAZ: 52, AUT: 52, FRA: 50, SLO: 50, HUN: 48, UKR: 47, JPN: 46, ITA: 47 };
const FIRST: Record<string, string[]> = {
  CAN: ["Liam", "Carter", "Brayden", "Owen", "Cole", "Ethan", "Nolan", "Logan", "Tanner", "Jake"], USA: ["Jack", "Ryan", "Cole", "Mason", "Will", "Brody", "Charlie", "Luke", "Danny", "Sam"],
  SWE: ["Elias", "Lucas", "Oscar", "Hugo", "Viktor", "Axel", "Noah", "Filip", "Isak", "Melvin"], FIN: ["Eetu", "Aleksi", "Joona", "Veeti", "Otto", "Kasper", "Leo", "Niko", "Jere", "Topias"],
  CZE: ["Jakub", "Matěj", "Vojtěch", "Adam", "Tomáš", "Ondřej", "Filip", "David"], SVK: ["Samuel", "Šimon", "Adam", "Matúš", "Martin", "Tomáš", "Michal", "Lukáš"],
  SUI: ["Luca", "Nico", "Janis", "Gaëtan", "Andrea", "Simon", "Leon", "Noah"], GER: ["Luca", "Leon", "Moritz", "Tim", "Felix", "Jonas", "Nick", "Paul"],
  LAT: ["Dans", "Kristers", "Rūdolfs", "Roberts", "Kārlis", "Oskars", "Ralfs", "Toms"], NOR: ["Mats", "Tobias", "Sander", "Jonas", "Eirik", "Kristian", "Noah", "Emil"],
  DEN: ["Mikkel", "Frederik", "Mathias", "Oliver", "Magnus", "Emil", "Jonas", "Lucas"], KAZ: ["Daniil", "Artur", "Ilya", "Sayan", "Danil", "Yerkebulan", "Timur", "Nikita"],
  AUT: ["Lukas", "Tobias", "Florian", "Julian", "Paul", "Simon", "David", "Leon"], FRA: ["Hugo", "Théo", "Louis", "Nathan", "Jules", "Enzo", "Lucas", "Mathis"],
  SLO: ["Jan", "Luka", "Nik", "Žiga", "Rok", "Tim", "Matic", "Anže"], HUN: ["Bence", "Máté", "Levente", "Dominik", "Ádám", "Zsombor", "Balázs", "Milán"],
  UKR: ["Danylo", "Maksym", "Artem", "Oleksandr", "Bohdan", "Nazar", "Ivan", "Yaroslav"], JPN: ["Haruto", "Yuto", "Sota", "Riku", "Kaito", "Ren", "Daiki", "Shota"],
  ITA: ["Luca", "Matteo", "Simon", "Alex", "Tommaso", "Daniel", "Lorenzo", "Fabian"], RUS: ["Ivan", "Matvei", "Artyom", "Kirill", "Nikita", "Daniil", "Mikhail", "Yegor"],
};
const LAST: Record<string, string[]> = {
  CAN: ["Tremblay", "MacDonald", "Gagnon", "Wilson", "Campbell", "Roy", "Morrison", "Fraser", "Bouchard", "Stewart"], USA: ["Murphy", "Sullivan", "Miller", "Kelly", "Johnson", "Peterson", "Ryan", "Walsh", "Carlson", "Brennan"],
  SWE: ["Lindqvist", "Ekström", "Sundberg", "Nyberg", "Holmgren", "Wallin", "Åberg", "Lundin", "Forsell", "Hedlund"], FIN: ["Virtanen", "Mäkinen", "Heikkilä", "Lehtonen", "Koskinen", "Salonen", "Laine", "Nieminen", "Hakala", "Rantala"],
  CZE: ["Novák", "Dvořák", "Kučera", "Procházka", "Veselý", "Horák", "Němec", "Marek"], SVK: ["Horváth", "Kováč", "Baláž", "Tóth", "Lukáč", "Kmeť", "Hudec", "Sloboda"],
  SUI: ["Meier", "Keller", "Gerber", "Baumann", "Zürcher", "Kunz", "Suter", "Rochat"], GER: ["Müller", "Schmidt", "Fischer", "Weber", "Becker", "Krämer", "Wolf", "Richter"],
  LAT: ["Bērziņš", "Kalniņš", "Ozols", "Liepa", "Zariņš", "Vītols", "Siliņš", "Balodis"], NOR: ["Olsen", "Berg", "Haugen", "Hagen", "Bakken", "Dahl", "Strand", "Lund"],
  DEN: ["Nielsen", "Jensen", "Hansen", "Pedersen", "Larsen", "Madsen", "Kristensen", "Holm"], KAZ: ["Akhmetov", "Volkov", "Ivanov", "Sadykov", "Petrov", "Nurlanov", "Orlov", "Kim"],
  AUT: ["Huber", "Wagner", "Steiner", "Moser", "Bauer", "Lechner", "Brunner", "Egger"], FRA: ["Bertrand", "Moreau", "Girard", "Roux", "Fournier", "Morel", "Faure", "Mercier"],
  SLO: ["Kovač", "Horvat", "Krajnc", "Zupan", "Mlakar", "Kos", "Vidmar", "Golob"], HUN: ["Nagy", "Kovács", "Tóth", "Szabó", "Horváth", "Varga", "Kiss", "Molnár"],
  UKR: ["Shevchenko", "Bondarenko", "Kovalenko", "Tkachenko", "Kravchenko", "Melnyk", "Boyko", "Lysenko"], JPN: ["Sato", "Suzuki", "Takahashi", "Tanaka", "Watanabe", "Ito", "Nakamura", "Kobayashi"],
  ITA: ["Gruber", "Rossi", "Mair", "Kostner", "Pichler", "Hofer", "Ricci", "Colombo"], RUS: ["Smirnov", "Kuznetsov", "Popov", "Sokolov", "Morozov", "Volkov", "Fedorov", "Kozlov"],
};
const NATIONS = Object.keys(U20_DEPTH);

/** A junior from his nation's domestic leagues (not in any NHL club's system), the same every time for a nation, slot and year. */
export interface WjcFiller { id: number; name: string; pos: Position; overall: number; nation: string }
export function makeJunior(nation: string, slot: number, pos: Position, year: number): WjcFiller {
  const id = 6_000_000 + Math.max(0, NATIONS.indexOf(nation)) * 2000 + (year % 100) * 30 + slot;
  const rng = new Rng(id);
  const f = FIRST[nation] ?? FIRST.CAN, l = LAST[nation] ?? LAST.CAN;
  const overall = Math.round((U20_DEPTH[nation] ?? 50) - slot * 0.4 + (rng.next() - 0.5) * 4);
  return { id, name: `${f[rng.int(0, f.length - 1)]} ${l[rng.int(0, l.length - 1)]}`, pos, overall, nation };
}
export function juniorPlayer(f: WjcFiller): LeaguePlayer {
  const rng = new Rng(f.id * 31 + 7);
  return { id: f.id, name: f.name, team: f.nation, pos: f.pos, age: 18, overall: f.overall, shoots: rng.next() < 0.6 ? "L" : "R",
    skater: f.pos === "G" ? null : skaterAttrs(f.overall, f.pos, rng), goalie: f.pos === "G" ? goalieAttrs(f.overall, rng) : null };
}

export interface WjcCandidate { id: number; pos: Position; overall: number; nation: string; available: boolean }

/** Each nation's best 22 skaters (14 forwards, 8 defence, a third of the forwards centres) and 3 goalies, topped up from home. */
export function pickWjcRosters(info: WjcInfo, pool: WjcCandidate[]): { teams: IntlTeam[]; fillers: WjcFiller[] } {
  const fillers: WjcFiller[] = [];
  const teams = [...info.groups.A, ...info.groups.B].map((code) => {
    const mine = pool.filter((p) => p.available && p.nation === code);
    const by = (f: (p: WjcCandidate) => boolean) => mine.filter(f).sort((a, b) => b.overall - a.overall);
    const fwds = by((p) => p.pos !== "D" && p.pos !== "G");
    let F = fwds.slice(0, WJC_SIZE.F);
    const needC = Math.ceil(WJC_SIZE.F / 3);
    for (const c of fwds.filter((p) => p.pos === "C" && !F.includes(p))) {
      if (F.filter((p) => p.pos === "C").length >= needC) break;
      const wingers = F.filter((p) => p.pos !== "C");
      if (!wingers.length) break;
      F = [...F.filter((p) => p !== wingers[wingers.length - 1]), c];
    }
    const D = by((p) => p.pos === "D").slice(0, WJC_SIZE.D);
    const G = by((p) => p.pos === "G").slice(0, WJC_SIZE.G);
    const ids = [...F, ...D, ...G].map((p) => p.id);
    // a homegrown junior only makes the team over someone in our pool if he's better
    let slot = 0;
    const fill = (have: number, want: number, pos: (i: number) => Position) => {
      for (let i = have; i < want; i++) { const f = makeJunior(code, slot++, pos(i), info.year); fillers.push(f); ids.push(f.id); }
    };
    fill(F.length, WJC_SIZE.F, (i) => (["C", "LW", "RW"] as Position[])[i % 3]);
    fill(D.length, WJC_SIZE.D, () => "D");
    fill(G.length, WJC_SIZE.G, () => "G");
    return { code, name: wjcNation(code), players: ids };
  });
  return { teams, fillers };
}

// ---- the tournament -------------------------------------------------------

export interface WjcGame extends IntlGame { off: number; played: boolean; venue: 0 | 1 }
/** Who a picked player is (ratings frozen at selection, so the games replay the same). */
export interface WjcWho { name: string; pos: Position; ovr: number; org: string; from: string }
export interface WjcRecord extends WjcInfo {
  named: boolean;
  who: Record<number, WjcWho>; // everyone picked from an NHL system or the draft class (not the homegrown juniors)
  teams: IntlTeam[];
  fillers: WjcFiller[];
  games: WjcGame[];
  stats: Record<number, IntlLine>;
  /** Final placings 1-10, once it's over. */
  final?: string[];
  relegated?: string;
  promoted?: string; // next year's newcomer from Division I A
  mvp?: { id: number; name: string; nation: string; detail: string };
  goalie?: { id: number; name: string; nation: string; detail: string };
  done: boolean;
}

const seedOf = (year: number, i: number) => ((year * 104729 + i * 7919 + 17) >>> 0) || 1;

export function wjcOvertime(stage: Stage): OvertimeRules {
  if (stage === "group") return { length: 300, skaters: 3, untilGoal: false, shootoutRounds: 5 };
  if (stage === "gold") return { length: 1200, skaters: 3, untilGoal: true, shootoutRounds: 0 };
  return { length: 600, skaters: 3, untilGoal: false, shootoutRounds: 5 };
}

/** A fresh record with the group stage scheduled (rosters come later). */
export function scheduleWjc(info: WjcInfo): WjcRecord {
  const slot = (s: string) => (s[0] === "A" ? info.groups.A : info.groups.B)[Number(s[1]) - 1];
  const games: WjcGame[] = GROUP_TEMPLATE.map(([off, h, a], i) => ({
    id: `J${i}`, stage: "group" as Stage, group: h[0], home: slot(h), away: slot(a), hg: 0, ag: 0, end: "REG" as const,
    seed: seedOf(info.year, i), goals: [], off, played: false, venue: h[0] === "A" ? 0 : 1,
  }));
  return { ...info, named: false, who: {}, teams: [], fillers: [], games, stats: {}, done: false };
}

/** A group table with the IIHF's head-to-head tiebreak between two tied teams. */
export function groupTable(codes: string[], games: IntlGame[], seeds: string[]): TableRow[] {
  const rows = new Map(codes.map((c) => [c, { code: c, gp: 0, w: 0, otw: 0, otl: 0, t: 0, l: 0, pts: 0, gf: 0, ga: 0 }]));
  for (const g of games) {
    const h = rows.get(g.home), a = rows.get(g.away);
    if (!h || !a) continue;
    const homeWon = g.hg > g.ag;
    for (const [r, won, gf, ga] of [[h, homeWon, g.hg, g.ag], [a, !homeWon, g.ag, g.hg]] as const) {
      r.gp++; r.gf += gf; r.ga += ga;
      if (won) { if (g.end === "REG") { r.w++; r.pts += 3; } else { r.otw++; r.pts += 2; } }
      else if (g.end === "REG") r.l++; else { r.otl++; r.pts += 1; }
    }
  }
  const h2h = (x: string, y: string) => { const g = games.find((m) => (m.home === x && m.away === y) || (m.home === y && m.away === x)); if (!g) return 0; const xg = g.home === x ? g.hg : g.ag, yg = g.home === x ? g.ag : g.hg; return yg - xg; };
  return [...rows.values()].sort((x, y) => y.pts - x.pts || h2h(x.code, y.code) || (y.gf - y.ga) - (x.gf - x.ga) || y.gf - x.gf || seeds.indexOf(x.code) - seeds.indexOf(y.code));
}

function simTeams(rec: WjcRecord, byId: Map<number, LeaguePlayer>) {
  const out = new Map<string, ReturnType<typeof buildSimTeam>>();
  for (const t of rec.teams) {
    const ps = t.players.map((id) => byId.get(id)).filter((p): p is LeaguePlayer => !!p).map((p) => ({ ...p, team: t.code, injury: undefined }));
    out.set(t.code, buildSimTeam(ps, { tri: t.code, name: t.name } as LeagueTeam));
  }
  return out;
}

function withJuniors(rec: WjcRecord, players: Map<number, LeaguePlayer>): Map<number, LeaguePlayer> {
  const m = new Map(players);
  for (const f of rec.fillers) m.set(f.id, juniorPlayer(f));
  return m;
}

/** Replay one game exactly (for watching). */
export function replayWjcGame(rec: WjcRecord, gameId: string, players: Map<number, LeaguePlayer>): SimResult | null {
  const g = rec.games.find((x) => x.id === gameId);
  if (!g || !g.played) return null;
  const teams = simTeams(rec, withJuniors(rec, players));
  return simulateGame(teams.get(g.home)!, teams.get(g.away)!, g.seed, undefined, 1, wjcOvertime(g.stage));
}

/** Where each team finished its group (A1 = "A", 0), for knockout seeding. */
function placings(rec: WjcRecord) {
  const A = groupTable(rec.groups.A, rec.games.filter((g) => g.group === "A"), rec.seeds);
  const B = groupTable(rec.groups.B, rec.games.filter((g) => g.group === "B"), rec.seeds);
  return { A, B };
}
/** Ranking for reseeding: group placement, then points, goal difference, goals, seeding. */
function rankKey(rec: WjcRecord) {
  const { A, B } = placings(rec);
  const info = new Map<string, { place: number; row: TableRow }>();
  A.forEach((row, i) => info.set(row.code, { place: i, row }));
  B.forEach((row, i) => info.set(row.code, { place: i, row }));
  return (x: string, y: string) => {
    const a = info.get(x)!, b = info.get(y)!;
    return a.place - b.place || b.row.pts - a.row.pts || (b.row.gf - b.row.ga) - (a.row.gf - a.row.ga) || b.row.gf - a.row.gf || rec.seeds.indexOf(x) - rec.seeds.indexOf(y);
  };
}

const winner = (g: WjcGame) => (g.hg > g.ag ? g.home : g.away);
const loser = (g: WjcGame) => (g.hg > g.ag ? g.away : g.home);

/**
 * Play every game up to and including day `upTo` (days from December 26),
 * scheduling each knockout round once the one before it is done.
 */
export function advanceWjc(rec: WjcRecord, upTo: number, players: Map<number, LeaguePlayer>): WjcRecord {
  if (!rec.named || rec.done) return rec;
  const byId = withJuniors(rec, players);
  const teams = simTeams(rec, byId);
  const games = rec.games.map((g) => ({ ...g }));
  const stats: Record<number, IntlLine> = { ...rec.stats };
  const line = (id: number) => (stats[id] = stats[id] ? [...stats[id]] as IntlLine : [0, 0, 0, 0, 0]);
  const play = (g: WjcGame) => {
    const r = simulateGame(teams.get(g.home)!, teams.get(g.away)!, g.seed, undefined, 1, wjcOvertime(g.stage));
    g.hg = r.final.home; g.ag = r.final.away; g.end = r.endedIn; g.played = true;
    g.goals = r.events.filter((e) => e.type === "goal").map((e) => [e.scorer, e.assists[0] ?? 0, e.team === g.home ? 0 : 1] as [number, number, number]);
    for (const box of [r.home, r.away]) {
      for (const s of box.skaters) { const l = line(s.id); l[0]++; l[1] += s.goals; l[2] += s.assists; }
      for (const gl of box.goalies) if (gl.toiSeconds > 0) { const l = line(gl.id); l[0]++; l[3] += gl.shotsAgainst; l[4] += gl.saves; }
    }
  };
  let out: WjcRecord = { ...rec, games, stats };
  let n = games.length;
  const add = (stage: Stage, off: number, home: string, away: string, venue: 0 | 1) => {
    const g: WjcGame = { id: `J${n}`, stage, home, away, hg: 0, ag: 0, end: "REG", seed: seedOf(rec.year, n), goals: [], off, played: false, venue };
    n++; games.push(g); return g;
  };
  for (let day = 0; day <= Math.min(upTo, WJC_DAYS.medals); day++) {
    // schedule the next round when its day comes
    if (day === WJC_DAYS.qf && !games.some((g) => g.stage === "qf")) {
      const { A, B } = placings(out);
      add("qual", day, A[4].code, B[4].code, 1); // the relegation game (shown as such)
      add("qf", day, A[0].code, B[3].code, 0);
      add("qf", day, A[1].code, B[2].code, 1);
      add("qf", day, B[0].code, A[3].code, 0);
      add("qf", day, B[1].code, A[2].code, 1);
    }
    if (day === WJC_DAYS.sf && !games.some((g) => g.stage === "sf")) {
      const left = games.filter((g) => g.stage === "qf").map(winner).sort(rankKey(out));
      add("sf", day, left[0], left[3], 1);
      add("sf", day, left[1], left[2], 1);
    }
    if (day === WJC_DAYS.medals && !games.some((g) => g.stage === "gold")) {
      const sf = games.filter((g) => g.stage === "sf");
      add("bronze", day, loser(sf[0]), loser(sf[1]), 1);
      add("gold", day, winner(sf[0]), winner(sf[1]), 1);
    }
    for (const g of games) if (g.off === day && !g.played) play(g);
    out = { ...out, games: [...games], stats };
  }
  if (games.some((g) => g.stage === "gold" && g.played)) out = finish(out, byId);
  return out;
}

/** Final placings, relegation, next year's promoted team and the tournament's honours. */
function finish(rec: WjcRecord, byId: Map<number, LeaguePlayer>): WjcRecord {
  const g = (s: Stage) => rec.games.filter((x) => x.stage === s);
  const gold = g("gold")[0], bronze = g("bronze")[0], rel = g("qual")[0];
  const key = rankKey(rec);
  const qfLosers = g("qf").map(loser).sort(key);
  const final = [winner(gold), loser(gold), winner(bronze), loser(bronze), ...qfLosers, winner(rel), loser(rel)];
  const relegated = loser(rel);
  const rng = new Rng(rec.year * 977 + 5);
  const candidates = DIV1A.filter((c) => !final.includes(c));
  const promoted = candidates[Math.min(candidates.length - 1, Math.floor(rng.next() * rng.next() * candidates.length))]; // the stronger nations win it more often
  const nationOfId = new Map(rec.teams.flatMap((t) => t.players.map((id) => [id, t.code] as const)));
  const nameOf = (id: number) => byId.get(id)?.name ?? `#${id}`;
  const sk = Object.entries(rec.stats).map(([id, l]) => ({ id: Number(id), l })).filter((x) => byId.get(x.id)?.pos !== "G");
  const top = sk.sort((a, b) => (b.l[1] + b.l[2]) - (a.l[1] + a.l[2]) || b.l[1] - a.l[1] || (nationOfId.get(b.id) === final[0] ? 1 : 0) - (nationOfId.get(a.id) === final[0] ? 1 : 0))[0];
  const mvp = top ? { id: top.id, name: nameOf(top.id), nation: nationOfId.get(top.id) ?? "", detail: `${top.l[1]}G ${top.l[2]}A in ${count(top.l[0], "game")}` } : undefined;
  const gl = Object.entries(rec.stats).map(([id, l]) => ({ id: Number(id), l })).filter((x) => byId.get(x.id)?.pos === "G" && x.l[0] >= 3 && x.l[3] > 0)
    .sort((a, b) => b.l[4] / b.l[3] - a.l[4] / a.l[3])[0];
  const goalie = gl ? { id: gl.id, name: nameOf(gl.id), nation: nationOfId.get(gl.id) ?? "", detail: `${(gl.l[4] / gl.l[3]).toFixed(3).replace(/^0/, "")} SV% in ${count(gl.l[0], "game")}` } : undefined;
  return { ...rec, final, relegated, promoted, mvp, goalie, done: true };
}

/** Next year's seeding: this year's finish, the promoted team in the relegated team's place. */
export function nextSeeds(rec: WjcRecord): string[] {
  if (!rec.final) return rec.seeds;
  return rec.final.map((c) => (c === rec.relegated ? rec.promoted ?? c : c));
}

export const WJC_STAGE_LABEL: Partial<Record<Stage, string>> = { group: "Preliminary round", qual: "Relegation game", qf: "Quarterfinal", sf: "Semifinal", bronze: "Bronze medal game", gold: "Gold medal game" };
