/**
 * Compact box scores. A full SimResult carries the whole event stream (too big
 * to keep for a season), so for your team's games we keep just what a box
 * score needs: per-player lines, goalie lines, team totals and the scoring
 * summary — as small number tuples that save cheaply.
 */
import type { SimResult, TeamBox, Strength } from "../sim/events.ts";
import type { Position } from "../types.ts";

/** [id, goals, assists, shots, +/-, toiSeconds] */
type SkTuple = [number, number, number, number, number, number];
/** [id, shotsAgainst, saves, goalsAgainst, toiSeconds, decision 0=W 1=L 2=OTL 3=none] */
type GkTuple = [number, number, number, number, number, number];
/** [period, secondsIntoPeriod, 0=home 1=away, scorer, assist1 (0 = none), assist2, 0=EV 1=PP 2=PK, 1=empty net (optional)] */
type GoalTuple = [number, number, 0 | 1, number, number, number, 0 | 1 | 2] | [number, number, 0 | 1, number, number, number, 0 | 1 | 2, 1];

export interface CompactTeamBox { t: string; g: number; s: number; pp: number; ppg: number; pim: number; sk: SkTuple[]; gk: GkTuple[] }
export interface CompactBox { h: CompactTeamBox; a: CompactTeamBox; end: "REG" | "OT" | "SO"; goals: GoalTuple[]; periods: [number, number][] }

const DEC = ["W", "L", "OTL"] as const;
const STR: Strength[] = ["EV", "PP", "PK"];

function compactTeam(b: TeamBox): CompactTeamBox {
  return {
    t: b.teamId, g: b.goals, s: b.shots, pp: b.powerPlays, ppg: b.powerPlayGoals, pim: b.pim,
    sk: b.skaters.map((s) => [s.id, s.goals, s.assists, s.shots, s.plusMinus, s.toiSeconds]),
    gk: b.goalies.map((g) => [g.id, g.shotsAgainst, g.saves, g.goalsAgainst, g.toiSeconds, g.decision ? DEC.indexOf(g.decision) : 3]),
  };
}

export function compactBox(res: SimResult): CompactBox {
  const goals: GoalTuple[] = [];
  for (const e of res.events) {
    if (e.type !== "goal") continue;
    const periodStart = (e.period - 1) * 1200; // (overtime periods: 5 or 10 minutes in the regular season and tournaments, 20 in the playoffs)
    const base: [number, number, 0 | 1, number, number, number, 0 | 1 | 2] = [e.period, Math.max(0, Math.round(e.clock - periodStart)), e.team === res.home.teamId ? 0 : 1, e.scorer, e.assists[0] ?? 0, e.assists[1] ?? 0, STR.indexOf(e.strength) as 0 | 1 | 2];
    goals.push(e.emptyNet ? [...base, 1] : base);
  }
  return { h: compactTeam(res.home), a: compactTeam(res.away), end: res.endedIn, goals, periods: res.periods.map((p) => [p.home, p.away]) };
}

export interface PlayerInfo { name: string; pos: Position }

/** Rebuild a TeamBox (for the BoxScore component) from a compact one. */
export function expandTeam(c: CompactTeamBox, info: (id: number) => PlayerInfo): TeamBox {
  return {
    teamId: c.t, goals: c.g, shots: c.s, hits: 0, blocks: 0, pim: c.pim, powerPlays: c.pp, powerPlayGoals: c.ppg, faceoffWins: 0,
    skaters: c.sk.map(([id, g, a, sh, pm, toi]) => ({ id, name: info(id).name, pos: info(id).pos, goals: g, assists: a, points: g + a, shots: sh, hits: 0, blocks: 0, pim: 0, plusMinus: pm, toiSeconds: toi })),
    goalies: c.gk.map(([id, sa, sv, ga, toi, d]) => ({ id, name: info(id).name, shotsAgainst: sa, saves: sv, goalsAgainst: ga, toiSeconds: toi, decision: d < 3 ? DEC[d] : null })),
  };
}

export const strengthLabel = (i: number) => STR[i] ?? "EV";
