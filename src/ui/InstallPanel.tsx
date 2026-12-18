/** Settings: installing the game as an app, and whether it will open with no connection. */
import { usePwa, installApp } from "./pwa.ts";

const isApple = () => /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.userAgent.includes("Mac") && navigator.maxTouchPoints > 1);

export default function InstallPanel() {
  const { offline, canInstall, installed, desktop } = usePwa();
  if (desktop) return (
    <section className="sheet sheet-pad">
      <h3 style={{ marginBottom: 4 }}>The desktop app</h3>
      <p className="small muted" style={{ margin: 0, maxWidth: "75ch" }}>
        You’re playing the desktop app. The whole game is on this computer, so it opens without a connection. Its career is kept on this computer, apart from the browser version’s: to bring a career over, download a backup in the browser and load it here.
      </p>
    </section>
  );
  const offlineText = offline === "ready" ? "This browser has a copy of the game, so it opens without a connection. The 3D view is kept the first time you watch a game in 3D."
    : offline === "getting" ? "Saving a copy of the game so it opens without a connection…"
    : import.meta.env.PROD ? "This browser can’t keep an offline copy of the game." : "Offline play comes with the built game (npm run build), not the development server.";
  return (
    <section className="sheet sheet-pad">
      <h3 style={{ marginBottom: 4 }}>Play it like an app</h3>
      <p className="small muted" style={{ margin: "0 0 var(--sp-3)", maxWidth: "75ch" }}>
        Install the game and it gets its own window and icon, like any other app. Your career stays the same one.
      </p>
      <div className="row-wrap">
        {installed ? <span className="small good-t">Installed: you’re playing in the app.</span>
          : canInstall ? <button className="btn btn-primary" onClick={() => void installApp()}>Install the game</button>
          : isApple() ? <span className="small">On iPhone or iPad: tap Share, then Add to Home Screen.</span>
          : <span className="small">Use your browser’s install button (in the address bar, or its menu: Install NHL GM, or Add to Home Screen).</span>}
      </div>
      <p className="small muted" style={{ margin: "var(--sp-3) 0 0", maxWidth: "75ch" }}>{offlineText}</p>
    </section>
  );
}
