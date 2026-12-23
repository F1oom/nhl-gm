/** Where the summer stands: the lottery, the draft, then free agency (the draft stays in the save until next season starts). */
import type { GmState } from "./store.ts";
import type { LeaguePlayer } from "../engine/roster.ts";

export const MISSED = 70; // rated this or better, you'd miss him if he left

/** The draft still has picks to make. */
export const draftOn = (gm: Pick<GmState, "draft">): boolean => !!gm.draft && gm.draft.onClock < gm.draft.order.length;

/** Your players who'll leave when the season starts: their deals are up, and no qualifying offer of yours will keep them. Best first. */
export function walkingFrom(gm: Pick<GmState, "fa">, players: LeaguePlayer[]): LeaguePlayer[] {
  const fa = gm.fa;
  if (!fa) return [];
  const byId = new Map(players.map((p) => [p.id, p])), rfa = fa.rfa ?? {};
  return fa.yourExpiring.map((id) => byId.get(id)).filter((p): p is LeaguePlayer => !!p && (!rfa[p.id] || !!rfa[p.id].done || !rfa[p.id].qualified)).sort((a, b) => b.overall - a.overall);
}

/** One line for Home and the main menu, or null while there's a season on. */
export function summerLine(gm: Pick<GmState, "draft" | "fa">, players: LeaguePlayer[]): string | null {
  if (draftOn(gm)) return gm.draft!.lottery && !gm.draft!.lotteryRevealed ? "The draft lottery is next." : "The draft is under way.";
  if (!gm.fa) return gm.draft ? "The draft is over." : null;
  const n = walkingFrom(gm, players).filter((p) => p.overall >= MISSED).length;
  return `Free agency is open. ${n === 0 ? "Your regulars are all signed." : n === 1 ? "1 of your regulars is unsigned." : `${n} of your regulars are unsigned.`}`;
}
