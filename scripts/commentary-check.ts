/**
 * The commentary calls what happened and nothing else: over a few hundred games, every goal is called once, by a line that's
 * true of it; hat tricks, overtime, shootouts and the Cup get theirs; no caption is missing a name or gives away what
 * hasn't been shown; a goal cuts off a save and never the other way round; lines seldom come round again; and the voice's
 * lines name nobody. docs/commentary-lines.md is up to date with the script.
 */
import { readFileSync } from "node:fs";
const mem = new Map<string, string>();
(globalThis as { localStorage?: unknown }).localStorage = { getItem: (k: string) => mem.get(k) ?? null, setItem: (k: string, v: string) => void mem.set(k, v), removeItem: (k: string) => void mem.delete(k), clear: () => mem.clear(), key: () => null, length: 0 };
const { LEAGUE } = await import("../src/ui/league.ts");
const { buildSimTeam } = await import("../src/engine/roster.ts");
const { simulateGame } = await import("../src/engine/sim/engine.ts");
const { level } = await import("../src/ui/commentaryVoice.ts");
const { Booth, Caller, fill, pickLine, sayable } = await import("../src/ui/commentary.ts");
const { MOMENTS, SCRIPT, lineId } = await import("../src/ui/commentaryLines.ts");
const { page } = await import("./commentary-lines.ts");
type Call = import("../src/ui/commentary.ts").Call;
type GameEvent = import("../src/engine/sim/events.ts").GameEvent;
let failed = 0;
const check = (ok: boolean, what: string) => { console.log(`  ${ok ? "ok  " : "FAIL"} ${what}`); if (!ok) failed++; };
let seed = 7; const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);

const team = (t: string) => buildSimTeam(LEAGUE.players, LEAGUE.teams.find((x) => x.tri === t)!), tris = LEAGUE.teams.map((t) => t.tri);
const surname = new Map(LEAGUE.players.map((p) => [p.id, p.name.split(" ").slice(1).join(" ") || p.name]));
const short = (t: string) => `the ${LEAGUE.teams.find((x) => x.tri === t)!.short}`;
const names = (home: string, away: string) => ({ home, away, player: (id: number) => surname.get(id) ?? `#${id}`, club: short });

const N = 300, texts: string[] = [], ids: string[] = [], picked = new Map<string, number>(), seenMoments = new Set<string>();
let goals = 0, goalCalls = 0, untrue = 0, hats = 0, hatCalls = 0, ot = 0, otCalls = 0, so = 0, soCalls = 0, ends = 0, early = 0, sameTwice = 0; const wrong: string[] = [];
for (let k = 0; k < N; k++) {
  const home = tris[k % 32], away = tris[(k + 1 + (k % 13)) % 32], res = simulateGame(team(home), team(away), 4000 + k), ev = res.events;
  const caller = new Caller({ home, away }), by = new Map<number, number>(), score: Record<string, number> = { [home]: 0, [away]: 0 }; let inGame: string[] = [];
  for (let i = 1; i <= ev.length; i++) {
    const e = ev[i - 1], calls: Call[] = caller.read(ev.slice(0, i));
    if (calls.length > 2) early++;
    for (const c of calls) {
      const got = pickLine(c, rnd, picked); if (!got) { wrong.push(`no line for ${c.moments.join()}`); continue; }
      const line = SCRIPT[got.moment].lines[got.i], text = fill(line.cap, c, names(home, away)); texts.push(text); ids.push(got.id); inGame.push(got.id); seenMoments.add(got.moment);
      if (e.type === "goal") {
        const mine = score[e.team], theirs = score[e.team === home ? away : home], bad =
          (got.moment === "goal.open" && mine + theirs > 0) || (got.moment === "goal.tie" && mine + 1 !== theirs) || (got.moment === "goal.lead" && (mine !== theirs || mine === 0)) || (got.moment === "goal.pp" && e.strength !== "PP") ||
          (got.moment === "goal.sh" && e.strength !== "PK") || ((got.moment === "goal.empty") !== !!(e.emptyNet && e.period <= 3)) || ((got.moment === "goal.ot") !== (e.period > 3) && got.moment !== "hat") || (got.moment === "goal.slap" && e.shotType !== "slap") || (got.moment === "goal.rush" && !e.rush) || (got.moment === "goal.rebound" && !e.rebound);
        if (bad && !(got.moment === "hat" && e.emptyNet)) { untrue++; wrong.push(`${text} (${got.moment})`); }
        if (got.moment === "hat") hatCalls++; else goalCalls++;
        if (got.moment === "goal.ot") otCalls++;
      }
      if (got.moment === "so.win") soCalls++;
      if (e.type === "gameEnd") ends++;
    }
    if (e.type === "goal") { if (!e.awarded) goals++; score[e.team]++; if (e.period > 3) ot++; const n = (by.get(e.scorer) ?? 0) + 1; by.set(e.scorer, n); if (n === 3) hats++; }
  }
  if (res.endedIn === "SO") so++;
  const big = inGame.filter((x) => x.startsWith("goal") || x.startsWith("save")); if (big.some((x, i) => big.indexOf(x) !== i && i - big.lastIndexOf(x, i - 1) < 8)) sameTwice++;
}
check(goalCalls === goals, `every goal is called, once (${goalCalls} of ${goals})`);
check(untrue === 0, `and by a line that's true of it${wrong.length ? `: ${wrong.slice(0, 4).join(" | ")}` : ""}`);
check(hatCalls === hats && hats > 5, `every hat trick (${hatCalls} of ${hats})`);
check(otCalls === ot && ot > 20 && soCalls === so && so > 5, `every overtime winner (${otCalls}) and shootout (${soCalls})`);
check(ends === N - ot, `the final horn, but for the games an overtime goal ended (${ends})`);
check(early === 0, "never a pile of calls for one event");
check(wrong.length === 0, "there's always a line that fits");
const odd = texts.filter((t) => /[{}#]|undefined|NaN|\s{2}|\s[.,!?]|^\s|the the/i.test(t) || !/^[\p{Lu}\d]|^(van|de|von) /u.test(t));
check(odd.length === 0, `${texts.length} captions, every name in its place${odd.length ? `: ${odd[0]}` : ""}`);
const longest = texts.reduce((a, b) => (b.length > a.length ? b : a));
check(longest.length <= 100, `the longest is ${longest.length} letters: "${longest}"`);
check(sameTwice < N * 0.02, `a goal or save line hardly ever comes round again within eight (${sameTwice} of ${N} games)`);

// the rare ones, by hand
const base = { clock: 3600, period: 3 } as const, H = "EDM", A = "TOR", pid = LEAGUE.players[0].id;
const ends3 = [{ clock: 0, period: 1, type: "periodStart", label: "" }, { clock: 900, period: 1, type: "goal", team: H, scorer: pid, assists: [], goalie: pid, strength: "EV" }, { ...base, type: "gameEnd", winner: H }] as GameEvent[];
const won = new Caller({ home: H, away: A }).read(ends3, H).at(-1)!;
check(won.moments[0] === "cup" && won.who.club === H, "the Cup is called for whoever won it");
check(new Caller({ home: H, away: A }).read(ends3).at(-1)!.moments[0] === "final.close", "a lead held to the end is a close one");
check(new Caller({ home: H, away: A }, 1000).read(ends3).length === 1, "a game picked up partway through doesn't call what you'd seen");
for (const m of MOMENTS) SCRIPT[m].lines.forEach((line, i) => { const c: Call = { moments: [m], needs: ["clean", "close", "tight", "again", "minor", "short"], who: { scorer: pid, shooter: pid, goalie: pid, offender: pid, other: pid, club: H, opp: A }, score: [3, 2], big: 1, keep: 1, wait: 0 }; const t = fill(line.cap, c, names(H, A)); if (/[{}]|undefined/.test(t)) { failed++; console.log(`  FAIL ${lineId(m, i)}: ${t}`); } });

// who gets the air
const mk = (m: import("../src/ui/commentaryLines.ts").Moment, big: number, keep: number): Call => ({ moments: [m], needs: [], who: { scorer: pid, shooter: pid, goalie: pid, club: H, opp: A }, score: [1, 0], big, keep, wait: 0 });
const booth = () => new Booth(names(H, A), () => 3, rnd, new Map());
let b = booth(); b.add([mk("save", 1, 0.5)], 0); b.step(0); b.add([mk("goal", 6, 6)], 1);
check(b.step(1)?.moment === "goal", "a goal cuts off a save");
b.add([mk("save", 1, 0.5)], 1.5);
check(b.step(1.5)?.moment === "goal" && b.step(4.1) === null, "a save doesn't cut off a goal, and is let go when it's old");
b = booth(); b.add([mk("goal", 6, 6), mk("hat", 4, 12)], 0);
check(b.step(0)?.moment === "goal" && b.step(3.1)?.moment === "hat", "a hat trick waits for its goal's line");

// out loud: only what there's a clip of, and time for
const only = new Set(["goal-3"]), v = new Booth(names(H, A), () => 4, rnd, new Map(), (id) => only.has(id));
v.add([mk("goal", 6, 6)], 0); check(v.step(0)?.id === "goal-3", "in 3D it says the line there's a clip of");
v.add([mk("cup", 7, 20)], 1); check(v.step(1)?.id === "goal-3", "and says nothing, cutting nobody off, where there isn't one");
const says = (speed: number) => [mk("p1", 2, 4), mk("save", 1, 1), mk("penalty", 3, 3), mk("end1", 4, 6), mk("hat", 4, 9), mk("goal", 6, 6)].filter((c) => sayable(c, speed)).map((c) => c.moments[0]).join();
check(says(1) === "p1,save,penalty,end1,hat,goal" && says(2) === says(1) && says(4) === "penalty,end1,hat,goal" && says(16) === "end1,hat,goal", "the faster the game, the less it says");
const wave = (loud: number, quiet: number) => Float32Array.from({ length: 8000 }, (_, i) => (i < quiet ? 0 : loud * Math.sin(i / 5))), soft = level(wave(0.1, 0), 8000), hard = level(wave(0.6, 0), 8000);
check(Math.abs(0.1 * soft.gain - 0.6 * hard.gain) < 0.01 && Math.abs(level(wave(0.5, 4000), 8000).from - 0.47) < 0.01, "a quiet clip and a loud one come out the same, and start on the first word");

// the script itself
const all = MOMENTS.flatMap((m) => SCRIPT[m].lines);
check(new Set(all.map((x) => x.say)).size === all.length && new Set(all.map((x) => x.cap)).size === all.length, `${all.length} lines, no two the same`);
const nicknames = LEAGUE.teams.map((t) => t.short);
check(all.every((x) => !/[{}]/.test(x.say) && !nicknames.some((n) => new RegExp(`\\b${n}\\b`).test(x.say))), "the voice's lines name no players or clubs");
check(all.every((x) => x.say.length <= 75), "and they're short");
check(readFileSync("docs/commentary-lines.md", "utf8").replace(/\r\n/g, "\n") === page(), "docs/commentary-lines.md is the script as it is now (else run scripts/commentary-lines.ts)");
console.log(`  (moments heard: ${[...seenMoments].length} of ${MOMENTS.length}; not heard: ${MOMENTS.filter((m) => !seenMoments.has(m)).join(", ")})`);
if (failed) { console.log(`${failed} check(s) failed`); process.exit(1); }
console.log("all checks passed");
