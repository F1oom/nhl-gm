/**
 * AI coaching: each AI club picks tactics that suit its roster instead of
 * running the defaults.
 *
 *  - Deployment: a top-heavy lineup rides its stars; a deep one rolls four lines.
 *  - Style: strong clubs open the game up (more events favour the better team);
 *    underdogs slow it down.
 *  - Goalie workload: a big gap between starter and backup means a heavy load
 *    (unless the starter lacks stamina); near-equal tandems split the net.
 *  - Forecheck: a disciplined, high-stamina group hunts the puck; an
 *    undisciplined one sits back.
 */
import type { LeaguePlayer } from "./roster.ts";
import { DEFAULT_TACTICS, type Tactics } from "./tactics.ts";

const avg = (xs: number[]) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : 0);

/** Overall team strength used to rank clubs: top-12 F, top-6 D, starting G. */
export function teamStrength(nhl: LeaguePlayer[]): number {
  const by = (f: (p: LeaguePlayer) => boolean, n: number) => nhl.filter(f).sort((a, b) => b.overall - a.overall).slice(0, n).map((p) => p.overall);
  const F = by((p) => p.pos !== "D" && p.pos !== "G", 12);
  const D = by((p) => p.pos === "D", 6);
  const G = by((p) => p.pos === "G", 1);
  return avg(F) * 0.5 + avg(D) * 0.3 + (G[0] ?? 60) * 0.2;
}

/** How top-heavy a forward group is: top-6 average minus bottom-6 average. */
export function depthGap(nhl: LeaguePlayer[]): number {
  const fwds = nhl.filter((p) => p.pos !== "D" && p.pos !== "G").sort((a, b) => b.overall - a.overall);
  return avg(fwds.slice(0, 6).map((p) => p.overall)) - avg(fwds.slice(6, 12).map((p) => p.overall));
}

/** Discipline + stamina of the skaters: who can sustain a hard forecheck without taking penalties. */
export function forecheckFitness(nhl: LeaguePlayer[]): number {
  const sk = nhl.filter((p) => p.skater);
  return avg(sk.map((p) => p.skater!.discipline + p.skater!.stamina));
}

/**
 * Tactics for an AI club. `nhl` is its NHL roster (minor-leaguers excluded).
 * Ranks are league-relative, 0 = most … 1 = least: `strengthRank` (overall
 * quality), `depthRank` (most top-heavy first), `fitnessRank` (best suited to forecheck first).
 */
export function aiTactics(nhl: LeaguePlayer[], strengthRank: number, depthRank = 0.5, fitnessRank = 0.5): Tactics {
  const leagueRank = strengthRank;
  const deployment = depthRank <= 0.33 ? "ride" : depthRank >= 0.67 ? "roll" : "balanced";

  const style = leagueRank <= 0.25 ? "offensive" : leagueRank >= 0.75 ? "defensive" : "balanced";

  const goalies = nhl.filter((p) => p.pos === "G").sort((a, b) => b.overall - a.overall);
  const [g1, g2] = goalies;
  const gap = g1 && g2 ? g1.overall - g2.overall : 99;
  const g1Stamina = g1?.goalie?.stamina ?? 75;
  const goalieWorkload = gap >= 8 && g1Stamina >= 75 ? "heavy" : gap <= 3 ? "split" : "normal";

  const forecheck = fitnessRank <= 0.25 ? "aggressive" : fitnessRank >= 0.75 ? "passive" : "normal";

  // underdogs gamble with the net empty; everyone else pulls on a normal schedule
  const goaliePull = leagueRank >= 0.75 ? "aggressive" : "normal";

  return { ...DEFAULT_TACTICS, deployment, style, goalieWorkload, forecheck, adaptive: true, goaliePull };
}

/** Tactics for every AI club in the league (your team is left out — those are yours to set). */
export function aiTacticsMap(players: LeaguePlayer[], minors: ReadonlySet<number>, userTri: string | null): Record<string, Tactics> {
  const nhlByTeam = new Map<string, LeaguePlayer[]>();
  for (const p of players) {
    if (!p.team || p.team === "FA" || minors.has(p.id)) continue;
    let arr = nhlByTeam.get(p.team);
    if (!arr) nhlByTeam.set(p.team, (arr = []));
    arr.push(p);
  }
  const teams = [...nhlByTeam.entries()].map(([tri, nhl]) => ({ tri, nhl, s: teamStrength(nhl), gap: depthGap(nhl), fit: forecheckFitness(nhl) }));
  const rankOf = (key: "s" | "gap" | "fit") => {
    const order = [...teams].sort((a, b) => b[key] - a[key]).map((t) => t.tri);
    return (tri: string) => (order.length > 1 ? order.indexOf(tri) / (order.length - 1) : 0.5);
  };
  const byStrength = rankOf("s"), byGap = rankOf("gap"), byFit = rankOf("fit");
  const out: Record<string, Tactics> = {};
  for (const t of teams) {
    if (t.tri === userTri) continue;
    out[t.tri] = aiTactics(t.nhl, byStrength(t.tri), byGap(t.tri), byFit(t.tri));
  }
  return out;
}
