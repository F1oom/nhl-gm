/** Checks the draft lottery against the NHL's published odds: who wins #1 and #2, and how far teams fall. */
import { runLottery, LOTTERY_ODDS } from "../src/engine/offseason/draft.ts";
import { Rng } from "../src/engine/sim/rng.ts";

const N = 200000;
const field = Array.from({ length: 16 }, (_, i) => `T${i + 1}`);
const first = new Array(16).fill(0), second = new Array(16).fill(0), worstPick = new Array(16).fill(0);
for (let k = 0; k < N; k++) {
  const l = runLottery(field, new Rng(k * 7919 + 1));
  first[field.indexOf(l.order[0])]++;
  second[field.indexOf(l.order[1])]++;
  l.order.forEach((t, pick) => { const slot = field.indexOf(t); worstPick[slot] = Math.max(worstPick[slot], pick + 1); });
  if (new Set(l.order).size !== 16) throw new Error("duplicate team in order");
}
console.log("slot  odds   #1 got   #2 got   lowest pick");
for (let i = 0; i < 16; i++) {
  console.log(String(i + 1).padStart(4), String(LOTTERY_ODDS[i]).padStart(5), (100 * first[i] / N).toFixed(1).padStart(8), (100 * second[i] / N).toFixed(1).padStart(8), String(worstPick[i]).padStart(10));
}

let fails = 0;
const check = (ok: boolean, what: string) => { if (!ok) fails++; console.log(`  ${ok ? "ok  " : "FAIL"} ${what}`); };
const pct = (a: number[], i: number) => (100 * a[i]) / N;
check(Math.abs(LOTTERY_ODDS.reduce((a, b) => a + b, 0) - 100) < 1e-9, "the odds add up to 100%");
check(Math.abs(pct(first, 0) - 25.5) < 0.5, `the worst club wins #1 25.5% of the time, its 18.5% plus redirects (${pct(first, 0).toFixed(1)}%)`);
check(Array.from({ length: 10 }, (_, i) => i + 1).every((i) => Math.abs(pct(first, i) - LOTTERY_ODDS[i]) < 0.5), "clubs 2-11 win #1 at their published odds");
check([11, 12, 13, 14, 15].every((i) => first[i] === 0) && [12, 13, 14, 15].every((i) => second[i] === 0), "nobody jumps more than 10 spots (12th+ can't win #1, 13th+ can't win #2)");
check(worstPick.every((w, i) => w === Math.min(16, i + 3)), "nobody falls more than two spots");
console.log(fails ? `\n${fails} check(s) failed` : "\nall checks passed");
