import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import "./index.css";
import { openSave, flushSave, saveStorage } from "./ui/saveStore.ts";
import { registerOfflineCopy, desktopApp } from "./ui/pwa.ts";
import { backUpForNewVersion } from "./ui/versionBackup.ts";
import { chooseLeague } from "./data/leagueData.ts";

// the desktop app waits for the career to finish saving before its window closes
desktopApp()?.onBeforeClose(() => flushSave());

// the career is read in before the game (and its store) loads: see saveStore.ts. A new version
// of the desktop app backs it up in between, before any of the new code has touched it
void openSave()
  .then(backUpForNewVersion)
  .then(() => chooseLeague(saveStorage.getItem("nhl-gm-v1"), saveStorage.getItem("nhl-gm-season-v1"))) // the rosters this career started with
  .then(() => import("./App.tsx"))
  .then(({ default: App }) => {
    createRoot(document.getElementById("root")!).render(
      <StrictMode>
        <App />
      </StrictMode>,
    );
    registerOfflineCopy();
  });
