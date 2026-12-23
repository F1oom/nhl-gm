/**
 * Tasks: what's waiting on you before the season moves on, as in a football manager's inbox. A press
 * conference to face, a trade offer to answer, a player who won't play. Each can be done yourself, or simmed: your assistant
 * takes the press conference with stock answers, an offer you don't answer is turned down, and a player who won't play sits out.
 */
import { useGm, type GmState } from "./store.ts";
import { teamByTri } from "./league.ts";
import type { View } from "./nav.ts";
import { floorShortfall } from "./ownerOffice.ts";
import { peekSeason } from "./season/seasonSession.ts";
import { leaveOut } from "./agentOffice.ts";
import { rosterOver, shortfallWith, trimRoster, clearCapFor } from "./rosterRoom.ts";
import { NHL_ROSTER_MAX } from "../engine/minors.ts";
import { currentDay } from "../engine/season/season.ts";
import { capFloorForYear, formatCap } from "../engine/contracts.ts";

export interface Task {
  id: string;
  kind: "press" | "trade" | "floor" | "holdout" | "ltir" | "roster";
  title: string;
  sub: string;
  view: View;
  button: string; // to where you do it
  simLabel: string; // what simming it does
}

export function tasksFor(s: GmState): Task[] {
  if (!s.teamTri) return [];
  const out: Task[] = [];
  // the salary floor: before opening night, payroll has to reach it (simmed, the front office signs players to get there)
  const season = peekSeason();
  if (season && season.year === s.seasonYear && season.phase === "regular" && season.nextGame === 0) {
    const short = floorShortfall(s);
    if (short > 0) out.push({ id: `floor:${s.seasonYear}`, kind: "floor", title: `Payroll is ${formatCap(short)} under the salary floor`, sub: `Every club has to spend at least ${formatCap(capFloorForYear(s.seasonYear))}. Sign or trade for players before opening night`, view: "freeagency", button: "See free agents", simLabel: `The front office signs free agents to one-year deals to reach it (whatever they can’t close is paid as a league penalty)` });
  }
  if (season && season.year === s.seasonYear && season.phase === "regular" && season.nextGame > 0 && !s.draft && !s.fa) {
    const today = currentDay(season);
    // healed on LTIR with no cap room for him: his relief ends once he fits
    for (const [id, spot] of Object.entries(s.ltir ?? {})) {
      if (spot.team !== s.teamTri || spot.year !== season.year || (season.injuries[+id]?.returnDay ?? 0) > today || (spot.quiet ?? 0) > today) continue;
      const over = shortfallWith(s, +id, true);
      if (over > 0) out.push({ id: `ltir:${id}`, kind: "ltir", title: `${season.injuries[+id]?.name ?? "A player"} is healed, and you have no room for him`, sub: `You’d be ${formatCap(over)} over the cap with him back. Send players down or trade salary away; until then he can’t play.`, view: "team", button: "Make room", simLabel: "Your assistant sends players down if that’s enough; if not, he stays out another week" });
    }
    // more than 23 now somebody's back from injured reserve
    const extra = rosterOver(s);
    if (extra > 0) out.push({ id: `roster:${s.seasonYear}`, kind: "roster", title: `Your NHL roster is at ${NHL_ROSTER_MAX + extra}, and the limit is ${NHL_ROSTER_MAX}`, sub: `With players back from injured reserve, ${extra === 1 ? "someone has" : `${extra} players have`} to go down.`, view: "team", button: "Pick who goes down", simLabel: "Your assistant sends down whoever you’d miss least" });
  }
  // a player refusing to play: decide what to do about him (once: after that he's on your assistant's list)
  if (season && season.year === s.seasonYear && season.phase === "regular" && !s.draft && !s.fa) for (const h of Object.values(s.holdouts ?? {})) {
    if (h.team !== s.teamTri || h.seen || (h.kind !== "refuses" && h.kind !== "suspended")) continue;
    out.push({ id: `holdout:${h.id}`, kind: "holdout", title: `${h.name} refuses to play`, sub: "Meet with him, suspend him or trade him. Until then he’s out of the lineup.", view: "team", button: "See the standoff", simLabel: "He sits out for now" });
  }
  for (const p of s.press?.pending ?? []) {
    const left = p.questions.filter((_, i) => p.answers[i] == null).length;
    out.push({ id: `press:${p.id}`, kind: "press", title: `Press conference: ${p.title.toLowerCase()}`, sub: `${left} question${left === 1 ? "" : "s"} waiting`, view: "press", button: "Face the media", simLabel: "Your assistant takes it, with stock answers" });
  }
  if (!s.draft && !s.fa) for (const o of s.tradeOffers ?? []) {
    out.push({ id: `trade:${o.id}`, kind: "trade", title: `Trade offer from the ${teamByTri(o.from)?.short ?? o.from}`, sub: o.reason, view: "trades", button: "Answer it", simLabel: "Turned down" });
  }
  return out;
}

/** Sim one task: the press conference answered for you, or the offer turned down. */
export function simTask(t: Task) {
  const gm = useGm.getState();
  const [kind, id] = [t.kind, t.id.slice(t.id.indexOf(":") + 1)];
  if (kind === "floor") gm.reachFloor();
  else if (kind === "roster") { const season = peekSeason(); if (season) trimRoster(season); }
  else if (kind === "ltir") {
    const season = peekSeason(), spot = gm.ltir?.[Number(id)];
    if (season && spot && !clearCapFor(season, Number(id))) gm.setLtir(Number(id), { ...spot, quiet: currentDay(season) + 7 });
  }
  else if (kind === "holdout") leaveOut(Number(id));
  else if (kind === "press") gm.simPress(id);
  else gm.declineOffer(id);
}

/** What simming every task does, in a line. */
export const SIM_ALL = "Your assistant deals with them: stock answers for the press, offers turned down, players sent down if you need room";
export const simAllTasks = () => { for (const t of tasksFor(useGm.getState())) simTask(t); };
