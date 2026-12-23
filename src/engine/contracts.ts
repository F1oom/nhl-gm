/**
 * The NHL's public API doesn't expose contracts or the salary cap, so we model
 * them: a plausible cap hit from a player's rating and age, deterministic per
 * player id (so a given player always gets the same deal). This drives the cap
 * management and, later, trade valuation. It's a model, not real contract data.
 */
import type { Contract } from "./types.ts";

export const LEAGUE_MIN = 775_000;

/**
 * Salary cap upper limit by season (keyed by the year it starts: 2026 = 2026–27).
 * 2025–2027 are the NHL's announced figures; later years project growth of
 * roughly 3–6% a year, deterministic per year.
 */
const CAP_BY_YEAR: Record<number, number> = { 2025: 95_500_000, 2026: 104_000_000, 2027: 113_500_000 };
const LAST_KNOWN = 2027;
/** The lower limit (the salary floor) every club must spend at least: the NHL's announced figures, about 74% of the cap. */
const FLOOR_BY_YEAR: Record<number, number> = { 2025: 70_600_000, 2026: 76_900_000, 2027: 83_900_000 };

/** Salary cap lower limit for a season: announced through 2027-28, then the same share of the cap. */
export function capFloorForYear(year: number): number {
  if (FLOOR_BY_YEAR[year]) return FLOOR_BY_YEAR[year];
  if (year < 2025) return FLOOR_BY_YEAR[2025];
  return Math.round((capForYear(year) * (FLOOR_BY_YEAR[LAST_KNOWN] / CAP_BY_YEAR[LAST_KNOWN])) / 100_000) * 100_000;
}

export function capForYear(year: number): number {
  if (CAP_BY_YEAR[year]) return CAP_BY_YEAR[year];
  if (year < 2025) return CAP_BY_YEAR[2025];
  let cap = CAP_BY_YEAR[LAST_KNOWN];
  for (let y = LAST_KNOWN + 1; y <= year; y++) {
    const r = (Math.imul(y ^ 0x2545f491, 2654435761) >>> 0) / 2 ** 32;
    cap = Math.round((cap * (1.03 + r * 0.03)) / 500_000) * 500_000;
  }
  return cap;
}

/** New contracts scale with the cap: market prices were set against the 2025–26 cap. */
export function salaryScale(year: number): number {
  return capForYear(year) / CAP_BY_YEAR[2025];
}

export function generateContract(id: number, overall: number, age: number): Contract {
  // Average annual value from overall (a rough market curve).
  let aav: number;
  if (overall >= 93) aav = 12_500_000 + (overall - 93) * 600_000;
  else if (overall >= 88) aav = 8_500_000 + (overall - 88) * 800_000;
  else if (overall >= 82) aav = 4_500_000 + (overall - 82) * 650_000;
  else if (overall >= 76) aav = 2_000_000 + (overall - 76) * 420_000;
  else if (overall >= 70) aav = 1_000_000 + (overall - 70) * 165_000;
  else aav = LEAGUE_MIN;

  const entryLevel = age <= 23 && overall < 82;
  if (entryLevel) aav = Math.min(aav, 950_000);

  // Deterministic term 1–7 years from the id.
  const r = (Math.imul(id ^ 0x5bd1e995, 2654435761) >>> 0) / 2 ** 32;
  const yearsTotal = entryLevel ? (age <= 21 ? 3 : 2) : 1 + Math.floor(r * 7);
  const expiryStatus: Contract["expiryStatus"] = age >= 27 ? "UFA" : "RFA";
  const clause: Contract["clause"] = overall >= 90 ? "NMC" : overall >= 85 ? "NTC" : "none";

  return {
    capHit: Math.round(aav / 25_000) * 25_000,
    yearsTotal,
    yearsRemaining: yearsTotal,
    clause,
    entryLevel,
    expiryStatus,
  };
}

/** The season the real-world rosters and contracts were pulled for. */
export const DATA_SEASON = 2026;
/**
 * Opening-season allowance: real clubs are cap-compliant, but this model leaves
 * out some cap rules (LTIR relief pools, bonus cushions), so a real roster can
 * read a little over. In the data season, overages up to this much are allowed.
 */
export const OPENING_GRACE = 1_500_000;

/** Seasons he's signed for, this one and any extension he's already agreed to. */
export const yearsSigned = (c: { yearsRemaining: number; extension?: { years: number } } | undefined): number => (c ? c.yearsRemaining + (c.extension?.years ?? 0) : 0);

/** His term for a table or a card: "1 yr, then 8 at $6.6M" when he's signed an extension (beta review B-55). */
export function termText(c: { yearsRemaining: number; extension?: { years: number; capHit: number } } | undefined, unit = "yr"): string {
  if (!c) return "-";
  return c.extension ? `${c.yearsRemaining} ${unit}, then ${c.extension.years} at ${formatCap(c.extension.capHit)}` : `${c.yearsRemaining} ${unit}`;
}
export function formatCap(dollars: number): string {
  return `$${(dollars / 1_000_000).toFixed(2)}M`;
}

export interface BuyoutTerms {
  annualCapHit: number; // dead-money charge per year
  years: number; // number of years the dead money is carried
  totalCost: number; // total dead money paid out
}

/**
 * The cost of buying out a contract. Following the NHL's model: a team owes a
 * fraction of the remaining salary (two-thirds at 26+, a third when younger),
 * spread as dead cap over twice the remaining term. You shed most of the cap
 * hit now and carry a smaller charge for longer — relief at a price.
 */
export function buyoutTerms(capHit: number, yearsRemaining: number, age: number): BuyoutTerms {
  const years = Math.max(1, yearsRemaining * 2);
  const fraction = age >= 26 ? 2 / 3 : 1 / 3;
  const owed = capHit * yearsRemaining * fraction;
  const annualCapHit = Math.max(0, Math.round(owed / years / 25_000) * 25_000);
  return { annualCapHit, years, totalCost: annualCapHit * years };
}
