/**
 * Player personalities. Many players have a trait or two (some have none),
 * derived from the player id so every save agrees. They're set for a career,
 * except that leaders emerge as players become established veterans.
 *
 *  - Leader: steadies the room. Teammates get a morale lift (two leaders is
 *    plenty; more add little), and his own mood holds up when the team loses.
 *  - Professional: shrugs off a smaller role than he'd like, and works at his
 *    game (young professionals develop a little faster).
 *  - Volatile: every mood swing is bigger, and when he's unhappy he drags the
 *    room down with him.
 *  - Competitor: lives and dies with the standings. Winning lifts him twice as
 *    much, and losing hurts twice as much.
 *  - Loyal: likes it where he is. Happier in your colours, gives a hometown
 *    discount and more patience at the table, and rarely asks out.
 *  - Mercenary: follows the money. Asks for more, rarely gives a discount, and
 *    other clubs' interest drives his price up.
 */
import { Rng } from "./sim/rng.ts";

export type Trait = "leader" | "professional" | "volatile" | "competitor" | "loyal" | "mercenary";

export const TRAITS: Trait[] = ["leader", "professional", "volatile", "competitor", "loyal", "mercenary"];

export const TRAIT_LABEL: Record<Trait, string> = {
  leader: "Leader", professional: "Professional", volatile: "Volatile", competitor: "Competitor", loyal: "Loyal", mercenary: "Mercenary",
};

export const TRAIT_TIP: Record<Trait, string> = {
  leader: "Lifts his teammates' morale, and keeps his own up when the team loses.",
  professional: "Takes a smaller role in stride; young professionals develop a little faster.",
  volatile: "Bigger mood swings, and drags the room down when he's unhappy.",
  competitor: "Winning lifts him twice as much, and losing hurts twice as much.",
  loyal: "Happier with his club; gives a hometown discount and more patience in contract talks.",
  mercenary: "Wants top dollar: asks for more, and rival offers push his price up.",
};

export const TRAIT_TONE: Record<Trait, "good" | "warn" | "bad" | ""> = {
  leader: "good", professional: "good", volatile: "bad", competitor: "", loyal: "good", mercenary: "warn",
};

/** Traits that can't go together. */
export const CLASH: Partial<Record<Trait, Trait>> = { professional: "volatile", volatile: "professional", loyal: "mercenary", mercenary: "loyal" };

/** A player's traits: deterministic from his id; leaders are mostly established veterans. */
export function traitsOf(p: { id: number; age?: number; overall: number; letter?: "C" | "A" }): Trait[] {
  const rng = new Rng(((p.id * 2654435761) >>> 0) || 7);
  const age = p.age ?? 27;
  const odds: Record<Trait, number> = {
    // real captains are leaders; many alternates are too
    leader: p.letter === "C" ? 1 : p.letter === "A" ? 0.5 : age >= 26 && p.overall >= 78 ? 0.15 : age >= 24 ? 0.05 : 0.02,
    professional: 0.16,
    volatile: 0.09,
    competitor: 0.14,
    loyal: 0.12,
    mercenary: 0.1,
  };
  const out: Trait[] = [];
  for (const t of TRAITS) {
    if (out.length >= 2) break;
    if (out.some((x) => CLASH[x] === t)) { rng.next(); continue; }
    if (rng.chance(odds[t])) out.push(t);
  }
  if (p.letter === "C") return out.filter((t) => t !== "volatile"); // the room wouldn't follow a volatile captain
  return out;
}

export const has = (traits: readonly Trait[], t: Trait) => traits.includes(t);

/** Morale lift a roster's leaders give each teammate (diminishing after two). */
export function leadershipLift(leaders: number): number {
  return leaders <= 0 ? 0 : leaders === 1 ? 3 : leaders === 2 ? 5 : 6;
}
/** Morale drag each unhappy volatile player puts on his teammates. */
export const DISRUPTION = 3;

/** How a player's traits shape contract talks. */
export function talkTraits(traits: readonly Trait[], ownClub: boolean): { askMult: number; floorShift: number; patience: number; rivalWeight: number } {
  let askMult = 1, floorShift = 0, patience = 0, rivalWeight = 1;
  if (has(traits, "loyal") && ownClub) { askMult *= 0.93; floorShift -= 0.03; patience += 1; }
  if (has(traits, "mercenary")) { askMult *= 1.06; floorShift += 0.03; rivalWeight = 2; }
  if (has(traits, "volatile")) patience -= 1;
  return { askMult, floorShift, patience, rivalWeight };
}
