/** How negotiations play out for a few offer strategies, over many players. */
import { openTalk, respond, type Talk } from "../src/engine/negotiation.ts";

const strategies: Record<string, (t: Talk) => { aav: number; years: number }> = {
  "pay the ask": (t) => t.ask,
  "offer 92%, then meet halfway": (t) => ({ aav: t.rounds.length ? (t.ask.aav + t.rounds.at(-1)!.offer.aav) / 2 : t.ask.aav * 0.92, years: t.ask.years }),
  "offer 85%, creep up 3%": (t) => ({ aav: t.opening.aav * (0.85 + 0.03 * t.rounds.length), years: t.ask.years }),
  "lowball 70% then 80%": (t) => ({ aav: t.opening.aav * (t.rounds.length ? 0.8 : 0.7), years: t.ask.years }),
  "92% but 2 fewer years (vet)": (t) => ({ aav: t.opening.aav * 0.92, years: Math.max(1, t.prefYears - 2) }),
};
for (const [label, strat] of Object.entries(strategies)) {
  let signed = 0, walked = 0, lost = 0, paid = 0, rounds = 0;
  const N = 2000;
  for (let i = 0; i < N; i++) {
    let t = openTalk({ playerId: i, kind: "fa", year: 2027, age: label.includes("vet") ? 32 : 27, askAav: 4e6, askYears: 4, maxYears: 7, moodMult: 1, rivals: i % 3 === 0 ? ["EDM"] : [] });
    while (t.status === "open") t = respond(t, strat(t), () => "X");
    rounds += t.rounds.length;
    if (t.status === "signed") { signed++; paid += t.rounds.at(-1)!.offer.aav / 4e6; }
    else if (t.status === "walked") walked++; else lost++;
  }
  console.log(label.padEnd(30), `signed ${(100 * signed / N).toFixed(0)}%`.padEnd(12), `walked ${(100 * walked / N).toFixed(0)}%`.padEnd(12), `lost ${(100 * lost / N).toFixed(0)}%`.padEnd(10), `avg paid ${(100 * paid / Math.max(1, signed)).toFixed(1)}% of ask, ${(rounds / N).toFixed(1)} rounds`);
}
