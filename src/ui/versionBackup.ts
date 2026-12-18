/**
 * The desktop app backs up the career the first time each new version opens it (electron/main.cjs
 * writes the file). This runs before the game's store loads, so it reads the save as the last
 * version left it; that's also why it doesn't import backup.ts, which brings the game with it.
 */
import type { BackupFile } from "./backup.ts";
import { desktopApp } from "./pwa.ts";
import { saveStorage } from "./saveStore.ts";

export async function backUpForNewVersion(): Promise<void> {
  const app = desktopApp();
  if (!app) return;
  try {
    if (!(await app.isNewVersion())) return;
    const keys: Record<string, string> = {};
    for (let i = 0; i < saveStorage.length; i++) {
      const k = saveStorage.key(i);
      const v = k?.startsWith("nhl-gm-") && k !== "nhl-gm-backup-at" ? saveStorage.getItem(k) : null;
      if (k && v != null) keys[k] = v;
    }
    const backup: BackupFile = { app: "nhl-gm", format: 1, savedAt: new Date().toISOString(), keys };
    await app.keepBackup(keys["nhl-gm-v1"] ? JSON.stringify(backup) : null);
  } catch (e) {
    console.error("no backup before the new version:", e); // the game still opens
  }
}
