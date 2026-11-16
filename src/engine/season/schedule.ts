/**
 * Generates the 84-game regular-season schedule (the NHL's format from the
 * 2026-27 season on) for the 32 teams, weighted the way the real NHL is: more
 * games against division rivals, fewer across the conference, fewest
 * inter-conference.
 *
 * Per team:  7 division rivals × 4 = 28
 *            8 conference (non-div) × 3 = 24
 *           16 inter-conference × 2 (home and away) = 32
 *           ─────────────────────────────────────────────── 84
 *
 * Games are packed into rounds where no team plays twice, then spread across
 * the real calendar (engine/season/calendar.ts): each round's games over two
 * or three nights, around the Christmas and February breaks, so clubs play
 * about every other night (some back-to-backs, some rest) and the league has
 * games most nights. Within a round's nights each club's games are placed so
 * every club gets its share of back-to-backs (about 12 to 16, as in the NHL)
 * and nobody plays three nights running. Seasons saved before that keep their
 * original dates (`legacyNights`), so a season already under way lines up.
 *
 * The marquee events (engine/marquee.ts) then take their dates: each one's
 * game between its two clubs moves to the event's night, the clubs in an
 * outdoor game get the night before off (they practise at the stadium), the
 * Global Series clubs get their days flying over and back, and any game in
 * the way moves to the nearest night both its clubs are free.
 */
import { seasonCalendar, gameNights } from "./calendar.ts";
import type { LeagueTeam } from "../roster.ts";
import type { ScheduledGame } from "./types.ts";
import { Rng } from "../sim/rng.ts";
import { travelBlock, type MarqueeGame } from "../marquee.ts";

export const REGULAR_SEASON_GAMES = 84;

export function generateSchedule(teams: LeagueTeam[], seed = 7, year?: number, legacyNights = false, marquee?: MarqueeGame[], from?: number): ScheduledGame[] {
  const out = buildSchedule(teams, seed, year, legacyNights);
  // a season already under way when the events came in (`from`) gets them from that night on, older dates included
  return marquee?.length && year != null && (!legacyNights || from != null) ? placeMarquee(out, marquee, year, from ?? 0) : out;
}

function buildSchedule(teams: LeagueTeam[], seed: number, year: number | undefined, legacyNights: boolean): ScheduledGame[] {
  const rng = new Rng(seed);
  // Index of each team within its division (alphabetical), used to hand out the
  // extra home game in 3-game series so every team gets an even home/away split.
  const divIdx = new Map<string, number>();
  const divSize = new Map<string, number>();
  for (const d of new Set(teams.map((t) => t.division))) {
    const members = teams.filter((t) => t.division === d).map((t) => t.tri).sort();
    members.forEach((tri, i) => divIdx.set(tri, i));
    divSize.set(d, members.length);
  }
  const division = new Map(teams.map((t) => [t.tri, t.division]));

  type Pair = { a: string; b: string; n: number };
  const pairs: Pair[] = [];

  for (let i = 0; i < teams.length; i++) {
    for (let j = i + 1; j < teams.length; j++) {
      const A = teams[i], B = teams[j];
      let n: number;
      if (A.conference === B.conference && A.division === B.division) n = 4;
      else if (A.conference === B.conference) n = 3;
      else n = 2; // inter-conference: one home, one away
      pairs.push({ a: A.tri, b: B.tri, n });
    }
  }

  // Expand pairs into games with balanced home/away.
  let gid = 0;
  const games: Omit<ScheduledGame, "day">[] = [];
  for (const { a, b, n } of pairs) {
    const extraHomeForA = n % 2 ? extraHome(a, b) : false;
    const aHome = Math.floor(n / 2) + (n % 2 && extraHomeForA ? 1 : 0);
    for (let k = 0; k < n; k++) {
      const homeIsA = k < aHome;
      games.push({ id: gid++, homeTri: homeIsA ? a : b, awayTri: homeIsA ? b : a });
    }
  }

  /**
   * Odd-count series are between the two divisions of a conference (a complete
   * bipartite matchup). Team i of the first division hosts the extra game against
   * team j of the other when (j − i) mod k < k/2 — so each team hosts exactly half.
   */
  function extraHome(a: string, b: string): boolean {
    const da = division.get(a)!, db = division.get(b)!;
    if (da === db) return (hash(a + b) & 1) === 0;
    const aFirst = da < db;
    const first = aFirst ? a : b, second = aFirst ? b : a;
    const k = divSize.get(division.get(first)!)!;
    const firstHosts = (divIdx.get(second)! - divIdx.get(first)! + k) % k < k / 2;
    return aFirst ? firstHosts : !firstHosts;
  }

  shuffle(games, rng);
  // From 2027-28 on: balanced rounds and a full final night (every club plays). The 2026-27
  // season keeps its original packing so a season already under way keeps its games in order.
  if (year != null && year >= 2027) return onCalendar(packBalanced(games as ScheduledGame[]), year, legacyNights);

  // Greedily assign to days so no team plays twice per day.
  const dayTeams: Set<string>[] = [];
  const scheduled: ScheduledGame[] = [];
  for (const g of games) {
    let day = 0;
    while (true) {
      if (!dayTeams[day]) dayTeams[day] = new Set();
      if (!dayTeams[day].has(g.homeTri) && !dayTeams[day].has(g.awayTri)) {
        dayTeams[day].add(g.homeTri);
        dayTeams[day].add(g.awayTri);
        scheduled.push({ ...g, day });
        break;
      }
      day++;
    }
  }
  scheduled.sort((x, y) => x.day - y.day || x.id - y.id);
  return year == null ? scheduled : onCalendar(scheduled, year, legacyNights);
}

/**
 * Rounds where no club plays twice, filled with the clubs that have the most
 * games left first (so nobody is left with a pile of games at the end), and a
 * last round with every club, for the final night.
 */
function packBalanced(games: ScheduledGame[]): ScheduledGame[] {
  // the final night: a game for every club
  const finale: ScheduledGame[] = [];
  const inFinale = new Set<string>();
  let rest: ScheduledGame[] = [];
  for (const g of games) {
    if (!inFinale.has(g.homeTri) && !inFinale.has(g.awayTri)) { finale.push(g); inFinale.add(g.homeTri); inFinale.add(g.awayTri); }
    else rest.push(g);
  }
  const left = new Map<string, number>();
  for (const g of rest) for (const t of [g.homeTri, g.awayTri]) left.set(t, (left.get(t) ?? 0) + 1);
  const out: ScheduledGame[] = [];
  let day = 0;
  while (rest.length) {
    const order = rest.map((g, i) => ({ g, i, w: (left.get(g.homeTri) ?? 0) + (left.get(g.awayTri) ?? 0) })).sort((a, b) => b.w - a.w || a.i - b.i);
    const busy = new Set<string>();
    const today = new Set<ScheduledGame>();
    for (const { g } of order) {
      if (busy.has(g.homeTri) || busy.has(g.awayTri)) continue;
      busy.add(g.homeTri); busy.add(g.awayTri); today.add(g);
    }
    for (const g of today) { out.push({ ...g, day }); for (const t of [g.homeTri, g.awayTri]) left.set(t, (left.get(t) ?? 0) - 1); }
    rest = rest.filter((g) => !today.has(g));
    day++;
  }
  for (const g of finale) out.push({ ...g, day });
  return out.sort((x, y) => x.day - y.day || x.id - y.id);
}

/**
 * Spread the games, in order, over the season's game nights. Rounds (where no
 * club plays twice) get nights in proportion to their games: a full round two
 * or three nights, so the league plays about seven games a night. The thin
 * rounds at the end of the schedule first merge with each other where no club
 * overlaps, so the season runs to the last night without long gaps.
 */
function onCalendar(games: ScheduledGame[], year: number, legacyNights = false): ScheduledGame[] {
  const nights = gameNights(seasonCalendar(year));
  const rounds: ScheduledGame[][] = [];
  for (const g of games) (rounds[g.day] ??= []).push(g);
  // merge thin neighbouring rounds that share no club
  const blocks: ScheduledGame[][] = [];
  let teams = new Set<string>();
  for (const round of rounds) {
    const cur = blocks[blocks.length - 1];
    const disjoint = round.every((g) => !teams.has(g.homeTri) && !teams.has(g.awayTri));
    if (cur && cur.length + round.length <= 8 && disjoint) cur.push(...round);
    else { blocks.push([...round]); teams = new Set(); }
    for (const g of round) { teams.add(g.homeTri); teams.add(g.awayTri); }
  }
  if (nights.length < blocks.length) return games;
  // the last round has the final night to itself; the rest share the other nights in
  // proportion to their games (at least one each)
  const last = blocks.length - 1;
  const pool = nights.length - 1;
  const total = games.length - blocks[last].length;
  const spans = blocks.map((b, k) => (k === last ? 1 : Math.max(1, Math.round((b.length / Math.max(1, total)) * pool))));
  let diff = nights.length - spans.reduce((a, b) => a + b, 0);
  while (diff !== 0) {
    // add to the block with the most games per night, or take from the one with the fewest
    const load = spans.map((sp, k) => (k === last ? -1 : blocks[k].length / sp));
    if (diff > 0) { const k = load.indexOf(Math.max(...load)); spans[k]++; diff--; }
    else { const k = load.reduce((best, v, idx) => (idx !== last && spans[idx] > 1 && (best < 0 || v < load[best]) ? idx : best), -1); if (k < 0) break; spans[k]--; diff++; }
  }
  let at = 0;
  const out: ScheduledGame[] = [];
  const fair = new BackToBacks(games.length * 2 / Math.max(1, new Set(games.flatMap((g) => [g.homeTri, g.awayTri])).size), nights[nights.length - 1]);
  blocks.forEach((block, b) => {
    const mine = nights.slice(at, at + spans[b]);
    at += spans[b];
    if (legacyNights) block.forEach((g, i) => out.push({ ...g, day: mine[Math.min(mine.length - 1, Math.floor((i * mine.length) / block.length))] }));
    else out.push(...fair.place(block, mine));
  });
  if (legacyNights) return out;
  noThreeInARow(out, nights);
  return out.map((g, i) => ({ g, i })).sort((x, y) => x.g.day - y.g.day || x.i - y.i).map((x) => x.g);
}

/**
 * Where the end of a season crams rounds into single nights, a club can end up
 * playing three nights running; move one of those games to a nearby night when
 * both clubs are free and it makes no new run of three (never onto the final
 * night, which belongs to the last round).
 */
function noThreeInARow(games: ScheduledGame[], nights: number[]) {
  const finalNight = nights[nights.length - 1];
  const days = () => {
    const m = new Map<string, Set<number>>();
    for (const g of games) for (const t of [g.homeTri, g.awayTri]) (m.get(t) ?? m.set(t, new Set()).get(t)!).add(g.day);
    return m;
  };
  const runOf3 = (d: Set<number>, n: number) => [n - 2, n - 1, n].some((s) => d.has(s) && d.has(s + 1) && d.has(s + 2));
  for (let pass = 0; pass < 200; pass++) {
    const m = days();
    const bads = games.filter((g) => [g.homeTri, g.awayTri].some((t) => runOf3(m.get(t)!, g.day)) && g.day !== finalNight);
    if (!bads.length) return;
    let moved = false;
    for (const bad of bads) {
    if (moved) break;
    for (const delta of [1, -1, 2, -2, 3, -3, 4, -4, 5, -5, 6, -6, -7, -8, -9, -10]) {
      const n = bad.day + delta;
      if (n === finalNight || !nights.includes(n)) continue;
      const ok = [bad.homeTri, bad.awayTri].every((t) => {
        const d = new Set(m.get(t)!); d.delete(bad.day);
        if (d.has(n)) return false;
        d.add(n);
        return !runOf3(d, n) && !runOf3(d, n + 1) && !runOf3(d, n + 2);
      });
      if (ok) { bad.day = n; moved = true; break; }
    }
    }
    if (!moved) return; // nothing nearby works: leave it
  }
}

/**
 * Put each marquee game on its night and clear the days around it (see the top
 * of the file). Only games on or after night `from` move (a season already
 * under way keeps every game before it where it is, played or not), so the
 * games before it keep their places in the schedule.
 */
export function placeMarquee(games: ScheduledGame[], events: MarqueeGame[], year: number, from = 0): ScheduledGame[] {
  const cal = seasonCalendar(year);
  const nights = new Set(gameNights(cal));
  const fixed = new Set<ScheduledGame>();
  for (const e of [...events].sort((a, b) => a.day - b.day)) {
    const g = games.filter((x) => !fixed.has(x) && x.day >= from && x.homeTri === e.home && x.awayTri === e.away).sort((a, b) => Math.abs(a.day - e.day) - Math.abs(b.day - e.day) || a.id - b.id)[0];
    if (!g) continue;
    g.day = e.day;
    fixed.add(g);
  }
  // the days each club can't play anything else
  const blocks = new Map<string, [number, number][]>();
  const block = (t: string, from: number, to: number) => (blocks.get(t) ?? blocks.set(t, []).get(t)!).push([from, to]);
  for (const e of events) if (e.kind !== "global") for (const t of [e.home, e.away]) block(t, e.day - 1, e.day);
  for (const [t, [from, to]] of travelBlock(events)) block(t, from, to);
  const blocked = (t: string, d: number) => (blocks.get(t) ?? []).some(([a, b]) => d >= a && d <= b);
  const runOf3 = (d: Set<number>, n: number) => [n - 2, n - 1, n].some((s) => d.has(s) && d.has(s + 1) && d.has(s + 2));
  // a club with two games on one night (the event's game moved onto one of its nights) counts as blocked there too
  const clash = (g: ScheduledGame) => [g.homeTri, g.awayTri].some((t) => blocked(t, g.day) || games.some((x) => x !== g && fixed.has(x) && x.day === g.day && (x.homeTri === t || x.awayTri === t)));
  // can club t play on night n instead (without game `skip`, and without `drop`'s night)?
  const fits = (t: string, n: number, skip: ScheduledGame[], drop?: number) => {
    if (blocked(t, n)) return false;
    const d = new Set(games.filter((x) => !skip.includes(x) && (x.homeTri === t || x.awayTri === t)).map((x) => x.day));
    if (drop != null) d.delete(drop);
    if (d.has(n)) return false;
    d.add(n);
    return !runOf3(d, n); // every run of three that includes the new night
  };
  const near = (from: number, k: number) => from + (k % 2 ? (k + 1) / 2 : -k / 2);
  for (const g of games) {
    if (fixed.has(g) || g.day < from || !clash(g)) continue;
    let moved = false;
    // a free night nearby for both clubs
    for (let k = 1; k <= 2 * cal.lastDay && !moved; k++) {
      const n = near(g.day, k);
      if (n < from || !nights.has(n) || n === cal.lastDay) continue;
      if ([g.homeTri, g.awayTri].every((t) => fits(t, n, [g]))) { g.day = n; moved = true; }
    }
    // or trade nights with a game between two other clubs (the league keeps the same games each night)
    for (let k = 1; k <= 2 * cal.lastDay && !moved; k++) {
      const n = near(g.day, k);
      if (n < from || !nights.has(n) || n === cal.lastDay) continue;
      for (const h of games) {
        if (h.day !== n || fixed.has(h) || [h.homeTri, h.awayTri].some((t) => t === g.homeTri || t === g.awayTri)) continue;
        const was = g.day;
        if ([g.homeTri, g.awayTri].every((t) => fits(t, n, [g, h])) && [h.homeTri, h.awayTri].every((t) => fits(t, was, [g, h]))) {
          g.day = n; h.day = was; moved = true; break;
        }
      }
    }
  }
  return games.map((g, i) => ({ g, i })).sort((x, y) => x.g.day - y.g.day || x.i - y.i).map((x) => x.g);
}

/** About how many back-to-backs an NHL club plays in a season of this many games. */
export const BACK_TO_BACKS_PER_SEASON = 14;

/**
 * Places a round's games on its nights so back-to-backs are shared out: a
 * club that has had fewer than its share so far is the one that gets the next,
 * and no club plays three nights in a row.
 */
class BackToBacks {
  private last = new Map<string, number>();
  private before = new Map<string, number>();
  private played = new Map<string, number>();
  private b2b = new Map<string, number>();
  constructor(private gamesPerClub: number, private finalNight: number) {}
  private owed(t: string) { return ((this.played.get(t) ?? 0) * BACK_TO_BACKS_PER_SEASON) / this.gamesPerClub - (this.b2b.get(t) ?? 0); }
  place(block: ScheduledGame[], nights: number[]): ScheduledGame[] {
    const cap = Math.ceil(block.length / nights.length);
    const load = nights.map(() => 0);
    const order = block.map((g, i) => ({ g, i, w: Math.max(Math.abs(this.owed(g.homeTri)), Math.abs(this.owed(g.awayTri))) })).sort((a, b) => b.w - a.w || a.i - b.i);
    const placed: ScheduledGame[] = [];
    for (const { g } of order) {
      let best = -1, bestCost = Infinity;
      nights.forEach((n, k) => {
        let cost = 0.4 * load[k] / cap + (load[k] >= cap + 1 ? 50 : 0); // a crowded night only to avoid three in a row
        for (const t of [g.homeTri, g.awayTri]) {
          if (n === this.finalNight - 1 && this.last.get(t) === n - 1) cost += 1000; // every club plays the final night: that would be three running
          if (this.last.get(t) !== n - 1) continue;
          if (this.before.get(t) === n - 2) cost += 1000; // three nights running: never
          cost += 0.5 - this.owed(t);
        }
        if (cost < bestCost) { bestCost = cost; best = k; }
      });
      load[best]++;
      placed.push({ ...g, day: nights[best] });
    }
    for (const g of placed) for (const t of [g.homeTri, g.awayTri]) {
      if (this.last.get(t) === g.day - 1) this.b2b.set(t, (this.b2b.get(t) ?? 0) + 1);
      this.before.set(t, this.last.get(t) ?? -9);
      this.last.set(t, g.day);
      this.played.set(t, (this.played.get(t) ?? 0) + 1);
    }
    return placed;
  }
}

function hash(s: string): number {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); }
  return h >>> 0;
}

function shuffle<T>(arr: T[], rng: Rng) {
  for (let i = arr.length - 1; i > 0; i--) {
    const j = rng.int(0, i);
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
}
