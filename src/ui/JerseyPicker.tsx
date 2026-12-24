/** Pick what both clubs wear in a game you coach: a picture of every jersey each of them has. */
import { useEffect, useRef } from "react";
import { teamByTri } from "./league.ts";
import { KIT_NAMES, kitsOf, lookAlike, type KitId } from "./kits.ts";
import { kitFor, paintJersey, type Jerseys } from "./kitRoom.ts";

function Picture({ tri, id }: { tri: string; id: KitId }) {
  const el = useRef<HTMLCanvasElement>(null);
  useEffect(() => { void paintJersey(el.current!, tri, id); }, [tri, id]);
  return <canvas ref={el} width={320} height={292} aria-hidden="true" />;
}

export default function JerseyPicker({ home, away, you, value, onChange, only }: { home: string; away: string; you?: "home" | "away"; value: Jerseys; onChange: (j: Jerseys) => void; only?: "home" | "away" /* just this club's (Matchup.tsx) */ }) {
  const clash = lookAlike(kitFor(home, value.home), kitFor(away, value.away));
  const side = (s: "home" | "away") => {
    const tri = s === "home" ? home : away, ids = kitsOf(tri), name = teamByTri(tri)?.short ?? tri;
    // the arrow keys move the choice along, as in any set of radio buttons
    const step = (e: React.KeyboardEvent<HTMLDivElement>) => {
      const by = e.key === "ArrowRight" || e.key === "ArrowDown" ? 1 : e.key === "ArrowLeft" || e.key === "ArrowUp" ? -1 : 0;
      if (!by) return;
      e.preventDefault();
      const i = (ids.indexOf(value[s]) + by + ids.length) % ids.length;
      onChange({ ...value, [s]: ids[i] });
      (e.currentTarget.children[i] as HTMLElement).focus();
    };
    return (
      <section key={s} aria-labelledby={`jerseys-${s}`}>
        <h3 id={`jerseys-${s}`} className="gp-h">{s === you ? `Your jersey (${name})` : `${name}’${name.endsWith("s") ? "" : "s"} jersey`}</h3>
        <div className="jerseys" role="radiogroup" aria-labelledby={`jerseys-${s}`} onKeyDown={step}>
          {ids.map((id) => (
            <button key={id} type="button" role="radio" className="jersey" aria-checked={value[s] === id} tabIndex={value[s] === id ? 0 : -1} onClick={() => onChange({ ...value, [s]: id })}>
              <Picture tri={tri} id={id} />
              <span>{KIT_NAMES[id]}</span>
            </button>
          ))}
        </div>
      </section>
    );
  };
  const warn = <span className="warn-t">These two are close in colour, so the teams may be hard to tell apart.</span>;
  if (only) return <>{side(only)}{only === (you ?? "home") && clash && <p className="small" role="status">{warn}</p>}</>;
  return (
    <div className="stack">
      {side(you ?? "home")}
      {side((you ?? "home") === "home" ? "away" : "home")}
      <p className="small muted" role="status">{clash ? warn : "You’ll see them on the players, in 2D and in 3D."}</p>
    </div>
  );
}
