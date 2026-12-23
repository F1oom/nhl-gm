/**
 * Backing up a career: a backup holds every "nhl-gm-" key and nothing else, a bad file is
 * turned away with a reason, and loading one replaces the save, which the store then
 * reads back as the same career.
 *
 * Run:  node --import tsx scripts/backup-check.ts
 */
const mem = new Map<string, string>();
const storage = {
  getItem: (k: string) => mem.get(k) ?? null, setItem: (k: string, v: string) => void mem.set(k, v), removeItem: (k: string) => void mem.delete(k),
  clear: () => mem.clear(), key: (i: number) => [...mem.keys()][i] ?? null, get length() { return mem.size; },
};
(globalThis as { localStorage?: unknown }).localStorage = storage;
const { useGm } = await import("../src/ui/store.ts");
const { getSeason, saveSeason } = await import("../src/ui/season/seasonSession.ts");
const { makeBackup, readBackup, restoreBackup, summarize, backupFileName, MAIN_KEY, BACKUP_AT_KEY } = await import("../src/ui/backup.ts");

let fails = 0;
const check = (ok: boolean, what: string) => { if (!ok) fails++; console.log(`  ${ok ? "ok  " : "FAIL"} ${what}`); };
const G = () => useGm.getState();

// a career: Winnipeg, a season under way, plus some things that aren't ours
G().setTeam("WPG");
getSeason(G().seasonEpoch, G().seasonYear);
saveSeason();
mem.set("nhl-gm-rink-dim", "3d");
mem.set(BACKUP_AT_KEY, "2026-01-01T00:00:00.000Z");
mem.set("some-other-site", "keep me");

const b = makeBackup(storage, new Date("2026-12-15T12:00:00Z"));
const keys = Object.keys(b.keys).sort();
console.log("  backed up:", keys.join(", "));
check(keys.includes(MAIN_KEY) && keys.includes("nhl-gm-season-v1") && keys.includes("nhl-gm-rink-dim"), "a backup has the front office, the season and the view settings");
check(!keys.includes("some-other-site") && !keys.includes(BACKUP_AT_KEY), "and nothing that isn't the game's save");
const s = summarize(b);
check(s.club === "Winnipeg Jets" && s.season === `${G().seasonYear}–${String((G().seasonYear + 1) % 100).padStart(2, "0")}`, `it says what's in it: ${s.club}, ${s.season}`);
check(backupFileName(b) === `nhl-gm-WPG-${s.season?.replace("–", "-")}-2026-12-15.json`, `and is named for it: ${backupFileName(b)}`);

// bad files are turned away, each with a reason
const text = JSON.stringify(b);
const bad: [string, string][] = [
  ["not JSON", "{oops"],
  ["another app's file", JSON.stringify({ ...b, app: "other" })],
  ["a newer format", JSON.stringify({ ...b, format: 2 })],
  ["no front office", JSON.stringify({ ...b, keys: { "nhl-gm-rink-dim": "3d" } })],
  ["a club that doesn't exist (B-04)", (() => { const m = JSON.parse(b.keys[MAIN_KEY]); m.state.teamTri = "ZZZ"; return JSON.stringify({ ...b, keys: { ...b.keys, [MAIN_KEY]: JSON.stringify(m) } }); })()],
  ["a season out of range", (() => { const m = JSON.parse(b.keys[MAIN_KEY]); m.state.seasonYear = -4; return JSON.stringify({ ...b, keys: { ...b.keys, [MAIN_KEY]: JSON.stringify(m) } }); })()],
  ["a key that isn't ours", JSON.stringify({ ...b, keys: { ...b.keys, "evil": "x" } })],
  ["an unreadable front office", JSON.stringify({ ...b, keys: { ...b.keys, [MAIN_KEY]: "{oops" } })],
];
for (const [what, t] of bad) { const r = readBackup(t); check(!r.ok && r.why.length > 10, `turned away: ${what}${r.ok ? "" : ` ("${r.why}")`}`); }
const good = readBackup(text);
check(good.ok, "a real backup reads");

// a different career in the browser now; loading the backup brings Winnipeg back
G().resetFranchise();
G().setTeam("BOS");
mem.set("nhl-gm-stale", "from the other career");
check(JSON.parse(mem.get(MAIN_KEY)!).state.teamTri === "BOS", "the browser holds a Boston career");
if (good.ok) restoreBackup(storage, good.backup);
check(!mem.has("nhl-gm-stale"), "loading clears what the backup doesn't have");
check(mem.get("some-other-site") === "keep me" && mem.get(BACKUP_AT_KEY) === "2026-01-01T00:00:00.000Z", "and leaves alone what isn't the save");
check(keys.every((k) => mem.get(k) === b.keys[k]), "every key is back as it was");
await useGm.persist.rehydrate();
check(G().teamTri === "WPG", `the store reads it back as the same career (${G().teamTri})`);

console.log(fails ? `\n${fails} check(s) failed` : "\nall checks passed");
if (fails) process.exit(1);
