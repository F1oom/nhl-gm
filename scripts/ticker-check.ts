/**
 * The ticker's words (ui/tickerItems.ts) through a whole year: before opening night, in season, in the playoffs, at the
 * draft and in free agency there's always something on it, it matches the league's numbers, and nothing reads wrong.
 *
 * Run:  node --import tsx scripts/ticker-check.ts
 */
const mem = new Map<string, string>();
(globalThis as { localStorage?: unknown }).localStorage = {
  getItem: (k: string) => mem.get(k) ?? null, setItem: (k: string, v: string) => void mem.set(k, v), removeItem: (k: string) => void mem.delete(k),
  clear: () => mem.clear(), key: () => null, length: 0,
};
const { useGm } = await import("../src/ui/store.ts");
const { getSeason, simWith } = await import("../src/ui/season/seasonSession.ts");
const { simRegularSeason, simDay } = await import("../src/engine/season/season.ts");
const { simPlayoffs, simPlayoffDay } = await import("../src/engine/season/playoffs.ts") as Record<string, any>;
const { startOffseason } = await import("../src/ui/reviewOffice.ts");
const { tickerParts } = await import("../src/ui/tickerItems.ts");
let fails = 0, n = 0;
const check = (ok: boolean, what: string) => { n++; if (!ok) fails++; console.log(`  ${ok ? "ok  " : "FAIL"} ${what}`); };
const G = () => useGm.getState();
const say = (x: { bits: unknown[] }) => x.bits.map((b: any) => (typeof b === "string" ? b : b.b ?? "")).filter(Boolean).join(" ");
type Parts = ReturnType<typeof tickerParts>;
const sound = (p: Parts, when: string) => {
  const all = p.flatMap((x) => x.items), keys = p.flatMap((x) => x.items.map((i) => `${x.name}|${i.key}`)), bad = all.filter((x) => !say(x) || /undefined|NaN|null|\b1 (goals|assists|weeks|offers)\b/.test(say(x)));
  check(all.length > 0 && !bad.length && new Set(keys).size === keys.length && new Set(p.map((x) => x.name)).size === p.length, `${when}: ${p.length} parts (${p.map((x) => x.name).join("; ")}), ${all.length} items, all read right${bad.length ? `; not: ${bad.map(say).join(" / ")}` : ""}`);
};
const part = (p: Parts, name: string) => p.find((x) => x.name.startsWith(name))?.items ?? [];

G().setTeam("BOS"); G().ensureCapCompliance();
const season = getSeason(G().seasonEpoch, G().seasonYear);
let p = tickerParts(G(), season);
sound(p, "before opening night"); check(!part(p, "Scores").length && part(p, "Next up").length > 0, "no scores yet, but the first games are on it");
simWith((s) => { for (let i = 0; i < 70; i++) simDay(s); });
p = tickerParts(G(), season); sound(p, "in season");
const lead = Object.values(season.playerStats).filter((x) => x.pos !== "G").sort((a, b) => b.p - a.p)[0];
check(say(part(p, "Leaders")[0]).endsWith(` ${lead.p}`), `the points leader's right (${say(part(p, "Leaders")[0])})`);
const last = season.schedule[season.nextGame - 1].day, played = season.schedule.filter((g) => g.day === last && g.result);
check(part(p, "Scores").length === played.length && played.every((g) => part(p, "Scores").some((x) => say(x).includes(`${g.homeTri} ${g.result!.homeGoals}`) && say(x).includes(`${g.awayTri} ${g.result!.awayGoals}`))), `every score of the last night played (${played.length})`);
const yours = part(p, "Scores").findIndex((x) => x.yours); check(yours <= 0, "your game comes first");
check(part(p, "Standings").length === 4 && part(p, "Bruins").length >= 2, "four divisions, and your own club");
const t0 = performance.now(); for (let i = 0; i < 10; i++) tickerParts(G(), season); const ms = (performance.now() - t0) / 10; check(ms < 40, `quick to put together (${ms.toFixed(1)} ms)`);
simWith((s) => simRegularSeason(s)); p = tickerParts(G(), season); sound(p, "the season's over");
if (simPlayoffDay) { simWith((s) => { for (let i = 0; i < 4; i++) simPlayoffDay(s); }); p = tickerParts(G(), season); sound(p, "in the first round"); check(part(p, "First round").length === 8, "all eight series"); }
simWith((s) => simPlayoffs(s)); p = tickerParts(G(), season); sound(p, "the Cup's won"); check(say(part(p, "Stanley Cup")[0]).includes("win the Stanley Cup"), "and who won it comes first");
startOffseason(season); p = tickerParts(G(), null); sound(p, "before the draft");
G().draftSimRest(); p = tickerParts(G(), null); sound(p, "after the draft"); check(p.some((x) => / draft$/.test(x.name)), "with the latest picks");
G().openFreeAgency(); sound(tickerParts(G(), null), "in free agency");
G().startNextSeason(); sound(tickerParts(G(), getSeason(G().seasonEpoch, G().seasonYear)), "the next season");
console.log(`\n${n - fails} of ${n} passed.`);
if (fails) process.exit(1);
