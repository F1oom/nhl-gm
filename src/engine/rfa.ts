/**
 * Restricted free agency: qualifying offers, offer sheets and salary
 * arbitration, under the rules of the CBA that starts in 2026-27.
 *
 *  - Qualifying offer: to keep an RFA's rights his club must tender a one-year
 *    offer of 110% of his old cap hit (under $1.25M), 105% ($1.25M-$1.75M) or
 *    100% (above). Not qualified, he's an unrestricted free agent.
 *  - Offer sheet: another club can sign a qualified RFA (up to six years). His
 *    club has seven days to match; if it doesn't, it gets the signing club's own
 *    draft picks, on a scale set by the deal's value. That value is the total
 *    salary divided by the lesser of the term and five years.
 *  - Arbitration: an eligible RFA can file. An arbitrator hears both sides,
 *    weighs comparable players' contracts, and awards a one- or two-year deal.
 *    Above the walk-away threshold the club may decline the award, and the
 *    player becomes an unrestricted free agent.
 *
 * The game tracks one figure per contract (the cap hit), so qualifying offers
 * are figured from it rather than from base salary.
 */
import type { LeaguePlayer } from "./roster.ts";
import type { Contract } from "./types.ts";
import { capForYear, LEAGUE_MIN } from "./contracts.ts";
import { marketAav } from "./offseason/freeagency.ts";
import { Rng } from "./sim/rng.ts";

/** Longest offer sheet (a contract with a new club, under the 2026 CBA). */
export const SHEET_MAX_YEARS = 6;
/** Days the player's club has to match an offer sheet. */
export const MATCH_DAYS = 7;

const round25 = (n: number) => Math.round(n / 25_000) * 25_000;
/** League-wide figures are indexed: published for 2026, grown with the cap after. */
const indexed = (amount2026: number, year: number) => Math.round(amount2026 * (capForYear(Math.max(2026, year)) / capForYear(2026)));

/** The qualifying offer that keeps an RFA's rights. */
export function qualifyingOffer(prevCapHit: number): number {
  const pct = prevCapHit < 1_250_000 ? 1.1 : prevCapHit < 1_750_000 ? 1.05 : 1;
  return Math.max(LEAGUE_MIN, round25(prevCapHit * pct));
}

/**
 * Whether he can file for arbitration. The CBA keys this on the age he first
 * signed and his years as a pro; in practice a player finishing an entry-level
 * deal he signed before 21 isn't eligible yet, and everyone else is.
 * `age` is his age in the coming season.
 */
export function arbEligible(prev: Contract, age: number): boolean {
  return !prev.entryLevel || age >= 24;
}

// ---- offer sheets -------------------------------------------------------

/** The value an offer sheet's compensation is figured from. */
export const compAav = (aav: number, years: number) => Math.round((aav * years) / Math.min(years, 5));

/** Compensation tiers for 2026 (top of each band). Later years grow with the cap. */
const TIERS_2026: [number, number[]][] = [
  [1_575_960, []],
  [2_387_832, [3]],
  [4_775_666, [2]],
  [7_163_498, [1, 3]],
  [9_551_332, [1, 2, 3]],
  [11_939_166, [1, 1, 2, 3]],
  [Infinity, [1, 1, 1, 1]],
];

/** A draft pick owed as compensation: the signing club's own pick in `year`, `round`. */
export interface CompPick { year: number; round: number }

/** The bands for a year, as [top of band, rounds owed]. */
export function compTiers(year: number): [number, number[]][] {
  return TIERS_2026.map(([top, r]) => [top === Infinity ? Infinity : indexed(top, year), r]);
}

/**
 * The picks a club gives up if its offer sheet isn't matched. First-rounders
 * in later years when more than one is owed (two firsts: next year's and the
 * year after; four: four straight years); the other rounds come from next year.
 */
export function compensation(aav: number, years: number, year: number): CompPick[] {
  const v = compAav(aav, years);
  const rounds = compTiers(year).find(([top]) => v <= top)![1];
  const next = year + 1; // this summer's draft is over: picks come from the next one on
  let firsts = 0;
  return rounds.map((round) => ({ year: round === 1 ? next + firsts++ : next, round }));
}

export const pickId = (tri: string, p: CompPick) => `${tri}-${p.year}-R${p.round}`;
const ROUND = ["", "first", "second", "third"];
const COUNT = ["", "one", "two", "three", "four"];
const andJoin = (xs: string[]) => (xs.length <= 1 ? xs.join("") : `${xs.slice(0, -1).join(", ")} and ${xs[xs.length - 1]}`);
/** "a 2028 first-round pick", "2028 first-, second- and third-round picks", "four first-round picks (2028, 2029, 2030, 2031)". */
export function describeComp(picks: CompPick[]): string {
  if (!picks.length) return "no compensation";
  const years = [...new Set(picks.map((p) => p.year))];
  if (years.length === 1) {
    const rs = picks.map((p) => ROUND[p.round]);
    if (rs.length === 1) return `a ${years[0]} ${rs[0]}-round pick`;
    return `${years[0]} ${andJoin([...rs.slice(0, -1).map((r) => `${r}-`), `${rs[rs.length - 1]}-round picks`])}`;
  }
  const firsts = picks.filter((p) => p.round === 1);
  const parts = [`${COUNT[firsts.length] ?? firsts.length} first-round picks (${firsts.map((p) => p.year).join(", ")})`];
  for (const p of picks) if (p.round !== 1) parts.push(`a ${p.year} ${ROUND[p.round]}-round pick`);
  return andJoin(parts);
}

/** The most a sheet can pay per year and still stay in a lower compensation band. */
function underBand(aav: number, years: number, year: number): number {
  const v = compAav(aav, years);
  const tiers = compTiers(year);
  const i = tiers.findIndex(([top]) => v <= top);
  if (i <= 0) return aav;
  const lowerTop = tiers[i - 1][0];
  // within ~6% of the line: structure the deal to land just under it
  if (v - lowerTop < lowerTop * 0.06) return Math.floor(((lowerTop * Math.min(years, 5)) / years) / 25_000) * 25_000;
  return aav;
}

export interface SheetTerms { aav: number; years: number }

/**
 * Whether an AI club comes after one of your qualified RFAs with an offer
 * sheet, and on what terms. Rare, as in the real league, but young, good
 * players on clubs short of cap room draw them.
 */
export function aiSheetFor(p: LeaguePlayer, year: number, yourRoom: number, seed: number): SheetTerms | null {
  const age = p.age ?? 25;
  if (age > 26) return null;
  const rng = new Rng(((p.id * 4099 + year * 131 + seed) >>> 0) || 1);
  let chance = p.overall >= 86 ? 0.3 : p.overall >= 82 ? 0.2 : p.overall >= 78 ? 0.1 : p.overall >= 74 ? 0.03 : 0;
  if (age <= 23) chance *= 1.3;
  const market = marketAav(p.overall, age, year);
  if (yourRoom < market) chance *= 1.6; // a club that can't easily match is a target
  if (!rng.chance(Math.min(0.5, chance))) return null;
  const years = Math.min(SHEET_MAX_YEARS, p.overall >= 82 ? 5 + rng.int(0, 1) : 3 + rng.int(0, 2));
  const aav = round25(market * (1.08 + rng.next() * 0.17));
  return { aav: underBand(aav, years, year), years };
}

/** Whether an RFA will sign your offer sheet: it has to beat what he'd get from his own club. */
export function playerSignsSheet(p: LeaguePlayer, t: SheetTerms, year: number): { ok: boolean; why?: string } {
  const age = p.age ?? 25;
  const want = marketAav(p.overall, age, year);
  // short deals for young players are fine; a long one has to pay for the years
  const need = want * (t.years >= 5 ? 1 : 0.97);
  if (t.aav < need * 0.96) return { ok: false, why: `His agent says it isn't worth leaving his club for. He'd want at least ${money(round25(need * 0.96))} a season.` };
  return { ok: true };
}

/**
 * Whether an AI club matches an offer sheet for its RFA. Clubs match most of
 * the time, unless the deal is a big overpay, it won't fit under the cap, or
 * the picks are worth more to them than the player.
 */
export function aiMatches(p: LeaguePlayer, t: SheetTerms, year: number, roomToMatch: number): { match: boolean; why: string } {
  if (roomToMatch < t.aav) return { match: false, why: "they couldn't fit the deal under the cap" };
  const age = p.age ?? 25;
  const worth = marketAav(p.overall, age, year);
  const ratio = worth / t.aav; // 1 = fair, below 1 = overpay
  let chance = ratio >= 0.92 ? 0.93 : ratio >= 0.82 ? 0.75 : ratio >= 0.72 ? 0.45 : 0.15;
  if (p.overall >= 86) chance += 0.1;
  if (age <= 22 && (p.potential ?? p.overall) >= p.overall + 4) chance += 0.08;
  if (t.years >= 6 && age >= 25) chance -= 0.1;
  const rng = new Rng(((p.id * 92821 + year * 7 + t.aav / 25_000) >>> 0) || 1);
  const match = rng.chance(Math.max(0.05, Math.min(0.97, chance)));
  return { match, why: match ? "" : ratio < 0.82 ? "they wouldn't pay that much" : "they'd rather take the picks" };
}

// ---- arbitration --------------------------------------------------------

/** Above this award a club may walk away (2026 figure, indexed after). */
export const walkAwayThreshold = (year: number) => indexed(4_950_080, year);

export interface Comparable { id: number; name: string; team: string; age: number; overall: number; capHit: number }

/** Players like him on second-or-later contracts: same position group, similar rating and age. */
export function comparables(p: LeaguePlayer, league: LeaguePlayer[], n = 5): Comparable[] {
  const grp = (x: LeaguePlayer) => (x.pos === "G" ? "G" : x.pos === "D" ? "D" : "F");
  const age = p.age ?? 25;
  return league
    .filter((x) => x.id !== p.id && grp(x) === grp(p) && x.contract && x.contract.yearsRemaining > 0 && !x.contract.entryLevel
      && Math.abs(x.overall - p.overall) <= 3 && Math.abs((x.age ?? 27) - age) <= 4 && (x.age ?? 27) <= 30)
    .map((x) => ({ x, d: Math.abs(x.overall - p.overall) * 2 + Math.abs((x.age ?? 27) - age) }))
    .sort((a, b) => a.d - b.d || b.x.contract!.capHit - a.x.contract!.capHit)
    .slice(0, n)
    .map(({ x }) => ({ id: x.id, name: x.name, team: x.team, age: x.age ?? 27, overall: x.overall, capHit: x.contract!.capHit }));
}

const median = (xs: number[]) => { const s = [...xs].sort((a, b) => a - b); const m = s.length >> 1; return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2; };

/**
 * What an arbitrator thinks he's worth: comparable contracts, blended with
 * his value on the market, a touch below open-market prices (an RFA can't
 * shop himself), and never under his qualifying offer.
 */
export function arbValue(p: LeaguePlayer, comps: Comparable[], year: number, qo: number): number {
  const market = marketAav(p.overall, p.age ?? 25, year) * 0.93;
  const v = comps.length >= 2 ? 0.55 * median(comps.map((c) => c.capHit)) * (capForYear(year) / capForYear(year - 1)) + 0.45 * market : market;
  return Math.max(qo, round25(v));
}

/** The figure his side files: well above what he expects to get. */
export function playerFiling(p: LeaguePlayer, value: number, year: number): number {
  const rng = new Rng(((p.id * 613 + year) >>> 0) || 1);
  return round25(value * (1.22 + rng.next() * 0.16));
}

/** The club's lowest permitted filing: his qualifying offer. */
export const clubFloor = (qo: number) => qo;

/**
 * The award. Arbitrators aren't bound to either filing, but tend toward the
 * middle of the two: a lowball filing pulls the award down only a little (and
 * a figure below 80% of his worth carries no weight at all).
 */
export function arbAward(p: LeaguePlayer, value: number, club: number, player: number, year: number): number {
  const rng = new Rng(((p.id * 3301 + year * 17 + club / 25_000) >>> 0) || 1);
  const credible = Math.max(club, value * 0.8);
  const mid = (credible + Math.min(player, value * 1.25)) / 2;
  const raw = (0.7 * value + 0.3 * mid) * (0.97 + rng.next() * 0.06);
  return round25(Math.min(player, Math.max(club, raw)));
}

const money = (n: number) => `$${(n / 1e6).toFixed(2)}M`;
