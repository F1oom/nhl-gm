/**
 * Who's in the penalty box at a moment of a game, from its events, by the
 * engine's own rules: a power-play goal frees the earliest minor (the first
 * half of a double minor, the second then starting fresh); majors run their
 * five minutes; fights, misconducts and matching minors leave no one short
 * (except matching minors at full strength, which make it 4-on-4).
 */
import type { GameEvent } from "./events.ts";

export interface BoxEntry { team: string; offender: number; endsAt: number; counts: boolean }

export function boxAt(events: readonly GameEvent[], clock: number): BoxEntry[] {
  const pens: (BoxEntry & { minor: boolean; double: boolean })[] = [];
  for (const e of events) {
    if (e.clock > clock) continue;
    if (e.type === "penalty" && e.minutes > 0) {
      const counts = e.kind !== "fight" && e.kind !== "misconduct" && (!e.offsetting || !!e.fourOnFour);
      pens.push({ team: e.team, offender: e.offender, endsAt: e.clock + e.minutes * 60, counts, minor: counts && e.kind !== "major", double: e.kind === "double" });
    } else if (e.type === "goal" && e.strength === "PP") {
      const p = pens.filter((x) => x.team !== e.team && x.minor && x.endsAt > e.clock).sort((a, b) => a.endsAt - b.endsAt)[0];
      if (p) p.endsAt = p.double && p.endsAt - e.clock > 120 ? e.clock + 120 : e.clock;
    }
  }
  return pens.filter((p) => p.endsAt > clock).map(({ team, offender, endsAt, counts }) => ({ team, offender, endsAt, counts }));
}
