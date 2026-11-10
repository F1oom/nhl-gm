/**
 * Contract negotiations. A player (through his agent) opens with an ask —
 * salary and term. Behind it sits a walk-away floor you never see: offer at
 * or above it, in value, and he signs. Below it he counters, meeting you part
 * of the way. Every round spends some of his patience, a lowball spends more,
 * and when it runs out he walks. Other clubs with cap room raise his floor,
 * and a free agent with suitors may sign elsewhere while you haggle.
 *
 * Term matters as well as salary: veterans want security (fewer years than
 * they asked for costs you), young players don't want to be locked up cheap
 * for too long.
 */
import { Rng } from "./sim/rng.ts";

export type TalkKind = "resign" | "extend" | "fa";
export interface Terms { aav: number; years: number }
export type Reply = "accept" | "counter" | "insulted" | "walk" | "lost";

export interface TalkRound { offer: Terms; reply: Reply; line: string; ask?: Terms }

export interface Talk {
  playerId: number;
  kind: TalkKind;
  year: number; // the season the talks belong to
  age: number;
  opening: Terms; // his first ask
  ask: Terms; // his current ask
  floor: number; // walk-away value, in salary at his preferred term (hidden from the UI)
  prefYears: number;
  maxYears: number;
  patience: number; // rounds left before he walks
  startPatience: number;
  rivals: string[]; // other clubs interested
  rounds: TalkRound[];
  status: "open" | "signed" | "walked" | "lost";
  lostTo?: string;
}

const MIN_SALARY = 775_000;
const round25 = (n: number) => Math.max(MIN_SALARY, Math.round(n / 25_000) * 25_000);

/** How a player values a term relative to the one he wants, as a salary multiplier. */
export function termFactor(years: number, prefYears: number, age: number): number {
  const d = years - prefYears;
  if (d < 0) return 1 + d * (age >= 30 ? 0.06 : 0.035); // short of the security he wants
  if (d > 0) return 1 + d * (age >= 30 ? 0.025 : age <= 24 ? -0.015 : 0.01); // vets like extra years; kids don't
  return 1;
}

/** An offer's worth to him, in salary at his preferred term. */
export const offerValue = (t: Terms, prefYears: number, age: number) => t.aav * termFactor(t.years, prefYears, age);

/** What he'd want per season to sign for this many years, given an ask at his preferred term. */
export const askFor = (prefAav: number, years: number, prefYears: number, age: number) => round25(prefAav / termFactor(years, prefYears, age));

/**
 * Open talks. `askAav`/`askYears` is the market ask (already adjusted for his
 * mood); `moodMult` < 1 means he's happy (more patient), > 1 unhappy.
 */
export function openTalk(o: {
  playerId: number; kind: TalkKind; year: number; age: number; askAav: number; askYears: number; maxYears: number;
  moodMult: number; rivals: string[];
}): Talk {
  const rng = new Rng(((o.playerId * 7919 + o.year * 104729 + o.kind.length) >>> 0) || 1);
  const ask = { aav: round25(o.askAav), years: Math.max(1, Math.min(o.maxYears, o.askYears)) };
  // how far below his ask he'd really go: 86-95%, less with suitors
  const share = Math.min(0.99, 0.86 + rng.next() * 0.09 + o.rivals.length * 0.03);
  const patience = o.moodMult > 1 ? 2 : o.moodMult < 1 ? 4 : 3;
  return {
    playerId: o.playerId, kind: o.kind, year: o.year, age: o.age,
    opening: ask, ask, floor: ask.aav * share, prefYears: ask.years, maxYears: o.maxYears,
    patience, startPatience: patience, rivals: o.rivals, rounds: [], status: "open",
  };
}

const money = (n: number) => `$${(n / 1e6).toFixed(2)}M`;

/** His answer to an offer. Pure: returns the updated talk. */
export function respond(talk: Talk, offer: Terms, teamName: (tri: string) => string): Talk {
  if (talk.status !== "open") return talk;
  const rng = new Rng(((talk.playerId * 31 + talk.year * 7 + talk.rounds.length * 1009) >>> 0) || 1);
  const value = offerValue(offer, talk.prefYears, talk.age);
  const askValue = offerValue(talk.ask, talk.prefYears, talk.age);
  const push = (reply: Reply, line: string, patch: Partial<Talk> = {}, ask?: Terms): Talk =>
    ({ ...talk, ...patch, rounds: [...talk.rounds, { offer, reply, line, ask }] });

  // meets his floor (or his current ask): deal
  if (value >= talk.floor || value >= askValue - 1) {
    return push("accept", "You have a deal.", { status: "signed" });
  }

  const ratio = value / talk.floor;
  const insulted = ratio < 0.8;
  const patience = talk.patience - (insulted ? 2 : 1);
  if (patience <= 0) {
    return push("walk", talk.kind === "extend" ? "His agent says he'll play out his contract. Talks are over for this season."
      : talk.kind === "resign" ? "His agent has heard enough. He'll test the open market." : "He's moving on to other offers.", { status: "walked", patience: 0 });
  }
  // a free agent with suitors may take another deal while you haggle
  if (talk.kind === "fa" && talk.rivals.length && rng.chance(Math.min(0.25, 0.08 * talk.rivals.length))) {
    const to = talk.rivals[rng.int(0, talk.rivals.length - 1)];
    return push("lost", `Too late: he's signed with the ${teamName(to)}.`, { status: "lost", lostTo: to, patience });
  }
  // counter: come down part of the way, never below the floor, at the term you offered
  const prefAsk = askValue - (askValue - value) * (insulted ? 0.1 : 0.35);
  const newPref = Math.max(talk.floor * 1.01, prefAsk);
  const ask = { aav: askFor(newPref, offer.years, talk.prefYears, talk.age), years: offer.years };
  const line = insulted
    ? `His agent calls that insulting. He's still at ${money(ask.aav)} for ${ask.years} year${ask.years === 1 ? "" : "s"}.`
    : `We're getting closer. He'd sign for ${money(ask.aav)} a season over ${ask.years} year${ask.years === 1 ? "" : "s"}.`;
  return push(insulted ? "insulted" : "counter", line, { ask, patience }, ask);
}
