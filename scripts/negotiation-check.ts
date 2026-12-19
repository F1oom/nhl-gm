/** How negotiations play out for a few offer strategies, over many players. */
import { openTalk, respond, type Talk } from "../src/engine/negotiation.ts";

const strategies: Record<string, (t: Talk) => { aav: number; years: number }> = {
  "pay the ask": (t) => t.ask,
  "offer 92%, then meet halfway": (t) => ({ aav: t.rounds.length ? (t.ask.aav + t.rounds.at(-1)!.offer.aav) / 2 : t.ask.aav * 0.92, years: t.ask.years }),
  "offer 85%, creep up 3%": (t) => ({ aav: t.opening.aav * (0.85 + 0.03 * t.rounds.length), years: t.ask.years }),
  "lowball 70% then 80%": (t) => ({ aav: t.opening.aav * (t.rounds.length ? 0.8 : 0.7), years: t.ask.years }),
  "92% but 2 fewer years (vet)": (t) => ({ aav: t.opening.aav * 0.92, years: Math.max(1, t.prefYears - 2) }),
};
let fails = 0;
const check = (ok: boolean, what: string) => { if (!ok) fails++; console.log(`  ${ok ? "ok  " : "FAIL"} ${what}`); };
const out: Record<string, { signed: number; walked: number; paid: number; rounds: number; overAsk: number }> = {};
for (const [label, strat] of Object.entries(strategies)) {
  let signed = 0, walked = 0, lost = 0, paid = 0, rounds = 0, overAsk = 0;
  const N = 2000;
  for (let i = 0; i < N; i++) {
    let t = openTalk({ playerId: i, kind: "fa", year: 2027, age: label.includes("vet") ? 32 : 27, askAav: 4e6, askYears: 4, maxYears: 7, moodMult: 1, rivals: i % 3 === 0 ? ["EDM"] : [] });
    while (t.status === "open") t = respond(t, strat(t), () => "X");
    rounds += t.rounds.length;
    if (t.status === "signed") { signed++; paid += t.rounds.at(-1)!.offer.aav / 4e6; if (t.rounds.at(-1)!.offer.aav > t.opening.aav + 1) overAsk++; }
    else if (t.status === "walked") walked++; else lost++;
  }
  out[label] = { signed: signed / N, walked: walked / N, paid: paid / Math.max(1, signed), rounds: rounds / N, overAsk };
  console.log(label.padEnd(30), `signed ${(100 * signed / N).toFixed(0)}%`.padEnd(12), `walked ${(100 * walked / N).toFixed(0)}%`.padEnd(12), `lost ${(100 * lost / N).toFixed(0)}%`.padEnd(10), `avg paid ${(100 * paid / Math.max(1, signed)).toFixed(1)}% of ask, ${(rounds / N).toFixed(1)} rounds`);
}

const o = (k: string) => out[k];
check(o("pay the ask").signed === 1 && o("pay the ask").rounds === 1, "paying the ask signs him, first offer");
check(o("offer 92%, then meet halfway").signed > 0.8 && o("offer 92%, then meet halfway").paid < 1, "a fair offer that meets him halfway usually signs, below the ask");
check(o("offer 85%, creep up 3%").signed < o("offer 92%, then meet halfway").signed, "creeping up slowly loses more players");
check(o("lowball 70% then 80%").signed < 0.1, "lowballs get you nowhere");
{
  // an insult doesn't move the agent (beta review B-39): he's "still at" what he asked
  const t0 = openTalk({ playerId: 901, kind: "extend", year: 2027, age: 28, askAav: 15.8e6, askYears: 4, maxYears: 7, moodMult: 1, rivals: [] });
  const t1 = respond(t0, { aav: 9e6, years: 4 }, () => "X");
  check(t1.status !== "open" || t1.ask.aav === t0.ask.aav, `an insulting offer leaves the ask where it was (${(t0.ask.aav / 1e6).toFixed(2)}M, then ${(t1.ask.aav / 1e6).toFixed(2)}M)`);
}
check(o("92% but 2 fewer years (vet)").signed < 0.2, "a veteran won't give up term for a small discount");
check(Object.values(out).every((x) => x.overAsk === 0), "nobody ever signs for more than he asked to open");
console.log(fails ? `\n${fails} check(s) failed` : "\nall checks passed");
