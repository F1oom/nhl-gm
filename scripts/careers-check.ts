/**
 * More than one career, and season copies (careers.ts), on the shelf's stand-in for the
 * browser's database:
 *  - a new career puts the one being played away whole and starts with no club; switching
 *    brings it back exactly, and your view settings stay with you, not the career;
 *  - a copy is kept once a season (not again for the same season, and not again after
 *    going back to one), the last three are kept, and going back restores it exactly;
 *  - a deleted career takes its copies with it; a backup loads as another career.
 * (Reloading the page, and the database itself, are checked in the browser.)
 *
 * Run:  node --import tsx scripts/careers-check.ts
 */
const mem = new Map<string, string>();
(globalThis as { localStorage?: unknown }).localStorage = {
  getItem: (k: string) => mem.get(k) ?? null,
  setItem: (k: string, v: string) => void mem.set(k, v),
  removeItem: (k: string) => void mem.delete(k), clear: () => mem.clear(),
  key: (i: number) => [...mem.keys()][i] ?? null, get length() { return mem.size; },
};
const { saveStorage, sealSave, shelfGet } = await import("../src/ui/saveStore.ts");
const { useGm } = await import("../src/ui/store.ts");
const C = await import("../src/ui/careers.ts");
const { MAIN_KEY } = await import("../src/ui/backup.ts");

let fails = 0;
const check = (ok: boolean, what: string) => { if (!ok) fails++; console.log(`  ${ok ? "ok  " : "FAIL"} ${what}`); };
const tick = () => new Promise((r) => setTimeout(r, 5));
/** What the page does after a switch: unseal, and read the save into the store again. */
const reload = async () => { sealSave(false); await useGm.persist.rehydrate(); };
const club = () => useGm.getState().teamTri;
/** A page that opens on an empty save has no club (rehydrating over a live store keeps the old one). */
const emptyPage = async () => { await reload(); useGm.setState({ teamTri: null, history: [] }); };

console.log("Careers:");
useGm.setState({ teamTri: "WPG", seasonYear: 2026 });
saveStorage.setItem("nhl-gm-rink-dim", "3d");
saveStorage.setItem("nhl-gm-season-v1", "wpg-season");
const wpgMain = saveStorage.getItem(MAIN_KEY);
let c = await C.readCareers();
check(c.list.length === 1 && c.list[0].tri === "WPG" && c.list[0].season === "2026-27", "the career being played is listed, with its club and season");
const wpg = c.active;

await C.startNewCareer();
await reload();
check(saveStorage.getItem(MAIN_KEY) == null && saveStorage.getItem("nhl-gm-season-v1") == null, "a new career starts with an empty save (the club picker)");
check(saveStorage.getItem("nhl-gm-rink-dim") === "3d", "your view settings stay");
c = await C.readCareers();
check(c.list.length === 2 && c.active !== wpg, "and it's listed beside the first");
check(!!(await shelfGet(`career:${wpg}`)), "the first is put away whole");

useGm.setState({ teamTri: "FLA", seasonYear: 2026 });
saveStorage.setItem("nhl-gm-season-v1", "fla-season");
saveStorage.setItem("nhl-gm-rink-dim", "2d");
const fla = c.active;
await C.switchCareer(wpg);
await reload();
check(club() === "WPG" && saveStorage.getItem("nhl-gm-season-v1") === "wpg-season", "switching back brings the first career back");
check(saveStorage.getItem(MAIN_KEY) === wpgMain, "exactly as it was");
check(saveStorage.getItem("nhl-gm-rink-dim") === "2d", "and your view settings are still yours");
check(!(await shelfGet(`career:${wpg}`)) && !!(await shelfGet(`career:${fla}`)), "the one being played is the save, the other is on the shelf");
c = await C.readCareers();
check(c.list.find((e) => e.id === fla)?.tri === "FLA", "the other is listed with its club");

console.log("Season copies:");
C.ensureSeasonCopy(); await tick();
c = await C.readCareers();
let mine = c.list.find((e) => e.id === c.active)!;
check(mine.copies.length === 1 && mine.copies[0].year === 2026, "a copy is kept the first time a season is seen");
C.ensureSeasonCopy(); await tick();
check((await C.readCareers()).list.find((e) => e.id === c.active)!.copies.length === 1, "and not again in the same season");
const at2026 = saveStorage.getItem(MAIN_KEY);
for (const y of [2027, 2028, 2029]) { useGm.setState({ seasonYear: y }); C.ensureSeasonCopy(); await tick(); }
c = await C.readCareers();
mine = c.list.find((e) => e.id === c.active)!;
check(mine.copies.map((x) => x.year).join() === "2029,2028,2027", "the last three seasons are kept, newest first");
check(!(await shelfGet(`copy:${c.active}:2026`)), "and the oldest is let go");
const at2028 = (JSON.parse((await shelfGet(`copy:${c.active}:2028`))!) as { keys: Record<string, string> }).keys[MAIN_KEY];
await C.restoreSeasonCopy(2028);
await reload();
check(useGm.getState().seasonYear === 2028 && saveStorage.getItem(MAIN_KEY) === at2028, "going back restores the copy exactly");
C.ensureSeasonCopy(); await tick();
check((await C.readCareers()).list.find((e) => e.id === c.active)!.copies[0].savedAt === mine.copies.find((x) => x.year === 2029)!.savedAt, "and going back doesn't keep another copy");
check(at2026 !== at2028, "(the copies differ)");

console.log("Deleting and loading:");
await C.switchCareer(fla); await reload();
C.ensureSeasonCopy(); await tick();
await C.switchCareer(wpg); await reload();
c = await C.readCareers();
await C.deleteCareer(c.active);
check((await C.readCareers()).list.length === 2, "the career being played can't be deleted");
await C.deleteCareer(fla);
c = await C.readCareers();
check(c.list.length === 1 && !(await shelfGet(`career:${fla}`)) && !(await shelfGet(`copy:${fla}:2026`)), "deleting one takes its season copies with it");
console.log("Changing your mind:");
const before = saveStorage.getItem(MAIN_KEY), wasOn = c.active;
await C.startNewCareer(); await emptyPage();
c = await C.readCareers();
check(C.wayBack(c)?.id === wasOn, "at the club picker, the career you left is the way back");
await C.cancelNewCareer(); await reload();
c = await C.readCareers();
check(club() === "WPG" && c.active === wasOn && saveStorage.getItem(MAIN_KEY) === before, "and going back brings it back exactly");
check(c.list.length === 1, "without leaving the empty new career behind");
check(C.wayBack(c) == null, "a career with a club has nothing to go back from");
useGm.setState({ teamTri: null, history: [{ year: 2026 }] as never });
check(C.wayBack(await C.readCareers()) == null, "nor does a league that's been played in without a club (nothing is dropped)");
await C.startNewCareer(); await emptyPage();
c = await C.readCareers();
check(c.list.some((e) => e.id === wasOn && e.club == null && e.season != null), "that league is put away under its season, not lost, when you start a new career");
await C.switchCareer(wasOn); await reload();
await C.deleteCareer(c.active);
useGm.setState({ teamTri: "WPG", history: [] });
const file = C.packCareer(saveStorage);
await C.startNewCareer(file);
await reload();
c = await C.readCareers();
check(c.list.length === 2 && club() === "WPG" && c.list.find((e) => e.id === c.active)?.tri === "WPG", "a backup loads as another career");

console.log(fails ? `\n${fails} check(s) failed` : "\nAll careers checks passed");
if (fails) process.exit(1);
