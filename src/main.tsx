import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import "./index.css";
import { openSave } from "./ui/saveStore.ts";
import { registerOfflineCopy } from "./ui/pwa.ts";

// the career is read in before the game (and its store) loads: see saveStore.ts
void openSave()
  .then(() => import("./App.tsx"))
  .then(({ default: App }) => {
    createRoot(document.getElementById("root")!).render(
      <StrictMode>
        <App />
      </StrictMode>,
    );
    registerOfflineCopy();
  });
