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
