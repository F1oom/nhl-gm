/**
 * Keeping a career safe, and what it earns:
 *  - the save (saveStore.ts) where there's no database: reads and writes, the store's state
 *    turned into text only when written, and a full browser reported instead of ignored;
 *  - the built game's offline copy (dist/sw.js): every file of the build listed, the 3D
 *    view left to load on first use;
 *  - GM milestones: each worked out from the record book, in the season it was earned, and
 *    announced once.
 * (The database itself is a browser's; it's checked in the browser.)
 *
 * Run:  node --import tsx scripts/save-check.ts
 */
import { execFileSync } from "node:child_process";
import { readFileSync, readdirSync } from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";

const mem = new Map<string, string>();
let full = false;
(globalThis as { localStorage?: unknown }).localStorage = {
  getItem: (k: string) => mem.get(k) ?? null,
  setItem: (k: string, v: string) => { if (full) throw new DOMException("full", "QuotaExceededError"); mem.set(k, v); },
  removeItem: (k: string) => void mem.delete(k), clear: () => mem.clear(),
  key: (i: number) => [...mem.keys()][i] ?? null, get length() { return mem.size; },
};
const { saveStorage, persistStorage, saveProblem, onSaveProblem, saveHome, openSave } = await import("../src/ui/saveStore.ts");
const { useGm } = await import("../src/ui/store.ts");
const { milestones, ensureMilestones } = await import("../src/ui/milestones.ts");

let fails = 0;
const check = (ok: boolean, what: string) => { if (!ok) fails++; console.log(`  ${ok ? "ok  " : "FAIL"} ${what}`); };

console.log("The save, with no database:");
await openSave();
check(saveHome() === "browser storage", "with no database it stays in localStorage");
saveStorage.setItem("nhl-gm-test", "a");
check(mem.get("nhl-gm-test") === "a" && saveStorage.getItem("nhl-gm-test") === "a", "writes and reads go straight through");
check(saveStorage.length === mem.size && [...Array(saveStorage.length).keys()].some((i) => saveStorage.key(i) === "nhl-gm-test"), "and it lists its keys, for backups");
saveStorage.removeItem("nhl-gm-test");
check(!mem.has("nhl-gm-test"), "and removes them");
let turned = 0;
const ps = persistStorage<{ n: number }>();
ps.setItem("nhl-gm-p", { state: { n: 1 }, version: 0, toJSON() { turned++; return { state: { n: 1 }, version: 0 }; } } as never);
check(turned === 1 && JSON.parse(mem.get("nhl-gm-p")!).state.n === 1, "the store's state is written as text");
check((ps.getItem("nhl-gm-p") as { state: { n: number } }).state.n === 1, "and read back");
let told = 0;
const off = onSaveProblem(() => told++);
full = true;
saveStorage.setItem("nhl-gm-test", "b");
check(!!saveProblem() && /out of space/.test(saveProblem()!) && told === 1, `a full browser is reported, not ignored ("${saveProblem()}")`);
full = false;
saveStorage.setItem("nhl-gm-test", "c");
check(saveProblem() === null && told === 2, "and the warning clears once a save goes through");
off();
saveStorage.removeItem("nhl-gm-test"); saveStorage.removeItem("nhl-gm-p");
check(useGm.getState().teamTri === null && typeof useGm.persist.getOptions().storage?.setItem === "function", "the store saves through it");

console.log("\nThe offline copy:");
// (found from here upward: a worktree uses the main copy's packages)
const vite = path.join(path.dirname(createRequire(import.meta.url).resolve("vite/package.json")), "bin/vite.js");
execFileSync(process.execPath, [vite, "build", "--logLevel", "error"], { stdio: "inherit" });
const sw = readFileSync("dist/sw.js", "utf8");
const list = JSON.parse(sw.match(/const PRECACHE = (\[.*\]);/)![1]) as string[];
const built = readdirSync("dist/assets").map((f) => `assets/${f}`);
check(/const VERSION = "[0-9a-f]{12}";/.test(sw), "the build stamps its version");
check(built.every((f) => list.includes(f)) && ["index.html", "manifest.webmanifest", "icons/icon-512.png", "icons/icon-maskable-512.png"].every((f) => list.includes(f)), `every file of the game is kept (${list.length})`);
check(!list.some((f) => f.startsWith("unity/")) && !list.includes("sw.js"), "the 3D view waits for first use, and the worker doesn't list itself");
check(!list.some((f) => f.startsWith("commentary/")) && readdirSync("dist/commentary").includes("clips.json"), "the commentary's clips wait for it too");
const manifest = JSON.parse(readFileSync("dist/manifest.webmanifest", "utf8"));
check(manifest.display === "standalone" && manifest.icons.some((i: { sizes: string }) => i.sizes === "192x192") && manifest.icons.some((i: { purpose: string }) => i.purpose === "maskable"), "it can be installed: a standalone app with its icons");
check(readFileSync("dist/index.html", "utf8").includes("manifest.webmanifest"), "and the page says so");

console.log("\nMilestones:");
const G = () => useGm.getState();
G().setTeam("WPG");
const review = (year: number, team: string, trustAfter: number, met: boolean[]) =>
  ({ year, team, outcomes: met.map((m, i) => ({ text: `goal ${i}`, met: m, detail: "", delta: 0 })), cupBonus: 0, trustBefore: 60, trustAfter, verdict: "" });
const line = (pts: number, rounds = 0, po = false, cup = false) => ({ w: 40, l: 30, otl: 12, pts, gf: 250, ga: 240, ...(po ? { po: "x", rounds } : {}), ...(cup ? { cup: true } : {}) });
const awards = (o: object = {}) => ({ presidentsTeam: "BOS", presidentsDetail: "", hart: null, artRoss: null, rocket: null, norris: null, vezina: null, ...o });
useGm.setState({
  milestonesSeen: undefined,
  owner: { ...G().owner, jobs: [{ team: "WPG", year: 2026 }, { team: "SEA", year: 2029 }], reviews: [
    review(2026, "WPG", 45, [false, true]), review(2027, "WPG", 70, [true, true]), review(2028, "WPG", 92, [true, false]), review(2029, "SEA", 55, [false]),
  ] },
  history: [
    { year: 2026, champion: "BOS", userTeam: "WPG", userResult: "", awards: awards() as never, teams: { WPG: line(70) } },
    { year: 2027, champion: "COL", userTeam: "WPG", userResult: "", awards: awards({ calder: { team: "WPG", name: "Kid Rookie" } }) as never, teams: { WPG: line(96, 1, true) } },
    { year: 2028, champion: "WPG", userTeam: "WPG", userResult: "", awards: awards({ presidentsTeam: "WPG", gmOfYear: { team: "WPG", name: "You" } }) as never, teams: { WPG: line(112, 4, true, true) } },
    { year: 2029, champion: "DAL", userTeam: "SEA", userResult: "", awards: awards() as never, teams: { SEA: line(80) } },
  ],
  yourTrades: Array.from({ length: 4 }, (_, i) => ({ year: 2027, offseason: false, partner: "SJS", sent: [`a${i}`], received: [`b${i}`], picksSent: 0, picksReceived: 0 })),
  inbox: [],
});
const m = Object.fromEntries(milestones(G()).map((x) => [x.id, x]));
const at = (id: string) => (m[id].earned ? `${m[id].earned!.year} ${m[id].earned!.team}` : "-");
check(at("first-season") === "2026 WPG" && at("playoffs") === "2027 WPG" && at("series") === "2027 WPG", "firsts land in the season they happened");
check(at("turnaround") === "2027 WPG", "missing the playoffs, then making them, is a turnaround");
check(at("final") === "2028 WPG" && at("cup") === "2028 WPG" && at("hundred") === "2028 WPG" && at("presidents") === "2028 WPG", "the Cup season earns the Cup, the Final, 100 points and the Presidents' Trophy");
check(at("all-goals") === "2027 WPG" && at("trust") === "2028 WPG", "the owner's goals and trust count");
check(at("gm-of-year") === "2028 WPG" && at("calder") === "2027 WPG" && m.calder.earned!.note === "Kid Rookie" && at("hart") === "-", "awards count only when they're yours");
check(at("new-club") === "2029 SEA", "taking a second job counts");
check(!m["two-cups"].earned && m["two-cups"].progress?.have === 1 && m.deals.progress?.have === 4 && m.five.progress?.have === 4, "the counted ones show how far along you are (1 of 2 Cups, 4 of 10 trades, 4 of 5 seasons)");
ensureMilestones();
const earnedN = milestones(G()).filter((x) => x.earned).length;
const so = G().inbox.filter((x) => x.kind === "milestone");
check(so.length === 1 && so[0].id === "milestones-so-far" && so[0].title.includes(`${earnedN} earned`), `a career from before milestones gets one note for all it had (${earnedN})`);
ensureMilestones();
check(G().inbox.filter((x) => x.kind === "milestone").length === 1, "and only once");
useGm.setState({ yourTrades: [...G().yourTrades, ...Array.from({ length: 6 }, (_, i) => ({ year: 2029, offseason: true, partner: "VAN", sent: [`c${i}`], received: [`d${i}`], picksSent: 0, picksReceived: 0 }))] });
ensureMilestones();
const deal = G().inbox.find((x) => x.id === "milestone-deals");
check(!!deal && deal.title === "Milestone: Deal maker" && deal.body.includes("2029–30") && deal.body.includes("Vancouver"), `a new one is announced on its own ("${deal?.body}")`);
ensureMilestones();
check(G().inbox.filter((x) => x.kind === "milestone").length === 2, "once");

console.log(fails ? `\n${fails} check(s) failed` : "\nall checks passed");
if (fails) process.exit(1);
