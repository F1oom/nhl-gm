/**
 * The AHL season in progress, run alongside the NHL's: each affiliate's roster
 * is its club's minor-leaguers (as they stand, call-ups and send-downs
 * included), its prospects playing in the AHL and depth players on AHL deals.
 * Every sim of the NHL plays the AHL up to the same day; the Calder Cup runs
 * during the NHL playoffs. Saved on its own, apart from the GM save.
 */
import { useGm } from "./store.ts";
import { AHL_LIFT, AHL_GOALIE_LIFT } from "../engine/arcs.ts"; // rating lift for the AHL game sim (calibrated: AHL scoring and save percentages)
import { allPlayers } from "./league.ts";
import { minorsSet } from "../engine/minors.ts";
import { buildSimTeam, type LeaguePlayer } from "../engine/roster.ts";
import { simulateGame, PLAYOFF_OT, type SimTeam } from "../engine/sim/engine.ts";
import type { TeamBox } from "../engine/sim/events.ts";
import { currentDay, type Season } from "../engine/season/season.ts";
import { fmtDay } from "../engine/season/calendar.ts";
import { prospectToPlayer } from "../engine/pipeline.ts";
import { saveStorage } from "./saveStore.ts";
import {
  AHL_CLUBS, AHL_NEED, ahlSchedule, applyAhlResult, createCalderCup, advanceCalderCup, recordSeriesResult, seriesHost, depthPlayers, liftForAhl, ahlTeam,
  type AhlGame, type AhlRecord, type CalderCup,
} from "../engine/ahl.ts";

export const AHL_SAVE_KEY = "nhl-gm-ahl-v1";

export interface AhlStat { club: string; pos: string; gp: number; g: number; a: number; p: number; pm: number; pim: number; sh: number; w: number; l: number; otl: number; sa: number; sv: number; ga: number; so: number }
export interface AhlSeason {
  epoch: number; year: number; seed: number;
  games: AhlGame[];
  next: number; // index of the next regular-season game
  records: Record<string, AhlRecord>;
  stats: Record<number, AhlStat>;
  recent: Record<number, number[]>; // points (skaters) or goals against (goalies) in the last ten games
  names: Record<number, string>; // everyone who's played (depth players aren't in the league's player list)
  cup?: CalderCup;
  nights: number; // Calder Cup nights played
  closed?: boolean; // regular-season results handed to the GM save
}

let current: AhlSeason | null = null;

function regularDays(nhl: Season): number[] { return [...new Set(nhl.schedule.map((g) => g.day))].sort((a, b) => a - b); }
const weekendOf = (year: number) => (day: number) => /^(Fri|Sat|Sun)/.test(fmtDay(year, day, true));

function fresh(epoch: number, nhl: Season): AhlSeason {
  const seed = (nhl.seed * 31 + 7) >>> 0;
  return { epoch, year: nhl.year, seed, games: ahlSchedule(seed, regularDays(nhl), weekendOf(nhl.year)), next: 0, records: {}, stats: {}, recent: {}, names: {}, nights: 0 };
}

function load(epoch: number, nhl: Season): AhlSeason | null {
  try {
    const raw = saveStorage.getItem(AHL_SAVE_KEY);
    if (!raw) return null;
    const d = JSON.parse(raw) as Omit<AhlSeason, "games"> & { results: (0 | [number, number, number])[] };
    if (d.epoch !== epoch || d.year !== nhl.year) return null;
    const base = fresh(epoch, nhl);
    if (base.seed !== d.seed || d.results.length !== base.games.length) return null;
    const ENDED = ["REG", "OT", "SO"] as const;
    base.games.forEach((g, i) => { const r = d.results[i]; if (r) g.result = { homeGoals: r[0], awayGoals: r[1], winner: r[0] > r[1] ? g.home : g.away, endedIn: ENDED[r[2]] }; });
    return { ...base, next: d.next, records: d.records, stats: d.stats, recent: d.recent, names: d.names ?? {}, cup: d.cup, nights: d.nights, closed: d.closed };
  } catch { return null; }
}

function save(s: AhlSeason) {
  const ENDED = ["REG", "OT", "SO"];
  const { games, ...rest } = s;
  const data = { ...rest, results: games.map((g) => (g.result ? [g.result.homeGoals, g.result.awayGoals, ENDED.indexOf(g.result.endedIn)] : 0)) };
  try { saveStorage.setItem(AHL_SAVE_KEY, JSON.stringify(data)); } catch { /* storage full: keep playing */ }
}

/** The AHL season that goes with this NHL season. */
export function getAhl(nhl: Season): AhlSeason {
  const epoch = useGm.getState().seasonEpoch;
  if (!current || current.epoch !== epoch || current.year !== nhl.year) current = load(epoch, nhl) ?? fresh(epoch, nhl);
  return current;
}
export const peekAhl = () => current;

/** Every affiliate's roster right now: minor-leaguers, prospects in the AHL, depth on AHL deals. */
export function ahlRosters(year: number): Record<string, LeaguePlayer[]> {
  const gm = useGm.getState();
  const players = allPlayers(gm);
  const minors = minorsSet(players, gm.assignments, gm.teamTri);
  const byNhl: Record<string, LeaguePlayer[]> = {};
  for (const p of players) if (p.team && p.team !== "FA" && minors.has(p.id)) (byNhl[p.team] ??= []).push(p);
  for (const pr of Object.values(gm.pipeline?.players ?? {})) {
    if (pr.status === "unsigned" && (pr.league === "AHL" || pr.aboard)) (byNhl[pr.team] ??= []).push(prospectToPlayer(pr, year));
  }
  const out: Record<string, LeaguePlayer[]> = {};
  for (const c of AHL_CLUBS) {
    const own = byNhl[c.nhl] ?? [];
    const count = (f: (p: LeaguePlayer) => boolean) => own.filter(f).length;
    const gap = { F: Math.max(0, AHL_NEED.F - count((p) => p.pos !== "D" && p.pos !== "G")), D: Math.max(0, AHL_NEED.D - count((p) => p.pos === "D")), G: Math.max(0, AHL_NEED.G - count((p) => p.pos === "G")) };
    out[c.id] = [...own, ...depthPlayers(c.id, year, gap)];
  }
  return out;
}

function simTeams(year: number, s: AhlSeason): Map<string, SimTeam> {
  const rosters = ahlRosters(year);
  const teams = new Map<string, SimTeam>();
  for (const c of AHL_CLUBS) {
    const lifted = rosters[c.id].map((p) => liftForAhl(p, AHL_LIFT, c.id, AHL_GOALIE_LIFT));
    for (const p of rosters[c.id]) s.names[p.id] = p.name;
    teams.set(c.id, buildSimTeam(lifted, ahlTeam(c)));
  }
  return teams;
}

function credit(s: AhlSeason, box: TeamBox, club: string, nameOf: (id: number) => string) {
  for (const sk of box.skaters) {
    if (sk.toiSeconds <= 0) continue;
    const st = s.stats[sk.id] ??= { club, pos: sk.pos, gp: 0, g: 0, a: 0, p: 0, pm: 0, pim: 0, sh: 0, w: 0, l: 0, otl: 0, sa: 0, sv: 0, ga: 0, so: 0 };
    st.club = club; st.gp++; st.g += sk.goals; st.a += sk.assists; st.p += sk.points; st.pm += sk.plusMinus; st.pim += sk.pim; st.sh += sk.shots;
    s.recent[sk.id] = [...(s.recent[sk.id] ?? []), sk.points].slice(-10);
    s.names[sk.id] ??= nameOf(sk.id);
  }
  for (const g of box.goalies) {
    if (g.toiSeconds <= 0) continue;
    const st = s.stats[g.id] ??= { club, pos: "G", gp: 0, g: 0, a: 0, p: 0, pm: 0, pim: 0, sh: 0, w: 0, l: 0, otl: 0, sa: 0, sv: 0, ga: 0, so: 0 };
    st.club = club; st.gp++; st.sa += g.shotsAgainst; st.sv += g.saves; st.ga += g.goalsAgainst;
    if (g.decision === "W") { st.w++; if (g.goalsAgainst === 0) st.so++; } else if (g.decision === "L") st.l++; else if (g.decision === "OTL") st.otl++;
    s.recent[g.id] = [...(s.recent[g.id] ?? []), g.goalsAgainst].slice(-10);
  }
}

/** NHL playoff nights so far: in each round, as many nights as its longest series has gone. */
function nhlNights(nhl: Season): number {
  return (nhl.playoffs?.rounds ?? []).reduce((n, r) => n + Math.max(0, ...r.map((s) => s.games.length)), 0);
}

export interface AhlEvents { regularDone: boolean; champion?: string }

/** Play the AHL up to where the NHL is: games before today, or the Calder Cup alongside the NHL playoffs. */
export function catchUpAhl(nhl: Season): AhlEvents {
  const s = getAhl(nhl);
  const out: AhlEvents = { regularDone: false };
  const upTo = nhl.phase === "regular" ? currentDay(nhl) : Infinity;
  if (s.next >= s.games.length && (s.cup?.champion || (nhl.phase === "regular"))) return out;
  let teams: Map<string, SimTeam> | null = null;
  const nameOf = (id: number) => s.names[id] ?? `#${id}`;
  while (s.next < s.games.length && s.games[s.next].day < upTo) {
    teams ??= simTeams(s.year, s);
    const g = s.games[s.next];
    const res = simulateGame(teams.get(g.home)!, teams.get(g.away)!, (s.seed * 2654435761 + g.id * 40503) >>> 0);
    g.result = { homeGoals: res.final.home, awayGoals: res.final.away, winner: res.winner, endedIn: res.endedIn };
    applyAhlResult(s.records, g.home, g.away, g.result);
    credit(s, res.home, g.home, nameOf); credit(s, res.away, g.away, nameOf);
    s.next++;
  }
  if (s.next >= s.games.length && !s.cup && nhl.phase !== "regular") { s.cup = createCalderCup(s.records); out.regularDone = true; }
  if (s.cup && !s.cup.champion) {
    const target = nhl.phase === "complete" ? Infinity : nhlNights(nhl);
    while (!s.cup.champion && s.nights < target) {
      teams ??= simTeams(s.year, s);
      const round = s.cup.rounds[s.cup.round];
      round.forEach((sr, i) => {
        if (sr.winner) return;
        const n = sr.games.length;
        const home = seriesHost(sr, n), away = home === sr.high ? sr.low : sr.high;
        const res = simulateGame(teams!.get(home)!, teams!.get(away)!, (s.seed * 7919 + s.cup!.round * 100003 + i * 1009 + n * 17) >>> 0, undefined, 1, PLAYOFF_OT);
        recordSeriesResult(sr, { homeGoals: res.final.home, awayGoals: res.final.away, winner: res.winner, endedIn: res.endedIn });
      });
      s.nights++;
      advanceCalderCup(s.cup, s.records);
      if (s.cup.champion) out.champion = s.cup.champion;
    }
  }
  save(s);
  return out;
}

/** A player's AHL line this season, if he's played. */
export function ahlLine(id: number): AhlStat | null { return current?.stats[id] ?? null; }
/** Points (skaters) in his last ten AHL games, or goals against (goalies). */
export function ahlForm(id: number): number[] { return current?.recent[id] ?? []; }
