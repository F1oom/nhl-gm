/** A game's three stars: who did the most for his club, the winners a little ahead when it's close. */
import type { SimResult, TeamBox } from "./sim/events.ts";
import type { Position } from "./types.ts";

export interface Star { id: number; name: string; team: string; pos: Position; line: string }
const n = (k: number, one: string) => `${k} ${one}${k === 1 ? "" : "s"}`;

export function threeStars(r: Pick<SimResult, "home" | "away" | "winner" | "events">): Star[] {
  // the winning goal: the one that put them past what the losers finished with
  const lose = Math.min(r.home.goals, r.away.goals); let k = 0, gwg = 0;
  for (const e of r.events) if (e.type === "goal" && e.team === r.winner && ++k === lose + 1) gwg = e.scorer;
  const of = (b: TeamBox) => {
    const won = b.teamId === r.winner ? 1 : 0;
    return [
      ...b.skaters.map((s) => ({ v: s.goals * 3 + s.assists * 1.9 + s.shots * 0.12 + s.plusMinus * 0.15 + s.blocks * 0.08 + (s.points ? won * 0.3 : 0) + (s.id === gwg ? 1 : 0),
        s: { id: s.id, name: s.name, team: b.teamId, pos: s.pos, line: s.points ? [s.goals ? n(s.goals, "goal") : "", s.assists ? n(s.assists, "assist") : ""].filter(Boolean).join(", ") + (s.id === gwg ? ", the winner" : "") : `${n(s.shots, "shot")}, ${n(s.blocks, "block")}` } as Star })),
      ...b.goalies.filter((g) => g.toiSeconds >= 2400).map((g) => ({ v: g.saves * 0.24 - g.goalsAgainst * 1.6 + won * 0.3 + (g.goalsAgainst === 0 && won ? 2.5 : 0),
        s: { id: g.id, name: g.name, team: b.teamId, pos: "G", line: g.goalsAgainst === 0 && won ? `${n(g.saves, "save")}, a shutout` : `${g.saves} saves on ${g.shotsAgainst} shots` } as Star })),
    ];
  };
  return [...of(r.home), ...of(r.away)].sort((a, b) => b.v - a.v || a.s.id - b.s.id).slice(0, 3).map((x) => x.s);
}
