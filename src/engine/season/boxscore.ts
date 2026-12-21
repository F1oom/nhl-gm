/**
 * Compact box scores. A full SimResult carries the whole event stream (too big
 * to keep for a season), so for your team's games we keep just what a box
 * score needs: per-player lines, goalie lines, team totals and the scoring
 * summary — as small number tuples that save cheaply.
 */
import { emptyOnIce, type SimResult, type TeamBox, type Strength, type PenaltyAt } from "../sim/events.ts";
import { SHOT_TYPES, type ShotType } from "../sim/shotLoc.ts";
import type { Position } from "../types.ts";

/** [id, goals, assists, shots, +/-, toiSeconds, hits, blocked shots] (hits and blocks: box scores saved since they were counted) */
type SkTuple = [number, number, number, number, number, number] | [number, number, number, number, number, number, number, number];
/** [id, shotsAgainst, saves, goalsAgainst, toiSeconds, decision 0=W 1=L 2=OTL 3=none] */
type GkTuple = [number, number, number, number, number, number];
/** [period, secondsIntoPeriod, 0=home 1=away, scorer, assist1 (0 = none), assist2, 0=EV 1=PP 2=PK, 1=empty net (optional)] */
/** A goal on the scoresheet: [period, secondsIntoPeriod, 0=home 1=away, scorer, assist, assist, strength (STR index), 1 = empty net / 2 = penalty shot / 3 = awarded]. */
type GoalTuple = [number, number, 0 | 1, number, number, number, 0 | 1 | 2] | [number, number, 0 | 1, number, number, number, 0 | 1 | 2, 1 | 2 | 3];

export interface CompactTeamBox {
  t: string; g: number; s: number; pp: number; ppg: number; pim: number; sk: SkTuple[]; gk: GkTuple[]; xg?: number;
  ht?: number; bk?: number; // hits and blocked shots
  c?: [number, number]; // 5-on-5 shot attempts for, against
  sp?: string; // every shot attempt, 8 characters each (see packShots)
}

/** One shot attempt on a shot map. */
export interface MapShot { x: number; y: number; type: ShotType; result: "goal" | "save" | "miss" | "block"; emptyNet: boolean; shooter: number; period: number; rebound?: boolean; rush?: boolean }
const RESULTS = ["goal", "save", "miss", "block"] as const;
const b36 = (n: number, w: number) => Math.max(0, Math.min(36 ** w - 1, Math.round(n))).toString(36).padStart(w, "0");
/**
 * A club's attempts as a string, 8 characters a shot: x + 100 and y + 43 (two
 * base-36 characters each), the kind of shot, the result (4 = into an empty
 * net; plus 5 for a rebound, 10 off the rush, as one base-36 character), the
 * shooter's place in the skater list and the period.
 */
function packShots(res: SimResult, side: "home" | "away", sk: SkTuple[]): string {
  const tri = res[side].teamId, index = new Map(sk.map((t, i) => [t[0], i]));
  let out = "";
  for (const e of res.events) {
    if ((e.type !== "shot" && e.type !== "goal") || e.team !== tri || e.x == null || !e.shotType || e.period > 9) continue;
    const id = e.type === "goal" ? e.scorer : e.shooter, at = index.get(id);
    if (at == null || at > 35) continue;
    const r = (e.type === "goal" ? (e.emptyNet ? 4 : 0) : RESULTS.indexOf(e.result)) + (e.rebound ? 5 : 0) + (e.rush ? 10 : 0);
    out += b36(e.x + 100, 2) + b36((e.y ?? 0) + 43, 2) + SHOT_TYPES.indexOf(e.shotType) + r.toString(36) + at.toString(36) + e.period;
  }
  return out;
}
/** A game's attempts for one club, straight from its events (a game just played or watched). */
export function eventShots(res: SimResult, tri: string): MapShot[] {
  const out: MapShot[] = [];
  for (const e of res.events) {
    if ((e.type !== "shot" && e.type !== "goal") || e.team !== tri || e.x == null || !e.shotType) continue;
    out.push({ x: e.x, y: e.y ?? 0, type: e.shotType, result: e.type === "goal" ? "goal" : e.result, emptyNet: e.type === "goal" && !!e.emptyNet, shooter: e.type === "goal" ? e.scorer : e.shooter, period: e.period, ...(e.rebound ? { rebound: true } : {}), ...(e.rush ? { rush: true } : {}) });
  }
  return out;
}

/** A saved box score's shot map. */
export function unpackShots(c: CompactTeamBox): MapShot[] {
  const out: MapShot[] = [];
  for (let i = 0; c.sp && i + 8 <= c.sp.length; i += 8) {
    const s = c.sp.slice(i, i + 8), v = parseInt(s[5], 36), r = v % 5;
    out.push({
      x: parseInt(s.slice(0, 2), 36) - 100, y: parseInt(s.slice(2, 4), 36) - 43, type: SHOT_TYPES[Number(s[4])] ?? "wrist",
      result: r === 4 ? "goal" : RESULTS[r] ?? "save", emptyNet: r === 4, shooter: c.sk[parseInt(s[6], 36)]?.[0] ?? 0, period: Number(s[7]) || 1,
      ...(Math.floor(v / 5) % 2 ? { rebound: true } : {}), ...(Math.floor(v / 10) % 2 ? { rush: true } : {}),
    });
  }
  return out;
}
/**
 * A penalty on the scoresheet: [period, secondsIntoPeriod, 0=home 1=away, offender, minutes, infraction (PEN_NAMES index),
 * kind (PEN_KINDS index), the other player (the fighter he fought, or who drew it; 0 = none), 1 = matching minors / 2 = won the fight].
 */
export type PenTuple = [number, number, 0 | 1, number, number, number, number, number, 0 | 1 | 2];
/** Infractions by index in saved box scores (append only: saved games keep their numbers). */
export const PEN_NAMES = ["Tripping", "Hooking", "Slashing", "Holding", "Interference", "High-sticking", "Roughing", "Cross-checking", "Delay of game", "Holding the stick",
  "Too many men on the ice", "Boarding", "Unsportsmanlike conduct", "Elbowing", "Charging", "Illegal check to the head", "Goaltender interference", "Fighting", "Misconduct", "Instigating",
  "Delay of game (unsuccessful challenge)"];
const FAILED_CHALLENGE = PEN_NAMES.indexOf("Delay of game (unsuccessful challenge)");
export const PEN_KINDS = ["", "double", "major", "fight", "instigator", "misconduct", "bench", "ps", "awarded"] as const;
export interface CompactBox { h: CompactTeamBox; a: CompactTeamBox; end: "REG" | "OT" | "SO"; goals: GoalTuple[]; periods: [number, number][]; pens?: PenTuple[] }

/** A saved box score's penalties as events (what the play-by-play and the scoresheet read). */
export function unpackPens(box: CompactBox): ({ team: string; period: number; sec: number; offender: number; minutes: number; infraction: string } & PenaltyAt)[] {
  return (box.pens ?? []).map(([period, sec, side, offender, minutes, saved, kind, other, off]) => {
    const k = (PEN_KINDS[kind] || undefined) as PenaltyAt["kind"];
    // a failed challenge used to be missing from the names and was saved as the first, Tripping; no trip is a bench minor,
    // so those games' box scores still read right (beta review B-71)
    const inf = k === "bench" && saved === 0 ? FAILED_CHALLENGE : saved;
    return {
      team: side === 0 ? box.h.t : box.a.t, period, sec, offender, minutes, infraction: PEN_NAMES[inf] ?? "Penalty",
      ...(k ? { kind: k } : {}), ...(other ? (k === "fight" ? { with: other } : { drawnBy: other }) : {}), ...(off === 1 ? { offsetting: true as const } : off === 2 ? { won: true as const } : {}),
    };
  });
}

const DEC = ["W", "L", "OTL"] as const;
const STR: Strength[] = ["EV", "PP", "PK"];

function compactTeam(b: TeamBox): CompactTeamBox {
  return {
    t: b.teamId, g: b.goals, s: b.shots, pp: b.powerPlays, ppg: b.powerPlayGoals, pim: b.pim,
    sk: b.skaters.map((s) => [s.id, s.goals, s.assists, s.shots, s.plusMinus, s.toiSeconds, s.hits, s.blocks]),
    ht: b.hits, bk: b.blocks,
    gk: b.goalies.map((g) => [g.id, g.shotsAgainst, g.saves, g.goalsAgainst, g.toiSeconds, g.decision ? DEC.indexOf(g.decision) : 3]),
    ...(b.xg != null ? { xg: Math.round(b.xg * 100) / 100 } : {}),
    ...(b.adv ? { c: [b.adv.cf, b.adv.ca] as [number, number] } : {}),
  };
}

export function compactBox(res: SimResult): CompactBox {
  const goals: GoalTuple[] = [];
  for (const e of res.events) {
    if (e.type !== "goal") continue;
    const periodStart = (e.period - 1) * 1200; // (overtime periods: 5 or 10 minutes in the regular season and tournaments, 20 in the playoffs)
    const base: [number, number, 0 | 1, number, number, number, 0 | 1 | 2] = [e.period, Math.max(0, Math.round(e.clock - periodStart)), e.team === res.home.teamId ? 0 : 1, e.scorer, e.assists[0] ?? 0, e.assists[1] ?? 0, STR.indexOf(e.strength) as 0 | 1 | 2];
    goals.push(e.awarded ? [...base, 3] : e.penaltyShot ? [...base, 2] : e.emptyNet ? [...base, 1] : base);
  }
  const pens: PenTuple[] = [];
  for (const e of res.events) {
    if (e.type !== "penalty") continue;
    const periodStart = (e.period - 1) * 1200;
    const inf = PEN_NAMES.indexOf(e.infraction); // (-1 if it's ever missing: it reads "Penalty", not another infraction)
    const other = e.kind === "fight" ? e.with ?? 0 : e.drawnBy ?? 0;
    pens.push([e.period, Math.max(0, Math.round(e.clock - periodStart)), e.team === res.home.teamId ? 0 : 1, e.offender, e.minutes, inf, Math.max(0, PEN_KINDS.indexOf(e.kind ?? "")), other, e.offsetting ? 1 : e.won ? 2 : 0]);
  }
  const h = compactTeam(res.home), a = compactTeam(res.away);
  const hs = packShots(res, "home", h.sk), as = packShots(res, "away", a.sk);
  if (hs) h.sp = hs;
  if (as) a.sp = as;
  return { h, a, end: res.endedIn, goals, periods: res.periods.map((p) => [p.home, p.away]), ...(pens.length ? { pens } : {}) };
}

export interface PlayerInfo { name: string; pos: Position }

/** Rebuild a TeamBox (for the BoxScore component) from a compact one. */
export function expandTeam(c: CompactTeamBox, info: (id: number) => PlayerInfo, pens?: PenTuple[]): TeamBox {
  // each skater's penalty minutes, from the penalties (a major and a game misconduct is 15; bench minors and penalty shots are on no one)
  const pim = new Map<number, number>();
  for (const [, , , off, min, , kind] of pens ?? []) { const k = PEN_KINDS[kind]; if (k === "bench" || k === "ps" || k === "awarded") continue; pim.set(off, (pim.get(off) ?? 0) + (k === "major" ? 15 : min)); }
  return {
    teamId: c.t, goals: c.g, shots: c.s, hits: c.ht ?? 0, blocks: c.bk ?? 0, pim: c.pim, powerPlays: c.pp, powerPlayGoals: c.ppg, faceoffWins: 0,
    skaters: c.sk.map(([id, g, a, sh, pm, toi, ht, bk]) => ({ id, name: info(id).name, pos: info(id).pos, goals: g, assists: a, points: g + a, shots: sh, hits: ht ?? 0, blocks: bk ?? 0, pim: pim.get(id) ?? 0, plusMinus: pm, toiSeconds: toi })),
    goalies: c.gk.map(([id, sa, sv, ga, toi, d]) => ({ id, name: info(id).name, shotsAgainst: sa, saves: sv, goalsAgainst: ga, toiSeconds: toi, decision: d < 3 ? DEC[d] : null })),
    ...(c.xg != null ? { xg: c.xg } : {}),
    ...(c.c ? { adv: { ...emptyOnIce(), cf: c.c[0], ca: c.c[1] } } : {}),
  };
}

export const strengthLabel = (i: number) => STR[i] ?? "EV";
