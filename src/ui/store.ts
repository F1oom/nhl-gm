/**
 * Global GM state: your team, custom lineups, trade-driven roster changes, and
 * the offseason (player development + the draft). Everything composes into the
 * live player pool via league.ts `allPlayers`.
 */
import { create } from "zustand";
import { persist } from "zustand/middleware";
import { useShallow } from "zustand/react/shallow";
import type { Lineup, Contract } from "../engine/types.ts";
import type { Tactics } from "../engine/tactics.ts";
import type { LeaguePlayer } from "../engine/roster.ts";
import { allPlayers, rosterOf } from "./league.ts";
import { generateProspectClass } from "../engine/offseason/prospects.ts";
import { buildDraftOrder, aiSelect, type DraftPickMade } from "../engine/offseason/draft.ts";
import { devDelta, retires } from "../engine/offseason/development.ts";
import { faAsk, aiResign, aiSignMarket, overflowRetirees, lapsedContract, extensionContract, FA_TEAM, type MarketTeam } from "../engine/offseason/freeagency.ts";
import { valueOfPlayer, generatePicks } from "../engine/trades.ts";
import { generateDeadlineTrades, type DeadlineDeal } from "../engine/season/deadline.ts";
import type { SeasonAwards } from "../engine/season/awards.ts";
import type { TeamRecord } from "../engine/season/types.ts";
import { SALARY_CAP, buyoutTerms } from "../engine/contracts.ts";

/** A dead-money charge carried by a team after buying out a contract. */
export interface DeadCapCharge { id: number; name: string; annual: number; years: number }

/** Total dead cap a team currently carries from buyouts. */
export function deadCapTotal(charges?: DeadCapCharge[]): number {
  return (charges ?? []).reduce((sum, c) => sum + (c.years > 0 ? c.annual : 0), 0);
}

/** Active-roster size each team trims to when free agency opens. */
const ROSTER_LIMIT = 23;
/** Cap on the unsigned free-agent pool; the least valuable beyond it wash out. */
const FA_POOL_CAP = 140;
import { Rng } from "../engine/sim/rng.ts";

export interface PlayerMod { ageDelta: number; ovrDelta: number }

export interface DraftState {
  year: number;
  order: string[]; // team per overall pick (length 224)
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

interface TradePayload { you: string; partner: string; sendPlayers: number[]; recvPlayers: number[]; sendPicks: string[]; recvPicks: string[] }

interface GmState {
  teamTri: string | null;
  lineups: Record<string, Lineup>;
  tactics: Record<string, Tactics>; // coaching settings (teams without one use the defaults)
  rosters: Record<number, string>; // traded / free-agent players → team
  pickOwners: Record<string, string>;
  playerMods: Record<number, PlayerMod>; // offseason development
  prospects: LeaguePlayer[]; // drafted prospects that have joined teams
  contracts: Record<number, Contract>; // re-signings & free-agent deals
  retired: number[]; // players who have retired — out of the league
  deadCap: Record<string, DeadCapCharge[]>; // buyout dead money, per team
  tradeDeadline: TradeDeadlineState;
  history: SeasonRecord[]; // champions and award winners, season by season
  draft: DraftState | null;
  fa: FaState | null;
  seasonYear: number;
  seasonEpoch: number; // bump to force a fresh season

  setTeam: (tri: string) => void;
  setLineup: (tri: string, lineup: Lineup) => void;
  clearLineup: (tri: string) => void;
  setTactics: (tri: string, tactics: Tactics) => void;
  executeTrade: (t: TradePayload) => void;
  runTradeDeadline: (records: Record<string, TeamRecord>) => void;
  recordSeason: (record: SeasonRecord) => void;
  enterOffseason: (worstFirst: string[]) => void;
  draftSelect: (playerId: number) => void;
  draftAutoTo: (myTri: string) => void;
  draftSimRest: () => void;
  openFreeAgency: () => void;
  signFreeAgent: (playerId: number) => void;
  resignPlayer: (playerId: number) => void;
  releasePlayer: (playerId: number) => void;
  buyoutPlayer: (playerId: number) => void;
  extendPlayer: (playerId: number, years: number) => void;
  startNextSeason: () => void;
  resetFranchise: () => void;
}

export const useGm = create<GmState>()(
  persist(
    (set) => ({
      teamTri: null,
      lineups: {},
      tactics: {},
      rosters: {},
      pickOwners: {},
      playerMods: {},
      prospects: [],
      contracts: {},
      retired: [],
      deadCap: {},
      tradeDeadline: { year: 0, passed: false, report: [] },
      history: [],
      draft: null,
      fa: null,
      seasonYear: 2026,
      seasonEpoch: 0,

      setTeam: (tri) => set({ teamTri: tri }),
      setLineup: (tri, lineup) => set((s) => ({ lineups: { ...s.lineups, [tri]: lineup } })),
      clearLineup: (tri) => set((s) => { const n = { ...s.lineups }; delete n[tri]; return { lineups: n }; }),
      setTactics: (tri, tactics) => set((s) => ({ tactics: { ...s.tactics, [tri]: tactics } })),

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

      enterOffseason: (worstFirst) => set((s) => {
        const year = s.seasonYear + 1;
        const current = allPlayers({ rosters: s.rosters, playerMods: s.playerMods, prospects: s.prospects, contracts: s.contracts, retired: s.retired });
        const playerMods = { ...s.playerMods };
        const contracts = { ...s.contracts };
        const rosters = { ...s.rosters };
        const retired = [...s.retired];
        const yourExpiring: number[] = [];
        const rng = new Rng(year * 7013 + 29);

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

        for (const p of current) {
          // 1) develop every player (climb toward potential / decline with age)
          const d = devDelta(p.overall, p.age ?? 27, p.potential ?? p.overall);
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
        const order = buildDraftOrder(worstFirst, new Rng(year * 101 + 7), 7);
        return {
          playerMods, contracts, rosters, retired, deadCap,
          tradeDeadline: { ...s.tradeDeadline, passed: false }, // trade window reopens for the offseason
          draft: { year, order, pool, picks: [], onClock: 0 },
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
          const sel = aiSelect(d.pool);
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
          const sel = aiSelect(d.pool);
          st = applyPick(cur, d, sel);
          cur = { ...cur, ...st } as GmState;
          d = cur.draft!;
        }
        return st;
      }),

      openFreeAgency: () => set((s) => {
        if (!s.fa || s.fa.trimmed) return {};
        // Training-camp cuts: every team keeps its 23 most valuable players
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
          for (const p of rest) { if (keep.size >= ROSTER_LIMIT) break; keep.add(p.id); }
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

      extendPlayer: (playerId, years) => set((s) => {
        if (!s.teamTri) return {};
        const pool = { rosters: s.rosters, playerMods: s.playerMods, prospects: s.prospects, contracts: s.contracts, retired: s.retired };
        const p = allPlayers(pool).find((x) => x.id === playerId);
        if (!p || p.team !== s.teamTri || !p.contract) return {};
        const deal = extensionContract(p, years);
        const capOthers = rosterOf(s.teamTri, pool).reduce((sum, x) => sum + (x.id === playerId ? 0 : (x.contract?.capHit ?? 0)), 0) + deadCapTotal(s.deadCap[s.teamTri]);
        if (capOthers + deal.capHit > SALARY_CAP) return {}; // can't fit it — UI blocks this too
        return { contracts: { ...s.contracts, [playerId]: deal } };
      }),

      signFreeAgent: (playerId) => set((s) => {
        if (!s.teamTri || !s.fa) return {};
        const pool = { rosters: s.rosters, playerMods: s.playerMods, prospects: s.prospects, contracts: s.contracts, retired: s.retired };
        const p = allPlayers(pool).find((x) => x.id === playerId);
        if (!p || p.team !== FA_TEAM) return {};
        const deal = faAsk(p, s.fa.year);
        const capUsed = rosterOf(s.teamTri, pool).reduce((sum, x) => sum + (x.contract?.capHit ?? 0), 0) + deadCapTotal(s.deadCap[s.teamTri]);
        if (capUsed + deal.capHit > SALARY_CAP) return {}; // can't fit it — UI blocks this too
        return {
          rosters: { ...s.rosters, [playerId]: s.teamTri },
          contracts: { ...s.contracts, [playerId]: deal },
          fa: { ...s.fa, signed: [...s.fa.signed, playerId] },
        };
      }),

      resignPlayer: (playerId) => set((s) => {
        if (!s.teamTri || !s.fa) return {};
        const pool = { rosters: s.rosters, playerMods: s.playerMods, prospects: s.prospects, contracts: s.contracts, retired: s.retired };
        const p = allPlayers(pool).find((x) => x.id === playerId);
        if (!p) return {};
        const deal = faAsk(p, s.fa.year);
        const capUsed = rosterOf(s.teamTri, pool).reduce((sum, x) => sum + (x.contract?.capHit ?? 0), 0) + deadCapTotal(s.deadCap[s.teamTri]);
        if (capUsed + deal.capHit > SALARY_CAP) return {};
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
          const teams: MarketTeam[] = teamTris.map((tri) => {
            const roster = everyone.filter((p) => p.team === tri);
            return {
              tri,
              capUsed: roster.reduce((sum, p) => sum + (p.contract?.capHit ?? 0), 0),
              players: roster.map((p) => ({ id: p.id, value: valueOfPlayer(p), capHit: p.contract?.capHit ?? 0, isGoalie: p.pos === "G" })),
            };
          });
          const freeAgents = everyone.filter((p) => p.team === FA_TEAM);
          const { signings, released } = aiSignMarket(freeAgents, teams, year, new Rng(year * 3301 + 11));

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

        return { rosters, contracts, retired, draft: null, fa: null, seasonYear: year, seasonEpoch: s.seasonEpoch + 1, tradeDeadline: { year, passed: false, report: [] } };
      }),

      resetFranchise: () => set({ rosters: {}, pickOwners: {}, lineups: {}, tactics: {}, playerMods: {}, prospects: [], contracts: {}, retired: [], deadCap: {}, tradeDeadline: { year: 0, passed: false, report: [] }, history: [], draft: null, fa: null, seasonYear: 2026, seasonEpoch: 0 }),
    }),
    { name: "nhl-gm-v1" },
  ),
);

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
