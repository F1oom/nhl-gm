/**
 * The difficulty settings: "normal" is the game as it always played (so every other
 * check still holds), and the easier and harder settings move trades, the owner and
 * scouting the way Settings says they do.
 *
 * Run:  node --import tsx scripts/difficulty-check.ts
 */
import { evaluateTrade } from "../src/engine/trades.ts";
import { review, goalStakes, type OwnerGoals, type SeasonResult } from "../src/engine/owner.ts";
import { scoutReport, setScoutFog } from "../src/engine/offseason/scouting.ts";
import { generateProspectClass } from "../src/engine/offseason/prospects.ts";
import { tradeTolerance, ownerLossScale, scoutFog, NORMAL_DIFFICULTY, DIFFICULTY_TEXT, type Level } from "../src/engine/difficulty.ts";

let fails = 0;
const check = (ok: boolean, what: string) => { if (!ok) fails++; console.log(`  ${ok ? "ok  " : "FAIL"} ${what}`); };
const LEVELS: Level[] = ["easier", "normal", "harder"];

check(NORMAL_DIFFICULTY.trades === "normal" && NORMAL_DIFFICULTY.owner === "normal" && NORMAL_DIFFICULTY.scouting === "normal", "a new career starts at normal");
check((Object.keys(DIFFICULTY_TEXT) as (keyof typeof DIFFICULTY_TEXT)[]).every((k) => LEVELS.every((l) => DIFFICULTY_TEXT[k].levels[l].label && DIFFICULTY_TEXT[k].levels[l].note)), "every setting explains every level");

// --- trades: the partner's verdict on deals from a little in his favour to well against him ---
console.log("\nTrades (what the other club gives up is 30 on the value scale):");
const side = (send: number, recv: number, tolerance?: number) =>
  evaluateTrade({ youSend: [], youReceive: [], youSendValue: send, youReceiveValue: recv, yourCapBefore: 0, partnerCapBefore: 0, cap: 1e9, tolerance });
let same = true;
for (let d = -25; d <= 10; d += 0.5) {
  const a = side(30 + d, 30), b = side(30 + d, 30, tradeTolerance("normal", 30));
  if (a.accept !== b.accept || a.reason !== b.reason) same = false;
}
check(same, "normal takes and turns down exactly the deals it always did, for the same reasons");
const takes = (l: Level, d: number) => side(30 + d, 30, tradeTolerance(l, 30)).accept;
for (const l of LEVELS) console.log(`  ${l.padEnd(7)} takes a deal ${[-6, -3, -1, 0, 1, 3].map((d) => `${d >= 0 ? "+" : ""}${d}: ${takes(l, d) ? "yes" : "no "}`).join("  ")}`);
check(takes("easier", -5) && !takes("normal", -5), "fair dealers take a deal that costs them a little more than normal would");
check(!takes("harder", 0) && !takes("harder", 1) && takes("harder", 3), "hard bargainers turn down an even deal and want to come out ahead");
check(takes("harder", 3) && takes("normal", 3) && takes("easier", 3), "a deal in their favour works at every level");
check(tradeTolerance("easier", 80) > tradeTolerance("easier", 10) && tradeTolerance("harder", 80) < tradeTolerance("harder", 10), "the margin grows with the size of the deal");
check(side(5, 30, tradeTolerance("harder", 30)).reason.includes("nowhere close") && side(26, 30, tradeTolerance("harder", 30)).reason.includes("more coming back"), "a hard bargainer still tells a lowball from a near miss");

// --- the owner: missed goals cost more or less; goals met the same ---
console.log("\nThe owner:");
const goals: OwnerGoals = { year: 2026, team: "WPG", tier: "playoff", goals: [
  { kind: "playoffRounds", rounds: 1, text: "Win a playoff round" } as never,
  { kind: "points", points: 95, text: "Get to 95 points" } as never,
] };
const missed: SeasonResult = { points: 80, gamesPlayed: 82, madePlayoffs: false, roundsWon: 0, champion: false, payroll: 80e6, youthWithGames: 0 };
const met: SeasonResult = { points: 105, gamesPlayed: 82, madePlayoffs: true, roundsWon: 2, champion: false, payroll: 80e6, youthWithGames: 0 };
const trust = (r: SeasonResult, l: Level) => review(goals, r, 60, [], ownerLossScale(l)).trustAfter;
const plain = (r: SeasonResult) => review(goals, r, 60).trustAfter;
for (const l of LEVELS) console.log(`  ${l.padEnd(7)} a bad season leaves trust at ${trust(missed, l)}, a good one at ${trust(met, l)}`);
check(trust(missed, "normal") === plain(missed) && trust(met, "normal") === plain(met), "normal judges a season exactly as before");
check(trust(missed, "easier") > trust(missed, "normal") && trust(missed, "normal") > trust(missed, "harder"), "a patient owner forgives more of a bad season, a demanding one less");
check(trust(met, "easier") === trust(met, "normal") && trust(met, "harder") === trust(met, "normal"), "a good season counts the same at every level");
const fanExtra = [{ text: "Keep the fans on side", met: false, detail: "", delta: -5 }];
check(review(goals, met, 60, fanExtra, 1.5).outcomes.at(-1)!.delta === -5, "extras (fans, promises) are left as given");
const g0 = goals.goals[0];
check(goalStakes(g0).loss === goalStakes(g0, 1).loss && goalStakes(g0, 0.5).loss > goalStakes(g0).loss && goalStakes(g0, 1.5).loss < goalStakes(g0).loss && goalStakes(g0, 1.5).win === goalStakes(g0).win, `the owner page shows the stakes at your level (${goalStakes(g0, 0.5).loss} / ${goalStakes(g0).loss} / ${goalStakes(g0, 1.5).loss})`);

// --- scouting: the ranges ---
console.log("\nScouting:");
const cls = generateProspectClass(2027, 240, 2027);
const width = (lv: number) => cls.reduce((s, p) => { const r = scoutReport(p, lv); return s + (r.ovrHi - r.ovrLo) + (r.potHi - r.potLo); }, 0) / cls.length;
const before = [0, 1, 2, 3].map(width);
const at: Record<Level, number[]> = { easier: [], normal: [], harder: [] };
for (const l of LEVELS) { setScoutFog(scoutFog(l)); at[l] = [0, 1, 2, 3].map(width); console.log(`  ${l.padEnd(7)} average range (OVR + POT) by report: ${at[l].map((w) => w.toFixed(1)).join(", ")}`); }
setScoutFog(1);
check(at.normal.every((w, i) => w === before[i]), "normal ranges are what they always were");
check([0, 1, 2].every((i) => at.easier[i] < at.normal[i] && at.normal[i] < at.harder[i]), "clear reads are tighter and thick fog wider at every stage short of a full report");
check(at.easier[3] === 0 && at.harder[3] === 0, "a full report is the truth at every level");
let inside = true;
for (const l of LEVELS) { setScoutFog(scoutFog(l)); for (const p of cls) for (const lv of [0, 1, 2]) { const r = scoutReport(p, lv); if (r.ovrLo > p.overall || r.ovrHi < p.overall) inside = false; } }
setScoutFog(1);
check(inside, "the truth is always inside the range");

console.log(fails ? `\n${fails} check(s) failed` : "\nall checks passed");
if (fails) process.exit(1);
