/**
 * Generates an 82-game regular-season schedule for the 32 teams, weighted the
 * way the real NHL is: more games against division rivals, fewer across the
 * conference, fewest inter-conference.
 *
 * Per team:  7 division rivals × 4 = 28
 *            8 conference (non-div) × 3 = 24
 *           16 inter-conference, mostly ×2 with a few ×1 = 30
 *           ─────────────────────────────────────────────── 82
 *
 * Games are then packed into "days" so no team plays twice in a day — which is
 * what the UI steps through when you sim day by day.
 */
import type { LeagueTeam } from "../roster.ts";
import type { ScheduledGame } from "./types.ts";
import { Rng } from "../sim/rng.ts";

export function generateSchedule(teams: LeagueTeam[], seed = 7): ScheduledGame[] {
  const rng = new Rng(seed);
  const east = teams.filter((t) => t.conference === "Eastern");
  const west = teams.filter((t) => t.conference === "Western");
  const eastIdx = new Map(east.map((t, i) => [t.tri, i]));
  const westIdx = new Map(west.map((t, i) => [t.tri, i]));

  type Pair = { a: string; b: string; n: number };
  const pairs: Pair[] = [];

  for (let i = 0; i < teams.length; i++) {
    for (let j = i + 1; j < teams.length; j++) {
      const A = teams[i], B = teams[j];
      let n: number;
      if (A.conference === B.conference && A.division === B.division) n = 4;
      else if (A.conference === B.conference) n = 3;
      else {
        // inter-conference: 2 games, reduced to 1 for a regular 2-per-team subset.
        // Evaluate with a fixed east/west role so the rule is order-independent.
        const eastTeam = A.conference === "Eastern" ? A : B;
        const westTeam = A.conference === "Eastern" ? B : A;
        const e = eastIdx.get(eastTeam.tri)!;
        const w = westIdx.get(westTeam.tri)!;
        n = w === e || w === (e + 1) % 16 ? 1 : 2;
      }
      pairs.push({ a: A.tri, b: B.tri, n });
    }
  }

  // Expand pairs into games with balanced home/away.
  let gid = 0;
  const games: Omit<ScheduledGame, "day">[] = [];
  for (const { a, b, n } of pairs) {
    const extraHomeForA = (hash(a + b) & 1) === 0; // deterministic tiebreak for odd counts
    const aHome = Math.floor(n / 2) + (n % 2 && extraHomeForA ? 1 : 0);
    for (let k = 0; k < n; k++) {
      const homeIsA = k < aHome;
      games.push({ id: gid++, homeTri: homeIsA ? a : b, awayTri: homeIsA ? b : a });
    }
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
