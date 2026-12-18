/**
 * Updates: the installed game looks at the project's releases on GitHub (package.json, build.publish;
 * published by scripts/release.mjs), downloads a newer version in the background and installs it
 * without the setup screens. The career is in the user-data folder, which an update leaves alone.
 */
const { app, autoUpdater: electronUpdater, dialog } = require("electron");

/** Look for an update now, and return the menu's "Check for updates" action. */
function setupUpdates(win, saveNow) {
  const tell = (message, detail) => { if (!win.isDestroyed()) void dialog.showMessageBox(win, { type: "info", title: "NHL GM", message, detail }); };
  if (!app.isPackaged) return () => tell("Updates work in the installed game only.");

  const { autoUpdater } = require("electron-updater");
  autoUpdater.autoDownload = true;
  autoUpdater.autoInstallOnAppQuit = true; // "Later" installs it when you quit
  let ready = null; // the version downloaded and waiting

  async function offer() {
    if (win.isDestroyed()) return;
    const { response } = await dialog.showMessageBox(win, {
      type: "info", title: "Update ready", message: `NHL GM ${ready} is ready to install.`,
      detail: "Your career is kept. Restart now, or it installs when you quit.",
      buttons: ["Restart now", "Later"], defaultId: 0, cancelId: 1,
    });
    if (response !== 0) return;
    await saveNow(); // before the installer starts: it doesn't wait for the game
    autoUpdater.quitAndInstall(true, true); // no setup screens, and open the game again
  }
  // the game has just saved: let the window close for the installer
  electronUpdater.on("before-quit-for-update", () => { win.readyToClose = true; });
  autoUpdater.on("update-downloaded", (info) => { ready = info.version; void offer(); });
  autoUpdater.on("error", (e) => console.error("update:", e?.message ?? e));

  const look = () => autoUpdater.checkForUpdates();
  look().catch(() => {}); // offline, say: try again next time, quietly

  return async () => {
    if (ready) return offer();
    try {
      const found = await look();
      if (found?.isUpdateAvailable) tell(`Downloading version ${found.updateInfo.version}.`, "You’ll be asked when it’s ready.");
      else tell("You’re up to date.", `Version ${app.getVersion()}.`);
    } catch { tell("Couldn’t check for updates.", "Check your internet connection and try again."); }
  };
}

module.exports = { setupUpdates };
