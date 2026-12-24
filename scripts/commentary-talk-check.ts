/**
 * The second commentator only says what's so. Whole games are played through on the clock, at several speeds: every goal
 * gets a word after it that's true of it; a chat only comes up while play's stopped, about something that holds (worked
 * out here a second way), never twice on a subject, and not in overtime; a goal cuts it off. What's said about the season
 * matches the standings and the playoff bracket. And the voice's lines name nobody.
 */
const mem = new Map<string, string>();
(globalThis as { localStorage?: unknown }).localStorage = { getItem: (k: string) => mem.get(k) ?? null, setItem: (k: string, v: string) => void mem.set(k, v), removeItem: (k: string) => void mem.delete(k), clear: () => mem.clear(), key: () => null, length: 0 };
const { LEAGUE } = await import("../src/ui/league.ts");
const { buildSimTeam } = await import("../src/engine/roster.ts");
const { simulateGame } = await import("../src/engine/sim/engine.ts");
const { deadBefore } = await import("../src/engine/choreo/choreo.ts");
const { createSeason, simDay } = await import("../src/engine/season/season.ts");
const { createPlayoffs, homeOf } = await import("../src/engine/season/playoffs.ts");
const { Booth, Caller, Talker, fill } = await import("../src/ui/commentary.ts");
const { CHATS, REACTED, REACTIONS, SUBJECTS } = await import("../src/ui/commentaryTalk.ts");
const { leagueTopics } = await import("../src/ui/leagueTalk.ts");
type GameEvent = import("../src/engine/sim/events.ts").GameEvent; type Call = import("../src/ui/commentary.ts").Call; type Subject = import("../src/ui/commentaryTalk.ts").Subject;
let failed = 0;
const check = (ok: boolean, what: string) => { console.log(`  ${ok ? "ok  " : "FAIL"} ${what}`); if (!ok) failed++; };
let seed = 11; const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
const team = (t: string) => buildSimTeam(LEAGUE.players, LEAGUE.teams.find((x) => x.tri === t)!), tris = LEAGUE.teams.map((t) => t.tri);
const surname = new Map(LEAGUE.players.map((p) => [p.id, p.name.split(" ").slice(1).join(" ") || p.name]));
const names = (home: string, away: string) => ({ home, away, player: (id: number) => surname.get(id) ?? `#${id}`, club: (t: string) => `the ${LEAGUE.teams.find((x) => x.tri === t)!.short}` });

/** Whether a subject holds, from the events shown so far (not the way commentary.ts works it out). */
function holds(s: Subject, ev: readonly GameEvent[], home: string, away: string): boolean {
  const goals = ev.filter((e) => e.type === "goal"), of = (t: string) => goals.filter((g) => g.team === t).length, h = of(home), a = of(away), m = Math.abs(h - a);
  const start = ev.filter((e) => e.type === "periodStart").at(-1)!, into = ev.at(-1)!.clock - start.clock, p = start.period, ended = ev.filter((e) => e.type === "periodEnd").length;
  const on = (t: string) => ev.filter((e) => (e.type === "goal" || (e.type === "shot" && e.result === "save")) && e.team === t).length;
  const worst = (t: string) => { let d = 0, w = 0; for (const g of goals) { d += g.team === t ? -1 : 1; w = Math.max(w, d); } return w; };
  switch (s) {
    case "start": return !goals.length && ended === 0 && into < 480;
    case "break1": return ended === 1; case "break2": return ended === 2; case "breakOt": return ended === 3 && m === 0;
    case "scoreless": return !goals.length && (ended > 0 || into >= 720); case "even": return m === 0 && h > 0 && ended > 0;
    case "close": return p === 3 && m === 1; case "late": return p === 3 && m === 1 && 1200 - into <= 300 && 1200 - into > 180;
    case "two": return m === 2 && ended > 0; case "far": return m >= 3 && ended > 0;
    case "back": return (worst(home) >= 2 && h >= a) || (worst(away) >= 2 && a >= h);
    case "shots": return (on(home) - on(away) >= 12 && h <= a) || (on(away) - on(home) >= 12 && a <= h);
    case "goalie": return Math.max(on(home) - h, on(away) - a) >= 24; case "quiet": return on(home) + on(away) <= 15;
    case "goals": return goals.length >= 7; case "box": return ev.filter((e) => e.type === "penalty" && !e.kind).length >= 7;
    case "hits": return ev.filter((e) => e.type === "hit").length >= 28; case "pair": return goals.some((g) => goals.filter((x) => x.scorer === g.scorer).length === 2);
    default: return false;
  }
}

/** A game watched from start to finish at a speed, a tenth of a second at a time. */
function watch(home: string, away: string, s: number, speed: number, written = true) {
  const ev = simulateGame(team(home), team(away), s).events, at: number[] = [], stops: [number, number][] = []; let dead = 0;
  ev.forEach((e, i) => { if (e.type === "faceoff" && i > 0 && ev[i - 1] && e.clock > 0) { const d = deadBefore(ev, i); stops.push([e.clock + dead, e.clock + dead + d]); dead += d; } at.push(e.clock + dead); });
  const caller = new Caller({ home, away }), booth = new Booth(names(home, away), undefined, rnd), talker = new Talker({ home, away }, [], rnd);
  let n = 0, was: ReturnType<typeof booth.step> = null; const waiting: { c: Call; due: number }[] = [], said: { id: string; by: string; text: string; for: number; whole: boolean; calls: string }[] = [], bad: string[] = [], chats: string[] = []; let from = 0, score: [number, number] = [0, 0], lastGoal = "";
  const end = at[at.length - 1] / speed + 12;
  for (let t = 0; t < end; t += 0.1) {
    const show = t * speed; while (n < ev.length && at[n] <= show) { const e = ev[n]; if (e.type === "goal") { score = e.team === home ? [score[0] + 1, score[1]] : [score[0], score[1] + 1]; lastGoal = e.type; } n++; }
    const seen = ev.slice(0, n), stop = stops.some(([p, q]) => show >= p && show < q), over = n === ev.length;
    if (n > caller.count) for (const c of caller.read(seen)) waiting.push({ c, due: show + c.wait });
    const ready = waiting.filter((w) => (show >= w.due || over) && !(w.c.drop && stop)); if (ready.length) { for (const w of ready) waiting.splice(waiting.indexOf(w), 1); booth.add(ready.map((w) => w.c), t); }
    let on = booth.step(t);
    if (!on && stop && !over) {
      const chat = talker.next(seen, t, show);
      if (chat) { const subject = chat.id.slice(5).replace(/-\d+$/, "") as Subject; chats.push(subject); if (!holds(subject, seen, home, away)) bad.push(`${subject} at ${seen.at(-1)!.clock}`); if (seen.some((e) => e.period > 3 && e.type === "periodStart")) bad.push("a chat in overtime"); on = booth.chat(chat, score, t, !written); }
    }
    if (on !== was) { if (was) { const x = said.at(-1)!; x.for = t - from; x.whole = t >= was.until - 0.15; } if (on) said.push({ id: on.id, by: on.by, text: on.text, for: 0, whole: false, calls: lastGoal }); from = t; was = on; }
  }
  return { ev, said, bad, chats };
}

console.log("Games, watched through:");
const texts: string[] = [], heard = new Set<string>();
for (const [speed, games] of [[16, 40], [4, 6], [1, 3]] as const) {
  let goals = 0, words = 0, chats = 0, cut = 0, twice = 0; const bad: string[] = [];
  for (let k = 0; k < games; k++) {
    const r = watch(tris[(k * 3) % 32], tris[(k * 3 + 7) % 32], 7000 + speed * 100 + k, speed);
    goals += r.ev.filter((e) => e.type === "goal").length; words += r.said.filter((x) => x.id.startsWith("re.goal")).length; chats += r.chats.length; bad.push(...r.bad); if (new Set(r.chats).size !== r.chats.length) twice++;
    const turns = r.said.filter((x) => x.id.startsWith("chat.")); cut += r.chats.length - turns.filter((x) => x.id.endsWith(".2") && x.whole).length;
    for (const x of r.said) { texts.push(x.text); heard.add(x.id); }
  }
  check(!bad.length, `${speed}×: what they chat about is so${bad.length ? `: ${bad.slice(0, 3).join(" | ")}` : ""}, and nobody chats in overtime`);
  check(!twice, `${speed}×: never twice on one subject in a game`);
  check(words >= goals * 0.8, `${speed}×: a word after nearly every goal (${words} of ${goals})`);
  check(chats / games >= 3 && chats / games <= 20 && cut <= chats * 0.3, `${speed}×: ${(chats / games).toFixed(1)} chats a game, ${cut} of ${chats} cut off`);
}
const odd = texts.filter((t) => /[{}#]|undefined|NaN|\s{2}|\s[.,!?]|^\s|the the|\b(1|0) (saves|straight)/i.test(t));
check(!odd.length, `${texts.length} captions, every name in its place${odd.length ? `: ${odd[0]}` : ""}`);
const long = texts.reduce((p, q) => (q.length > p.length ? q : p)); check(long.length <= 100, `the longest is ${long.length} letters: "${long}"`);

console.log("\nA word after a goal is true of it:");
{
  let bad = 0, n = 0; const H = "BOS", A = "TOR";
  for (let k = 0; k < 150; k++) {
    const ev = simulateGame(team(H), team(A), 9000 + k).events, c = new Caller({ home: H, away: A }), score: Record<string, number> = { [H]: 0, [A]: 0 };
    for (let i = 1; i <= ev.length; i++) {
      const e = ev[i - 1], calls = c.read(ev.slice(0, i)); if (e.type !== "goal") continue;
      const lead = score[e.team] + 1 - score[e.team === H ? A : H]; score[e.team]++;
      for (const x of calls) { const b = new Booth(names(H, A), () => 1, rnd, new Map()); b.add([{ ...x, react: 1 }], 0); b.step(0); const w = b.step(1.01); if (!w || w.by !== "talk") continue; n++;
        const s = w.say; if ((/want that|would like that/.test(s) && e.danger !== "low") || (/Not much/.test(s) && e.danger !== "high") || (/the pass/.test(s) && !e.assists.length) || (/on his own/.test(s) && e.assists.length) || (/breaks it open/.test(s) && lead < 3) || (/first one/.test(s) && score[H] + score[A] !== 1) || (/ourselves/.test(s) && lead !== 0) || (/chase/.test(s) && lead !== 1) || (/extra man/.test(s) && e.strength !== "PK") || (/price/.test(s) && e.strength !== "PP") || (/feet wide/.test(s) && x.moments[0] !== "hat") || (/end it/.test(s) && e.period <= 3)) bad++; }
    }
  }
  check(!bad && n > 500, `${n} words after goals, ${bad} untrue`);
}

console.log("\nWho gives way:");
const pid = LEAGUE.players[0].id, mk = (m: import("../src/ui/commentaryLines.ts").Moment, big: number, react = 0): Call => ({ moments: [m], needs: [], who: { scorer: pid, shooter: pid, goalie: pid, offender: pid, club: "EDM", opp: "TOR" }, score: [1, 0], big, keep: 6, wait: 0, react });
const chat = { id: "chat.even-1", turns: CHATS.even.chats[0], who: {} };
let b = new Booth(names("EDM", "TOR"), () => 3, rnd, new Map());
b.chat(chat, [1, 1], 0); check(b.step(3.1)?.by === "talk" && b.step(6.2) === null, "a question, then its answer, then quiet");
b.chat(chat, [1, 1], 10); b.add([mk("save", 1)], 11); check(b.step(11)?.id === "chat.even-1.1", "written out, a save doesn't cut a chat off");
b.add([mk("goal", 6, 0)], 12); check(b.step(12)?.moment === "goal" && b.step(15.1)?.by !== "talk", "a goal does, and it isn't picked up again");
b = new Booth(names("EDM", "TOR"), () => 6, rnd, new Map()); b.chat(chat, [1, 1], 0, true); b.add([mk("save", 1)], 1); check(b.step(1)?.moment === "save", "out loud, a save cuts it off");
b = new Booth(names("EDM", "TOR"), () => 3, rnd, new Map()); b.add([mk("goal", 6, 1), mk("hat", 4, 1)], 0); b.step(0); check(b.step(3.1)?.moment === "hat" && b.step(6.2)?.id === "re.hat-1", "a hat trick's call comes before the word on it");
b = new Booth(names("EDM", "TOR"), () => 3, rnd, new Map(), (id) => !id.startsWith("re.")); b.add([mk("goal", 6, 1)], 0); b.step(0); check(b.step(3.1) === null, "nothing's said out loud that has no clip");
check(new Talker({ home: "EDM", away: "TOR" }, [], rnd, new Map(), () => false).next([{ clock: 0, period: 1, type: "periodStart", label: "" }] as GameEvent[], 0, 0) === null, "chats too");

check(fill(CHATS.skid.chats[0][0].cap, { who: { club: "TBL", opp: "BUF", n: 4 }, score: [0, 0] }, names("BUF", "TBL")) === "It's been four straight losses for the Lightning." && fill("{n}", { who: { n: 31 }, score: [0, 0] }, names("BUF", "TBL")) === "31", "small numbers are written as words");

console.log("\nThe season:");
{
  const s = createSeason(LEAGUE.players, LEAGUE.teams, 2026, 5), found = new Set<Subject>(); let bad = 0, asked = 0, prev = 0;
  const look = () => { const pts = tris.map((t) => s.records[t].pts);
    for (let i = 0; i < 32; i += 2) { const h = tris[i], a = tris[i + 1], H = s.records[h], A = s.records[a]; asked++;
      for (const t of leagueTopics(s, h, a, false, i === 0 ? 80 : 20)) { found.add(t.subject); const c = t.who.club ? s.records[t.who.club] : null;
        const ok = t.subject === "rivals" ? i === 0 : t.subject === "streak" ? c!.streak === t.who.n && c!.streak >= 4 : t.subject === "skid" ? c!.streak === -t.who.n! && c!.streak <= -4 : t.subject === "best" ? c!.pts === Math.max(...pts) : t.subject === "bottom" ? c!.pts === Math.min(...pts) : t.subject === "early" ? H.gp < 10 && A.gp < 10
          : t.subject === "race" ? c!.gp >= 60 : t.subject === "contenders" ? Math.min(H.gp, A.gp) >= 30 && [H, A].every((r) => tris.filter((x) => LEAGUE.teams.find((y) => y.tri === x)!.conference === LEAGUE.teams.find((y) => y.tri === r.tri)!.conference && s.records[x].pts > r.pts).length < 12)
          : t.subject === "leader" ? Object.values(s.playerStats).every((p) => p.p < t.who.n! || p.id === t.who.scorer) : false;
        if (!ok) { bad++; console.log("   ", t); } } } };
  while (s.phase === "regular") { simDay(s); const g = s.records[tris[0]].gp; if (g >= prev + 6) { prev = g; look(); } }
  look();
  check(!bad, `${asked} games' worth of talk about the standings, all of it so`);
  check(["streak", "skid", "rivals", "best", "bottom", "race", "early", "contenders", "leader"].every((x) => found.has(x as Subject)), `every subject comes up over a season (${[...found].join(", ")})`);
  const po = createPlayoffs(s), x = po.rounds[0][0], P = { ...s, playoffs: po }, tell = (h: number, l: number) => { x.highWins = h; x.lowWins = l; return leagueTopics(P, homeOf(x, h + l), x.low === homeOf(x, h + l) ? x.high : x.low, true, 0); };
  const say = (h: number, l: number) => tell(h, l).map((t) => t.subject).join();
  check(say(0, 0) === "playoffs" && say(1, 1) === "playoffs,level" && say(3, 3) === "playoffs,seven" && say(3, 1) === "playoffs,elimination" && tell(3, 1).at(-1)!.who.club === x.low && tell(2, 3).at(-1)!.who.club === x.high, "a series is told as it stands");
  po.rounds = [[], [], [], [x]]; check(say(2, 0) === "playoffs,cupFinal", "and the Final is the Final");
}

console.log("\nThe script:");
const lines = [...REACTED.flatMap((m) => REACTIONS[m]!.lines), ...SUBJECTS.flatMap((s) => CHATS[s].chats.flat())];
check(new Set(lines.map((x) => x.say)).size === lines.length, `${lines.length} lines, no two the same`);
const nicknames = LEAGUE.teams.map((t) => t.short);
check(lines.every((x) => !/[{}]/.test(x.say) && !nicknames.some((n) => new RegExp(`\\b${n}\\b`).test(x.say)) && x.say.length <= 75), "the voice's lines are short, and name no players or clubs");
check(SUBJECTS.every((s) => CHATS[s].chats.every((c) => c.length === 2 && c[0].by === "call" && c[1].by === "talk")), "every chat is a question and an answer");
console.log(`  (heard in those games: ${[...heard].filter((x) => x.startsWith("re.")).length} of ${REACTED.flatMap((m) => REACTIONS[m]!.lines).length} reactions, ${new Set([...heard].filter((x) => x.startsWith("chat.")).map((x) => x.replace(/\.\d$/, ""))).size} chats)`);
if (failed) { console.log(`${failed} check(s) failed`); process.exit(1); }
console.log("all checks passed");
