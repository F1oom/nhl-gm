/**
 * Tasks: what's waiting on you before the season moves on, as in a football manager's inbox. A press
 * conference to face, a trade offer to answer. Each can be done yourself, or simmed: your assistant
 * takes the press conference with stock answers, and an offer you don't answer is turned down.
 */
import { useGm, type GmState } from "./store.ts";
import { teamByTri } from "./league.ts";
import type { View } from "./nav.ts";

export interface Task {
  id: string;
  kind: "press" | "trade";
  title: string;
  sub: string;
  view: View;
  simLabel: string; // what simming it does
}

export function tasksFor(s: Pick<GmState, "teamTri" | "press" | "tradeOffers" | "seasonYear" | "draft" | "fa">): Task[] {
  if (!s.teamTri) return [];
  const out: Task[] = [];
  for (const p of s.press?.pending ?? []) {
    const left = p.questions.filter((_, i) => p.answers[i] == null).length;
    out.push({ id: `press:${p.id}`, kind: "press", title: `Press conference: ${p.title.toLowerCase()}`, sub: `${left} question${left === 1 ? "" : "s"} waiting`, view: "press", simLabel: "Your assistant takes it, with stock answers" });
  }
  if (!s.draft && !s.fa) for (const o of s.tradeOffers ?? []) {
    out.push({ id: `trade:${o.id}`, kind: "trade", title: `Trade offer from the ${teamByTri(o.from)?.short ?? o.from}`, sub: o.reason, view: "trades", simLabel: "Turned down" });
  }
  return out;
}

/** Sim one task: the press conference answered for you, or the offer turned down. */
export function simTask(t: Task) {
  const gm = useGm.getState();
  const [kind, id] = [t.kind, t.id.slice(t.id.indexOf(":") + 1)];
  if (kind === "press") gm.simPress(id);
  else gm.declineOffer(id);
}

export const simAllTasks = () => { for (const t of tasksFor(useGm.getState())) simTask(t); };
