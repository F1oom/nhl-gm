/**
 * What the awards need from the live game: who's a rookie (real NHL games
 * from nhlgp.json plus this league's seasons), forwards' defensive ratings,
 * each club's coach and GM, the preseason projections and the playoff run.
 */
import nhlGpData from "../data/generated/nhlgp.json";
import type { Season } from "../engine/season/season.ts";
import type { AwardContext } from "../engine/season/awards.ts";
import type { LeaguePlayer } from "../engine/roster.ts";
import { useGm, staffFor, gmFor } from "./store.ts";
import { allPlayers, teamByTri } from "./league.ts";

const NHL_GP = nhlGpData as unknown as Record<string, [number, number][]>;
type Gm = ReturnType<typeof useGm.getState>;

/**
 * Rookie for the season starting `year`: under 26, no earlier NHL season of
 * 26+ games, and no more than one of 6+ (the NHL's Calder rules).
 */
export function isRookie(p: Pick<LeaguePlayer, "id" | "age">, year: number, careers: Gm["careers"]): boolean {
  if ((p.age ?? 30) >= 26) return false;
  const gp: number[] = (NHL_GP[p.id] ?? []).filter(([end]) => end <= year).map(([, g]) => g);
  for (const row of careers[p.id] ?? []) if (row[0] < year) gp.push(row[2]);
  return !gp.some((g) => g >= 26) && gp.filter((g) => g >= 6).length < 2;
}

export function awardContext(season: Season, gm: Gm = useGm.getState()): AwardContext {
  const players = allPlayers({ rosters: gm.rosters, playerMods: gm.playerMods, prospects: gm.prospects, contracts: gm.contracts, retired: gm.retired, ltir: gm.ltir });
  const byId = new Map(players.map((p) => [p.id, p]));
  const rounds: Record<string, number> = {};
  for (const round of season.playoffs?.rounds ?? []) for (const s of round) if (s.winner) rounds[s.winner] = (rounds[s.winner] ?? 0) + 1;
  const short = (tri: string) => teamByTri(tri)?.short ?? tri;
  return {
    year: season.year,
    rookie: (id) => { const p = byId.get(id); return !!p && isRookie(p, season.year, gm.careers); },
    // defensive quality, and how much a forward's game leans to defence over offence (the Selke favours specialists)
    defense: (id) => {
      const p = byId.get(id), s = p?.skater;
      if (!s) return 0;
      const abs = (s.defensiveIQ + s.checking + s.shotBlocking) / 3;
      return (abs - 84) * 2 + (abs - s.offensiveIQ * 0.5 - 38) * 3 + (p!.pos === "C" ? (s.faceoffs - 75) * 0.2 : 0);
    },
    coachOf: (tri) => staffFor(gm, tri).head?.name ?? `The ${short(tri)} coach`,
    gmOf: (tri) => (tri === gm.teamTri ? "You" : gmFor(gm, tri).name),
    proj: gm.preview?.year === season.year ? gm.preview.proj : undefined,
    rounds,
  };
}
