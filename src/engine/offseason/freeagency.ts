/**
 * Free agency.
 *
 * When a contract expires, the player hits the open market (UFA) or is retained
 * by their team (RFA / a re-signing). We model what a free agent commands — an
 * average annual value and term off their rating and age — deterministically
 * per player per offseason, so the price the UI quotes is the price you pay.
 * AI teams re-sign their own stars and shop the open market to fill out a roster
 * under the cap, the same way a real GM works July 1.
 */
import type { LeaguePlayer } from "../roster.ts";
import type { Contract } from "../types.ts";
import { LEAGUE_MIN, salaryScale } from "../contracts.ts";
import { valueOfPlayer } from "../trades.ts";
import { Rng } from "../sim/rng.ts";

/** Sentinel team code for an unsigned free agent. */
export const FA_TEAM = "FA";

/** A contract whose term has run out — the player is now a free agent. */
export function lapsedContract(c: Contract): Contract {
  return { ...c, capHit: 0, yearsTotal: 0, yearsRemaining: 0, extension: undefined };
}

export function isExpired(c: Contract | undefined): boolean {
  return !!c && c.yearsRemaining <= 0;
}

/** Average annual value a player commands on the open market (in `year`'s dollars, if given). */
export function marketAav(overall: number, age: number, year?: number): number {
  let aav: number;
  if (overall >= 93) aav = 13_000_000 + (overall - 93) * 650_000;
  else if (overall >= 88) aav = 9_000_000 + (overall - 88) * 850_000;
  else if (overall >= 82) aav = 4_800_000 + (overall - 82) * 720_000;
  else if (overall >= 76) aav = 2_200_000 + (overall - 76) * 450_000;
  else if (overall >= 70) aav = 1_100_000 + (overall - 70) * 190_000;
  else aav = LEAGUE_MIN;

  // Older free agents take a discount; the open market pays for the future.
  if (age >= 35) aav *= 0.78;
  else if (age >= 33) aav *= 0.88;
  else if (age >= 31) aav *= 0.95;
  if (year != null) aav *= salaryScale(year); // salaries rise with the cap

  return Math.max(LEAGUE_MIN, Math.round(aav / 25_000) * 25_000);
}

/** Longest contract a player can sign with his own club, and with a new one (2026 CBA). */
export const MAX_TERM_OWN = 7;
export const MAX_TERM_NEW = 6;

/** A new deal's status when it runs out: unrestricted if he's 27 by then, else restricted. */
export const expiryFor = (age: number, years: number): Contract["expiryStatus"] => (age + years >= 27 ? "UFA" : "RFA");

/** Term (years) a free agent wants — stars and young players get long deals. */
export function marketYears(overall: number, age: number, rng: Rng): number {
  if (age >= 35) return 1;
  if (age >= 33) return 1 + rng.int(0, 1);
  if (age >= 31) return 2 + rng.int(0, 1);
  if (overall >= 88) return Math.min(MAX_TERM_OWN, 6 + rng.int(0, 2));
  if (overall >= 82) return 4 + rng.int(0, 3);
  if (overall >= 75) return 2 + rng.int(0, 3);
  return 1 + rng.int(0, 2);
}

export function clauseFor(overall: number): Contract["clause"] {
  return overall >= 90 ? "NMC" : overall >= 85 ? "NTC" : "none";
}

/** The contract a free agent will sign — deterministic per player per year. `maxYears`: MAX_TERM_NEW for a new club. */
export function faAsk(p: LeaguePlayer, year: number, maxYears = MAX_TERM_OWN): Contract {
  const rng = new Rng(((p.id * 131 + year * 1_000_003) >>> 0) || 1);
  const age = p.age ?? 27;
  const aav = marketAav(p.overall, age, year);
  const years = Math.min(maxYears, marketYears(p.overall, age, rng));
  return {
    capHit: aav,
    yearsTotal: years,
    yearsRemaining: years,
    clause: clauseFor(p.overall),
    entryLevel: false,
    expiryStatus: expiryFor(age, years),
  };
}

/**
 * What an unsigned free agent takes once the season is under way: a one-year deal for the rest of
 * it, at about three-quarters of his summer price (and the less of the season left, the cheaper),
 * never under the league minimum.
 */
export function inSeasonAsk(p: LeaguePlayer, year: number, seasonLeft = 1): Contract {
  const base = faAsk(p, year, 1);
  const aav = Math.max(Math.round((LEAGUE_MIN * salaryScale(year)) / 25_000) * 25_000, Math.round((base.capHit * 0.75 * (0.4 + 0.6 * Math.max(0, Math.min(1, seasonLeft)))) / 25_000) * 25_000);
  return { ...base, capHit: aav, yearsTotal: 1, yearsRemaining: 1, clause: "none", expiryStatus: expiryFor(p.age ?? 27, 1) };
}

/** The longest extension a player will sign, by age — veterans want shorter deals. */
export function maxExtensionYears(age: number): number {
  return age >= 34 ? 3 : age >= 31 ? 5 : MAX_TERM_OWN;
}

/**
 * The contract a player signs when extended early. Roughly his open-market
 * value, with a small per-year discount on long deals (the player trades a bit
 * of money for security), so locking up a core player a touch below market is
 * the reward for doing it before he reaches free agency.
 */
export function extensionContract(p: LeaguePlayer, years: number, year?: number): Contract {
  const age = p.age ?? 27;
  const yrs = Math.max(1, Math.min(maxExtensionYears(age), Math.round(years)));
  const base = marketAav(p.overall, age, year);
  const termAdj = 1 - Math.max(0, yrs - 4) * 0.015; // up to ~6% off on an 8-year deal
  const aav = Math.max(LEAGUE_MIN, Math.round((base * termAdj) / 25_000) * 25_000);
  return {
    capHit: aav,
    yearsTotal: yrs,
    yearsRemaining: yrs,
    clause: clauseFor(p.overall),
    entryLevel: false,
    expiryStatus: expiryFor(age, yrs),
  };
}

/** Whether an AI team re-signs its own expiring player rather than let them walk. */
export function aiResign(overall: number, age: number, rng: Rng): boolean {
  let p = overall >= 85 ? 0.96 : overall >= 80 ? 0.86 : overall >= 75 ? 0.66 : overall >= 70 ? 0.46 : 0.22;
  if (age >= 35) p -= 0.3;
  else if (age >= 33) p -= 0.15;
  return rng.chance(Math.max(0.04, p));
}

export interface MarketSigning {
  playerId: number;
  team: string;
  contract: Contract;
}

export interface RosterEntry { id: number; value: number; capHit: number; isGoalie: boolean }
export interface MarketTeam { tri: string; capUsed: number; players: RosterEntry[] }

export interface MarketMoves {
  signings: MarketSigning[]; // UFAs who signed with an AI team
  released: number[]; // the weaker players those teams bumped to the market
}

/**
 * AI free agency, modeled as upgrades rather than empty-slot filling: a team
 * signs a free agent who is better than its weakest player and bumps that
 * player to the market, as long as the swap fits under the cap. The best
 * available go first, so stars don't linger — the market feels alive while
 * every roster stays the same size.
 */
export function aiSignMarket(
  pool: LeaguePlayer[],
  teams: MarketTeam[],
  year: number,
  rng: Rng,
  maxSignings = 60,
  cap = Infinity,
): MarketMoves {
  const signings: MarketSigning[] = [];
  const released: number[] = [];
  const available = pool.map((p) => ({ p, v: valueOfPlayer(p) })).sort((a, b) => b.v - a.v);

  for (const { p, v } of available) {
    if (signings.length >= maxSignings) break;
    const ask = faAsk(p, year, MAX_TERM_NEW);

    // The team that gains the most by swapping its weakest player for this one.
    // Never bump a goalie (teams must keep their netminders), so weigh the worst
    // skater — unless the incoming player is a goalie, which bumps the worst anyway.
    let best: { team: MarketTeam; idx: number; gain: number } | null = null;
    for (const team of teams) {
      if (!team.players.length) continue;
      let wi = -1;
      for (let i = 0; i < team.players.length; i++) {
        if (!p.pos && team.players[i].isGoalie) continue; // guard (p.pos always set in practice)
        if (team.players[i].isGoalie && p.pos !== "G") continue; // protect netminders
        if (wi < 0 || team.players[i].value < team.players[wi].value) wi = i;
      }
      if (wi < 0) continue;
      const worst = team.players[wi];
      // a goalie who'd be the new starter is weighed against the current starter: a club with weak
      // goaltending goes after one, even if he costs them a decent skater
      const starter = p.pos === "G" ? Math.max(0, ...team.players.filter((x) => x.isGoalie).map((x) => x.value)) : 0;
      const starterGain = p.pos === "G" && v > starter ? (v - starter) * 1.6 : 0;
      if (worst.value >= v && !starterGain) continue; // not an upgrade
      if (team.capUsed - worst.capHit + ask.capHit > cap) continue; // won't fit
      const gain = Math.max(v - worst.value, starterGain);
      if (!best || gain > best.gain) best = { team, idx: wi, gain };
    }
    if (!best) continue;
    if (!rng.chance(0.6)) continue; // not every coveted UFA signs right away

    const { team, idx } = best;
    const worst = team.players[idx];
    signings.push({ playerId: p.id, team: team.tri, contract: ask });
    released.push(worst.id);
    team.capUsed = team.capUsed - worst.capHit + ask.capHit;
    team.players.splice(idx, 1);
    team.players.push({ id: p.id, value: v, capHit: ask.capHit, isGoalie: p.pos === "G" });
  }
  return { signings, released };
}

/**
 * Keep the unsigned pool from growing without bound: players who can't catch on
 * wash out of the league. Returns the ids of the least valuable free agents
 * beyond the cap, so league size stays in steady state as draft classes arrive.
 */
export function overflowRetirees(pool: LeaguePlayer[], cap: number): number[] {
  if (pool.length <= cap) return [];
  return [...pool]
    .sort((a, b) => valueOfPlayer(a) - valueOfPlayer(b))
    .slice(0, pool.length - cap)
    .map((p) => p.id);
}
