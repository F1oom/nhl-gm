/** What the desktop app tells the game: that it's running as one, and when the window is closing (so it can finish saving). */
const { contextBridge, ipcRenderer } = require("electron");

let beforeClose = null;
ipcRenderer.on("nhl:before-close", async () => {
  try { if (beforeClose) await beforeClose(); } catch { /* close anyway */ }
  ipcRenderer.send("nhl:saved");
});

contextBridge.exposeInMainWorld("nhlDesktop", {
  desktop: true,
  onBeforeClose: (fn) => { beforeClose = fn; },
});
