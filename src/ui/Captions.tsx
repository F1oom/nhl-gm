/** The commentary written out under the 2D rink, off the ice: one line at a time, in a strip that's always the same height. The second commentator's lines say they're the analyst's. */
import type { OnAir } from "./commentary.ts";

export default function Captions({ air, colorOf }: { air: OnAir | null; colorOf: (tri: string) => string }) {
  return (
    <div className="captions" role="log" aria-label="Commentary" aria-live="polite" aria-atomic="true">
      {air && <p key={`${air.id}.${air.from}`} className={`caption${air.big >= 6 ? " caption-big" : ""}${air.by === "talk" ? " caption-talk" : ""}`}>{air.by === "talk" && <span className="caption-by">Analyst:</span>}{air.club && <span className="chip-team" style={{ background: colorOf(air.club) }} />}<span>{air.text}</span></p>}
    </div>
  );
}

/** Captions on or off, in the bar under the rink. */
export function CaptionsButton({ on, onChange }: { on: boolean; onChange: (on: boolean) => void }) {
  return (
    <button type="button" className="btn btn-quiet arena-icon" aria-label="Commentary captions" aria-pressed={on} title={`Commentary captions ${on ? "on" : "off"}`} onClick={() => onChange(!on)}>
      <svg width="20" height="16" viewBox="0 0 20 16" fill="none" stroke="currentColor" strokeWidth="1.6" aria-hidden="true"><rect x="1" y="1.5" width="18" height="13" rx="2" /><path d="M8.6 6.4a2.2 2.2 0 1 0 0 3.2M15.2 6.4a2.2 2.2 0 1 0 0 3.2" />{!on && <path d="M2 15.5L18 .5" />}</svg>
    </button>
  );
}
