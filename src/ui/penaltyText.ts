/** A penalty in words, for the play-by-play and box scores. */
import type { PenaltyAt } from "../engine/sim/events.ts";

type Pen = PenaltyAt & { offender: number; minutes: number; infraction: string };

export function penaltyText(e: Pen, nameOf: (id: number) => string): { kind: string; text: string } {
  const who = nameOf(e.offender);
  const drawn = e.drawnBy ? `; drawn by ${nameOf(e.drawnBy)}` : "";
  const inf = e.infraction.toLowerCase();
  switch (e.kind) {
    case "fight": {
      const other = e.with != null ? nameOf(e.with) : "an opponent";
      const better = e.won ? who : e.with != null ? other : "";
      return { kind: "Fight", text: `${who} and ${other} drop the gloves, five minutes each${better ? `; ${better} gets the better of it` : ""}` };
    }
    case "ps": return { kind: "Penalty shot", text: `${e.drawnBy ? nameOf(e.drawnBy) : "The puck carrier"} is hauled down from behind by ${who} (${inf}) on a breakaway: a penalty shot` };
    case "awarded": return { kind: "Awarded goal", text: `${e.drawnBy ? nameOf(e.drawnBy) : "The puck carrier"} is hauled down from behind by ${who} (${inf}) on a breakaway with the goalie pulled: the goal is awarded` };
    case "major": return { kind: "Penalty", text: `${who}, ${inf}, a five-minute major and a game misconduct${drawn}` };
    case "double": return { kind: "Penalty", text: `${who}, ${inf}, a double minor (4 minutes)${drawn}` };
    case "bench": return { kind: "Penalty", text: `${inf.charAt(0).toUpperCase()}${inf.slice(1)}, a bench ${e.minutes === 4 ? "double minor" : "minor"}, served by ${who}` }; // names its own infraction: too many men, or delay of game for a lost challenge
    case "misconduct": return { kind: "Penalty", text: `${who}, a 10-minute misconduct` };
    case "instigator": return { kind: "Penalty", text: `${who}, instigating, 2 minutes${e.late ? " (in the last five minutes: an automatic one-game suspension)" : ""}` };
  }
  if (e.offsetting) return { kind: "Penalty", text: `${who}, ${inf}, 2 minutes (matching minors${e.fourOnFour ? ": 4-on-4" : ""})` };
  return { kind: "Penalty", text: `${who}, ${inf}, ${e.minutes} minutes${drawn}` };
}

/** Penalty minutes as the scoresheet counts them (a major and a game misconduct is 15; a bench minor is on no one). */
export const pimOf = (e: Pen) => (e.kind === "ps" || e.kind === "awarded" || e.kind === "bench" ? 0 : e.kind === "major" ? 15 : e.minutes);
