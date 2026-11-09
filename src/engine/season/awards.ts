/**
 * End-of-season awards.
 *
 * The league's trophies, computed from the finished season's stat lines and
 * standings: the scoring title (Art Ross), goals (Rocket Richard), the MVP
 * (Hart), the best defenseman (Norris), the best goalie (Vezina), and the best
 * regular-season record (Presidents' Trophy). The Stanley Cup champion comes
 * from the playoff bracket and is recorded alongside these.
 */
import type { SeasonPlayerStat, TeamRecord } from "./types.ts";

export interface AwardWinner {
  trophy: string;
  playerId: number;
  name: string;
  team: string;
  pos: string;
  detail: string;
}

export interface SeasonAwards {
  presidentsTeam: string;
  presidentsDetail: string;
  hart: AwardWinner | null;
  artRoss: AwardWinner | null;
  rocket: AwardWinner | null;
  norris: AwardWinner | null;
  vezina: AwardWinner | null;
}

const VEZINA_MIN_GP = 25; // a goalie needs a real workload to qualify

function pickMax<T>(items: T[], score: (x: T) => number): T | null {
  let best: T | null = null;
  let bestV = -Infinity;
  for (const x of items) {
    const v = score(x);
    if (v > bestV) { bestV = v; best = x; }
  }
  return best;
}

function winner(trophy: string, s: SeasonPlayerStat, detail: string): AwardWinner {
  return { trophy, playerId: s.id, name: s.name, team: s.team, pos: s.pos, detail };
}

export function computeAwards(
  stats: Record<number, SeasonPlayerStat>,
  records: Record<string, TeamRecord>,
): SeasonAwards {
  const all = Object.values(stats);
  const skaters = all.filter((s) => s.pos !== "G" && s.gp > 0);
  const goalies = all.filter((s) => s.pos === "G" && s.gp > 0);
  const winPct = (team: string) => {
    const r = records[team];
    return r && r.gp > 0 ? r.pts / (r.gp * 2) : 0.5;
  };

  const artRoss = pickMax(skaters, (s) => s.p);
  const rocket = pickMax(skaters, (s) => s.g);
  // MVP: scoring weighted by how much the player's team won.
  const hart = pickMax(skaters, (s) => s.p * (0.8 + 0.4 * winPct(s.team)));
  const norris = pickMax(skaters.filter((s) => s.pos === "D"), (s) => s.p + 0.15 * s.pm);
  const vezina = pickMax(
    goalies.filter((g) => g.gp >= VEZINA_MIN_GP && g.shotsAgainst > 0),
    (g) => g.saves / g.shotsAgainst,
  );

  const pres = pickMax(Object.values(records), (r) => r.pts);

  return {
    presidentsTeam: pres?.tri ?? "",
    presidentsDetail: pres ? `${pres.pts} pts` : "",
    artRoss: artRoss ? winner("Art Ross", artRoss, `${artRoss.p} pts (${artRoss.g}G–${artRoss.a}A)`) : null,
    rocket: rocket ? winner("Rocket Richard", rocket, `${rocket.g} goals`) : null,
    hart: hart ? winner("Hart (MVP)", hart, `${hart.p} pts`) : null,
    norris: norris ? winner("Norris", norris, `${norris.p} pts, ${norris.pm >= 0 ? "+" : ""}${norris.pm}`) : null,
    vezina: vezina ? winner("Vezina", vezina, `.${Math.round((vezina.saves / vezina.shotsAgainst) * 1000)} SV%, ${vezina.gWins}W`) : null,
  };
}
