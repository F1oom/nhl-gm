/**
 * The media, headlessly: plays a full season day by day for one club,
 * answering every press conference (cycling through the answers), and reports
 * what was asked, what it did to the room, owner and fans, the beat writers'
 * headlines, and how the fans and any promise counted at the season review.
 *
 * Run:  node --import tsx scripts/press-check.ts [TEAM]
 */
const mem = new Map<string, string>();
(globalThis as { localStorage?: unknown }).localStorage = {
  getItem: (k: string) => mem.get(k) ?? null, setItem: (k: string, v: string) => void mem.set(k, v), removeItem: (k: string) => void mem.delete(k),
  clear: () => mem.clear(), key: () => null, length: 0,
};
const { useGm } = await import("../src/ui/store.ts");
const { getSeason, simWith, myTeamMorale, playPlayoffNight } = await import("../src/ui/season/seasonSession.ts");
const { simDay } = await import("../src/engine/season/season.ts");
const { buildPresser, promiseStakes } = await import("../src/engine/press.ts");

const G = () => useGm.getState();
const team = process.argv[2] ?? "TOR";
let fails = 0;
const check = (ok: boolean, what: string) => { if (!ok) fails++; console.log(`  ${ok ? "ok  " : "FAIL"} ${what}`); };

// every kind builds with a full context
const ctx = { team: "Leafs", coach: "Craig Berube", player: { id: 1, name: "Auston Matthews", last: "Matthews" }, other: { id: 2, name: "Joseph Woll", last: "Woll" }, opp: "Bruins", n: 6, round: "First Round", contender: true, inSpot: true, record: "30-20-5" };
const kinds = ["mediaday", "winstreak", "losestreak", "wantsout", "injury", "goalieslump", "deadline", "serieswin", "eliminated", "missed", "cup"] as const;
check(kinds.every((k) => buildPresser(k, ctx, { id: k, year: 2026, day: 1, when: "Day 1" })?.questions.every((q) => q.options.length === 3)), "every kind of press conference builds, three answers a question");

G().setTeam(team);
const season = getSeason(G().seasonEpoch, G().seasonYear);
let pick = 0;
const answered: string[] = [];
const answerAll = () => {
  for (const p of [...G().press.pending]) {
    p.questions.forEach((q, i) => {
      if (G().press.pending.find((x) => x.id === p.id)?.answers[i] != null) return;
      const j = (p.kind === "mediaday" && i === 0) ? 1 : pick++ % 3; // promise the playoffs on media day
      G().answerPress(p.id, i, j);
      const rec = G().press.done.find((x) => x.id === p.id) ?? G().press.pending.find((x) => x.id === p.id)!;
      const a = rec.applied[i]!;
      answered.push(`${p.when.padEnd(8)} ${p.title}: "${q.options[j].label}" -> fans ${a.fans}, owner ${a.owner}${a.mood ? ", " + a.mood : ""}`);
    });
  }
};
let ducked = false;
while (season.phase === "regular") {
  simWith((s) => simDay(s));
  // let one press conference lapse to see the ducking penalty
  if (!ducked && G().press.pending.length && G().press.pending[0].kind !== "mediaday") {
    const p = G().press.pending[0];
    for (let i = 0; i < 9 && season.phase === "regular"; i++) simWith((s) => simDay(s));
    check(G().press.done.some((x) => x.id === p.id && x.answers.every((a) => a == null)), `ducking "${p.title}" lapses it`);
    check(G().headlines.some((h) => h.id === `h-${p.id}-duck`), "and the papers notice");
    ducked = true;
  }
  if (G().press.pending.some((p) => p.kind !== "mediaday" || p.answers.every((a) => a == null))) {
    const before = myTeamMorale();
    answerAll();
    const after = myTeamMorale();
    const changed = before && after ? [...after].filter(([id, m]) => before.get(id)?.score !== m.score).length : 0;
    if (G().press.boosts.length && changed) answered[answered.length - 1] += `  [${changed} morale scores moved]`;
  }
}
while (season.phase === "playoffs") { playPlayoffNight(); answerAll(); }
answerAll();

console.log(`\n${team}: ${season.records[team].w}-${season.records[team].l}-${season.records[team].otl}`);
console.log(`Press conferences answered:\n  ${answered.join("\n  ")}`);
console.log(`\nFans finished at ${Math.round(G().fans.value)}; owner trust moved ${G().press.trust} by the press (cap 8)`);
check(Math.abs(G().press.trust) <= 8, "press trust stays within the cap");
const games = G().headlines.filter((h) => h.source === "game");
console.log(`${games.length} game stories kept; latest:\n  ${games.slice(0, 6).map((h) => `${h.when}: ${h.text}`).join("\n  ")}`);
check(games.length > 30, "a story for each game (latest kept)");
const review = G().owner.reviews.at(-1);
if (review) {
  console.log(`\nSeason review: ${review.trustBefore} -> ${review.trustAfter}`);
  for (const o of review.outcomes) console.log(`  ${o.met ? "met   " : "missed"} ${o.text} (${o.detail}) ${o.delta > 0 ? "+" : ""}${o.delta}`);
  check(review.outcomes.some((o) => o.text === "Keep the fans on side"), "the fans count at the review");
  check(review.outcomes.some((o) => o.text.startsWith("Make the playoffs, as you guaranteed")), "the media-day promise is judged");
  const judged = review.outcomes.find((o) => o.text.startsWith("Make the playoffs, as you guaranteed")), shown = promiseStakes("playoffs");
  check(!!judged && judged.delta === (judged.met ? shown.win : shown.loss), `and moves trust by what the Owner page showed (${judged?.delta})`);
}
console.log(fails ? `\n${fails} FAILED` : "\nall checks passed");
