/**
 * The NHL's public API doesn't expose contracts or the salary cap, so we model
 * them: a plausible cap hit from a player's rating and age, deterministic per
 * player id (so a given player always gets the same deal). This drives the cap
 * management and, later, trade valuation. It's a model, not real contract data.
 */
import type { Contract } from "./types.ts";

export const SALARY_CAP = 95_500_000; // 2026–27 projected upper limit
export const LEAGUE_MIN = 775_000;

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

export function formatCap(dollars: number): string {
  return `$${(dollars / 1_000_000).toFixed(2)}M`;
}
