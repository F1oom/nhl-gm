/**
 * Generates a fictional draft class. Real draft-eligible prospects aren't in
 * the NHL API, so we invent them: 18-year-olds with a current rating and a
 * (higher) potential ceiling, spread across a realistic talent curve — a few
 * blue-chippers, a long tail of projects. Potential drives their draft value;
 * development (see development.ts) is how they grow into it over seasons.
 */
import type { LeaguePlayer } from "../roster.ts";
import type { Position, SkaterAttributes, GoalieAttributes } from "../types.ts";
import { generateContract } from "../contracts.ts";
import { Rng } from "../sim/rng.ts";
import { hashNation, nameFor } from "../nations.ts";
import leagueData from "../../data/generated/league.json";

const FIRST = ["Liam", "Noah", "Ethan", "Lucas", "Mason", "Owen", "Nathan", "Carter", "Jack", "Cole", "Ryan", "Dylan", "Tyler", "Brady", "Hunter", "Connor", "Logan", "Nolan", "Easton", "Aiden", "Felix", "Anton", "Viktor", "Elias", "Lukas", "Matteo", "Nikita", "Pavel", "Dmitri", "Jesper", "Oliver", "Emil", "Rasmus", "Leo", "Henrik", "Adam", "Samuel", "Gabriel", "Zachary", "Beckett"];
const LAST = ["Anderson", "Boucher", "Chara", "Dubois", "Eriksson", "Forsberg", "Gauthier", "Hughes", "Ivanov", "Johansson", "Kowalski", "Larsson", "MacGregor", "Novak", "Okafor", "Petrov", "Quinn", "Ricci", "Soderberg", "Tremblay", "Virtanen", "Walsh", "Yakovlev", "Zima", "Beaulieu", "Carlsson", "Делов", "Fiala", "Gallagher", "Holm", "Ingram", "Jokinen", "Kallio", "Lindgren", "Markov", "Nystrom", "Olofsson", "Paquette", "Reinhart", "Suzuki"].filter((n) => /^[A-Za-z]/.test(n));

function pickPos(rng: Rng): Position {
  const r = rng.next();
  if (r < 0.25) return "C";
  if (r < 0.43) return "LW";
  if (r < 0.61) return "RW";
  if (r < 0.91) return "D";
  return "G";
}

/** Current rating by draft-rank tier (best prospects first). */
function tierOverall(i: number, rng: Rng): number {
  const j = (x: number) => Math.round(x + (rng.next() - 0.5) * 6);
  if (i < 3) return j(72);
  if (i < 10) return j(67);
  if (i < 32) return j(62);
  if (i < 96) return j(57);
  return j(51);
}

function potentialFor(overall: number, i: number, rng: Rng): number {
  // Higher picks carry more upside; every class has a few boom/bust projects, and a few late steals.
  const baseGap = i < 10 ? 20 : i < 32 ? 15 : i < 96 ? 11 : 7;
  let gap = Math.round(baseGap * (0.5 + rng.next()));
  // the steals: now and then a later pick turns out to have a star's ceiling
  if (rng.chance(i < 96 ? 0.07 : 0.03)) gap += 8 + rng.int(0, 6);
  let pot = Math.min(i < 5 ? 98 : 95, overall + gap); // a generational talent can project above 95
  // star ceilings: as in the real league, about eight players a draft become stars (90+): most of the
  // top three, a good share of the rest of the top ten, a few later first-rounders and the odd late steal.
  // Without them the league would run out of stars as today's retire.
  if (rng.chance(STAR_CHANCE(i))) pot = Math.max(pot, 90 + rng.int(0, i < 5 ? 8 : 5));
  return pot;
}
const STAR_CHANCE = (i: number) => (i < 3 ? 0.45 : i < 10 ? 0.18 : i < 32 ? 0.04 : i < 96 ? 0.01 : 0.003);

function clampAttr(x: number) { return Math.max(30, Math.min(99, Math.round(x))); }

/**
 * How a real NHL player's attributes sit against his overall, by position:
 * [mean of attribute − overall, spread]. Measured on the real players in the
 * opening-night lineups (each club's top 12 forwards, 6 defencemen and 2
 * goalies), the league the match engine is calibrated on. An overall isn't the
 * average of the attributes: forwards' defensive numbers (checking above all)
 * sit well below it, defencemen give up speed and faceoffs, and so on.
 *
 * Every invented player (draft picks, AHL depth, national teams) is built from
 * these, so a made-up 80 plays like a real 80. Built flat at his overall he'd
 * outplay one: a few points better defensively, and a goalie a point or so
 * better in net. As the real players retired the league would tighten up
 * defensively and scoring would sink season by season.
 */
type Profile = Record<string, readonly [number, number]>;
const SKATER_PROFILE: Record<"C" | "W" | "D", Profile> = {
  C: { speed: [1.2, 6.9], acceleration: [1.3, 6.9], agility: [-0.3, 6.6], shooting: [0.3, 5.9], finishing: [0.7, 5.6], passing: [1.4, 5.5], puckHandling: [1.2, 5.5], offensiveIQ: [1.9, 5.4],
    defensiveIQ: [-1.0, 6.1], checking: [-9.4, 7.2], shotBlocking: [-3.0, 6.2], faceoffs: [-6.7, 7.3], strength: [-8.0, 8.7], stamina: [0.1, 6.2], discipline: [-0.3, 7.3], hockeyIQ: [0.9, 5.6] },
  W: { speed: [-0.2, 6.9], acceleration: [-0.1, 6.8], agility: [-1.7, 6.7], shooting: [-0.8, 5.3], finishing: [-0.9, 5.0], passing: [-0.4, 5.1], puckHandling: [-0.7, 5.1], offensiveIQ: [0.0, 5.2],
    defensiveIQ: [-3.5, 5.5], checking: [-10.2, 8.2], shotBlocking: [-5.2, 5.5], faceoffs: [-31.8, 11.2], strength: [-8.6, 10.2], stamina: [-1.9, 5.3], discipline: [-1.5, 6.6], hockeyIQ: [-1.2, 5.0] },
  D: { speed: [-3.6, 6.1], acceleration: [-3.6, 6.1], agility: [-4.9, 6.4], shooting: [-0.3, 3.8], finishing: [-0.8, 3.4], passing: [-0.1, 3.4], puckHandling: [0.0, 3.4], offensiveIQ: [0.2, 3.4],
    defensiveIQ: [-0.8, 4.2], checking: [-10.7, 9.5], shotBlocking: [-1.8, 4.9], faceoffs: [-38.0, 8.5], strength: [-8.6, 11.5], stamina: [-1.0, 3.9], discipline: [-4.7, 4.6], hockeyIQ: [0.1, 3.3] },
};
const GOALIE_PROFILE: Profile = {
  reflexes: [-1.2, 7.8], positioning: [-1.5, 7.9], glove: [-0.8, 8.0], blocker: [-0.6, 8.1], reboundControl: [-2.3, 7.9], puckHandling: [-5.0, 8.2], lowShots: [-0.8, 8.0], composure: [-1.0, 8.1], stamina: [0.4, 7.9],
};

/** Roughly normal noise with this spread (the sum of three uniforms), never more than three spreads out. */
function noise(rng: Rng, sd: number): number {
  return (rng.next() + rng.next() + rng.next() - 1.5) * 2 * sd;
}

function fromProfile<T>(ovr: number, profile: Profile, rng: Rng): T {
  const out: Record<string, number> = {};
  for (const k in profile) out[k] = clampAttr(ovr + profile[k][0] + noise(rng, profile[k][1]));
  return out as T;
}

export function skaterAttrs(ovr: number, pos: Position, rng: Rng): SkaterAttributes {
  return fromProfile<SkaterAttributes>(ovr, SKATER_PROFILE[pos === "D" ? "D" : pos === "C" ? "C" : "W"], rng);
}

export function goalieAttrs(ovr: number, rng: Rng): GoalieAttributes {
  return fromProfile<GoalieAttributes>(ovr, GOALIE_PROFILE, rng);
}

/** Ids for generated journeymen (below the draft classes' 9,000,000 + year * 1000 range). */
export const JOURNEYMAN_ID = 8_900_000;

const REAL_NAMES = new Set((leagueData as unknown as { players: { name: string }[] }).players.map((p) => p.name));
/** An invented player's name: one that fits his nation (nations.ts), never a real player's. Still takes the two draws the old
 * names did, so the rest of a class (ratings, positions) comes out as before. */
function inventedName(id: number, rng: Rng, used: Set<string>): string {
  rng.int(0, FIRST.length - 1); rng.int(0, LAST.length - 1);
  // never a real player's name or a classmate's, and no surname more than twice in a class
  const surname = (n: string) => "§" + n.slice(n.indexOf(" ") + 1);
  const name = nameFor(id, hashNation(id), { has: (n: string) => REAL_NAMES.has(n) || used.has(n) || used.has(surname(n) + "#2") } as ReadonlySet<string>);
  used.add(name);
  used.add(used.has(surname(name) + "#1") ? surname(name) + "#2" : surname(name) + "#1");
  return name;
}

/**
 * Unsigned veterans for a career's first season: the real data starts with every player under
 * contract, so without these nobody would be on the in-season market until the first summer has
 * left some unsigned. Depth players: 27 to 35, rated about 56 to 70, at every position.
 */
export function generateJourneymen(year: number): LeaguePlayer[] {
  const rng = new Rng(year * 4271 + 77);
  const used = new Set<string>();
  const plan: Position[] = ["C", "C", "C", "C", "C", "LW", "LW", "LW", "LW", "LW", "RW", "RW", "RW", "RW", "RW", "D", "D", "D", "D", "D", "D", "D", "D", "D", "G", "G", "G", "G"];
  return plan.map((pos, i) => {
    const id = JOURNEYMAN_ID + (year % 1000) * 100 + i;
    const age = 27 + Math.floor(rng.next() * rng.next() * 9);
    const overall = Math.round(56 + rng.next() * 9 + (rng.next() < 0.2 ? 5 : 0));
    return {
      id, name: inventedName(id, rng, used),
      team: "FA", pos, shoots: rng.next() < 0.6 ? "L" : "R", age, overall, potential: overall, source: "journeyman",
      contract: { capHit: 0, yearsTotal: 0, yearsRemaining: 0, clause: "none", entryLevel: false, expiryStatus: "UFA" },
      skater: pos === "G" ? null : skaterAttrs(overall, pos, rng),
      goalie: pos === "G" ? goalieAttrs(overall, rng) : null,
    } as LeaguePlayer;
  });
}

export function generateProspectClass(year: number, count = 240, seed = year): LeaguePlayer[] {
  const rng = new Rng(seed * 7919 + 13);
  const players: LeaguePlayer[] = [];
  const used = new Set<string>(); // no two in a class share a name
  for (let i = 0; i < count; i++) {
    const pos = pickPos(rng);
    const overall = Math.max(45, tierOverall(i, rng));
    const potential = potentialFor(overall, i, rng);
    const id = 9_000_000 + year * 1000 + i;
    const age = rng.next() < 0.8 ? 18 : 19;
    players.push({
      id,
      name: inventedName(id, rng, used),
      team: "", // undrafted
      pos,
      shoots: rng.next() < 0.6 ? "L" : "R",
      age,
      overall,
      potential,
      source: "prospect",
      contract: generateContract(id, overall, age),
      skater: pos === "G" ? null : skaterAttrs(overall, pos, rng),
      goalie: pos === "G" ? goalieAttrs(overall, rng) : null,
    });
  }
  return players;
}
