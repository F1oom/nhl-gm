import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import "./index.css";
import { openSave, flushSave } from "./ui/saveStore.ts";
import { registerOfflineCopy, desktopApp } from "./ui/pwa.ts";
import { backUpForNewVersion } from "./ui/versionBackup.ts";

// the desktop app waits for the career to finish saving before its window closes
desktopApp()?.onBeforeClose(() => flushSave());

// the career is read in before the game (and its store) loads: see saveStore.ts. A new version
// of the desktop app backs it up in between, before any of the new code has touched it
void openSave()
  .then(backUpForNewVersion)
  .then(() => import("./App.tsx"))
  .then(({ default: App }) => {
    createRoot(document.getElementById("root")!).render(
      <StrictMode>
        <App />
      </StrictMode>,
    );
    registerOfflineCopy();
  });
