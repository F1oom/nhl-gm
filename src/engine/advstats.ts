/**
 * Advanced stats from the season's 5-on-5 on-ice numbers: shot share (Corsi,
 * CF%), expected-goal share (xGF%), goal share, rates per 60 minutes, PDO,
 * a player's numbers relative to his club without him, goals above expected
 * for shooters and goals saved above expected for goalies.
 */
import { emptyOnIce, type OnIce } from "./sim/events.ts";
import type { SeasonPlayerStat, TeamAdv } from "./season/types.ts";

/** A share of for and against, in percent (NaN with nothing to share). */
export const share = (f: number, a: number) => (f + a > 0 ? (100 * f) / (f + a) : NaN);
export const cfPct = (o: OnIce) => share(o.cf, o.ca);
export const sfPct = (o: OnIce) => share(o.sf, o.sa);
export const xgfPct = (o: OnIce) => share(o.xgf, o.xga);
export const gfPct = (o: OnIce) => share(o.gf, o.ga);
/** Per 60 minutes of ice time (toi in seconds). */
export const per60 = (x: number, toi: number) => (toi > 0 ? (x * 3600) / toi : NaN);
/** Shooting % plus save % on the ice at 5-on-5, as 100-based (luck regresses to 100). */
export const pdo = (o: OnIce) => (o.sf > 0 && o.sa > 0 ? 100 * (o.gf / o.sf + 1 - o.ga / o.sa) : NaN);

/** The club's 5-on-5 numbers with this player on the bench. */
export function offIce(team: OnIce, on: OnIce): OnIce {
  const o = emptyOnIce();
  for (const k of Object.keys(o) as (keyof OnIce)[]) o[k] = Math.max(0, team[k] - on[k]);
  return o;
}
/** On-ice share minus the club's share without him: positive means the club does better with him out there. */
export function rel(pct: (o: OnIce) => number, team: OnIce | undefined, on: OnIce): number {
  if (!team) return NaN;
  const off = offIce(team, on);
  return off.toi > 0 ? pct(on) - pct(off) : NaN;
}

/** Goals scored above the expected goals of his own shots (empty-net goals left out of both). */
export const goalsAboveExpected = (s: SeasonPlayerStat) => (s.adv ? (s.adv.ig ?? s.g) - s.adv.ixg : NaN);
/** Goals saved above expected (positive is good). */
export const gsax = (s: SeasonPlayerStat) => (s.xga != null && s.shotsAgainst > 0 ? s.xga - s.ga : NaN);

/** 5-on-5 minutes per game. */
export const toiPerGame = (s: SeasonPlayerStat) => (s.adv && s.gp ? s.adv.toi / 60 / s.gp : NaN);

/** Enough 5-on-5 time for the shares to mean something. */
export const ADV_MIN_TOI = 100 * 60;

/**
 * Where a value ranks among the regulars at his position (forwards or
 * defencemen, 100+ minutes at 5-on-5): 0-100, higher is better.
 */
export function percentile(stats: SeasonPlayerStat[], s: SeasonPlayerStat, metric: (x: SeasonPlayerStat) => number): number {
  const isD = s.pos === "D";
  const vals = stats.filter((x) => x.pos !== "G" && (x.pos === "D") === isD && (x.adv?.toi ?? 0) >= ADV_MIN_TOI).map(metric).filter(Number.isFinite);
  const v = metric(s);
  if (!Number.isFinite(v) || vals.length < 5) return NaN;
  return Math.round((100 * vals.filter((x) => x < v).length) / vals.length);
}

/** A club's season, with its goals from the standings. */
export interface ClubAdvRow { tri: string; adv: TeamAdv; gf: number; ga: number }
