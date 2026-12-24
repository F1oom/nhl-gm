/**
 * More than one career, and copies of each as its seasons start.
 *
 * The career you're playing is the save (saveStore.ts), as always, so nothing else in the
 * game knows there are others. The rest wait on the shelf, a second table in the same
 * database:
 *  - "careers": which career is being played, and what each one is (club, season, when
 *    it was last played, the season copies it has).
 *  - "career:<id>": a career that's put away, its save keys in one piece.
 *  - "copy:<id>:<year>": a career as it stood when that season started (the last three).
 *
 * Switching puts the career you're playing on the shelf and takes the other one down;
 * the page then reloads to start it. Your view settings (2D or 3D, camera, playback
 * speed) belong to you, not a career, so they stay put.
 */
import { useGm } from "./store.ts";
import { saveSeason, leagueUnderway, peekSeason } from "./season/seasonSession.ts";
import { teamByTri } from "./league.ts";
import { saveStorage, flushSave, sealSave, shelfGet, shelfPut, shelfDelete } from "./saveStore.ts";
import { PREFIX, summarize, type BackupFile, type Store } from "./backup.ts";
import { skipMenuOnce } from "./nav.ts";

/** Your view settings: kept when you switch careers. */
export const VIEW_KEYS = ["nhl-gm-rink-dim", "nhl-gm-3d-cam", "nhl-gm-pbp-shots", "nhl-gm-playback-speed", "nhl-gm-speed-2d", "nhl-gm-speed-3d", "nhl-gm-sound", "nhl-gm-volume", "nhl-gm-captions", "nhl-gm-voice", "nhl-gm-voice-volume", "nhl-gm-ticker", "nhl-gm-game-full", "nhl-gm-pregame", "nhl-gm-anthems", "nhl-gm-theme"];
/** How many season copies each career keeps. */
export const SEASON_COPIES = 3;

export interface SeasonCopy { year: number; savedAt: string }
export interface CareerEntry {
  id: string;
  tri: string | null;
  club: string | null;
  season: string | null;
  /** His club's record, as it was then. */
  record?: string | null;
  /** When it was last played (put away), or started. */
  savedAt: string;
  copies: SeasonCopy[];
}
export interface Careers { active: string; list: CareerEntry[] }

const INDEX = "careers";
const careerKey = (id: string) => `career:${id}`;
const copyKey = (id: string, year: number) => `copy:${id}:${year}`;
const newId = () => Math.random().toString(36).slice(2, 8) + Date.now().toString(36);
export const seasonLabel = (y: number) => `${y}–${String((y + 1) % 100).padStart(2, "0")}`;

/** The keys that make up a career (everything of the game's but your view settings). */
export function careerKeys(st: Store): string[] {
  const out: string[] = [];
  for (let i = 0; i < st.length; i++) { const k = st.key(i); if (k && k.startsWith(PREFIX) && !VIEW_KEYS.includes(k)) out.push(k); }
  return out;
}
export function packCareer(st: Store, now = new Date()): BackupFile {
  const keys: Record<string, string> = {};
  for (const k of careerKeys(st)) { const v = st.getItem(k); if (v != null) keys[k] = v; }
  return { app: "nhl-gm", format: 1, savedAt: now.toISOString(), keys };
}
/** Put a career in the save in place of the one there (your view settings stay as they are). */
export function unpackCareer(st: Store, b: BackupFile): void {
  for (const k of careerKeys(st)) st.removeItem(k);
  for (const [k, v] of Object.entries(b.keys)) if (!VIEW_KEYS.includes(k)) st.setItem(k, v);
}

/** The career being played, as it stands. */
function describeActive(id: string, old?: CareerEntry): CareerEntry {
  const s = useGm.getState();
  const sn = peekSeason(), r = s.teamTri && sn && sn.year === s.seasonYear ? sn.records[s.teamTri] : undefined;
  return {
    id, record: r ? `${r.w}-${r.l}-${r.otl}` : null, tri: s.teamTri ?? null, club: s.teamTri ? teamByTri(s.teamTri)?.name ?? s.teamTri : null,
    season: s.teamTri || leagueUnderway() ? seasonLabel(s.seasonYear) : null, savedAt: new Date().toISOString(), copies: old?.copies ?? [],
  };
}

export async function readCareers(): Promise<Careers> {
  const raw = await shelfGet(INDEX);
  let c: Careers | null = null;
  if (raw) try { c = JSON.parse(raw) as Careers; } catch { c = null; }
  if (!c || typeof c.active !== "string" || !Array.isArray(c.list)) {
    const id = newId();
    c = { active: id, list: [describeActive(id)] };
    await shelfPut(INDEX, JSON.stringify(c));
  }
  // the one being played reads as it stands now
  const i = c.list.findIndex((e) => e.id === c!.active);
  const live = describeActive(c.active, c.list[i]);
  if (i < 0) c.list.unshift(live); else c.list[i] = { ...live, savedAt: c.list[i].savedAt };
  return c;
}
const writeIndex = (c: Careers) => shelfPut(INDEX, JSON.stringify(c));

/** Put the career being played on the shelf. */
async function putAway(c: Careers, now = new Date()): Promise<void> {
  saveSeason(); // the season in progress, as it stands
  const b = packCareer(saveStorage, now);
  await shelfPut(careerKey(c.active), JSON.stringify(b));
  c.list = c.list.map((e) => (e.id === c.active ? { ...describeActive(e.id, e), savedAt: now.toISOString() } : e));
}

/** Write the save and stop writing, so nothing from the page as it was lands after it. The page then reloads into the career, past the main menu. */
async function settle(): Promise<void> {
  skipMenuOnce();
  const done = flushSave();
  sealSave();
  await done;
}

/** Play another of your careers (the caller reloads the page). */
export async function switchCareer(id: string): Promise<void> {
  const c = await readCareers();
  if (id === c.active) return;
  const raw = await shelfGet(careerKey(id));
  if (!raw) throw new Error("That career isn’t here any more.");
  await putAway(c);
  unpackCareer(saveStorage, JSON.parse(raw) as BackupFile);
  c.active = id;
  await writeIndex(c);
  await settle();
  await shelfDelete(careerKey(id)).catch(() => {}); // it's the save now (a leftover copy does no harm)
}

/** Put this career away and start another with no club yet (the caller reloads the page). */
export async function startNewCareer(from?: BackupFile): Promise<void> {
  const c = await readCareers();
  await putAway(c);
  if (from) unpackCareer(saveStorage, from);
  else for (const k of careerKeys(saveStorage)) saveStorage.removeItem(k);
  const id = newId();
  const sum = from ? summarize(from) : null;
  c.list.push({ id, tri: sum?.tri ?? null, club: sum?.club ?? null, season: sum?.season ?? null, savedAt: new Date().toISOString(), copies: [] });
  c.active = id;
  await writeIndex(c);
  await settle();
}

/** The career you'd go back to from the club picker: the one you played last, if this one has no club yet and nothing in it to lose. */
export function wayBack(c: Careers): CareerEntry | null {
  if (useGm.getState().teamTri || leagueUnderway()) return null;
  return [...c.list].filter((e) => e.id !== c.active).sort((a, b) => b.savedAt.localeCompare(a.savedAt))[0] ?? null;
}

/** Changed your mind at the club picker: back to the career you were playing, and the empty new one goes (the caller reloads the page). */
export async function cancelNewCareer(): Promise<void> {
  const c = await readCareers();
  const back = wayBack(c);
  if (!back) throw new Error("There’s no other career to go back to.");
  const raw = await shelfGet(careerKey(back.id));
  if (!raw) throw new Error("That career isn’t here any more.");
  const empty = c.active;
  unpackCareer(saveStorage, JSON.parse(raw) as BackupFile);
  c.active = back.id;
  c.list = c.list.filter((e) => e.id !== empty);
  await writeIndex(c);
  await settle();
  await shelfDelete(careerKey(back.id)).catch(() => {});
}

/** Delete a career that isn't being played, and its season copies. */
export async function deleteCareer(id: string): Promise<void> {
  const c = await readCareers();
  if (id === c.active) return;
  const e = c.list.find((x) => x.id === id);
  await shelfDelete(careerKey(id));
  for (const cp of e?.copies ?? []) await shelfDelete(copyKey(id, cp.year));
  c.list = c.list.filter((x) => x.id !== id);
  await writeIndex(c);
}

/** Keep a copy of the career being played, as this season starts (the last three are kept). */
export async function keepSeasonCopy(year: number, now = new Date()): Promise<void> {
  saveSeason();
  const b = packCareer(saveStorage, now);
  const c = await readCareers();
  await shelfPut(copyKey(c.active, year), JSON.stringify(b));
  const e = c.list.find((x) => x.id === c.active)!;
  const copies = [{ year, savedAt: now.toISOString() }, ...e.copies.filter((x) => x.year !== year)].sort((a, b) => b.year - a.year);
  for (const old of copies.slice(SEASON_COPIES)) await shelfDelete(copyKey(c.active, old.year));
  e.copies = copies.slice(0, SEASON_COPIES);
  await writeIndex(c);
}

/** Go back to the copy from the start of a season (the caller reloads the page). */
export async function restoreSeasonCopy(year: number): Promise<void> {
  const c = await readCareers();
  const raw = await shelfGet(copyKey(c.active, year));
  if (!raw) throw new Error("That copy isn’t here any more.");
  unpackCareer(saveStorage, JSON.parse(raw) as BackupFile);
  await settle();
}

/** Load a backup file over the career being played (the caller reloads the page). */
export async function replaceCareer(b: BackupFile): Promise<void> {
  unpackCareer(saveStorage, b);
  await settle();
}

/**
 * As each season starts (and the first time a career is seen without one), keep a copy.
 * The season it was kept for is noted in the career itself, so going back to a copy
 * doesn't take another, and a season played again after going back replaces its copy.
 */
let keeping = false;
export function ensureSeasonCopy(): void {
  const gm = useGm.getState();
  if (!gm.teamTri || keeping || gm.seasonCopyYear === gm.seasonYear) return;
  keeping = true;
  const year = gm.seasonYear;
  useGm.setState({ seasonCopyYear: year });
  setTimeout(() => { void keepSeasonCopy(year).catch(() => {}).finally(() => { keeping = false; }); }, 0);
}
