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
 * games most nights. The order of games never changes, only their dates.
 */
import { seasonCalendar, gameNights } from "./calendar.ts";
import type { LeagueTeam } from "../roster.ts";
import type { ScheduledGame } from "./types.ts";
import { Rng } from "../sim/rng.ts";

export const REGULAR_SEASON_GAMES = 84;

export function generateSchedule(teams: LeagueTeam[], seed = 7, year?: number): ScheduledGame[] {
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
  if (year != null && year >= 2027) return onCalendar(packBalanced(games as ScheduledGame[]), year);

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
  return year == null ? scheduled : onCalendar(scheduled, year);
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
function onCalendar(games: ScheduledGame[], year: number): ScheduledGame[] {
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
  blocks.forEach((block, b) => {
    const mine = nights.slice(at, at + spans[b]);
    at += spans[b];
    block.forEach((g, i) => out.push({ ...g, day: mine[Math.min(mine.length - 1, Math.floor((i * mine.length) / block.length))] }));
  });
  return out;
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
