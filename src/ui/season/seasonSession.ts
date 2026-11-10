/**
 * The season in progress lives here, at module scope, rather than inside the
 * Season page — so you can leave to adjust lines, tactics or make a trade and
 * come back to the same season. It's also saved to localStorage after every
 * sim, so a page reload (or closing the tab) picks up where you left off.
 *
 * The save is compact: the schedule is regenerated from its seed, so only the
 * game results are stored, alongside standings, player stats, injuries and the
 * playoff bracket.
 */
import leagueData from "../../data/generated/league.json";
import type { LeaguePlayer, LeagueTeam } from "../../engine/roster.ts";
import { createSeason, refreshSimTeams, currentDay, simDay, type Season } from "../../engine/season/season.ts";
import type { SimResult } from "../../engine/sim/events.ts";
import type { GameResult } from "../../engine/season/types.ts";
import { useGm, SEASON_SAVE_KEY, staffFor } from "../store.ts";
import { staffRatingAdj, specialTeams } from "../../engine/coaches.ts";
import { effectivePlayers } from "../league.ts";
import { minorsSet } from "../../engine/minors.ts";
import { DEADLINE_FRACTION } from "../../engine/season/deadline.ts";
import { simPlayoffDay } from "../../engine/season/playoffs.ts";
import { aiTacticsMap } from "../../engine/aiCoach.ts";
import type { SimContext } from "../../engine/season/season.ts";
import { wantsTrade, type Morale } from "../../engine/morale.ts";
import { teamMorale, moraleAdjustments } from "../morale.ts";
import { ensureOwnerGoals, runOwnerReview } from "../ownerOffice.ts";
import { snapshot, afterSim } from "../inbox.ts";

const LEAGUE = leagueData as unknown as { teams: LeagueTeam[]; players: LeaguePlayer[] };

let current: { epoch: number; season: Season } | null = null;

function currentPlayers() {
  const gm = useGm.getState();
  return effectivePlayers({ rosters: gm.rosters, playerMods: gm.playerMods, prospects: gm.prospects, contracts: gm.contracts, retired: gm.retired });
}

/** Your club's morale right now (null if you haven't picked a team). */
export function myTeamMorale(season: Season | null = current?.season ?? null, players = currentPlayers()): Map<number, Morale> | null {
  const gm = useGm.getState();
  if (!gm.teamTri) return null;
  return teamMorale({
    tri: gm.teamTri, players, assignments: gm.assignments,
    lineup: gm.lineups[gm.teamTri], tactics: gm.tactics[gm.teamTri],
    record: season?.phase === "regular" || season?.phase === "playoffs" || season?.phase === "complete" ? season.records[gm.teamTri] : null,
  });
}

/** Everything the GM layer feeds into the sim. */
function simContext(players: LeaguePlayer[], season: Season | null): SimContext {
  const gm = useGm.getState();
  const morale = myTeamMorale(season, players);
  const minors = minorsSet(players, gm.assignments, gm.teamTri);
  // AI clubs coach to their rosters; your tactics are yours
  const mine = gm.teamTri && gm.tactics[gm.teamTri] ? { [gm.teamTri]: gm.tactics[gm.teamTri] } : {};
  const tactics = { ...aiTacticsMap(players, minors, gm.teamTri), ...mine };
  // coaching: the head coach (and his system's fit) and goalie coach lift players on the ice;
  // the special-teams assistant works the power play and penalty kill
  const ratingAdj = new Map<number, number>(morale ? moraleAdjustments(morale) : []);
  const special: Record<string, number> = {};
  for (const t of LEAGUE.teams) {
    const staff = staffFor(gm, t.tri);
    const adj = staffRatingAdj(staff, tactics[t.tri]?.style);
    special[t.tri] = specialTeams(staff);
    for (const p of players) if (p.team === t.tri) ratingAdj.set(p.id, (ratingAdj.get(p.id) ?? 0) + (p.pos === "G" ? adj.goalie : adj.skater));
  }
  return { lineups: gm.lineups, tactics, minors, ratingAdj, specialTeams: special };
}

function make(seed: number, year: number): Season {
  const players = currentPlayers();
  const season = createSeason(players, LEAGUE.teams, year, seed, simContext(players, null));
  season.track = useGm.getState().teamTri ?? undefined; // keep box scores for your games
  return season;
}

// --- persistence -------------------------------------------------------------

const ENDED = ["REG", "OT", "SO"] as const;
type CompactResult = [home: number, away: number, ended: 0 | 1 | 2] | 0;

interface SavedSeason {
  v: 1;
  epoch: number;
  year: number;
  seed: number;
  nextGame: number;
  phase: Season["phase"];
  results: CompactResult[]; // by schedule index; 0 = not played yet
  records: Season["records"];
  playerStats: Season["playerStats"];
  injuries: Season["injuries"];
  playoffs?: Season["playoffs"];
  boxes?: Season["boxes"];
  track?: string;
  playoffStats?: Season["playoffStats"];
}

/** Write the season to localStorage. Never throws — saving is best-effort. */
export function saveSeason() {
  if (!current) return;
  const { epoch, season: s } = current;
  const data: SavedSeason = {
    v: 1, epoch, year: s.year, seed: s.seed, nextGame: s.nextGame, phase: s.phase,
    results: s.schedule.map((g) => (g.result ? [g.result.homeGoals, g.result.awayGoals, ENDED.indexOf(g.result.endedIn) as 0 | 1 | 2] : 0)),
    records: s.records, playerStats: s.playerStats, injuries: s.injuries, playoffs: s.playoffs,
    boxes: s.boxes, track: s.track, playoffStats: s.playoffStats,
  };
  try { localStorage.setItem(SEASON_SAVE_KEY, JSON.stringify(data)); } catch { /* storage full or blocked — keep playing */ }
}

function loadSeason(epoch: number, year: number): Season | null {
  let data: SavedSeason;
  try {
    const raw = localStorage.getItem(SEASON_SAVE_KEY);
    if (!raw) return null;
    data = JSON.parse(raw);
  } catch { return null; }
  if (data?.v !== 1 || data.epoch !== epoch || data.year !== year) return null;

  const season = make(data.seed, data.year);
  if (data.results.length !== season.schedule.length) return null; // schedule format changed — start fresh
  season.schedule.forEach((g, i) => {
    const r = data.results[i];
    if (!r) return;
    const [hg, ag, e] = r;
    const result: GameResult = { homeGoals: hg, awayGoals: ag, winner: hg > ag ? g.homeTri : g.awayTri, endedIn: ENDED[e] };
    g.result = result;
  });
  season.nextGame = data.nextGame;
  season.phase = data.phase;
  season.records = data.records;
  season.playerStats = data.playerStats;
  season.injuries = data.injuries ?? {};
  season.playoffs = data.playoffs;
  season.boxes = data.boxes ?? {};
  season.playoffStats = data.playoffStats ?? {};
  if (data.track) season.track = data.track;
  return season;
}

// --- access ------------------------------------------------------------------

/** The season for this epoch: the one in memory, else the saved one, else a new one. */
export function getSeason(epoch: number, year: number): Season {
  if (!current || current.epoch !== epoch) {
    const saved = loadSeason(epoch, year);
    current = { epoch, season: saved ?? make(year * 1000 + 1, year) };
  }
  return current.season;
}

/** Throw away the current season and start a fresh one with a random seed. */
export function newSeason(epoch: number, year: number): Season {
  current = { epoch, season: make(Math.floor(Math.random() * 1e6), year) };
  // a replayed season starts before the deadline again: reopen the trade window
  useGm.setState({ tradeDeadline: { year, passed: false, report: [] }, tradeOffers: [], offerClock: { year, phase: "season", day: 0 }, aiTradeClock: { year, phase: "season", day: 0 } });
  saveSeason();
  return current.season;
}

/** The season in progress, if any (read-only peek for other pages). */
export function peekSeason(): Season | null {
  if (!current) {
    const gm = useGm.getState();
    const saved = loadSeason(gm.seasonEpoch, gm.seasonYear);
    if (saved) current = { epoch: gm.seasonEpoch, season: saved };
  }
  return current?.season ?? null;
}

/**
 * Let AI GMs make (or withdraw) trade offers to you, given where the calendar
 * is: in season they arrive as days pass; in the offseason a couple land when
 * the market opens. Players who've asked out draw calls quickly.
 */
export function refreshTradeOffers() {
  const gm = useGm.getState();
  if (!gm.teamTri) return;
  const offseason = !!gm.draft || !!gm.fa;
  const season = offseason ? null : peekSeason();
  if (!offseason && (!season || season.phase !== "regular")) return; // no in-season trades during the playoffs
  const morale = myTeamMorale(season);
  const wantsOut = morale ? [...morale].filter(([, m]) => wantsTrade(m.score)).map(([id]) => id) : [];
  const phase = offseason ? "offseason" : "season";
  const day = season ? currentDay(season) : 0;
  gm.runAiTrades({ phase, day }); // AI clubs deal with each other first
  useGm.getState().refreshOffers({ phase, day, records: season?.records, wantsOut });
}

/** Apply the latest rosters, call-ups, lineups and tactics before simming more games. */
export function syncSeason(season: Season) {
  const players = currentPlayers();
  refreshSimTeams(season, players, simContext(players, season));
  season.track = useGm.getState().teamTri ?? undefined;
}

/**
 * Play the league up to and including one of your games, capturing that game's
 * full result (every event) so it can be watched on the rink. The result counts
 * like any other: it's decided now and revealed as the playback runs.
 */
export function playToGame(gameId: number): SimResult | null {
  let captured: SimResult | null = null;
  simWith((s) => {
    const game = s.schedule.find((g) => g.id === gameId);
    if (!game) return;
    while (s.phase === "regular" && !game.result) simDay(s, (g, res) => { if (g.id === gameId) captured = res; });
  });
  return captured;
}

/**
 * Play one playoff night (a game in every live series) and capture your game,
 * so it can be watched. Returns null if your team didn't play tonight.
 */
export function playPlayoffNight(): { res: SimResult; key: string; home: string; away: string } | null {
  let captured: { res: SimResult; key: string; home: string; away: string } | null = null;
  const you = useGm.getState().teamTri;
  simWith((s) => simPlayoffDay(s, (key, res, home, away) => { if (home === you || away === you) captured = { res, key, home, away }; }));
  return captured;
}

/**
 * Run some simulation on the season in progress, with everything that goes
 * around it: apply the latest roster/lineup/tactics, trigger the trade deadline
 * if we've passed it, save, and let the league make its moves and calls.
 */
export function simWith(fn: (s: Season) => void) {
  const season = current?.season;
  if (!season) return;
  ensureOwnerGoals(); // the owner's expectations are set before the first puck drops
  syncSeason(season);
  const before = snapshot(season);
  const wasRegular = season.phase === "regular";
  fn(season);
  // the waiver wire: claims settle and AI clubs waive players as the days pass
  if (wasRegular) useGm.getState().processWaivers({ day: currentDay(season), records: season.records });
  const gm = useGm.getState();
  const deadlineDay = Math.floor(season.totalDays * DEADLINE_FRACTION);
  if (currentDay(season) >= deadlineDay && !(gm.tradeDeadline.passed && gm.tradeDeadline.year === season.year)) {
    gm.runTradeDeadline(season.records); // the league makes its deadline moves
  }
  saveSeason();
  runOwnerReview(season); // season over: the owner reviews your year
  refreshTradeOffers();
  afterSim(before, season); // injuries, milestones, results and the like go to your inbox
}
