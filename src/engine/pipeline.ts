/**
 * The prospect pipeline: players a club holds the rights to who play outside
 * its organization (major junior, college, the USHL, Europe), plus signed
 * prospects sent back to junior.
 *
 * Real rules modelled (the NHL/NHLPA CBA and its 2025 MOU, in force from 2026-27):
 *  - Draft rights. Picks from the 2026 draft and earlier keep the old rules
 *    (the real must-sign dates come with the data: June 1, two years on, for a
 *    CHL pick; August 15 after his college class, for an NCAA player; a
 *    European pick has no deadline while he plays in Europe). From the 2027
 *    draft on, a club keeps a pick's rights through the fourth June 1 after
 *    the draft if he was 18, the third if he was 19 or older.
 *  - Entry-level contracts: three seasons if he signs at 18-21, two at 22-23,
 *    one at 24 (a European 25 or older signs a standard deal). The maximum is
 *    $975,000 for 2025 draft picks and earlier, $1,000,000 for 2026, then the
 *    league minimum plus $175,000.
 *  - A signed CHL player under 20 who doesn't make the NHL goes back to junior
 *    (his deal slides, not counting against the cap). One 19-year-old a club
 *    may play in the AHL instead (the new CBA's CHL exception).
 *  - College and European players sign when their season is over.
 *
 * League seasons are simulated: a prospect's line on any day is a pure
 * function of his rating, his league and the date, so nothing has to be
 * stored until the season ends.
 */
import type { Contract, Position } from "./types.ts";
import type { LeaguePlayer } from "./roster.ts";
import { Rng } from "./sim/rng.ts";
import { skaterAttrs, goalieAttrs } from "./offseason/prospects.ts";

export interface ProspectLine { season: string; league: string; club: string; gp: number; g: number; a: number; p: number; svp?: number | null; gaa?: number | null }

export interface Prospect {
  id: number;
  name: string;
  pos: Position;
  shoots: "L" | "R";
  born: string; // ISO date
  nation: string;
  team: string; // club holding his rights
  draft: { year: number; round: number; overall: number; by: string } | null;
  league: string;
  club: string;
  ovr: number;
  pot: number;
  status: "unsigned" | "signed"; // signed: on an entry-level deal but back in junior or Europe (it slides)
  contract?: Contract;
  mustSignBy: string | null; // ISO; null = no deadline while he plays where he is
  history: ProspectLine[]; // finished seasons
  ncaaYear?: number; // 1-4 in college
  aboard?: boolean; // the club's one 19-year-old CHL exception (playing in the AHL)
  real?: boolean; // a real prospect (from the data), not one drafted in this league
  wjc?: string[]; // World Junior medals and honours, "2027 gold" etc.
}

export type LeagueKind = "CHL" | "NCAA" | "USHL" | "EUROJR" | "EURO" | "PRO" | "OTHER";
interface LeagueInfo { name: string; kind: LeagueKind; factor: number; games: number; start: [number, number]; end: [number, number]; svp: number }

/**
 * NHL equivalency factors (how a point in each league translates to the NHL,
 * from public NHLe research, rounded) and each league's season.
 */
export const LEAGUES: Record<string, LeagueInfo> = {
  OHL: { name: "OHL", kind: "CHL", factor: 0.3, games: 68, start: [9, 25], end: [3, 22], svp: 0.895 },
  WHL: { name: "WHL", kind: "CHL", factor: 0.29, games: 68, start: [9, 19], end: [3, 22], svp: 0.895 },
  QMJHL: { name: "QMJHL", kind: "CHL", factor: 0.27, games: 64, start: [9, 18], end: [3, 22], svp: 0.89 },
  NCAA: { name: "NCAA", kind: "NCAA", factor: 0.38, games: 36, start: [10, 3], end: [3, 15], svp: 0.91 },
  USHL: { name: "USHL", kind: "USHL", factor: 0.21, games: 62, start: [9, 25], end: [4, 12], svp: 0.9 },
  USDP: { name: "U.S. NTDP", kind: "USHL", factor: 0.21, games: 60, start: [9, 25], end: [4, 12], svp: 0.9 },
  BCHL: { name: "BCHL", kind: "OTHER", factor: 0.15, games: 54, start: [9, 19], end: [3, 15], svp: 0.9 },
  AJHL: { name: "AJHL", kind: "OTHER", factor: 0.13, games: 58, start: [9, 19], end: [3, 15], svp: 0.9 },
  SHL: { name: "SHL", kind: "EURO", factor: 0.58, games: 52, start: [9, 13], end: [3, 10], svp: 0.915 },
  Liiga: { name: "Liiga", kind: "EURO", factor: 0.43, games: 60, start: [9, 10], end: [3, 18], svp: 0.915 },
  KHL: { name: "KHL", kind: "EURO", factor: 0.77, games: 68, start: [9, 5], end: [2, 28], svp: 0.92 },
  NL: { name: "National League", kind: "EURO", factor: 0.46, games: 52, start: [9, 12], end: [3, 8], svp: 0.912 },
  Czechia: { name: "Czech Extraliga", kind: "EURO", factor: 0.43, games: 52, start: [9, 12], end: [3, 6], svp: 0.915 },
  Slovakia: { name: "Slovak Extraliga", kind: "EURO", factor: 0.3, games: 50, start: [9, 12], end: [3, 6], svp: 0.91 },
  DEL: { name: "DEL", kind: "EURO", factor: 0.37, games: 52, start: [9, 18], end: [3, 8], svp: 0.91 },
  Allsvenskan: { name: "HockeyAllsvenskan", kind: "EURO", factor: 0.3, games: 52, start: [9, 19], end: [3, 8], svp: 0.905 },
  Mestis: { name: "Mestis", kind: "EURO", factor: 0.2, games: 50, start: [9, 15], end: [3, 1], svp: 0.9 },
  VHL: { name: "VHL", kind: "EURO", factor: 0.3, games: 52, start: [9, 10], end: [2, 28], svp: 0.91 },
  ICEHL: { name: "ICE Hockey League", kind: "EURO", factor: 0.3, games: 48, start: [9, 19], end: [3, 1], svp: 0.905 },
  Czechia2: { name: "Czech 1. liga", kind: "EURO", factor: 0.22, games: 52, start: [9, 12], end: [3, 6], svp: 0.905 },
  J20: { name: "J20 Nationell", kind: "EUROJR", factor: 0.12, games: 42, start: [9, 13], end: [3, 1], svp: 0.9 },
  U20: { name: "U20 SM-sarja", kind: "EUROJR", factor: 0.13, games: 44, start: [9, 10], end: [3, 1], svp: 0.9 },
  MHL: { name: "MHL", kind: "EUROJR", factor: 0.14, games: 60, start: [9, 3], end: [2, 28], svp: 0.905 },
  U20EURO: { name: "European junior", kind: "EUROJR", factor: 0.11, games: 44, start: [9, 13], end: [3, 1], svp: 0.9 },
  AHL: { name: "AHL", kind: "PRO", factor: 0.47, games: 72, start: [10, 10], end: [4, 19], svp: 0.905 },
  ECHL: { name: "ECHL", kind: "PRO", factor: 0.2, games: 72, start: [10, 17], end: [4, 12], svp: 0.9 },
};

/** The NHL API's league names, mapped to ours. */
export function leagueCode(abbrev: string): string {
  const a = abbrev.trim();
  const map: Record<string, string> = {
    OHL: "OHL", WHL: "WHL", QMJHL: "QMJHL", LHJMQ: "QMJHL", NCAA: "NCAA", USHL: "USHL", USDP: "USDP", "USNTDP Juniors": "USDP", "NTDP": "USDP", BCHL: "BCHL", AJHL: "AJHL",
    SHL: "SHL", SweHL: "SHL", Liiga: "Liiga", SM_liiga: "Liiga", "SM-liiga": "Liiga", KHL: "KHL", NL: "NL", "National League": "NL", "Swiss": "NL",
    Czechia: "Czechia", Extraliga: "Czechia", "Czech": "Czechia", Slovakia: "Slovakia", "Slovak": "Slovakia", DEL: "DEL", Allsvenskan: "Allsvenskan", HockeyAllsvenskan: "Allsvenskan", "Swe-1": "Allsvenskan",
    Mestis: "Mestis", VHL: "VHL", ICEHL: "ICEHL", "Czechia2": "Czechia2", "Czech2": "Czechia2", "J20 Nationell": "J20", "J20 SuperElit": "J20", "U20 SM-sarja": "U20", "Jr. A SM-liiga": "U20", MHL: "MHL", AHL: "AHL", ECHL: "ECHL",
  };
  if (map[a]) return map[a];
  if (/J20|U20|Jr|Junior|U18/i.test(a)) return "U20EURO";
  return a;
}
export const leagueOf = (code: string): LeagueInfo => LEAGUES[code] ?? { name: code, kind: "OTHER", factor: 0.2, games: 50, start: [9, 20], end: [3, 10], svp: 0.9 };
export const leagueName = (code: string) => leagueOf(code).name;

// ---- ages, dates and rights ----------------------------------------------

/** Age on September 15 of the season's first year (the NHL's age for entry-level terms). */
export function ageIn(born: string, seasonYear: number): number {
  const [y, m, d] = born.split("-").map(Number);
  let age = seasonYear - y;
  if (m > 9 || (m === 9 && d > 15)) age--;
  return age;
}
/** Age on draft day, late in June. */
export function ageAtDraft(born: string, draftYear: number): number {
  const [y, m, d] = born.split("-").map(Number);
  return draftYear - y - (m > 6 || (m === 6 && d > 26) ? 1 : 0);
}
/** Age on December 31 of the season's first year (the CHL/AHL rule's age). */
export function ageDec31(born: string, seasonYear: number): number { return seasonYear - Number(born.slice(0, 4)); }

/** Must-sign date for a pick made in this league (the new rules, 2027 draft on; the old two-year CHL rule before). */
export function mustSignFor(draftYear: number, ageAtDraft: number, league: string): string | null {
  if (draftYear <= 2026) {
    const k = leagueOf(league).kind;
    if (k === "CHL") return `${draftYear + 2}-06-01`;
    if (k === "NCAA" || k === "USHL") return `${draftYear + 4}-08-15`;
    return null;
  }
  return `${draftYear + (ageAtDraft <= 18 ? 4 : 3)}-06-01`;
}

// ---- entry-level contracts ------------------------------------------------

/** League minimum salary: $850,000 in 2026-27, rising to $1,000,000 by 2029-30 (in-between years interpolated). */
export function leagueMinimum(seasonYear: number): number {
  return seasonYear <= 2026 ? 850_000 : seasonYear >= 2029 ? 1_000_000 : 850_000 + (seasonYear - 2026) * 50_000;
}
export function elcMaximum(draftYear: number | null, signYear: number): number {
  if (draftYear != null && draftYear <= 2025) return 975_000;
  if (draftYear === 2026 || signYear <= 2026) return 1_000_000;
  return leagueMinimum(signYear) + 175_000;
}
export function elcYears(age: number): number { return age <= 21 ? 3 : age <= 23 ? 2 : 1; }

/** The entry-level deal a prospect gets: higher picks near the maximum, late picks near the minimum. */
export function entryLevelDeal(p: Pick<Prospect, "born" | "draft" | "ovr">, signYear: number): Contract {
  const age = ageIn(p.born, signYear);
  const max = elcMaximum(p.draft?.year ?? null, signYear);
  const min = leagueMinimum(signYear);
  const pick = p.draft?.overall ?? 200;
  const share = pick <= 3 ? 1 : pick <= 10 ? 0.75 : pick <= 32 ? 0.55 : pick <= 64 ? 0.35 : 0.15;
  const capHit = Math.round((min + (max - min) * share) / 2_500) * 2_500;
  const years = elcYears(age);
  return { capHit, yearsTotal: years, yearsRemaining: years, clause: "none", entryLevel: true, expiryStatus: "RFA" };
}

// ---- the season, simulated -----------------------------------------------

/** Fraction of his league's season played by a date (0 before it starts, 1 after it ends). */
export function seasonFraction(league: string, seasonYear: number, date: Date): number {
  const L = leagueOf(league);
  const start = Date.UTC(seasonYear, L.start[0] - 1, L.start[1]);
  const end = Date.UTC(seasonYear + 1, L.end[0] - 1, L.end[1]);
  return Math.max(0, Math.min(1, (date.getTime() - start) / (end - start)));
}
export function seasonOver(league: string, seasonYear: number, date: Date): boolean { return seasonFraction(league, seasonYear, date) >= 1; }

/** NHL points a game a player of this rating would score (forwards; defencemen score about half). */
export function nhlPace(ovr: number, pos: Position): number {
  const x = ovr - 60;
  const f = Math.max(0.03, 0.15 + 0.02 * x + 0.0002 * x * Math.abs(x));
  return pos === "D" ? f * 0.5 : f;
}
/** Points a game in a league, from an NHL pace. */
export function leaguePace(ovr: number, pos: Position, league: string): number {
  return Math.min(pos === "D" ? 1.4 : 2.4, nhlPace(ovr, pos) / leagueOf(league).factor);
}

const seasonLabel = (y: number) => `${y}–${String((y + 1) % 100).padStart(2, "0")}`;
const gamesSeed = (id: number, year: number) => ((id * 2654435761) ^ (year * 40503)) >>> 0 || 1;

/** His line in his league this season, as of `date`. */
export function lineOn(p: Pick<Prospect, "id" | "pos" | "ovr" | "league" | "club">, seasonYear: number, date: Date): ProspectLine {
  const L = leagueOf(p.league);
  const rng = new Rng(gamesSeed(p.id, seasonYear));
  // he dresses for most of the games (less if he's a fringe player in a strong league)
  const share = Math.max(0.55, Math.min(0.97, 0.8 + (p.ovr - 60) * 0.01 - (L.factor - 0.3) * 0.4)) * (0.92 + rng.next() * 0.08);
  const gpFull = Math.round(L.games * share);
  const gp = Math.round(gpFull * seasonFraction(p.league, seasonYear, date));
  if (p.pos === "G") {
    const starts = Math.round(gp * Math.max(0.35, Math.min(0.75, 0.55 + (p.ovr - 60) * 0.012)));
    const form = (rng.next() - 0.5) * 0.012;
    const svp = Math.max(0.86, Math.min(0.94, L.svp + (p.ovr - 62) * 0.0011 + form));
    const shots = 28;
    return { season: seasonLabel(seasonYear), league: p.league, club: p.club, gp: starts, g: 0, a: Math.round(starts * 0.03), p: Math.round(starts * 0.03), svp: starts ? Number(svp.toFixed(3)) : null, gaa: starts ? Number(((1 - svp) * shots).toFixed(2)) : null };
  }
  const pace = leaguePace(p.ovr, p.pos, p.league) * (0.85 + rng.next() * 0.3); // a good or a bad year
  const goalShare = p.pos === "D" ? 0.26 : p.pos === "C" ? 0.38 : 0.44;
  let g = 0, a = 0;
  for (let i = 0; i < gp; i++) {
    // points in a game: Poisson around his pace
    let k = 0, pr = Math.exp(-pace), s = pr; const u = rng.next();
    while (u > s && k < 6) { k++; pr *= pace / k; s += pr; }
    for (let j = 0; j < k; j++) if (rng.next() < goalShare) g++; else a++;
  }
  return { season: seasonLabel(seasonYear), league: p.league, club: p.club, gp, g, a, p: g + a };
}

// ---- ratings from real stats (used by the data build) -----------------------

/** Rating prior from draft slot and age: where a pick like his usually is. */
export function draftPrior(overall: number | null, age: number): { ovr: number; pot: number } {
  const pick = overall ?? 230;
  const base18 = pick <= 3 ? 70 : pick <= 10 ? 66 : pick <= 32 ? 61 : pick <= 64 ? 57 : pick <= 96 ? 55 : 52;
  const growth = [0, 0, 3.5, 6.5, 9, 11, 12.5, 13.5][Math.max(0, Math.min(7, age - 17))];
  const gap = pick <= 10 ? 20 : pick <= 32 ? 16 : pick <= 64 ? 13 : pick <= 96 ? 11 : 9;
  return { ovr: base18 + growth, pot: base18 + gap };
}
/** The rating a scoring line implies (forwards and defence), or null if the sample is too small. */
export function ovrFromLine(line: ProspectLine, pos: Position): number | null {
  if (pos === "G") {
    if (!line.svp || line.gp < 8) return null;
    return 62 + (line.svp - leagueOf(leagueCode(line.league)).svp) / 0.0011;
  }
  if (line.gp < 10) return null;
  const nhl = (line.p / line.gp) * leagueOf(leagueCode(line.league)).factor * (pos === "D" ? 2 : 1);
  // invert nhlPace: 0.15 + 0.02x + 0.0002x|x|
  let lo = 30, hi = 99;
  for (let i = 0; i < 30; i++) { const mid = (lo + hi) / 2; if (nhlPace(mid, "C") < nhl) lo = mid; else hi = mid; }
  return lo;
}

// ---- the offseason --------------------------------------------------------

/** Rating growth over a summer for a prospect of this age, toward his potential. */
export function growth(ovr: number, pot: number, age: number, league: string, rng: Rng): { ovr: number; pot: number } {
  const room = Math.max(0, pot - ovr);
  const pace = age <= 18 ? 0.3 : age <= 19 ? 0.28 : age <= 20 ? 0.25 : age <= 21 ? 0.22 : age <= 22 ? 0.18 : age <= 23 ? 0.14 : 0.08;
  const env = 1 + (leagueOf(league).factor - 0.3) * 0.25; // tougher leagues push a little harder
  const gain = Math.max(0, Math.round(room * pace * env + (rng.next() - 0.5) * 3));
  // boom or bust: potential moves a little every summer
  const swing = Math.round((rng.next() - 0.5) * 4 + (rng.next() < 0.06 ? 4 : 0) - (rng.next() < 0.06 ? 4 : 0));
  const nextOvr = Math.min(99, ovr + gain);
  return { ovr: nextOvr, pot: Math.max(nextOvr, Math.min(97, pot + swing)) };
}

/** Where a prospect plays next season (CHL players age out, college players graduate, European juniors move up). */
export function nextLeague(p: Prospect, seasonYear: number, rng: Rng): { league: string; club: string; ncaaYear?: number } | "pro" | "done" {
  const age = ageDec31(p.born, seasonYear);
  const k = leagueOf(p.league).kind;
  if (k === "CHL") return age >= 21 ? (p.status === "signed" ? "pro" : "done") : { league: p.league, club: p.club };
  if (k === "NCAA") {
    const yr = (p.ncaaYear ?? 1) + 1;
    return yr > 4 ? (p.status === "signed" ? "pro" : "done") : { league: "NCAA", club: p.club, ncaaYear: yr };
  }
  if (k === "USHL" || k === "OTHER") {
    if (age >= 19 || (k === "USHL" && p.league === "USDP")) return { league: "NCAA", club: NCAA_CLUBS[rng.int(0, NCAA_CLUBS.length - 1)], ncaaYear: 1 };
    return { league: p.league, club: p.club };
  }
  if (k === "EUROJR") {
    if (age < 19) return { league: p.league, club: p.club };
    const senior: Record<string, string> = { J20: "SHL", U20: "Liiga", MHL: "KHL", U20EURO: p.nation === "CZE" ? "Czechia" : p.nation === "SVK" ? "Slovakia" : p.nation === "SUI" ? "NL" : p.nation === "GER" ? "DEL" : "Allsvenskan" };
    const top = senior[p.league] ?? "Allsvenskan";
    const second: Record<string, string> = { SHL: "Allsvenskan", Liiga: "Mestis", KHL: "VHL", Czechia: "Czechia2" };
    const lg = p.ovr >= 62 || !second[top] ? top : second[top];
    return { league: lg, club: clubIn(lg, p.club, rng) };
  }
  if (k === "EURO") {
    const up: Record<string, string> = { Allsvenskan: "SHL", Mestis: "Liiga", VHL: "KHL", Czechia2: "Czechia" };
    if (up[p.league] && p.ovr >= 64) return { league: up[p.league], club: clubIn(up[p.league], p.club, rng) };
    return { league: p.league, club: p.club };
  }
  return { league: p.league, club: p.club };
}

// ---- clubs, for prospects drafted in this league ---------------------------

export const CLUBS: Record<string, string[]> = {
  OHL: ["London Knights", "Erie Otters", "Kitchener Rangers", "Ottawa 67's", "Saginaw Spirit", "Windsor Spitfires", "Oshawa Generals", "Sault Ste. Marie Greyhounds", "Brampton Steelheads", "Barrie Colts", "Owen Sound Attack", "Sudbury Wolves", "Guelph Storm", "Kingston Frontenacs", "Niagara IceDogs", "Peterborough Petes"],
  WHL: ["Medicine Hat Tigers", "Everett Silvertips", "Calgary Hitmen", "Prince George Cougars", "Portland Winterhawks", "Kelowna Rockets", "Saskatoon Blades", "Spokane Chiefs", "Brandon Wheat Kings", "Lethbridge Hurricanes", "Moose Jaw Warriors", "Red Deer Rebels", "Edmonton Oil Kings", "Victoria Royals", "Kamloops Blazers", "Regina Pats"],
  QMJHL: ["Moncton Wildcats", "Rimouski Océanic", "Saint John Sea Dogs", "Drummondville Voltigeurs", "Baie-Comeau Drakkar", "Sherbrooke Phoenix", "Chicoutimi Saguenéens", "Halifax Mooseheads", "Rouyn-Noranda Huskies", "Blainville-Boisbriand Armada", "Québec Remparts", "Gatineau Olympiques"],
  NCAA: [],
  USHL: ["Waterloo Black Hawks", "Sioux Falls Stampede", "Tri-City Storm", "Lincoln Stars", "Chicago Steel", "Youngstown Phantoms", "Dubuque Fighting Saints", "Muskegon Lumberjacks", "Fargo Force", "Green Bay Gamblers"],
  USDP: ["USA U-18"],
  SHL: ["Frölunda HC", "Färjestad BK", "Skellefteå AIK", "Luleå HF", "Rögle BK", "Djurgårdens IF", "HV71", "Malmö Redhawks", "Brynäs IF", "Leksands IF", "Växjö Lakers", "Linköping HC", "Timrå IK", "Örebro HK"],
  Liiga: ["Tappara", "Ilves", "Kärpät", "HIFK", "TPS", "Jokerit", "Lukko", "KalPa", "Pelicans", "SaiPa", "Ässät", "JYP", "HPK", "Sport"],
  KHL: ["SKA St. Petersburg", "CSKA Moscow", "Lokomotiv Yaroslavl", "Ak Bars Kazan", "Metallurg Magnitogorsk", "Dynamo Moscow", "Avangard Omsk", "Traktor Chelyabinsk", "Spartak Moscow", "Salavat Yulaev Ufa"],
  NL: ["ZSC Lions", "HC Davos", "SC Bern", "EV Zug", "Lausanne HC", "HC Lugano", "Genève-Servette HC", "SC Rapperswil-Jona Lakers", "EHC Kloten", "HC Fribourg-Gottéron"],
  Czechia: ["HC Oceláři Třinec", "HC Sparta Praha", "HC Kometa Brno", "HC Dynamo Pardubice", "Bílí Tygři Liberec", "HC Vítkovice Ridera", "Mountfield HK", "HC Škoda Plzeň"],
  Slovakia: ["HC Slovan Bratislava", "HK Nitra", "HC Košice", "HK Poprad", "HK Dukla Michalovce", "HC 05 Banská Bystrica"],
  DEL: ["Eisbären Berlin", "Adler Mannheim", "EHC Red Bull München", "Kölner Haie", "ERC Ingolstadt", "Grizzlys Wolfsburg", "Fischtown Pinguins"],
  Allsvenskan: ["AIK", "IK Oskarshamn", "Modo Hockey", "Södertälje SK", "Mora IK", "BIK Karlskoga", "Västerås IK", "Björklöven"],
  Mestis: ["Kiekko-Espoo", "Hermes", "KeuPa HT", "Jokipojat", "TUTO Hockey"],
  VHL: ["SKA-Neva", "Zvezda Moscow", "Torpedo-Gorky", "Dinamo St. Petersburg"],
  Czechia2: ["HC Dukla Jihlava", "HC Slavia Praha", "AZ Havířov", "HC Zubr Přerov"],
  J20: ["Frölunda HC J20", "Djurgårdens IF J20", "Färjestad BK J20", "Skellefteå AIK J20", "HV71 J20", "Luleå HF J20"],
  U20: ["Tappara U20", "Kärpät U20", "Jokerit U20", "HIFK U20", "TPS U20", "Ilves U20"],
  MHL: ["SKA-1946", "Krasnaya Armiya", "Loko Yaroslavl", "Irbis Kazan", "Stalnye Lisy"],
  U20EURO: ["HC Sparta Praha U20", "HC Slovan Bratislava U20", "ZSC Lions U20", "Jungadler Mannheim", "Red Bull Salzburg U20", "Rungsted U20"],
};
export const NCAA_CLUBS = ["Michigan", "Boston College", "Boston University", "Denver", "North Dakota", "Minnesota", "Michigan State", "Wisconsin", "Penn State", "Western Michigan", "Notre Dame", "Quinnipiac", "Providence", "Maine", "UMass", "Cornell", "Ohio State", "Minnesota Duluth", "Arizona State", "Colorado College"];
CLUBS.NCAA = NCAA_CLUBS;

function clubIn(league: string, current: string, rng: Rng): string {
  const list = CLUBS[league];
  if (!list?.length) return current;
  // a junior in a club's system often moves up with it ("Frölunda HC J20" to "Frölunda HC")
  const stem = current.replace(/ (J20|U20)$/, "");
  return list.includes(stem) ? stem : list[rng.int(0, list.length - 1)];
}

/** Where a newly drafted player in this league plays: by nation, age and how good he is. */
export function amateurHome(nation: string, ovr: number, age: number, rng: Rng): { league: string; club: string; ncaaYear?: number } {
  const r = rng.next();
  const chl = () => { const lg = ["OHL", "WHL", "QMJHL"][r < 0.4 ? 0 : r < 0.75 ? 1 : 2]; return { league: lg, club: CLUBS[lg][rng.int(0, CLUBS[lg].length - 1)] }; };
  const ncaa = () => ({ league: "NCAA", club: NCAA_CLUBS[rng.int(0, NCAA_CLUBS.length - 1)], ncaaYear: 1 });
  const euro = (senior: string, junior: string) => { const lg = ovr >= 63 || age >= 19 ? senior : junior; return { league: lg, club: CLUBS[lg][rng.int(0, CLUBS[lg].length - 1)] }; };
  if (nation === "CAN") return r < 0.82 ? chl() : ncaa();
  if (nation === "USA") return r < 0.5 ? ncaa() : r < 0.72 ? { league: "USHL", club: CLUBS.USHL[rng.int(0, CLUBS.USHL.length - 1)] } : chl();
  if (nation === "SWE") return euro("SHL", "J20");
  if (nation === "FIN") return euro("Liiga", "U20");
  if (nation === "RUS" || nation === "BLR") return euro("KHL", "MHL");
  if (nation === "CZE") return r < 0.35 ? chl() : euro("Czechia", "U20EURO");
  if (nation === "SVK") return r < 0.4 ? chl() : euro("Slovakia", "U20EURO");
  if (nation === "SUI") return r < 0.25 ? chl() : euro("NL", "U20EURO");
  if (nation === "GER") return r < 0.25 ? chl() : euro("DEL", "U20EURO");
  return r < 0.5 ? chl() : euro("Allsvenskan", "U20EURO");
}

// ---- moving between the pipeline and the organization -------------------------

/** A prospect who has just been drafted in this league, off to his junior, college or European club. */
export function prospectFromDraft(sel: LeaguePlayer, team: string, draftYear: number, overall: number, nation: string): Prospect {
  const rng = new Rng(sel.id * 13 + 5);
  const age = sel.age ?? 18;
  const month = 1 + rng.int(0, 7), day = 1 + rng.int(0, 27);
  const born = `${draftYear - age}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
  const home = amateurHome(nation, sel.overall, age, rng);
  return {
    id: sel.id, name: sel.name, pos: sel.pos, shoots: sel.shoots === "R" ? "R" : "L", born, nation, team,
    draft: { year: draftYear, round: Math.floor((overall - 1) / 32) + 1, overall, by: team },
    league: home.league, club: home.club, ...(home.ncaaYear ? { ncaaYear: home.ncaaYear } : {}),
    ovr: sel.overall, pot: sel.potential ?? sel.overall + 8, status: "unsigned",
    mustSignBy: mustSignFor(draftYear, age, home.league), history: [],
  };
}

/** A prospect as a player in the organization (he's signed and turned pro). */
export function prospectToPlayer(p: Prospect, seasonYear: number, contract?: Contract): LeaguePlayer {
  const rng = new Rng(p.id * 31 + 11);
  return {
    id: p.id, name: p.name, team: p.team, pos: p.pos, shoots: p.shoots, age: ageIn(p.born, seasonYear), birthDate: p.born,
    overall: p.ovr, potential: p.pot, source: "prospect", contract: contract ?? p.contract ?? entryLevelDeal(p, seasonYear), startsInMinors: true,
    skater: p.pos === "G" ? null : skaterAttrs(p.ovr, p.pos, rng), goalie: p.pos === "G" ? goalieAttrs(p.ovr, rng) : null,
  };
}

/** Can he sign now? College and European players sign when their season is over; juniors any time. */
export function canSignNow(p: Prospect, seasonYear: number, date: Date, offseason: boolean): string | null {
  if (p.status !== "unsigned") return "He's already signed.";
  const k = leagueOf(p.league).kind;
  if (offseason || k === "CHL" || k === "PRO" || seasonOver(p.league, seasonYear, date)) return null;
  return k === "NCAA" ? "College players sign once their season is over (mid-March)." : `He's under contract with ${p.club} until the ${leagueName(p.league)} season ends.`;
}

/** Does a signed player have to go back to junior? (CHL players under 20 who don't make the NHL.) */
export function backToJunior(p: Pick<Prospect, "league" | "born">, seasonYear: number): boolean {
  return leagueOf(p.league).kind === "CHL" && ageDec31(p.born, seasonYear) < 20;
}

export interface OffseasonResult {
  players: Record<number, Prospect>;
  turnedPro: Prospect[]; // into the organization (with their entry-level deals)
  lapsed: Prospect[]; // rights expired (or he's done and nobody signed him)
  aiSigned: Prospect[]; // AI clubs' signings this summer
  exception: Record<string, number>; // each club's 19-year-old CHL player in the AHL this season
}

/**
 * The summer: last season's lines go in the books, everyone develops, players
 * move up a level, AI clubs sign the prospects they want, rights lapse, and
 * signed players who are old enough turn pro. `newYear` is the season about to start.
 */
/** `slots`: contracts each AI club can still sign this summer (the 50-contract limit); signings use them up. */
export function pipelineOffseason(players: Record<number, Prospect>, newYear: number, you: string | null, slots?: Record<string, number>): OffseasonResult {
  const out: Record<number, Prospect> = {};
  const turnedPro: Prospect[] = [], lapsed: Prospect[] = [], aiSigned: Prospect[] = [];
  const exception: Record<string, number> = {};
  const ended = newYear - 1;
  const endDate = new Date(Date.UTC(newYear, 5, 30));
  const cutoff = `${newYear}-09-01`;
  const list = Object.values(players).sort((a, b) => b.ovr - a.ovr);
  for (const p0 of list) {
    const rng = new Rng((p0.id * 7 + newYear * 131) >>> 0);
    let p: Prospect = { ...p0, history: [...p0.history, lineOn(p0, ended, endDate)].slice(-6) };
    const g = growth(p.ovr, p.pot, ageIn(p.born, ended), p.league, rng);
    p = { ...p, ...g };
    const move = nextLeague(p, ended, rng);
    const ai = p.team !== you;
    // AI clubs sign who they want before his rights run out or he leaves school
    if (ai && p.status === "unsigned") {
      const expiring = (p.mustSignBy != null && p.mustSignBy < cutoff) || move === "done";
      const room = !slots || (slots[p.team] ?? 0) > 0;
      if (room && (p.ovr >= 66 || (p.pot >= 80 && ageDec31(p.born, newYear) >= 19) || (expiring && (p.pot >= 72 || p.ovr >= 63)))) {
        if (slots) slots[p.team] = (slots[p.team] ?? 0) - 1;
        p = { ...p, status: "signed", contract: entryLevelDeal(p, newYear), mustSignBy: null };
        aiSigned.push(p);
      }
    }
    if (p.status === "unsigned" && ((p.mustSignBy != null && p.mustSignBy < cutoff) || move === "done")) { lapsed.push(p); continue; }
    if (move !== "done" && move !== "pro") p = { ...p, league: move.league, club: move.club, ncaaYear: move.ncaaYear };
    if (p.status === "signed") {
      const junior = backToJunior(p, newYear) && move !== "pro";
      const ready = p.ovr >= 74; // good enough to make an NHL club
      const useException = ai && junior && !ready && ageDec31(p.born, newYear) === 19 && p.ovr >= 64 && exception[p.team] == null;
      if (useException) exception[p.team] = p.id;
      if (!junior || (ai && ready) || useException) { turnedPro.push({ ...p, aboard: useException || undefined }); continue; }
    }
    out[p.id] = p;
  }
  return { players: out, turnedPro, lapsed, aiSigned, exception };
}
