/**
 * Room on the roster and under the cap when players come back from injured
 * reserve: how far over you are, and what your assistant does about it if you
 * leave it to them (they send down whoever you'd miss least; they never trade).
 */
import { useGm, capUsedFor, currentCap, waiverStatusFor, type GmState } from "./store.ts";
import { allPlayers } from "./league.ts";
import type { LeaguePlayer } from "../engine/roster.ts";
import { activeCount, onReserve, splitRoster, BURIED_ALLOWANCE, NHL_ROSTER_MAX, type Assignment } from "../engine/minors.ts";
import { currentDay, injuredSet, type Season } from "../engine/season/season.ts";

const groupOf = (p: LeaguePlayer) => (p.pos === "G" ? "G" : p.pos === "D" ? "D" : "F");
const LINEUP = { F: 12, D: 6, G: 2 } as const; // healthy players you keep whatever happens
const onWire = (s: GmState) => new Set(s.waivers.filter((w) => w.from === s.teamTri).map((w) => w.playerId));

/** Players over the NHL roster limit, not counting anyone already on waivers. */
export function rosterOver(s: GmState): number {
  if (!s.teamTri) return 0;
  const wire = onWire(s);
  return Math.max(0, activeCount(splitRoster(allPlayers(s).filter((p) => p.team === s.teamTri && !wire.has(p.id)), s.assignments).nhl) - NHL_ROSTER_MAX);
}

/** How far over the cap his club would be with him back off LTIR (0 if he fits). `planned`: count the players you've put on waivers as gone. */
export function shortfallWith(s: GmState, id: number, planned = false): number {
  const players = allPlayers(s).map((p) => (p.id === id ? { ...p, injury: undefined, ltirRelief: undefined } : p));
  const team = players.find((p) => p.id === id)?.team;
  if (!team) return 0;
  const assignments: Record<number, Assignment> = { ...s.assignments };
  if (planned && team === s.teamTri) for (const w of onWire(s)) assignments[w] = "AHL";
  return Math.max(0, capUsedFor(team, players, assignments, s.teamTri, s.deadCap) - currentCap(s));
}

/** Healthy players you could send down and still dress a full lineup, least missed first. `back`: someone about to rejoin them. */
function spares(s: GmState, season: Season, back?: number): LeaguePlayer[] {
  const wire = onWire(s), hurt = injuredSet(season, currentDay(season));
  const mine = allPlayers(s).filter((p) => p.team === s.teamTri);
  const up = splitRoster(mine, s.assignments).nhl.filter((p) => !wire.has(p.id) && !hurt.has(p.id) && !s.holdouts?.[p.id] && !p.contract?.unsigned && (p.id === back || !onReserve(p)));
  const left = { F: 0, D: 0, G: 0 };
  for (const p of up) left[groupOf(p)]++;
  return up.filter((p) => p.id !== back && p.contract?.clause !== "NMC").sort((a, b) => a.overall - b.overall).filter((p) => left[groupOf(p)]-- > LINEUP[groupOf(p)]);
}

const sendDown = (season: Season, p: LeaguePlayer): boolean => {
  const s = useGm.getState(), day = currentDay(season);
  return s.rosterMove({ up: null, down: p.id, day, waivers: season.nextGame > 0, downNeedsWaivers: season.nextGame > 0 && waiverStatusFor(s, p, season.playerStats[p.id]?.gp ?? 0, day).kind === "needs", emergency: false }) == null;
};

/** Get down to the roster limit: the players you'd miss least go to the minors (on waivers first, if they need them). */
export function trimRoster(season: Season) {
  for (let n = rosterOver(useGm.getState()); n > 0; n--) if (!spares(useGm.getState(), season).some((p) => sendDown(season, p))) return;
}

/** Make cap room for a healed player by sending players down, if that's enough. False (and nobody moved) if it isn't. */
export function clearCapFor(season: Season, id: number): boolean {
  const s = useGm.getState(), need = shortfallWith(s, id, true), go: LeaguePlayer[] = [];
  let freed = 0;
  for (const p of spares(s, season, id)) { if (freed >= need) break; const save = Math.min(p.contract?.capHit ?? 0, BURIED_ALLOWANCE); if (save > 0) { go.push(p); freed += save; } }
  if (freed < need) return false;
  for (const p of go) sendDown(season, p);
  return true;
}
