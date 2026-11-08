/**
 * Global GM state: your team, custom lineups, trade-driven roster changes, and
 * the offseason (player development + the draft). Everything composes into the
 * live player pool via league.ts `allPlayers`.
 */
import { create } from "zustand";
import { persist } from "zustand/middleware";
import { useShallow } from "zustand/react/shallow";
import type { Lineup } from "../engine/types.ts";
import type { LeaguePlayer } from "../engine/roster.ts";
import { allPlayers } from "./league.ts";
import { generateProspectClass } from "../engine/offseason/prospects.ts";
import { buildDraftOrder, aiSelect, type DraftPickMade } from "../engine/offseason/draft.ts";
import { devDelta } from "../engine/offseason/development.ts";
import { Rng } from "../engine/sim/rng.ts";

export interface PlayerMod { ageDelta: number; ovrDelta: number }

export interface DraftState {
  year: number;
  order: string[]; // team per overall pick (length 224)
  pool: LeaguePlayer[]; // undrafted prospects remaining
  picks: DraftPickMade[];
  onClock: number;
}

interface TradePayload { you: string; partner: string; sendPlayers: number[]; recvPlayers: number[]; sendPicks: string[]; recvPicks: string[] }

interface GmState {
  teamTri: string | null;
  lineups: Record<string, Lineup>;
  rosters: Record<number, string>; // traded players → team
  pickOwners: Record<string, string>;
  playerMods: Record<number, PlayerMod>; // offseason development
  prospects: LeaguePlayer[]; // drafted prospects that have joined teams
  draft: DraftState | null;
  seasonYear: number;
  seasonEpoch: number; // bump to force a fresh season

  setTeam: (tri: string) => void;
  setLineup: (tri: string, lineup: Lineup) => void;
  clearLineup: (tri: string) => void;
  executeTrade: (t: TradePayload) => void;
  enterOffseason: (worstFirst: string[]) => void;
  draftSelect: (playerId: number) => void;
  draftAutoTo: (myTri: string) => void;
  draftSimRest: () => void;
  startNextSeason: () => void;
  resetFranchise: () => void;
}

export const useGm = create<GmState>()(
  persist(
    (set) => ({
      teamTri: null,
      lineups: {},
      rosters: {},
      pickOwners: {},
      playerMods: {},
      prospects: [],
      draft: null,
      seasonYear: 2026,
      seasonEpoch: 0,

      setTeam: (tri) => set({ teamTri: tri }),
      setLineup: (tri, lineup) => set((s) => ({ lineups: { ...s.lineups, [tri]: lineup } })),
      clearLineup: (tri) => set((s) => { const n = { ...s.lineups }; delete n[tri]; return { lineups: n }; }),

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

      enterOffseason: (worstFirst) => set((s) => {
        // 1) develop every current player (toward potential / decline with age)
        const current = allPlayers({ rosters: s.rosters, playerMods: s.playerMods, prospects: s.prospects });
        const playerMods = { ...s.playerMods };
        for (const p of current) {
          const d = devDelta(p.overall, p.age ?? 27, p.potential ?? p.overall);
          const prev = playerMods[p.id] ?? { ageDelta: 0, ovrDelta: 0 };
          playerMods[p.id] = { ageDelta: prev.ageDelta + 1, ovrDelta: prev.ovrDelta + d };
        }
        // 2) new draft class + order
        const year = s.seasonYear + 1;
        const pool = generateProspectClass(year, 240, year);
        const order = buildDraftOrder(worstFirst, new Rng(year * 101 + 7), 7);
        return { playerMods, draft: { year, order, pool, picks: [], onClock: 0 } };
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

      startNextSeason: () => set((s) => ({
        draft: null,
        seasonYear: s.draft?.year ?? s.seasonYear + 1,
        seasonEpoch: s.seasonEpoch + 1,
      })),

      resetFranchise: () => set({ rosters: {}, pickOwners: {}, lineups: {}, playerMods: {}, prospects: [], draft: null, seasonYear: 2026, seasonEpoch: 0 }),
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
  useGm(useShallow((s) => ({ rosters: s.rosters, playerMods: s.playerMods, prospects: s.prospects })));
