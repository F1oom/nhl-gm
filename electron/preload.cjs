/** What the desktop app tells the game: that it's running as one, when the window is closing (so it can finish saving), and whether to back up the career for a new version. */
const { contextBridge, ipcRenderer } = require("electron");

let beforeClose = null;
ipcRenderer.on("nhl:before-close", async () => {
  try { if (beforeClose) await beforeClose(); } catch { /* close anyway */ }
  ipcRenderer.send("nhl:saved");
});

contextBridge.exposeInMainWorld("nhlDesktop", {
  desktop: true,
  onBeforeClose: (fn) => { beforeClose = fn; },
  isNewVersion: () => ipcRenderer.invoke("nhl:new-version"),
  keepBackup: (json) => ipcRenderer.invoke("nhl:keep-backup", json),
});
