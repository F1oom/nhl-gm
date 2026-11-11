/**
 * Your career as a GM: a season-by-season record across every club you've
 * run, a reputation built from it, and the job market: clubs looking for a GM,
 * what they want, interviews, offers and the contract you sign.
 *
 * Reputation (0-100) weighs recent seasons most: the owner's goals met,
 * playoff rounds won, Stanley Cups, and a firing (which fades with time), plus
 * a little for experience. Clubs hire to their situation: a contender wants a
 * proven winner, a rebuilding club will take a chance on someone unproven.
 */
import { Rng } from "./sim/rng.ts";

export interface CareerSeason {
  year: number; team: string;
  w: number; l: number; otl: number; pts: number;
  madePlayoffs: boolean; rounds: number; cup: boolean;
  goalsMet: number; goals: number; trustAfter: number;
  fired: boolean;
}

export interface Reputation { score: number; label: string; why: string[] }

/** Reputation from the record (seasons oldest first). */
export function reputation(seasons: CareerSeason[], quits = 0): Reputation {
  if (!seasons.length) return { score: 45, label: "Unproven", why: ["No seasons on the job yet"] };
  let s = 45;
  const why: string[] = [];
  const recent = [...seasons].reverse();
  const w = [1, 0.8, 0.6, 0.45, 0.35, 0.3, 0.25, 0.2];
  recent.forEach((x, i) => {
    const k = w[i] ?? 0.15;
    const met = x.goals ? x.goalsMet / x.goals : 0.5;
    s += k * ((met - 0.5) * 16 + x.rounds * 4 + (x.cup ? 14 : 0) + (x.madePlayoffs ? 3 : -3) - (x.fired ? 12 : 0));
  });
  s += Math.min(8, seasons.length);
  s -= quits * 4;
  const cups = seasons.filter((x) => x.cup).length;
  const rounds = seasons.reduce((a, x) => a + x.rounds, 0);
  const playoffs = seasons.filter((x) => x.madePlayoffs).length;
  const fired = seasons.filter((x) => x.fired).length;
  if (cups) why.push(`${cups} Stanley Cup${cups > 1 ? "s" : ""}`);
  why.push(`${playoffs} playoff appearance${playoffs === 1 ? "" : "s"} in ${seasons.length} season${seasons.length === 1 ? "" : "s"}${rounds ? `, ${rounds} series won` : ""}`);
  const met = seasons.reduce((a, x) => a + x.goalsMet, 0), goals = seasons.reduce((a, x) => a + x.goals, 0);
  if (goals) why.push(`${Math.round((met / goals) * 100)}% of owners' goals met`);
  if (fired) why.push(`Fired ${fired === 1 ? "once" : `${fired} times`}${recent[0].fired ? ", most recently this season" : ""}`);
  if (quits) why.push(`Walked away from a job${quits > 1 ? ` ${quits} times` : ""}`);
  const score = Math.round(Math.max(5, Math.min(98, s)));
  const label = score >= 85 ? "One of the league's best" : score >= 72 ? "Proven winner" : score >= 60 ? "Respected" : score >= 45 ? "Unproven" : score >= 32 ? "Under a cloud" : "Damaged goods";
  return { score, label, why };
}

// ---- the job market ---------------------------------------------------------

export type Tier = "contender" | "playoff" | "bubble" | "rebuild";
export type Mandate = "win" | "retool" | "rebuild";
export const MANDATE_TEXT: Record<Mandate, string> = { win: "Win now", retool: "Retool on the fly", rebuild: "Rebuild through the draft" };
/** The reputation a club wants, by its situation: below it they won't interview, near it they might. */
export const WANTS: Record<Tier, number> = { contender: 68, playoff: 55, bubble: 42, rebuild: 22 };

export interface Opening {
  tri: string;
  tier: Tier;
  mandate: Mandate;
  rank: number; // roster strength, 1 = best
  capRoom: number;
  coachRating: number;
  star?: { id: number; name: string; expiring: boolean };
  capTight: boolean;
  pipelineRank: number; // 1 = best prospect pool
  why: string; // how the job came open
}

export interface InterviewQ { id: string; q: string; a: string[] }

/** The interview: the plan, the coach, and the club's big question. */
export function interviewFor(o: Opening, name: (tri: string) => string): InterviewQ[] {
  const qs: InterviewQ[] = [
    { id: "plan", q: `The ${name(o.tri)} roster ranks ${ordinal(o.rank)} in the league. What's your plan?`, a: ["Win now: this group can contend, and I'll add to it", "Retool on the fly: stay competitive while getting younger", "Rebuild: build it through the draft and our prospects"] },
    { id: "coach", q: `What about the coach (rated ${o.coachRating})?`, a: ["He stays: continuity matters", "I'll evaluate him over the first few months", "I'd bring in my own coach"] },
  ];
  if (o.star) qs.push({ id: "star", q: `${o.star.name} is our best player${o.star.expiring ? " and his contract is up" : ""}. What do you do with him?`, a: [o.star.expiring ? "Extend him, whatever it takes" : "Build around him", "Keep him at the right price, or listen on him", "Move him for futures if the right deal comes"] });
  else if (o.capTight) qs.push({ id: "cap", q: "We're up against the cap. How do you handle it?", a: ["Find room to keep the core together", "Move one big contract for flexibility", "Clear the decks: shed salary for picks"] });
  else qs.push({ id: "kids", q: `Our prospect pool ranks ${ordinal(o.pipelineRank)}. How do you use it?`, a: ["Trade picks and prospects for help now", "Promote the best and trade from depth", "Be patient: let them develop"] });
  return qs;
}

/** How each answer lands with this owner (+2 a match, -2 the opposite). */
function answerScore(o: Opening, q: InterviewQ, i: number): number {
  const want = o.mandate === "win" ? 0 : o.mandate === "retool" ? 1 : 2;
  if (q.id === "plan" || q.id === "star" || q.id === "cap" || q.id === "kids") return 2 - Math.abs(want - i) * 2;
  // the coach: a good one should stay, a poor one go
  const keep = o.coachRating >= 70 ? 0 : o.coachRating >= 58 ? 1 : 2; // 60 is a league-average coach
  return 2 - Math.abs(keep - i) * 2;
}

export interface Offer { tri: string; years: number; salary: number; trust: number; mandate: Mandate; note: string }

/** The verdict after an interview: an offer, or a polite no. */
export function interviewVerdict(o: Opening, qs: InterviewQ[], answers: number[], rep: number, seed: number): { offer: Offer | null; score: number; feedback: string[] } {
  const rng = new Rng(seed);
  const fit = qs.reduce((s, q, i) => s + answerScore(o, q, answers[i] ?? 1), 0); // -6..6
  const score = rep - WANTS[o.tier] + fit * 3 + (rng.next() - 0.5) * 6;
  const feedback = qs.map((q, i) => { const v = answerScore(o, q, answers[i] ?? 1); return v >= 2 ? `They liked your answer on ${LABEL[q.id]}.` : v <= -2 ? `Your answer on ${LABEL[q.id]} didn't land.` : ""; }).filter(Boolean);
  if (score < 0) return { offer: null, score, feedback };
  const years = o.tier === "rebuild" ? 4 + (score > 15 ? 1 : 0) : o.tier === "contender" ? 3 : 3 + (score > 12 ? 1 : 0);
  const salary = Math.round((1.4e6 + Math.max(0, rep - 30) * 45_000 + (o.tier === "contender" ? 600_000 : 0)) / 50_000) * 50_000;
  const trust = Math.round(Math.max(48, Math.min(72, 55 + score * 0.6)));
  const note = o.mandate === "win" ? "The owner expects to contend right away." : o.mandate === "retool" ? "The owner wants to stay in the race while the roster gets younger." : "The owner will be patient while you rebuild.";
  return { offer: { tri: o.tri, years, salary, trust, mandate: o.mandate, note }, score, feedback };
}
const LABEL: Record<string, string> = { plan: "the plan", coach: "the coach", star: "their star", cap: "the cap", kids: "the prospects" };
const ordinal = (n: number) => `${n}${n % 100 >= 11 && n % 100 <= 13 ? "th" : ["th", "st", "nd", "rd"][n % 10] ?? "th"}`;

/** A club's interest before any interview. */
export function interest(o: Opening, rep: number): "keen" | "interview" | "cold" {
  const gap = rep - WANTS[o.tier];
  return gap >= 8 ? "keen" : gap >= -10 ? "interview" : "cold";
}

/** What the mandate is for a club in this situation. */
export function mandateFor(tier: Tier, rng: Rng): Mandate {
  if (tier === "contender") return "win";
  if (tier === "rebuild") return rng.chance(0.8) ? "rebuild" : "retool";
  if (tier === "playoff") return rng.chance(0.7) ? "win" : "retool";
  return rng.chance(0.6) ? "retool" : rng.chance(0.5) ? "rebuild" : "win";
}

export interface GmDeal { years: number; salary: number; since: number; team: string }
