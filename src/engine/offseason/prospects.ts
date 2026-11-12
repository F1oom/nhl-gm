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
  return Math.min(i < 5 ? 98 : 95, overall + gap); // a generational talent can project above 95
}

function clampAttr(x: number) { return Math.max(30, Math.min(95, Math.round(x))); }

export function skaterAttrs(ovr: number, pos: Position, rng: Rng): SkaterAttributes {
  const n = () => clampAttr(ovr + (rng.next() - 0.5) * 18);
  const a: SkaterAttributes = {
    speed: n(), acceleration: n(), agility: n(), shooting: n(), finishing: n(), passing: n(),
    puckHandling: n(), offensiveIQ: n(), defensiveIQ: n(), checking: n(), shotBlocking: n(),
    faceoffs: n(), strength: n(), stamina: n(), discipline: n(), hockeyIQ: n(),
  };
  if (pos === "D") { a.defensiveIQ = clampAttr(a.defensiveIQ + 8); a.shotBlocking = clampAttr(a.shotBlocking + 8); a.finishing = clampAttr(a.finishing - 6); }
  if (pos === "C") a.faceoffs = clampAttr(a.faceoffs + 8);
  return a;
}

export function goalieAttrs(ovr: number, rng: Rng): GoalieAttributes {
  const n = () => clampAttr(ovr + (rng.next() - 0.5) * 16);
  return { reflexes: n(), positioning: n(), glove: n(), blocker: n(), reboundControl: n(), puckHandling: n(), lowShots: n(), composure: n(), stamina: n() };
}

export function generateProspectClass(year: number, count = 240, seed = year): LeaguePlayer[] {
  const rng = new Rng(seed * 7919 + 13);
  const players: LeaguePlayer[] = [];
  for (let i = 0; i < count; i++) {
    const pos = pickPos(rng);
    const overall = Math.max(45, tierOverall(i, rng));
    const potential = potentialFor(overall, i, rng);
    const id = 9_000_000 + year * 1000 + i;
    const age = rng.next() < 0.8 ? 18 : 19;
    players.push({
      id,
      name: `${FIRST[rng.int(0, FIRST.length - 1)]} ${LAST[rng.int(0, LAST.length - 1)]}`,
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
