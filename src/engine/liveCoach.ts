/**
 * Coaching a game as it happens: the AI coach's intermission decisions in a
 * game you're coaching live, and the bench's read for you at each break.
 */
import type { GameSim, CoachSide } from "./sim/engine.ts";

const leadOf = (sim: GameSim, side: CoachSide) => { const s = sim.scoreNow; return side === "home" ? s.home - s.away : s.away - s.home; };
const svPct = (g: { saves: number; shots: number }) => (g.shots ? g.saves / g.shots : 1);

/** The other bench at an intermission: a struggling goalie comes out, the game plan bends to the score. */
export function aiAtBreak(sim: GameSim, side: CoachSide) {
  const b = sim.bench(side);
  const period = sim.currentPeriod;
  const lead = leadOf(sim, side);
  if (b.backup && b.goalie.shots >= 8 && b.goalie.shots - b.goalie.saves >= 4 && svPct(b.goalie) < 0.84) sim.changeGoalie(side);
  if (period >= 2 && lead <= -2 && b.tactics.style !== "offensive") sim.setTactics(side, { style: "offensive" }, "opens the game up to chase it");
  else if (period >= 2 && lead >= 2 && b.tactics.style !== "defensive") sim.setTactics(side, { style: "defensive" }, "sits back on the lead");
  if (b.tactics.deployment === "ride" && b.lines[0] >= 2) sim.setTactics(side, { deployment: "balanced" });
}

/** What your bench sees at a break: plain suggestions, most pressing first. */
export function benchRead(sim: GameSim, side: CoachSide): string[] {
  const b = sim.bench(side);
  const opp = sim.bench(side === "home" ? "away" : "home");
  const period = sim.currentPeriod;
  const lead = leadOf(sim, side);
  const out: string[] = [];
  const ga = b.goalie.shots - b.goalie.saves;
  if (b.backup && ga >= 3 && svPct(b.goalie) < 0.86) out.push(`${b.goalie.name} has let in ${ga} on ${b.goalie.shots} shots. A change in goal could settle things.`);
  if (b.lines[0] >= 1.5) out.push(`Your top line is running out of legs (down ${b.lines[0].toFixed(1)} on their ratings). Rolling four lines would spread the load.`);
  if (period >= 2 && lead < 0) out.push(lead <= -2 ? "Down by two or more: an offensive style creates more, at a price at the other end." : "Down one: the late pull comes into play if it stays this way.");
  if (period >= 2 && lead > 0) out.push(lead >= 2 ? "Up two: a defensive style would choke the game down." : "Up one: sitting back invites pressure, but cuts the chances against.");
  if (b.shots + 8 <= opp.shots) out.push(`You're being outshot ${b.shots}-${opp.shots}. A more aggressive forecheck would win the puck back sooner.`);
  if (!b.timeoutUsed && period >= 3) out.push("You still have your timeout: it buys tired legs a breather at a key moment.");
  if (!out.length) out.push("The plan is working. No changes needed.");
  return out;
}
