/**
 * "Play next game", headlessly: the top bar offers your game on the day of it and on no other day, starts the one the
 * schedule would, offers to pick it up again if you back out, and is done with it once it's played. The same through the
 * playoffs, for as long as your series goes on.
 *
 * Run:  node --import tsx scripts/gameday-check.ts
 */
const mem = new Map<string, string>();
(globalThis as { localStorage?: unknown }).localStorage = {
  getItem: (k: string) => mem.get(k) ?? null, setItem: (k: string, v: string) => void mem.set(k, v), removeItem: (k: string) => void mem.delete(k),
  clear: () => mem.clear(), key: () => null, length: 0,
};
const { useGm } = await import("../src/ui/store.ts");
const { gameDayOf, getSeason, simWith, toDay, leaveLiveGame, finishLiveGame, liveGame } = await import("../src/ui/season/seasonSession.ts");
const { currentDay, simDay, simRegularSeason } = await import("../src/engine/season/season.ts");
const { simPlayoffDay } = await import("../src/engine/season/playoffs.ts");

let fails = 0;
const check = (ok: boolean, what: string) => { if (!ok) fails++; console.log(`  ${ok ? "ok  " : "FAIL"} ${what}`); };
const YOU = "EDM";
useGm.getState().setTeam(YOU);
const season = getSeason(useGm.getState().seasonEpoch, useGm.getState().seasonYear);
const mine = season.schedule.filter((g) => g.homeTri === YOU || g.awayTri === YOU);

console.log("The regular season");
let wrong = 0, on = 0, off = 0;
for (let k = 0; k < 40; k++) {
  const day = currentDay(season), today = mine.find((g) => g.day === day && !g.result), g = gameDayOf(season, YOU);
  if (today) on++; else off++;
  if (!!g !== !!today || (g && today && (g.opp !== (today.homeTri === YOU ? today.awayTri : today.homeTri) || g.home !== (today.homeTri === YOU) || g.begun))) wrong++;
  simWith(simDay);
}
check(wrong === 0 && on > 5 && off > 5, `it's there on the day of a game and not otherwise (${on} days with one, ${off} without)`);

const next = mine.find((g) => !g.result && g.day > currentDay(season))!;
simWith((s) => { const step = toDay(next.day); while (step(s)); });
const at = gameDayOf(season, YOU)!;
check(!!at && at.what === `Game ${mine.indexOf(next) + 1}`, `“Sim to next game” stops where it's offered (${at?.what}, ${at?.home ? "vs" : "at"} ${at?.opp})`);
const lg = at.start()!;
check(!!lg && lg.home === next.homeTri && lg.away === next.awayTri && lg.label.startsWith(`${at.what}, ${at.home ? "home" : "away"}`), "it opens that game, named as the schedule names it");
check(!next.result && currentDay(season) === next.day, "which hasn't been played, and it's still that day");
leaveLiveGame(lg);
check(!!gameDayOf(season, YOU)?.begun && !next.result, "back out, and it's there to pick up");
gameDayOf(season, YOU)!.start(); finishLiveGame();
check(!!next.result && !liveGame() && currentDay(season) > next.day, "play it, and it counts and the day is over");
const after = gameDayOf(season, YOU);
check(!after || (!after.begun && after.what !== at.what), "the button is gone until the next one");

console.log("The playoffs");
simWith(simRegularSeason);
const inSeries = () => season.playoffs!.rounds[season.playoffs!.currentRound].find((s) => (s.high === YOU || s.low === YOU) && !s.winner);
const you2 = season.playoffs!.rounds[0][0].high; // a club that's surely in them
const series = season.playoffs!.rounds[0][0], p = gameDayOf(season, you2)!;
check(!!p && p.home && p.opp === series.low && p.what.endsWith("game 1"), `your series: ${p?.what}, vs ${p?.opp}`);
let bad = 0, nights = 0;
while (season.phase === "playoffs" && nights < 40) { if (!!gameDayOf(season, YOU) !== !!inSeries()) bad++; nights++; simWith((s) => { simPlayoffDay(s); }); }
check(bad === 0, `there every night your series goes on, and not once it's over (${nights} nights)`);
check(gameDayOf(season, YOU) === null, "nothing to play once the Cup is won");

console.log(fails ? `\n${fails} check(s) failed` : "\nAll game day checks passed");
process.exit(fails ? 1 : 0);
