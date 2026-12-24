/**
 * The season in progress lives here, at module scope, rather than inside the
 * Season page — so you can leave to adjust lines, tactics or make a trade and
 * come back to the same season. It's also saved (saveStore.ts) after every
 * sim, so a page reload (or closing the tab) picks up where you left off.
 *
 * The save is compact: the schedule is regenerated from its seed, so only the
 * game results are stored, alongside standings, player stats, injuries and the
 * playoff bracket.
 */
import type { SeasonSoFar } from "../tvGraphics.ts";
import { leagueTopics, type Topic } from "../leagueTalk.ts";
import { FRESH_RIVALRY, heatOf } from "../../engine/rivalry.ts";
import type { CupNight } from "../../engine/choreo/cup.ts";
import { carryOver } from "../../engine/season/safety.ts";
import { afterFarm } from "../farmOffice.ts";
import { afterMarquee, eventsFor } from "../marqueeOffice.ts";
import { weatherFor, weatherLine, GLOBAL_TRAVEL, type MarqueeGame } from "../../engine/marquee.ts";
import { placeMarquee } from "../../engine/season/schedule.ts";
import leagueData from "../../data/leagueData.ts";
import { create } from "zustand";
import type { LeaguePlayer, LeagueTeam } from "../../engine/roster.ts";
import { stadiumForUnity, type StadiumForUnity } from "../../engine/stadiums.ts";
import { createSeason, refreshSimTeams, currentDay, injuredSet, simDay, simScheduledGame, prepareGame, recordGame, onBox, marqueeOf, type Season } from "../../engine/season/season.ts";
import { startGame, PLAYOFF_OT, type GameSim, type CoachSide, type SimTeam, type GameConditions } from "../../engine/sim/engine.ts";
import type { SimResult } from "../../engine/sim/events.ts";
import type { GameResult } from "../../engine/season/types.ts";
import { useGm, seasonLine, SEASON_SAVE_KEY, staffFor, captaincyFor } from "../store.ts";
import { tradeTerms } from "../tradeOffice.ts";
import { chemistryAdj, SHAKE_UP_GAMES } from "../../engine/chemistry.ts";
import { lineChemistry, lineChemRating, unitKey } from "../../engine/lineChem.ts";
import { INJURY_RISK } from "../../engine/training.ts";
import { autoLineupFor } from "../../engine/roster.ts";
import { staffRatingAdj, specialTeams } from "../../engine/coaches.ts";
import { effectivePlayers } from "../league.ts";
import { minorsSet } from "../../engine/minors.ts";
import { fmtDay } from "../../engine/season/calendar.ts";
import { simPlayoffDay, simPlayoffRound, simPlayoffNightExcept, recordSeriesGame, finishPlayoffNight, homeOf } from "../../engine/season/playoffs.ts";
import { aiTacticsMap } from "../../engine/aiCoach.ts";
import type { SimContext } from "../../engine/season/season.ts";
import { wantsTrade, type Morale } from "../../engine/morale.ts";
import { teamMorale, moraleAdjustments } from "../morale.ts";
import { ensureOwnerGoals, runOwnerReview, runOwnerCheckIn } from "../ownerOffice.ts";
import { snapshot, afterSim, type SimSnapshot } from "../inbox.ts";
import { updateRankings } from "../rankingsOffice.ts";
import { afterPress } from "../pressOffice.ts";
import { afterProspects } from "../prospectOffice.ts";
import { afterDesk, finishDeadline, deadlineDay } from "../deskOffice.ts";
import { afterReview } from "../careerOffice.ts";
import { afterAgents } from "../agentOffice.ts";
import { afterScouting } from "../scoutingOffice.ts";
import { afterArcs } from "../arcOffice.ts";
import { afterAhl } from "../ahlOffice.ts";
import { closeSeason } from "../reviewOffice.ts";
import { afterMedical, syncReserve, ltirOut } from "../medicalOffice.ts";
import { afterRoom, roomExtras, publicRequests } from "../roomOffice.ts";
import { medicalOf, durabilityOf, hurtPenalty } from "../../engine/medical.ts";
import { VACANT } from "../../engine/coaches.ts";
import { afterBreak } from "../breakOffice.ts";
import { afterStory, intensityMap } from "../storyOffice.ts";
import { afterNews } from "../newsOffice.ts";
import { afterFrontOffice } from "../frontOfficeDesk.ts";
import { keepYearbook } from "../yearbookOffice.ts";
import { saveStorage } from "../saveStore.ts";
import { keepTape } from "../tapes.ts";
import { pickedJerseys } from "../kitRoom.ts";

const LEAGUE = leagueData as unknown as { teams: LeagueTeam[]; players: LeaguePlayer[] };

let current: { epoch: number; season: Season } | null = null;
// a trade notes how the season's gone so far for whoever's in it
seasonLine.of = (id) => { const x = current?.season.year === useGm.getState().seasonYear ? current.season.playerStats[id] : undefined; return x && [x.gp, x.g, x.a, x.saves, x.shotsAgainst, x.gWins]; };
// every game of yours is kept, for its highlights
onBox.tell = (s, key, res) => { if (current?.season === s) void keepTape(current.epoch, s.year, key, res, pickedJerseys(key.replace(/^R/, "g").replace(/^P/, "p"), res.home.teamId, res.away.teamId) ?? undefined); };

function currentPlayers() {
  const gm = useGm.getState();
  return effectivePlayers({ rosters: gm.rosters, playerMods: gm.playerMods, prospects: gm.prospects, contracts: gm.contracts, retired: gm.retired, ltir: gm.ltir });
}

/** Your club's morale right now (null if you haven't picked a team). */
export function myTeamMorale(season: Season | null = current?.season ?? null, players = currentPlayers()): Map<number, Morale> | null {
  const gm = useGm.getState();
  if (!gm.teamTri) return null;
  const record = season?.phase === "regular" || season?.phase === "playoffs" || season?.phase === "complete" ? season.records[gm.teamTri] : null;
  const ch = gm.captainChange && gm.captainChange.year === gm.seasonYear ? gm.captainChange : null;
  return teamMorale({
    tri: gm.teamTri, players, assignments: gm.assignments,
    lineup: gm.lineups[gm.teamTri], tactics: gm.tactics[gm.teamTri],
    record,
    captaincy: captaincyFor(gm, gm.teamTri, players.filter((p) => p.team === gm.teamTri)),
    stripped: ch?.stripped ?? null,
    shakeUp: !!ch && (record?.gp ?? 0) - ch.gp < SHAKE_UP_GAMES,
    intensity: gm.training?.intensity,
    grudges: Object.fromEntries(Object.entries(gm.grudges ?? {}).filter(([, g]) => g.year === gm.seasonYear).map(([id, g]) => [id, g.label])),
    press: season && season.year === gm.seasonYear ? pressFactors(gm.press?.boosts ?? [], season.year, currentDay(season)) : undefined,
    room: season && season.year === gm.seasonYear ? roomExtras(gm, season.year, currentDay(season), players.filter((p) => p.team === gm.teamTri).map((p) => p.id)) : undefined,
  });
}

/** Morale factors from what you've said to the media lately, per player (the latest of each kind). */
function pressFactors(boosts: { year: number; until: number; label: string; ids: Record<number, number> }[], year: number, day: number): Record<number, { label: string; delta: number }[]> {
  const out: Record<number, { label: string; delta: number }[]> = {};
  for (const b of boosts) {
    if (b.year !== year || day > b.until) continue;
    for (const [id, delta] of Object.entries(b.ids)) {
      const list = (out[Number(id)] ??= []);
      const i = list.findIndex((f) => f.label === b.label);
      if (i >= 0) list[i] = { label: b.label, delta }; else list.push({ label: b.label, delta });
    }
  }
  return out;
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
    // your team's chemistry is worth up to a rating point either way
    const chem = t.tri === gm.teamTri && gm.chemistry.year === season?.year ? chemistryAdj(gm.chemistry.value) : 0;
    for (const p of players) if (p.team === t.tri) ratingAdj.set(p.id, (ratingAdj.get(p.id) ?? 0) + (p.pos === "G" ? adj.goalie : adj.skater) + chem);
  }
  const injuryRisk = gm.teamTri ? { [gm.teamTri]: INJURY_RISK[gm.training?.intensity ?? "normal"] } : {};
  // playing hurt: a player rushed back from an injury plays below his rating until he'd have healed
  if (season) for (const [id, r] of Object.entries(season.rushed ?? {})) ratingAdj.set(+id, (ratingAdj.get(+id) ?? 0) - hurtPenalty(r, currentDay(season)));
  // your game plans by opponent; every AI club counter-plans against whoever it plays
  const plans = gm.teamTri ? { [gm.teamTri]: gm.gamePlans ?? {} } : {};
  const smart = new Set(LEAGUE.teams.map((t) => t.tri).filter((t) => t !== gm.teamTri));
  // line chemistry, every club: fit, time together and how each line has played (see lineChem.ts)
  const byId = new Map(players.map((p) => [p.id, p]));
  const lineChem = (kind: "F" | "D", ids: number[]) => {
    const ps = ids.map((id) => byId.get(id)).filter((p): p is LeaguePlayer => !!p);
    return ps.length === ids.length ? lineChemRating(lineChemistry(kind, ps, season?.unitAdv?.[unitKey(kind, ids)], season?.teamAdv?.[ps[0].team]).value) : 0;
  };
  return { lineups: gm.lineups, tactics, minors, ratingAdj, specialTeams: special, injuryRisk, plans, smart, lineChem };
}

function make(seed: number, year: number, legacyNights = false, marquee?: MarqueeGame[], marqueeFrom?: number): Season {
  const players = currentPlayers();
  const season = createSeason(players, LEAGUE.teams, year, seed, simContext(players, null), legacyNights, marquee, marqueeFrom);
  season.track = useGm.getState().teamTri ?? undefined; // keep box scores for your games
  return season;
}

// --- persistence -------------------------------------------------------------

const ENDED = ["REG", "OT", "SO"] as const;
type CompactResult = [home: number, away: number, ended: 0 | 1 | 2] | 0;

interface SavedSeason {
  v: 1;
  nights?: 2; // the schedule's dates share out back-to-backs (older saves keep their original dates)
  marquee?: MarqueeGame[]; // the outdoor games and Global Series the schedule was built around (older saves have none)
  marqueeFrom?: number; // they came in mid-season: games moved for them only from this night on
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
  streaks?: Season["streaks"];
  track?: string;
  playoffStats?: Season["playoffStats"];
  familiarity?: Season["familiarity"];
  planLog?: Season["planLog"];
  injuryLog?: Season["injuryLog"];
  suspensions?: Season["suspensions"];
  rushed?: Season["rushed"];
  teamAdv?: Season["teamAdv"];
  unitAdv?: Season["unitAdv"];
  starts?: Season["starts"];
  startCount?: Season["startCount"];
  goalieRun?: Season["goalieRun"];
  goalieCall?: Season["goalieCall"];
  liveTries?: Season["liveTries"]; // live games started and not finished (a reload starts them again with a new seed)
}

/** Write the season to the save (saveStore.ts). Never throws; a failed save is shown on the page. */
export function saveSeason() {
  if (!current) return;
  const { epoch, season: s } = current;
  // the season's rulings, kept apart from the season itself so the next one can inherit them
  if (s.suspensions?.length && s.year === useGm.getState().seasonYear) useGm.setState({ suspensionCarry: { year: s.year, list: s.suspensions } });
  const data: SavedSeason = {
    v: 1, ...(s.nights ? { nights: s.nights } : {}), ...(s.marquee ? { marquee: s.marquee } : {}), ...(s.marqueeFrom != null ? { marqueeFrom: s.marqueeFrom } : {}), epoch, year: s.year, seed: s.seed, nextGame: s.nextGame, phase: s.phase,
    results: s.schedule.map((g) => (g.result ? [g.result.homeGoals, g.result.awayGoals, ENDED.indexOf(g.result.endedIn) as 0 | 1 | 2] : 0)),
    records: s.records, playerStats: s.playerStats, injuries: s.injuries, playoffs: s.playoffs,
    boxes: s.boxes, track: s.track, playoffStats: s.playoffStats, streaks: s.streaks, familiarity: s.familiarity, planLog: s.planLog, injuryLog: s.injuryLog, suspensions: s.suspensions, rushed: s.rushed,
    teamAdv: s.teamAdv, unitAdv: s.unitAdv,
    starts: s.starts, startCount: s.startCount, goalieRun: s.goalieRun, goalieCall: s.goalieCall,
    ...(s.liveTries ? { liveTries: s.liveTries } : {}),
  };
  try { saveStorage.setItem(SEASON_SAVE_KEY, JSON.stringify(data)); } catch { /* storage full or blocked — keep playing */ }
}

function loadSeason(epoch: number, year: number): Season | null {
  let data: SavedSeason;
  try {
    const raw = saveStorage.getItem(SEASON_SAVE_KEY);
    if (!raw) return null;
    data = JSON.parse(raw);
  } catch { return null; }
  if (data?.v !== 1 || data.epoch !== epoch || data.year !== year) return null;

  const season = make(data.seed, data.year, data.nights !== 2, data.marquee, data.marqueeFrom);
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
  season.streaks = data.streaks ?? {};
  season.playoffStats = data.playoffStats ?? {};
  if (data.track) season.track = data.track;
  if (data.familiarity) season.familiarity = data.familiarity;
  if (data.planLog) season.planLog = data.planLog;
  if (data.injuryLog) season.injuryLog = data.injuryLog;
  if (data.suspensions) season.suspensions = data.suspensions;
  if (data.teamAdv) season.teamAdv = data.teamAdv;
  if (data.unitAdv) season.unitAdv = data.unitAdv;
  if (data.starts) season.starts = data.starts;
  if (data.startCount) season.startCount = data.startCount;
  if (data.goalieRun) season.goalieRun = data.goalieRun;
  if (data.goalieCall) season.goalieCall = data.goalieCall;
  if (data.rushed) season.rushed = data.rushed;
  if (data.liveTries) season.liveTries = data.liveTries;
  if (!data.marquee) addMarqueeMidSeason(season);
  return season;
}

/**
 * A season saved before the outdoor games and Global Series: they join it from
 * the next night with no games played yet, for the events still far enough
 * off (the night before an outdoor game free, a Global Series club's travel
 * days still ahead). Games already played, and the rest of tonight's, stay
 * where they are, so the saved results keep lining up; the save remembers
 * the night, and every reload rebuilds the schedule the same way.
 */
export function addMarqueeMidSeason(season: Season) {
  if (season.marquee || season.phase !== "regular") return;
  const next = season.schedule[season.nextGame];
  if (!next) return;
  const firstTonight = season.schedule.findIndex((g) => g.day === next.day);
  const from = firstTonight === season.nextGame ? next.day : next.day + 1;
  const all = eventsFor(season.year);
  const groups = new Map<string, MarqueeGame[]>();
  for (const e of all) { const k = e.kind === "global" ? `global-${e.city}` : e.id; (groups.get(k) ?? groups.set(k, []).get(k)!).push(e); }
  const events = [...groups.values()].filter((g) => g.every((e) => e.day - (e.kind === "global" ? GLOBAL_TRAVEL : 1) >= from)).flat();
  if (!events.length) return;
  season.schedule = placeMarquee(season.schedule, events, season.year, from);
  season.marquee = events;
  season.marqueeFrom = from;
}

// --- access ------------------------------------------------------------------

/** The season for this epoch: the one in memory, else the saved one, else a new one. */
export function getSeason(epoch: number, year: number): Season {
  if (!current || current.epoch !== epoch) {
    const saved = loadSeason(epoch, year);
    const last = current?.season;
    current = { epoch, season: saved ?? make(year * 1000 + 1, year, false, eventsFor(year)) };
    if (!saved) {
      // a new season: suspensions still to serve come with it, and last season's make repeat offenders
      const carry = last && last.year === year - 1 ? { year: last.year, list: last.suspensions } : useGm.getState().suspensionCarry;
      if (carry && carry.year === year - 1) { const s = carryOver(carry.list, carry.year, year); if (s.length) current.season.suspensions = s; }
    }
  }
  return current.season;
}

/** Throw away the current season and start a fresh one with a random seed. */
export function newSeason(epoch: number, year: number): Season {
  current = { epoch, season: make(Math.floor(Math.random() * 1e6), year, false, eventsFor(year)) };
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
  const gmNow = useGm.getState();
  const wantsOut = [...new Set([...Object.values(gmNow.holdouts ?? {}).filter((h) => h.team === gmNow.teamTri && (h.kind === "refuses" || h.kind === "suspended")).map((h) => h.id), ...Object.values(gmNow.demands ?? {}).filter((d) => d.team === gmNow.teamTri).map((d) => d.id), ...(morale ? [...morale].filter(([, m]) => wantsTrade(m.score)).map(([id]) => id) : []), ...publicRequests(gmNow)])];
  const phase = offseason ? "offseason" : "season";
  const day = season ? currentDay(season) : 0;
  gm.runAiTrades({ phase, day, records: season?.records }); // AI clubs deal with each other first
  useGm.getState().refreshOffers({ phase, day, records: season?.records, wantsOut, terms: tradeTerms(useGm.getState(), season) });
}

/** Apply the latest rosters, call-ups, lineups and tactics before simming more games. */
export function syncSeason(season: Season) {
  const players = currentPlayers();
  refreshSimTeams(season, players, simContext(players, season));
  season.track = useGm.getState().teamTri ?? undefined;
  season.intensity = intensityMap(useGm.getState().rivalry); // rivalry games run chippier
  season.out = new Set(Object.values(useGm.getState().holdouts ?? {}).map((h) => h.id)); // holdouts and suspensions don't play
  for (const id of ltirOut(season)) season.out.add(id); // still on LTIR: healed but not activated, or out for the season (no playoffs)
  // the medical side: each club's staff, and each player's age and durability
  const gm = useGm.getState();
  season.medical = Object.fromEntries(LEAGUE.teams.map((t) => { const st = staffFor(gm, t.tri); return [t.tri, medicalOf(st.trainer?.rating ?? VACANT, st.strength?.rating ?? VACANT)]; }));
  season.injuryWeight = new Map(players.map((p) => [p.id, ((p.age ?? 27) >= 35 ? 1.45 : (p.age ?? 27) >= 32 ? 1.25 : (p.age ?? 27) <= 21 ? 0.9 : 1) * durabilityOf(p.id)]));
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
 * A live game's seed: the first time it's the game's own; started again (the
 * page was reloaded mid-game) it's a different one, so reloading can't replay
 * a game you didn't like event for event. The count is saved with the season.
 */
const seeded = <T extends { seed: number }>(setup: T, n: number): T => (n === 0 ? setup : { ...setup, seed: (Math.imul(setup.seed ^ 0x2f6b9a1d, 2654435761) + n * 97) >>> 0 });
function reseed<T extends { seed: number }>(s: Season, key: string, setup: T): { setup: T; tries: number } {
  const n = s.liveTries?.[key] ?? 0;
  s.liveTries = { ...(s.liveTries ?? {}), [key]: n + 1 };
  return { setup: seeded(setup, n), tries: n };
}

/**
 * A live game survives a reload (beta review B-09): its seed and every call either bench made, at the step of
 * the game it was made, are saved as they happen (apart from the season, so it's a small write), with how far
 * you'd watched. The two clubs as they took the ice are saved once, at the start: the day's waivers, call-ups and
 * signings run after the puck drops, so rebuilt from the save they'd dress differently. Started again, it's
 * rebuilt call for call and picks up at the last faceoff you saw.
 */
interface LiveSave { epoch: number; year: number; key: string; tries: number; calls: [number, string, unknown[]][]; shown: number; aiBreaks?: number[] }
/** What startGame was given: the clubs as dressed, the seed, who's hurt, the occasion. */
interface LiveSetup { home: SimTeam; away: SimTeam; seed: number; hurt?: Set<number>; intensity?: number; cond?: GameConditions }
const LIVE_SAVE_KEY = SEASON_SAVE_KEY + ".live";
const LIVE_SETUP_KEY = SEASON_SAVE_KEY + ".liveSetup";
// JSON with the Maps and Sets a club is built from
const packSetup = (v: LiveSetup) => JSON.stringify({ home: v.home, away: v.away, seed: v.seed, hurt: v.hurt, intensity: v.intensity, cond: v.cond }, (_, x) => (x instanceof Map ? { __map: [...x] } : x instanceof Set ? { __set: [...x] } : x));
const unpackSetup = (t: string): LiveSetup => JSON.parse(t, (_, x) => (x && typeof x === "object" && "__map" in x ? new Map(x.__map) : x && typeof x === "object" && "__set" in x ? new Set(x.__set) : x));
const CALLS = ["setTactics", "setShadow", "callGoalie", "changeGoalie", "decideChallenge", "callTimeout", "setShooters", "resume"] as const;
let liveSave: LiveSave | null = null;
let liveWritten = -Infinity; // the watched clock last written
function writeLive(now = false) {
  if (!liveSave || (!now && liveSave.shown - liveWritten < 10)) return; // every 10 seconds of game clock you watch, and every call
  liveWritten = liveSave.shown;
  try { saveStorage.setItem(LIVE_SAVE_KEY, JSON.stringify(liveSave)); } catch { /* not saved: a reload starts the game over */ }
}
if (typeof window !== "undefined") for (const ev of ["pagehide", "beforeunload"]) window.addEventListener(ev, () => writeLive(true)); // and on the way out
function dropLive() { liveSave = null; try { saveStorage.removeItem(LIVE_SAVE_KEY); saveStorage.removeItem(LIVE_SETUP_KEY); } catch { /* fine */ } }
/** The saved game to pick up, if it's this one (same season, and not started again since). */
function savedLive(s: Season, key: string): (LiveSave & { setup: LiveSetup }) | null {
  let ls: LiveSave | null = null, setup: LiveSetup;
  try { ls = JSON.parse(saveStorage.getItem(LIVE_SAVE_KEY) ?? "null"); setup = unpackSetup(saveStorage.getItem(LIVE_SETUP_KEY) ?? "null"); } catch { return null; }
  if (!ls || !setup?.home || !current || ls.epoch !== current.epoch || ls.year !== s.year || ls.key !== key || (s.liveTries?.[key] ?? 0) !== ls.tries + 1) return null;
  return { ...ls, setup };
}
/** Rebuild a saved live game as it stood: the same clubs and seed, every call replayed at its step. */
function replayCalls(sim: GameSim, calls: LiveSave["calls"]) {
  const m = sim as unknown as Record<string, (...a: unknown[]) => unknown>;
  for (const [step, name, args] of calls) { sim.replayTo(step); m[name](...args); }
}
/** Play a live game out from where it stands. */
function playOut(sim: GameSim) { while (!sim.done) { sim.resume(); sim.advance(Infinity); } return sim.result!; }

/**
 * A live game left partway (Back, or a reload) and not picked up: whatever sims it next plays it out from where you
 * left it, your calls and all, the way leaving it does. It used to be thrown out for a new game, a free do-over when
 * you were losing (beta review B-70). A sim that doesn't reach it leaves it saved.
 */
function holdSaved(s: Season) {
  delete s.held;
  const you = useGm.getState().teamTri;
  let key = "";
  try { key = (JSON.parse(saveStorage.getItem(LIVE_SAVE_KEY) ?? "null") as LiveSave | null)?.key ?? ""; } catch { return; }
  const saved = you && key ? savedLive(s, key) : null;
  if (!you || !saved) return;
  if (key.startsWith("g")) {
    const game = s.schedule.find((g) => `g${g.id}` === key);
    if (!game || game.result || (game.homeTri !== you && game.awayTri !== you)) return;
    s.held = { key, play: () => {
      const setup = { ...prepareGame(s, game), ...saved.setup };
      const sim = startGame(setup.home, setup.away, setup.seed, setup.hurt, setup.intensity, undefined, setup.cond);
      sim.holdAtBreaks(); sim.coachChallenges(game.homeTri === you ? "home" : "away"); sim.ownTimeout(game.homeTri === you ? "home" : "away");
      replayCalls(sim, saved.calls);
      const res = playOut(sim);
      dropLive();
      recordGame(s, game, setup, res);
      return res;
    } };
  } else {
    s.held = { key, play: () => {
      const setup = { ...simPlayoffNightExcept(s, you, false)!, ...saved.setup };
      const sim = startGame(setup.home, setup.away, setup.seed, setup.hurt, setup.intensity, PLAYOFF_OT);
      sim.holdAtBreaks(); sim.coachChallenges(setup.homeTri === you ? "home" : "away"); sim.ownTimeout(setup.homeTri === you ? "home" : "away");
      replayCalls(sim, saved.calls);
      const res = playOut(sim);
      dropLive();
      recordSeriesGame(s, setup, res);
      return res;
    } };
  }
}

/** Is your game tonight one you'd started and can pick up? */
export function canResumeLive(gameKey: string): boolean { const s = current?.season; return !!s && !!savedLive(s, gameKey); }
/** Your game, if the day the season's on has one still to play (in the playoffs, every day your series goes on does). */
export interface GameDay { opp: string; home: boolean; begun: boolean; what: string /* "Game 4", or the playoff round's own */; start: () => LiveGame | null }
export function gameDayOf(season: Season, you: string): GameDay | null {
  if (season.phase === "regular") {
    const mine = season.schedule.filter((g) => g.homeTri === you || g.awayTri === you), i = mine.findIndex((g) => !g.result), g = mine[i];
    if (!g || g.day !== currentDay(season)) return null;
    const home = g.homeTri === you, what = `Game ${i + 1}`;
    return { opp: home ? g.awayTri : g.homeTri, home, begun: canResumeLive(`g${g.id}`), what, start: () => startLiveGame(g.id, `${what}, ${home ? "home" : "away"}`) };
  }
  const po = season.phase === "playoffs" ? season.playoffs : undefined;
  if (!po || po.champion) return null;
  const round = po.rounds[po.currentRound], s = round.find((x) => (x.high === you || x.low === you) && !x.winner);
  if (!s) return null;
  const n = s.games.length;
  return { opp: s.high === you ? s.low : s.high, home: homeOf(s, n) === you, begun: canResumeLive(`p${po.currentRound}-${round.indexOf(s)}-${n}`), what: `${po.roundNames[po.currentRound]}, game ${n + 1}`, start: startLivePlayoff };
}
/** The other bench adjusts once an intermission (its calls are saved like yours, so picked up mid-break it doesn't do it twice). */
export function otherBenchAtBreak(period: number, adjust: () => void) {
  if (liveSave?.aiBreaks?.includes(period)) return;
  adjust();
  if (liveSave) { liveSave.aiBreaks = [...(liveSave.aiBreaks ?? []), period]; writeLive(true); }
}
/** How far you've watched (the playback reports it; saved every 10 seconds of game clock). */
export function noteLiveClock(clock: number) {
  if (!liveSave || clock <= liveSave.shown) return;
  // a goal you've just seen is saved at once (picked up, you'd see it again otherwise)
  const goal = !!live?.sim.liveEvents.some((e) => e.type === "goal" && e.clock > liveWritten && e.clock <= clock);
  liveSave.shown = clock;
  writeLive(goal);
}
/** Start (or pick up) the live sim: replay any saved calls, then record new ones as they're made. */
function liveSim(sim: GameSim, save: LiveSave, resumed: boolean, setup: LiveSetup): number | undefined {
  if (!resumed) try { saveStorage.setItem(LIVE_SETUP_KEY, packSetup(setup)); } catch { /* not saved: a reload starts the game over */ }
  const m = sim as unknown as Record<string, (...a: unknown[]) => unknown>;
  if (resumed) replayCalls(sim, save.calls);
  let inCall = false;
  for (const name of CALLS) {
    const call = m[name].bind(sim);
    m[name] = (...args: unknown[]) => {
      if (liveSave === save && !inCall) { save.calls.push([sim.stepCount, name, args]); writeLive(true); }
      inCall = true; try { return call(...args); } finally { inCall = false; } // (one call's own calls aren't saved twice: resume() settles a review)
    };
  }
  liveSave = save; writeLive(true);
  if (!resumed || save.shown <= 0) return undefined;
  sim.advance(save.shown + 1); // (and what follows a goal at that second: the faceoff it resumes at)
  return save.shown;
}

/** A game of yours being coached live: the league has played up to it, and it's held open until it ends. */
export interface LiveGame { sim: GameSim; home: string; away: string; you: CoachSide; label: string; playoff: boolean; record: (s: Season) => void; resumeAt?: number; venue?: string /* an outdoor or Global Series game's own */; outdoor?: StadiumForUnity /* and the stadium it's in, as the 3D view builds it */ }
let live: LiveGame | null = null;
export const liveGame = () => live;
// leaving the page mid-game loses it: the browser asks first (not the desktop app, where this would silently stop the window closing)
if (typeof window !== "undefined" && !(window as { nhlDesktop?: unknown }).nhlDesktop) {
  window.addEventListener("beforeunload", (e) => { if (live && !live.sim.done) { e.preventDefault(); e.returnValue = ""; } });
}

/**
 * Coach one of your scheduled games live: play the league up to that night
 * and the night's other games, then hand back your game, ready for the
 * opening faceoff. It counts like any other once it ends (`finishLiveGame`).
 */
export function startLiveGame(gameId: number, label: string): LiveGame | null {
  const you = useGm.getState().teamTri;
  if (!you) return null;
  simWith((s) => {
    const game = s.schedule.find((g) => g.id === gameId);
    if (!game || game.result) return;
    while (s.phase === "regular" && currentDay(s) < game.day) simDay(s);
    if (s.phase !== "regular") return;
    for (let i = s.nextGame; i < s.schedule.length && s.schedule[i].day === game.day; i++) if (s.schedule[i] !== game) simScheduledGame(s, s.schedule[i]);
    const key = `g${game.id}`, saved = savedLive(s, key);
    const { setup, tries } = saved ? { setup: { ...prepareGame(s, game), ...saved.setup }, tries: saved.tries } : reseed(s, key, prepareGame(s, game));
    const sim = startGame(setup.home, setup.away, setup.seed, setup.hurt, setup.intensity, undefined, setup.cond);
    sim.holdAtBreaks();
    sim.coachChallenges(game.homeTri === you ? "home" : "away"); sim.ownTimeout(game.homeTri === you ? "home" : "away"); // challenges against you are your call
    const resumeAt = liveSim(sim, saved ?? { epoch: current!.epoch, year: s.year, key, tries, calls: [], shown: 0 }, !!saved, setup);
    const mq = marqueeOf(s, game);
    const scene = mq ? `. ${mq.name} at ${mq.venue}, ${mq.city}: ${weatherLine(mq, weatherFor(mq, s.seed))}` : "";
    live = { sim, home: game.homeTri, away: game.awayTri, you: game.homeTri === you ? "home" : "away", label: label + scene, playoff: false, resumeAt, venue: mq ? `${mq.name}, ${mq.venue}, ${mq.city}` : undefined, outdoor: mq?.outdoor ? stadiumForUnity(mq, weatherFor(mq, s.seed), s.year) : undefined,
      record: (s2) => { recordGame(s2, game, setup, sim.result!); simDay(s2); } };
  });
  return live;
}

/** The season as it stands before a live game is recorded: both clubs' records and everyone's totals, for the broadcast's graphics. */
export function seasonBefore(g: LiveGame): SeasonSoFar | undefined {
  const s = peekSeason();
  if (!s) return undefined;
  const out: SeasonSoFar = { playoffs: g.playoff, venue: g.venue, outdoor: g.outdoor, records: {}, players: {}, goalies: {} };
  const gm = useGm.getState(), everyone = effectivePlayers(gm); out.captains = {};
  for (const tri of [g.home, g.away]) { const c = captaincyFor(gm, tri, everyone.filter((p) => p.team === tri)).captain; if (c != null) out.captains[tri] = c; }
  if (!g.playoff) for (const tri of [g.home, g.away]) { const r = s.records[tri]; if (r?.gp) out.records[tri] = `${r.w}-${r.l}-${r.otl}`; }
  for (const p of Object.values(g.playoff ? s.playoffStats : s.playerStats)) {
    if (p.team !== g.home && p.team !== g.away) continue;
    out.players[p.id] = { g: p.g, a: p.a };
    if (p.pos === "G" && p.gWins + p.gLosses + p.gOtl > 0) out.goalies[p.id] = g.playoff ? `${p.gWins}-${p.gLosses + p.gOtl}` : `${p.gWins}-${p.gLosses}-${p.gOtl}`;
  }
  return out;
}

/** What the commentators could say about the season, going into a live game. */
export function talkBefore(g: LiveGame): Topic[] {
  const s = peekSeason();
  return s ? leagueTopics(s, g.home, g.away, g.playoff, heatOf(useGm.getState().rivalry ?? FRESH_RIVALRY, g.home, g.away)) : [];
}

/** What it would take tonight to win the Cup: whoever's a win away from it in the final, and whose hands it'd go to (the captain; the oldest man in the room; whoever's carried them this spring). */
export function cupNight(g: Pick<LiveGame, "home" | "away" | "playoff">): CupNight | undefined {
  const s = peekSeason(), final = g.playoff ? s?.playoffs?.rounds[3]?.[0] : undefined;
  if (!s || !final || final.winner || ![final.high, final.low].includes(g.home) || ![final.high, final.low].includes(g.away)) return undefined;
  const wins = [final.high, final.low].filter((t) => (t === final.high ? final.highWins : final.lowWins) === 3);
  if (!wins.length) return undefined;
  const gm = useGm.getState(), everyone = effectivePlayers(gm), hands: Record<string, number[]> = {};
  for (const tri of [g.home, g.away]) {
    const room = everyone.filter((p) => p.team === tri), c = captaincyFor(gm, tri, room);
    const oldest = room.filter((p) => p.pos !== "G").sort((a, b) => (b.age ?? 0) - (a.age ?? 0)).slice(0, 3).map((p) => p.id);
    const carried = Object.values(s.playoffStats ?? {}).filter((p) => p.team === tri).sort((a, b) => b.p - a.p).slice(0, 4).map((p) => p.id);
    hands[tri] = [...new Set([...(c.captain != null ? [c.captain] : c.alternates), ...oldest.slice(0, 1), ...carried, ...c.alternates, ...oldest])];
  }
  return { wins, hands };
}

/** Coach tonight's playoff game live (the other series play their games first). */
export function startLivePlayoff(): LiveGame | null {
  const you = useGm.getState().teamTri;
  if (!you) return null;
  simWith((s) => {
    // started before (a reload): the night's other games are already played
    const mine = simPlayoffNightExcept(s, you, false);
    const keyOf = (n: { roundIdx: number; seriesIdx: number; g: number }) => `p${n.roundIdx}-${n.seriesIdx}-${n.g}`;
    const night = mine && (s.liveTries?.[keyOf(mine)] ?? 0) > 0 ? mine : simPlayoffNightExcept(s, you);
    if (!night) { finishPlayoffNight(s); return; }
    const key = keyOf(night), saved = savedLive(s, key);
    const { setup, tries } = saved ? { setup: { ...night, ...saved.setup }, tries: saved.tries } : reseed(s, key, night);
    const sim = startGame(setup.home, setup.away, setup.seed, setup.hurt, setup.intensity, PLAYOFF_OT);
    sim.holdAtBreaks();
    sim.coachChallenges(setup.homeTri === you ? "home" : "away"); sim.ownTimeout(setup.homeTri === you ? "home" : "away");
    const resumeAt = liveSim(sim, saved ?? { epoch: current!.epoch, year: s.year, key, tries, calls: [], shown: 0 }, !!saved, setup);
    live = { sim, home: setup.homeTri, away: setup.awayTri, you: setup.homeTri === you ? "home" : "away", label: `${s.playoffs!.roundNames[setup.roundIdx]}, game ${setup.g + 1}`, playoff: true, resumeAt,
      record: (s2) => { recordSeriesGame(s2, setup, sim.result!); finishPlayoffNight(s2); } };
  });
  return live;
}

/**
 * The live game's screen is gone without it being closed (the browser's Back): save where it stands and let it go, as a
 * reload does, so "Pick up your live game" opens it again instead of playing it out (beta review B-69).
 */
export function leaveLiveGame(g: LiveGame) {
  if (live !== g || g.sim.done) return; // closed, finished, or another game since
  writeLive(true);
  liveSave = null;
  live = null;
}

/** The live game is over (or you closed it): play out whatever's left and count it. */
export function finishLiveGame() {
  const g = live;
  if (!g) return;
  live = null;
  dropLive(); // it counts now: nothing to pick up
  playOut(g.sim);
  simWith((s) => g.record(s));
}

/**
 * Run some simulation on the season in progress, with everything that goes
 * around it: apply the latest roster/lineup/tactics, trigger the trade deadline
 * if we've passed it, save, and let the league make its moves and calls.
 */
/** How much of the regular season is still to play (1 on opening night, 0 at the end). */
export const seasonLeftOf = (s: Season) => (s.totalDays ? Math.max(0, 1 - currentDay(s) / s.totalDays) : 1);

/** Bumps after every sim, so any screen showing the season (the top bar, Home) redraws. */
export const useSeasonTick = create<{ n: number }>(() => ({ n: 0 }));

export function simWith(fn: (s: Season) => void, inside = false) {
  if (!inside && useSimProgress.getState().now) return; // a long sim is still going
  const end = simStart();
  if (!end) return;
  fn(end.season);
  end.finish();
}

/** A long sim, a step at a time: does the next bit and says whether there was any left to do. */
export type SimStep = (s: Season) => boolean;
/** Day by day until the morning of `end`, or the end of the regular season. */
export const toDay = (end: number): SimStep => (s) => { if (s.phase !== "regular" || currentDay(s) >= end) return false; simDay(s); return true; };
const toTheCup: SimStep = (s) => { if (!s.playoffs || s.playoffs.champion) return false; simPlayoffRound(s); return true; };
export { toTheCup };

/** How far a long sim has got, for the panel that shows it (null: nothing running). `shown` once it's gone on long enough to be worth showing. */
export const useSimProgress = create<{ now: { label: string; pct: number | null; shown: boolean } | null }>(() => ({ now: null }));
/** Let the browser draw (and not wait its turn as a timer would in a tab you've left). */
const breathe = () => new Promise<void>((done) => { const c = new MessageChannel(); c.port1.onmessage = () => { c.port1.close(); done(); }; c.port2.postMessage(0); });

/** Run a long job in slices, showing where it's got to: `step` does a bit and gives false when it's done; `where` names the spot. */
export async function inSlices(step: () => boolean, where: () => { label: string; pct: number | null }, last?: () => void) {
  if (useSimProgress.getState().now) return;
  const began = performance.now();
  let drawn = began;
  const draw = async (w: { label: string; pct: number | null }) => { useSimProgress.setState({ now: { ...w, shown: performance.now() - began > 200 } }); await breathe(); drawn = performance.now(); };
  useSimProgress.setState({ now: { ...where(), shown: false } });
  try {
    while (step()) if (performance.now() - drawn > 40) await draw(where());
    if (last) { if (performance.now() - began > 200) { await draw({ label: "Wrapping up", pct: 100 }); if (typeof requestAnimationFrame === "function" && !document.hidden) await new Promise((r) => requestAnimationFrame(r)); } last(); }
  } finally { useSimProgress.setState({ now: null }); }
}

/** `simWith` for a long sim: the date moves on screen while the days go by. */
export async function simLong(step: SimStep, endDay?: number) {
  if (useSimProgress.getState().now) return;
  const run = simStart();
  if (!run) return;
  const { season } = run, from = currentDay(season), to = Math.min(endDay ?? Infinity, season.totalDays);
  await inSlices(() => step(season), () => season.phase === "regular"
    ? { label: fmtDay(season.year, currentDay(season), true), pct: to > from ? Math.min(100, ((currentDay(season) - from) / (to - from)) * 100) : null }
    : { label: season.playoffs?.roundNames[season.playoffs.currentRound] ?? "The playoffs", pct: null }, run.finish);
}

/** What comes before any sim, and (as `finish`) all that follows from it. */
function simStart(): { season: Season; finish: () => void } | null {
  const season = current?.season;
  if (!season) return null;
  if (live) finishLiveGame(); // a game left open counts before anything else is played
  ensureOwnerGoals(); // the owner's expectations are set before the first puck drops
  syncReserve(season); // healed players you've made room for are back tonight
  syncSeason(season);
  const before = snapshot(season);
  const wasRegular = season.phase === "regular";
  // the puck drops: from here your roster only changes when you move someone (and waivers apply)
  if (wasRegular) useGm.getState().lockRoster();
  // simming on from the morning of deadline day: the rest of the day plays out first
  if (wasRegular && currentDay(season) === deadlineDay(season.year)) finishDeadline(season);
  holdSaved(season); // a live game left partway is played out from there if this reaches it
  return { season, finish: () => simFinish(season, before, wasRegular) };
}

function simFinish(season: Season, before: SimSnapshot | null, wasRegular: boolean) {
  delete season.held;
  // the waiver wire: claims settle and AI clubs waive players as the days pass
  if (wasRegular) useGm.getState().processWaivers({ day: currentDay(season), records: season.records, gpOf: (id) => season.playerStats[id]?.gp ?? 0 });
  // the free-agent market stays open: AI clubs riddled with injuries sign someone to fill in
  if (wasRegular && season.phase === "regular") useGm.getState().ensureFreeAgents();
  if (wasRegular && season.phase === "regular") useGm.getState().aiInSeasonSignings({ day: currentDay(season), out: injuredSet(season, currentDay(season)), seasonLeft: seasonLeftOf(season) });
  afterScouting(season); // pro scouting: reports that are due come in
  afterMedical(season); // injuries: LTIR placements and returns, setbacks
  afterRoom(season, myTeamMorale(season)); // the locker room: grievances escalate, promises come due, departures ripple
  afterAhl(season); // the AHL plays up to the same day (or its playoffs alongside the NHL's)
  afterArcs(season); // development arcs: mid-season breakouts and veterans hitting the wall
  afterAgents(season); // agents: holdouts, players who won't re-sign, the December 1 RFA deadline
  afterDesk(season); // the trade deadline: rumours and early deals, deadline day opens on the morning, or plays out if simmed past
  saveSeason();
  closeSeason(season); // season over: awards, the record book, career lines
  runOwnerCheckIn(season); // a third and two-thirds of the way in: the owner weighs the results so far (and can fire you)
  runOwnerReview(season); // season over: the owner reviews your year
  afterReview(season); // your career: the job market if you're out, a contract extension, other clubs calling
  refreshTradeOffers();
  afterSim(before, season); // injuries, milestones, results and the like go to your inbox
  afterBreak(season); // the midseason break: rosters three weeks out, then the event itself
  afterProspects(season); // the prospect pipeline: the World Juniors, monthly reports, rights deadlines
  afterFarm(season); // the development staff's notes on each player in your system
  afterMarquee(season); // the outdoor games and Global Series: the slate, previews, results, a lift for your players
  afterStory(before, season); // rivalries heat up from the games and series played
  afterFrontOffice(season); // AI clubs on the hot seat may fire their coaches
  afterNews(before, season); // Around the League: big nights, streaks, injuries, milestones, weekly columns
  afterPress(before, season); // press conferences, fan mood and the beat writers' headlines
  keepYearbook(season); // season over, and everything about it told: its yearbook
  if (wasRegular) { trackChemistry(season); updateRankings(season, season.phase !== "regular"); } // a final ranking when the regular season ends
  useSeasonTick.setState((t) => ({ n: t.n + 1 }));
}

/** Chemistry drifts with results and the room's mood; reshuffled lines knock it down. */
function trackChemistry(season: Season) {
  const gm = useGm.getState();
  const tri = gm.teamTri;
  if (!tri) return;
  const players = currentPlayers();
  const minors = minorsSet(players, gm.assignments, tri);
  const lineup = gm.lineups[tri] ?? autoLineupFor(players, tri, minors);
  const rec = season.records[tri];
  const morale = myTeamMorale(season, players);
  const scores = morale ? [...morale.values()].map((m) => m.score) : [];
  gm.updateChemistry({
    year: season.year, day: currentDay(season), lineup,
    nhlIds: players.filter((p) => p.team === tri && !minors.has(p.id)).map((p) => p.id),
    ptsPct: rec && rec.gp >= 5 ? rec.pts / (2 * rec.gp) : null,
    avgMorale: scores.length ? scores.reduce((a, b) => a + b, 0) / scores.length : null,
  });
}

/** Your pick in goal for a coming game (null: leave it to the coach). */
export function setGoalieCall(gameId: number, id: number | null) {
  if (!current) return;
  const s = current.season;
  if (id == null) { if (s.goalieCall?.game === gameId) delete s.goalieCall; }
  else s.goalieCall = { game: gameId, id };
  saveSeason();
}

// A traded player takes his injury with him (beta review B-37): when a player's club changes, so does his injury record's.
// (Opening-day LTIR relief is the old club's: the trade drops it, and the new club can put him on LTIR itself.)
useGm.subscribe((s, prev) => {
  if (s.rosters === prev.rosters || !current) return;
  const inj = current.season.injuries;
  let changed = false;
  for (const [k, tri] of Object.entries(s.rosters)) {
    if (prev.rosters[Number(k)] === tri) continue;
    const i = inj[Number(k)];
    if (i && i.team !== tri) { inj[Number(k)] = { ...i, team: tri }; changed = true; }
  }
  if (changed) saveSeason();
});

/**
 * A new career gets a league of its own (beta review B-50): without this, every new career with a club replays the
 * same season (the first season's seed is fixed). Called when you pick your club, before a game has been played.
 */
export function freshLeague() {
  if (leagueUnderway()) return; // a career already under way keeps its league
  const gm = useGm.getState();
  newSeason(gm.seasonEpoch, gm.seasonYear);
}

/** Has this career's league been played in: a finished season, or a game this one? */
export function leagueUnderway(): boolean {
  const gm = useGm.getState();
  if (gm.history.length) return true;
  const s = peekSeason();
  return !!s && (s.year !== gm.seasonYear || s.nextGame > 0);
}
