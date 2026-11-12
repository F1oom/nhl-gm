/**
 * The pro scouting desk: what you know about any player (see engine/proScouting),
 * sending a scout, reports coming back to your inbox, and each player's
 * availability as the league sees it.
 */
import type { Season } from "../engine/season/season.ts";
import { currentDay } from "../engine/season/season.ts";
import type { LeaguePlayer } from "../engine/roster.ts";
import { minorsSet } from "../engine/minors.ts";
import { knowledgeOf, proReport, rangeText, REPORT_DAYS, type Known } from "../engine/proScouting.ts";
import type { ScoutReport } from "../engine/offseason/scouting.ts";
import { valueOfPlayer } from "../engine/trades.ts";
import { useGm, FRESH_PRO_SCOUT } from "./store.ts";
import { allPlayers, LEAGUE, teamByTri } from "./league.ts";
import { peekSeason } from "./season/seasonSession.ts";

type Gm = ReturnType<typeof useGm.getState>;
export interface Seen { known: Known; report: ScoutReport }

/** A function that tells you what you know about each player right now. */
export function knower(gm: Gm, players: LeaguePlayer[]): (p: LeaguePlayer) => Seen {
  const minors = new Set<number>();
  for (const t of LEAGUE.teams) for (const id of minorsSet(players, gm.assignments, t.tri)) minors.add(id);
  const you = gm.teamTri;
  const division = you ? new Set(LEAGUE.teams.filter((t) => t.division === LEAGUE.teams.find((x) => x.tri === you)?.division).map((t) => t.tri)) : new Set<string>();
  const scouted = (gm.proScout ?? FRESH_PRO_SCOUT).known;
  return (p) => {
    const known = knowledgeOf(p, { you, scouted, inMinors: minors.has(p.id), divisionRival: division.has(p.team) });
    return { known, report: proReport(p, known) };
  };
}

/** Send a scout: a full report in three days in season, straight away otherwise. */
export function sendScout(id: number): string | null {
  const gm = useGm.getState();
  const season = peekSeason();
  const inSeason = !!season && season.year === gm.seasonYear && season.phase === "regular" && !gm.draft && !gm.fa;
  return gm.scoutPro(id, inSeason ? currentDay(season!) + REPORT_DAYS : null, gm.seasonYear);
}

/** After a sim: reports that are due come in, each with a line in your inbox. */
export function afterScouting(season: Season) {
  const gm = useGm.getState();
  if (season.year !== gm.seasonYear) return;
  const done = gm.completeScouting(currentDay(season), season.year, season.phase !== "regular");
  if (!done.length) return;
  const players = allPlayers({ rosters: gm.rosters, playerMods: gm.playerMods, prospects: gm.prospects, contracts: gm.contracts, retired: gm.retired, ltir: gm.ltir });
  const byId = new Map(players.map((p) => [p.id, p]));
  const lines = done.map((id) => byId.get(id)).filter((p): p is LeaguePlayer => !!p).map((p) => {
    const pot = p.potential ?? p.overall;
    const verdict = pot >= p.overall + 6 ? `still growing: a ceiling of ${pot}` : pot > p.overall ? `close to his ceiling of ${pot}` : "at his peak";
    return `${p.name} (${p.pos}, ${p.age}, ${teamByTri(p.team)?.short ?? "free agent"}): ${p.overall} now, ${verdict}`;
  });
  gm.postMessages([{ id: `scout-${season.year}-${currentDay(season)}-${done.join("-")}`, kind: "player", year: season.year, when: `Day ${currentDay(season)}`, read: false,
    title: done.length === 1 ? `Scouting report: ${byId.get(done[0])?.name ?? "in"}` : `${done.length} scouting reports in`,
    body: `Your scouts are back. ${lines.join(". ")}.`, links: [{ label: "Player database", view: "players" }] }]);
}

export type Availability = { label: string; tone: "good" | "warn" | "bad" | "" ; tip: string };

/** How available a player is: free agents, pending free agents, trade bait, players who want out, and the ones a club won't move. */
export function availabilityOf(p: LeaguePlayer, o: { you: string | null; holdout: boolean; bait: Set<number>; core: Set<number> }): Availability | null {
  if (p.team === o.you) return null;
  if (!p.team || p.team === "FA") return { label: "Free agent", tone: "good", tip: "Unsigned: anyone can sign him" };
  if (o.holdout) return { label: "Wants out", tone: "good", tip: "Holding out for a trade: his club has to move him" };
  if (o.bait.has(p.id)) return { label: "Trade bait", tone: "good", tip: "His club is listening on him" };
  if (o.core.has(p.id)) return { label: "Untouchable", tone: "bad", tip: "One of his club's cornerstones: it would take a huge offer" };
  if (p.contract && p.contract.yearsRemaining <= 1) return { label: `Pending ${p.contract.expiryStatus}`, tone: p.contract.expiryStatus === "UFA" ? "warn" : "", tip: p.contract.expiryStatus === "UFA" ? "In the last year of his deal: free to leave in the summer" : "In the last year of his deal: a restricted free agent in the summer" };
  return null;
}

/** Each club's cornerstones: its two most valuable players. */
export function cornerstones(players: LeaguePlayer[]): Set<number> {
  const out = new Set<number>();
  const byTeam = new Map<string, LeaguePlayer[]>();
  for (const p of players) if (p.team && p.team !== "FA") (byTeam.get(p.team) ?? byTeam.set(p.team, []).get(p.team)!).push(p);
  for (const ps of byTeam.values()) ps.sort((a, b) => valueOfPlayer(b) - valueOfPlayer(a)).slice(0, 2).forEach((p) => out.add(p.id));
  return out;
}

export { rangeText };
