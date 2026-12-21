/**
 * Onboarding and help, headlessly: every page in the top bar has help, the
 * first-week checklist ticks off as a new GM goes, tips are remembered and can
 * be turned off, older saves skip the checklist, and the glossary's numbers
 * are the game's own.
 *
 * Run:  node --import tsx scripts/onboarding-check.ts
 */
import { readFileSync } from "node:fs";
const mem = new Map<string, string>();
(globalThis as { localStorage?: unknown }).localStorage = {
  getItem: (k: string) => mem.get(k) ?? null, setItem: (k: string, v: string) => void mem.set(k, v), removeItem: (k: string) => void mem.delete(k),
  clear: () => mem.clear(), key: () => null, length: 0,
};
const { PAGE_HELP, FIRST_WEEK, GLOSSARY } = await import("../src/ui/helpContent.ts");
const { SECTIONS } = await import("../src/ui/TopBar.tsx");
const { useGm } = await import("../src/ui/store.ts");
const { firstWeekDone, firstWeekOver, SETTLED_GAMES } = await import("../src/ui/Onboarding.tsx");
const { getSeason, simWith } = await import("../src/ui/season/seasonSession.ts");
const { simDay } = await import("../src/engine/season/season.ts");
const { capForYear } = await import("../src/engine/contracts.ts");
const { BURIED_ALLOWANCE, CONTRACT_LIMIT } = await import("../src/engine/minors.ts");
const { LTIR_DAYS, LTIR_GAMES, ltirLimit } = await import("../src/engine/medical.ts");
const { deadlineDay } = await import("../src/ui/deskOffice.ts");
const { fmtDay } = await import("../src/engine/season/calendar.ts");

let fails = 0;
const check = (ok: boolean, what: string) => { if (!ok) fails++; console.log(`  ${ok ? "ok  " : "FAIL"} ${what}`); };
const G = () => useGm.getState();

// help for every page
const views = (readFileSync("src/ui/nav.ts", "utf8").match(/export type View = ([^;]+);/)![1].match(/"(\w+)"/g) ?? []).map((v) => v.replace(/"/g, ""));
const missing = views.filter((v) => v !== "help" && !PAGE_HELP[v as keyof typeof PAGE_HELP]);
check(missing.length === 0, `every page has help (${views.length - 1} pages${missing.length ? `; missing: ${missing.join(", ")}` : ""})`);
check(SECTIONS.every((s) => s.items.every((i) => !!PAGE_HELP[i.v])), "every page in the top bar is on the Help page");
check(Object.values(PAGE_HELP).every((h) => h!.what.length > 40 && h!.what.length < 320), "each page's help is a sentence or two, not an essay");

// a new GM's first week
G().setTeam("TOR");
check(G().onboarding.hidden === false && firstWeekDone(G()).size === 0, "a new game starts with the first-week checklist, nothing done");
G().onboard({ step: "visit:team" }); G().onboard({ step: "visit:team" });
check(G().onboarding.done.filter((d) => d === "visit:team").length === 1, "opening a page ticks it off (once)");
const season = getSeason(G().seasonEpoch, G().seasonYear);
simWith((s) => { for (let i = 0; i < 4; i++) simDay(s); });
check(firstWeekDone(G()).has("played"), "playing a game ticks off the first game");
check(!firstWeekOver(G()), "a few games in, the list is still there");
simWith((s) => { while (s.records.TOR.gp < SETTLED_GAMES) simDay(s); });
check(firstWeekOver(G()), `${SETTLED_GAMES} games in, your first week is over and the list goes away by itself`);
for (const st of FIRST_WEEK) G().onboard({ step: st.key });
check(FIRST_WEEK.every((st) => firstWeekDone(G()).has(st.key)), "and the list can be finished");
void season;

// tips
G().onboard({ tip: "team" });
check(G().onboarding.tipsSeen.includes("team") && !G().onboarding.tipsSeen.includes("trades"), "a tip, once seen, stays seen; the others wait");
G().onboard({ tipsOff: true });
check(G().onboarding.tipsOff, "tips can be turned off");
G().onboard({ tipsOff: false, tipsSeen: [] });
check(!G().onboarding.tipsOff && G().onboarding.tipsSeen.length === 0, "and every tip shown again");

// older saves
const merge = useGm.persist.getOptions().merge!;
const old = merge({ teamTri: "TOR", staff: null, aiStaff: {} }, G()) as ReturnType<typeof G>;
check(old.onboarding.hidden === true && old.onboarding.tipsOff === false, "a save from before: no checklist (you're past your first week), but page tips");
const fresh = merge({ teamTri: null }, { ...G(), onboarding: { done: [], hidden: false, tipsSeen: [], tipsOff: false } }) as ReturnType<typeof G>;
check(fresh.onboarding.hidden === false, "a brand-new save gets the checklist");

// the glossary's numbers are the game's
const g = Object.fromEntries(GLOSSARY);
check(g["Salary cap"].includes(`$${capForYear(2026) / 1e6}M`), `the cap: $${capForYear(2026) / 1e6}M`);
check(g["Buried contract"].includes(`$${BURIED_ALLOWANCE / 1e6}M`), `buried allowance: $${BURIED_ALLOWANCE / 1e6}M`);
check(g["LTIR"].includes(`${LTIR_DAYS} days`) && g["LTIR"].includes(`${LTIR_GAMES} games`) && ltirLimit(2026, 104e6) > 0, `LTIR: ${LTIR_DAYS} days and ${LTIR_GAMES} games`);
check(g["50-contract limit"].includes(String(CONTRACT_LIMIT)), `the contract limit: ${CONTRACT_LIMIT}`);
check(g["Trade deadline"].includes("March 1") && fmtDay(2026, deadlineDay(2026)).includes("Mar 1"), "the deadline: March 1");
console.log(fails ? `\n${fails} check(s) failed` : "\nall checks passed");
