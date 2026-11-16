/** Settings: how much of the front office you run yourself. */
import { useGm, FRESH_SCOUT_DESK } from "./store.ts";
import { setAutoScouting } from "./scoutingOffice.ts";
import { useNav } from "./nav.ts";
import { PageHead, Seg } from "./kit.tsx";

export default function SettingsPage() {
  const auto = useGm((s) => (s.scoutDesk ?? FRESH_SCOUT_DESK).auto);
  const go = useNav((s) => s.go);
  return (
    <div className="stack">
      <PageHead title="Settings" sub="How much of the front office you run yourself." />
      <section className="sheet sheet-pad">
        <h3 style={{ marginBottom: 4 }}>Scouting</h3>
        <p className="small muted" style={{ margin: "0 0 var(--sp-3)" }}>Your scouts go out to a region for a week at a time and report back. You can send them yourself, or let your scouting director keep them busy where there's the most to learn (your scouting list first).</p>
        <Seg label="Scouting" value={auto ? "auto" : "manual"} onChange={(v) => setAutoScouting(v === "auto")}
          options={[{ v: "manual", label: "I'll send my scouts" }, { v: "auto", label: "My scouting director runs it" }]} />
        <p className="small" style={{ marginTop: "var(--sp-3)" }}><button className="btn btn-sm btn-quiet" onClick={() => go("scouting")}>Go to scouting</button></p>
      </section>
    </div>
  );
}
