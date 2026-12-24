/** What the position layer (engine/choreo) needs to know about a player: his position, his skating, his name and number. */
import type { PlayerInfo } from "../engine/choreo/choreo.ts";
import { playerById } from "./league.ts";
import { useGm } from "./store.ts";

/** A player, or one of your prospects you've called up. */
export const findPlayer = (id: number) => playerById(id) ?? useGm.getState().prospects.find((p) => p.id === id);
export const playerInfo = (id: number): PlayerInfo | undefined => {
  const p = findPlayer(id);
  if (!p) return undefined;
  const s = p.skater;
  return { pos: p.pos, skating: s ? (s.speed + s.acceleration + s.agility) / 3 : 60, name: p.name, number: p.jersey ?? null };
};
