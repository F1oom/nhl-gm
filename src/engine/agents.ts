/**
 * Player agents. Every player is represented by an agent, and the agent's
 * style shapes how his client negotiates, when he digs in, and where he wants
 * to sign. The agents and agencies are fictional (real agents are real people,
 * and the words here are made up); the situations are real NHL ones:
 *
 *  - Holdouts. A player under contract who refuses to play is suspended
 *    without pay, forfeiting his salary day by day (Detroit suspended Dylan
 *    Larkin on October 29, 2026; Winnipeg suspended Connor Hellebuyck for not
 *    reporting to camp, then traded him to New Jersey). A no-trade or no-move
 *    clause lets him name the clubs he'd accept.
 *  - "I won't re-sign": a star heading to free agency tells his club to trade
 *    him or lose him for nothing.
 *  - Unsigned restricted free agents: one who won't sign by 5 p.m. ET on
 *    December 1 can't play in the NHL that season (Jesse Puljujarvi and Julius
 *    Honka in 2019, Alex Formenton in 2022). His club keeps his rights.
 *  - Free agents' preferences: veterans want a contender, and money-first
 *    agents count the no-state-income-tax markets (Florida, Tampa Bay, Dallas,
 *    Vegas, Nashville, Seattle) in their offers.
 */
import type { Trait } from "./personality.ts";

export type AgentStyle = "hardball" | "dealmaker" | "loyalist" | "market" | "showman";
export interface Agent { id: string; name: string; agency: string; style: AgentStyle }

export const STYLE_LABEL: Record<AgentStyle, string> = { hardball: "Hardball", dealmaker: "Dealmaker", loyalist: "Loyalist", market: "Money first", showman: "Showman" };
export const STYLE_TIP: Record<AgentStyle, string> = {
  hardball: "Asks high, doesn't come down much, and walks quickly. His clients are the likeliest to hold out.",
  dealmaker: "Wants to get a deal done: patient and reasonable.",
  loyalist: "Steers his clients toward staying put: a hometown discount is possible.",
  market: "Follows the money: other clubs' interest counts double, and he likes the no-income-tax markets.",
  showman: "Negotiates in public: talks leak to the press, and his clients are quick to ask out.",
};

const AGENCIES = ["Northstar Sports", "Blueline Management", "Crease Partners", "Summit Hockey Group", "Faceoff Athlete Agency", "Ridgeway & Lund"];
const FIRST = ["Mike", "Dan", "Steve", "Rick", "Paul", "Andre", "Kurt", "Neil", "Ian", "Craig", "Jeff", "Marc", "Lars", "Vince", "Gord", "Todd", "Sean", "Rob"];
const LAST = ["Sorensen", "Halloran", "Duchene", "Whitaker", "Berglund", "Castellano", "Reimer", "Pacheco", "Oduya", "Macklin", "Vachon", "Strand", "Kessler", "Lombardi", "Fenwick", "Tarasov", "Ainsworth", "Delorme"];
const STYLES: AgentStyle[] = ["hardball", "dealmaker", "dealmaker", "loyalist", "market", "showman", "hardball", "market", "dealmaker"];

/** The league's agents: 18 of them across six agencies. */
export const AGENTS: Agent[] = FIRST.map((f, i) => ({ id: `ag${i}`, name: `${f} ${LAST[(i * 7) % LAST.length]}`, agency: AGENCIES[i % AGENCIES.length], style: STYLES[(i * 5) % STYLES.length] }));

const hash = (n: number) => (Math.imul(n ^ 0x2c1b3c6d, 2654435761) >>> 0) / 2 ** 32;
/** A player's agent (the biggest names go to the agents with the most clout: the first six). */
export function agentFor(playerId: number, overall: number): Agent {
  const r = hash(playerId);
  const pool = overall >= 85 ? AGENTS.slice(0, 6) : AGENTS;
  return AGENTS[AGENTS.indexOf(pool[Math.floor(r * pool.length)])];
}

/** How an agent's style moves contract talks (on top of the player's own traits). */
export function agentTalkMods(style: AgentStyle, ownClub: boolean): { askMult: number; floorShift: number; patience: number; rivalWeight: number } {
  switch (style) {
    case "hardball": return { askMult: 1.05, floorShift: 0.03, patience: -1, rivalWeight: 1 };
    case "dealmaker": return { askMult: 1, floorShift: -0.01, patience: 1, rivalWeight: 1 };
    case "loyalist": return ownClub ? { askMult: 0.97, floorShift: -0.02, patience: 1, rivalWeight: 0.5 } : { askMult: 1, floorShift: 0, patience: 0, rivalWeight: 1 };
    case "market": return { askMult: 1.03, floorShift: 0.02, patience: 0, rivalWeight: 2 };
    case "showman": return { askMult: 1.02, floorShift: 0.01, patience: 0, rivalWeight: 1.5 };
  }
}

/** No state income tax: money-first agents factor it in. */
export const NO_TAX = new Set(["FLA", "TBL", "DAL", "VGK", "NSH", "SEA"]);

/**
 * Where a free agent wants to sign: a multiplier on his ask with your club
 * (below 1 a discount, above a premium) and, at the extreme, a refusal.
 * Veterans want to win; money-first agents like the tax-free markets.
 */
export function faFit(o: { age: number; overall: number; style: AgentStyle; traits: readonly Trait[]; club: string; contender: boolean; rebuilding: boolean }): { mult: number; refuse: boolean; why: string[] } {
  let mult = 1;
  const why: string[] = [];
  if (o.age >= 30 && o.contender) { mult *= 0.96; why.push("wants a shot at the Cup, and you're a contender"); }
  if (o.age >= 30 && o.rebuilding) { mult *= 1.08; why.push("isn't keen on a rebuild at this stage of his career"); }
  if (o.style === "market" && NO_TAX.has(o.club)) { mult *= 0.97; why.push("his agent likes that there's no state income tax"); }
  if (o.traits.includes("competitor") && o.rebuilding) { mult *= 1.04; why.push("he's a competitor and wants to win now"); }
  const refuse = o.age >= 31 && o.overall >= 84 && o.rebuilding && (o.style === "hardball" || o.style === "market");
  if (refuse) why.push("he won't even take your call: he's only talking to contenders");
  return { mult, refuse, why };
}

/** The chance (per week) an unhappy star refuses to play. */
export function holdoutChance(o: { morale: number; overall: number; style: AgentStyle; traits: readonly Trait[] }): number {
  if (o.morale > 22 || o.overall < 80 || o.traits.includes("loyal") || o.traits.includes("professional")) return 0;
  const base = o.style === "hardball" ? 0.16 : o.style === "showman" ? 0.14 : o.style === "market" ? 0.08 : 0.03;
  return base * (o.traits.includes("volatile") ? 1.5 : 1);
}

/** The chance (per week) a pending free agent tells you he won't re-sign. */
export function wontResignChance(o: { morale: number; overall: number; style: AgentStyle; traits: readonly Trait[]; rebuilding: boolean }): number {
  if (o.overall < 82 || o.traits.includes("loyal") || o.style === "loyalist") return 0;
  let c = 0;
  if (o.morale <= 45) c += 0.06;
  if (o.rebuilding) c += 0.05;
  if (o.traits.includes("mercenary") || o.style === "market") c *= 1.6;
  return Math.min(0.2, c);
}

/** The chance an RFA whose talks broke down refuses his qualifying offer and holds out. */
export function rfaHoldoutChance(o: { overall: number; style: AgentStyle; traits: readonly Trait[] }): number {
  if (o.overall < 76 || o.traits.includes("loyal")) return 0;
  return o.style === "hardball" ? 0.55 : o.style === "showman" ? 0.4 : o.style === "market" ? 0.25 : 0.08;
}

/** The clubs a player with a no-trade or no-move clause would accept, picked from the contenders and big markets he likes. */
export function approvedList(playerId: number, clause: "NMC" | "NTC" | "none", contenders: string[], all: string[], exclude: string): string[] {
  const others = all.filter((t) => t !== exclude);
  if (clause === "none") return others; // he can be sent anywhere
  const n = clause === "NMC" ? 5 : 8;
  const ranked = [...contenders.filter((t) => t !== exclude), ...others.filter((t) => !contenders.includes(t))];
  // mostly contenders, a few others he likes
  return ranked.filter((_, i) => i < n - 2 || hash(playerId + i * 97) < 0.15).slice(0, n);
}
