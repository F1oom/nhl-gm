/**
 * What the pre-game show says, and when (the skating is engine/choreo/pregame.ts, by the same times; Broadcast.tsx draws
 * it): the matchup, the visitors' starting lineup, each of the home side's starters as he's introduced, the anthem
 * (anthems.ts), and the matchup to watch. In a game that counts it goes by the season so far; in one that doesn't (or on opening night) by their ratings.
 */
import { create } from "zustand";
import type { GameEvent } from "../engine/sim/events.ts";
import type { LeaguePlayer } from "../engine/roster.ts";
import { PREGAME, introAt, introOrder, startersOf, type PregameTimes, type Starters } from "../engine/choreo/pregame.ts";
import type { SeasonSoFar } from "./tvGraphics.ts";
import { SCORES, type Nation, type Tonight } from "./anthems.ts";
import { saveStorage } from "./saveStore.ts";

export type ShowWhen = "every" | "big" | "off";
const KEY = "nhl-gm-pregame";
const saved = (): ShowWhen => { try { const v = saveStorage.getItem(KEY); return v === "big" || v === "off" ? v : "every"; } catch { return "every"; } };
/** Which games get a pre-game show (remembered in this browser). */
export const usePregame = create<{ when: ShowWhen; set: (when: ShowWhen) => void }>((set) => ({
  when: saved(),
  set: (when) => { set({ when }); try { saveStorage.setItem(KEY, when); } catch { /* not saved: fine */ } },
}));
/** Whether this one does: a big night is the playoffs, or a game with a venue of its own (outdoors, or abroad). */
export const showsBefore = (when: ShowWhen, season?: Pick<SeasonSoFar, "playoffs" | "venue">) => when === "every" || (when === "big" && !!(season?.playoffs || season?.venue));

export interface Intro { id: number; tri: string; name: string; number: number | null; at: string /* "Left wing" */; title: string; line: string; stat?: number; statLabel?: string }
export interface WatchSide { id: number; tri: string; name: string; number: number | null; at: string }
export interface Watch { away: WatchSide; home: WatchSide; why: string; rows: { label: string; away: number; home: number }[] }
export interface PregameShow { home: Intro[]; away: Intro[] /* both in the order they're introduced */; watch: Watch | null; anthem: Tonight | null; times: PregameTimes }

export type PregameGraphic = { kind: "matchup" } | { kind: "lineup"; tri: string; men: Intro[] } | { kind: "intro"; man: Intro } | { kind: "anthem"; nation: Nation; title: string; of: string } | { kind: "watch"; watch: Watch };

const SPOTS = ["Left wing", "Centre", "Right wing", "Left defence", "Right defence"];
const plural = (n: number, one: string) => `${n} ${n === 1 ? one : `${one}s`}`;
type Find = (id: number) => Pick<LeaguePlayer, "id" | "name" | "team" | "jersey" | "overall" | "skater" | "letter"> | undefined;

/** Tonight's show, once both lineups are in (null: they aren't, or this isn't a game between two clubs). */
export function pregameShow(events: readonly GameEvent[], home: string, away: string, season: SeasonSoFar | undefined, find: Find, anthem: Tonight | null = null, times: PregameTimes = PREGAME): PregameShow | null {
  const h = startersOf(events, home as never), a = startersOf(events, away as never);
  if (!h || !a) return null;
  const pts = (id: number) => { const l = season?.players[id]; return l ? l.g + l.a : 0; };
  const spot = (s: Starters, id: number) => (id === s.goalie ? "Goalie" : SPOTS[s.skaters.indexOf(id)] ?? "Forward");
  const intro = (s: Starters, tri: string) => (id: number): Intro => {
    const p = find(id), at = spot(s, id), l = season?.players[id], goalie = id === s.goalie, rec = season?.goalies[id];
    const captain = season?.captains ? season.captains[tri] === id : p?.letter === "C";
    const title = goalie ? "Starting in goal" : `${captain ? "Captain, " : ""}${captain ? at.toLowerCase() : at}`;
    const base = { id, tri, name: p?.name ?? `#${id}`, number: p?.jersey ?? null, at, title };
    const when = season?.playoffs ? "in the playoffs" : "this season";
    if (goalie) return rec ? { ...base, line: `${rec} ${when}` } : { ...base, line: season ? `First start ${when}` : "", ...rated(p) };
    if (l && pts(id) > 0) return { ...base, line: `${plural(l.g, "goal")}, ${plural(l.a, "assist")} ${when}`, stat: pts(id), statLabel: pts(id) === 1 ? "point" : "points" };
    return { ...base, line: season && (l || Object.keys(season.records).length) ? `Looking for a first point ${when}` : "", ...rated(p) };
  };
  return { home: introOrder(h).map(intro(h, home)), away: introOrder(a).map(intro(a, away)), watch: watchOf(h, a, home, away, season, find, pts, spot), anthem, times };
}
const rated = (p: ReturnType<Find>) => (p ? { stat: p.overall, statLabel: "overall" } : {});

/** The matchup to watch: the best man each side has starting, by the points they've put up, or by their ratings before there are any. */
function watchOf(h: Starters, a: Starters, home: string, away: string, season: SeasonSoFar | undefined, find: Find, pts: (id: number) => number, spot: (s: Starters, id: number) => string): Watch | null {
  const ovr = (id: number) => find(id)?.overall ?? 0;
  const top = (s: Starters) => Math.max(...s.skaters.map(pts));
  const counted = top(h) >= 5 && top(a) >= 5; // (a game or two in, points say little yet)
  const best = (s: Starters) => [...s.skaters].sort((x, y) => (counted ? pts(y) - pts(x) : 0) || ovr(y) - ovr(x) || x - y)[0];
  const [H, A] = [best(h), best(a)], ph = find(H), pa = find(A);
  if (!ph || !pa) return null;
  const side = (p: NonNullable<ReturnType<Find>>, s: Starters, tri: string): WatchSide => ({ id: p.id, tri, name: p.name, number: p.jersey ?? null, at: spot(s, p.id) });
  const lh = season?.players[H], la = season?.players[A];
  const rows = counted && lh && la
    ? [{ label: "Goals", away: la.g, home: lh.g }, { label: "Assists", away: la.a, home: lh.a }, { label: "Points", away: pts(A), home: pts(H) }]
    : [{ label: "Overall", away: pa.overall, home: ph.overall }, ...(pa.skater && ph.skater ? [{ label: "Shooting", away: pa.skater.shooting, home: ph.skater.shooting }, { label: "Passing", away: pa.skater.passing, home: ph.skater.passing }] : [])];
  // (the club's best of everybody, or only of the ones starting?)
  const lead = (me: number) => Object.entries(season?.players ?? {}).every(([id, l]) => !sameClub(+id, me, find) || l.g + l.a <= pts(me));
  const why = !counted ? "The best of tonight’s starters" : lead(H) && lead(A) ? (season?.playoffs ? "Each club’s top scorer in the playoffs" : "Each club’s top scorer") : "The top scorers starting tonight";
  return { home: side(ph, h, home), away: side(pa, a, away), why, rows };
}
const sameClub = (id: number, me: number, find: Find) => find(id)?.team === find(me)?.team;

/** The graphic that's up `t` seconds into the show, if any. */
export function pregameGraphic(show: PregameShow, t: number): { key: string; g: PregameGraphic } | null {
  const { times, anthem } = show;
  if (t >= 0.8 && t < PREGAME.away - 0.7) return { key: "pre-matchup", g: { kind: "matchup" } };
  if (t >= PREGAME.away + 2 && t < PREGAME.home - 0.4) return { key: "pre-lineup", g: { kind: "lineup", tri: show.away[0]?.tri ?? "", men: show.away } };
  const k = introAt(t, show.home.length), into = t - PREGAME.home - k * PREGAME.each;
  if (k >= 0 && into >= 0.35 && into < PREGAME.each - 0.15) return { key: `pre-intro-${k}`, g: { kind: "intro", man: show.home[k] } };
  if (anthem && t >= times.anthem + 0.5 && t < times.anthem + anthem.to + 0.8) return { key: "pre-anthem", g: { kind: "anthem", nation: anthem.nation, title: SCORES[anthem.nation].title, of: SCORES[anthem.nation].of } };
  if (show.watch && t >= times.watch + 0.4 && t < times.lights - 0.3) return { key: "pre-watch", g: { kind: "watch", watch: show.watch } };
  return null;
}

/** Whoever the spotlight's on, that many seconds in: the visitors as they line up, a man being introduced, everybody for the anthem, or the two to watch. */
export function pregameLit(show: PregameShow, t: number): number[] {
  if (t >= PREGAME.away && t < PREGAME.home) return show.away.map((m) => m.id);
  const k = introAt(t, show.home.length);
  if (k >= 0) return [show.home[k].id];
  if (t >= show.times.anthem && t < show.times.watch) return [...show.home, ...show.away].map((m) => m.id);
  return show.watch && t >= show.times.watch && t < show.times.lights ? [show.watch.away.id, show.watch.home.id] : [];
}
/** How far down the house lights are, 0 to 1. */
export function pregameDark(t: number, times: PregameTimes = PREGAME): number {
  const ease = (a: number, b: number) => { const u = Math.min(1, Math.max(0, (t - a) / (b - a))); return u * u * (3 - 2 * u); };
  return ease(1.2, 3.4) * (1 - ease(times.lights, times.lights + 2.6));
}
