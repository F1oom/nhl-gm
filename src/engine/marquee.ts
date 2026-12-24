/**
 * The marquee events: the NHL's outdoor games (the Winter Classic, the Stadium
 * Series and the Heritage Classic) and the Global Series abroad.
 *
 * The 2026-27 season has the real ones: the Heritage Classic (Montréal at
 * Winnipeg, Princess Auto Stadium, October 25), the Global Series in Helsinki
 * (Carolina and Seattle, November 12 and 14) and Düsseldorf (Chicago and
 * Ottawa, December 18 and 20), the Winter Classic (Colorado at Utah,
 * Rice-Eccles Stadium, December 31) and the Stadium Series (Vegas at Dallas,
 * AT&T Stadium, February 20). Later seasons get a Winter Classic every year
 * (New Year's Day, the 2nd when the 1st is a Sunday), a Stadium Series a week
 * or so after the February break, a Heritage Classic between two Canadian
 * clubs in about half the years (late October), and a Global Series in
 * Europe each November between clubs with players from there. Clubs that
 * haven't hosted lately, and a club whose GM put in a bid, are likelier
 * hosts.
 *
 * Outdoors, the weather matters: the temperature, snow, rain, wind and an
 * afternoon sun set the ice, which worsens as the game goes on (more pucks
 * bouncing over sticks, more rebounds, fewer clean shots), and the teams
 * switch ends at the first whistle past the midpoint of each period, as the
 * league does outdoors. The Global Series is indoors; its clubs fly over a few
 * days early and get a couple of days back afterwards.
 */
import type { TeamId } from "./types.ts";
import type { LeagueTeam } from "./roster.ts";
import type { GameConditions } from "./sim/engine.ts";
import { seasonCalendar } from "./season/calendar.ts";
import { Rng } from "./sim/rng.ts";

export type MarqueeKind = "winter" | "stadium" | "heritage" | "global";
export interface MarqueeGame {
  id: string; // "winter-2026", "global-2026-1"
  kind: MarqueeKind;
  name: string; // "Winter Classic"
  venue: string;
  city: string;
  home: TeamId;
  away: TeamId;
  day: number; // season day
  outdoor: boolean;
  roof?: boolean; // a stadium with its roof closed: the spectacle without the weather
  capacity: number;
}

export type Sky = "clear" | "overcast" | "snow" | "rain" | "wind" | "sun";
export interface Weather { temp: number; sky: Sky; afternoon: boolean; ice: number[]; delay: number }

export const KIND_NAME: Record<MarqueeKind, string> = { winter: "Winter Classic", stadium: "Stadium Series", heritage: "Heritage Classic", global: "Global Series" };
/** Clubs fly to the Global Series this many days before their first game, and are back this many after their last. */
export const GLOBAL_TRAVEL = 2;

const CANADA = new Set(["TOR", "MTL", "OTT", "WPG", "CGY", "EDM", "VAN"]);

/** Each club's outdoor venue: the stadium, its hockey capacity and a typical game-time temperature (°C) in late October, around New Year's and in February. */
const VENUES: Record<TeamId, { venue: string; city: string; capacity: number; temp: [number, number, number]; roof?: boolean }> = {
  TOR: { venue: "BMO Field", city: "Toronto", capacity: 40_000, temp: [9, -4, -3] },
  MTL: { venue: "Percival Molson Stadium", city: "Montréal", capacity: 25_000, temp: [7, -8, -7] },
  OTT: { venue: "TD Place Stadium", city: "Ottawa", capacity: 34_000, temp: [6, -9, -7] },
  WPG: { venue: "Princess Auto Stadium", city: "Winnipeg", capacity: 33_000, temp: [3, -14, -11] },
  CGY: { venue: "McMahon Stadium", city: "Calgary", capacity: 35_000, temp: [5, -6, -4] },
  EDM: { venue: "Commonwealth Stadium", city: "Edmonton", capacity: 56_000, temp: [3, -10, -7] },
  VAN: { venue: "BC Place", city: "Vancouver", capacity: 54_000, temp: [10, 5, 6], roof: true },
  BOS: { venue: "Fenway Park", city: "Boston", capacity: 38_000, temp: [12, -1, 0] },
  NYR: { venue: "Yankee Stadium", city: "New York", capacity: 47_000, temp: [13, 1, 2] },
  NYI: { venue: "Citi Field", city: "New York", capacity: 41_000, temp: [13, 1, 2] },
  NJD: { venue: "MetLife Stadium", city: "East Rutherford", capacity: 70_000, temp: [13, 0, 1] },
  PHI: { venue: "Lincoln Financial Field", city: "Philadelphia", capacity: 68_000, temp: [14, 1, 3] },
  PIT: { venue: "Acrisure Stadium", city: "Pittsburgh", capacity: 67_000, temp: [11, -2, 0] },
  WSH: { venue: "Nationals Park", city: "Washington", capacity: 41_000, temp: [14, 2, 4] },
  CAR: { venue: "Carter-Finley Stadium", city: "Raleigh", capacity: 56_000, temp: [16, 6, 8] },
  CBJ: { venue: "Ohio Stadium", city: "Columbus", capacity: 94_000, temp: [12, -2, 0] },
  DET: { venue: "Michigan Stadium", city: "Ann Arbor", capacity: 105_000, temp: [11, -3, -2] },
  BUF: { venue: "Highmark Stadium", city: "Orchard Park", capacity: 62_000, temp: [10, -3, -3] },
  TBL: { venue: "Raymond James Stadium", city: "Tampa", capacity: 64_000, temp: [24, 16, 18] },
  FLA: { venue: "loanDepot park", city: "Miami", capacity: 36_000, temp: [27, 21, 22] },
  CHI: { venue: "Wrigley Field", city: "Chicago", capacity: 40_000, temp: [12, -4, -2] },
  STL: { venue: "Busch Stadium", city: "St. Louis", capacity: 46_000, temp: [14, 0, 3] },
  MIN: { venue: "Target Field", city: "Minneapolis", capacity: 38_000, temp: [8, -11, -8] },
  NSH: { venue: "Nissan Stadium", city: "Nashville", capacity: 68_000, temp: [16, 4, 7] },
  DAL: { venue: "AT&T Stadium", city: "Arlington", capacity: 80_000, temp: [21, 8, 11] },
  COL: { venue: "Coors Field", city: "Denver", capacity: 50_000, temp: [11, 0, 1] },
  UTA: { venue: "Rice-Eccles Stadium", city: "Salt Lake City", capacity: 51_000, temp: [11, -1, 1] },
  VGK: { venue: "Allegiant Stadium", city: "Las Vegas", capacity: 65_000, temp: [20, 10, 13], roof: true },
  ANA: { venue: "Angel Stadium", city: "Anaheim", capacity: 45_000, temp: [22, 15, 15] },
  LAK: { venue: "Dodger Stadium", city: "Los Angeles", capacity: 54_000, temp: [22, 15, 15] },
  SJS: { venue: "Levi's Stadium", city: "Santa Clara", capacity: 70_000, temp: [20, 12, 14] },
  SEA: { venue: "T-Mobile Park", city: "Seattle", capacity: 47_000, temp: [13, 6, 7] },
};
/** A club's outdoor venue (where it would host). */
export const venueOf = (tri: TeamId) => VENUES[tri];

/** Where each club last hosted an outdoor game (a weight only: a club that hasn't lately is likelier). */
const LAST_HOSTED: Record<TeamId, number> = {
  BOS: 2023, CAR: 2023, EDM: 2023, SEA: 2024, NJD: 2024, NYI: 2024, CHI: 2025, CBJ: 2025, FLA: 2026, TBL: 2026, MIN: 2022, NSH: 2022, TOR: 2022,
  VGK: 2021, DAL: 2020, COL: 2020, PHI: 2019, WPG: 2019, BUF: 2018, WSH: 2018, STL: 2017, PIT: 2017, OTT: 2017, SJS: 2015, DET: 2014, LAK: 2014, VAN: 2014, CGY: 2011,
};
/** Global Series cities: the arena, its capacity and the nation whose players draw the clubs there. */
const ABROAD: { city: string; venue: string; capacity: number; nation: string }[] = [
  { city: "Stockholm", venue: "Avicii Arena", capacity: 13_800, nation: "SWE" },
  { city: "Prague", venue: "O2 Arena", capacity: 17_000, nation: "CZE" },
  { city: "Tampere", venue: "Nokia Arena", capacity: 13_400, nation: "FIN" },
  { city: "Berlin", venue: "Uber Arena", capacity: 14_200, nation: "GER" },
  { city: "Zürich", venue: "Swiss Life Arena", capacity: 12_000, nation: "SUI" },
  { city: "Düsseldorf", venue: "PSD Bank Dome", capacity: 13_400, nation: "GER" },
];

const DAY = 86_400_000;

/** Optional inputs for later seasons' events. */
export interface MarqueeOpts {
  bids?: TeamId[]; // clubs that asked to host (much likelier)
  nationCount?: (tri: TeamId, nation: string) => number; // players from a nation on a club (for the Global Series)
  rival?: (tri: TeamId) => TeamId | null; // a club's fiercest rival (the opponent outdoors, when there is one)
}

export function marqueeGames(year: number, teams: LeagueTeam[], opts: MarqueeOpts = {}): MarqueeGame[] {
  const cal = seasonCalendar(year);
  const dayOf = (y: number, m: number, d: number) => Math.round((Date.UTC(y, m, d) - cal.start) / DAY);
  const has = new Set(teams.map((t) => t.tri));
  if (year === 2026) {
    const real: MarqueeGame[] = [
      { id: "heritage-2026", kind: "heritage", name: "Heritage Classic", venue: "Princess Auto Stadium", city: "Winnipeg", home: "WPG", away: "MTL", day: dayOf(2026, 9, 25), outdoor: true, capacity: 33_000 },
      { id: "global-2026-1", kind: "global", name: "Global Series", venue: "Veikkaus Arena", city: "Helsinki", home: "CAR", away: "SEA", day: dayOf(2026, 10, 12), outdoor: false, capacity: 13_300 },
      { id: "global-2026-2", kind: "global", name: "Global Series", venue: "Veikkaus Arena", city: "Helsinki", home: "SEA", away: "CAR", day: dayOf(2026, 10, 14), outdoor: false, capacity: 13_300 },
      { id: "global-2026-3", kind: "global", name: "Global Series", venue: "PSD Bank Dome", city: "Düsseldorf", home: "OTT", away: "CHI", day: dayOf(2026, 11, 18), outdoor: false, capacity: 13_400 },
      { id: "global-2026-4", kind: "global", name: "Global Series", venue: "PSD Bank Dome", city: "Düsseldorf", home: "CHI", away: "OTT", day: dayOf(2026, 11, 20), outdoor: false, capacity: 13_400 },
      { id: "winter-2026", kind: "winter", name: "Winter Classic", venue: "Rice-Eccles Stadium", city: "Salt Lake City", home: "UTA", away: "COL", day: dayOf(2026, 11, 31), outdoor: true, capacity: 51_000 },
      { id: "stadium-2026", kind: "stadium", name: "Stadium Series", venue: "AT&T Stadium", city: "Arlington", home: "DAL", away: "VGK", day: dayOf(2027, 1, 20), outdoor: true, capacity: 80_000 },
    ];
    return real.filter((g) => has.has(g.home) && has.has(g.away));
  }

  const rng = new Rng((year * 2654435761) >>> 0);
  const used = new Set<TeamId>();
  const bids = new Set(opts.bids ?? []);
  const free = (t: TeamId) => has.has(t) && !used.has(t);
  const hostWeight = (t: TeamId) => Math.min(12, Math.max(1, year - (LAST_HOSTED[t] ?? year - 12))) * (bids.has(t) ? 6 : 1);
  const pickHost = (pool: TeamId[]) => { const c = pool.filter(free); return c.length ? rng.weightedPick(c, hostWeight) : null; };
  const opponent = (host: TeamId, pool: (t: TeamId) => boolean) => {
    const r = opts.rival?.(host);
    if (r && free(r) && pool(r)) return r;
    const div = teams.find((t) => t.tri === host)!.division;
    const c = teams.filter((t) => t.tri !== host && free(t.tri) && pool(t.tri));
    const same = c.filter((t) => t.division === div);
    const pick = <T,>(xs: T[]) => xs[rng.int(0, xs.length - 1)];
    return (same.length && rng.chance(0.7) ? pick(same) : c.length ? pick(c) : null)?.tri ?? null;
  };
  const out: MarqueeGame[] = [];
  const add = (kind: MarqueeKind, host: TeamId | null, away: TeamId | null, day: number) => {
    if (!host || !away || !isNight(cal, day)) return;
    used.add(host); used.add(away);
    const v = VENUES[host];
    out.push({ id: `${kind}-${year}`, kind, name: KIND_NAME[kind], venue: v.venue, city: v.city, home: host, away, day, outdoor: true, ...(v.roof ? { roof: true } : {}), capacity: v.capacity });
  };
  const outdoorUS = Object.keys(VENUES).filter((t) => !CANADA.has(t) && !VENUES[t].roof);

  // the Winter Classic: New Year's Day (the 2nd when the 1st is a Sunday), a cold-weather market most years
  const jan1 = Date.UTC(year + 1, 0, 1);
  const wcDay = dayOf(year + 1, 0, new Date(jan1).getUTCDay() === 0 ? 2 : 1);
  const cold = outdoorUS.filter((t) => VENUES[t].temp[1] <= 8);
  const wcHost = pickHost(rng.chance(0.85) ? cold : outdoorUS);
  add("winter", wcHost, wcHost ? opponent(wcHost, () => true) : null, wcDay);

  // the Stadium Series: a Saturday a week or so after the February break (before it, in a long Olympic or World Cup break), anywhere in the US
  const brk = cal.breaks.find((b) => b.label !== "Christmas break")!;
  const long = brk.to - brk.from > 6;
  let ss = long ? brk.from - 1 : brk.to + 8;
  const sat = (d: number) => new Date(cal.start + d * DAY).getUTCDay() === 6;
  while (!sat(ss)) ss += long ? -1 : 1;
  if (ss < cal.deadline - 2) { const h = pickHost(outdoorUS); add("stadium", h, h ? opponent(h, () => true) : null, ss); }

  // the Heritage Classic: two Canadian clubs, on the last Sunday of October, in about half the years
  if (rng.chance(0.5)) {
    let hc = dayOf(year, 9, 31);
    while (new Date(cal.start + hc * DAY).getUTCDay() !== 0) hc--;
    const h = pickHost([...CANADA]);
    add("heritage", h, h ? opponent(h, (t) => CANADA.has(t)) : null, hc);
  }

  // the Global Series: two games in Europe in mid-November, between clubs (one from each conference) with players from there
  const spot = ABROAD[(year - 2027 + ABROAD.length * 10) % ABROAD.length];
  const draw = (conf: string) => {
    const c = teams.filter((t) => t.conference === conf && free(t.tri));
    return c.length ? rng.weightedPick(c, (t) => 1 + 2 * (opts.nationCount?.(t.tri, spot.nation) ?? 0)).tri : null;
  };
  const confs = [...new Set(teams.map((t) => t.conference))];
  const a = draw(confs[0]), b = confs[1] ? draw(confs[1]) : null;
  let g1 = dayOf(year, 10, 8);
  while (new Date(cal.start + g1 * DAY).getUTCDay() !== 5) g1++; // the second Friday-ish of November, then Sunday
  if (a && b && isNight(cal, g1) && isNight(cal, g1 + 2)) {
    used.add(a); used.add(b);
    const base = { kind: "global" as const, name: "Global Series", venue: spot.venue, city: spot.city, outdoor: false, capacity: spot.capacity };
    out.push({ ...base, id: `global-${year}-1`, home: a, away: b, day: g1 }, { ...base, id: `global-${year}-2`, home: b, away: a, day: g1 + 2 });
  }
  return out.sort((x, y) => x.day - y.day);
}

const isNight = (cal: ReturnType<typeof seasonCalendar>, d: number) => d > 0 && d < cal.lastDay && !cal.breaks.some((b) => d >= b.from && d <= b.to);

/** Days each club in the Global Series can't play at home: the flights over and back. */
export function travelBlock(games: MarqueeGame[]): Map<TeamId, [number, number]> {
  const out = new Map<TeamId, [number, number]>();
  for (const g of games) {
    if (g.kind !== "global") continue;
    for (const t of [g.home, g.away]) {
      const cur = out.get(t);
      out.set(t, [Math.min(cur?.[0] ?? Infinity, g.day - GLOBAL_TRAVEL), Math.max(cur?.[1] ?? -Infinity, g.day + GLOBAL_TRAVEL)]);
    }
  }
  return out;
}

const hash = (s: string) => { let h = 2166136261; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); } return h >>> 0; };

/** The weather for an event (seeded by the season, so it's the same every time you look). Indoors: perfect ice. */
export function weatherFor(g: MarqueeGame, seed: number): Weather {
  const rng = new Rng((hash(g.id) ^ seed) >>> 0);
  if (!g.outdoor || g.roof) return { temp: 18, sky: "clear", afternoon: false, ice: [1, 1, 1], delay: 0 };
  const v = VENUES[g.home];
  const month = g.kind === "heritage" ? 0 : g.kind === "winter" ? 1 : 2;
  const afternoon = g.kind === "winter" ? rng.chance(0.6) : rng.chance(0.25);
  const base = v?.temp[month] ?? 2;
  const warm = !!v && Math.min(...v.temp) >= 10; // (California, Florida, the desert: palm trees, and never snow)
  const temp = Math.round(base + (rng.next() + rng.next() + rng.next() - 1.5) * 6 + (afternoon ? 2 : 0));
  const roll = rng.next();
  const sky: Sky = temp <= 1 && !warm && roll < 0.16 ? "snow" : temp > 2 && roll < 0.14 ? "rain" : roll < 0.28 ? "wind" : afternoon && roll < 0.5 ? "sun" : roll < 0.7 ? "overcast" : "clear";
  // the ice: best a few degrees below freezing; warm air, rain and sun soften it, snow piles up on it as the game goes
  let start = 0.95 - Math.max(0, temp - 0) * 0.012 - Math.max(0, -12 - temp) * 0.005;
  if (sky === "rain") start -= 0.08;
  if (sky === "sun") start -= 0.04;
  start = Math.max(0.7, Math.min(0.96, start));
  const wear = sky === "snow" ? 0.045 : sky === "rain" ? 0.035 : 0.02;
  const ice = [0, 1, 2].map((p) => Math.round(Math.max(0.65, start - wear * p) * 1000) / 1000);
  // a warm, wet or glaring afternoon can push the start back (the league has delayed outdoor games for rain and sun)
  const delay = (sky === "rain" || sky === "sun" || temp >= 12) && rng.chance(0.4) ? 30 * rng.int(1, 4) : 0;
  return { temp, sky, afternoon, ice, delay };
}

const SKY_WORDS: Record<Sky, string> = {
  clear: "under clear skies", overcast: "under grey skies", snow: "with snow falling", rain: "in a steady rain", wind: "with a stiff wind", sun: "in a low afternoon sun",
};
export const skyWords = (w: Weather) => SKY_WORDS[w.sky];
/** "-6°C, snow falling" style summary. */
export function weatherLine(g: MarqueeGame, w: Weather): string {
  if (!g.outdoor) return `Indoors at ${g.venue}, ${g.city}`;
  if (g.roof) return `${g.venue} with the roof closed`;
  return `${w.temp}°C ${skyWords(w)}${w.delay ? `; the start was pushed back ${w.delay} minutes` : ""}`;
}
/** How good the ice was, in a word. */
export function iceWord(ice: number): string {
  return ice >= 0.93 ? "fast" : ice >= 0.87 ? "good" : ice >= 0.8 ? "choppy" : "poor";
}

/** What the game sim needs: the ice by period and what to say as the game goes. */
export function conditionsFor(g: MarqueeGame, w: Weather): GameConditions | undefined {
  if (!g.outdoor || g.roof) return undefined;
  const notes: GameConditions["notes"] = [
    { period: 1, at: 0, text: `${g.name} at ${g.venue}, ${g.city}: ${w.temp}°C ${skyWords(w)}, the ice ${iceWord(w.ice[0])}${w.delay ? `, after a ${w.delay}-minute delay` : ""}` },
  ];
  for (const p of [1, 2, 3]) notes.push({ period: p, at: 600, text: p === 1 ? "The teams switch ends at the first whistle past the 10:00 mark, to even out the wind and sun" : "The teams switch ends at the midpoint" });
  if (w.sky === "snow") notes.push({ period: 2, at: 400, text: "Play stops while the crew shovels the snow off the ice" }, { period: 3, at: 400, text: "The ice crew clears the snow again" });
  if (w.sky === "rain") notes.push({ period: 2, at: 300, text: "Water is pooling on the ice; the puck is skipping" });
  if (w.sky === "sun") notes.push({ period: 1, at: 200, text: "The goalies are fighting the glare from the low sun" });
  return { ice: w.ice, notes };
}

/** The crowd: a sellout most nights, a little short now and then. */
export function crowdFor(g: MarqueeGame, seed: number): number {
  const rng = new Rng((hash(`${g.id}-crowd`) ^ seed) >>> 0);
  const fill = rng.chance(0.7) ? 1 : 0.9 + rng.next() * 0.09;
  return Math.round((g.capacity * fill) / 10) * 10;
}

/** The marquee game a scheduled game is, if any. */
export function marqueeFor(games: MarqueeGame[] | undefined, day: number, home: TeamId, away: TeamId): MarqueeGame | undefined {
  return games?.find((g) => g.day === day && g.home === home && g.away === away);
}
