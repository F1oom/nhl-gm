/**
 * The locker room: morale with a memory.
 *
 *  - A grievance escalates over weeks. Two weeks unhappy and a player is
 *    simmering (a showman agent leaks it to the press); another fortnight and
 *    his agent asks for a trade, privately, wanting an answer in ten days;
 *    ignore it and he goes public: the news has it, reporters ask about it,
 *    the room is distracted, and other clubs know you have to move him.
 *  - You can meet him and make a promise: more ice time (two weeks to deliver),
 *    a trade (a month), or an extension (a month). Keep it and he's grateful;
 *    break it and he's furious, it goes public, and the whole room trusts your
 *    word a little less. Or tell him to earn it: a professional or a competitor
 *    respects that, a volatile one doesn't.
 *  - Ripples: losing a leader stings the room; moving a public distraction is
 *    a relief.
 */
import { count } from "./words.ts";

export type Stage = "simmering" | "requested" | "public" | "promised";
export type PromiseKind = "role" | "trade" | "extension";
export interface Pledge { kind: PromiseKind; made: number; by: number; years?: number }
export interface Grievance { id: number; name: string; year: number; cause: string; stage: Stage; since: number; deadline?: number; promise?: Pledge; leaked?: boolean; met?: number; wasPublic?: boolean }
/** A morale effect for a while: on some players (ids), or the whole room (except some). */
export interface RoomEffect { year: number; until: number; label: string; delta: number; ids?: number[]; except?: number[] }
export interface RoomState { year: number; lastTick: number; grievances: Record<number, Grievance>; effects: RoomEffect[]; log: Record<number, number[]>; roster: number[] }
export const FRESH_ROOM: RoomState = { year: 0, lastTick: -99, grievances: {}, effects: [], log: {}, roster: [] };

export const SIMMER_BELOW = 45;
export const REQUEST_BELOW = 38;
export const RESOLVED_ABOVE = 55;
export const ANSWER_DAYS = 10;
export const PROMISE_DAYS: Record<PromiseKind, number> = { role: 14, trade: 30, extension: 30 };
/** What other clubs pay for a player whose trade request is public (they know you have to move him). */
export const PUBLIC_DISCOUNT = 0.85;

export type GrievanceEvent = "simmer" | "leak" | "request" | "public" | "resolved" | "kept" | "broken";

export interface StepInput {
  scores: number[]; // weekly morale, oldest first, this week last
  wantsOut: boolean; // furious: asked to be moved
  day: number;
  year: number;
  name: string;
  cause: string; // what's eating him most
  showman: boolean; // his agent talks to the press
  kept: boolean; // a promise in force has been delivered
}

/** One week for one player: does a grievance start, escalate, resolve, or a promise come due? */
export function stepGrievance(id: number, g: Grievance | undefined, x: StepInput): { g?: Grievance; events: GrievanceEvent[] } {
  const last2 = x.scores.slice(-2);
  const low = (t: number) => last2.length >= 2 && last2.every((s) => s < t);
  const high = last2.length >= 2 && last2.every((s) => s >= RESOLVED_ABOVE);
  const events: GrievanceEvent[] = [];
  if (!g) {
    if (!(low(SIMMER_BELOW) || x.wantsOut)) return { events };
    const ng: Grievance = { id, name: x.name, year: x.year, cause: x.cause, stage: "simmering", since: x.day };
    events.push("simmer");
    if (x.showman) { ng.leaked = true; events.push("leak"); }
    return { g: ng, events };
  }
  if (g.stage === "promised" && g.promise) {
    if (x.kept) return { g: undefined, events: ["kept"] };
    if (x.day > g.promise.by) return { g: { ...g, stage: "public", promise: undefined, since: x.day, wasPublic: true }, events: ["broken"] };
    return { g, events };
  }
  if (high && g.stage !== "public") return { g: undefined, events: ["resolved"] };
  if (high && g.stage === "public" && x.scores.slice(-3).every((s) => s >= RESOLVED_ABOVE)) return { g: undefined, events: ["resolved"] };
  if (g.stage === "simmering" && x.day - g.since >= 14 && (low(REQUEST_BELOW) || x.wantsOut)) {
    return { g: { ...g, stage: "requested", since: x.day, deadline: x.day + ANSWER_DAYS, cause: x.cause }, events: ["request"] };
  }
  if (g.stage === "requested" && g.deadline != null && x.day > g.deadline) {
    return { g: { ...g, stage: "public", since: x.day, wasPublic: true }, events: ["public"] };
  }
  return { g, events };
}

export type Meeting = PromiseKind | "earn";
/** What a meeting does: the promise (if any) and how he takes it, by personality. */
export function meetingOutcome(g: Grievance, choice: Meeting, day: number, traits: readonly string[], contractYears: number): { g: Grievance; effect: { label: string; delta: number; days: number } } {
  if (choice === "earn") {
    const d = traits.includes("volatile") ? -6 : traits.includes("professional") || traits.includes("competitor") ? 3 : -1;
    return { g: { ...g, met: day }, effect: { label: d >= 0 ? "Told to earn it, and respects that" : "Told to earn it, and resents it", delta: d, days: 21 } };
  }
  const by = day + PROMISE_DAYS[choice];
  return {
    g: { ...g, stage: "promised", met: day, deadline: undefined, promise: { kind: choice, made: day, by, ...(choice === "extension" ? { years: contractYears } : {}) } },
    effect: { label: choice === "role" ? "Promised a bigger role" : choice === "trade" ? "Promised a trade" : "Promised an extension", delta: 6, days: PROMISE_DAYS[choice] + 7 },
  };
}

/** The room's effects on one player today. */
export function roomFactors(room: RoomState, id: number, year: number, day: number): { label: string; delta: number }[] {
  if (room.year !== year) return [];
  const out = new Map<string, number>();
  for (const e of room.effects) {
    if (e.year !== year || e.until < day) continue;
    if (e.ids ? !e.ids.includes(id) : e.except?.includes(id)) continue;
    out.set(e.label, e.delta); // the latest of each kind
  }
  return [...out].map(([label, delta]) => ({ label, delta }));
}

/** Plain words for where a grievance stands. */
export function stageLabel(g: Grievance, day: number): string {
  if (g.stage === "simmering") return g.leaked ? "Frustrated, and it's in the papers" : "Frustrated";
  if (g.stage === "requested") return `Asked for a trade, privately: wants an answer in ${count(Math.max(0, (g.deadline ?? day) - day), "day")}`;
  if (g.stage === "public") return "Trade request public";
  const p = g.promise!;
  return `${p.kind === "role" ? "Promised a bigger role" : p.kind === "trade" ? "Promised a trade" : "Promised an extension"}: ${count(Math.max(0, p.by - day), "day")} to deliver`;
}
