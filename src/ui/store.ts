/**
 * Global GM state: your team, custom lineups, trade-driven roster changes, and
 * the offseason (player development + the draft). Everything composes into the
 * live player pool via league.ts `allPlayers`.
 */
import { create } from "zustand";
import { START_TRUST, FIRED_BELOW, type OwnerGoals, type OwnerReview } from "../engine/owner.ts";
import type { InboxMessage } from "./inboxTypes.ts";
import { openTalk, respond, type Talk, type TalkKind, type Terms } from "../engine/negotiation.ts";
import { waiverExempt, claimChance, claimWinner, aiWaiverCandidate, USER_WAIVER_DAYS, AI_WAIVER_DAYS, type WaiverEntry, type WaiverResult } from "../engine/waivers.ts";
import { defaultStaff, coachMarket, devChance, staffPayroll, extensionSalary, ROLES, type Coach, type Staff, type StaffRole } from "../engine/coaches.ts";
import { DEFAULT_STAFF_BUDGET } from "../engine/owner.ts";
import { persist } from "zustand/middleware";
import { useShallow } from "zustand/react/shallow";
import type { Lineup, Contract } from "../engine/types.ts";
import type { Tactics } from "../engine/tactics.ts";
import type { LeaguePlayer } from "../engine/roster.ts";
import { allPlayers, teamByTri } from "./league.ts";
import { generateProspectClass } from "../engine/offseason/prospects.ts";
import { runLottery, aiSelect, type DraftPickMade, type Lottery } from "../engine/offseason/draft.ts";
import { scoutReport, perceivedValue, aiPerceivedValue, SCOUT_BUDGET, MAX_SCOUT_LEVEL } from "../engine/offseason/scouting.ts";
import { devDelta, retires } from "../engine/offseason/development.ts";
import { faAsk, aiResign, aiSignMarket, overflowRetirees, lapsedContract, extensionContract, maxExtensionYears, clauseFor, FA_TEAM, type MarketTeam } from "../engine/offseason/freeagency.ts";
import { valueOfPlayer, generatePicks } from "../engine/trades.ts";
import { makeOffers, offerStillValid, type TradeOffer, type OfferContext } from "../engine/season/offers.ts";
import { makeAiTrades, type LeagueTransaction } from "../engine/season/aiTrades.ts";
import { LEAGUE } from "./league.ts";
import { generateDeadlineTrades, type DeadlineDeal } from "../engine/season/deadline.ts";
import type { SeasonAwards } from "../engine/season/awards.ts";
import type { TeamRecord, SeasonPlayerStat } from "../engine/season/types.ts";
import { capForYear, salaryScale, buyoutTerms, LEAGUE_MIN, formatCap } from "../engine/contracts.ts";
import { minorsSet, splitRoster, aiAssignments, dressedSet, playingTimeDev, teamCapCharge, CONTRACT_LIMIT, NHL_ROSTER_MAX, type Assignment } from "../engine/minors.ts";

/** The season whose cap currently applies: next season's once the offseason (draft / free agency) is under way. */
export function capYear(s: Pick<GmState, "draft" | "fa" | "seasonYear">): number {
  return s.draft?.year ?? s.fa?.year ?? s.seasonYear;
}
/** The salary cap upper limit that applies right now. */
export function currentCap(s: Pick<GmState, "draft" | "fa" | "seasonYear">): number {
  return capForYear(capYear(s));
}

/**
 * AI teams over the cap release their worst-value contracts (least value per
 * dollar, never their top two goalies) until compliant; the open market then
 * lets teams with room sign the best of them. Your team is left to you.
 */
function aiCapCompliance(s: GmState, rosters: Record<number, string>, contracts: Record<number, Contract>, year: number) {
  const cap = capForYear(year);
  const minDeal = Math.round((LEAGUE_MIN * salaryScale(year)) / 25_000) * 25_000; // cheapest market contract this year
  const cushion = (n: number) => Math.max(0, 20 - n) * minDeal; // room needed to fill out a 20-man roster
  const compose = () => allPlayers({ rosters, playerMods: s.playerMods, prospects: s.prospects, contracts, retired: s.retired });
  let players = compose();
  const teams = [...new Set(players.map((p) => p.team))].filter((t) => t && t !== FA_TEAM && t !== s.teamTri);
  const released: number[] = [];
  for (const tri of teams) {
    const roster = players.filter((p) => p.team === tri);
    const charge = (list: LeaguePlayer[]) => teamCapCharge(list, minorsSet(list, {}, null)) + deadCapTotal(s.deadCap[tri]);
    if (charge(roster) + cushion(roster.length) <= cap) continue;
    const keepG = new Set(roster.filter((p) => p.pos === "G").sort((a, b) => b.overall - a.overall).slice(0, 2).map((p) => p.id));
    const cuts = roster.filter((p) => !keepG.has(p.id) && (p.contract?.capHit ?? 0) >= 1_500_000)
      .sort((a, b) => valueOfPlayer(a) / a.contract!.capHit - valueOfPlayer(b) / b.contract!.capHit);
    let left = roster;
    for (const c of cuts) {
      if (charge(left) + cushion(left.length) <= cap || left.length <= 14) break; // compliance first; thin rosters are backfilled below
      left = left.filter((p) => p.id !== c.id);
      released.push(c.id);
      rosters[c.id] = FA_TEAM;
      contracts[c.id] = lapsedContract(c.contract!);
    }
  }
  if (!released.length) return released;

  // teams with room sign the released players (swapping out their weakest)
  players = compose();
  const market: MarketTeam[] = teams.map((tri) => {
    const roster = players.filter((p) => p.team === tri);
    return {
      tri,
      capUsed: capUsedFor(tri, players, {}, null, s.deadCap),
      players: roster.map((p) => ({ id: p.id, value: valueOfPlayer(p), capHit: p.contract?.capHit ?? 0, isGoalie: p.pos === "G" })),
    };
  });
  const pool = players.filter((p) => p.team === FA_TEAM);
  const byId = new Map(players.map((p) => [p.id, p]));
  const moves = aiSignMarket(pool, market, year, new Rng(year * 7717 + 5), 40, cap);
  for (const sg of moves.signings) { rosters[sg.playerId] = sg.team; contracts[sg.playerId] = sg.contract; }
  for (const id of moves.released) {
    rosters[id] = FA_TEAM;
    const c = byId.get(id)?.contract;
    if (c) contracts[id] = lapsedContract(c);
  }

  // Teams left thin sign the best free agents they can afford, back up to 22 bodies
  // (keeping enough room to fill every remaining spot at the league minimum).
  players = compose();
  const fas = players.filter((p) => p.team === FA_TEAM).sort((a, b) => valueOfPlayer(b) - valueOfPlayer(a));
  const taken = new Set<number>();
  for (const tri of teams) {
    const roster = players.filter((p) => p.team === tri);
    while (roster.length < 22) {
      const room = cap - capUsedFor(tri, roster, {}, null, s.deadCap);
      const budget = room - Math.max(0, 19 - roster.length) * minDeal; // keep room to reach 20
      const count = (g: string) => roster.filter((p) => (p.pos === "G" ? "G" : p.pos === "D" ? "D" : "F") === g).length;
      const want = count("G") < 2 ? "G" : count("D") < 7 ? "D" : "F";
      const fits = (p: LeaguePlayer) => !taken.has(p.id) && faAsk(p, year).capHit <= budget;
      const pick = fas.find((p) => fits(p) && (p.pos === "G" ? "G" : p.pos === "D" ? "D" : "F") === want) ?? fas.find(fits);
      if (!pick) break;
      const deal = faAsk(pick, year);
      taken.add(pick.id);
      rosters[pick.id] = tri;
      contracts[pick.id] = deal;
      roster.push({ ...pick, team: tri, contract: deal });
    }
  }
  return released;
}

/** localStorage key for the season in progress (saved by ui/season/seasonSession.ts). */
export const SEASON_SAVE_KEY = "nhl-gm-season-v1";

/** A contract re-priced by a morale multiplier (hometown discount / unhappy premium). */
export function withPrice(c: Contract, mult: number): Contract {
  if (mult === 1) return c;
  return { ...c, capHit: Math.max(775_000, Math.round((c.capHit * mult) / 25_000) * 25_000) };
}

/** Everything the trade engines need about the league right now, from your side. */
export function offerContext(
  s: GmState, players: LeaguePlayer[], phase: "season" | "offseason", day: number, records?: Record<string, TeamRecord>,
): OfferContext {
  const you = s.teamTri!;
  return {
    you, players, year: s.seasonYear, phase, day, records,
    aiTeams: LEAGUE.teams.map((t) => t.tri).filter((t) => t !== you),
    teamNames: Object.fromEntries(LEAGUE.teams.map((t) => [t.tri, t.short])),
    picks: generatePicks(LEAGUE.teams.map((t) => t.tri), tradablePickYear(s)),
    pickOwner: (id: string, orig: string) => s.pickOwners[id] ?? orig,
    capUsed: (tri: string) => capUsedFor(tri, players, s.assignments, you, s.deadCap),
    cap: currentCap(s),
  };
}

/** The draft whose picks are on the trade market: this summer's until it has been held, then next year's. */
export function tradablePickYear(s: Pick<GmState, "draft" | "seasonYear">): number {
  if (s.draft) return s.draft.onClock >= s.draft.order.length ? s.draft.year + 1 : s.draft.year;
  return s.seasonYear + 1;
}

/**
 * One season of a player's career, stored compactly (careers grow every year):
 * [year, team, gp, g, a, +/-, pim, shots, w, l, otl, saves, shotsAgainst, shutouts]
 */
export type CareerRow = [number, string, number, number, number, number, number, number, number, number, number, number, number, number];

/** Scouting assignments spent on one draft class. */
export interface ScoutingState { year: number; levels: Record<number, number> }

/** A dead-money charge carried by a team after buying out a contract. */
export interface DeadCapCharge { id: number; name: string; annual: number; years: number }

/** Total dead cap a team currently carries from buyouts. */
export function deadCapTotal(charges?: DeadCapCharge[]): number {
  return (charges ?? []).reduce((sum, c) => sum + (c.years > 0 ? c.annual : 0), 0);
}

/**
 * A team's cap total: NHL contracts in full, minor-leaguers with buried relief,
 * plus dead cap. `excludeId` leaves one player out (e.g. while pricing his extension).
 */
export function capUsedFor(
  tri: string, players: LeaguePlayer[], assignments: Record<number, Assignment>, pinTeam: string | null,
  deadCap: Record<string, DeadCapCharge[]>, excludeId?: number,
): number {
  const minors = minorsSet(players.filter((p) => p.team === tri), assignments, pinTeam);
  const roster = players.filter((p) => p.team === tri && p.id !== excludeId);
  return teamCapCharge(roster, minors) + deadCapTotal(deadCap[tri]);
}
/** A club's coaching staff: yours as hired, everyone else's as they've always been. */
export function staffFor(s: Pick<GmState, "teamTri" | "staff">, tri: string): Staff {
  return tri === s.teamTri && s.staff ? s.staff : defaultStaff(tri);
}
/** The coach market is for the season ahead: next year's during the offseason. */
export const marketYear = (s: Pick<GmState, "draft" | "fa" | "seasonYear">) => (s.draft || s.fa ? s.seasonYear + 1 : s.seasonYear);
/** Coaches available to hire right now. */
export function marketFor(s: Pick<GmState, "draft" | "fa" | "seasonYear" | "staffMarket" | "teamTri" | "staff">): Coach[] {
  const y = marketYear(s);
  if (s.staffMarket && s.staffMarket.year === y) return s.staffMarket.coaches;
  const mine = new Set(ROLES.map((r) => (s.teamTri ? staffFor(s, s.teamTri)[r]?.id : undefined)));
  return coachMarket(y).filter((c) => !mine.has(c.id));
}
/** What the owner allows for coaches this season. */
export const staffBudget = (s: Pick<GmState, "owner" | "teamTri">) =>
  Math.max(s.owner.goals?.staffBudget ?? DEFAULT_STAFF_BUDGET, s.teamTri ? staffPayroll(defaultStaff(s.teamTri)) + 1e6 : 0); // always room to make a move
/** Letting a coach go costs half his salary this season. */
export const SEVERANCE_SHARE = 0.5;
/** Paid this season to coaches already let go. */
export const severanceFor = (s: Pick<GmState, "staffSeverance" | "seasonYear">) => (s.staffSeverance.year === s.seasonYear ? s.staffSeverance.amount : 0);

/** NHL regular-season games a player has on record (seasons simmed in this league). */
export function careerGames(s: Pick<GmState, "careers">, id: number): number {
  return (s.careers[id] ?? []).reduce((n, r) => n + r[2], 0);
}
/** Does sending this player down need waivers right now? */
export function needsWaivers(s: Pick<GmState, "careers" | "clearedWaivers" | "seasonYear">, p: Pick<LeaguePlayer, "id" | "age" | "overall">): boolean {
  return !waiverExempt(p, careerGames(s, p.id)) && s.clearedWaivers[p.id] !== s.seasonYear;
}
/** Chance per AI club per day of waiving a veteran it's sending down. */
const AI_WAIVE_PER_DAY = 0.05;
/** Why you can't claim this player (cap room, contract limit), or null. */
export function userClaimProblem(s: GmState, playerId: number): string | null {
  if (!s.teamTri) return "Pick a team first.";
  const players = allPlayers({ rosters: s.rosters, playerMods: s.playerMods, prospects: s.prospects, contracts: s.contracts, retired: s.retired });
  const p = players.find((x) => x.id === playerId);
  if (!p) return "He isn't in the league.";
  const mine = players.filter((x) => x.team === s.teamTri);
  if (mine.length >= CONTRACT_LIMIT) return `You're at the ${CONTRACT_LIMIT}-contract limit.`;
  const room = currentCap(s) - capUsedFor(s.teamTri, players, s.assignments, s.teamTri, s.deadCap);
  const hit = p.contract?.capHit ?? 0;
  if (hit > room) return `His ${formatCap(hit)} cap hit doesn't fit: you have ${formatCap(Math.max(0, room))} in room.`;
  return null;
}

/** The season a negotiation belongs to: the market's year in the offseason, else this season. */
const talkYear = (s: Pick<GmState, "fa" | "draft" | "seasonYear">, kind: TalkKind) => (kind === "extend" ? s.seasonYear : s.fa?.year ?? s.draft?.year ?? s.seasonYear + 1);
/** This year's negotiation with a player, if any. */
export function talkFor(s: Pick<GmState, "talks" | "fa" | "draft" | "seasonYear">, playerId: number, kind: TalkKind): Talk | null {
  const t = s.talks[playerId];
  return t && t.kind === kind && t.year === talkYear(s, kind) ? t : null;
}
/** AI clubs that would sign a free agent at his ask: cap room, and he'd beat someone they dress at his position. */
function suitors(s: GmState, players: LeaguePlayer[], p: LeaguePlayer, aav: number): string[] {
  const cap = currentCap(s);
  const grp = (pos: string) => (pos === "G" ? "G" : pos === "D" ? "D" : "F");
  const out: { tri: string; room: number }[] = [];
  const byTeam: Record<string, LeaguePlayer[]> = {};
  for (const x of players) if (x.team && x.team !== FA_TEAM) (byTeam[x.team] ??= []).push(x);
  for (const tri in byTeam) {
    if (tri === s.teamTri) continue;
    const room = cap - capUsedFor(tri, players, s.assignments, s.teamTri, s.deadCap);
    if (room < aav) continue;
    const nhl = splitRoster(byTeam[tri], aiAssignments(byTeam[tri])).nhl.filter((x) => grp(x.pos) === grp(p.pos));
    const worst = nhl.sort((a, b) => a.overall - b.overall)[0];
    if (worst && p.overall >= worst.overall + 2) out.push({ tri, room });
  }
  return out.sort((a, b) => b.room - a.room).map((x) => x.tri);
}

/** How many messages the inbox keeps. */
const INBOX_MAX = 250;
/** Cap on the unsigned free-agent pool; the least valuable beyond it wash out. */
const FA_POOL_CAP = 140;
import { Rng } from "../engine/sim/rng.ts";

export interface PlayerMod { ageDelta: number; ovrDelta: number }

export interface DraftState {
  year: number;
  order: string[]; // team per overall pick (length 224)
  lottery?: Lottery; // how the top of the first round was drawn
  lotteryRevealed?: boolean; // you've watched (or skipped) lottery night
  pool: LeaguePlayer[]; // undrafted prospects remaining
  picks: DraftPickMade[];
  onClock: number;
}

export interface FaState {
  year: number;
  yourExpiring: number[]; // your players whose deals lapsed, awaiting re-sign / release
  signed: number[]; // ids you signed or re-signed this offseason (log)
  trimmed?: boolean; // training-camp cuts applied (rosters capped to the limit)
}

export interface TradeDeadlineState {
  year: number; // season the deadline event belongs to
  passed: boolean; // the deadline has hit — the user's trade window is closed
  report: DeadlineDeal[]; // the league's deadline moves, for display
}

export interface SeasonRecord {
  year: number;
  champion: string;
  userTeam: string | null;
  userResult: string; // how your franchise finished that year
  awards: SeasonAwards;
}

export interface OwnerState {
  trust: number; // 0-100; below FIRED_BELOW at a season review and you're out
  goals: OwnerGoals | null; // this season's expectations
  reviews: OwnerReview[]; // every season-end review of your career, oldest first
  fired: OwnerReview | null; // set when the owner lets you go; cleared when you take a new job
  jobs: { team: string; year: number }[]; // clubs you've run, and the season you started
}

const freshOwner = (team: string | null, year: number, reviews: OwnerReview[] = [], jobs: OwnerState["jobs"] = []): OwnerState =>
  ({ trust: START_TRUST, goals: null, reviews, fired: null, jobs: team ? [...jobs, { team, year }] : jobs });

interface TradePayload { you: string; partner: string; sendPlayers: number[]; recvPlayers: number[]; sendPicks: string[]; recvPicks: string[] }

interface GmState {
  teamTri: string | null;
  lineups: Record<string, Lineup>;
  tactics: Record<string, Tactics>; // coaching settings (teams without one use the defaults)
  assignments: Record<number, Assignment>; // your pinned call-ups / send-downs (others are coach's choice)
  scouting: ScoutingState; // your scouting of the upcoming draft class
  rosters: Record<number, string>; // traded / free-agent players → team
  pickOwners: Record<string, string>;
  playerMods: Record<number, PlayerMod>; // offseason development
  prospects: LeaguePlayer[]; // drafted prospects that have joined teams
  contracts: Record<number, Contract>; // re-signings & free-agent deals
  retired: number[]; // players who have retired — out of the league
  deadCap: Record<string, DeadCapCharge[]>; // buyout dead money, per team
  tradeDeadline: TradeDeadlineState;
  history: SeasonRecord[]; // champions and award winners, season by season
  tradeOffers: TradeOffer[]; // proposals AI teams have made to you
  tradeBlock: number[]; // your players you're shopping; they draw more calls
  careers: Record<number, CareerRow[]>; // regular-season stats, season by season, for every player
  transactions: LeagueTransaction[]; // AI-to-AI trades (latest last), the league news feed
  aiTradeClock: { year: number; phase: "season" | "offseason"; day: number };
  capCheckedYear: number; // last season AI teams were made cap-compliant
  capReport: { year: number; released: number } | null; // what the league's compliance cuts did
  offerClock: { year: number; phase: "season" | "offseason"; day: number }; // last time offers were refreshed
  draft: DraftState | null;
  fa: FaState | null;
  seasonYear: number;
  seasonEpoch: number; // bump to force a fresh season
  owner: OwnerState;
  inbox: InboxMessage[]; // newest first
  staff: Staff | null; // your coaching staff (null: the club's existing staff)
  staffMarket: { year: number; coaches: Coach[] } | null; // coaches looking for work
  staffSeverance: { year: number; amount: number }; // paid this season to coaches you let go
  waivers: WaiverEntry[]; // players on the waiver wire right now
  waiverLog: WaiverResult[]; // how recent waivers went, latest last
  clearedWaivers: Record<number, number>; // player -> season he cleared (free to go up and down)
  waiverClock: { year: number; day: number }; // last time the wire was processed
  talks: Record<number, Talk>; // contract negotiations, by player

  setTeam: (tri: string) => void;
  hireCoach: (coachId: string) => string | null; // null on success, else why not
  fireCoach: (role: StaffRole) => void;
  extendCoach: (role: StaffRole, years: number) => string | null;
  waivePlayer: (playerId: number, day: number) => void;
  startTalks: (playerId: number, kind: TalkKind, moodMult?: number, years?: number) => string | null;
  talkOffer: (playerId: number, terms: Terms) => string | null;
  claimWaiver: (playerId: number) => string | null; // toggles your claim; null on success, else why not
  processWaivers: (p: { day: number; records: Record<string, TeamRecord> }) => void;
  postMessages: (msgs: InboxMessage[]) => void;
  markRead: (id: string | "all") => void;
  setOwnerGoals: (goals: OwnerGoals) => void;
  applyOwnerReview: (review: OwnerReview) => void;
  takeJob: (tri: string) => void;
  setLineup: (tri: string, lineup: Lineup) => void;
  clearLineup: (tri: string) => void;
  setTactics: (tri: string, tactics: Tactics) => void;
  assignPlayer: (playerId: number, where: Assignment | null) => void;
  scoutProspect: (playerId: number) => void;
  executeTrade: (t: TradePayload) => void;
  refreshOffers: (p: { phase: "season" | "offseason"; day: number; records?: Record<string, TeamRecord>; wantsOut: number[] }) => void;
  acceptOffer: (id: string) => void;
  executeOffer: (o: TradeOffer) => boolean;
  toggleBlock: (playerId: number) => void;
  ensureCapCompliance: () => void;
  recordCareers: (year: number, stats: Record<number, SeasonPlayerStat>) => void;
  runAiTrades: (p: { phase: "season" | "offseason"; day: number }) => void;
  declineOffer: (id: string) => void;
  runTradeDeadline: (records: Record<string, TeamRecord>) => void;
  recordSeason: (record: SeasonRecord) => void;
  enterOffseason: (baseOrder: string[], lotteryTeams?: number) => void;
  revealLottery: () => void;
  draftSelect: (playerId: number) => void;
  draftAutoTo: (myTri: string) => void;
  draftSimRest: () => void;
  openFreeAgency: () => void;
  signFreeAgent: (playerId: number) => void;
  resignPlayer: (playerId: number, priceMult?: number) => void;
  releasePlayer: (playerId: number) => void;
  buyoutPlayer: (playerId: number) => void;
  extendPlayer: (playerId: number, years: number, priceMult?: number) => void;
  startNextSeason: () => void;
  resetFranchise: () => void;
}

export const useGm = create<GmState>()(
  persist(
    (set, get) => ({
      teamTri: null,
      lineups: {},
      tactics: {},
      assignments: {},
      scouting: { year: 0, levels: {} },
      rosters: {},
      pickOwners: {},
      playerMods: {},
      prospects: [],
      contracts: {},
      retired: [],
      deadCap: {},
      tradeDeadline: { year: 0, passed: false, report: [] },
      history: [],
      tradeOffers: [],
      tradeBlock: [],
      offerClock: { year: 0, phase: "season", day: 0 },
      capCheckedYear: 0,
      capReport: null,
      careers: {},
      transactions: [],
      aiTradeClock: { year: 0, phase: "season", day: 0 },
      draft: null,
      fa: null,
      seasonYear: 2026,
      seasonEpoch: 0,
      owner: freshOwner(null, 2026),
      inbox: [],
      staff: null,
      staffMarket: null,
      staffSeverance: { year: 0, amount: 0 },
      waivers: [],
      waiverLog: [],
      clearedWaivers: {},
      waiverClock: { year: 0, day: 0 },
      talks: {},

      startTalks: (playerId, kind, moodMult = 1, years) => {
        const s = get();
        if (!s.teamTri) return "Pick a team first.";
        const existing = talkFor(s, playerId, kind);
        if (existing) return null; // already talking (or done) this year
        const players = allPlayers({ rosters: s.rosters, playerMods: s.playerMods, prospects: s.prospects, contracts: s.contracts, retired: s.retired });
        const p = players.find((x) => x.id === playerId);
        if (!p) return "He isn't in the league.";
        const year = talkYear(s, kind);
        const age = p.age ?? 27;
        const maxYears = maxExtensionYears(age);
        const base = kind === "extend" ? extensionContract(p, years ?? Math.min(4, maxYears), capYear(s) + 1) : faAsk(p, s.fa?.year ?? year);
        const askAav = base.capHit * moodMult;
        // clubs with room that would want him (none during the season: extensions are just between you and him)
        const rivals = kind === "extend" ? [] : suitors(s, players, p, askAav).slice(0, 3);
        const talk = openTalk({ playerId, kind, year, age, askAav, askYears: base.yearsTotal, maxYears, moodMult, rivals });
        set({ talks: { ...s.talks, [playerId]: talk } });
        return null;
      },
      talkOffer: (playerId, terms) => {
        const s = get();
        const talk = s.talks[playerId];
        if (!s.teamTri || !talk || talk.status !== "open") return "There are no open talks with him.";
        if (talk.kind !== "extend" && !s.fa) return "Free agency is closed.";
        const players = allPlayers({ rosters: s.rosters, playerMods: s.playerMods, prospects: s.prospects, contracts: s.contracts, retired: s.retired });
        const p = players.find((x) => x.id === playerId);
        if (!p) return "He isn't in the league.";
        const offer = { aav: Math.max(775_000, Math.round(terms.aav / 25_000) * 25_000), years: Math.max(1, Math.min(talk.maxYears, Math.round(terms.years))) };
        const others = capUsedFor(s.teamTri, players, s.assignments, s.teamTri, s.deadCap, talk.kind === "fa" ? undefined : playerId);
        if (others + offer.aav > currentCap(s)) return `That doesn't fit: you have ${formatCap(Math.max(0, currentCap(s) - others))} in cap room for him.`;
        const next = respond(talk, offer, (t) => teamByTri(t)?.short ?? t);
        const out: Partial<GmState> = { talks: { ...s.talks, [playerId]: next } };
        const deal = (t: Terms) => ({ capHit: t.aav, yearsTotal: t.years, yearsRemaining: t.years, clause: clauseFor(p.overall), entryLevel: false, expiryStatus: (p.age ?? 27) + t.years >= 29 ? "UFA" as const : "RFA" as const });
        if (next.status === "signed") {
          out.contracts = { ...s.contracts, [playerId]: deal(offer) };
          if (talk.kind === "fa") out.rosters = { ...s.rosters, [playerId]: s.teamTri };
          if (s.fa && talk.kind !== "extend") out.fa = { ...s.fa, yourExpiring: s.fa.yourExpiring.filter((id) => id !== playerId), signed: [...s.fa.signed, playerId] };
        } else if (next.status === "walked" && talk.kind === "resign" && s.fa) {
          out.rosters = { ...s.rosters, [playerId]: FA_TEAM }; // he goes to market
          out.fa = { ...s.fa, yourExpiring: s.fa.yourExpiring.filter((id) => id !== playerId) };
        } else if (next.status === "lost" && next.lostTo) {
          out.rosters = { ...s.rosters, [playerId]: next.lostTo };
          out.contracts = { ...s.contracts, [playerId]: deal(next.ask) };
        }
        set(out);
        return null;
      },

      waivePlayer: (playerId, day) => set((s) => {
        if (!s.teamTri || s.waivers.some((w) => w.playerId === playerId)) return {};
        return { waivers: [...s.waivers, { playerId, from: s.teamTri, year: s.seasonYear, placed: day, resolves: day + USER_WAIVER_DAYS, userClaim: false }] };
      }),
      claimWaiver: (playerId) => {
        const s = get();
        const w = s.waivers.find((x) => x.playerId === playerId);
        if (!w || !s.teamTri || w.from === s.teamTri) return "He isn't on the wire.";
        if (!w.userClaim) {
          const why = userClaimProblem(s, playerId);
          if (why) return why;
        }
        set({ waivers: s.waivers.map((x) => (x.playerId === playerId ? { ...x, userClaim: !x.userClaim } : x)) });
        return null;
      },
      processWaivers: ({ day, records }) => set((s) => {
        const year = s.seasonYear;
        const players = allPlayers({ rosters: s.rosters, playerMods: s.playerMods, prospects: s.prospects, contracts: s.contracts, retired: s.retired });
        const byId = new Map(players.map((p) => [p.id, p]));
        const byTeam: Record<string, LeaguePlayer[]> = {};
        for (const p of players) if (p.team && p.team !== FA_TEAM) (byTeam[p.team] ??= []).push(p);
        const cap = currentCap(s);
        const rng = new Rng(year * 7919 + day * 31 + 5);
        const pct = (tri: string) => { const r = records[tri]; return r && r.gp ? r.pts / (2 * r.gp) : 0.5; };
        const rosters = { ...s.rosters };
        const assignments = { ...s.assignments };
        const cleared = { ...s.clearedWaivers };
        const log: WaiverResult[] = [];
        const lineups = { ...s.lineups };
        let tradeBlock = s.tradeBlock;
        const still: WaiverEntry[] = [];

        // 1) settle claims on everyone whose window has closed
        for (const w of s.waivers) {
          if (w.year !== year) continue; // a new season wipes the wire
          if (w.resolves > day) { still.push(w); continue; }
          const p = byId.get(w.playerId);
          if (!p || p.team !== w.from) continue; // traded or released meanwhile
          const claimants: string[] = [];
          for (const tri in byTeam) {
            if (tri === w.from || tri === s.teamTri) continue;
            const roster = byTeam[tri];
            const nhl = splitRoster(roster, aiAssignments(roster)).nhl;
            const room = cap - capUsedFor(tri, players, s.assignments, s.teamTri, s.deadCap);
            if (rng.chance(claimChance(p, nhl, room, roster.length, CONTRACT_LIMIT))) claimants.push(tri);
          }
          const userIn = w.userClaim && s.teamTri && w.from !== s.teamTri && !userClaimProblem(s, p.id);
          if (userIn) claimants.push(s.teamTri!);
          const to = claimWinner(claimants, pct);
          if (to) {
            rosters[p.id] = to;
            delete assignments[p.id];
            if (to === s.teamTri) {
              // a claimed player joins the NHL roster
              const pinnedUp = players.filter((x) => x.team === to && assignments[x.id] === "NHL").length;
              if (pinnedUp < NHL_ROSTER_MAX) assignments[p.id] = "NHL";
            }
            delete lineups[w.from]; delete lineups[to];
            tradeBlock = tradeBlock.filter((id) => id !== p.id);
            byTeam[w.from] = (byTeam[w.from] ?? []).filter((x) => x.id !== p.id);
            (byTeam[to] ??= []).push({ ...p, team: to });
          } else {
            cleared[p.id] = year;
            if (w.from === s.teamTri) assignments[p.id] = "AHL";
          }
          log.push({ playerId: p.id, name: p.name, from: w.from, to, year, day, userClaimed: !!w.userClaim });
        }

        // 2) AI clubs put veterans they're sending down on the wire
        const elapsed = s.waiverClock.year === year ? Math.max(0, day - s.waiverClock.day) : 1;
        const onWire = new Set(still.map((w) => w.playerId));
        if (elapsed > 0) {
          const chance = 1 - Math.pow(1 - AI_WAIVE_PER_DAY, elapsed);
          for (const tri in byTeam) {
            if (tri === s.teamTri || !rng.chance(chance)) continue;
            const roster = byTeam[tri];
            const minors = splitRoster(roster, aiAssignments(roster)).minors;
            const pick = aiWaiverCandidate(minors, (x) => waiverExempt(x, careerGames(s, x.id)), (id) => cleared[id] === year || onWire.has(id));
            if (!pick) continue;
            still.push({ playerId: pick.id, from: tri, year, placed: day, resolves: day + AI_WAIVER_DAYS, userClaim: false });
            onWire.add(pick.id);
          }
        }

        return {
          waivers: still, rosters, assignments, clearedWaivers: cleared, lineups, tradeBlock,
          waiverLog: log.length ? [...s.waiverLog, ...log].slice(-60) : s.waiverLog,
          waiverClock: { year, day },
        };
      }),

      hireCoach: (coachId) => {
        const s = get();
        if (!s.teamTri) return "Pick a team first.";
        const market = marketFor(s);
        const c = market.find((x) => x.id === coachId);
        if (!c) return "He has taken another job.";
        const staff = staffFor(s, s.teamTri);
        const old = staff[c.role];
        const severance = severanceFor(s) + (old ? old.salary * SEVERANCE_SHARE : 0);
        const next = { ...staff, [c.role]: { ...c, years: Math.max(2, c.years) } };
        const room = staffBudget(s) - severance - staffPayroll(next);
        if (room < 0) return `That's ${(-room / 1e6).toFixed(2)}M over the owner's staff budget.`;
        set({ staff: next, staffMarket: { year: marketYear(s), coaches: market.filter((x) => x.id !== coachId) }, staffSeverance: { year: s.seasonYear, amount: severance } });
        return null;
      },
      fireCoach: (role) => set((s) => {
        if (!s.teamTri) return {};
        const staff = { ...staffFor(s, s.teamTri) };
        const old = staff[role];
        if (!old) return {};
        delete staff[role];
        return { staff, staffSeverance: { year: s.seasonYear, amount: severanceFor(s) + old.salary * SEVERANCE_SHARE } };
      }),
      extendCoach: (role, years) => {
        const s = get();
        if (!s.teamTri) return "Pick a team first.";
        const staff = staffFor(s, s.teamTri);
        const c = staff[role];
        if (!c) return "Nobody in that job.";
        const next = { ...staff, [role]: { ...c, salary: extensionSalary(c), years: c.years + years } };
        const room = staffBudget(s) - severanceFor(s) - staffPayroll(next);
        if (room < 0) return `His raise would put you ${(-room / 1e6).toFixed(2)}M over the staff budget.`;
        set({ staff: next });
        return null;
      },

      postMessages: (msgs) => set((s) => {
        const have = new Set(s.inbox.map((m) => m.id));
        const fresh = msgs.filter((m) => !have.has(m.id) && (have.add(m.id), true));
        if (!fresh.length) return {};
        return { inbox: [...fresh.reverse(), ...s.inbox].slice(0, INBOX_MAX) };
      }),
      markRead: (id) => set((s) => ({ inbox: s.inbox.map((m) => (id === "all" || m.id === id) && !m.read ? { ...m, read: true } : m) })),

      // a new club is a new job: a fresh start with a new owner
      setTeam: (tri) => set((s) => (tri && tri !== s.teamTri
        ? { teamTri: tri, owner: freshOwner(tri, s.seasonYear, s.owner?.reviews, s.owner?.jobs), assignments: {}, tradeBlock: [], tradeOffers: [], staff: null, staffSeverance: { year: 0, amount: 0 } }
        : { teamTri: tri })),
      setOwnerGoals: (goals) => set((s) => ({ owner: { ...s.owner, goals } })),
      applyOwnerReview: (review) => set((s) => {
        if (s.owner.reviews.some((r) => r.year === review.year && r.team === review.team)) return {}; // once per season
        const fired = review.trustAfter < FIRED_BELOW;
        return { owner: { ...s.owner, trust: review.trustAfter, reviews: [...s.owner.reviews, review], fired: fired ? review : null } };
      }),
      takeJob: (tri) => set((s) => ({
        teamTri: tri, owner: freshOwner(tri, s.seasonYear, s.owner.reviews, s.owner.jobs),
        assignments: {}, tradeBlock: [], tradeOffers: [], staff: null, staffSeverance: { year: 0, amount: 0 },
      })),
      setLineup: (tri, lineup) => set((s) => ({ lineups: { ...s.lineups, [tri]: lineup } })),
      clearLineup: (tri) => set((s) => { const n = { ...s.lineups }; delete n[tri]; return { lineups: n }; }),
      setTactics: (tri, tactics) => set((s) => ({ tactics: { ...s.tactics, [tri]: tactics } })),
      scoutProspect: (playerId) => set((s) => {
        const year = draftClassYear(s);
        const levels = s.scouting.year === year ? s.scouting.levels : {};
        const spent = Object.values(levels).reduce((a, b) => a + b, 0);
        const lv = levels[playerId] ?? 0;
        if (spent >= SCOUT_BUDGET || lv >= MAX_SCOUT_LEVEL) return {};
        return { scouting: { year, levels: { ...levels, [playerId]: lv + 1 } } };
      }),

      assignPlayer: (playerId, where) => set((s) => {
        const assignments = { ...s.assignments };
        if (where) assignments[playerId] = where; else delete assignments[playerId];
        if (where === "NHL" && s.teamTri) {
          // can't pin more than a full NHL roster
          const players = allPlayers({ rosters: s.rosters, playerMods: s.playerMods, prospects: s.prospects, contracts: s.contracts, retired: s.retired });
          const mine = players.filter((p) => p.team === s.teamTri);
          if (mine.filter((p) => assignments[p.id] === "NHL").length > NHL_ROSTER_MAX) return {};
        }
        return { assignments };
      }),

      refreshOffers: ({ phase, day, records, wantsOut }) => set((s) => {
        if (!s.teamTri) return {};
        const you = s.teamTri;
        const year = s.seasonYear;
        const locked = s.tradeDeadline.passed && phase === "season";
        const players = allPlayers({ rosters: s.rosters, playerMods: s.playerMods, prospects: s.prospects, contracts: s.contracts, retired: s.retired });
        const teamOf = new Map(players.map((p) => [p.id, p.team]));
        const owner = (id: string) => s.pickOwners[id] ?? id.split("-")[0];

        // drop stale offers: wrong phase/year, too old (10 days), or no longer possible
        let offers = s.tradeOffers.filter((o) => !locked && o.year === year && o.phase === phase
          && (phase === "offseason" || day - o.day <= 10)
          && offerStillValid(o, (id) => teamOf.get(id), owner, you));

        const clock = s.offerClock;
        const sameStretch = clock.year === year && clock.phase === phase;
        if (locked || (sameStretch && phase === "offseason")) return { tradeOffers: offers, offerClock: { year, phase, day } };

        const ctx = offerContext(s, players, phase, day, records);
        const rng = new Rng((year * 977 + day * 131 + (phase === "season" ? 7 : 3)) >>> 0);
        const MAX = 4;
        const fresh: TradeOffer[] = [];
        // players who have asked out draw calls quickly
        for (const id of wantsOut) {
          if (offers.length + fresh.length >= MAX) break;
          if (teamOf.get(id) !== you || offers.some((o) => o.youSend.includes(id))) continue;
          if (rng.chance(phase === "offseason" ? 1 : 0.35)) fresh.push(...makeOffers(ctx, rng, 1, id));
        }
        // players on your trade block draw fair offers
        for (const id of s.tradeBlock) {
          if (offers.length + fresh.length >= MAX) break;
          if (teamOf.get(id) !== you || offers.some((o) => o.youSend.includes(id)) || fresh.some((o) => o.youSend.includes(id))) continue;
          if (rng.chance(phase === "offseason" ? 1 : 0.4)) fresh.push(...makeOffers(ctx, rng, 1, id, "block"));
        }
        // general interest: about one call every 11 days in season; a couple when the offseason opens
        const elapsed = phase === "offseason" ? 0 : sameStretch ? Math.max(0, day - clock.day) : day;
        let calls = phase === "offseason" ? 2 : 0;
        for (let d = 0; d < elapsed; d++) if (rng.chance(0.09)) calls++;
        calls = Math.min(calls, MAX - offers.length - fresh.length);
        if (calls > 0) fresh.push(...makeOffers(ctx, rng, calls));
        offers = [...offers, ...fresh.filter((o) => !offers.some((x) => x.id === o.id))];
        return { tradeOffers: offers, offerClock: { year, phase, day } };
      }),

      acceptOffer: (id) => {
        const o = useGm.getState().tradeOffers.find((x) => x.id === id);
        if (o) useGm.getState().executeOffer(o);
      },

      // Carry out a deal (an AI offer, a shopped package or an asking price) if it's still possible.
      executeOffer: (o) => {
        let done = false;
        set((s) => {
          if (!s.teamTri) return {};
          const you = s.teamTri;
          const players = allPlayers({ rosters: s.rosters, playerMods: s.playerMods, prospects: s.prospects, contracts: s.contracts, retired: s.retired });
          const teamOf = new Map(players.map((p) => [p.id, p.team]));
          const owner = (pid: string) => s.pickOwners[pid] ?? pid.split("-")[0];
          const remaining = s.tradeOffers.filter((x) => x.id !== o.id);
          if (!offerStillValid(o, (pid) => teamOf.get(pid), owner, you)) return { tradeOffers: remaining };
          const rosters = { ...s.rosters };
          o.youSend.forEach((pid) => { rosters[pid] = o.from; });
          o.youReceive.forEach((pid) => { rosters[pid] = you; });
          const pickOwners = { ...s.pickOwners };
          o.sendPicks.forEach((pid) => { pickOwners[pid] = o.from; });
          o.recvPicks.forEach((pid) => { pickOwners[pid] = you; });
          const lineups = { ...s.lineups };
          delete lineups[you];
          const assignments = { ...s.assignments };
          o.youSend.forEach((pid) => { delete assignments[pid]; });
          const moved = new Set([...o.youSend, ...o.youReceive]);
          done = true;
          return {
            rosters, pickOwners, lineups, assignments,
            tradeBlock: s.tradeBlock.filter((pid) => !moved.has(pid)),
            // other offers built around the same players are off the table
            tradeOffers: remaining.filter((x) => ![...x.youSend, ...x.youReceive].some((pid) => moved.has(pid))),
          };
        });
        return done;
      },

      toggleBlock: (playerId) => set((s) => ({
        tradeBlock: s.tradeBlock.includes(playerId) ? s.tradeBlock.filter((x) => x !== playerId) : [...s.tradeBlock, playerId],
      })),

      declineOffer: (id) => set((s) => ({ tradeOffers: s.tradeOffers.filter((x) => x.id !== id) })),

      runAiTrades: ({ phase, day }) => set((s) => {
        const year = s.seasonYear;
        if (s.tradeDeadline.passed && phase === "season") return {}; // window shut until the offseason
        const clock = s.aiTradeClock;
        const sameStretch = clock.year === year && clock.phase === phase;
        if (sameStretch && phase === "offseason") return {}; // the offseason's deals happen once
        const rng = new Rng((year * 6151 + day * 37 + (phase === "season" ? 11 : 5)) >>> 0);
        const elapsed = phase === "offseason" ? 0 : sameStretch ? Math.max(0, day - clock.day) : day;
        let count = phase === "offseason" ? 3 : 0;
        for (let d = 0; d < elapsed; d++) if (rng.chance(0.06)) count++;
        const nextClock = { year, phase, day };
        if (!count) return { aiTradeClock: nextClock };

        const players = allPlayers({ rosters: s.rosters, playerMods: s.playerMods, prospects: s.prospects, contracts: s.contracts, retired: s.retired });
        const teams = LEAGUE.teams.map((t) => t.tri).filter((t) => t !== s.teamTri);
        const cap = currentCap(s);
        const deals = makeAiTrades({
          players, teams, cap, year, phase, day,
          teamNames: Object.fromEntries(LEAGUE.teams.map((t) => [t.tri, t.short])),
          capUsed: (tri) => capUsedFor(tri, players, {}, null, s.deadCap),
        }, rng, Math.min(count, 4));
        if (!deals.length) return { aiTradeClock: nextClock };
        const rosters = { ...s.rosters };
        for (const d of deals) { rosters[d.players[0]] = d.teams[1]; rosters[d.players[1]] = d.teams[0]; }
        const lineups = { ...s.lineups };
        for (const d of deals) for (const t of d.teams) delete lineups[t];
        return { rosters, lineups, aiTradeClock: nextClock, transactions: [...s.transactions, ...deals].slice(-40) };
      }),

      recordCareers: (year, stats) => set((s) => {
        const careers = { ...s.careers };
        let changed = false;
        for (const st of Object.values(stats)) {
          if (st.gp <= 0) continue;
          const rows = careers[st.id] ?? [];
          if (rows.some((r) => r[0] === year)) continue; // each season once (a replay doesn't overwrite)
          careers[st.id] = [...rows, [year, st.team, st.gp, st.g, st.a, st.pm, st.pim, st.sh, st.gWins, st.gLosses, st.gOtl, st.saves, st.shotsAgainst, st.shutouts]];
          changed = true;
        }
        return changed ? { careers } : {};
      }),

      ensureCapCompliance: () => set((s) => {
        if (s.draft || s.fa || s.capCheckedYear === s.seasonYear) return {};
        const rosters = { ...s.rosters };
        const contracts = { ...s.contracts };
        const released = aiCapCompliance(s, rosters, contracts, s.seasonYear);
        return { rosters, contracts, capCheckedYear: s.seasonYear, capReport: { year: s.seasonYear, released: released.length } };
      }),

      executeTrade: (t) => set((s) => {
        const rosters = { ...s.rosters };
        t.sendPlayers.forEach((id) => { rosters[id] = t.partner; });
        t.recvPlayers.forEach((id) => { rosters[id] = t.you; });
        const pickOwners = { ...s.pickOwners };
        t.sendPicks.forEach((id) => { pickOwners[id] = t.partner; });
        t.recvPicks.forEach((id) => { pickOwners[id] = t.you; });
        const lineups = { ...s.lineups };
        delete lineups[t.you];
        delete lineups[t.partner];
        return { rosters, pickOwners, lineups };
      }),

      runTradeDeadline: (records) => set((s) => {
        if (s.tradeDeadline.passed && s.tradeDeadline.year === s.seasonYear) return {}; // once per season
        const pool = { rosters: s.rosters, playerMods: s.playerMods, prospects: s.prospects, contracts: s.contracts, retired: s.retired };
        const players = allPlayers(pool);
        const aiTeams = [...new Set(players.map((p) => p.team))].filter((t) => t && t !== FA_TEAM && t !== s.teamTri);
        const picks = generatePicks([...aiTeams, s.teamTri ?? ""].filter(Boolean), s.seasonYear + 1);
        const pickOwner = (id: string, orig: string) => s.pickOwners[id] ?? orig;
        const deals = generateDeadlineTrades(players, records, aiTeams, picks, pickOwner, s.seasonYear, new Rng(s.seasonYear * 5501 + 41));

        const rosters = { ...s.rosters };
        const pickOwners = { ...s.pickOwners };
        for (const d of deals) {
          rosters[d.playerId] = d.toTeam;
          if (d.pickId) pickOwners[d.pickId] = d.fromTeam;
        }
        return { rosters, pickOwners, tradeDeadline: { year: s.seasonYear, passed: true, report: deals } };
      }),

      recordSeason: (record) => set((s) => {
        if (s.history.some((h) => h.year === record.year)) return {}; // record each season once
        return { history: [...s.history, record] };
      }),

      revealLottery: () => set((s) => (s.draft && !s.draft.lotteryRevealed ? { draft: { ...s.draft, lotteryRevealed: true } } : {})),
      enterOffseason: (baseOrder, lotteryTeams = 16) => set((s) => {
        const year = s.seasonYear + 1;
        const current = allPlayers({ rosters: s.rosters, playerMods: s.playerMods, prospects: s.prospects, contracts: s.contracts, retired: s.retired });
        const playerMods = { ...s.playerMods };
        const contracts = { ...s.contracts };
        const rosters = { ...s.rosters };
        const retired = [...s.retired];
        const yourExpiring: number[] = [];
        const rng = new Rng(year * 7013 + 29);
        const devRng = new Rng(year * 4421 + 3);

        // Protect each team's two best goalies from retiring — a club never loses
        // all its netminders in one summer.
        const goaliesByTeam: Record<string, LeaguePlayer[]> = {};
        for (const p of current) {
          if (p.pos === "G" && p.team && p.team !== FA_TEAM) (goaliesByTeam[p.team] ??= []).push(p);
        }
        const protectedGoalies = new Set<number>();
        for (const tri in goaliesByTeam) {
          goaliesByTeam[tri].sort((a, b) => valueOfPlayer(b) - valueOfPlayer(a)).slice(0, 2).forEach((p) => protectedGoalies.add(p.id));
        }

        // Where each player spent the year — playing time shapes young players' growth.
        const where = new Map<number, "dressed" | "scratch" | "minors">();
        const byTeam: Record<string, LeaguePlayer[]> = {};
        for (const p of current) if (p.team && p.team !== FA_TEAM) (byTeam[p.team] ??= []).push(p);
        for (const tri in byTeam) {
          const split = splitRoster(byTeam[tri], tri === s.teamTri ? s.assignments : aiAssignments(byTeam[tri]));
          const dressed = dressedSet(split.nhl);
          for (const p of split.nhl) where.set(p.id, dressed.has(p.id) ? "dressed" : "scratch");
          for (const p of split.minors) where.set(p.id, "minors");
        }

        for (const p of current) {
          // 1) develop every player (climb toward potential / decline with age),
          //    nudged by playing time for the young
          const base = devDelta(p.overall, p.age ?? 27, p.potential ?? p.overall);
          const w = where.get(p.id);
          let d = base + (w ? playingTimeDev(p.age ?? 27, w, base, (p.potential ?? p.overall) - p.overall) : 0);
          // the development (or goalie) coach: an extra point of growth, or a missed one
          if (p.team && p.team !== FA_TEAM) {
            const ch = devChance(staffFor(s, p.team), p.pos, p.age ?? 27, (p.potential ?? p.overall) - p.overall - d);
            if (ch > 0 && devRng.chance(ch)) d += 1;
            else if (ch < 0 && d > 0 && devRng.chance(-ch)) d -= 1;
          }
          const prev = playerMods[p.id] ?? { ageDelta: 0, ovrDelta: 0 };
          playerMods[p.id] = { ageDelta: prev.ageDelta + 1, ovrDelta: prev.ovrDelta + d };

          // 2) retirements — age and attrition take players out of the league
          const newAge = (p.age ?? 27) + 1;
          if (!protectedGoalies.has(p.id) && retires(newAge, p.overall + d, p.team === FA_TEAM)) { retired.push(p.id); continue; }
          if (p.team === FA_TEAM) continue; // already a free agent — leave for the market

          // 3) tick contracts down a year; expiring deals trigger free agency
          const c = p.contract;
          if (!c) continue;
          const yearsRemaining = c.yearsRemaining - 1;
          if (yearsRemaining > 0) { contracts[p.id] = { ...c, yearsRemaining }; continue; }

          if (p.team === s.teamTri) {
            // your call in the Free Agency room — re-sign or let walk
            contracts[p.id] = lapsedContract(c);
            yourExpiring.push(p.id);
          } else if (aiResign(p.overall, p.age ?? 27, rng)) {
            contracts[p.id] = faAsk(p, year); // AI keeps its own guy
          } else {
            contracts[p.id] = lapsedContract(c); // hits the open market
            rosters[p.id] = FA_TEAM;
          }
        }

        // 3) new draft class + order
        // 4) buyout dead money ticks down a year; charges that run out drop off
        const deadCap: Record<string, DeadCapCharge[]> = {};
        for (const [tri, charges] of Object.entries(s.deadCap)) {
          const next = charges.map((c) => ({ ...c, years: c.years - 1 })).filter((c) => c.years > 0);
          if (next.length) deadCap[tri] = next;
        }

        const pool = generateProspectClass(year, 240, year);
        // Each slot goes to whoever owns that pick now: traded picks change hands here.
        // Lottery night decides the top of round 1; later rounds keep the base order.
        const lottery = runLottery(baseOrder.slice(0, lotteryTeams), new Rng(year * 101 + 7));
        const round1 = [...lottery.order, ...baseOrder.slice(lotteryTeams)];
        const original = [...round1];
        for (let r = 1; r < 7; r++) original.push(...baseOrder);
        const order = original.map((orig, i) => s.pickOwners[orig + "-" + year + "-R" + (Math.floor(i / 32) + 1)] ?? orig);
        return {
          playerMods, contracts, rosters, retired, deadCap,
          tradeDeadline: { ...s.tradeDeadline, passed: false }, // trade window reopens for the offseason
          tradeOffers: [], // in-season offers lapse
          draft: { year, order, pool, picks: [], onClock: 0, lottery, lotteryRevealed: false },
          fa: { year, yourExpiring, signed: [] },
        };
      }),

      draftSelect: (playerId) => set((s) => {
        const d = s.draft;
        if (!d || d.onClock >= d.order.length) return {};
        const sel = d.pool.find((p) => p.id === playerId);
        if (!sel) return {};
        return applyPick(s, d, sel);
      }),

      draftAutoTo: (myTri) => set((s) => {
        let d = s.draft; if (!d) return {};
        let st: Partial<GmState> = {};
        let cur = s;
        while (d && d.onClock < d.order.length && d.pool.length && d.order[d.onClock] !== myTri) {
          const sel = aiSelect(d.pool, boardFor(cur, d.order[d.onClock]));
          st = applyPick(cur, d, sel);
          cur = { ...cur, ...st } as GmState;
          d = cur.draft!;
        }
        return st;
      }),

      draftSimRest: () => set((s) => {
        let d = s.draft; if (!d) return {};
        let st: Partial<GmState> = {};
        let cur = s;
        while (d && d.onClock < d.order.length && d.pool.length) {
          const sel = aiSelect(d.pool, boardFor(cur, d.order[d.onClock]));
          st = applyPick(cur, d, sel);
          cur = { ...cur, ...st } as GmState;
          d = cur.draft!;
        }
        return st;
      }),

      openFreeAgency: () => set((s) => {
        if (!s.fa || s.fa.trimmed) return {};
        // Training-camp cuts: every team keeps its CONTRACT_LIMIT most valuable players (NHL + minors)
        // (value rewards youth/upside, so prospects aren't cut for aging depth);
        // the surplus is released to the open market, where it can be re-signed.
        const pool = { rosters: s.rosters, playerMods: s.playerMods, prospects: s.prospects, contracts: s.contracts, retired: s.retired };
        const everyone = allPlayers(pool);
        const rosters = { ...s.rosters };
        const contracts = { ...s.contracts };
        const pending = new Set(s.fa.yourExpiring); // your un-decided expiring players are handled separately
        const teamTris = [...new Set(everyone.map((p) => p.team))].filter((t) => t && t !== FA_TEAM);
        for (const tri of teamTris) {
          const roster = everyone.filter((p) => p.team === tri && !pending.has(p.id));
          const goalies = roster.filter((p) => p.pos === "G").sort((a, b) => valueOfPlayer(b) - valueOfPlayer(a));
          // Always protect the two best netminders, then fill the rest of the roster
          // by value; the surplus (least valuable) is released to the market.
          const keep = new Set(goalies.slice(0, 2).map((p) => p.id));
          const rest = roster.filter((p) => !keep.has(p.id)).sort((a, b) => valueOfPlayer(b) - valueOfPlayer(a));
          for (const p of rest) { if (keep.size >= CONTRACT_LIMIT) break; keep.add(p.id); }
          for (const p of roster) {
            if (keep.has(p.id)) continue;
            rosters[p.id] = FA_TEAM;
            if (p.contract) contracts[p.id] = lapsedContract(p.contract);
          }
        }
        return { rosters, contracts, fa: { ...s.fa, trimmed: true } };
      }),

      buyoutPlayer: (playerId) => set((s) => {
        if (!s.teamTri) return {};
        const pool = { rosters: s.rosters, playerMods: s.playerMods, prospects: s.prospects, contracts: s.contracts, retired: s.retired };
        const p = allPlayers(pool).find((x) => x.id === playerId);
        if (!p || p.team !== s.teamTri || !p.contract || p.contract.yearsRemaining < 1) return {};
        const terms = buyoutTerms(p.contract.capHit, p.contract.yearsRemaining, p.age ?? 27);
        const charges = [...(s.deadCap[s.teamTri] ?? []), { id: p.id, name: p.name, annual: terms.annualCapHit, years: terms.years }];
        const lineups = { ...s.lineups }; delete lineups[s.teamTri]; // rebuild without the departed player
        return {
          rosters: { ...s.rosters, [playerId]: FA_TEAM },
          contracts: { ...s.contracts, [playerId]: lapsedContract(p.contract) },
          deadCap: { ...s.deadCap, [s.teamTri]: charges },
          lineups,
        };
      }),

      extendPlayer: (playerId, years, priceMult = 1) => set((s) => {
        if (!s.teamTri) return {};
        const pool = { rosters: s.rosters, playerMods: s.playerMods, prospects: s.prospects, contracts: s.contracts, retired: s.retired };
        const p = allPlayers(pool).find((x) => x.id === playerId);
        if (!p || p.team !== s.teamTri || !p.contract) return {};
        const deal = withPrice(extensionContract(p, years, capYear(s) + 1), priceMult);
        const capOthers = capUsedFor(s.teamTri, allPlayers(pool), s.assignments, s.teamTri, s.deadCap, playerId);
        if (capOthers + deal.capHit > currentCap(s)) return {}; // can't fit it — UI blocks this too
        return { contracts: { ...s.contracts, [playerId]: deal } };
      }),

      signFreeAgent: (playerId) => set((s) => {
        if (!s.teamTri || !s.fa) return {};
        const pool = { rosters: s.rosters, playerMods: s.playerMods, prospects: s.prospects, contracts: s.contracts, retired: s.retired };
        const p = allPlayers(pool).find((x) => x.id === playerId);
        if (!p || p.team !== FA_TEAM) return {};
        const deal = faAsk(p, s.fa.year);
        const capUsed = capUsedFor(s.teamTri, allPlayers(pool), s.assignments, s.teamTri, s.deadCap);
        if (capUsed + deal.capHit > currentCap(s)) return {}; // can't fit it — UI blocks this too
        return {
          rosters: { ...s.rosters, [playerId]: s.teamTri },
          contracts: { ...s.contracts, [playerId]: deal },
          fa: { ...s.fa, signed: [...s.fa.signed, playerId] },
        };
      }),

      resignPlayer: (playerId, priceMult = 1) => set((s) => {
        if (!s.teamTri || !s.fa) return {};
        const pool = { rosters: s.rosters, playerMods: s.playerMods, prospects: s.prospects, contracts: s.contracts, retired: s.retired };
        const p = allPlayers(pool).find((x) => x.id === playerId);
        if (!p) return {};
        const deal = withPrice(faAsk(p, s.fa.year), priceMult);
        const capUsed = capUsedFor(s.teamTri, allPlayers(pool), s.assignments, s.teamTri, s.deadCap);
        if (capUsed + deal.capHit > currentCap(s)) return {};
        return {
          contracts: { ...s.contracts, [playerId]: deal },
          fa: { ...s.fa, yourExpiring: s.fa.yourExpiring.filter((id) => id !== playerId), signed: [...s.fa.signed, playerId] },
        };
      }),

      releasePlayer: (playerId) => set((s) => {
        if (!s.fa) return {};
        const lineups = { ...s.lineups }; if (s.teamTri) delete lineups[s.teamTri];
        return {
          rosters: { ...s.rosters, [playerId]: FA_TEAM },
          fa: { ...s.fa, yourExpiring: s.fa.yourExpiring.filter((id) => id !== playerId) },
          lineups,
        };
      }),

      startNextSeason: () => set((s) => {
        const year = s.draft?.year ?? s.fa?.year ?? s.seasonYear + 1;
        let rosters = s.rosters;
        let contracts = s.contracts;
        let retired = s.retired;

        // AI free agency: teams sign UFAs who upgrade them, bumping their weakest
        // player; then the unsigned pool is capped so the league stays balanced.
        if (s.fa) {
          const pool = { rosters: s.rosters, playerMods: s.playerMods, prospects: s.prospects, contracts: s.contracts, retired: s.retired };
          const everyone = allPlayers(pool);
          const byId = new Map(everyone.map((p) => [p.id, p]));
          const teamTris = [...new Set(everyone.map((p) => p.team))].filter((t) => t && t !== FA_TEAM);
          const teams: MarketTeam[] = teamTris.filter((tri) => tri !== s.teamTri).map((tri) => { // the AI never signs for you
            const roster = everyone.filter((p) => p.team === tri);
            return {
              tri,
              capUsed: capUsedFor(tri, everyone, {}, null, s.deadCap),
              players: roster.map((p) => ({ id: p.id, value: valueOfPlayer(p), capHit: p.contract?.capHit ?? 0, isGoalie: p.pos === "G" })),
            };
          });
          const freeAgents = everyone.filter((p) => p.team === FA_TEAM);
          const { signings, released } = aiSignMarket(freeAgents, teams, year, new Rng(year * 3301 + 11), 60, capForYear(year));

          rosters = { ...rosters };
          contracts = { ...contracts };
          for (const sg of signings) { rosters[sg.playerId] = sg.team; contracts[sg.playerId] = sg.contract; }
          for (const id of released) {
            rosters[id] = FA_TEAM;
            const c = byId.get(id)?.contract;
            if (c) contracts[id] = lapsedContract(c);
          }

          // Safety net: any team left without a goalie (retirements, trades, an old
          // save) signs the best available free-agent netminder.
          const afterSignings = allPlayers({ rosters, playerMods: s.playerMods, prospects: s.prospects, contracts, retired: s.retired });
          const goalieCount: Record<string, number> = {};
          for (const p of afterSignings) if (p.pos === "G" && p.team !== FA_TEAM) goalieCount[p.team] = (goalieCount[p.team] ?? 0) + 1;
          const spareGoalies = afterSignings.filter((p) => p.team === FA_TEAM && p.pos === "G").sort((a, b) => valueOfPlayer(b) - valueOfPlayer(a));
          let gi = 0;
          for (const tri of teamTris) {
            if ((goalieCount[tri] ?? 0) >= 1 || gi >= spareGoalies.length) continue;
            const g = spareGoalies[gi++];
            rosters[g.id] = tri;
            contracts[g.id] = faAsk(g, year);
          }

          // Wash out the least valuable unsigned players beyond the pool cap.
          const poolNow = allPlayers({ rosters, playerMods: s.playerMods, prospects: s.prospects, contracts, retired: s.retired }).filter((p) => p.team === FA_TEAM);
          const washed = overflowRetirees(poolNow, FA_POOL_CAP);
          if (washed.length) retired = [...retired, ...washed];
        }

        // every AI club opens the new season cap-compliant
        rosters = { ...rosters };
        contracts = { ...contracts };
        const capCuts = aiCapCompliance({ ...s, retired } as GmState, rosters, contracts, year);

        // coaches' deals run down; those that expire leave the club
        let staff = s.staff;
        if (s.teamTri) {
          const cur = staffFor(s, s.teamTri);
          staff = {};
          for (const r of ROLES) { const c = cur[r]; if (c && c.years > 1) staff[r] = { ...c, years: c.years - 1 }; }
        }

        return { staff, waivers: [], talks: {}, capCheckedYear: year, capReport: { year, released: capCuts.length }, rosters, contracts, retired, draft: null, fa: null, seasonYear: year, seasonEpoch: s.seasonEpoch + 1, tradeDeadline: { year, passed: false, report: [] }, tradeOffers: [] };
      }),

      resetFranchise: () => set(() => {
        try { localStorage.removeItem(SEASON_SAVE_KEY); } catch { /* ignore */ }
        return { rosters: {}, pickOwners: {}, lineups: {}, tactics: {}, assignments: {}, scouting: { year: 0, levels: {} }, playerMods: {}, prospects: [], contracts: {}, retired: [], deadCap: {}, tradeDeadline: { year: 0, passed: false, report: [] }, history: [], tradeOffers: [], tradeBlock: [], offerClock: { year: 0, phase: "season", day: 0 }, capCheckedYear: 0, capReport: null, careers: {}, transactions: [], aiTradeClock: { year: 0, phase: "season", day: 0 }, draft: null, fa: null, seasonYear: 2026, seasonEpoch: 0, owner: freshOwner(null, 2026), inbox: [], staff: null, staffMarket: null, staffSeverance: { year: 0, amount: 0 }, waivers: [], waiverLog: [], clearedWaivers: {}, waiverClock: { year: 0, day: 0 }, talks: {} };
      }),
    }),
    { name: "nhl-gm-v1" },
  ),
);

/** The draft class you can scout right now: the active draft's, else next summer's. */
export function draftClassYear(s: Pick<GmState, "draft" | "seasonYear">): number {
  return s.draft?.year ?? s.seasonYear + 1;
}

/** Your scouting level on a prospect for the current class. */
export function scoutLevel(s: Pick<GmState, "scouting" | "draft" | "seasonYear">, playerId: number): number {
  return s.scouting.year === draftClassYear(s) ? (s.scouting.levels[playerId] ?? 0) : 0;
}

/** How a team ranks prospects: you go by your scouting reports, AI teams by their own scouts. */
function boardFor(s: GmState, team: string): (p: LeaguePlayer) => number {
  if (team === s.teamTri) return (p) => perceivedValue(p, scoutReport(p, scoutLevel(s, p.id)));
  return (p) => aiPerceivedValue(p, team);
}

function applyPick(s: GmState, d: DraftState, sel: LeaguePlayer): Partial<GmState> {
  const team = d.order[d.onClock];
  const picks = [...d.picks, { overall: d.onClock + 1, round: Math.floor(d.onClock / 32) + 1, team, playerId: sel.id, playerName: sel.name }];
  const pool = d.pool.filter((p) => p.id !== sel.id);
  const prospects = [...s.prospects, { ...sel, team }];
  return { draft: { ...d, pool, picks, onClock: d.onClock + 1 }, prospects };
}

/** Slices that compose the live player pool, with stable identity. */
export const usePlayerPool = () =>
  useGm(useShallow((s) => ({ rosters: s.rosters, playerMods: s.playerMods, prospects: s.prospects, contracts: s.contracts, retired: s.retired })));
