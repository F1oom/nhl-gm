/**
 * The midseason break: each February the league stops for one of three
 * events, on the real calendar where it's known and a four-year rotation after:
 *
 *  - All-Star Weekend (2027 and most years), the 2027 format: Canada, the
 *    United States, Sweden, Finland and a World team, 11 players a side, a
 *    3-on-3 round robin of five-minute games (ties allowed: 2 points a win, 1
 *    a tie), a 10-minute final between the top two, and the skills competition.
 *  - The World Cup of Hockey (2028, then every four years, between the
 *    Olympics): see worldCupFor below. (The 4 Nations Face-Off, a one-off in
 *    2025, stays here for old saves.)
 *  - 4 Nations, the 2025 rules: 5-on-5,
 *    best-on-best, 23-man rosters; a round robin (3 points a regulation win,
 *    2 an overtime or shootout win, 1 an overtime or shootout loss; ties go to
 *    10 minutes of 3-on-3 and a shootout), then a final with NHL playoff
 *    overtime (20-minute 5-on-5 periods until a goal).
 *  - The Winter Olympics (2030, 2034, ...), the IIHF's 2026 rules: twelve
 *    nations, 25-man rosters, three groups of four; the top four go straight to
 *    the quarterfinals, 5th-12th play qualification games; semifinals reseeded;
 *    overtime is 5 minutes of 3-on-3 then a five-round shootout in the groups,
 *    10 minutes of 3-on-3 then a shootout in the knockouts, and 20-minute
 *    3-on-3 periods until a goal for gold.
 *
 * Russia and Belarus stay out of international events (the IIHF suspension);
 * their players join the World team at the All-Star Game. Nations without
 * enough NHL players fill out their rosters from their domestic leagues.
 */
import type { LeaguePlayer } from "./roster.ts";
import type { Position } from "./types.ts";
import { Rng } from "./sim/rng.ts";
import { skaterAttrs, goalieAttrs } from "./offseason/prospects.ts";

export type BreakKind = "allstar" | "fournations" | "olympics" | "worldcup";
export interface BreakInfo { kind: BreakKind; year: number; title: string; place: string; nations: string[] }

/** Share of the regular season played before the break (early February). */
export const BREAK_FRACTION = 0.6;
/** Rosters are named this many days before the break. */
export const ROSTER_LEAD_DAYS = 21;

export const NATION_NAME: Record<string, string> = {
  CAN: "Canada", USA: "United States", SWE: "Sweden", FIN: "Finland", CZE: "Czechia", SUI: "Switzerland", SVK: "Slovakia",
  GER: "Germany", LAT: "Latvia", DEN: "Denmark", NOR: "Norway", AUT: "Austria", FRA: "France", ITA: "Italy", SLO: "Slovenia",
  RUS: "Russia", BLR: "Belarus", AUS: "Australia", KAZ: "Kazakhstan", UKR: "Ukraine", GBR: "Great Britain", WLD: "World",
};
export const nationName = (c: string) => NATION_NAME[c] ?? c;
/** Suspended from IIHF events since 2022. */
export const BANNED = new Set(["RUS", "BLR"]);

const OLYMPIC_HOST: Record<number, { place: string; nation?: string }> = {
  2030: { place: "French Alps", nation: "FRA" },
  2034: { place: "Salt Lake City–Utah", nation: "USA" },
};
const OLYMPIC_CORE = ["CAN", "USA", "SWE", "FIN", "CZE", "SUI", "SVK", "GER", "LAT", "DEN"];
const OLYMPIC_FILL = ["FRA", "NOR", "AUT", "ITA", "SLO"];

/** The event in the break of the season that starts in `seasonYear` (it's played the next February). */
export function breakFor(seasonYear: number, hostClub?: (seed: number) => string): BreakInfo {
  const feb = seasonYear + 1;
  if (feb % 4 === 2 && feb >= 2030) {
    const host = OLYMPIC_HOST[feb];
    const field = [...OLYMPIC_CORE];
    if (host?.nation && !field.includes(host.nation)) field.push(host.nation);
    for (const n of OLYMPIC_FILL) if (field.length < 12 && !field.includes(n)) field.push(n);
    return { kind: "olympics", year: seasonYear, title: `${feb} Winter Olympics`, place: host?.place ?? "Winter Olympics", nations: field };
  }
  if (feb % 4 === 0) return worldCupFor(seasonYear);
  return {
    kind: "allstar", year: seasonYear, title: `${feb} NHL All-Star Weekend`,
    place: feb === 2027 ? "UBS Arena, Long Island" : hostClub ? `Hosted by the ${hostClub(feb)}` : "All-Star Weekend",
    nations: ["CAN", "USA", "SWE", "FIN", "WLD"],
  };
}

/**
 * The World Cup of Hockey, run by the NHL and NHLPA every four years between
 * the Olympics (2028, 2032, ...), during a 17-day break in February. The 2028
 * edition, as announced: eight national teams (no hybrid teams), NHL rules on
 * NHL rinks, two groups of four (one in Calgary with host Canada, one in
 * Prague with host Czechia), the top three in each group advance: group
 * winners go straight to the semifinals, second and third play an elimination
 * game; semifinals and final in Edmonton; 17 games in all; playoff overtime
 * (20-minute 5-on-5 periods until a goal) in the knockout games.
 *
 * Not yet announced, so assumed here: the other six teams (the United
 * States, Sweden and Finland, who are presumed; Switzerland, Germany and
 * Slovakia, the likeliest of the rest; Russia isn't expected while the war
 * goes on), who goes in which group (by strength), the semifinal pairings
 * (each group winner meets the other group's elimination-game winner),
 * 3-2-1-0 points and the 4 Nations' round-robin overtime (10 minutes of 3-on-3,
 * then a shootout), and 23-man rosters.
 */
export function worldCupFor(seasonYear: number): BreakInfo {
  const feb = seasonYear + 1;
  return {
    kind: "worldcup", year: seasonYear, title: `${feb} World Cup of Hockey`,
    place: feb === 2028 ? "Calgary, Prague and Edmonton" : "host cities to be decided",
    nations: ["CAN", "CZE", "USA", "SWE", "FIN", "SUI", "GER", "SVK"],
  };
}
/** World Cup groups: the hosts head them (2028: Canada in Calgary, Czechia in Prague); the rest are split by strength. */
export function worldCupGroups(nations: string[], strength: (c: string) => number): Record<string, string[]> {
  const hosts = ["CAN", "CZE"];
  const rest = nations.filter((n) => !hosts.includes(n)).sort((a, b) => strength(b) - strength(a));
  // a snake that evens out the groups: Canada (the stronger host) gets the 2nd, 3rd and 6th seeds; Czechia the 1st, 4th and 5th
  return { A: ["CAN", rest[1], rest[2], rest[5]].filter(Boolean), B: ["CZE", rest[0], rest[3], rest[4]].filter(Boolean) };
}
export const WORLD_CUP_GROUP_CITY: Record<string, string> = { A: "Calgary", B: "Prague" };

/** A player's national team. Players the data doesn't cover (drafted in this league) get one by the league's mix. */
export function nationOf(id: number, table: Record<string, string>): string {
  const t = table[id];
  if (t) return t;
  const r = ((Math.imul(id ^ 0x9e3779b9, 2654435761) >>> 0) % 1000) / 1000;
  const mix: [number, string][] = [[0.4, "CAN"], [0.66, "USA"], [0.76, "SWE"], [0.82, "FIN"], [0.88, "RUS"], [0.91, "CZE"], [0.93, "SUI"], [0.95, "SVK"], [0.97, "GER"], [0.98, "LAT"], [0.99, "DEN"], [1.01, "NOR"]];
  return mix.find(([p]) => r < p)![1];
}

// ---- rosters ------------------------------------------------------------

const SIZES: Record<BreakKind, { F: number; D: number; G: number }> = {
  allstar: { F: 6, D: 3, G: 2 }, // 11 players: nine skaters and two goalies
  fournations: { F: 13, D: 7, G: 3 },
  worldcup: { F: 13, D: 7, G: 3 }, // not announced: the 4 Nations' 23-man rosters
  olympics: { F: 14, D: 8, G: 3 },
};
export interface IntlTeam { code: string; name: string; players: number[] }
/** A domestic-league player filling out a thin national team (not in the NHL). */
export interface Filler { id: number; name: string; pos: Position; overall: number; nation: string }

const DEPTH: Record<string, number> = { SUI: 74, CZE: 75, GER: 73, SVK: 72, LAT: 69, DEN: 68, NOR: 67, AUT: 67, FRA: 66, ITA: 64, SLO: 63 };
const NAMES: Record<string, [string[], string[]]> = {
  FRA: [["Lucas", "Hugo", "Théo", "Louis", "Nathan", "Mathis", "Enzo", "Jules", "Antoine", "Baptiste"], ["Bertrand", "Lefebvre", "Moreau", "Girard", "Roux", "Fournier", "Morel", "Chevalier", "Faure", "Mercier"]],
  ITA: [["Luca", "Marco", "Matteo", "Alessandro", "Davide", "Simone", "Andrea", "Stefan", "Daniel", "Tommaso"], ["Gruber", "Rossi", "Mair", "Ferrari", "Kostner", "Pichler", "Romano", "Hofer", "Colombo", "Ricci"]],
  DEN: [["Mikkel", "Frederik", "Mathias", "Nikolaj", "Rasmus", "Jonas", "Emil", "Magnus", "Oliver", "Kasper"], ["Nielsen", "Jensen", "Hansen", "Pedersen", "Andersen", "Christensen", "Larsen", "Sørensen", "Madsen", "Kristensen"]],
  NOR: [["Mats", "Andreas", "Tobias", "Sander", "Henrik", "Jonas", "Eirik", "Martin", "Kristian", "Stian"], ["Olsen", "Johansen", "Berg", "Haugen", "Hagen", "Bakken", "Lie", "Dahl", "Strand", "Lund"]],
  LAT: [["Rūdolfs", "Kristaps", "Mārtiņš", "Roberts", "Artūrs", "Kārlis", "Edgars", "Jānis", "Oskars", "Dans"], ["Bērziņš", "Kalniņš", "Ozols", "Liepa", "Krūmiņš", "Zariņš", "Vītols", "Jansons", "Siliņš", "Balodis"]],
  AUT: [["Lukas", "Tobias", "Florian", "Fabian", "David", "Julian", "Dominik", "Paul", "Simon", "Raphael"], ["Huber", "Wagner", "Steiner", "Moser", "Mayer", "Bauer", "Lechner", "Wimmer", "Brunner", "Egger"]],
  GER: [["Leon", "Jonas", "Lukas", "Moritz", "Tim", "Niklas", "Felix", "Maximilian", "Dominik", "Marcel"], ["Müller", "Schmidt", "Schneider", "Fischer", "Weber", "Becker", "Hoffmann", "Krämer", "Wolf", "Richter"]],
  SUI: [["Luca", "Nico", "Yannick", "Janis", "Damien", "Sven", "Gaëtan", "Andrea", "Fabrice", "Joël"], ["Meier", "Keller", "Frei", "Gerber", "Baumann", "Brunner", "Moser", "Zürcher", "Kunz", "Suter"]],
  SVK: [["Martin", "Tomáš", "Marek", "Peter", "Adam", "Samuel", "Michal", "Lukáš", "Matúš", "Šimon"], ["Horváth", "Kováč", "Varga", "Tóth", "Nagy", "Baláž", "Szabó", "Molnár", "Lukáč", "Kmeť"]],
  CZE: [["Jakub", "Jan", "Tomáš", "Lukáš", "Ondřej", "Matěj", "Filip", "David", "Vojtěch", "Adam"], ["Novák", "Svoboda", "Dvořák", "Černý", "Procházka", "Kučera", "Veselý", "Horák", "Němec", "Pospíšil"]],
  SLO: [["Jan", "Luka", "Nik", "Žiga", "Rok", "Miha", "Blaž", "Tim", "Anže", "Matic"], ["Kovač", "Novak", "Horvat", "Krajnc", "Zupan", "Potočnik", "Mlakar", "Kos", "Vidmar", "Golob"]],
};
const NATION_INDEX = Object.keys(NATION_NAME);

/** A domestic-league player, the same every time for a given nation, slot and year. */
export function makeFiller(nation: string, slot: number, pos: Position, year: number): Filler {
  const id = 7_000_000 + NATION_INDEX.indexOf(nation) * 1000 + (year % 100) * 40 + slot;
  const rng = new Rng(id);
  const [first, last] = NAMES[nation] ?? [["Alex", "Max", "Daniel", "Simon"], ["Berg", "Novak", "Keller", "Lund"]];
  const overall = Math.round((DEPTH[nation] ?? 64) - slot * 0.35 + (rng.next() - 0.5) * 4);
  return { id, name: `${first[rng.int(0, first.length - 1)]} ${last[rng.int(0, last.length - 1)]}`, pos, overall, nation };
}
/** A filler as a full player, for the sim (attributes are rebuilt from his id, so a replay matches). */
export function fillerPlayer(f: Filler): LeaguePlayer {
  const rng = new Rng(f.id * 31 + 7);
  return { id: f.id, name: f.name, team: f.nation, pos: f.pos, age: 27, overall: f.overall, shoots: "L",
    skater: f.pos === "G" ? null : skaterAttrs(f.overall, f.pos, rng), goalie: f.pos === "G" ? goalieAttrs(f.overall, rng) : null };
}

export interface Selectable { id: number; pos: Position; overall: number; nation: string; available: boolean }

/** Pick every nation's roster: its best available players by position, topped up from home if short. */
export function pickRosters(info: BreakInfo, pool: Selectable[]): { teams: IntlTeam[]; fillers: Filler[] } {
  const size = SIZES[info.kind];
  const fillers: Filler[] = [];
  const named = new Set(info.nations.filter((n) => n !== "WLD"));
  const teams = info.nations.map((code) => {
    const mine = pool.filter((p) => p.available && (code === "WLD" ? !named.has(p.nation) : p.nation === code && !BANNED.has(p.nation)));
    const by = (f: (p: Selectable) => boolean) => mine.filter(f).sort((a, b) => b.overall - a.overall);
    const fwds = by((p) => p.pos !== "D" && p.pos !== "G");
    let F = fwds.slice(0, size.F);
    // at least a third of the forwards should be centres
    const needC = Math.ceil(size.F / 3);
    for (const c of fwds.filter((p) => p.pos === "C" && !F.includes(p))) {
      if (F.filter((p) => p.pos === "C").length >= needC) break;
      const wingers = F.filter((p) => p.pos !== "C");
      if (!wingers.length) break;
      F = [...F.filter((p) => p !== wingers[wingers.length - 1]), c];
    }
    const D = by((p) => p.pos === "D").slice(0, size.D);
    const G = by((p) => p.pos === "G").slice(0, size.G);
    const ids = [...F, ...D, ...G].map((p) => p.id);
    // top up from the domestic leagues
    let slot = 0;
    const fill = (have: number, want: number, pos: (i: number) => Position) => {
      for (let i = have; i < want; i++) { const f = makeFiller(code, slot++, pos(i), info.year); fillers.push(f); ids.push(f.id); }
    };
    fill(F.length, size.F, (i) => (["C", "LW", "RW"] as Position[])[i % 3]);
    fill(D.length, size.D, () => "D");
    fill(G.length, size.G, () => "G");
    return { code, name: nationName(code), players: ids };
  });
  return { teams, fillers };
}

// ---- results ------------------------------------------------------------

export type Stage = "rr" | "final" | "group" | "qual" | "qf" | "sf" | "bronze" | "gold";
export const STAGE_LABEL: Record<Stage, string> = { rr: "Round robin", final: "Final", group: "Group stage", qual: "Qualification playoff", qf: "Quarterfinal", sf: "Semifinal", bronze: "Bronze medal game", gold: "Gold medal game" };
/** The World Cup's names for its rounds. */
export const WORLD_CUP_STAGE: Partial<Record<Stage, string>> = { group: "Round robin", qf: "Elimination game", sf: "Semifinal", final: "Final" };

export interface IntlGame {
  id: string;
  stage: Stage;
  group?: string;
  home: string;
  away: string;
  hg: number;
  ag: number;
  end: "REG" | "OT" | "SO";
  seed: number;
  goals: [number, number, number][]; // [scorer, assist1 (0 none), team side 0 home 1 away]
}
/** [games, goals, assists, shots against, saves] */
export type IntlLine = [number, number, number, number, number];

export interface TableRow { code: string; gp: number; w: number; otw: number; otl: number; t: number; l: number; pts: number; gf: number; ga: number }

/** A round-robin table: 3 points for a regulation win, 2 for an OT/shootout win, 1 for an OT/shootout loss. */
export function table(codes: string[], games: IntlGame[], allStar = false): TableRow[] {
  const rows = new Map(codes.map((c) => [c, { code: c, gp: 0, w: 0, otw: 0, otl: 0, t: 0, l: 0, pts: 0, gf: 0, ga: 0 }]));
  for (const g of games) {
    const h = rows.get(g.home), a = rows.get(g.away);
    if (!h || !a) continue;
    const homeWon = g.hg > g.ag;
    for (const [r, won, gf, ga] of [[h, homeWon, g.hg, g.ag], [a, !homeWon, g.ag, g.hg]] as const) {
      r.gp++; r.gf += gf; r.ga += ga;
      if (allStar) { if (g.hg === g.ag) { r.t++; r.pts += 1; } else if (won) { r.w++; r.pts += 2; } else r.l++; continue; } // 2 a win, 1 a tie
      if (won) { if (g.end === "REG") { r.w++; r.pts += 3; } else { r.otw++; r.pts += 2; } }
      else if (g.end === "REG") r.l++; else { r.otl++; r.pts += 1; }
    }
  }
  return [...rows.values()].sort((x, y) => y.pts - x.pts || (y.gf - y.ga) - (x.gf - x.ga) || y.gf - x.gf);
}

/** Olympic groups from seeds 1-12: a snake draw. */
export function olympicGroups(seeded: string[]): Record<string, string[]> {
  const g: Record<string, string[]> = { A: [], B: [], C: [] };
  const order = ["A", "B", "C", "C", "B", "A", "A", "B", "C", "C", "B", "A"];
  seeded.forEach((c, i) => g[order[i]].push(c));
  return g;
}

/**
 * The All-Star tournament is 3-on-3, played on a simple scoring model:
 * round-robin games are five minutes and can end tied (no overtime, no
 * shootout); the final is ten minutes, and if it's tied it goes to sudden
 * death 3-on-3 until someone scores (the NHL hasn't said how a tied final ends).
 */
export function simThreeOnThree(home: { code: string; skaters: { id: number; off: number }[]; goalie: number }, away: typeof home, minutes: number, seed: number, final = false) {
  const rng = new Rng(seed);
  const strength = (t: typeof home) => t.skaters.reduce((s, p) => s + p.off, 0) / Math.max(1, t.skaters.length);
  // about six goals a team per 20 minutes of All-Star 3-on-3
  const lam = (us: typeof home, them: typeof home) => (minutes / 20) * 6 * Math.pow(strength(us) / Math.max(1, strength(them)), 1.5) * (85 / Math.max(50, them.goalie));
  const poisson = (l: number) => { let k = 0, p = Math.exp(-l), s = p; const u = rng.next(); while (u > s && k < 20) { k++; p *= l / k; s += p; } return k; };
  let hg = poisson(lam(home, away)), ag = poisson(lam(away, home));
  let end: "REG" | "OT" = "REG";
  let otWinner: 0 | 1 | null = null;
  if (final && hg === ag) { end = "OT"; otWinner = rng.next() < lam(home, away) / (lam(home, away) + lam(away, home)) ? 0 : 1; if (otWinner === 0) hg++; else ag++; }
  const pick = (t: typeof home) => { const tot = t.skaters.reduce((s, p) => s + p.off ** 3, 0); let r = rng.next() * tot; for (const p of t.skaters) { r -= p.off ** 3; if (r <= 0) return p.id; } return t.skaters[0].id; };
  const goals: [number, number, number][] = [];
  const score = (n: number, t: typeof home, side: number) => { for (let i = 0; i < n; i++) { const s = pick(t); let a = pick(t); if (a === s) a = 0; goals.push([s, a, side]); } };
  score(hg, home, 0);
  score(ag, away, 1);
  return { hg, ag, end, goals };
}

export interface SkillResult { event: string; id: number; name: string; nation: string; result: string }
type Entrant = { id: number; name: string; nation: string; pos: Position; age?: number; sk?: Record<string, number> | null; gk?: Record<string, number> | null };

/**
 * The 2027 skills competition: ten players aged 25 or younger each take part
 * in four of six events (Fastest Skater, Hardest Shot, Passing Challenge, One
 * Timers, Stick Handling, Accuracy Shooting), scoring points by where they
 * finish. The top four go to a Shootout against the All-Star goalies, the top
 * two to the Obstacle Course finale, and the highest total score wins.
 */
export function skillsCompetition(entrants: Entrant[], goalies: Entrant[], seed: number): SkillResult[] {
  const rng = new Rng(seed);
  const field = entrants.filter((e) => e.sk && (e.age ?? 30) <= 25).slice(0, 10);
  if (field.length < 2) return [];
  const pts = new Map<number, number>(field.map((e) => [e.id, 0]));
  const out: SkillResult[] = [];
  const PLACE = [6, 4, 3, 2, 1];
  const EVENTS: { name: string; score: (sk: Record<string, number>) => number; result: (s: number) => string }[] = [
    { name: "Fastest Skater", score: (k) => k.speed * 0.7 + k.acceleration * 0.3, result: (s) => `${(15.6 - s * 0.026).toFixed(3)} s` },
    { name: "Hardest Shot", score: (k) => k.shooting * 0.6 + k.strength * 0.4, result: (s) => `${(70 + s * 0.38).toFixed(1)} mph` },
    { name: "Passing Challenge", score: (k) => k.passing * 0.7 + k.hockeyIQ * 0.3, result: (s) => `${(48 - s * 0.25).toFixed(3)} s` },
    { name: "One Timers", score: (k) => k.shooting * 0.5 + k.finishing * 0.5, result: (s) => `${Math.max(3, Math.round(s / 9))} goals` },
    { name: "Stick Handling", score: (k) => k.puckHandling * 0.7 + k.agility * 0.3, result: (s) => `${(36 - s * 0.2).toFixed(3)} s` },
    { name: "Accuracy Shooting", score: (k) => k.finishing * 0.6 + k.shooting * 0.4, result: (s) => `${(20 - s * 0.12).toFixed(3)} s` },
  ];
  // each player takes four of the six events (rotating, so every event draws a full field)
  EVENTS.forEach((ev, e) => {
    const inEvent = field.filter((_, i) => [0, 1, 2, 3].some((k) => (i + k) % EVENTS.length === e));
    const ranked = inEvent.map((x) => ({ x, s: ev.score(x.sk!) + (rng.next() - 0.5) * 8 })).sort((a, b) => b.s - a.s);
    ranked.forEach((r, i) => pts.set(r.x.id, (pts.get(r.x.id) ?? 0) + (PLACE[i] ?? 0)));
    if (ranked[0]) out.push({ event: ev.name, id: ranked[0].x.id, name: ranked[0].x.name, nation: ranked[0].x.nation, result: ev.result(ranked[0].s) });
  });
  // the top four shoot against the All-Star goalies (five attempts each; 2 points a goal)
  const top4 = [...field].sort((a, b) => (pts.get(b.id) ?? 0) - (pts.get(a.id) ?? 0)).slice(0, 4);
  const gks = goalies.filter((g) => g.gk);
  let bestShoot: { e: Entrant; goals: number } | null = null;
  top4.forEach((e, i) => {
    const g = gks[i % Math.max(1, gks.length)];
    const gq = g?.gk ? (g.gk.reflexes + g.gk.positioning + g.gk.composure) / 3 : 85;
    let goals = 0;
    for (let k = 0; k < 5; k++) if (rng.chance(Math.max(0.15, Math.min(0.6, 0.35 + ((e.sk!.finishing + e.sk!.puckHandling) / 2 - gq) / 120)))) goals++;
    pts.set(e.id, (pts.get(e.id) ?? 0) + goals * 2);
    if (!bestShoot || goals > bestShoot.goals) bestShoot = { e, goals };
  });
  if (bestShoot) { const b = bestShoot as { e: Entrant; goals: number }; out.push({ event: "Shootout", id: b.e.id, name: b.e.name, nation: b.e.nation, result: `${b.goals} of 5` }); }
  // the top two run the obstacle course (6 points to the faster)
  const top2 = [...top4].sort((a, b) => (pts.get(b.id) ?? 0) - (pts.get(a.id) ?? 0)).slice(0, 2);
  const course = top2.map((e) => ({ e, s: e.sk!.agility * 0.4 + e.sk!.speed * 0.3 + e.sk!.puckHandling * 0.3 + (rng.next() - 0.5) * 8 })).sort((a, b) => b.s - a.s);
  if (course[0]) { pts.set(course[0].e.id, (pts.get(course[0].e.id) ?? 0) + 6); out.push({ event: "Obstacle Course", id: course[0].e.id, name: course[0].e.name, nation: course[0].e.nation, result: `${(40 - course[0].s * 0.16).toFixed(3)} s` }); }
  const champ = [...field].sort((a, b) => (pts.get(b.id) ?? 0) - (pts.get(a.id) ?? 0))[0];
  out.push({ event: "Skills champion ($1 million)", id: champ.id, name: champ.name, nation: champ.nation, result: `${pts.get(champ.id)} points` });
  return out;
}
