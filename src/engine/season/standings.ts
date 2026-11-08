/** Standings bookkeeping and NHL-style playoff seeding. */
import type { TeamId } from "../types.ts";
import type { LeagueTeam } from "../roster.ts";
import type { TeamRecord, GameResult } from "./types.ts";

export function createRecords(teams: LeagueTeam[]): Record<TeamId, TeamRecord> {
  const rec: Record<TeamId, TeamRecord> = {};
  for (const t of teams) rec[t.tri] = { tri: t.tri, gp: 0, w: 0, l: 0, otl: 0, pts: 0, gf: 0, ga: 0, streak: 0 };
  return rec;
}

export function applyResult(rec: Record<TeamId, TeamRecord>, homeTri: TeamId, awayTri: TeamId, r: GameResult) {
  const h = rec[homeTri], a = rec[awayTri];
  h.gp++; a.gp++;
  h.gf += r.homeGoals; h.ga += r.awayGoals;
  a.gf += r.awayGoals; a.ga += r.homeGoals;
  const homeWon = r.winner === homeTri;
  const loserGotPoint = r.endedIn !== "REG";
  const win = (t: TeamRecord) => { t.w++; t.pts += 2; t.streak = t.streak >= 0 ? t.streak + 1 : 1; };
  const loss = (t: TeamRecord) => {
    if (loserGotPoint) { t.otl++; t.pts += 1; } else t.l++;
    t.streak = t.streak <= 0 ? t.streak - 1 : -1;
  };
  if (homeWon) { win(h); loss(a); } else { win(a); loss(h); }
}

/** Standings comparator: points, then wins, then goal differential. */
export function compareRecords(a: TeamRecord, b: TeamRecord): number {
  return b.pts - a.pts || b.w - a.w || b.gf - b.ga - (a.gf - a.ga) || b.gf - a.gf;
}

export function rank(tris: TeamId[], rec: Record<TeamId, TeamRecord>): TeamId[] {
  return [...tris].sort((x, y) => compareRecords(rec[x], rec[y]));
}

export interface SeedMatchup { high: TeamId; low: TeamId; label: string }

/**
 * Build a conference's 8-team round-1 field, in NHL bracket order:
 *   A1 v WC2 · A2 v A3 · B1 v WC1 · B2 v B3
 * where A is the stronger division winner.
 */
export function conferenceField(teams: LeagueTeam[], rec: Record<TeamId, TeamRecord>, conference: string): SeedMatchup[] {
  const conf = teams.filter((t) => t.conference === conference);
  const divisions = [...new Set(conf.map((t) => t.division))];
  const top3: Record<string, TeamId[]> = {};
  for (const d of divisions) {
    top3[d] = rank(conf.filter((t) => t.division === d).map((t) => t.tri), rec).slice(0, 3);
  }
  // wild cards: everyone not in a division top-3, best two by record
  const inTop3 = new Set(Object.values(top3).flat());
  const wild = rank(conf.map((t) => t.tri).filter((tri) => !inTop3.has(tri)), rec).slice(0, 2);

  // rank the two division winners
  const [winA, winB] = rank([top3[divisions[0]][0], top3[divisions[1]][0]], rec);
  const divOf = (tri: TeamId) => teams.find((t) => t.tri === tri)!.division;
  const aDiv = top3[divOf(winA)], bDiv = top3[divOf(winB)];

  return [
    { high: winA, low: wild[1], label: "A1 v WC2" },
    { high: aDiv[1], low: aDiv[2], label: "A2 v A3" },
    { high: winB, low: wild[0], label: "B1 v WC1" },
    { high: bDiv[1], low: bDiv[2], label: "B2 v B3" },
  ];
}
