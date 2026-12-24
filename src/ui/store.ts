/**
 * Global GM state: your team, custom lineups, trade-driven roster changes, and
 * the offseason (player development + the draft). Everything composes into the
 * live player pool via league.ts `allPlayers`.
 */
import { count } from "../engine/words.ts";
import { signed } from "./format.ts";
import type { Suspension } from "../engine/season/safety.ts";
import type { Scout, RegionId } from "../engine/scoutTrips.ts";
import { create } from "zustand";
import { START_TRUST, FIRED_BELOW, type OwnerGoals, type OwnerReview } from "../engine/owner.ts";
import { NORMAL_DIFFICULTY, type Difficulty } from "../engine/difficulty.ts";
import type { InboxMessage } from "./inboxTypes.ts";
import { openTalk, respond, type Talk, type TalkKind, type Terms } from "../engine/negotiation.ts";
import { traitsOf, has as hasTrait, talkTraits } from "../engine/personality.ts";
import { autoCaptaincy, lineKeys, linesChanged, chemistryTarget, driftChemistry, LINE_CHANGE_COST, type Captaincy } from "../engine/chemistry.ts";
import type { Lineup as LineupT } from "../engine/types.ts";
import { intensityGrowth, focusDeltas, type Focus, type Intensity } from "../engine/training.ts";
import type { RankLine } from "../engine/rankings.ts";
import { moodFor, PRESS_TRUST_CAP, MOOD_DAYS, type Presser, type Effects } from "../engine/press.ts";
import type { BreakRecord } from "../engine/intlRun.ts";
import type { WjcRecord } from "../engine/wjc.ts";
import type { DeskDeal, Rumour } from "../engine/season/deadlineDesk.ts";
import type { GmDeal, Offer, Opening } from "../engine/career.ts";
import type { Magazine } from "../engine/preview.ts";
import { makeGmTrades } from "../engine/season/aiGm.ts";
import { makePitch } from "../engine/season/pitches.ts";
import type { LtirSpot } from "../engine/medical.ts";
import { FRESH_ROOM, type RoomState } from "../engine/locker.ts";
import { agentFor, faFit, rfaHoldoutChance, agentTalkMods } from "../engine/agents.ts";
import { prospectFromDraft, prospectToPlayer, pipelineOffseason, entryLevelDeal, backToJunior, canSignNow, ageDec31, leagueName, type Prospect } from "../engine/pipeline.ts";
import { nationOf as nationFor } from "../engine/intl.ts";
import nationsTable from "../data/generated/nations.json";
import { FRESH_RIVALRY, coolOff, type RivalryState } from "../engine/rivalry.ts";
import { defaultGm, newGm, pickCoach, summerCalls, type Gm, type FrontOfficeMove } from "../engine/frontOffice.ts";
import { claimChance, claimWinner, aiWaiverCandidate, clearMarkOf, USER_WAIVER_DAYS, AI_WAIVER_DAYS, DEADLINE_RECALLS, NHL_ROSTER_MIN, type WaiverEntry, type WaiverResult, type ClearMark, type WaiverStatus } from "../engine/waivers.ts";
import { waiverStatusOf, exemptOf } from "./waiverInfo.ts";
import { defaultStaff, coachMarket, devChance, staffPayroll, extensionSalary, ROLES, MEDICAL_ROLES, type Coach, type Staff, type StaffRole } from "../engine/coaches.ts";
import { DEFAULT_STAFF_BUDGET } from "../engine/owner.ts";
import { persist } from "zustand/middleware";
import { useShallow } from "zustand/react/shallow";
import type { Lineup, Contract } from "../engine/types.ts";
import type { Tactics, GamePlan } from "../engine/tactics.ts";
import type { LeaguePlayer } from "../engine/roster.ts";
import { allPlayers, teamByTri, playerById } from "./league.ts";
import { legacyOf, honouringClubs, realRetired, REAL_RETIREES } from "./legacyOffice.ts";
import { hofClass, careerLine, trophyLine, type Inductee } from "../engine/legacy.ts";
import { generateProspectClass, generateJourneymen } from "../engine/offseason/prospects.ts";
import { runLottery, aiSelect, type DraftPickMade, type Lottery } from "../engine/offseason/draft.ts";
import { scoutReport, perceivedValue, aiPerceivedValue, SCOUT_BUDGET, MAX_SCOUT_LEVEL } from "../engine/offseason/scouting.ts";
import { retires } from "../engine/offseason/development.ts";
import { arcOf, curveDelta, summerTurn, performance, ahlPerformance, arcStory, KIND_LABEL, GOOD_KINDS, type ArcEvent } from "../engine/arcs.ts";
import { autoLineupFor } from "../engine/roster.ts";
import { faAsk, inSeasonAsk, aiResign, aiSignMarket, overflowRetirees, lapsedContract, extensionContract, maxExtensionYears, clauseFor, expiryFor, FA_TEAM, MAX_TERM_NEW, type MarketTeam } from "../engine/offseason/freeagency.ts";
import { qualifyingOffer, arbEligible, aiSheetFor, compensation, describeComp, pickId, playerSignsSheet, aiMatches, comparables, arbValue, playerFiling, arbAward, walkAwayThreshold, SHEET_MAX_YEARS, type CompPick } from "../engine/rfa.ts";
import { valueOfPlayer, generatePicks, picksAhead, type DraftPickAsset } from "../engine/trades.ts";
import { isPick, type DealAsset, type Line, type PickResult } from "../engine/dealLookback.ts";
import { leagueDate, LATEST } from "../data/leagueData.ts";
import { REAL_PICKS, REAL_PROTECTED } from "./realPicks.ts";
import { pickSlots, usedPicks, boardAfter, boardPicks, movePicks, pickWorthNow, settleProtected, type KeptPick } from "./pickOutlook.ts";
import { makeOffers, offerStillValid, type TradeOffer, type OfferContext, type TradeTerms } from "../engine/season/offers.ts";
import type { LeagueTransaction } from "../engine/season/aiTrades.ts";
import { LEAGUE } from "./league.ts";
import { generateDeadlineTrades, type DeadlineDeal } from "../engine/season/deadline.ts";
import { awardPremium, type SeasonAwards } from "../engine/season/awards.ts";
import type { TeamRecord, SeasonPlayerStat } from "../engine/season/types.ts";
import { capForYear, capFloorForYear, salaryScale, buyoutTerms, LEAGUE_MIN, formatCap, DATA_SEASON, OPENING_GRACE } from "../engine/contracts.ts";
import { minorsSet, splitRoster, activeCount, onReserve, fullStrength, aiAssignments, dressedIn, playingTimeDev, teamCapCharge, CONTRACT_LIMIT, NHL_ROSTER_MAX, type Assignment } from "../engine/minors.ts";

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
  const compose = () => allPlayers({ rosters, playerMods: s.playerMods, prospects: s.prospects, contracts, retired: s.retired, ltir: s.ltir });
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

/** Save key for the season in progress (saved by ui/season/seasonSession.ts). */
export const SEASON_SAVE_KEY = "nhl-gm-season-v1";

/** A contract re-priced by a morale multiplier (hometown discount / unhappy premium). */
export function withPrice(c: Contract, mult: number): Contract {
  if (mult === 1) return c;
  return { ...c, capHit: Math.max(775_000, Math.round((c.capHit * mult) / 25_000) * 25_000) };
}

/** Everything the trade engines need about the league right now, from your side. */
export function offerContext(
  s: GmState, players: LeaguePlayer[], phase: "season" | "offseason", day: number, records?: Record<string, TeamRecord>, terms?: TradeTerms,
): OfferContext {
  const you = s.teamTri!;
  return {
    terms, you, players, year: s.seasonYear, phase, day, records,
    aiTeams: LEAGUE.teams.map((t) => t.tri).filter((t) => t !== you),
    teamNames: Object.fromEntries(LEAGUE.teams.map((t) => [t.tri, t.short])),
    picks: tradablePicks(s, records),
    pickOwner: (id: string, orig: string) => s.pickOwners[id] ?? orig,
    capUsed: (tri: string) => capUsedFor(tri, players, s.assignments, you, s.deadCap),
    capAfter: (partner, youSend, youReceive) => capAfterTrade(players, you, partner, youSend, youReceive, s.assignments, s.deadCap),
    cap: currentCap(s),
  };
}

/** Every pick on the trade market: the next draft's (the ones not used yet) and the three after it. */
export function tradablePicks(s: GmState, records?: Record<string, TeamRecord>): DraftPickAsset[] {
  const used = usedPicks(s.draft);
  return picksAhead(LEAGUE.teams.map((t) => t.tri), tradablePickYear(s), pickSlots(s, records)).filter((p) => !used.has(p.id)).map((p) => (s.pickTop[p.id] ? { ...p, top: s.pickTop[p.id] } : p));
}

/** The next draft whose picks are on the trade market: this summer's until it has been held, then next year's. */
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
export interface DeadCapCharge { id: number; name: string; annual: number; years: number; retained?: boolean; floor?: boolean /* a salary-floor shortfall, paid as a league penalty */ }
/** Contracts a club is retaining salary on right now (the CBA allows three). */
export const retainedCount = (charges?: DeadCapCharge[]) => (charges ?? []).filter((c) => c.retained && c.years > 0).length;
/** Keep `pct` of a traded player's cap hit with `by`: his deal gets cheaper, and the club carries the rest as dead cap for its remaining years. */
function retain(contracts: Record<number, Contract>, deadCap: Record<string, DeadCapCharge[]>, p: LeaguePlayer, pct: number, by: string) {
  const c = contracts[p.id] ?? p.contract;
  if (!c || pct <= 0) return;
  const kept = Math.round((c.capHit * pct) / 2_500) * 2_500;
  contracts[p.id] = { ...c, capHit: c.capHit - kept };
  deadCap[by] = [...(deadCap[by] ?? []), { id: p.id, name: `${p.name} (${Math.round(pct * 100)}% retained)`, annual: kept, years: c.yearsRemaining, retained: true }];
}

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
/**
 * How far over the cap a club may open the first season. Its real roster is legal, but this game's simpler sums
 * (no daily cap count, no bonus cushions) can read it over: each club gets at least OPENING_GRACE, and enough
 * for the roster it really has.
 */
export function openingAllowance(tri: string, year: number): number {
  if (year !== DATA_SEASON) return 0;
  let extra = openingOver.get(tri);
  if (extra === undefined) openingOver.set(tri, (extra = Math.max(capUsedFor(tri, LEAGUE.players, {}, null, {}), capUsedFor(tri, LEAGUE.players, {}, tri, {})) - capForYear(year)));
  return Math.max(OPENING_GRACE, extra);
}
const openingOver = new Map<string, number>();
/** Cap room next season for a deal that starts then: that season's cap, less everyone already signed for it (extensions at their new price) and the dead cap still running. */
export function nextSeasonRoom(s: Pick<GmState, "teamTri" | "assignments" | "deadCap" | "draft" | "fa" | "seasonYear">, players: LeaguePlayer[], excludeId: number): number {
  const tri = s.teamTri!, mine = players.filter((p) => p.team === tri);
  const minors = minorsSet(mine, s.assignments, tri);
  const signed = mine.flatMap((p) => {
    const c = p.contract, hit = !c || p.id === excludeId ? null : c.yearsRemaining > 1 ? c.capHit : c.extension?.capHit;
    return hit == null ? [] : [{ ...p, injury: undefined, ltirRelief: undefined, contract: { ...c!, capHit: hit } } as LeaguePlayer]; // (long-term injured relief is for this season only)
  });
  return capForYear(capYear(s) + 1) - teamCapCharge(signed, minors) - deadCapTotal((s.deadCap[tri] ?? []).filter((c) => c.years > 1));
}
/**
 * Both clubs' cap once a trade is done, counted as the game will count it then: each player at his real charge (LTIR at
 * nothing, a minor-leaguer at the buried part), with the roster refilled from the minors. `sent` and `received` carry any
 * retained salary already taken off; `kept` is what each side keeps as dead cap.
 */
export function capAfterTrade(
  players: LeaguePlayer[], you: string, partner: string, sent: LeaguePlayer[], received: LeaguePlayer[],
  assignments: Record<number, Assignment>, deadCap: Record<string, DeadCapCharge[]>, kept = { you: 0, partner: 0 },
): { you: number; partner: number } {
  const out = new Map(sent.map((p) => [p.id, p])), inn = new Map(received.map((p) => [p.id, p]));
  const after = players.map((p) => (out.has(p.id) ? { ...out.get(p.id)!, team: partner } : inn.has(p.id) ? { ...inn.get(p.id)!, team: you } : p));
  return { you: capUsedFor(you, after, assignments, you, deadCap) + kept.you, partner: capUsedFor(partner, after, assignments, you, deadCap) + kept.partner };
}
/** A club's coaching staff: yours as hired; everyone else's as they've always been, unless they've made a change. */
export function staffFor(s: Pick<GmState, "teamTri" | "staff"> & { aiStaff?: Record<string, Staff> }, tri: string): Staff {
  return tri === s.teamTri && s.staff ? s.staff : s.aiStaff?.[tri] ?? defaultStaff(tri);
}
/** A club's general manager (yours is you). */
export function gmFor(s: { gms?: Record<string, Gm> }, tri: string): Gm {
  return s.gms?.[tri] ?? defaultGm(tri);
}
/** A coach out of work after being let go, with how it ended. */
export type PoolCoach = Coach & { firedBy?: string; firedYear?: number; note?: string };
/** The coach market is for the season ahead: next year's during the offseason. */
export const marketYear = (s: Pick<GmState, "draft" | "fa" | "seasonYear">) => (s.draft || s.fa ? s.seasonYear + 1 : s.seasonYear);
/** Coaches available to hire right now. */
export function marketFor(s: Pick<GmState, "draft" | "fa" | "seasonYear" | "staffMarket" | "teamTri" | "staff"> & { coachPool?: PoolCoach[]; aiStaff?: Record<string, Staff> }): Coach[] {
  const y = marketYear(s);
  // coaches other clubs have let go are looking for work too (until someone hires them)
  const employed = new Set(Object.values(s.aiStaff ?? {}).map((st) => st.head?.id));
  const pool = (s.coachPool ?? []).filter((c) => !employed.has(c.id));
  const base = s.staffMarket && s.staffMarket.year === y ? s.staffMarket.coaches : coachMarket(y);
  const mine = new Set(ROLES.map((r) => (s.teamTri ? staffFor(s, s.teamTri)[r]?.id : undefined)));
  return [...pool.filter((c) => !base.some((b) => b.id === c.id)), ...base].filter((c) => !mine.has(c.id) && !employed.has(c.id));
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
/** Can this player go down without waivers right now (exempt, cleared or not)? */
export function waiverStatusFor(s: Pick<GmState, "careers" | "clearedWaivers" | "seasonYear">, p: Pick<LeaguePlayer, "id" | "age" | "pos" | "contract">, gpNow = 0, today = 0): WaiverStatus {
  return waiverStatusOf(s, p, gpNow, today);
}
/** Does sending this player down need waivers right now? */
export function needsWaivers(s: Pick<GmState, "careers" | "clearedWaivers" | "seasonYear">, p: Pick<LeaguePlayer, "id" | "age" | "pos" | "contract">, gpNow = 0, today = 0): boolean {
  return waiverStatusOf(s, p, gpNow, today).kind === "needs";
}
/** One roster move: who comes up, who goes down (either may be missing). */
export interface RosterMove {
  up: number | null;
  down: number | null;
  day: number; // season day
  waivers: boolean; // the regular season is under way: waivers apply
  downNeedsWaivers: boolean; // the player going down isn't exempt and hasn't cleared
  emergency: boolean; // short of 12 F / 6 D / 2 G healthy: doesn't use a post-deadline recall
}
/** Regular recalls you have left after the trade deadline (null before it). */
export function recallsLeft(s: Pick<GmState, "recalls" | "seasonYear" | "tradeDeadline">): number | null {
  if (!(s.tradeDeadline.passed && s.tradeDeadline.year === s.seasonYear)) return null;
  return Math.max(0, DEADLINE_RECALLS - (s.recalls?.year === s.seasonYear ? s.recalls.used : 0));
}
/** Chance per AI club per day of waiving a veteran it's sending down. */
const AI_WAIVE_PER_DAY = 0.05;
/** Why you can't claim this player (cap room, contract limit), or null. */
export function userClaimProblem(s: GmState, playerId: number): string | null {
  if (!s.teamTri) return "Pick a team first.";
  const players = allPlayers({ rosters: s.rosters, playerMods: s.playerMods, prospects: s.prospects, contracts: s.contracts, retired: s.retired, ltir: s.ltir });
  const p = players.find((x) => x.id === playerId);
  if (!p) return "He isn’t in the league.";
  const mine = players.filter((x) => x.team === s.teamTri);
  if (mine.length >= CONTRACT_LIMIT) return `You’re at the ${CONTRACT_LIMIT}-contract limit.`;
  const room = currentCap(s) - capUsedFor(s.teamTri, players, s.assignments, s.teamTri, s.deadCap);
  const hit = p.contract?.capHit ?? 0;
  if (hit > room) return `His ${formatCap(hit)} cap hit doesn’t fit: you have ${formatCap(Math.max(0, room))} in room.`;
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
/**
 * What talks with him open at, over his market price (and any mood or award premium): his traits, his agent's style and,
 * for a free agent, how he sees your club. The lists show the price he'll really ask (beta review B-58); null when he
 * won't talk to you at all.
 */
export function askMultFor(s: Pick<GmState, "owner" | "teamTri">, p: LeaguePlayer, kind: TalkKind): number | null {
  const agent = agentFor(p.id, p.overall), own = kind !== "fa";
  let fit = 1;
  if (kind === "fa") {
    const tier = s.owner.goals?.team === s.teamTri ? s.owner.goals.tier : null;
    const f = faFit({ age: p.age ?? 27, overall: p.overall, style: agent.style, traits: traitsOf(p), club: s.teamTri ?? "", contender: tier === "contender" || tier === "playoff", rebuilding: tier === "rebuild" });
    if (f.refuse) return null;
    fit = f.mult;
  }
  return fit * talkTraits(traitsOf(p), own).askMult * agentTalkMods(agent.style, own).askMult;
}

function suitors(s: GmState, players: LeaguePlayer[], p: LeaguePlayer, aav: number): string[] {
  const cap = currentCap(s);
  const grp = (pos: string) => (pos === "G" ? "G" : pos === "D" ? "D" : "F");
  const out: { tri: string; score: number }[] = [];
  const byTeam: Record<string, LeaguePlayer[]> = {};
  for (const x of players) if (x.team && x.team !== FA_TEAM) (byTeam[x.team] ??= []).push(x);
  for (const tri in byTeam) {
    if (tri === s.teamTri) continue;
    const room = cap - capUsedFor(tri, players, s.assignments, s.teamTri, s.deadCap);
    if (room < aav) continue;
    const nhl = splitRoster(byTeam[tri], aiAssignments(byTeam[tri])).nhl.filter((x) => grp(x.pos) === grp(p.pos));
    const worst = nhl.sort((a, b) => a.overall - b.overall)[0];
    // the clubs he'd help come first, with a steady spread player to player. Sorted by room alone, the same three clubs
    // wanted every free agent all summer (beta review B-57); by the full upgrade over the club's weakest man, the same
    // three clubs wanted every forward (B-57 again). So the upgrade counts only up to a point, and the hash is mixed in
    // 32-bit integer steps (an id times a 32-bit constant overflows a double's precision and lost its low bits).
    if (worst && p.overall >= worst.overall + 2) {
      let h = Math.imul(p.id | 0, 0x9e3779b1) ^ Math.imul(tri.charCodeAt(0) | (tri.charCodeAt(1) << 8) | (tri.charCodeAt(2) << 16), 0x85ebca6b);
      h ^= h >>> 16; h = Math.imul(h, 0x7feb352d); h ^= h >>> 15; h = Math.imul(h, 0x846ca68b); h ^= h >>> 16;
      out.push({ tri, score: Math.min(5, (p.overall - worst.overall) / 2) + Math.min(2, room / 6_000_000) + ((h >>> 0) % 1000) / 1000 * 6 });
    }
  }
  return out.sort((a, b) => b.score - a.score).map((x) => x.tri);
}

export interface ChemistryState {
  year: number;
  value: number; // 0-100, 50 neutral
  target: number; // where it's heading
  lines: string[]; // line and pair keys at the last update
  base: number[]; // the NHL roster on opening night
  day: number; // season day of the last update
  lastHit: number; // lines reshuffled at the last update
}
const FRESH_CHEMISTRY: ChemistryState = { year: 0, value: 50, target: 50, lines: [], base: [], day: 0, lastHit: 0 };

/** A club's captain and alternates: yours if you've named them (and they're still here), else the club's own picks. */
export function captaincyFor(s: Pick<GmState, "teamTri" | "captaincy">, tri: string, roster: LeaguePlayer[]): Captaincy {
  if (tri === s.teamTri && s.captaincy) {
    const here = new Set(roster.map((p) => p.id));
    return { captain: s.captaincy.captain != null && here.has(s.captaincy.captain) ? s.captaincy.captain : null, alternates: s.captaincy.alternates.filter((id) => here.has(id)) };
  }
  return autoCaptaincy(roster);
}

/** How many messages the inbox keeps. */
const INBOX_MAX = 250;
/** Cap on the unsigned free-agent pool; the least valuable beyond it wash out. */
const FA_POOL_CAP = 140;
import type { Yearbook } from "../engine/yearbook.ts";
import { Rng } from "../engine/sim/rng.ts";
import { saveStorage, persistStorage } from "./saveStore.ts";

export interface PlayerMod { ageDelta: number; ovrDelta: number; attr?: Record<string, number>; potDelta?: number; ir?: "IR" | null }
/** Development arcs: every turn so far, each player's overall by season (index = year - ARC_BASE), and mid-season checkpoints done. */
export interface ArcState { log: ArcEvent[]; history: Record<number, number[]>; mid: { year: number; done: number } }
export const ARC_BASE = 2026;
/** One AHL season: [year, club, gp, g, a, +/-, pim, w, l, otl, saves, shotsAgainst, shutouts]. */
export type AhlRow = [number, string, number, number, number, number, number, number, number, number, number, number, number];
/** The first week's checklist (steps done, hidden once finished or dismissed) and the page tips you've seen. */
export interface Onboarding { done: string[]; hidden: boolean; tipsSeen: string[]; tipsOff: boolean }
/** When you waved off a piece of your assistant's advice: the season, the part of it, and the day. */
export interface AdviceMark { year: number; stretch: string; day: number }
export const FRESH_ONBOARDING: Onboarding = { done: [], hidden: false, tipsSeen: [], tipsOff: false };
/** One of your trades: who went where (the season it counts for: an offseason trade counts for the coming one). */
export interface YourTrade { year: number; day?: number; offseason: boolean; team?: string /* the club you ran when you made it */; partner: string; sent: string[]; received: string[]; picksSent: number; picksReceived: number; out?: DealAsset[]; in?: DealAsset[] /* everything in it, as it was that day (trades from before this was kept have only the names) */ }
/** A player's season so far (games, goals, assists, saves, shots against, wins), while there's one on: set by the season (seasonSession.ts). */
export const seasonLine: { of: ((id: number) => Line | undefined) | null } = { of: null };
/** Everything one side sends in a trade, as it is today, to look back at later (dealOffice.ts). */
function dealAssets(s: GmState, pool: LeaguePlayer[], ids: number[], picks: string[], top: Record<string, number>, broker?: { pick: string; to: string }): DealAsset[] {
  const worth = pickWorthNow(s, null, tradablePickYear(s)), on = !s.draft && !s.fa;
  return [
    ...ids.flatMap((id): DealAsset[] => { const p = pool.find((x) => x.id === id), base = on ? seasonLine.of?.(id) : undefined; return p ? [{ id, name: p.name, pos: p.pos, age: p.age ?? 27, ovr: p.overall, val: valueOfPlayer(p), ...(base ? { base } : {}) }] : []; }),
    ...[...picks.map((pick) => ({ pick })), ...(broker ? [broker] : [])].map((x): DealAsset => ({ ...x, val: Math.round(worth(x.pick) * 10) / 10, ...(top[x.pick] ? { top: top[x.pick] } : {}) })),
  ];
}
/** The picks in your trades (and any given instead of one), whose use at the draft is worth noting. */
const followedPicks = (s: GmState): Set<string> => new Set([...(s.yourTrades ?? []).flatMap((t) => [...(t.in ?? []), ...(t.out ?? [])].flatMap((a) => (isPick(a) ? [a.pick] : []))), ...Object.values(s.pickResults ?? {}).flatMap((r) => ("instead" in r ? [r.instead] : []))]);

/** Your trade as a line in the league's transactions, beside the AI clubs' (beta review B-56). */
function yourTradeLine(seasonYear: number, t: YourTrade, sentIds: number[], recvIds: number[]): LeagueTransaction {
  const short = (tri: string) => LEAGUE.teams.find((x) => x.tri === tri)?.short ?? tri;
  const list = (names: string[], picks: number) => {
    const all = [...names, ...(picks ? [picks === 1 ? "a pick" : `${picks} picks`] : [])];
    return all.length <= 1 ? all[0] ?? "future considerations" : `${all.slice(0, -1).join(", ")} and ${all.at(-1)}`;
  };
  return { year: seasonYear, phase: t.offseason ? "offseason" : "season", day: t.day ?? 0, teams: [t.team ?? "", t.partner], players: [sentIds[0] ?? 0, recvIds[0] ?? 0],
    text: `${short(t.team ?? "")} trade ${list(t.sent, t.picksSent)} to ${short(t.partner)} for ${list(t.received, t.picksReceived)}` };
}
/** A Calder Cup: who won, who they beat, and how your affiliate did. */
export interface AhlCupRecord { year: number; champion: string; finalist: string; yours?: string }
export const FRESH_ARCS: ArcState = { log: [], history: {}, mid: { year: 0, done: 0 } };

export interface DraftState {
  year: number;
  order: string[]; // team per overall pick (length 224)
  base?: string[]; // the clubs in draft order before the lottery (older saves lack it)
  lottery?: Lottery; // how the top of the first round was drawn
  lotteryRevealed?: boolean; // you've watched (or skipped) lottery night
  kept?: KeptPick[]; // protected firsts that landed inside their protection
  pool: LeaguePlayer[]; // undrafted prospects remaining
  picks: DraftPickMade[];
  onClock: number;
}

export interface FaState {
  year: number;
  yourExpiring: number[]; // your players whose deals lapsed, awaiting re-sign / release
  signed: number[]; // ids you signed or re-signed this offseason (log)
  trimmed?: boolean; // training-camp cuts applied (rosters capped to the limit)
  rfa?: Record<number, YourRfa>; // your restricted free agents (older saves lack it: everyone was unrestricted)
  qoDone?: boolean; // you've submitted your qualifying offers
  rfaPool?: Record<number, AiRfa>; // other clubs' unsigned RFAs, open to offer sheets
}

/** One of your restricted free agents this summer. */
export interface YourRfa {
  qo: number; // his qualifying offer
  arb: boolean; // eligible for salary arbitration
  qualified?: boolean;
  filed?: boolean; // he's filed for arbitration: a hearing awaits unless you settle
  sheet?: { team: string; aav: number; years: number; picks: CompPick[] }; // a rival's offer sheet, awaiting your answer
  hearing?: { club: number; player: number; award: number; years: number; canWalk: boolean };
  done?: "signed" | "matched" | "lost" | "ufa" | "qo" | "award" | "walked" | "holdout";
}
/** Another club's unsigned RFA. */
export interface AiRfa {
  team: string; // the club holding his rights when the summer began
  qo: number;
  sheet?: { aav: number; years: number; result: "matched" | "declined"; why: string }; // your offer sheet and how it went
}
/** The outcome of your offer sheet. */
export interface SheetResult { ok: boolean; matched?: boolean; text: string }

/** A Hall of Famer, with his career as it stood when he went in. */
export interface HallMember extends Inductee { year: number; line: string; trophies: string; clubs: string[] }
/** A number a club retires in this league (raised during `season`). */
export interface RaisedNumber { tri: string; number: number; playerId: number; name: string; season: number; retiredYear: number }
const normName = (s: string) => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();

/** A morale lift (or sting) from something you said, per player, until a season day. */
export interface MoodBoost { year: number; until: number; label: string; ids: Record<number, number> }
/** What an answer did, for the press room to show. */
export interface PressApplied { fans: number; owner: number; mood: string }
export interface AnsweredPresser extends Presser { applied: (PressApplied | null)[] }
export interface PressState {
  year: number; // the season these belong to
  pending: AnsweredPresser[]; // waiting on you
  done: AnsweredPresser[]; // answered (or ducked), newest first
  lastDay: number; // season day of the last press conference called
  trust: number; // owner trust moved by press conferences this season
  promise: { year: number; kind: "cup" | "playoffs"; team?: string } | null; // a media-day promise, to the club you ran then
  boosts: MoodBoost[];
  used: string[]; // events already covered this season
}
export interface Headline { id: string; year: number; when: string; text: string; tone?: "good" | "bad"; source: "press" | "game" | "intl" | "story" }
/** A story in the league news (Around the League). */
export type NewsCat = "streak" | "night" | "column" | "injury" | "move" | "honour" | "rivalry" | "milestone" | "office" | "safety" | "event";
export interface NewsItem {
  id: string;
  year: number;
  when: string; // "Day 34", "Playoffs", "Offseason"
  cat: NewsCat;
  title: string;
  body: string; // a short story, two or three sentences
  teams: string[]; // clubs involved (for "Your club")
  players?: number[]; // players to link
  weight: number; // 1 minor ... 4 major
}
export interface NewsState { year: number; injDay: number; week: number }
/**
 * A player who won't play: refusing (he sits, still paid), suspended without
 * pay, an unsigned RFA holding out (must sign by December 1), or an RFA who
 * missed that deadline and can't play this season. `approved` is the clubs
 * he'd accept a trade to (his no-trade list, if he has a clause).
 */
export interface Holdout { id: number; name: string; team: string; year: number; since: number; kind: "refuses" | "suspended" | "rfa" | "ineligible"; approved: string[]; meetings: number; lastMeeting?: number; real?: boolean; seen?: boolean /* you've dealt with it, or left him out: it no longer holds the sim */ }
/** A pending free agent who's told his club he won't re-sign. */
export interface Demand { id: number; name: string; team: string; year: number; since: number }
/** Pro scouting: full reports you hold (player -> level 3), assignments under way, and your shortlist. */
export interface ProScoutState { known: Record<number, number>; queue: { id: number; due: number; year: number }[]; shortlist: number[] }
export const FRESH_PRO_SCOUT: ProScoutState = { known: {}, queue: [], shortlist: [] };
/**
 * Your scouting staff and their trips (engine/scoutTrips): the scouts, whether your scouting director sends them out
 * for you, the players and prospects they watch first (your scouting list), their recent reports, and the offseason
 * trips each has made (scout id -> the offseason stretch it was made in: one trip each).
 */
export interface ScoutLog { year: number; when: string; scout: string; region: RegionId; title: string; body: string }
export interface ScoutDesk { team: string | null; scouts: Scout[]; auto: boolean; watch: number[]; log: ScoutLog[]; windows: Record<string, string> }
export const FRESH_SCOUT_DESK: ScoutDesk = { team: null, scouts: [], auto: false, watch: [], log: [], windows: {} };
/** A dated update on a player in your system, from your development staff (newest last). */
export interface FarmNote { year: number; when: string; text: string; tone?: "good" | "bad" }
/** Where a player in your system stood when the staff last wrote about him: his season so far, his rating and where he played. */
export interface FarmMark { year: number; month: number; gp: number; g: number; a: number; sa: number; sv: number; ovr: number; where: string }
export interface FarmState { notes: Record<number, FarmNote[]>; marks: Record<number, FarmMark> }
export const FRESH_FARM: FarmState = { notes: {}, marks: {} };
/** Your GM career: your contract, the job market when you're on it, and how each job ended. */
export interface JobMarket {
  year: number;
  reason: "fired" | "resigned" | "approach" | "not renewed";
  openings: Opening[];
  interviews: Record<string, { answers: number[]; offer: Offer | null; feedback: string[]; declined?: boolean }>;
}
export interface CareerState { deal: GmDeal | null; quits: number; market: JobMarket | null; lastReview?: number; lines?: Record<string, { w: number; l: number; otl: number; pts: number; po: boolean; rounds: number; cup: boolean }>; departures: { year: number; team: string; how: JobMarket["reason"] | "hired away" }[] }
export const FRESH_CAREER: CareerState = { deal: null, quits: 0, market: null, departures: [] };
/** The deadline desk: this season's rumours and deadline deals, and the clock (hour 0 until deadline day, 9-15 on it). */
export interface DeskState { year: number; day: number; hour: number; deals: DeskDeal[]; rumours: Rumour[] }
/** The prospect pipeline: rights and signed juniors by player, and each club's 19-year-old CHL exception this season. */
export interface PipelineState { year: number; players: Record<number, Prospect>; exception: Record<string, number> }
const NEWS_MAX = 400;

export const FRESH_PRESS: PressState = { year: 0, pending: [], done: [], lastDay: -99, trust: 0, promise: null, boosts: [], used: [] };
const HEADLINES_MAX = 150;

/** A contract on agreed terms. */
const dealFor = (p: LeaguePlayer, t: { aav: number; years: number }): Contract =>
  ({ capHit: t.aav, yearsTotal: t.years, yearsRemaining: t.years, clause: clauseFor(p.overall), entryLevel: false, expiryStatus: expiryFor(p.age ?? 27, t.years) });
const poolOf = (s: GmState) => ({ rosters: s.rosters, playerMods: s.playerMods, prospects: s.prospects, contracts: s.contracts, retired: s.retired, ltir: s.ltir });
const msg = (m: Omit<InboxMessage, "read" | "kind" | "when"> & Partial<InboxMessage>): InboxMessage => ({ kind: "player", when: "Offseason", read: false, ...m });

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
  teams?: Record<string, TeamSeasonLine>; // every club's season (older saves lack it)
}

/** One club's season in the record book. */
export interface TeamSeasonLine { w: number; l: number; otl: number; pts: number; gf: number; ga: number; po?: string; cup?: boolean; rounds?: number }

export interface OwnerState {
  trust: number; // 0-100; below FIRED_BELOW at a season review and you're out
  goals: OwnerGoals | null; // this season's expectations
  reviews: OwnerReview[]; // every season-end review of your career, oldest first
  fired: OwnerReview | null; // set when the owner lets you go; cleared when you take a new job
  jobs: { team: string; year: number }[]; // clubs you've run, and the season you started
  checkIns?: OwnerCheckIn[]; // the owner's in-season check-ins (a third and two-thirds of the way in)
}
export interface OwnerCheckIn { year: number; team: string; mark: number; delta: number; trustAfter: number; note: string }

const freshOwner = (team: string | null, year: number, reviews: OwnerReview[] = [], jobs: OwnerState["jobs"] = []): OwnerState =>
  ({ trust: START_TRUST, goals: null, reviews, fired: null, jobs: team ? [...jobs, { team, year }] : jobs });

interface TradePayload {
  you: string; partner: string; sendPlayers: number[]; recvPlayers: number[]; sendPicks: string[]; recvPicks: string[];
  retain?: { id: number; pct: number }; // salary you keep on a player you send
  theirRetain?: { id: number; pct: number }; // salary they keep on a player you get
  protect?: Record<string, number>; // firsts in the deal with a protection: 10 is top-10 protected
  broker?: { tri: string; id: number; kept: number; pickId: string }; // a third club keeps this much of a player's salary, for your pick
}

export interface GmState {
  teamTri: string | null;
  lineups: Record<string, Lineup>;
  tactics: Record<string, Tactics>; // coaching settings (teams without one use the defaults)
  gamePlans: Record<string, GamePlan>; // your game plans, by opponent
  assignments: Record<number, Assignment>; // your pinned call-ups / send-downs (others are coach's choice)
  scouting: ScoutingState; // your scouting of the upcoming draft class
  rosters: Record<number, string>; // traded / free-agent players → team
  leagueDate: string; // the rosters this career started with (data/leagueData.ts)
  pickOwners: Record<string, string>;
  pickTop: Record<string, number>; // traded firsts with a protection: 10 is top-10 protected (pickOutlook.settleProtected)
  playerMods: Record<number, PlayerMod>; // offseason development
  prospects: LeaguePlayer[]; // drafted prospects that have joined teams
  contracts: Record<number, Contract>; // re-signings & free-agent deals
  retired: number[]; // players who have retired — out of the league
  deadCap: Record<string, DeadCapCharge[]>; // buyout dead money, per team
  tradeDeadline: TradeDeadlineState;
  yearbooks?: Record<number, Yearbook>; // each finished season of yours, written up as it ended (yearbookOffice.ts)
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
  clearedWaivers: Record<number, number | ClearMark>; // player -> when he cleared this season (free to go up and down for a while)
  rosterLock: { year: number; auto: number[] } | null; // your roster froze at the first game (auto: the pins that made); moves after that are yours
  recalls: { year: number; used: number }; // regular recalls made after the trade deadline
  waiverClock: { year: number; day: number }; // last time the wire was processed
  talks: Record<number, Talk>; // contract negotiations, by player
  captaincy: Captaincy | null; // your letters (null: the club's own picks)
  captainChange: { year: number; gp: number; stripped: number | null } | null; // last time you changed captains
  chemistry: ChemistryState;
  training: { intensity: Intensity; focus: Record<number, Focus> }; // your club's training program
  preview: { year: number; proj: Record<string, number>; late: boolean; mag?: Magazine } | null; // preseason projections and the season preview magazine
  rankings: { year: number; weeks: { week: number; day: number; lines: RankLine[] }[] } | null; // this season's power rankings
  grudges: Record<number, { year: number; label: string }>; // a sour contract summer, held against you for the season (year)
  press: PressState; // press conferences
  fans: { year: number; value: number; day: number }; // fan mood, 0-100
  headlines: Headline[]; // the beat writers' feed, newest first
  breaks: Record<number, BreakRecord>; // the midseason break's event, by season
  retiredYear: Record<number, number>; // player -> the summer he retired
  hall: HallMember[]; // the Hall of Fame classes inducted in this league
  numbers: RaisedNumber[]; // numbers clubs have retired in this league
  rivalry: RivalryState; // rivalry heat and head-to-head records
  aiStaff: Record<string, Staff>; // AI clubs' staffs after a coaching change (others are as they've always been)
  gms: Record<string, Gm>; // AI clubs' general managers after a change
  coachPool: PoolCoach[]; // coaches let go by other clubs, looking for work
  frontOffice: { year: number; week: number; firings: number; moves: FrontOfficeMove[] }; // coaching and GM changes
  storyFlags: string[]; // storylines already told (milestones, chases, revenge games, streaks)
  news: NewsItem[]; // Around the League, newest first
  newsState: NewsState; // what the news has covered this season
  newsSeen: string | null; // newest story you've seen
  proScout: ProScoutState; // pro scouting: reports, assignments, shortlist
  scoutDesk: ScoutDesk; // your scouts, their trips and your scouting list
  farm: FarmState; // your development staff's updates on the players in your system
  suspensionCarry?: { year: number; list: Suspension[] }; // the latest season's suspension rulings, for the next season to inherit
  outdoorBid?: number | null; // the season you've bid to host an outdoor game in
  arcs: ArcState; // development arcs: breakouts, stalls, late blooms, declines
  ahlCareers: Record<number, AhlRow[]>; // AHL seasons, by player
  medicalStaffAdded?: boolean; // an older save's staff has been given the medical roles (once)
  ltir: Record<number, LtirSpot>; // players on long-term injured reserve this season (yours and AI clubs')
  yourTrades: YourTrade[]; // the trades you've made (season they count for; latest last)
  pickResults?: Record<string, PickResult>; // what became of the picks in them, by the pick's id
  room: RoomState; // the locker room: moods by week, grievances, promises, ripples
  onboarding: Onboarding; // first-week checklist and page tips
  advice?: Record<string, AdviceMark>; // your assistant GM's advice you've waved off, by club and subject (assistant.ts); left out until you do
  quietAdvice: (key: string, mark: AdviceMark | null) => void;
  milestonesSeen?: string[]; // GM milestones already announced (milestones.ts); left out on a save from before them
  seasonCopyYear?: number; // the season a copy of this career was last kept for (careers.ts)
  combine?: { year: number } | null; // the draft class whose combine results you have (combineOffice.ts)
  difficulty?: Difficulty; // how hard the job is (Settings); left out = normal. Kept through a new career.
  setDifficulty: (patch: Partial<Difficulty>) => void;
  onboard: (patch: Partial<Onboarding> & { step?: string; tip?: string }) => void;
  setRoom: (room: RoomState) => void;
  setLtir: (id: number, spot: LtirSpot | null) => void;
  ahlCups: AhlCupRecord[]; // Calder Cup winners in this league
  recordAhlSeason: (rows: Record<number, AhlRow>) => void;
  recordAhlCup: (cup: AhlCupRecord, news: NewsItem[], msgs: InboxMessage[]) => void;
  applyArcTurns: (events: ArcEvent[], news: NewsItem[], msgs: InboxMessage[], year: number, done: number) => void;
  holdouts: Record<number, Holdout>; // players refusing to play, suspended, or unsigned RFAs holding out
  demands: Record<number, Demand>; // pending free agents who won't re-sign
  career: CareerState; // your GM career: contract, job market, departures
  desk: DeskState | null; // the trade deadline desk: this season's rumours, deals and the clock on deadline day
  pipeline: PipelineState; // prospects whose rights clubs hold, playing junior, college or in Europe
  wjc: Record<number, WjcRecord>; // the World Junior Championship, by the season it starts in

  setTeam: (tri: string) => void;
  hireCoach: (coachId: string) => string | null; // null on success, else why not
  fireCoach: (role: StaffRole) => void;
  extendCoach: (role: StaffRole, years: number) => string | null;
  waivePlayer: (playerId: number, day: number, replacement?: number) => void;
  rosterMove: (m: RosterMove) => string | null; // null on success, else why not
  lockRoster: () => void; // the first game: the coach stops moving players up and down on his own
  startTalks: (playerId: number, kind: TalkKind, moodMult?: number, years?: number) => string | null;
  talkOffer: (playerId: number, terms: Terms) => string | null;
  submitQualifyingOffers: (qualify: number[]) => void;
  callPresser: (p: Presser, key: string) => void;
  answerPress: (id: string, question: number, option: number) => void;
  /** Your assistant takes a press conference: the blandest answer to each question left. */
  simPress: (id: string) => void;
  duckPress: (day: number, year: number) => void;
  rollPress: (year: number) => void;
  setFans: (value: number, day: number, year: number) => void;
  pushHeadlines: (hs: Headline[]) => void;
  setBreak: (rec: BreakRecord) => void;
  setRivalry: (r: RivalryState) => void;
  setOutdoorBid: (year: number | null) => void;
  changeCoach: (tri: string, coach: Coach, move: FrontOfficeMove) => void;
  setFrontOffice: (fo: { year: number; week: number; firings: number }) => void;
  addStoryFlags: (flags: string[]) => void;
  postNews: (items: NewsItem[]) => void;
  setDesk: (desk: DeskState) => void;
  setCareer: (patch: Partial<CareerState>) => void;
  setHoldout: (h: Holdout | null, id?: number) => void;
  setReserve: (id: number, on: boolean) => void;
  scoutPro: (id: number, due: number | null, year: number) => string | null;
  completeScouting: (day: number, year: number, all?: boolean) => number[];
  toggleShortlist: (id: number) => void;
  setScoutDesk: (f: (d: ScoutDesk) => ScoutDesk) => void;
  /** New updates on players in your system (and where each now stands). */
  addFarmNotes: (notes: Record<number, FarmNote[]>, marks?: Record<number, FarmMark>) => void;
  toggleWatch: (id: number) => void;
  /** What a stretch of scouting learned: report levels gained on draft prospects (for a class) and on pros. */
  addScouting: (classYear: number, prospects: Record<number, number>, pros: Record<number, number>) => void;
  setDemand: (d: Demand | null, id?: number) => void;
  recordInterview: (tri: string, it: JobMarket["interviews"][string]) => void;
  acceptJob: (offer: Offer) => void;
  resign: () => void;
  applyDeskDeal: (d: DeskDeal) => boolean;
  closeDeadline: (report: DeadlineDeal[]) => void;
  seedPipeline: (players: Record<number, Prospect>, pros: LeaguePlayer[], year: number) => void;
  setPipeline: (players: Record<number, Prospect>) => void;
  setWjc: (rec: WjcRecord) => void;
  signProspect: (id: number, when: { date: Date; offseason: boolean }) => string | null;
  promoteProspect: (id: number, to: "NHL" | "AHL") => string | null;
  releaseRights: (id: number) => void;
  setNewsState: (st: NewsState) => void;
  markNewsSeen: () => void;
  addBoosts: (boosts: MoodBoost[]) => void;
  answerSheet: (playerId: number, match: boolean) => void;
  tenderSheet: (playerId: number, terms: Terms) => SheetResult;
  arbitrate: (playerId: number, clubFigure: number, years: 1 | 2) => void;
  settleAward: (playerId: number, accept: boolean) => void;
  setCaptaincy: (c: Captaincy, gp: number) => void;
  setFocus: (playerId: number, focus: Focus) => void;
  setIntensity: (intensity: Intensity) => void;
  setPreview: (p: { year: number; proj: Record<string, number>; late: boolean; mag?: Magazine }) => void;
  pushRankings: (year: number, week: { week: number; day: number; lines: RankLine[] }) => void;
  updateChemistry: (o: { year: number; day: number; lineup: LineupT; nhlIds: number[]; ptsPct: number | null; avgMorale: number | null }) => void;
  claimWaiver: (playerId: number) => string | null; // toggles your claim; null on success, else why not
  processWaivers: (p: { day: number; records: Record<string, TeamRecord>; gpOf?: (id: number) => number }) => void;
  postMessages: (msgs: InboxMessage[]) => void;
  markRead: (id: string | "all") => void;
  setOwnerGoals: (goals: OwnerGoals) => void;
  applyOwnerReview: (review: OwnerReview) => void;
  /** An in-season check-in: trust moves now, and if it's gone, so are you (`fired` is the send-off). */
  ownerCheckIn: (c: OwnerCheckIn, fired: OwnerReview | null) => void;
  /** Opening night with payroll under the salary floor: the shortfall is paid as a league penalty and counts on the cap. */
  payFloorShortfall: (amount: number) => void;
  /** Under the salary floor on opening night: sign free agents to reach it (any gap left is paid as the penalty). */
  reachFloor: () => { signed: { id: number; name: string; capHit: number }[]; penalty: number };
  takeJob: (tri: string) => void;
  setLineup: (tri: string, lineup: Lineup) => void;
  clearLineup: (tri: string) => void;
  setTactics: (tri: string, tactics: Tactics) => void;
  setGamePlan: (opp: string, plan: GamePlan | null) => void;
  assignPlayer: (playerId: number, where: Assignment | null) => void;
  scoutProspect: (playerId: number) => void;
  executeTrade: (t: TradePayload) => void;
  refreshOffers: (p: { phase: "season" | "offseason"; day: number; records?: Record<string, TeamRecord>; wantsOut: number[]; terms?: TradeTerms }) => void;
  executeOffer: (o: TradeOffer, terms?: TradeTerms) => boolean; // with terms, a player whose clause blocks the move stops it
  toggleBlock: (playerId: number) => void;
  ensureCapCompliance: () => void;
  recordCareers: (year: number, stats: Record<number, SeasonPlayerStat>) => void;
  runAiTrades: (p: { phase: "season" | "offseason"; day: number; records?: Record<string, TeamRecord> }) => void;
  declineOffer: (id: string) => void;
  runTradeDeadline: (records: Record<string, TeamRecord>) => void;
  recordSeason: (record: SeasonRecord) => void;
  enterOffseason: (baseOrder: string[], lotteryTeams?: number) => void;
  revealLottery: () => void;
  draftSelect: (playerId: number) => void;
  draftAutoTo: (myTri: string) => void;
  /** One pick: the club on the clock takes the best player on its board (yours, from your scouting board, if your time runs out). */
  draftAdvance: () => void;
  draftSimRest: () => void;
  openFreeAgency: () => void;
  signFreeAgent: (playerId: number) => void;
  /** A free agent signed during the season (a one-year deal for the rest of it): null, or why not. */
  signInSeason: (playerId: number, seasonLeft: number) => string | null;
  /** AI clubs short of healthy players (injuries, suspensions) sign a free agent to fill in. */
  aiInSeasonSignings: (p: { day: number; out: ReadonlySet<number>; seasonLeft: number }) => void;
  /** A career's first season starts with nobody unsigned: put some journeymen on the market (once). */
  ensureFreeAgents: () => void;
  resignPlayer: (playerId: number, priceMult?: number) => void;
  releasePlayer: (playerId: number) => void;
  buyoutPlayer: (playerId: number) => void;
  startNextSeason: () => void;
  resetFranchise: () => void;
}

// press titles that open with a name (a player, the Stanley Cup) keep their capital after the colon
const NAMED_PRESSERS = new Set(["wantsout", "injury", "cup"]);

export const useGm = create<GmState>()(
  persist(
    (set, get) => ({
      teamTri: null,
      lineups: {},
      tactics: {},
      gamePlans: {},
      assignments: {},
      scouting: { year: 0, levels: {} },
      rosters: {},
      leagueDate: leagueDate(),
      pickOwners: { ...REAL_PICKS },
      pickTop: { ...REAL_PROTECTED },
      playerMods: {},
      prospects: [],
      contracts: {},
      retired: [],
      deadCap: {},
      tradeDeadline: { year: 0, passed: false, report: [] },
      history: [],
      yearbooks: {},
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
      rosterLock: null,
      recalls: { year: 0, used: 0 },
      waiverClock: { year: 0, day: 0 },
      talks: {},
      captaincy: null,
      captainChange: null,
      chemistry: FRESH_CHEMISTRY,
      training: { intensity: "normal", focus: {} },
      preview: null,
      rankings: null,
      grudges: {},
      press: FRESH_PRESS,
      fans: { year: 0, value: 55, day: 0 },
      headlines: [],
      breaks: {},
      retiredYear: {},
      hall: [],
      numbers: [],
      rivalry: FRESH_RIVALRY,
      aiStaff: {},
      gms: {},
      coachPool: [],
      frontOffice: { year: 0, week: 0, firings: 0, moves: [] },
      storyFlags: [],
      news: [],
      newsState: { year: 0, injDay: -1, week: 0 },
      newsSeen: null,
      pipeline: { year: 0, players: {}, exception: {} },
      wjc: {},
      desk: null,
      career: FRESH_CAREER,
      holdouts: {},
      demands: {},
      proScout: FRESH_PRO_SCOUT,
      scoutDesk: FRESH_SCOUT_DESK,
      farm: FRESH_FARM,
      arcs: FRESH_ARCS,
      ahlCareers: {},
      medicalStaffAdded: true,
      ltir: {},
      yourTrades: [],
      pickResults: {},
      room: FRESH_ROOM,
      onboarding: FRESH_ONBOARDING,
      ahlCups: [],

      // send a scout: a full report in a few days (straight away in the offseason, when due is null)
      scoutPro: (id, due, year) => {
        const s = get();
        const ps = s.proScout ?? FRESH_PRO_SCOUT;
        if ((ps.known[id] ?? 0) >= 3) return "You already have a full report on him.";
        if (ps.queue.some((q) => q.id === id)) return "A scout is already on him.";
        if (due == null) { set({ proScout: { ...ps, known: { ...ps.known, [id]: 3 } } }); return null; }
        if (ps.queue.length >= 4) return "All four of your scouts are out on assignments. Wait for a report to come in.";
        set({ proScout: { ...ps, queue: [...ps.queue, { id, due, year }] } });
        return null;
      },
      completeScouting: (day, year, all) => {
        const ps = get().proScout ?? FRESH_PRO_SCOUT;
        const done = ps.queue.filter((q) => all || q.year < year || q.due <= day);
        if (!done.length) return [];
        const known = { ...ps.known };
        for (const q of done) known[q.id] = 3;
        set({ proScout: { ...ps, known, queue: ps.queue.filter((q) => !done.includes(q)) } });
        return done.map((q) => q.id);
      },
      setScoutDesk: (f) => set((s) => ({ scoutDesk: f(s.scoutDesk ?? FRESH_SCOUT_DESK) })),
      addFarmNotes: (add, marks) => set((s) => {
        const f = s.farm ?? FRESH_FARM;
        const notes = { ...f.notes };
        for (const [id, ns] of Object.entries(add)) if (ns.length) notes[Number(id)] = [...(notes[Number(id)] ?? []), ...ns].slice(-30);
        return { farm: { notes, marks: marks ? { ...f.marks, ...marks } : f.marks } };
      }),
      toggleWatch: (id) => set((s) => {
        const d = s.scoutDesk ?? FRESH_SCOUT_DESK;
        return { scoutDesk: { ...d, watch: d.watch.includes(id) ? d.watch.filter((x) => x !== id) : [...d.watch, id] } };
      }),
      addScouting: (classYear, prospects, pros) => set((s) => {
        const levels = { ...(s.scouting.year === classYear ? s.scouting.levels : {}) };
        for (const [id, g] of Object.entries(prospects)) levels[Number(id)] = Math.min(MAX_SCOUT_LEVEL, (levels[Number(id)] ?? 0) + g);
        const ps = s.proScout ?? FRESH_PRO_SCOUT;
        const known = { ...ps.known };
        for (const [id, g] of Object.entries(pros)) known[Number(id)] = Math.min(3, (known[Number(id)] ?? 0) + g);
        return { scouting: { year: classYear, levels }, proScout: { ...ps, known } };
      }),
      toggleShortlist: (id) => set((s) => {
        const ps = s.proScout ?? FRESH_PRO_SCOUT;
        return { proScout: { ...ps, shortlist: ps.shortlist.includes(id) ? ps.shortlist.filter((x) => x !== id) : [...ps.shortlist, id] } };
      }),

      setHoldout: (h, id) => set((s) => { const n = { ...(s.holdouts ?? {}) }; if (h) n[h.id] = h; else if (id != null) delete n[id]; return { holdouts: n }; }),
      setDemand: (d, id) => set((s) => { const n = { ...(s.demands ?? {}) }; if (d) n[d.id] = d; else if (id != null) delete n[id]; return { demands: n }; }),

      setDesk: (desk) => set({ desk }),
      setCareer: (patch) => set((s) => ({ career: { ...(s.career ?? FRESH_CAREER), ...patch } })),
      recordInterview: (tri, it) => set((s) => {
        const c = s.career ?? FRESH_CAREER;
        if (!c.market) return {};
        return { career: { ...c, market: { ...c.market, interviews: { ...c.market.interviews, [tri]: it } } } };
      }),
      // take a job: leave the old club (it hires a new GM), replace the new club's GM, and start fresh with its owner
      acceptJob: (offer) => set((s) => {
        const c = s.career ?? FRESH_CAREER;
        const old = s.teamTri;
        const done = s.owner.reviews.some((r) => r.year === s.seasonYear && r.team === old) || !!s.draft || !!s.fa;
        const year = done ? s.seasonYear + 1 : s.seasonYear;
        const gms = { ...(s.gms ?? {}) };
        const fo = s.frontOffice ?? { year: s.seasonYear, week: 0, firings: 0, moves: [] };
        const moves = [...fo.moves];
        const how = c.market?.reason === "approach" ? "hired away" as const : c.market?.reason ?? "fired";
        if (old && old !== offer.tri) {
          gms[old] = newGm(old, year);
          moves.unshift({ year: s.seasonYear, when: "Offseason", tri: old, kind: "gm", out: "You", in: gms[old].name, reason: how === "hired away" ? "you left for another job" : how === "resigned" ? "you resigned" : how === "not renewed" ? "your contract wasn’t renewed" : "you were fired" });
        }
        const replaced = gmFor({ gms }, offer.tri).name;
        delete gms[offer.tri];
        moves.unshift({ year: s.seasonYear, when: "Offseason", tri: offer.tri, kind: "gm", out: replaced, in: "You", reason: "they hired you" });
        const owner = { ...freshOwner(offer.tri, year, s.owner.reviews, s.owner.jobs), trust: offer.trust };
        return {
          press: s.press ? { ...s.press, promise: null } : s.press, // a promise to the old owner leaves with you
          teamTri: offer.tri, owner, gms, frontOffice: { ...fo, moves: moves.slice(0, 80) },
          career: { ...c, market: null, deal: { years: offer.years, salary: offer.salary, since: year, team: offer.tri }, departures: old && old !== offer.tri ? [...c.departures, { year: s.seasonYear, team: old, how }] : c.departures },
          assignments: {}, rosterLock: null, tradeBlock: [], room: FRESH_ROOM, tradeOffers: [], staff: null, staffSeverance: { year: 0, amount: 0 }, lineups: { ...s.lineups, ...(old ? { [old]: undefined as unknown as Lineup } : {}) },
          captaincy: null, captainChange: null, chemistry: FRESH_CHEMISTRY, training: { intensity: "normal" as Intensity, focus: {} }, talks: {},
        };
      }),
      // walk away: the owner's last review stands as your send-off, and you're on the market
      resign: () => set((s) => {
        const c = s.career ?? FRESH_CAREER;
        const last = s.owner.reviews.filter((r) => r.team === s.teamTri).slice(-1)[0];
        const verdict = { ...(last ?? { year: s.seasonYear, team: s.teamTri ?? "", outcomes: [], cupBonus: 0, trustBefore: s.owner.trust, trustAfter: s.owner.trust }), verdict: "You resigned." };
        return { owner: { ...s.owner, fired: verdict }, career: { ...c, quits: c.quits + 1 } };
      }),
      // carry out an AI deadline deal, if everything in it is still where it was
      applyDeskDeal: (d) => {
        let ok = false;
        set((s) => {
          const players = allPlayers(poolOf(s));
          const byId = new Map(players.map((p) => [p.id, p]));
          const used = usedPicks(s.draft), owner = (id: string) => (used.has(id) ? "" : s.pickOwners[id] ?? id.split("-")[0]); // (a pick already used is nobody's)
          const p = byId.get(d.player.id);
          if (!p || p.team !== d.seller) return {};
          if (d.back.some((b) => (b.kind === "player" ? byId.get(b.id)?.team !== d.buyer : s.pipeline?.players[b.id]?.team !== d.buyer))) return {};
          if (d.picks.some((pk) => owner(pk.id) !== d.buyer)) return {};
          if (d.retained && retainedCount(s.deadCap[d.seller]) >= 3) return {};
          if (d.broker && (retainedCount(s.deadCap[d.broker.tri]) >= 3 || (d.broker.pick && owner(d.broker.pick.id) !== d.buyer))) return {};
          const rosters = { ...s.rosters, [p.id]: d.buyer };
          const contracts = { ...s.contracts };
          const deadCap = { ...s.deadCap };
          const pipe = { ...(s.pipeline?.players ?? {}) };
          for (const b of d.back) { if (b.kind === "player") rosters[b.id] = d.seller; else pipe[b.id] = { ...pipe[b.id], team: d.seller }; }
          const moves = d.picks.map((pk) => ({ id: pk.id, to: d.seller }));
          if (d.retained) retain(contracts, deadCap, p, d.retained, d.seller);
          if (d.broker) {
            // the broker's share is of his original cap hit: what's left of it after the seller kept its part
            const now = contracts[p.id]?.capHit ?? p.contract?.capHit ?? 0;
            const orig = d.player.capHit;
            if (now > 0) retain(contracts, deadCap, { ...p, contract: contracts[p.id] ?? p.contract }, Math.min(0.5, (orig * d.broker.share) / now), d.broker.tri);
            if (d.broker.pick) moves.push({ id: d.broker.pick.id, to: d.broker.tri });
          }
          const lineups = { ...s.lineups };
          delete lineups[d.seller]; delete lineups[d.buyer];
          const assignments = { ...s.assignments };
          for (const id of [p.id, ...d.back.map((b) => b.id)]) delete assignments[id];
          ok = true;
          return { rosters, ...movePicks(s, moves), contracts, deadCap, lineups, assignments, pipeline: { ...s.pipeline, players: pipe }, transactions: s.transactions };
        });
        return ok;
      },
      closeDeadline: (report) => set((s) => ({ tradeDeadline: { year: s.seasonYear, passed: true, report }, tradeOffers: s.tradeOffers.filter((o) => o.phase !== "season") })),

      seedPipeline: (players, pros, year) => set((s) => {
        if (s.pipeline?.year) return {};
        const have = new Set(s.prospects.map((p) => p.id));
        return { pipeline: { year, players, exception: {} }, prospects: [...s.prospects, ...pros.filter((p) => !have.has(p.id))] };
      }),
      setPipeline: (players) => set((s) => ({ pipeline: { ...(s.pipeline ?? { year: s.seasonYear, exception: {} }), players } })),
      setWjc: (rec) => set((s) => ({ wjc: { ...(s.wjc ?? {}), [rec.year]: rec } })),
      signProspect: (id, when) => {
        const s = get();
        const p = s.pipeline?.players[id];
        if (!p || !s.teamTri || p.team !== s.teamTri) return "He isn’t your prospect.";
        const year = s.draft?.year ?? s.fa?.year ?? s.seasonYear; // the season his deal starts in
        const why = canSignNow(p, s.seasonYear, when.date, when.offseason);
        if (why) return why;
        const count = allPlayers(poolOf(s)).filter((x) => x.team === s.teamTri).length + Object.values(s.pipeline.players).filter((x) => x.team === s.teamTri && x.status === "signed").length;
        if (count >= CONTRACT_LIMIT) return `You’re at the ${CONTRACT_LIMIT}-contract limit.`;
        const contract = entryLevelDeal(p, year);
        const players = { ...s.pipeline.players };
        const money = `${contract.yearsTotal}-year entry-level contract worth ${formatCap(contract.capHit)} a season`;
        if (backToJunior(p, year)) {
          players[id] = { ...p, status: "signed", contract, mustSignBy: null };
          set({ pipeline: { ...s.pipeline, players }, inbox: [msg({ id: `pros-sign-${id}`, year: s.seasonYear, when: when.offseason ? "Offseason" : "Season", title: `${p.name} signs his entry-level deal`, body: `${p.name} has signed a ${money}. He’s under 20, so unless he makes the NHL roster he goes back to ${p.club} in the ${leagueName(p.league)}, and his deal slides (it doesn’t count against the cap while he’s in junior).`, tone: "good", links: [{ label: "Prospects", view: "prospects" }] }), ...s.inbox].slice(0, INBOX_MAX) });
        } else {
          delete players[id];
          const pl = prospectToPlayer({ ...p, contract }, year, contract);
          set({ pipeline: { ...s.pipeline, players }, prospects: [...s.prospects.filter((x) => x.id !== id), pl], assignments: { ...s.assignments, [id]: "AHL" },
            inbox: [msg({ id: `pros-sign-${id}`, year: s.seasonYear, when: when.offseason ? "Offseason" : "Season", title: `${p.name} turns pro`, body: `${p.name} has signed a ${money} and leaves ${p.club} to join the organization. He starts in the minors; move him up from your roster page when he’s ready.`, tone: "good", links: [{ label: "Roster", view: "team" }] }), ...s.inbox].slice(0, INBOX_MAX) });
        }
        return null;
      },
      promoteProspect: (id, to) => {
        const s = get();
        const p = s.pipeline?.players[id];
        if (!p || !s.teamTri || p.team !== s.teamTri || p.status !== "signed") return "Only a signed prospect can be brought in.";
        const year = s.draft?.year ?? s.fa?.year ?? s.seasonYear;
        if (to === "AHL" && backToJunior(p, year)) {
          if (ageDec31(p.born, year) !== 19) return "An 18-year-old from major junior can’t play in the AHL.";
          const used = s.pipeline.exception?.[s.teamTri];
          if (used != null && used !== id) return "You’ve already used your one 19-year-old CHL exception this season.";
        }
        const players = { ...s.pipeline.players };
        delete players[id];
        const exception = to === "AHL" && backToJunior(p, year) ? { ...(s.pipeline.exception ?? {}), [s.teamTri]: id } : s.pipeline.exception ?? {};
        set({ pipeline: { ...s.pipeline, players, exception }, prospects: [...s.prospects.filter((x) => x.id !== id), prospectToPlayer(p, year)], assignments: { ...s.assignments, [id]: to } });
        return null;
      },
      releaseRights: (id) => set((s) => {
        const p = s.pipeline?.players[id];
        if (!p || p.team !== s.teamTri || p.status !== "unsigned") return {};
        const players = { ...s.pipeline.players };
        delete players[id];
        return { pipeline: { ...s.pipeline, players } };
      }),

      setPreview: (p) => set({ preview: p }),
      pushRankings: (year, week) => set((s) => {
        const weeks = s.rankings?.year === year ? s.rankings.weeks.filter((w) => w.week !== week.week) : [];
        return { rankings: { year, weeks: [...weeks, week].sort((a, b) => a.week - b.week) } };
      }),

      setFocus: (playerId, focus) => set((s) => {
        const f = { ...s.training.focus };
        if (focus === "balanced") delete f[playerId]; else f[playerId] = focus;
        return { training: { ...s.training, focus: f } };
      }),
      setIntensity: (intensity) => set((s) => ({ training: { ...s.training, intensity } })),

      setCaptaincy: (c, gp) => set((s) => {
        if (!s.teamTri) return {};
        const roster = allPlayers({ rosters: s.rosters, playerMods: s.playerMods, prospects: s.prospects, contracts: s.contracts, retired: s.retired, ltir: s.ltir }).filter((p) => p.team === s.teamTri);
        const before = captaincyFor(s, s.teamTri, roster);
        const alternates = c.alternates.filter((id) => id !== c.captain).slice(0, 2);
        const next = { captain: c.captain, alternates };
        if (before.captain === next.captain || gp < 0) return { captaincy: next }; // alternates only, or before the season: no fuss
        // a new captain mid-season unsettles the room; the old one (if he's still here) takes it hard
        const stripped = before.captain != null && roster.some((p) => p.id === before.captain) ? before.captain : null;
        return { captaincy: next, captainChange: { year: s.seasonYear, gp, stripped } };
      }),
      updateChemistry: (o) => set((s) => {
        let c = s.chemistry;
        if (c.year !== o.year) c = { year: o.year, value: 50 + (c.value - 50) * 0.5, lines: [], base: o.nhlIds, day: o.day, lastHit: 0, target: 50 };
        const keys = lineKeys(o.lineup);
        const changed = linesChanged(c.lines, keys);
        const base = new Set(c.base);
        const { target } = chemistryTarget({ ptsPct: o.ptsPct, avgMorale: o.avgMorale, newFaces: o.nhlIds.filter((id) => !base.has(id)).length });
        const value = Math.max(0, Math.min(100, driftChemistry(c.value, target, o.day - c.day) - changed * LINE_CHANGE_COST));
        return { chemistry: { ...c, value, target, lines: keys, day: Math.max(c.day, o.day), lastHit: changed } };
      }),

      startTalks: (playerId, kind, moodMult = 1, years) => {
        const s = get();
        if (!s.teamTri) return "Pick a team first.";
        const hold = s.holdouts?.[playerId];
        if (s.demands?.[playerId] && kind !== "fa") return s.fa || s.draft ? `He told you he’d test free agency, and he is: he won’t re-sign with you.` : `He’s told you he won’t re-sign: trade him, or lose him for nothing in the summer.`;
        if (hold?.kind === "ineligible") return "He missed the December 1 deadline: he can’t sign or play in the NHL this season.";
        if (hold && (hold.kind === "refuses" || hold.kind === "suspended")) return `${hold.name} isn’t talking to you: his agent wants a trade.`;
        const existing = talkFor(s, playerId, kind);
        if (existing && !(hold?.kind === "rfa" && existing.status !== "open")) return null; // already talking (or done) this year
        const players = allPlayers({ rosters: s.rosters, playerMods: s.playerMods, prospects: s.prospects, contracts: s.contracts, retired: s.retired, ltir: s.ltir });
        const p = players.find((x) => x.id === playerId);
        if (!p) return "He isn’t in the league.";
        if (kind === "extend" && p.contract?.extension) return `${p.name} has already signed his extension: ${count(p.contract.extension.years, "year")} at ${formatCap(p.contract.extension.capHit)}, from next season.`;
        if (kind === "extend" && (p.contract?.yearsRemaining ?? 0) > 1) return `${p.name} has ${p.contract!.yearsRemaining} years left: he can be extended once he’s into the last year of his deal.`;
        const year = talkYear(s, kind);
        const age = p.age ?? 27;
        const maxYears = kind === "fa" ? Math.min(MAX_TERM_NEW, maxExtensionYears(age)) : maxExtensionYears(age);
        const r = kind === "resign" ? s.fa?.rfa?.[playerId] : undefined;
        if (r && !r.done && r.sheet) return "Answer his offer sheet first.";
        if (r && !r.done && !s.fa?.qoDone) return "Submit your qualifying offers first.";
        const base = kind === "extend" ? extensionContract(p, years ?? Math.min(4, maxYears), capYear(s) + 1) : faAsk(p, s.fa?.year ?? year);
        // recent trophies and All-Star nods put his price up
        const askAav = Math.max(base.capHit * moodMult * awardPremium(s.history, playerId, year).mult, r?.qo ?? 0);
        // clubs with room that would want him (none during the season: extensions are just between you and him; an RFA can't leave)
        const rfa = r && r.qualified && !r.done ? { arb: r.arb, qo: r.qo, ...(r.filed ? { filed: true } : {}) } : undefined;
        const rivals = kind === "extend" || rfa ? [] : suitors(s, players, p, askAav).slice(0, 3);
        const agent = agentFor(p.id, p.overall);
        // where a free agent wants to be: veterans want a contender, money-first agents like the tax-free markets
        let fitMult = 1;
        if (kind === "fa") {
          const tier = s.owner.goals?.team === s.teamTri ? s.owner.goals.tier : null;
          const fit = faFit({ age, overall: p.overall, style: agent.style, traits: traitsOf(p), club: s.teamTri, contender: tier === "contender" || tier === "playoff", rebuilding: tier === "rebuild" });
          if (fit.refuse) return `${agent.name}, his agent, says ${p.name} won’t consider a rebuilding club: he’s only talking to contenders.`;
          fitMult = fit.mult;
        }
        const holdRfa = hold?.kind === "rfa" ? { arb: false, qo: Math.max(askAav * 0.7, 900_000) } : undefined;
        const talk = openTalk({ playerId, kind, year, age, askAav: askAav * fitMult, askYears: base.yearsTotal, maxYears, moodMult, rivals: holdRfa ? [] : rivals, traits: traitsOf(p), rfa: rfa ?? holdRfa, agent });
        set({ talks: { ...s.talks, [playerId]: talk } });
        return null;
      },
      talkOffer: (playerId, terms) => {
        const s = get();
        const talk = s.talks[playerId];
        if (!s.teamTri || !talk || talk.status !== "open") return "There are no open talks with him.";
        const holdRfa = s.holdouts?.[playerId]?.kind === "rfa";
        if (talk.kind !== "extend" && !s.fa && !holdRfa) return "Free agency is closed.";
        const players = allPlayers({ rosters: s.rosters, playerMods: s.playerMods, prospects: s.prospects, contracts: s.contracts, retired: s.retired, ltir: s.ltir });
        const p = players.find((x) => x.id === playerId);
        if (!p) return "He isn’t in the league.";
        const offer = { aav: Math.max(775_000, Math.round(terms.aav / 25_000) * 25_000), years: Math.max(1, Math.min(talk.maxYears, Math.round(terms.years))) };
        if (talk.kind === "extend") { // it starts next season, so that's the cap it has to fit
          const room = nextSeasonRoom(s, players, playerId);
          if (offer.aav > room) return `That doesn’t fit next season: with everyone you’ve already signed for it, you’d have ${formatCap(Math.max(0, room))} in cap room for him.`;
        } else {
          const others = capUsedFor(s.teamTri, players, s.assignments, s.teamTri, s.deadCap, talk.kind === "fa" ? undefined : playerId);
          if (others + offer.aav > currentCap(s)) return `That doesn’t fit: you have ${formatCap(Math.max(0, currentCap(s) - others))} in cap room for him.`;
        }
        const next = respond(talk, offer, (t) => teamByTri(t)?.short ?? t);
        const out: Partial<GmState> = { talks: { ...s.talks, [playerId]: next } };
        const deal = (t: Terms) => dealFor(p, t);
        const r = talk.kind === "resign" ? s.fa?.rfa?.[playerId] : undefined;
        const setRfa = (fa: FaState, patch: Partial<YourRfa>): FaState => (r ? { ...fa, rfa: { ...fa.rfa, [playerId]: { ...r, ...patch } } } : fa);
        // a showman agent takes it public
        if (talk.agent?.style === "showman" && (next.status === "open") && next.rounds.length === 1) {
          out.headlines = [{ id: `h-agent-${playerId}-${talk.year}`, year: talk.year, when: s.fa ? "Offseason" : "Season", source: "press" as const,
            text: `${p.name}'s agent goes public: he wants ${formatCap(next.ask.aav)} a season`, tone: "bad" as const }, ...(s.headlines ?? [])].slice(0, 60);
        }
        if (next.status === "signed" && s.demands?.[playerId]) { const d = { ...s.demands }; delete d[playerId]; out.demands = d; } // he's signed after all
        if (next.status === "signed" && holdRfa) {
          out.contracts = { ...s.contracts, [playerId]: deal(offer) };
          const h = { ...(s.holdouts ?? {}) }; delete h[playerId]; out.holdouts = h; // the holdout's over
        } else if (next.status === "signed" && talk.kind === "extend" && p.contract) {
          // this season is played out on the deal he has; the new one takes over when it ends
          out.contracts = { ...s.contracts, [playerId]: { ...p.contract, extension: { capHit: offer.aav, years: offer.years, clause: clauseFor(p.overall), expiryStatus: expiryFor((p.age ?? 27) + 1, offer.years) } } };
        } else if (next.status === "signed") {
          out.contracts = { ...s.contracts, [playerId]: deal(offer) };
          if (talk.kind === "fa") out.rosters = { ...s.rosters, [playerId]: s.teamTri };
          if (s.fa && talk.kind !== "extend") out.fa = setRfa({ ...s.fa, yourExpiring: s.fa.yourExpiring.filter((id) => id !== playerId), signed: [...s.fa.signed, playerId] }, { done: "signed" });
        } else if (next.status === "walked" && talk.rfa && s.fa) {
          if (talk.rfa.arb) out.fa = setRfa(s.fa, { filed: true }); // off to a hearing
          else if (talk.agent && new Rng((playerId * 131 + s.fa.year) >>> 0).chance(rfaHoldoutChance({ overall: p.overall, style: talk.agent.style, traits: traitsOf(p) }))) {
            // he won't sign his qualifying offer: an unsigned RFA, holding out into the season (he must sign by December 1)
            out.contracts = { ...s.contracts, [playerId]: { capHit: 0, yearsTotal: 1, yearsRemaining: 1, clause: "none", entryLevel: false, expiryStatus: "RFA", unsigned: true } };
            out.fa = setRfa({ ...s.fa, yourExpiring: s.fa.yourExpiring.filter((id) => id !== playerId) }, { done: "holdout" });
            out.holdouts = { ...(s.holdouts ?? {}), [playerId]: { id: playerId, name: p.name, team: s.teamTri, year: s.fa.year, since: 0, kind: "rfa", approved: [], meetings: 0 } };
            next.rounds[next.rounds.length - 1] = { ...next.rounds[next.rounds.length - 1], line: `${talk.agent.name} says ${p.name} won’t sign his qualifying offer. He’ll sit until he gets a fair deal, and he has until December 1 to sign if he wants to play this season.` };
          } else {
            out.contracts = { ...s.contracts, [playerId]: deal({ aav: talk.rfa.qo, years: 1 }) };
            out.fa = setRfa({ ...s.fa, yourExpiring: s.fa.yourExpiring.filter((id) => id !== playerId), signed: [...s.fa.signed, playerId] }, { done: "qo" });
            out.grudges = { ...s.grudges, [playerId]: { year: s.fa.year, label: "Forced to sign his qualifying offer" } };
          }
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

      rollPress: (year) => set((s) => {
        const pr = s.press ?? FRESH_PRESS;
        if (pr.year === year) return {};
        // a new season: unanswered questions lapse, and the fans' mood eases back toward hopeful
        const f = s.fans ?? { year: 0, value: 55, day: 0 };
        return { press: { ...FRESH_PRESS, year, done: pr.done, promise: pr.promise?.year === year ? pr.promise : null }, fans: { year, value: f.year ? 55 + (f.value - 55) * 0.6 : f.value, day: 0 } };
      }),
      setRivalry: (r) => set({ rivalry: r }),
      setOutdoorBid: (year) => set({ outdoorBid: year }),
      changeCoach: (tri, coach, move) => set((s) => {
        const cur = staffFor(s, tri);
        const out = cur.head;
        const pool = (s.coachPool ?? []).filter((c) => c.id !== coach.id);
        if (out && !out.id.startsWith("interim-")) pool.unshift({ ...out, firedBy: tri, firedYear: move.year, note: move.reason, years: 0 });
        const fo = s.frontOffice ?? { year: move.year, week: 0, firings: 0, moves: [] };
        return {
          aiStaff: { ...(s.aiStaff ?? {}), [tri]: { ...cur, head: coach } },
          coachPool: pool.slice(0, 24),
          frontOffice: { ...fo, firings: fo.year === move.year ? fo.firings + (move.when === "Offseason" ? 0 : 1) : 1, year: move.year, moves: [move, ...fo.moves].slice(0, 80) },
        };
      }),
      setFrontOffice: (fo) => set((s) => ({ frontOffice: { ...(s.frontOffice ?? { moves: [] }), ...fo, moves: s.frontOffice?.moves ?? [] } })),
      postNews: (items) => set((s) => {
        const have = new Set((s.news ?? []).map((n) => n.id));
        const fresh = items.filter((n) => !have.has(n.id) && (have.add(n.id), true));
        return fresh.length ? { news: [...fresh.reverse(), ...(s.news ?? [])].slice(0, NEWS_MAX) } : {};
      }),
      setNewsState: (st) => set({ newsState: st }),
      markNewsSeen: () => set((s) => ({ newsSeen: s.news?.[0]?.id ?? null })),
      addStoryFlags: (flags) => set((s) => (flags.length ? { storyFlags: [...(s.storyFlags ?? []), ...flags].slice(-3000) } : {})),
      setBreak: (rec) => set((s) => ({ breaks: { ...(s.breaks ?? {}), [rec.year]: rec } })),
      addBoosts: (boosts) => set((s) => {
        const pr = s.press ?? FRESH_PRESS;
        return boosts.length ? { press: { ...pr, boosts: [...pr.boosts, ...boosts] } } : {};
      }),
      setFans: (value, day, year) => set(() => ({ fans: { year, value: Math.max(0, Math.min(100, value)), day } })),
      pushHeadlines: (hs) => set((s) => {
        const have = new Set((s.headlines ?? []).map((h) => h.id));
        const fresh = hs.filter((h) => !have.has(h.id));
        return fresh.length ? { headlines: [...fresh.reverse(), ...(s.headlines ?? [])].slice(0, HEADLINES_MAX) } : {};
      }),
      callPresser: (p, key) => {
        const s = get();
        const pr = s.press ?? FRESH_PRESS;
        if (!s.teamTri || pr.used.includes(key) || pr.pending.some((x) => x.id === p.id)) return;
        set({ press: { ...pr, year: p.year, pending: [...pr.pending, { ...p, applied: p.questions.map(() => null) }], used: [...pr.used, key], lastDay: p.day } });
        get().postMessages([msg({ id: `press-${p.id}`, kind: "media", year: p.year, when: p.when, title: `Reporters want a word: ${NAMED_PRESSERS.has(p.kind) ? p.title : p.title[0].toLowerCase() + p.title.slice(1)}`,
          body: `${p.setup} The media are waiting for you in the press room. What you say will reach the room, the owner and the fans.`,
          links: [{ label: "Go to the press room", view: "press" }] })]);
      },
      answerPress: (id, question, option) => set((s) => {
        const pr = s.press ?? FRESH_PRESS;
        const p = pr.pending.find((x) => x.id === id);
        const o = p?.questions[question]?.options[option];
        if (!s.teamTri || !p || !o || p.answers[question] != null) return {};
        const fx: Effects = o.fx;
        // the owner reads the papers: a few points either way, capped per season
        const ownerWant = fx.owner ?? 0;
        const ownerGot = s.owner.fired ? 0 : Math.max(-PRESS_TRUST_CAP - pr.trust, Math.min(PRESS_TRUST_CAP - pr.trust, ownerWant));
        const fans = s.fans ?? { year: p.year, value: 55, day: p.day };
        const fansGot = fx.fans ?? 0;
        // the room: resolve each effect to players now on your NHL roster
        const players = allPlayers(poolOf(s));
        const roster = players.filter((x) => x.team === s.teamTri);
        const nhl = splitRoster(roster, s.assignments).nhl;
        const boosts: MoodBoost[] = [];
        const notes: string[] = [];
        for (const m of fx.mood ?? []) {
          const ids: Record<number, number> = {};
          if (m.target === "team") {
            for (const x of nhl) { const d = moodFor(m.style ?? "steady", traitsOf(x)); if (d) ids[x.id] = d; }
            const up = Object.values(ids).filter((d) => d > 0).length, down = Object.values(ids).filter((d) => d < 0).length;
            notes.push(up && down ? `${up} player${up === 1 ? "" : "s"} lifted, ${down} stung` : up ? "the room lifted" : down ? "the room stung" : "the room shrugged");
          } else if (roster.some((x) => x.id === m.target) && m.delta) {
            ids[m.target] = m.delta;
            const who = roster.find((x) => x.id === m.target)!.name.split(" ").slice(-1)[0];
            notes.push(`${who} ${m.delta > 0 ? "lifted" : "stung"}`);
          }
          if (Object.keys(ids).length) boosts.push({ year: p.year, until: p.day + MOOD_DAYS, label: m.label, ids });
        }
        const answers = p.answers.map((a, i) => (i === question ? option : a));
        const applied = p.applied.map((a, i) => (i === question ? { fans: fansGot, owner: ownerGot, mood: notes.join("; ") } : a));
        const next: AnsweredPresser = { ...p, answers, applied };
        const finished = answers.every((a) => a != null);
        const out: Partial<GmState> = {
          press: {
            ...pr,
            trust: pr.trust + ownerGot,
            promise: fx.promise ? { year: p.year, kind: fx.promise, team: s.teamTri ?? undefined } : pr.promise,
            boosts: [...pr.boosts.filter((b) => b.year === p.year), ...boosts],
            pending: finished ? pr.pending.filter((x) => x.id !== id) : pr.pending.map((x) => (x.id === id ? next : x)),
            done: finished ? [next, ...pr.done].slice(0, 40) : pr.done,
          },
          fans: { ...fans, value: Math.max(0, Math.min(100, fans.value + fansGot)) },
          headlines: [{ id: `h-${id}-${question}`, year: p.year, when: p.when, text: o.headline, source: "press" as const }, ...(s.headlines ?? [])].slice(0, HEADLINES_MAX),
        };
        if (ownerGot) out.owner = { ...s.owner, trust: Math.max(0, Math.min(100, s.owner.trust + ownerGot)) };
        return out;
      }),
      simPress: (id) => {
        const p = (get().press ?? FRESH_PRESS).pending.find((x) => x.id === id);
        if (!p) return;
        // stock answers: no promises, and the option that moves the fans, the owner and the room the least
        const weight = (fx: Effects) => Math.abs(fx.fans ?? 0) + Math.abs(fx.owner ?? 0) + 2 * (fx.mood?.length ?? 0) + (fx.promise ? 100 : 0);
        p.questions.forEach((q, i) => {
          if (p.answers[i] != null) return;
          let best = 0;
          q.options.forEach((o, k) => { if (weight(o.fx) < weight(q.options[best].fx)) best = k; });
          get().answerPress(id, i, best);
        });
      },
      duckPress: (day, year) => set((s) => {
        const pr = s.press ?? FRESH_PRESS;
        const stale = pr.pending.filter((p) => p.year !== year || day - p.day > 7 || (p.day > 0 && day < p.day));
        if (!stale.length) return {};
        const fans = s.fans ?? { year, value: 55, day };
        return {
          press: { ...pr, pending: pr.pending.filter((p) => !stale.includes(p)), done: [...stale, ...pr.done].slice(0, 40) },
          fans: { ...fans, value: Math.max(0, fans.value - 2 * stale.length) },
          headlines: [...stale.map((p) => ({ id: `h-${p.id}-duck`, year: p.year, when: p.when, text: `GM declines to face the media after ${p.title.toLowerCase()}`, tone: "bad" as const, source: "press" as const })), ...(s.headlines ?? [])].slice(0, HEADLINES_MAX),
        };
      }),

      submitQualifyingOffers: (qualify) => {
        const s = get();
        if (!s.teamTri || !s.fa?.rfa || s.fa.qoDone) return;
        const you = s.teamTri;
        const year = s.fa.year;
        const players = allPlayers(poolOf(s));
        const byId = new Map(players.map((p) => [p.id, p]));
        const keep = new Set(qualify);
        const rfa = { ...s.fa.rfa };
        const rosters = { ...s.rosters };
        let yourExpiring = [...s.fa.yourExpiring];
        const msgs: InboxMessage[] = [];
        const name = (tri: string) => teamByTri(tri)?.name ?? tri;
        for (const key of Object.keys(rfa)) {
          const id = Number(key);
          const r = rfa[id];
          if (r.done || !yourExpiring.includes(id)) continue;
          if (keep.has(id)) { rfa[id] = { ...r, qualified: true }; continue; }
          rfa[id] = { ...r, done: "ufa" }; // not qualified: he's unrestricted
          rosters[id] = FA_TEAM;
          yourExpiring = yourExpiring.filter((x) => x !== id);
        }
        // July 1: rival clubs may sign your qualified RFAs to offer sheets; then eligible players file for arbitration
        const room = currentCap(s) - capUsedFor(you, players, s.assignments, you, s.deadCap);
        const owns = (tri: string, picks: CompPick[]) => picks.every((pk) => (s.pickOwners[pickId(tri, pk)] ?? tri) === tri);
        for (const key of Object.keys(rfa)) {
          const id = Number(key);
          const r = rfa[id];
          const p = byId.get(id);
          if (!r.qualified || r.done || !p) continue;
          const t = aiSheetFor(p, year, room, s.seasonEpoch);
          if (t) {
            const picks = compensation(t.aav, t.years, year);
            const club = suitors(s, players, p, t.aav).find((tri) => owns(tri, picks));
            if (club) {
              rfa[id] = { ...r, sheet: { team: club, ...t, picks } };
              msgs.push(msg({ id: `sheet-${year}-${id}`, year, tone: "warn", title: `Offer sheet: the ${name(club)} want ${p.name}`,
                body: `${p.name} has signed an offer sheet with the ${name(club)}: ${formatCap(t.aav)} a season for ${t.years} years. You have ${7} days to match it. If you don’t, he joins them and you get ${picks.length ? describeComp(picks) : "nothing back"}.`,
                links: [{ label: "Decide in Free agency", view: "freeagency" }, { label: "Player profile", playerId: id }] }));
              continue;
            }
          }
          // about two dozen players a year file across the league (under one a club): most eligible RFAs settle without one
          if (r.arb && new Rng(id * 31 + year).chance(0.22)) {
            rfa[id] = { ...r, filed: true };
            msgs.push(msg({ id: `arbfile-${year}-${id}`, year, title: `${p.name} files for salary arbitration`,
              body: `${p.name} has filed for arbitration. Settle on a deal before the season, or an arbitrator will decide his salary at a hearing.`,
              links: [{ label: "Free agency", view: "freeagency" }] }));
          }
        }
        set({ rosters, fa: { ...s.fa, rfa, yourExpiring, qoDone: true } });
        if (msgs.length) get().postMessages(msgs);
      },

      answerSheet: (playerId, match) => set((s) => {
        const r = s.fa?.rfa?.[playerId];
        if (!s.teamTri || !s.fa?.rfa || !r?.sheet || r.done) return {};
        const p = allPlayers(poolOf(s)).find((x) => x.id === playerId);
        if (!p) return {};
        const contracts = { ...s.contracts, [playerId]: dealFor(p, r.sheet) };
        const fa = { ...s.fa, yourExpiring: s.fa.yourExpiring.filter((id) => id !== playerId), rfa: { ...s.fa.rfa, [playerId]: { ...r, done: match ? "matched" as const : "lost" as const } } };
        if (match) return { contracts, fa: { ...fa, signed: [...fa.signed, playerId] } };
        const sheet = r.sheet;
        const moved = movePicks(s, sheet.picks.map((pk) => ({ id: pickId(sheet.team, pk), to: s.teamTri! })));
        const lineups = { ...s.lineups }; delete lineups[s.teamTri];
        return { contracts, fa, ...moved, lineups, rosters: { ...s.rosters, [playerId]: r.sheet.team } };
      }),

      tenderSheet: (playerId, terms) => {
        const s = get();
        if (!s.teamTri || !s.fa) return { ok: false, text: "Free agency is closed." };
        const you = s.teamTri;
        const entry = s.fa.rfaPool?.[playerId];
        const players = allPlayers(poolOf(s));
        const p = players.find((x) => x.id === playerId);
        if (!entry || !p || p.team === FA_TEAM || p.team === you) return { ok: false, text: "He isn’t a restricted free agent you can sign." };
        if (entry.sheet) return { ok: false, text: "He’s already been through an offer sheet this summer." };
        const year = s.fa.year;
        const t = { aav: Math.max(entry.qo, Math.round(terms.aav / 25_000) * 25_000), years: Math.max(1, Math.min(SHEET_MAX_YEARS, Math.round(terms.years))) };
        const used = capUsedFor(you, players, s.assignments, you, s.deadCap);
        if (used + t.aav > currentCap(s)) return { ok: false, text: `That doesn’t fit: you have ${formatCap(Math.max(0, currentCap(s) - used))} in cap room.` };
        const picks = compensation(t.aav, t.years, year);
        const missing = picks.filter((pk) => (s.pickOwners[pickId(you, pk)] ?? you) !== you);
        if (missing.length) return { ok: false, text: `This deal costs ${describeComp(picks)} if it isn’t matched, and you’ve traded away ${describeComp(missing)}. Compensation has to be your own picks.` };
        const signs = playerSignsSheet(p, t, year);
        if (!signs.ok) return { ok: false, text: signs.why! };
        const team = p.team;
        const club = teamByTri(team)?.name ?? team;
        const roomToMatch = currentCap(s) - capUsedFor(team, players, {}, null, s.deadCap, playerId);
        const m = aiMatches(p, t, year, roomToMatch);
        const rfaPool = { ...s.fa.rfaPool, [playerId]: { ...entry, sheet: { ...t, result: m.match ? "matched" as const : "declined" as const, why: m.why } } };
        const contracts = { ...s.contracts, [playerId]: dealFor(p, t) };
        if (m.match) {
          set({ contracts, fa: { ...s.fa, rfaPool } });
          return { ok: true, matched: true, text: `The ${club} matched your offer sheet. ${p.name} stays with them on your terms: ${formatCap(t.aav)} for ${t.years} year${t.years === 1 ? "" : "s"}.` };
        }
        set({ contracts, ...movePicks(s, picks.map((pk) => ({ id: pickId(you, pk), to: team }))), rosters: { ...s.rosters, [playerId]: you }, fa: { ...s.fa, rfaPool, signed: [...s.fa.signed, playerId] } });
        get().postMessages([msg({ id: `mysheet-${year}-${playerId}`, year, tone: "good", title: `${p.name} is yours: the ${club} didn’t match`,
          body: `The ${club} declined to match (${m.why}). ${p.name} signs for ${formatCap(t.aav)} a season over ${t.years} year${t.years === 1 ? "" : "s"}${picks.length ? `, and the ${club} get ${describeComp(picks)}` : ""}.`,
          links: [{ label: "Player profile", playerId }] })]);
        return { ok: true, matched: false, text: `The ${club} declined to match (${m.why}). ${p.name} is yours${picks.length ? `; they get ${describeComp(picks)}` : ""}.` };
      },

      arbitrate: (playerId, clubFigure, years) => set((s) => {
        const r = s.fa?.rfa?.[playerId];
        if (!s.teamTri || !s.fa?.rfa || !r?.filed || r.done || r.hearing) return {};
        const year = s.fa.year;
        const players = allPlayers(poolOf(s));
        const p = players.find((x) => x.id === playerId);
        if (!p) return {};
        const value = arbValue(p, comparables(p, players.filter((x) => x.team !== FA_TEAM)), year, r.qo);
        const player = playerFiling(p, value, year);
        const club = Math.max(r.qo, Math.min(player, Math.round(clubFigure / 25_000) * 25_000));
        const award = arbAward(p, value, club, player, year);
        const canWalk = award >= walkAwayThreshold(year);
        const hearing = { club, player, award, years, canWalk };
        const grudges = { ...s.grudges, [playerId]: { year, label: "Went through an arbitration hearing with the club" } };
        const note = msg({ id: `arbaward-${year}-${playerId}`, year, title: `Arbitrator awards ${p.name} ${formatCap(award)}`,
          body: `The arbitrator awarded ${p.name} ${formatCap(award)} for ${years} year${years === 1 ? "" : "s"}. You filed ${formatCap(club)}; he filed ${formatCap(player)}.${canWalk ? " It’s over the walk-away line: accept it, or walk away in Free agency." : ""} Hearings rarely leave a player happy with his club.`,
          tone: canWalk ? "warn" : undefined, links: [{ label: "Player profile", playerId }] });
        const inbox = s.inbox.some((m) => m.id === note.id) ? s.inbox : [note, ...s.inbox].slice(0, INBOX_MAX);
        if (canWalk) return { grudges, inbox, fa: { ...s.fa, rfa: { ...s.fa.rfa, [playerId]: { ...r, hearing } } } };
        return {
          grudges, inbox,
          contracts: { ...s.contracts, [playerId]: dealFor(p, { aav: award, years }) },
          fa: { ...s.fa, yourExpiring: s.fa.yourExpiring.filter((id) => id !== playerId), signed: [...s.fa.signed, playerId], rfa: { ...s.fa.rfa, [playerId]: { ...r, hearing, done: "award" } } },
        };
      }),

      settleAward: (playerId, accept) => set((s) => {
        const r = s.fa?.rfa?.[playerId];
        if (!s.teamTri || !s.fa?.rfa || !r?.hearing || r.done) return {};
        const p = allPlayers(poolOf(s)).find((x) => x.id === playerId);
        if (!p) return {};
        const h = r.hearing;
        const fa = { ...s.fa, yourExpiring: s.fa.yourExpiring.filter((id) => id !== playerId) };
        const done = (d: YourRfa["done"]) => ({ ...fa.rfa, [playerId]: { ...r, done: d } });
        if (accept) return { contracts: { ...s.contracts, [playerId]: dealFor(p, { aav: h.award, years: h.years }) }, fa: { ...fa, signed: [...fa.signed, playerId], rfa: done("award") } };
        // walking away from a two-year award only sheds the second year: he plays one, then he's unrestricted
        if (h.years === 2) return { contracts: { ...s.contracts, [playerId]: { ...dealFor(p, { aav: h.award, years: 1 }), expiryStatus: "UFA" } }, fa: { ...fa, signed: [...fa.signed, playerId], rfa: done("walked") } };
        const lineups = { ...s.lineups }; delete lineups[s.teamTri];
        return { rosters: { ...s.rosters, [playerId]: FA_TEAM }, lineups, fa: { ...fa, rfa: done("walked") } };
      }),

      waivePlayer: (playerId, day, replacement) => set((s) => {
        if (!s.teamTri || s.waivers.some((w) => w.playerId === playerId)) return {};
        return { waivers: [...s.waivers, { playerId, from: s.teamTri, year: s.seasonYear, placed: day, resolves: day + USER_WAIVER_DAYS, userClaim: false, ...(replacement != null ? { replacement } : {}) }] };
      }),
      rosterMove: (m) => {
        const s = get();
        const you = s.teamTri;
        if (!you) return "Pick a team first.";
        const players = allPlayers(poolOf(s));
        const mine = players.filter((p) => p.team === you);
        const byId = new Map(mine.map((p) => [p.id, p]));
        const up = m.up != null ? byId.get(m.up) : undefined;
        const down = m.down != null ? byId.get(m.down) : undefined;
        if ((m.up != null && !up) || (m.down != null && !down)) return "He isn’t in your organization.";
        if (!up && !down) return null;
        if (down && s.waivers.some((w) => w.playerId === down.id)) return `${down.name} is already on waivers.`;
        if (up && s.waivers.some((w) => w.replacement === up.id)) return `${up.name} is already coming up when a player on waivers is gone.`;
        const split = splitRoster(mine, s.assignments);
        const nhl = new Set(split.nhl.map((p) => p.id));
        if (up && nhl.has(up.id)) return `${up.name} is already on the NHL roster.`;
        if (down && !nhl.has(down.id)) return `${down.name} is already in the minors.`;
        if (down && down.contract?.clause === "NMC") return `${down.name} has a no-move clause: he can’t be sent to the minors or put on waivers.`;
        const now = activeCount(split.nhl), after = now + (up ? 1 : 0) - (down && !onReserve(down) ? 1 : 0); // (injured reserve doesn't count)
        if (after > NHL_ROSTER_MAX && after > now) return `That makes ${after} on the NHL roster; the limit is ${NHL_ROSTER_MAX}. Pick someone to send down.`;
        if (m.waivers && after < NHL_ROSTER_MIN && after < now) return `You must carry at least ${NHL_ROSTER_MIN} on the NHL roster.`;
        const goalies = split.nhl.filter((p) => p.pos === "G").length + (up?.pos === "G" ? 1 : 0) - (down?.pos === "G" ? 1 : 0);
        if (goalies < 2) return "You need two goalies on the NHL roster.";
        const left = recallsLeft(s);
        const usesRecall = !!up && m.waivers && left != null && !m.emergency;
        if (usesRecall && left === 0) return `You’ve used your ${DEADLINE_RECALLS} recalls since the trade deadline. Only an emergency (fewer than 12 healthy forwards, 6 defencemen or 2 goalies) allows another.`;
        const recalls = usesRecall ? { year: s.seasonYear, used: (s.recalls?.year === s.seasonYear ? s.recalls.used : 0) + 1 } : s.recalls;

        // he must clear first: he goes on the wire, and the call-up waits until he's gone
        if (down && m.waivers && m.downNeedsWaivers) {
          set({ waivers: [...s.waivers, { playerId: down.id, from: you, year: s.seasonYear, placed: m.day, resolves: m.day + USER_WAIVER_DAYS, userClaim: false, ...(up ? { replacement: up.id } : {}) }], recalls });
          return null;
        }
        const assignments = { ...s.assignments };
        const cleared = { ...s.clearedWaivers };
        if (down) {
          assignments[down.id] = "AHL";
          const mk = clearMarkOf(cleared[down.id], s.seasonYear);
          if (mk && mk.upFrom != null) cleared[down.id] = { ...mk, upDays: mk.upDays + Math.max(0, m.day - mk.upFrom), upFrom: undefined }; // his days up count toward the 30
        }
        if (up) {
          assignments[up.id] = "NHL";
          const mk = clearMarkOf(cleared[up.id], s.seasonYear);
          if (mk && m.waivers) cleared[up.id] = { ...mk, upFrom: m.day };
        }
        const lock = s.rosterLock?.year === s.seasonYear ? { ...s.rosterLock, auto: [...new Set([...s.rosterLock.auto, ...[up?.id, down?.id].filter((x): x is number => x != null)])] } : s.rosterLock;
        set({ assignments, clearedWaivers: cleared, recalls, rosterLock: lock });
        return null;
      },
      lockRoster: () => set((s) => {
        if (!s.teamTri || s.rosterLock?.year === s.seasonYear) return {};
        const mine = allPlayers(poolOf(s)).filter((p) => p.team === s.teamTri);
        const split = splitRoster(mine, s.assignments);
        const assignments = { ...s.assignments };
        const auto: number[] = [];
        for (const p of split.nhl) if (!assignments[p.id]) { assignments[p.id] = "NHL"; auto.push(p.id); }
        for (const p of split.minors) if (!assignments[p.id]) { assignments[p.id] = "AHL"; auto.push(p.id); }
        return { assignments, rosterLock: { year: s.seasonYear, auto } };
      }),
      claimWaiver: (playerId) => {
        const s = get();
        const w = s.waivers.find((x) => x.playerId === playerId);
        if (!w || !s.teamTri || w.from === s.teamTri) return "He isn’t on the wire.";
        if (!w.userClaim) {
          const why = userClaimProblem(s, playerId);
          if (why) return why;
        }
        set({ waivers: s.waivers.map((x) => (x.playerId === playerId ? { ...x, userClaim: !x.userClaim } : x)) });
        return null;
      },
      processWaivers: ({ day, records, gpOf }) => set((s) => {
        const year = s.seasonYear;
        const players = allPlayers({ rosters: s.rosters, playerMods: s.playerMods, prospects: s.prospects, contracts: s.contracts, retired: s.retired, ltir: s.ltir });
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
            const whole = fullStrength(roster), nhl = splitRoster(whole, aiAssignments(whole)).nhl;
            const room = cap - capUsedFor(tri, players, s.assignments, s.teamTri, s.deadCap);
            if (rng.chance(claimChance(p, nhl, room, roster.length, CONTRACT_LIMIT))) claimants.push(tri);
          }
          const userIn = w.userClaim && s.teamTri && w.from !== s.teamTri && !userClaimProblem(s, p.id);
          if (userIn) claimants.push(s.teamTri!);
          const to = claimWinner(claimants, pct);
          // your call-up waiting on him comes up either way
          const rep = w.replacement != null ? byId.get(w.replacement) : undefined;
          if (rep && rep.team === s.teamTri && w.from === s.teamTri) assignments[rep.id] = "NHL";
          if (to) {
            rosters[p.id] = to;
            delete assignments[p.id];
            if (to === s.teamTri) {
              // a claimed player joins the NHL roster
              const pinnedUp = players.filter((x) => x.team === to && assignments[x.id] === "NHL" && !onReserve(x)).length;
              if (pinnedUp < NHL_ROSTER_MAX) assignments[p.id] = "NHL";
            }
            delete lineups[w.from]; delete lineups[to];
            tradeBlock = tradeBlock.filter((id) => id !== p.id);
            byTeam[w.from] = (byTeam[w.from] ?? []).filter((x) => x.id !== p.id);
            (byTeam[to] ??= []).push({ ...p, team: to });
          } else {
            cleared[p.id] = { year, gp: gpOf?.(p.id) ?? 0, day, upDays: 0 };
            if (w.from === s.teamTri) assignments[p.id] = "AHL";
          }
          log.push({ playerId: p.id, name: p.name, from: w.from, to, year, day, userClaimed: !!w.userClaim });
        }

        // 2) AI clubs put veterans they're sending down on the wire
        const elapsed = s.waiverClock.year === year ? Math.max(0, day - s.waiverClock.day) : 1;
        const onWire = new Set(still.map((w) => w.playerId));
        // a club that's just claimed a player wanted him: it doesn't put him straight back on the wire (one veteran was
        // claimed twice and waived three times in a week)
        const claimedBy = new Map([...s.waiverLog, ...log].filter((x) => x.to && x.year === year && day - x.day < 30).map((x) => [x.playerId, x.to!]));
        if (elapsed > 0) {
          const chance = 1 - Math.pow(1 - AI_WAIVE_PER_DAY, elapsed);
          for (const tri in byTeam) {
            if (tri === s.teamTri || !rng.chance(chance)) continue;
            const roster = byTeam[tri];
            const whole = fullStrength(roster), minors = splitRoster(whole, aiAssignments(whole)).minors; // (someone up only while others are hurt has to clear to go back down)
            const pick = aiWaiverCandidate(minors, (x) => exemptOf(s, x), (id) => !!clearMarkOf(cleared[id], year) || onWire.has(id) || claimedBy.get(id) === tri);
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
        if (room < 0) return `That’s ${(-room / 1e6).toFixed(2)}M over the owner’s staff budget.`;
        set({ staff: next, staffMarket: { year: marketYear(s), coaches: market.filter((x) => x.id !== coachId) }, staffSeverance: { year: s.seasonYear, amount: severance }, coachPool: (s.coachPool ?? []).filter((x) => x.id !== coachId) });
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

      setRoom: (room) => set({ room }),
      setDifficulty: (patch) => set((s) => ({ difficulty: { ...NORMAL_DIFFICULTY, ...s.difficulty, ...patch } })),

      quietAdvice: (key, mark) => set((s) => {
        const advice = Object.fromEntries(Object.entries(s.advice ?? {}).filter(([k, m]) => k !== key && m.year === s.seasonYear)); // last season's are done with
        if (mark) advice[key] = mark;
        return { advice };
      }),
      onboard: ({ step, tip, ...patch }) => set((s) => {
        const o = s.onboarding ?? FRESH_ONBOARDING;
        if ((step && o.done.includes(step)) || (tip && o.tipsSeen.includes(tip))) { if (!Object.keys(patch).length) return {}; }
        return { onboarding: { ...o, ...patch, done: step && !o.done.includes(step) ? [...o.done, step] : patch.done ?? o.done, tipsSeen: tip && !o.tipsSeen.includes(tip) ? [...o.tipsSeen, tip] : patch.tipsSeen ?? o.tipsSeen } };
      }),
      setReserve: (id, on) => set((s) => {
        const playerMods = { ...s.playerMods }, { ir: _, ...mod } = playerMods[id] ?? { ageDelta: 0, ovrDelta: 0 };
        void _;
        const opened = mod.ageDelta === 0 && LEAGUE.players.some((p) => p.id === id && p.injury); // hurt when the league began: say he's back
        if (on || opened) playerMods[id] = { ...mod, ir: on ? "IR" : null };
        else if (mod.ageDelta || mod.ovrDelta || mod.potDelta || mod.attr) playerMods[id] = mod;
        else delete playerMods[id];
        return { playerMods };
      }),
      setLtir: (id, spot) => set((s) => {
        const ltir = { ...(s.ltir ?? {}) };
        if (spot) ltir[id] = spot; else delete ltir[id];
        return { ltir };
      }),
      recordAhlSeason: (rows) => set((s) => {
        const ahlCareers = { ...(s.ahlCareers ?? {}) };
        for (const [id, row] of Object.entries(rows)) {
          const prev = (ahlCareers[+id] ?? []).filter((r) => !(r[0] === row[0] && r[1] === row[1]));
          ahlCareers[+id] = [...prev, row];
        }
        return { ahlCareers };
      }),
      recordAhlCup: (cup, news, msgs) => set((s) => {
        if ((s.ahlCups ?? []).some((c) => c.year === cup.year)) return {};
        const have = new Set((s.news ?? []).map((n) => n.id));
        const inboxHave = new Set(s.inbox.map((m) => m.id));
        return {
          ahlCups: [...(s.ahlCups ?? []), cup],
          news: [...news.filter((n) => !have.has(n.id)).reverse(), ...(s.news ?? [])].slice(0, NEWS_MAX),
          inbox: [...msgs.filter((m) => !inboxHave.has(m.id)).reverse(), ...s.inbox].slice(0, INBOX_MAX),
        };
      }),

      applyArcTurns: (events, news, msgs, year, done) => set((s) => {
        const playerMods = { ...s.playerMods };
        for (const e of events) {
          const prev = playerMods[e.id] ?? { ageDelta: 0, ovrDelta: 0 };
          playerMods[e.id] = { ...prev, ovrDelta: prev.ovrDelta + e.d, potDelta: (prev.potDelta ?? 0) + e.pot };
        }
        const arcs = s.arcs ?? FRESH_ARCS;
        const have = new Set((s.news ?? []).map((n) => n.id));
        const inboxHave = new Set(s.inbox.map((m) => m.id));
        return {
          playerMods,
          arcs: { ...arcs, log: [...events, ...arcs.log].slice(0, 600), mid: { year, done } },
          news: [...news.filter((n) => !have.has(n.id)).reverse(), ...(s.news ?? [])].slice(0, NEWS_MAX),
          inbox: [...msgs.filter((m) => !inboxHave.has(m.id)).reverse(), ...s.inbox].slice(0, INBOX_MAX),
        };
      }),

      postMessages: (msgs) => set((s) => {
        const have = new Set(s.inbox.map((m) => m.id));
        const fresh = msgs.filter((m) => !have.has(m.id) && (have.add(m.id), true));
        if (!fresh.length) return {};
        return { inbox: [...fresh.reverse(), ...s.inbox].slice(0, INBOX_MAX) };
      }),
      markRead: (id) => set((s) => ({ inbox: s.inbox.map((m) => (id === "all" || m.id === id) && !m.read ? { ...m, read: true } : m) })),

      // a new club is a new job: a fresh start with a new owner
      setTeam: (tri) => set((s) => (tri && tri !== s.teamTri
        ? { teamTri: tri, owner: freshOwner(tri, s.seasonYear, s.owner?.reviews, s.owner?.jobs), assignments: {}, rosterLock: null, tradeBlock: [], room: FRESH_ROOM, tradeOffers: [], staff: null, staffSeverance: { year: 0, amount: 0 }, captaincy: null, captainChange: null, chemistry: FRESH_CHEMISTRY, training: { intensity: "normal" as Intensity, focus: {} }, press: FRESH_PRESS, fans: { year: s.seasonYear, value: 55, day: 0 }, headlines: [] }
        : { teamTri: tri })),
      setOwnerGoals: (goals) => set((s) => ({ owner: { ...s.owner, goals } })),
      ownerCheckIn: (c, fired) => set((s) => {
        if ((s.owner.checkIns ?? []).some((x) => x.year === c.year && x.team === c.team && x.mark === c.mark)) return {};
        return { owner: { ...s.owner, trust: c.trustAfter, checkIns: [...(s.owner.checkIns ?? []), c].slice(-12), fired: fired ?? s.owner.fired } };
      }),
      payFloorShortfall: (amount) => set((s) => {
        const tri = s.teamTri;
        if (!tri || amount <= 0 || (s.deadCap[tri] ?? []).some((c) => c.floor && c.years > 0)) return {};
        return { deadCap: { ...s.deadCap, [tri]: [...(s.deadCap[tri] ?? []), { id: -s.seasonYear, name: "Salary floor shortfall (league penalty)", annual: amount, years: 1, floor: true }] } };
      }),
      reachFloor: () => {
        // what a club does when it's short: the best free agents who'll make the team, on one-year deals, paid over their ask
        // (up to 1.75 times it, as AI clubs do) when that closes the gap. The GM who sims past the floor gets a team, not
        // an 8-71-5 season and a penalty (the user's call, after the final beta pass)
        const s = get();
        const tri = s.teamTri;
        const signed: { id: number; name: string; capHit: number }[] = [];
        if (!tri) return { signed, penalty: 0 };
        const year = s.seasonYear, floor = capFloorForYear(year), cap = currentCap(s);
        const rosters = { ...s.rosters }, contracts = { ...s.contracts }, assignments = { ...s.assignments };
        const pool = () => allPlayers({ rosters, playerMods: s.playerMods, prospects: s.prospects, contracts, retired: s.retired, ltir: s.ltir });
        const tried = new Set<number>();
        // the same job as the man he replaces: a winger for a winger, not a centre (beta review B-65)
        const job = (pos: string) => (pos === "G" ? "G" : pos === "D" ? "D" : pos === "C" ? "C" : "W");
        for (let n = 0; n < 60 && signed.length < 15; n++) {
          const now = pool();
          const used = capUsedFor(tri, now, assignments, tri, s.deadCap);
          const short = floor - used;
          if (short <= 0) break;
          const mine = now.filter((p) => p.team === tri);
          if (mine.length >= CONTRACT_LIMIT) break;
          const cand = now.filter((p) => p.team === FA_TEAM && !tried.has(p.id) && !p.contract?.unsigned && faAsk(p, year, 1).capHit <= cap - used)
            .sort((a, b) => b.overall - a.overall)[0];
          if (!cand) break;
          tried.add(cand.id);
          const ask = faAsk(cand, year, 1);
          // he takes an NHL spot. With the roster full, a man at his position no better than him goes down (never one signed
          // for the floor just now), the one whose going leaves payroll highest: burying a $4M deal to sign a $1M one moves
          // payroll away from the floor (B-65). Each choice is measured with the whole move made, him signed and on the
          // roster, the other man down, and whoever the minors send up in his place: estimated before the signing took the
          // spot, a send-down looked to cost money and a $4M deal looked free to bury (beta review B-66)
          const trialRosters = { ...rosters, [cand.id]: tri };
          const trialContracts = { ...contracts, [cand.id]: { ...ask, capHit: 0, yearsTotal: 1, yearsRemaining: 1, expiryStatus: expiryFor(cand.age ?? 27, 1) } };
          const trial = allPlayers({ rosters: trialRosters, playerMods: s.playerMods, prospects: s.prospects, contracts: trialContracts, retired: s.retired, ltir: s.ltir });
          const withHim = { ...assignments, [cand.id]: "NHL" as Assignment };
          const fresh = new Set(signed.map((x) => x.id));
          const options: { down: LeaguePlayer | null; base: number }[] = [];
          // (left to the coach, the weakest forward, defenceman or goalie he hasn't placed drops to the minors by himself;
          // naming who goes instead can keep a bigger deal on the roster, so with the roster full both are weighed)
          const nhlWith = splitRoster(trial.filter((p) => p.team === tri), withHim).nhl;
          if (activeCount(nhlWith) <= NHL_ROSTER_MAX) options.push({ down: null, base: capUsedFor(tri, trial, withHim, tri, s.deadCap) });
          if (activeCount(splitRoster(mine, assignments).nhl) >= NHL_ROSTER_MAX) for (const p of nhlWith) {
            if (p.id === cand.id || fresh.has(p.id) || job(p.pos) !== job(cand.pos) || p.overall > cand.overall) continue;
            const as2 = { ...withHim, [p.id]: "AHL" as Assignment };
            if (activeCount(splitRoster(trial.filter((x) => x.team === tri), as2).nhl) > NHL_ROSTER_MAX) continue;
            options.push({ down: p, base: capUsedFor(tri, trial, as2, tri, s.deadCap) });
          }
          const opt = options.sort((x, y) => y.base - x.base || (x.down?.overall ?? 0) - (y.down?.overall ?? 0))[0];
          if (!opt) continue;
          // payroll with him at a cap hit of X is base + X. He signs at his ask; only the signing that closes the gap is paid
          // over it, up to 1.75 times (B-64: the first and best man took the whole premium), rounded up to close it (a few
          // dollars short would bring in one more man at full price) while the room rounds down
          const need = floor - opt.base;
          const capHit = Math.min(Math.ceil((need <= ask.capHit * 1.75 ? Math.max(ask.capHit, need) : ask.capHit) / 25_000) * 25_000, Math.floor((cap - opt.base) / 25_000) * 25_000);
          if (capHit < ask.capHit || opt.base + capHit <= used) continue; // no room, or he buries as much as he adds
          if (opt.down) assignments[opt.down.id] = "AHL";
          rosters[cand.id] = tri;
          contracts[cand.id] = { ...ask, capHit, yearsTotal: 1, yearsRemaining: 1, expiryStatus: expiryFor(cand.age ?? 27, 1) };
          assignments[cand.id] = "NHL";
          signed.push({ id: cand.id, name: cand.name, capHit });
        }
        const after = pool();
        const left = Math.max(0, floor - capUsedFor(tri, after, assignments, tri, s.deadCap));
        const lines = signed.map((x) => `${x.name} (${formatCap(x.capHit)})`);
        const body = (signed.length ? `To reach the ${formatCap(floor)} salary floor before opening night, the front office signed ${lines.length > 1 ? `${lines.slice(0, -1).join(", ")} and ${lines.at(-1)}` : lines[0]}, each for one season.` : "")
          + (left > 0 ? `${signed.length ? " " : ""}No free agent could close the rest: the last ${formatCap(left)} is paid as a league penalty, on your cap for the season.` : "");
        set({
          rosters, contracts, assignments,
          ...(left > 0 && !(s.deadCap[tri] ?? []).some((c) => c.floor && c.years > 0) ? { deadCap: { ...s.deadCap, [tri]: [...(s.deadCap[tri] ?? []), { id: -year, name: "Salary floor shortfall (league penalty)", annual: left, years: 1, floor: true }] } } : {}),
          ...(body ? { inbox: [msg({ id: `floor-${year}-${tri}`, year, when: "Preseason", kind: "owner", title: signed.length ? `${signed.length} signing${signed.length === 1 ? "" : "s"} to reach the salary floor` : "Paid the salary floor penalty", body, tone: "warn", links: [{ label: "Roster", view: "team" }] }), ...s.inbox].slice(0, INBOX_MAX) } : {}),
        });
        return { signed, penalty: left };
      },
      applyOwnerReview: (review) => set((s) => {
        if (s.owner.reviews.some((r) => r.year === review.year && r.team === review.team)) return {}; // once per season
        const fired = review.trustAfter < FIRED_BELOW;
        return { owner: { ...s.owner, trust: review.trustAfter, reviews: [...s.owner.reviews, review], fired: fired ? review : null } };
      }),
      takeJob: (tri) => set((s) => ({
        press: s.press ? { ...s.press, promise: null } : s.press,
        teamTri: tri, owner: freshOwner(tri, s.seasonYear, s.owner.reviews, s.owner.jobs),
        assignments: {}, rosterLock: null, tradeBlock: [], room: FRESH_ROOM, tradeOffers: [], staff: null, staffSeverance: { year: 0, amount: 0 },
        captaincy: null, captainChange: null, chemistry: FRESH_CHEMISTRY, training: { intensity: "normal", focus: {} },
      })),
      setLineup: (tri, lineup) => set((s) => ({ lineups: { ...s.lineups, [tri]: lineup } })),
      clearLineup: (tri) => set((s) => { const n = { ...s.lineups }; delete n[tri]; return { lineups: n }; }),
      setTactics: (tri, tactics) => set((s) => ({ tactics: { ...s.tactics, [tri]: tactics } })),
      setGamePlan: (opp, plan) => set((s) => {
        const next = { ...(s.gamePlans ?? {}) };
        if (plan && (plan.style || plan.forecheck || plan.shadow?.fwd != null || plan.shadow?.def != null)) next[opp] = plan; else delete next[opp];
        return { gamePlans: next };
      }),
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
          const players = allPlayers({ rosters: s.rosters, playerMods: s.playerMods, prospects: s.prospects, contracts: s.contracts, retired: s.retired, ltir: s.ltir });
          const mine = players.filter((p) => p.team === s.teamTri);
          if (mine.filter((p) => assignments[p.id] === "NHL" && !onReserve(p)).length > NHL_ROSTER_MAX) return {};
        }
        return { assignments };
      }),

      refreshOffers: ({ phase, day, records, wantsOut, terms }) => set((s) => {
        if (!s.teamTri) return {};
        const you = s.teamTri;
        const year = s.seasonYear;
        const locked = s.tradeDeadline.passed && phase === "season";
        const players = allPlayers({ rosters: s.rosters, playerMods: s.playerMods, prospects: s.prospects, contracts: s.contracts, retired: s.retired, ltir: s.ltir });
        const teamOf = new Map(players.map((p) => [p.id, p.team]));
        const used = usedPicks(s.draft), owner = (id: string) => (used.has(id) ? "" : s.pickOwners[id] ?? id.split("-")[0]); // (a pick already used is nobody's)

        // drop stale offers: wrong phase/year, too old (10 days), or no longer possible
        let offers = s.tradeOffers.filter((o) => !locked && o.year === year && o.phase === phase
          && (phase === "offseason" || day - o.day <= 10)
          && offerStillValid(o, (id) => teamOf.get(id), owner, you));

        const clock = s.offerClock;
        const sameStretch = clock.year === year && clock.phase === phase;
        if (locked || (sameStretch && phase === "offseason")) return { tradeOffers: offers, offerClock: { year, phase, day } };

        const ctx = offerContext(s, players, phase, day, records, terms);
        const rng = new Rng((year * 977 + day * 131 + (phase === "season" ? 7 : 3)) >>> 0);
        const MAX = 4;
        const fresh: TradeOffer[] = [];
        // players who have asked out draw calls quickly
        for (const id of wantsOut) {
          if (offers.length + fresh.length >= MAX) break;
          if (teamOf.get(id) !== you || offers.some((o) => o.youSend.includes(id))) continue;
          const approved = s.holdouts?.[id]?.approved;
          const holding = !!s.holdouts?.[id] || !!s.demands?.[id];
          if (rng.chance(phase === "offseason" || holding ? 1 : 0.35)) {
            for (let k = 0; k < 4; k++) { const o = makeOffers(ctx, rng, 1, id); if (o.length && (!approved?.length || approved.includes(o[0].from))) { fresh.push(...o); break; } }
          }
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
        // calls from other clubs' plans: rebuilders shopping veterans, clubs needing cap room, contenders needing a goalie
        let pitches = phase === "offseason" ? 1 : 0;
        for (let d = 0; d < elapsed; d++) if (rng.chance(0.045)) pitches++;
        pitches = Math.min(pitches, 2, MAX - offers.length - fresh.length);
        for (let i = 0; i < pitches; i++) { const p = makePitch(ctx, rng); if (p && !fresh.some((x) => x.id === p.id) && !offers.some((x) => x.id === p.id)) fresh.push(p); }
        offers = [...offers, ...fresh.filter((o) => !offers.some((x) => x.id === o.id))];
        return { tradeOffers: offers, offerClock: { year, phase, day } };
      }),

      // Carry out a deal (an AI offer, a shopped package or an asking price) if it's still possible.
      executeOffer: (o, terms) => {
        let done = false;
        set((s) => {
          if (!s.teamTri) return {};
          const you = s.teamTri;
          if (o.youSend.some((id) => s.fa?.yourExpiring.includes(id))) return {}; // his contract has run out: nothing to send
          const players = allPlayers({ rosters: s.rosters, playerMods: s.playerMods, prospects: s.prospects, contracts: s.contracts, retired: s.retired, ltir: s.ltir });
          const teamOf = new Map(players.map((p) => [p.id, p.team]));
          if (terms) { // a no-move or no-trade clause he won't waive stops the deal, wherever it was made
            const byId = new Map(players.map((p) => [p.id, p]));
            const moves: [number, string][] = [...o.youSend.map((id) => [id, o.from] as [number, string]), ...o.youReceive.map((id) => [id, you] as [number, string])];
            if (moves.some(([id, to]) => { const p = byId.get(id); return !!p && !!terms.block(p, to); })) return {};
          }
          const used = usedPicks(s.draft), owner = (pid: string) => (used.has(pid) ? "" : s.pickOwners[pid] ?? pid.split("-")[0]); // (a pick already used is nobody's)
          const remaining = s.tradeOffers.filter((x) => x.id !== o.id);
          if (!offerStillValid(o, (pid) => teamOf.get(pid), owner, you)) return { tradeOffers: remaining };
          const rosters = { ...s.rosters };
          o.youSend.forEach((pid) => { rosters[pid] = o.from; });
          o.youReceive.forEach((pid) => { rosters[pid] = you; });
          const moved2 = movePicks(s, [...o.sendPicks.map((id) => ({ id, to: o.from })), ...o.recvPicks.map((id) => ({ id, to: you }))]);
          const lineups = { ...s.lineups };
          delete lineups[you];
          const assignments = { ...s.assignments };
          o.youSend.forEach((pid) => { delete assignments[pid]; });
          const moved = new Set([...o.youSend, ...o.youReceive]);
          let contracts = s.contracts, deadCap = s.deadCap;
          const kept = o.retained ? players.find((p) => p.id === o.retained!.id) : undefined;
          if (o.retained && kept) { contracts = { ...contracts }; deadCap = { ...deadCap }; retain(contracts, deadCap, kept, o.retained.pct, o.retained.by); }
          done = true;
          // your trades, for the season's story, and a line in the league's transactions
          const log: YourTrade = { team: s.teamTri ?? undefined, year: s.draft || s.fa ? s.seasonYear + 1 : s.seasonYear, day: !(s.draft || s.fa) && s.waiverClock?.year === s.seasonYear ? s.waiverClock.day : undefined, offseason: !!(s.draft || s.fa), partner: o.from,
            sent: o.youSend.map((pid) => players.find((x) => x.id === pid)?.name ?? `#${pid}`), received: o.youReceive.map((pid) => players.find((x) => x.id === pid)?.name ?? `#${pid}`), picksSent: o.sendPicks.length, picksReceived: o.recvPicks.length,
            out: dealAssets(s, players, o.youSend, o.sendPicks, s.pickTop), in: dealAssets(s, players, o.youReceive, o.recvPicks, s.pickTop) };
          return {
            rosters, ...moved2, draft: boardAfter(s.draft, moved2.pickOwners), lineups, assignments, contracts, deadCap,
            tradeBlock: s.tradeBlock.filter((pid) => !moved.has(pid)),
            yourTrades: [...(s.yourTrades ?? []), log].slice(-60),
            transactions: [...s.transactions, yourTradeLine(s.seasonYear, log, o.youSend, o.youReceive)].slice(-40),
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

      runAiTrades: ({ phase, day, records }) => set((s) => {
        const year = s.seasonYear;
        if (s.tradeDeadline.passed && phase === "season") return {}; // window shut until the offseason
        const clock = s.aiTradeClock;
        const sameStretch = clock.year === year && clock.phase === phase;
        if (sameStretch && phase === "offseason") return {}; // the offseason's deals happen once
        const rng = new Rng((year * 6151 + day * 37 + (phase === "season" ? 11 : 5)) >>> 0);
        const elapsed = phase === "offseason" ? 0 : sameStretch ? Math.max(0, day - clock.day) : day;
        let count = phase === "offseason" ? 4 : 0;
        for (let d = 0; d < elapsed; d++) if (rng.chance(0.06)) count++;
        const nextClock = { year, phase, day };
        if (!count) return { aiTradeClock: nextClock };

        const players = allPlayers({ rosters: s.rosters, playerMods: s.playerMods, prospects: s.prospects, contracts: s.contracts, retired: s.retired, ltir: s.ltir });
        const teams = LEAGUE.teams.map((t) => t.tri).filter((t) => t !== s.teamTri);
        const cap = currentCap(s);
        // AI general managers: plans (contend, rebuild), needs (a starter, depth, cap room), and deals to match
        const deals = makeGmTrades({
          players, teams, cap, year, phase, day, records,
          names: Object.fromEntries(LEAGUE.teams.map((t) => [t.tri, t.short])),
          capUsed: (tri) => capUsedFor(tri, players, {}, null, s.deadCap),
          picks: tradablePicks(s, records),
          pickOwner: (id, orig) => s.pickOwners[id] ?? orig,
          minors: minorsSet(players, {}, null),
        }, rng, Math.min(count, 4));
        if (!deals.length) return { aiTradeClock: nextClock };
        const rosters = { ...s.rosters };
        for (const d of deals) for (const m of d.moves) rosters[m.id] = m.to;
        const moved = movePicks(s, deals.flatMap((d) => d.pickMoves));
        const lineups = { ...s.lineups };
        for (const d of deals) for (const t of d.teams) delete lineups[t];
        return { rosters, ...moved, draft: boardAfter(s.draft, moved.pickOwners), lineups, aiTradeClock: nextClock, transactions: [...s.transactions, ...deals].slice(-40) };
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
        // real rosters are cap-compliant in the season they were pulled: don't tear them apart
        if (s.seasonYear === DATA_SEASON) return { capCheckedYear: s.seasonYear, capReport: { year: s.seasonYear, released: 0 } };
        const rosters = { ...s.rosters };
        const contracts = { ...s.contracts };
        const released = aiCapCompliance(s, rosters, contracts, s.seasonYear);
        return { rosters, contracts, capCheckedYear: s.seasonYear, capReport: { year: s.seasonYear, released: released.length } };
      }),

      executeTrade: (t) => set((s) => {
        if (t.sendPlayers.some((id) => s.fa?.yourExpiring.includes(id))) return {}; // his contract has run out: nothing to send
        let contracts = s.contracts, deadCap = s.deadCap;
        if (t.retain) {
          const p = allPlayers(poolOf(s)).find((x) => x.id === t.retain!.id);
          if (p) { contracts = { ...contracts }; deadCap = { ...deadCap }; retain(contracts, deadCap, p, t.retain.pct, t.you); }
        }
        if (t.theirRetain) {
          const p = allPlayers(poolOf(s)).find((x) => x.id === t.theirRetain!.id);
          if (p) { contracts = { ...contracts }; deadCap = { ...deadCap }; retain(contracts, deadCap, p, t.theirRetain.pct, t.partner); }
        }
        // a three-way deal: the broker keeps its share of what's left of his cap hit, and takes your pick
        let brokerPick: string | null = null;
        if (t.broker) {
          const p = allPlayers(poolOf(s)).find((x) => x.id === t.broker!.id);
          const now = (contracts[t.broker.id] ?? p?.contract)?.capHit ?? 0;
          if (p && now > 0 && retainedCount(deadCap[t.broker.tri]) < 3) {
            contracts = { ...contracts }; deadCap = { ...deadCap };
            retain(contracts, deadCap, p, Math.min(0.5, t.broker.kept / now), t.broker.tri);
            brokerPick = t.broker.pickId;
          }
        }
        const rosters = { ...s.rosters };
        t.sendPlayers.forEach((id) => { rosters[id] = t.partner; });
        t.recvPlayers.forEach((id) => { rosters[id] = t.you; });
        const moved = movePicks(s, [...t.sendPicks.map((id) => ({ id, to: t.partner })), ...t.recvPicks.map((id) => ({ id, to: t.you })),
          ...(brokerPick && t.broker ? [{ id: brokerPick, to: t.broker.tri }] : [])], t.protect);
        const lineups = { ...s.lineups };
        delete lineups[t.you];
        delete lineups[t.partner];
        // your trades, for the season's story
        const pool = allPlayers(poolOf(s));
        const names = (ids: number[]) => ids.map((id) => pool.find((x) => x.id === id)?.name ?? `#${id}`);
        const log: YourTrade = { team: t.you, year: s.draft || s.fa ? s.seasonYear + 1 : s.seasonYear, day: !(s.draft || s.fa) && s.waiverClock?.year === s.seasonYear ? s.waiverClock.day : undefined, offseason: !!(s.draft || s.fa), partner: t.partner, sent: names(t.sendPlayers), received: names(t.recvPlayers), picksSent: t.sendPicks.length, picksReceived: t.recvPicks.length,
          out: dealAssets(s, pool, t.sendPlayers, t.sendPicks, moved.pickTop, brokerPick && t.broker ? { pick: brokerPick, to: t.broker.tri } : undefined), in: dealAssets(s, pool, t.recvPlayers, t.recvPicks, moved.pickTop) };
        return { rosters, ...moved, draft: boardAfter(s.draft, moved.pickOwners), lineups, contracts, deadCap, yourTrades: [...(s.yourTrades ?? []), log].slice(-60), transactions: [...s.transactions, yourTradeLine(s.seasonYear, log, t.sendPlayers, t.recvPlayers)].slice(-40) };
      }),

      runTradeDeadline: (records) => set((s) => {
        if (s.tradeDeadline.passed && s.tradeDeadline.year === s.seasonYear) return {}; // once per season
        const pool = { rosters: s.rosters, playerMods: s.playerMods, prospects: s.prospects, contracts: s.contracts, retired: s.retired, ltir: s.ltir };
        const players = allPlayers(pool);
        const aiTeams = [...new Set(players.map((p) => p.team))].filter((t) => t && t !== FA_TEAM && t !== s.teamTri);
        const picks = generatePicks([...aiTeams, s.teamTri ?? ""].filter(Boolean), s.seasonYear + 1, pickSlots(s, records));
        const pickOwner = (id: string, orig: string) => s.pickOwners[id] ?? orig;
        const deals = generateDeadlineTrades(players, records, aiTeams, picks, pickOwner, s.seasonYear, new Rng(s.seasonYear * 5501 + 41));

        const rosters = { ...s.rosters };
        for (const d of deals) rosters[d.playerId] = d.toTeam;
        const moved = movePicks(s, deals.flatMap((d) => (d.pickId ? [{ id: d.pickId, to: d.fromTeam }] : [])));
        return { rosters, ...moved, tradeDeadline: { year: s.seasonYear, passed: true, report: deals } };
      }),

      recordSeason: (record) => set((s) => {
        if (s.history.some((h) => h.year === record.year)) return {}; // record each season once
        return { history: [...s.history, record] };
      }),

      revealLottery: () => set((s) => {
        if (!s.draft || s.draft.lotteryRevealed) return {};
        const done = settleProtected(s.draft, s);
        return { ...done, draft: { ...done.draft, lotteryRevealed: true } };
      }),
      enterOffseason: (baseOrder, lotteryTeams = 16) => set((s) => {
        const year = s.seasonYear + 1;
        const current = allPlayers({ rosters: s.rosters, playerMods: s.playerMods, prospects: s.prospects, contracts: s.contracts, retired: s.retired, ltir: s.ltir });
        const playerMods = { ...s.playerMods };
        const contracts = { ...s.contracts };
        const rosters = { ...s.rosters };
        const retired = [...s.retired];
        const newlyRetired: LeaguePlayer[] = [];
        const yourExpiring: number[] = [];
        const yourRfa: Record<number, YourRfa> = {};
        const rfaPool: Record<number, AiRfa> = {};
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
        // and who they played with: a young player on a line or pair with a veteran star has a mentor
        const mentorOf = new Map<number, string>();
        const byId = new Map(current.map((p) => [p.id, p]));
        for (const tri in byTeam) {
          const split = splitRoster(byTeam[tri], tri === s.teamTri ? s.assignments : aiAssignments(byTeam[tri]));
          const lu = (tri === s.teamTri && s.lineups[tri]) || autoLineupFor(split.nhl, tri);
          const dressed = dressedIn(lu);
          for (const p of split.nhl) where.set(p.id, dressed.has(p.id) ? "dressed" : "scratch");
          for (const p of split.minors) where.set(p.id, "minors");
          for (const unit of [...lu.forwardLines, ...lu.defensePairs]) {
            const ps = unit.map((id) => (id != null ? byId.get(id) : undefined)).filter((x): x is LeaguePlayer => !!x);
            const vet = ps.filter((v) => (v.age ?? 27) >= 30 && v.overall >= 85).sort((a, b) => b.overall - a.overall)[0];
            if (vet) for (const y of ps) if ((y.age ?? 27) <= 23) mentorOf.set(y.id, vet.name);
          }
        }
        const arcs = s.arcs ?? FRESH_ARCS;
        const history = { ...arcs.history };
        const turns: ArcEvent[] = [];
        const mineDev: { id: number; name: string; d: number; ovr: number; age: number }[] = [];
        const arcRng = new Rng(year * 6151 + 17);
        const lastSeason = (id: number) => {
          const rows = (s.careers[id] ?? []).filter((r) => r[0] === s.seasonYear);
          return rows.length ? { gp: rows.reduce((a, r) => a + r[2], 0), p: rows.reduce((a, r) => a + r[3] + r[4], 0), saves: rows.reduce((a, r) => a + r[11], 0), shotsAgainst: rows.reduce((a, r) => a + r[12], 0) } : null;
        };

        for (const p of current) {
          // 1) develop every player (climb toward potential / decline with age),
          //    nudged by playing time for the young
          const arc = arcOf(p.id);
          const base = curveDelta(p.overall, p.age ?? 27, p.potential ?? p.overall, p.pos, arc);
          const w = where.get(p.id);
          let d = base + (w ? playingTimeDev(p.age ?? 27, w, base, (p.potential ?? p.overall) - p.overall) : 0);
          // the development (or goalie) coach: an extra point of growth, or a missed one
          if (p.team && p.team !== FA_TEAM) {
            const room = (p.potential ?? p.overall) - p.overall - d;
            // young professionals put in the work
            const ch = devChance(staffFor(s, p.team), p.pos, p.age ?? 27, room) + ((p.age ?? 27) <= 25 && room > 0 && hasTrait(traitsOf(p), "professional") ? 0.12 : 0);
            if (ch > 0 && devRng.chance(ch)) d += 1;
            else if (ch < 0 && d > 0 && devRng.chance(-ch)) d -= 1;
          }
          const prev = playerMods[p.id] ?? { ageDelta: 0, ovrDelta: 0 };
          let attr = prev.attr;
          if (p.team === s.teamTri) d = intensityGrowth(s.training?.intensity ?? "normal", d, p.age ?? 27, (p.potential ?? p.overall) - p.overall, devRng);
          // the arc's turn: a breakout, a stall, a late bloom, defying age, hitting the wall
          let potD = 0;
          {
            const hist = history[p.id] ? [...history[p.id]] : [];
            const yi = s.seasonYear - ARC_BASE;
            if (yi >= 0 && hist[yi] == null) hist[yi] = p.overall;
            const lastD = yi >= 1 && hist[yi] != null && hist[yi - 1] != null ? hist[yi] - hist[yi - 1] : null;
            const ls = lastSeason(p.id);
            const ahl = (s.ahlCareers?.[p.id] ?? []).filter((r) => r[0] === s.seasonYear);
            const ahlLs = ahl.length ? { gp: ahl.reduce((a, r) => a + r[2], 0), p: ahl.reduce((a, r) => a + r[3] + r[4], 0), saves: ahl.reduce((a, r) => a + r[10], 0), shotsAgainst: ahl.reduce((a, r) => a + r[11], 0) } : null;
            const perf = (ls ? performance(p, ls) : null) ?? (ahlLs ? ahlPerformance(p, ahlLs) : null);
            const turn = summerTurn({ age: p.age ?? 27, pos: p.pos, overall: p.overall, potential: p.potential ?? p.overall, arc, d, perf, lastD,
              stalledLast: lastD === 0 && (p.age ?? 27) <= 26 && (p.potential ?? p.overall) > p.overall, benched: w === "minors" || w === "scratch", mentor: mentorOf.has(p.id) }, arcRng);
            d = turn.d;
            potD = Math.max(turn.pot, p.overall + d - (p.potential ?? p.overall)); // a breakout past his ceiling raises it
            if (yi + 1 >= 0) hist[yi + 1] = Math.max(30, Math.min(99, p.overall + d));
            history[p.id] = hist;
            if (p.team === s.teamTri) mineDev.push({ id: p.id, name: p.name, d, ovr: Math.max(30, Math.min(99, p.overall + d)), age: (p.age ?? 27) + 1 });
            if (turn.kind && p.team && p.team !== FA_TEAM) {
              const note = turn.kind === "breakout" && mentorOf.has(p.id) ? `A year alongside ${mentorOf.get(p.id)} rubbed off.`
                : turn.kind === "breakout" && ls && perf !== null && perf >= 1.2 ? `He built on a ${ls.p}-point season.`
                : turn.kind === "stall" && w === "minors" ? "A year in the minors didn’t help." : turn.kind === "stall" && w === "scratch" ? "Too many nights in the press box." : undefined;
              turns.push({ id: p.id, name: p.name, team: p.team, pos: p.pos, age: (p.age ?? 27) + 1, year, when: "Offseason", kind: turn.kind, d, pot: potD, ovr: Math.max(30, Math.min(99, p.overall + d)), note });
            }
          }
          if (p.team === s.teamTri) {
            // your training program: focus steers the summer's growth
            const age = p.age ?? 27;
            const focus = s.training?.focus?.[p.id];
            if (focus) {
              const fd = focusDeltas(focus, d, Object.keys(p.skater ?? p.goalie ?? {}), age, devRng);
              if (Object.keys(fd).length) { attr = { ...(attr ?? {}) }; for (const k in fd) attr[k] = (attr[k] ?? 0) + fd[k]; }
            }
          }
          playerMods[p.id] = { ageDelta: prev.ageDelta + 1, ovrDelta: prev.ovrDelta + d, ...(attr ? { attr } : {}), ...(prev.potDelta || potD ? { potDelta: (prev.potDelta ?? 0) + potD } : {}) };

          // 2) retirements — age and attrition take players out of the league
          const newAge = (p.age ?? 27) + 1;
          if (!protectedGoalies.has(p.id) && retires(newAge, p.overall + d, p.team === FA_TEAM)) { retired.push(p.id); newlyRetired.push(p); continue; }
          if (p.team === FA_TEAM) continue; // already a free agent — leave for the market

          // 3) tick contracts down a year; expiring deals trigger free agency
          const c = p.contract;
          if (!c) continue;
          const yearsRemaining = c.yearsRemaining - 1;
          if (yearsRemaining > 0) { contracts[p.id] = { ...c, yearsRemaining }; continue; }
          // the extension he signed takes over (beta review B-55)
          if (c.extension) { const x = c.extension; contracts[p.id] = { capHit: x.capHit, yearsTotal: x.years, yearsRemaining: x.years, clause: x.clause, entryLevel: false, expiryStatus: x.expiryStatus }; continue; }

          const rfa = c.expiryStatus === "RFA";
          if (p.team === s.teamTri && !rfa && s.demands?.[p.id]) {
            // he told you in the season he'd test free agency: he goes to the market, not to your re-sign list (beta review B-59)
            contracts[p.id] = lapsedContract(c);
            rosters[p.id] = FA_TEAM;
          } else if (p.team === s.teamTri) {
            // your call in the Free Agency room — re-sign or let walk (an RFA: qualify him first)
            contracts[p.id] = lapsedContract(c);
            yourExpiring.push(p.id);
            if (rfa) yourRfa[p.id] = { qo: qualifyingOffer(c.capHit), arb: arbEligible(c, (p.age ?? 27) + 1) };
          } else if (rfa ? (p.overall + d >= 75 || (p.potential ?? p.overall) + potD >= 82 || rng.chance(Math.max(p.overall, (p.potential ?? p.overall) - 5) >= 70 ? 0.93 : p.overall >= 64 ? 0.6 : 0.25)) : aiResign(p.overall, p.age ?? 27, rng)) {
            // (an RFA worth far more than his qualifying offer is always qualified: no club lets a young regular walk for nothing;
            // judged on his rating after this summer's development, the one the market sees)
            // AI keeps its own guy. An RFA is qualified and pencilled in at his likely deal; until the season
            // starts he can still be signed to an offer sheet
            const qo = rfa ? qualifyingOffer(c.capHit) : 0;
            const ask = faAsk(p, year);
            contracts[p.id] = { ...ask, capHit: Math.max(ask.capHit, qo) };
            if (rfa) rfaPool[p.id] = { team: p.team, qo };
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

        // 5) legacies: clubs retire their greats' numbers, and the Hall of Fame inducts its class
        const retiredYear = { ...(s.retiredYear ?? {}) };
        const numbers = [...(s.numbers ?? [])];
        const legacyMsgs: InboxMessage[] = [];
        const clubName = (tri: string) => teamByTri(tri)?.name ?? tri;
        for (const p of newlyRetired) {
          retiredYear[p.id] = year;
          if (p.jersey == null) continue;
          for (const tri of honouringClubs(p.id, p.pos, s.careers, s.history)) {
            if (numbers.some((n) => n.tri === tri && n.playerId === p.id) || realRetired(tri).some((r) => normName(r.name) === normName(p.name))) continue;
            const shared = [...realRetired(tri), ...numbers.filter((n) => n.tri === tri)].find((r) => r.number === p.jersey);
            numbers.push({ tri, number: p.jersey, playerId: p.id, name: p.name, season: year, retiredYear: year });
            legacyMsgs.push(msg({ id: `number-${tri}-${p.id}`, kind: "league", year, tone: tri === s.teamTri ? "good" : undefined,
              title: `The ${clubName(tri)} will retire ${p.name}'s #${p.jersey}`,
              body: `${p.name} has retired, and the ${clubName(tri)} will raise his #${p.jersey} to the rafters during the ${year}–${String((year + 1) % 100).padStart(2, "0")} season${shared ? `, alongside ${shared.name}'s` : ""}.`,
              links: [{ label: "Club page", club: tri }, { label: "Player profile", playerId: p.id }] }));
          }
        }
        const inducted = new Set((s.hall ?? []).map((h) => h.id));
        const cands = Object.entries(retiredYear).flatMap(([key, ry]) => {
          const id = Number(key);
          if (inducted.has(id)) return [];
          const who = playerById(id) ?? s.prospects.find((x) => x.id === id);
          if (!who) return [];
          const { totals, score } = legacyOf(id, who.pos, s.careers, s.history);
          return score >= 50 ? [{ id, name: who.name, pos: who.pos, retiredYear: ry, score, totals }] : [];
        }).concat(REAL_RETIREES.filter((r) => !inducted.has(r.id) && !(r.id in retiredYear)).flatMap((r) => {
          // real players who retired just before the game began (beta review B-49)
          const { totals, score } = legacyOf(r.id, r.pos, s.careers, s.history);
          return score >= 50 ? [{ id: r.id, name: r.name, pos: r.pos, retiredYear: r.year, score, totals }] : [];
        }));
        const newClass = hofClass(year, cands).map((c) => {
          const t = cands.find((x) => x.id === c.id)!.totals;
          const clubs = Object.entries(t.clubs).sort((a, b) => b[1][0] - a[1][0]).filter(([, [gp]]) => gp >= 100).map(([tri]) => tri);
          return { id: c.id, name: c.name, pos: c.pos, retiredYear: c.retiredYear, score: c.score, firstBallot: c.firstBallot, year, line: careerLine(t, c.pos), trophies: trophyLine(t), clubs };
        });
        if (newClass.length) {
          legacyMsgs.push(msg({ id: `hof-${year}`, kind: "league", year, tone: newClass.some((m) => m.clubs.includes(s.teamTri ?? "")) ? "good" : undefined,
            title: `Hockey Hall of Fame: the class of ${year}`,
            body: `The Hall of Fame inducts ${newClass.map((m) => `${m.name}${m.firstBallot ? " (first ballot)" : ""}`).join(", ").replace(/, ([^,]*)$/, " and $1")}.`,
            links: [{ label: "The Hall of Fame", view: "hall" }] }));
        }
        // 6) front offices: clubs that disappointed change coaches, and some change GMs
        const aiStaff = { ...(s.aiStaff ?? {}) };
        const gms = { ...(s.gms ?? {}) };
        let coachPool = [...(s.coachPool ?? [])].filter((c) => (c.firedYear ?? year) >= year - 3); // after three years out, they're gone
        const foMoves: FrontOfficeMove[] = [];
        const thisYear = s.history.find((h) => h.year === s.seasonYear);
        const lastYear = s.history.find((h) => h.year === s.seasonYear - 1);
        const proj = s.preview?.year === s.seasonYear ? s.preview.proj : null;
        const projRank = proj ? Object.entries(proj).sort((a, b) => b[1] - a[1]).map(([t]) => t) : [];
        const employed = () => new Set([...LEAGUE.teams.map((t) => staffFor({ teamTri: s.teamTri, staff: s.staff, aiStaff }, t.tri).head?.id), ...ROLES.map((r) => (s.teamTri ? staffFor(s, s.teamTri)[r]?.id : undefined))].filter((x): x is string => !!x));
        let changes = 0;
        for (const t of LEAGUE.teams) {
          if (t.tri === s.teamTri || changes >= 8) continue;
          const line = thisYear?.teams?.[t.tri];
          if (!line) continue;
          const prevLine = lastYear?.teams?.[t.tri];
          const coach = staffFor({ teamTri: s.teamTri, staff: s.staff, aiStaff }, t.tri).head;
          const calls = summerCalls({
            madePlayoffs: !!line.po, roundsWon: line.rounds ?? 0, pts: line.pts, proj: proj?.[t.tri] ?? null,
            contender: projRank.indexOf(t.tri) >= 0 && projRank.indexOf(t.tri) < 8, missedLastYear: !!prevLine && !prevLine.po,
            coachRating: coach?.rating ?? 60, seed: (year * 7919 + LEAGUE.teams.indexOf(t) * 104729) >>> 0,
          });
          const record = `${line.w}-${line.l}-${line.otl}, ${count(line.pts, "point")}${line.po ? `, ${line.po.charAt(0).toLowerCase() + line.po.slice(1)}` : ""}`;
          if (calls.fireGm) {
            const was = gmFor({ gms }, t.tri);
            gms[t.tri] = newGm(t.tri, year);
            foMoves.push({ year, when: "Offseason", tri: t.tri, kind: "gm", out: was.name, in: gms[t.tri].name, reason: calls.reason });
            legacyMsgs.push(msg({ id: `fo-${year}-${t.tri}-gm`, kind: "league", year, title: `The ${t.name} replace GM ${was.name}`,
              body: `After ${calls.reason} (${record}), the ${t.name} have moved on from general manager ${was.name}, in charge since ${was.since}. ${gms[t.tri].name} takes over${calls.fireCoach ? " and will pick a new coach" : ""}.`,
              links: [{ label: "Club page", club: t.tri }] }));
          }
          if (calls.fireCoach && coach) {
            const { coach: hire } = pickCoach(coachPool, year, employed(), (year * 31 + LEAGUE.teams.indexOf(t) * 977) >>> 0, false);
            if (!coach.id.startsWith("interim-")) coachPool.unshift({ ...coach, firedBy: t.tri, firedYear: year, note: calls.reason, years: 0 });
            coachPool = coachPool.filter((c) => c.id !== hire.id);
            aiStaff[t.tri] = { ...staffFor({ teamTri: s.teamTri, staff: s.staff, aiStaff }, t.tri), head: hire };
            foMoves.push({ year, when: "Offseason", tri: t.tri, kind: "coach", out: coach.name, in: hire.name, reason: calls.reason });
            legacyMsgs.push(msg({ id: `fo-${year}-${t.tri}-coach`, kind: "league", year, title: `The ${t.name} fire coach ${coach.name}`,
              body: `After ${calls.reason || "a disappointing season"} (${record}), the ${t.name} have let head coach ${coach.name} go and hired ${hire.name} (rated ${hire.rating}). ${coach.name} (rated ${coach.rating}) is now looking for work, if you need a coach.`,
              links: [{ label: "Club page", club: t.tri }, { label: "Coaching staff", view: "staff" }] }));
            changes++;
          }
        }
        const foPrev = s.frontOffice ?? { year, week: 0, firings: 0, moves: [] };

        // development: the summer's turns make the news, and your club gets a report
        const club = (tri: string) => teamByTri(tri)?.name ?? tri;
        const notable = turns.filter((e) => e.team === s.teamTri || e.ovr >= 80 || (e.age <= 22 && (e.kind === "breakout" || e.kind === "bust")))
          .sort((a, b) => Number(b.team === s.teamTri) - Number(a.team === s.teamTri) || Math.abs(b.d) + b.ovr / 20 - (Math.abs(a.d) + a.ovr / 20)).slice(0, 12);
        const arcNews: NewsItem[] = notable.map((e) => ({ id: `n-arc-${e.id}-${year}`, year: s.seasonYear, when: "Offseason", cat: "column" as NewsCat, weight: e.ovr >= 85 || e.team === s.teamTri ? 3 : 2, teams: [e.team], players: [e.id], ...arcStory(e, club(e.team)) }));
        if (s.teamTri && mineDev.length) {
          const myTurns = turns.filter((e) => e.team === s.teamTri);
          const up = [...mineDev].filter((x) => x.d > 0).sort((a, b) => b.d - a.d).slice(0, 4);
          const down = [...mineDev].filter((x) => x.d < 0).sort((a, b) => a.d - b.d).slice(0, 4);
          const fmt = (x: { name: string; d: number; ovr: number }) => `${x.name} (${signed(x.d)}, now ${x.ovr})`;
          const lines = [
            myTurns.length ? myTurns.map((e) => `${KIND_LABEL[e.kind]}: ${e.name} (${signed(e.d)}, now ${e.ovr}${e.age <= 27 && e.pot > 0 ? ", potential raised" : e.pot < 0 ? ", potential lowered" : ""}).`).join(" ") : "No surprises this summer: everyone followed the expected curve.",
            up.length ? `Biggest gains: ${up.map(fmt).join(", ")}.` : "",
            down.length ? `Biggest drops: ${down.map(fmt).join(", ")}.` : "",
          ].filter(Boolean);
          const good = myTurns.filter((e) => GOOD_KINDS.includes(e.kind)).length, bad = myTurns.length - good;
          legacyMsgs.push(msg({ id: `dev-${year}`, kind: "player", year, title: "Summer development report", body: lines.join(" "), tone: good > bad ? "good" : bad > good ? "warn" : undefined,
            links: [{ label: "Training", view: "training" }, { label: "Roster", view: "team" }] }));
        }
        const haveNews = new Set((s.news ?? []).map((n) => n.id));
        const news = [...arcNews.filter((n) => !haveNews.has(n.id)).reverse(), ...(s.news ?? [])].slice(0, NEWS_MAX);

        const haveMsg = new Set(s.inbox.map((m) => m.id));
        const inbox = [...legacyMsgs.filter((m) => !haveMsg.has(m.id)).reverse(), ...s.inbox].slice(0, INBOX_MAX);

        return {
          aiStaff, gms, coachPool: coachPool.slice(0, 24), frontOffice: { ...foPrev, moves: [...foMoves, ...foPrev.moves].slice(0, 80) },
          retiredYear, numbers, hall: [...(s.hall ?? []), ...newClass], inbox, news, ltir: {}, // LTIR ends with the season
          arcs: { ...arcs, history, log: [...turns, ...arcs.log].slice(0, 600) },
          playerMods, contracts, rosters, retired, deadCap,
          tradeDeadline: { ...s.tradeDeadline, passed: false }, // trade window reopens for the offseason
          tradeOffers: [], // in-season offers lapse
          draft: { year, order, base: baseOrder, pool, picks: [], onClock: 0, lottery, lotteryRevealed: false },
          fa: { year, yourExpiring, signed: [], rfa: yourRfa, rfaPool, qoDone: Object.keys(yourRfa).length === 0 },
        };
      }),

      draftSelect: (playerId) => set((was) => {
        const s = settled(was), d = s.draft;
        if (!d || d.onClock >= d.order.length) return {};
        const sel = d.pool.find((p) => p.id === playerId);
        if (!sel) return {};
        return { pickOwners: s.pickOwners, pickTop: s.pickTop, ...applyPick(s, d, sel) };
      }),

      draftAutoTo: (myTri) => set((was) => {
        const s = settled(was);
        let d = s.draft; if (!d) return {};
        let st: Partial<GmState> = {};
        let cur = s;
        while (d && d.onClock < d.order.length && d.pool.length && d.order[d.onClock] !== myTri) {
          const sel = aiSelect(d.pool, boardFor(cur, d.order[d.onClock]));
          st = applyPick(cur, d, sel);
          cur = { ...cur, ...st } as GmState;
          d = cur.draft!;
        }
        return { draft: s.draft, pickOwners: s.pickOwners, pickTop: s.pickTop, ...st };
      }),

      draftAdvance: () => set((was) => {
        const s = settled(was), d = s.draft;
        if (!d || d.onClock >= d.order.length || !d.pool.length) return {};
        return { pickOwners: s.pickOwners, pickTop: s.pickTop, ...applyPick(s, d, aiSelect(d.pool, boardFor(s, d.order[d.onClock]))) };
      }),

      draftSimRest: () => set((was) => {
        const s = settled(was);
        let d = s.draft; if (!d) return {};
        let st: Partial<GmState> = {};
        let cur = s;
        while (d && d.onClock < d.order.length && d.pool.length) {
          const sel = aiSelect(d.pool, boardFor(cur, d.order[d.onClock]));
          st = applyPick(cur, d, sel);
          cur = { ...cur, ...st } as GmState;
          d = cur.draft!;
        }
        return { draft: s.draft, pickOwners: s.pickOwners, pickTop: s.pickTop, ...st };
      }),

      openFreeAgency: () => set((s) => {
        if (!s.fa || s.fa.trimmed) return {};
        // Training-camp cuts: every team keeps its CONTRACT_LIMIT most valuable players (NHL + minors)
        // (value rewards youth/upside, so prospects aren't cut for aging depth);
        // the surplus is released to the open market, where it can be re-signed.
        const pool = { rosters: s.rosters, playerMods: s.playerMods, prospects: s.prospects, contracts: s.contracts, retired: s.retired, ltir: s.ltir };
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
        const pool = { rosters: s.rosters, playerMods: s.playerMods, prospects: s.prospects, contracts: s.contracts, retired: s.retired, ltir: s.ltir };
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

      signFreeAgent: (playerId) => set((s) => {
        if (!s.teamTri || !s.fa) return {};
        const pool = { rosters: s.rosters, playerMods: s.playerMods, prospects: s.prospects, contracts: s.contracts, retired: s.retired, ltir: s.ltir };
        const p = allPlayers(pool).find((x) => x.id === playerId);
        if (!p || p.team !== FA_TEAM) return {};
        const deal = faAsk(p, s.fa.year, MAX_TERM_NEW);
        const capUsed = capUsedFor(s.teamTri, allPlayers(pool), s.assignments, s.teamTri, s.deadCap);
        if (capUsed + deal.capHit > currentCap(s)) return {}; // can't fit it — UI blocks this too
        return {
          rosters: { ...s.rosters, [playerId]: s.teamTri },
          contracts: { ...s.contracts, [playerId]: deal },
          fa: { ...s.fa, signed: [...s.fa.signed, playerId] },
        };
      }),

      signInSeason: (playerId, seasonLeft) => {
        const s = get();
        if (!s.teamTri) return "Pick a team first.";
        if (s.fa || s.draft) return "The summer market is open: sign him under Free agency.";
        const players = allPlayers(poolOf(s));
        const p = players.find((x) => x.id === playerId);
        if (!p || p.team !== FA_TEAM) return "He isn’t a free agent any more.";
        const deal = inSeasonAsk(p, s.seasonYear, seasonLeft);
        const mine = players.filter((x) => x.team === s.teamTri);
        if (mine.filter((x) => x.contract && x.contract.yearsRemaining > 0).length >= CONTRACT_LIMIT) return `You’re at the ${CONTRACT_LIMIT}-contract limit.`;
        if (capUsedFor(s.teamTri, players, s.assignments, s.teamTri, s.deadCap) + deal.capHit > currentCap(s)) return "He doesn’t fit under the cap.";
        const nhl = activeCount(splitRoster(mine, s.assignments).nhl);
        const lineups = { ...s.lineups }; delete lineups[s.teamTri];
        set({
          rosters: { ...s.rosters, [playerId]: s.teamTri },
          contracts: { ...s.contracts, [playerId]: deal },
          assignments: { ...s.assignments, [playerId]: nhl < NHL_ROSTER_MAX ? "NHL" : "AHL" },
          lineups: s.lineups[s.teamTri] ? s.lineups : lineups,
        });
        return null;
      },

      ensureFreeAgents: () => set((s) => {
        if (s.fa || s.draft || s.prospects.some((p) => p.source === "journeyman")) return {};
        if (allPlayers(poolOf(s)).some((p) => p.team === FA_TEAM)) return {}; // a summer has left some already
        const fresh = generateJourneymen(s.seasonYear);
        return { prospects: [...s.prospects, ...fresh], rosters: { ...s.rosters, ...Object.fromEntries(fresh.map((p) => [p.id, FA_TEAM])) } };
      }),

      aiInSeasonSignings: ({ day, out, seasonLeft }) => set((s) => {
        if (s.fa || s.draft) return {};
        const year = s.seasonYear;
        const players = allPlayers(poolOf(s));
        const byTeam: Record<string, LeaguePlayer[]> = {};
        for (const p of players) if (p.team && p.team !== FA_TEAM) (byTeam[p.team] ??= []).push(p);
        const grp = (p: LeaguePlayer) => (p.pos === "G" ? "G" : p.pos === "D" ? "D" : "F");
        const NEED = { F: 12, D: 6, G: 2 } as const; // what a club dresses
        const market = players.filter((p) => p.team === FA_TEAM).sort((a, b) => b.overall - a.overall);
        if (!market.length) return {};
        const cap = currentCap(s);
        const rosters = { ...s.rosters }, contracts = { ...s.contracts };
        const taken = new Set<number>();
        const news: NewsItem[] = [];
        for (const tri in byTeam) {
          if (tri === s.teamTri) continue; // you sign your own
          const roster = byTeam[tri];
          // healthy bodies in the organisation (an AHL call-up comes first: only a club that can't cover it signs)
          const healthy = roster.filter((p) => !out.has(p.id));
          let capUsed = capUsedFor(tri, players, {}, null, s.deadCap);
          let held = roster.filter((p) => p.contract && p.contract.yearsRemaining > 0).length;
          for (const g of ["G", "D", "F"] as const) {
            const have = healthy.filter((p) => grp(p) === g).length;
            if (have >= NEED[g] || held >= CONTRACT_LIMIT) continue;
            const cand = market.find((p) => grp(p) === g && !taken.has(p.id) && capUsed + inSeasonAsk(p, year, seasonLeft).capHit <= cap);
            if (!cand) continue;
            const deal = inSeasonAsk(cand, year, seasonLeft);
            taken.add(cand.id); rosters[cand.id] = tri; contracts[cand.id] = deal; capUsed += deal.capHit; held++;
            news.push({ id: `fa-${year}-${cand.id}`, year, when: `Day ${day + 1}`, cat: "move", title: `${teamByTri(tri)?.name ?? tri} sign ${cand.name}`,
              body: `Short at ${g === "G" ? "goal" : g === "D" ? "defence" : "forward"} with injuries, ${teamByTri(tri)?.name ?? tri} signed free agent ${cand.name} (${cand.pos}, ${cand.overall}) to a one-year deal at ${(deal.capHit / 1e6).toFixed(2)} million.`,
              teams: [tri], players: [cand.id], weight: 1 });
          }
        }
        if (!taken.size) return {};
        const have = new Set((s.news ?? []).map((n) => n.id));
        return { rosters, contracts, news: [...news.filter((n) => !have.has(n.id)), ...(s.news ?? [])].slice(0, NEWS_MAX) };
      }),

      resignPlayer: (playerId, priceMult = 1) => set((s) => {
        if (!s.teamTri || !s.fa) return {};
        const pool = { rosters: s.rosters, playerMods: s.playerMods, prospects: s.prospects, contracts: s.contracts, retired: s.retired, ltir: s.ltir };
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
          fa: { ...s.fa, yourExpiring: s.fa.yourExpiring.filter((id) => id !== playerId), ...(s.fa.rfa?.[playerId] ? { rfa: { ...s.fa.rfa, [playerId]: { ...s.fa.rfa[playerId], done: "ufa" as const } } } : {}) },
          lineups,
        };
      }),

      startNextSeason: () => set((s) => {
        const year = s.draft?.year ?? s.fa?.year ?? s.seasonYear + 1;
        let rosters = s.rosters;
        let contracts = s.contracts;
        let retired = s.retired;

        // Your undecided free agents: a qualified RFA signs his qualifying offer (or, with an offer
        // sheet still on the table, you've matched it); anyone else unsigned leaves for the market.
        if (s.fa && s.teamTri && s.fa.yourExpiring.length) {
          rosters = { ...rosters };
          contracts = { ...contracts };
          const byId = new Map(allPlayers(poolOf(s)).map((p) => [p.id, p]));
          for (const id of s.fa.yourExpiring) {
            const r = s.fa.rfa?.[id];
            const p = byId.get(id);
            if (p && r && !r.done && (r.qualified || !s.fa.qoDone)) contracts[id] = dealFor(p, r.sheet ?? { aav: r.qo, years: 1 });
            else rosters[id] = FA_TEAM;
          }
        }

        // AI free agency: teams sign UFAs who upgrade them, bumping their weakest
        // player; then the unsigned pool is capped so the league stays balanced.
        if (s.fa) {
          const pool = { rosters, playerMods: s.playerMods, prospects: s.prospects, contracts, retired: s.retired, ltir: s.ltir };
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

          // Depth: every AI club fills out to a playable organisation (three goalies, so an injury never
          // leaves one; eight defencemen; fourteen forwards), signing the best free agent it can fit
          // under the cap, or the cheapest if nothing fits
          const DEPTH = { G: 3, D: 8, F: 14 } as const;
          const grp = (p: LeaguePlayer) => (p.pos === "G" ? "G" : p.pos === "D" ? "D" : "F");
          const capNow = capForYear(year);
          const afterSignings = allPlayers({ rosters, playerMods: s.playerMods, prospects: s.prospects, contracts, retired: s.retired, ltir: s.ltir });
          const spare = afterSignings.filter((p) => p.team === FA_TEAM).sort((a, b) => valueOfPlayer(b) - valueOfPlayer(a));
          const taken = new Set<number>();
          for (const tri of teamTris) {
            if (tri === s.teamTri) continue; // you build your own roster
            const roster = afterSignings.filter((p) => p.team === tri);
            let capUsed = capUsedFor(tri, afterSignings, {}, null, s.deadCap);
            let held = roster.filter((p) => p.contract && p.contract.yearsRemaining > 0).length;
            for (const g of ["G", "D", "F"] as const) {
              let have = roster.filter((p) => grp(p) === g).length;
              while (have < DEPTH[g] && held < CONTRACT_LIMIT) {
                const open = spare.filter((p) => grp(p) === g && !taken.has(p.id));
                const cand = open.find((p) => capUsed + faAsk(p, year).capHit <= capNow) ?? [...open].sort((a, b) => faAsk(a, year).capHit - faAsk(b, year).capHit)[0];
                if (!cand) break;
                const deal = faAsk(cand, year);
                taken.add(cand.id);
                rosters[cand.id] = tri;
                contracts[cand.id] = deal;
                capUsed += deal.capHit;
                have++; held++;
              }
            }
          }

          // The salary floor (the CBA's lower limit): an AI club under it (the furthest under first) signs the best free
          // agents who'd make its NHL roster (as good as its 21st skater, better than its backup goalie), measured on
          // its real cap charge (a man sent down barely counts), and pays a short deal over the odds (up to 1.75 times
          // the going rate) if it must. So a club whose stars have aged out spends its room instead of icing kids.
          const floor = capFloorForYear(year);
          const payroll0 = allPlayers({ rosters, playerMods: s.playerMods, prospects: s.prospects, contracts, retired: s.retired, ltir: s.ltir });
          const byShort = teamTris.filter((tri) => tri !== s.teamTri).map((tri) => ({ tri, used: capUsedFor(tri, payroll0, {}, null, s.deadCap) })).sort((a, b) => a.used - b.used);
          for (const { tri } of byShort) {
            for (let n = 0; n < 12; n++) {
              const now = allPlayers({ rosters, playerMods: s.playerMods, prospects: s.prospects, contracts, retired: s.retired, ltir: s.ltir });
              const used = capUsedFor(tri, now, {}, null, s.deadCap);
              const short = floor - used;
              if (short <= 0) break;
              const roster = now.filter((p) => p.team === tri);
              const nhl = splitRoster(roster, aiAssignments(roster)).nhl;
              const sk = nhl.filter((p) => p.pos !== "G").map((p) => p.overall).sort((a, b) => b - a);
              const gs = nhl.filter((p) => p.pos === "G").map((p) => p.overall).sort((a, b) => b - a);
              const cand = now.filter((p) => p.team === FA_TEAM && (p.pos === "G" ? p.overall > (gs[1] ?? 0) : p.overall >= (sk[20] ?? 0))).sort((a, b) => b.overall - a.overall)[0];
              if (!cand) break;
              const ask = faAsk(cand, year, MAX_TERM_NEW);
              const capHit = Math.round(Math.min(ask.capHit * 1.75, Math.max(ask.capHit, short), capNow - used) / 25_000) * 25_000;
              if (capHit < ask.capHit) break; // no room for him after all
              // a swap, as on the market: the one worth least goes (a goalie for a goalie), so the organisation stays the same size
              const out = roster.filter((p) => (p.pos === "G") === (cand.pos === "G") && p.overall < cand.overall).sort((a, b) => valueOfPlayer(a) - valueOfPlayer(b))[0];
              if (!out) break;
              rosters[out.id] = FA_TEAM;
              if (out.contract) contracts[out.id] = lapsedContract(out.contract);
              const over = capHit > ask.capHit; // paid over the odds: a short deal
              const years = over ? Math.min(ask.yearsTotal, 2) : ask.yearsTotal;
              rosters[cand.id] = tri;
              contracts[cand.id] = { ...ask, capHit, yearsTotal: years, yearsRemaining: years, expiryStatus: expiryFor(cand.age ?? 27, years) };
            }
          }

          // Wash out the least valuable unsigned players beyond the pool cap.
          const poolNow = allPlayers({ rosters, playerMods: s.playerMods, prospects: s.prospects, contracts, retired: s.retired, ltir: s.ltir }).filter((p) => p.team === FA_TEAM);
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

        // the prospect pipeline's summer: development, new levels, AI signings, expired rights, players turning pro
        // AI clubs only sign prospects they have contract room for (signed juniors count against the 50)
        const held: Record<string, number> = {};
        for (const p of allPlayers({ rosters, playerMods: s.playerMods, prospects: s.prospects, contracts, retired, ltir: s.ltir })) if (p.team && p.team !== FA_TEAM && p.contract && p.contract.yearsRemaining > 0) held[p.team] = (held[p.team] ?? 0) + 1;
        for (const pr of Object.values(s.pipeline?.players ?? {})) if (pr.status === "signed") held[pr.team] = (held[pr.team] ?? 0) + 1;
        const slots = Object.fromEntries(LEAGUE.teams.map((t) => [t.tri, CONTRACT_LIMIT - (held[t.tri] ?? 0)]));
        const pipe = pipelineOffseason(s.pipeline?.players ?? {}, year, s.teamTri, slots);
        const havePro = new Set(s.prospects.map((p) => p.id));
        const joined = pipe.turnedPro.filter((p) => !havePro.has(p.id)).map((p) => prospectToPlayer(p, year));
        const assignments = { ...s.assignments };
        for (const id of s.rosterLock?.auto ?? []) delete assignments[id];
        for (const p of pipe.turnedPro) if (p.team === s.teamTri) assignments[p.id] = "AHL";
        const yours = (xs: Prospect[]) => xs.filter((p) => p.team === s.teamTri);
        const pipeMsgs: InboxMessage[] = [];
        if (yours(pipe.lapsed).length) pipeMsgs.push(msg({ id: `pros-lapsed-${year}`, kind: "league", year, title: `Rights expired on ${yours(pipe.lapsed).length} prospect${yours(pipe.lapsed).length > 1 ? "s" : ""}`, tone: "warn",
          body: `You didn’t sign ${yours(pipe.lapsed).map((p) => `${p.name} (${p.pos}, ${leagueName(p.league)})`).join(", ")} before the deadline, so the club’s rights are gone.`, links: [{ label: "Prospects", view: "prospects" }] }));
        if (yours(pipe.turnedPro).length) pipeMsgs.push(msg({ id: `pros-pro-${year}`, kind: "league", year, title: `${yours(pipe.turnedPro).length} prospect${yours(pipe.turnedPro).length > 1 ? "s" : ""} turn pro`, tone: "good",
          body: `Old enough for the minors now: ${yours(pipe.turnedPro).map((p) => `${p.name} (${p.pos}, ${p.ovr} OVR)`).join(", ")} join${yours(pipe.turnedPro).length > 1 ? "" : "s"} the organization on entry-level deals and start${yours(pipe.turnedPro).length > 1 ? "" : "s"} in the minors.`, links: [{ label: "Roster", view: "team" }] }));
        const firsts = pipe.aiSigned.filter((p) => p.draft && p.draft.round === 1).slice(0, 8);
        if (firsts.length) pipeMsgs.push(msg({ id: `pros-ai-${year}`, kind: "league", year, title: "Around the league: first-rounders sign", body: `Entry-level deals this summer: ${firsts.map((p) => `${p.name} (${p.team}, ${p.draft!.year} #${p.draft!.overall})`).join(", ")}.`, links: [{ label: "Around the league", view: "news" }] }));
        const pipeInbox = pipeMsgs.length ? [...pipeMsgs.filter((m) => !s.inbox.some((x) => x.id === m.id)), ...s.inbox].slice(0, INBOX_MAX) : s.inbox;

        const rv = s.rivalry ?? FRESH_RIVALRY;
        const rivalry = { ...rv, heat: coolOff(rv), year, regIdx: 0, series: [] };
        const career = s.career?.market?.reason === "approach" ? { ...s.career, market: null } : s.career ?? FRESH_CAREER;
        const holdouts = Object.fromEntries(Object.entries(s.holdouts ?? {}).filter(([, h]) => h.year >= year && h.kind === "rfa"));
        const demands = {};
        return { holdouts, demands, career, pipeline: { year, players: pipe.players, exception: pipe.exception }, prospects: [...s.prospects, ...joined], assignments, rosterLock: null, inbox: pipeInbox, rivalry, staff, waivers: [], talks: {}, capCheckedYear: year, capReport: { year, released: capCuts.length }, rosters, contracts, retired, draft: null, fa: null, seasonYear: year, seasonEpoch: s.seasonEpoch + 1, tradeDeadline: { year, passed: false, report: [] }, tradeOffers: [] };
      }),

      resetFranchise: () => set(() => {
        saveStorage.removeItem(SEASON_SAVE_KEY);
        return { advice: {}, rosters: {}, leagueDate: LATEST, pickOwners: { ...REAL_PICKS }, pickTop: { ...REAL_PROTECTED }, lineups: {}, tactics: {}, gamePlans: {}, assignments: {}, scouting: { year: 0, levels: {} }, playerMods: {}, prospects: [], contracts: {}, retired: [], deadCap: {}, tradeDeadline: { year: 0, passed: false, report: [] }, history: [], yearbooks: {}, tradeOffers: [], tradeBlock: [], offerClock: { year: 0, phase: "season", day: 0 }, capCheckedYear: 0, capReport: null, careers: {}, transactions: [], aiTradeClock: { year: 0, phase: "season", day: 0 }, draft: null, fa: null, seasonYear: 2026, seasonEpoch: 0, owner: freshOwner(null, 2026), inbox: [], staff: null, staffMarket: null, staffSeverance: { year: 0, amount: 0 }, waivers: [], waiverLog: [], clearedWaivers: {}, rosterLock: null, recalls: { year: 0, used: 0 }, waiverClock: { year: 0, day: 0 }, talks: {}, captaincy: null, captainChange: null, chemistry: FRESH_CHEMISTRY, training: { intensity: "normal", focus: {} }, grudges: {}, press: FRESH_PRESS, fans: { year: 0, value: 55, day: 0 }, headlines: [], breaks: {}, retiredYear: {}, hall: [], numbers: [], rivalry: FRESH_RIVALRY, aiStaff: {}, gms: {}, coachPool: [], frontOffice: { year: 0, week: 0, firings: 0, moves: [] }, storyFlags: [], news: [], newsState: { year: 0, injDay: -1, week: 0 }, newsSeen: null, pipeline: { year: 0, players: {}, exception: {} }, wjc: {}, desk: null, career: FRESH_CAREER, holdouts: {}, demands: {}, proScout: FRESH_PRO_SCOUT, scoutDesk: FRESH_SCOUT_DESK, farm: FRESH_FARM, suspensionCarry: undefined, outdoorBid: null, arcs: FRESH_ARCS, ahlCareers: {}, ahlCups: [], ltir: {}, onboarding: FRESH_ONBOARDING, combine: null, milestonesSeen: [] };
      }),
    }),
    {
      name: "nhl-gm-v1",
      storage: persistStorage<GmState>(), // the browser's database, written a moment after each change (saveStore.ts)
      // saves from before the medical staff existed: each club keeps its default trainer and
      // strength coach (once; a role you've emptied since stays empty)
      merge: (persisted, current) => {
        const p = { ...(persisted as Partial<GmState>) };
        const fill = (tri: string, st: Staff): Staff => (MEDICAL_ROLES.some((r) => !(r in st)) ? { ...Object.fromEntries(MEDICAL_ROLES.map((r) => [r, defaultStaff(tri)[r]])), ...st } : st);
        if (!p.leagueDate) { if (leagueDate() === LATEST) { delete p.pickOwners; delete p.pickTop; } p.leagueDate = leagueDate(); } // (nothing played yet: it starts with today's league, picks and all)
        if (p.pickOwners && !p.pickTop) p.pickTop = {}; // a career from before protected picks keeps its picks as they are
        if (p.teamTri && !teamByTri(p.teamTri)) p.teamTri = null; // a damaged save: pick a club again rather than crash
        if (!p.onboarding && p.teamTri) p.onboarding = { ...FRESH_ONBOARDING, hidden: true };
        if (!p.medicalStaffAdded) {
          if (p.staff && p.teamTri) p.staff = fill(p.teamTri, p.staff);
          if (p.aiStaff) p.aiStaff = Object.fromEntries(Object.entries(p.aiStaff).map(([tri, st]) => [tri, fill(tri, st)]));
          p.medicalStaffAdded = true;
        }
        return { ...current, ...p };
      },
    },
  ),
);

/** The draft class you can scout right now: the active draft's, else next summer's. */
export function draftClassYear(s: Pick<GmState, "draft" | "seasonYear">): number {
  return s.draft?.year ?? s.seasonYear + 1;
}

/** Your scouting level on a prospect for the current class. */
export function scoutLevel(s: Pick<GmState, "scouting" | "draft" | "seasonYear">, playerId: number): number {
  return s.scouting.year === draftClassYear(s) ? Math.floor((s.scouting.levels[playerId] ?? 0) + 1e-9) : 0; // (levels build up a little at a time on scouting trips)
}

/** How a team ranks prospects: you go by your scouting reports, AI teams by their own scouts. */
function boardFor(s: GmState, team: string): (p: LeaguePlayer) => number {
  if (team === s.teamTri) return (p) => perceivedValue(p, scoutReport(p, scoutLevel(s, p.id)));
  return (p) => aiPerceivedValue(p, team);
}

/** The state with this draft's protected firsts settled (lottery night does it; this is for a draft started without watching). */
const settled = (s: GmState): GmState => (s.draft && s.draft.onClock === 0 ? { ...s, ...settleProtected(s.draft, s) } : s);

function applyPick(s: GmState, d: DraftState, sel: LeaguePlayer): Partial<GmState> {
  const team = d.order[d.onClock];
  const picks = [...d.picks, { overall: d.onClock + 1, round: Math.floor(d.onClock / 32) + 1, team, playerId: sel.id, playerName: sel.name }];
  const pool = d.pool.filter((p) => p.id !== sel.id);
  const pro = prospectFromDraft(sel, team, d.year, d.onClock + 1, nationFor(sel.id, nationsTable as unknown as Record<string, string>));
  const pipeline = s.pipeline ?? { year: d.year, players: {}, exception: {} };
  // a pick from one of your trades: who it turned into (and a protected one its club kept: what's owed instead)
  const mine = followedPicks(s), pid = d.base?.length ? boardPicks(d)[d.onClock] : "", noted: Record<string, PickResult> = {};
  if (mine.has(pid) && !d.kept?.some((k) => k.id === pid)) noted[pid] = { id: sel.id, name: sel.name, pos: sel.pos, overall: d.onClock + 1, by: team };
  if (d.onClock === 0) for (const k of d.kept ?? []) if (mine.has(k.id)) noted[k.id] = { instead: k.instead };
  return { pickResults: Object.keys(noted).length ? { ...s.pickResults, ...noted } : s.pickResults, draft: { ...d, pool, picks, onClock: d.onClock + 1 }, pipeline: { ...pipeline, players: { ...pipeline.players, [sel.id]: pro } } };
}

/** Slices that compose the live player pool, with stable identity. */
export const usePlayerPool = () =>
  useGm(useShallow((s) => ({ rosters: s.rosters, playerMods: s.playerMods, prospects: s.prospects, contracts: s.contracts, retired: s.retired, ltir: s.ltir })));
