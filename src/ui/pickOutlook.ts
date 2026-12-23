/**
 * Where each club is likely to draft, so a pick is priced by whose it is: this year's results against
 * how strong the roster is (the same projection the preview uses), or the real order once it's draft day.
 * Early on nobody knows how a club will finish, so every guess leans toward the middle of the round.
 */
import type { GmState } from "./store.ts";
import type { TeamRecord } from "../engine/season/types.ts";
import type { Season } from "../engine/season/season.ts";
import { allPlayers, LEAGUE } from "./league.ts";
import { splitRoster, aiAssignments, fullStrength } from "../engine/minors.ts";
import { projectPoints, powerScore, ord } from "../engine/rankings.ts";
import { pickValue } from "../engine/trades.ts";
import type { LeaguePlayer } from "../engine/roster.ts";

type Gm = Pick<GmState, "rosters" | "playerMods" | "prospects" | "contracts" | "retired" | "ltir" | "assignments" | "teamTri" | "draft" | "fa">;
const MID = (LEAGUE.teams.length + 1) / 2;
/** How far to trust the projection before a game's been played, and after how many games to trust it fully. */
const TRUST = 0.6, SURE_BY = 60;

let last: { key: unknown[]; slots: Map<string, number> } | null = null;

/** Each club's likely place in a round of the draft whose picks are on the market (1 is first). `records`: this season's, while it's on. */
export function pickSlots(s: Gm, records?: Record<string, TeamRecord>): Map<string, number> {
  const d = s.draft && s.draft.onClock < s.draft.order.length ? s.draft : null;
  if (d?.base) {
    const first = d.lottery && d.lotteryRevealed ? [...d.lottery.order, ...d.base.slice(d.lottery.order.length)] : d.base; // (nothing given away before lottery night)
    return new Map(first.map((tri, i) => [tri, i + 1]));
  }
  const recs = s.draft || s.fa ? undefined : records;
  const played = recs ? Object.values(recs).reduce((n, r) => n + r.gp, 0) : 0;
  const key = [s.rosters, s.playerMods, s.prospects, s.contracts, s.retired, s.assignments, s.teamTri, played];
  if (last && last.key.every((k, i) => k === key[i])) return last.slots;
  const by = new Map<string, LeaguePlayer[]>();
  for (const p of allPlayers(s)) (by.get(p.team) ?? by.set(p.team, []).get(p.team)!).push(p);
  const score = new Map(LEAGUE.teams.map(({ tri }) => {
    const roster = fullStrength(by.get(tri) ?? []), r = recs?.[tri];
    const proj = projectPoints(splitRoster(roster, tri === s.teamTri ? s.assignments : aiAssignments(roster)).nhl);
    return [tri, powerScore({ proj, gp: r?.gp ?? 0, pts: r?.pts ?? 0, gf: 0, ga: 0, last10Pct: null })];
  }));
  const trust = TRUST + (1 - TRUST) * Math.min(1, played / LEAGUE.teams.length / SURE_BY);
  const slots = new Map([...score].sort((a, b) => a[1] - b[1]).map(([tri], i) => [tri, MID + (i + 1 - MID) * trust]));
  last = { key, slots };
  return slots;
}

/** The records that say where a club will finish: this season's, until it's over with. */
export const recordsNow = (gm: Pick<GmState, "seasonYear" | "draft" | "fa">, season: Season | null) => (season && season.year === gm.seasonYear && !gm.draft && !gm.fa ? season.records : undefined);

/** What a pick is worth right now, by its id ("EDM-2027-R1"); `next` is the next draft's year (store.tradablePickYear). */
export function pickWorthNow(gm: GmState, season: Season | null, next: number): (id: string) => number {
  const slots = pickSlots(gm, recordsNow(gm, season));
  return (id) => { const [tri, year, r] = id.split("-"); return pickValue(Number(r.slice(1)), slots.get(tri), Number(year) - next); };
}

type Draft = NonNullable<GmState["draft"]>;
/** The pick behind each spot on the draft board ("EDM-2027-R1"), traded or not. */
const boardPicks = (d: Draft): string[] => {
  const base = d.base ?? [], first = d.lottery ? [...d.lottery.order, ...base.slice(d.lottery.order.length)] : base;
  return d.order.map((_, i) => `${(i < base.length ? first : base)[i % base.length]}-${d.year}-R${Math.floor(i / base.length) + 1}`);
};
/** The picks already used at this summer's draft: there's nothing left to trade. */
export const usedPicks = (d: Draft | null | undefined): Set<string> => new Set(d?.base?.length ? boardPicks(d).slice(0, d.onClock) : []);
/** The draft board after a trade: each pick still to come belongs to whoever owns it now. */
export function boardAfter(d: Draft | null, owners: Record<string, string>): Draft | null {
  if (!d?.base?.length || d.onClock >= d.order.length) return d;
  const ids = boardPicks(d);
  const order = d.order.map((tri, i) => (i < d.onClock ? tri : owners[ids[i]] ?? ids[i].split("-")[0]));
  return order.every((tri, i) => tri === d.order[i]) ? d : { ...d, order };
}

/** Where a first-rounder is likely to fall: "about 27th", or "6th" once the order's set. */
export function slotText(gm: GmState, season: Season | null, tri: string): string {
  const slot = pickSlots(gm, recordsNow(gm, season)).get(tri);
  if (slot == null) return "";
  return gm.draft?.base && gm.draft.lotteryRevealed && gm.draft.onClock < gm.draft.order.length ? ord(slot) : `about ${ord(Math.round(slot))}`;
}
