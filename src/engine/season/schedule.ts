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
 * Games are then packed into "days" so no team plays twice in a day — which is
 * what the UI steps through when you sim day by day.
 */
import type { LeagueTeam } from "../roster.ts";
import type { ScheduledGame } from "./types.ts";
import { Rng } from "../sim/rng.ts";

export const REGULAR_SEASON_GAMES = 84;

export function generateSchedule(teams: LeagueTeam[], seed = 7): ScheduledGame[] {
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

  // Shuffle then greedily assign to days so no team plays twice per day.
  shuffle(games, rng);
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
  return scheduled;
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
