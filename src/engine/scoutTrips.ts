/**
 * Scouting trips. Your scouts go out to a part of the hockey world for a week
 * at a time and watch games there; every game a player is seen in sharpens
 * your report on him, from rumours toward a full report, and the scout files
 * his findings when he's back.
 *
 *  - Amateur regions (the draft class): the three Canadian junior leagues, the
 *    United States, Sweden, Finland, Russia, Czechia and Slovakia, and the rest
 *    of Europe. A prospect plays where his nationality puts him (Canadians
 *    split among the OHL, WHL and QMJHL).
 *  - Pro regions: the NHL's two conferences, and the minor leagues with the
 *    free agents.
 *  - A scout watches a few players a day: the ones on your scouting list
 *    first, then mostly the best prospects (or, in the pros, the young players
 *    whose ceiling is still a question). A better scout learns more from each
 *    game, and more again in his home region.
 *  - Everything is seeded by scout and day: the same trip finds the same things.
 */
import { Rng } from "./sim/rng.ts";
import { nameFor, regionNation } from "./nations.ts";

export type RegionId = "OHL" | "WHL" | "QMJHL" | "USA" | "SWE" | "FIN" | "RUS" | "CZE" | "EUR" | "NHLE" | "NHLW" | "MIN";
export type ScoutKind = "amateur" | "pro";
export interface Region { id: RegionId; name: string; kind: ScoutKind; where: string }
export const REGIONS: Region[] = [
  { id: "OHL", name: "Ontario", kind: "amateur", where: "the OHL" },
  { id: "WHL", name: "Western Canada", kind: "amateur", where: "the WHL, from Manitoba to the US Northwest" },
  { id: "QMJHL", name: "Quebec and the Maritimes", kind: "amateur", where: "the QMJHL" },
  { id: "USA", name: "United States", kind: "amateur", where: "the USHL, the national team program and college hockey" },
  { id: "SWE", name: "Sweden", kind: "amateur", where: "the SHL, the Allsvenskan and the J20 league" },
  { id: "FIN", name: "Finland", kind: "amateur", where: "Liiga, Mestis and the U20 league" },
  { id: "RUS", name: "Russia", kind: "amateur", where: "the KHL, VHL and MHL" },
  { id: "CZE", name: "Czechia and Slovakia", kind: "amateur", where: "the Czech and Slovak leagues" },
  { id: "EUR", name: "Rest of Europe", kind: "amateur", where: "Switzerland, Germany, Latvia, Denmark, Norway" },
  { id: "NHLE", name: "NHL East", kind: "pro", where: "the Eastern Conference's 16 clubs" },
  { id: "NHLW", name: "NHL West", kind: "pro", where: "the Western Conference's 16 clubs" },
  { id: "MIN", name: "Minors and free agents", kind: "pro", where: "the AHL affiliates, and anyone unsigned" },
];
export const REGION = Object.fromEntries(REGIONS.map((r) => [r.id, r])) as Record<RegionId, Region>;

const LEAGUE_REGION: Record<string, RegionId> = { OHL: "OHL", WHL: "WHL", QMJHL: "QMJHL", NCAA: "USA", USHL: "USA", SHL: "SWE", J20: "SWE", Allsvenskan: "SWE", Liiga: "FIN", U20: "FIN", KHL: "RUS", MHL: "RUS", Czechia: "CZE", Slovakia: "CZE" };
/** Where a draft prospect plays, from his league (a European junior league of no one country: from his nationality). */
export function prospectRegion(league: string, nation: string): RegionId {
  return LEAGUE_REGION[league] ?? (nation === "CZE" || nation === "SVK" ? "CZE" : "EUR");
}

/** Where a pro plays: his club's conference, or the minors (and the free-agent pool). */
export function proRegion(conference: string | null, inMinors: boolean): RegionId {
  if (inMinors || !conference) return "MIN";
  return conference.startsWith("E") ? "NHLE" : "NHLW";
}

export interface Trip { region: RegionId; from: number; until: number; done: number; year: number; seen: Record<number, number>; instant?: boolean }
export interface Scout { id: string; name: string; kind: ScoutKind; rating: number; home: RegionId; trip: Trip | null }

export const TRIP_DAYS = 7;
export const VIEWS_PER_DAY = 3; // players a scout gets a good look at in a day
const GAIN = 0.09; // report levels per look, for a scout rated 60 (a full report is 3)
const HOME_EDGE = 1.3; // a scout knows his home region best

const FIRST = ["Mike", "Dave", "Jari", "Anders", "Pavel", "Kevin", "Tom", "Brian", "Mats", "Petr", "Denis", "Rick", "Scott", "Lars", "Marc", "Jim", "Sergei", "Kari", "Doug", "Frank"];
const LAST = ["McLean", "Kowalski", "Lindqvist", "Halonen", "Novak", "Beaulieu", "Gallant", "Morrow", "Sjoberg", "Fedorov", "Murray", "Tremblay", "Hughes", "Olsen", "Duchene", "Varga", "Reid", "Lehtonen", "Pelletier", "Kozak"];
const hash = (s: string) => { let h = 2166136261; for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619); return h >>> 0; };

/** A club's scouting staff: three amateur scouts and two pro scouts, each with a home region (the same staff every time for a club). */
export function makeScouts(team: string): Scout[] {
  const r = new Rng(hash(`scouts-${team}`));
  const homes: RegionId[] = [(["OHL", "WHL", "QMJHL"] as RegionId[])[r.int(0, 2)], (["USA", "SWE", "FIN"] as RegionId[])[r.int(0, 2)], (["RUS", "CZE", "EUR", "SWE", "FIN"] as RegionId[])[r.int(0, 4)], "NHLE", "MIN"];
  const used = new Set<string>(), usedNames = new Set<string>();
  return homes.map((home, i) => {
    let last = "";
    do last = LAST[r.int(0, LAST.length - 1)]; while (used.has(last)); // no two scouts with the same surname
    used.add(last);
    r.int(0, FIRST.length - 1); // (the draw the old names took, so ratings stay the same)
    const name = nameFor(hash(`scout-${team}-${i}`), regionNation(home, hash(`${team}-${i}`)), usedNames); // a name from where he's based
    usedNames.add(name);
    return { id: `${team}-${i}`, name, kind: i < 3 ? "amateur" : "pro", rating: 48 + r.int(0, 34), home, trip: null };
  });
}

/** Someone a scout could watch: how much you already know (0-3), whether he's on your list, and how much attention he draws (higher: more often seen). */
export interface Target { id: number; level: number; listed: boolean; draw: number }

/** A stretch of a trip: who the scout watched each day and what he learned (report levels gained per player). */
export function scoutDays(scout: Scout, trip: Trip, fromDay: number, days: number, targets: Target[]): Record<number, number> {
  const out: Record<number, number> = {};
  const level = new Map(targets.map((t) => [t.id, t.level]));
  const per = GAIN * (scout.rating / 60) * (scout.home === trip.region ? HOME_EDGE : 1);
  for (let d = 0; d < days; d++) {
    const r = new Rng(hash(`${scout.id}-${trip.year}-${fromDay + d}`));
    const open = targets.filter((t) => (level.get(t.id) ?? 0) < 3);
    for (let k = 0; k < VIEWS_PER_DAY && open.length; k++) {
      // the first look each day goes to someone on your scouting list (if he's around), the rest to whoever draws the eye
      const listed = k === 0 ? open.filter((t) => t.listed) : [];
      const pool = listed.length ? listed : open;
      const j = r.weightedIndex(pool.map((t) => (t.listed ? 3 : 1) * t.draw));
      const i = open.indexOf(pool[j]);
      const t = open[i];
      const gain = Math.min(per, 3 - (level.get(t.id) ?? 0));
      level.set(t.id, (level.get(t.id) ?? 0) + gain);
      out[t.id] = (out[t.id] ?? 0) + gain;
      trip.seen[t.id] = (trip.seen[t.id] ?? 0) + 1;
      open.splice(i, 1); // a different player each look that day
    }
  }
  return out;
}

/** Where your scouting director sends a scout next: the region of his kind with the most left to learn (counting what the others are already covering), his home region a little ahead. */
export function autoRegion(scout: Scout, others: Scout[], left: Partial<Record<RegionId, number>>): RegionId {
  const busy = new Set(others.filter((s) => s !== scout && s.trip).map((s) => s.trip!.region));
  const cands = REGIONS.filter((r) => r.kind === scout.kind);
  const score = (id: RegionId) => (left[id] ?? 0) * (busy.has(id) ? 0.35 : 1) * (id === scout.home ? 1.2 : 1);
  return cands.reduce((a, b) => (score(b.id) > score(a.id) ? b : a)).id;
}
