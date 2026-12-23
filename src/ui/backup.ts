/**
 * Backing up a career. Everything the game keeps lives in this browser's save (saveStore.ts) under
 * keys that start "nhl-gm-" (the front office, the season in progress, the AHL season,
 * and a few view preferences). A backup is all of them in one JSON file; loading one
 * clears those keys and writes the file's back, then the page reloads to pick them up.
 */
import { saveSeason } from "./season/seasonSession.ts";
import { teamByTri } from "./league.ts";
import { saveStorage } from "./saveStore.ts";

export const PREFIX = "nhl-gm-";
export const MAIN_KEY = "nhl-gm-v1";
/** When you last downloaded a backup (kept out of the backups themselves). */
export const BACKUP_AT_KEY = "nhl-gm-backup-at";

/** The bits of Storage a backup needs (the save, saveStore.ts, or a stand-in in the checks). */
export interface Store {
  readonly length: number;
  key(i: number): string | null;
  getItem(k: string): string | null;
  setItem(k: string, v: string): void;
  removeItem(k: string): void;
}

export interface BackupFile {
  app: "nhl-gm";
  format: 1;
  savedAt: string; // ISO time
  keys: Record<string, string>;
}

/** What's in a backup, to say before you load it. */
export interface BackupSummary { tri: string | null; club: string | null; season: string | null; savedAt: string }

const ourKeys = (st: Store) => {
  const out: string[] = [];
  for (let i = 0; i < st.length; i++) { const k = st.key(i); if (k && k.startsWith(PREFIX) && k !== BACKUP_AT_KEY) out.push(k); }
  return out;
};

export function makeBackup(st: Store, now = new Date()): BackupFile {
  const keys: Record<string, string> = {};
  for (const k of ourKeys(st)) { const v = st.getItem(k); if (v != null) keys[k] = v; }
  return { app: "nhl-gm", format: 1, savedAt: now.toISOString(), keys };
}

const seasonLabel = (y: number) => `${y}–${String((y + 1) % 100).padStart(2, "0")}`;

export function summarize(b: BackupFile): BackupSummary {
  let tri: string | null = null, club: string | null = null, season: string | null = null;
  try {
    const st = JSON.parse(b.keys[MAIN_KEY]).state as { teamTri?: string | null; seasonYear?: number };
    tri = st.teamTri ?? null;
    club = st.teamTri ? teamByTri(st.teamTri)?.name ?? st.teamTri : null;
    season = typeof st.seasonYear === "number" ? seasonLabel(st.seasonYear) : null;
  } catch { /* summarized as far as it goes */ }
  return { tri, club, season, savedAt: b.savedAt };
}

export function backupFileName(b: BackupFile): string {
  const s = summarize(b);
  let tri = "";
  try { tri = JSON.parse(b.keys[MAIN_KEY]).state.teamTri ?? ""; } catch { /* no club */ }
  return ["nhl-gm", tri, s.season?.replace("–", "-"), b.savedAt.slice(0, 10)].filter(Boolean).join("-") + ".json";
}

/** What's wrong with a saved front office, or null: a club that exists (or none yet), a season in range, and the parts every career has. */
export function saveProblem(st: Record<string, unknown> | undefined): string | null {
  if (!st || typeof st !== "object") return "the front office is empty.";
  if (st.teamTri != null && (typeof st.teamTri !== "string" || !teamByTri(st.teamTri))) return "its club isn’t one in this league.";
  if (st.seasonYear != null && (typeof st.seasonYear !== "number" || st.seasonYear < 2025 || st.seasonYear > 2200)) return "its season is out of range.";
  if (st.rosters != null && typeof st.rosters !== "object") return "its rosters can’t be read.";
  return null;
}

/** A backup file's text, checked; a reason in plain words when it can't be loaded. */
export function readBackup(text: string): { ok: true; backup: BackupFile } | { ok: false; why: string } {
  let b: unknown;
  try { b = JSON.parse(text); } catch { return { ok: false, why: "That file isn’t a backup from this game (it isn’t readable as one)." }; }
  const f = b as Partial<BackupFile>;
  if (!f || typeof f !== "object" || f.app !== "nhl-gm") return { ok: false, why: "That file isn’t a backup from this game." };
  if (f.format !== 1) return { ok: false, why: "That backup was made by a newer version of the game." };
  if (!f.keys || typeof f.keys !== "object") return { ok: false, why: "That backup is damaged: it has no save in it." };
  const entries = Object.entries(f.keys);
  if (entries.some(([k, v]) => !k.startsWith(PREFIX) || typeof v !== "string")) return { ok: false, why: "That backup is damaged: it holds something other than this game’s save." };
  if (typeof f.keys[MAIN_KEY] !== "string") return { ok: false, why: "That backup is damaged: the front office is missing from it." };
  let main: { state?: Record<string, unknown> };
  try { main = JSON.parse(f.keys[MAIN_KEY]); } catch { return { ok: false, why: "That backup is damaged: the front office can’t be read." }; }
  const why = saveProblem(main?.state);
  if (why) return { ok: false, why: `That backup is damaged: ${why}` };
  return { ok: true, backup: { app: "nhl-gm", format: 1, savedAt: typeof f.savedAt === "string" ? f.savedAt : "", keys: f.keys as Record<string, string> } };
}

/** Replace this browser's save with a backup's (the caller reloads the page after). */
export function restoreBackup(st: Store, b: BackupFile): void {
  for (const k of ourKeys(st)) st.removeItem(k);
  for (const [k, v] of Object.entries(b.keys)) st.setItem(k, v);
}

/** Download a backup of the career in this browser, and note when. */
export function downloadBackup(): void {
  saveSeason(); // the season in progress, as it stands
  const b = makeBackup(saveStorage);
  const url = URL.createObjectURL(new Blob([JSON.stringify(b)], { type: "application/json" }));
  const a = document.createElement("a");
  a.href = url; a.download = backupFileName(b);
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
  try { saveStorage.setItem(BACKUP_AT_KEY, b.savedAt); } catch { /* not noted: fine */ }
  window.dispatchEvent(new Event("nhl-gm-backup"));
}

/** When you last downloaded a backup, if ever. */
export function lastBackupAt(): string | null {
  try { return saveStorage.getItem(BACKUP_AT_KEY); } catch { return null; }
}
