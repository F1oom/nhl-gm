import { useGm } from "../store.ts";
import { teamByTri } from "../league.ts";
import { teamColor } from "../teamColors.ts";
import { prospectValue } from "../../engine/offseason/draft.ts";

type View = "team" | "trades" | "season" | "draft" | "freeagency" | "match";

export default function DraftRoom({ go }: { go?: (v: View) => void }) {
  const draft = useGm((s) => s.draft);
  const you = useGm((s) => s.teamTri);
  const draftSelect = useGm((s) => s.draftSelect);
  const draftAutoTo = useGm((s) => s.draftAutoTo);
  const draftSimRest = useGm((s) => s.draftSimRest);

  if (!draft) {
    return <div style={{ maxWidth: 640, margin: "60px auto", textAlign: "center", color: "var(--muted)" }}>
      No active draft. Finish a season on the <strong>Season</strong> tab and click <strong>Enter Offseason</strong> to run development and open the draft.
    </div>;
  }

  const complete = draft.onClock >= draft.order.length;
  const onClockTeam = draft.order[draft.onClock];
  const yourPick = onClockTeam === you;
  const yourRemaining = draft.order.slice(draft.onClock).filter((t) => t === you).length;
  const available = [...draft.pool].sort((a, b) => prospectValue(b) - prospectValue(a));

  const pick = (id: number) => { draftSelect(id); if (you) draftAutoTo(you); };

  const btn: React.CSSProperties = { padding: "8px 14px", borderRadius: 8, border: "1px solid #2a3a4a", cursor: "pointer", background: "var(--accent)", color: "#fff", fontSize: 13, fontWeight: 600 };
  const btn2: React.CSSProperties = { ...btn, background: "#1a2430", color: "var(--ink)" };

  const myPicks = draft.picks.filter((p) => p.team === you);

  return (
    <div style={{ maxWidth: 1080, margin: "0 auto", padding: "20px 20px 60px" }}>
      <header style={{ display: "flex", alignItems: "center", gap: 14, flexWrap: "wrap", marginBottom: 14 }}>
        <h1 style={{ fontSize: 24, margin: 0 }}>{draft.year} NHL Entry Draft</h1>
        {!complete && <span style={{ color: "var(--muted)", fontSize: 13 }}>Pick {draft.onClock + 1} of {draft.order.length} · Round {Math.floor(draft.onClock / 32) + 1}</span>}
        <div style={{ marginLeft: "auto", display: "flex", gap: 8 }}>
          {!complete && !yourPick && <button style={btn} onClick={() => you && draftAutoTo(you)}>Advance to my pick →</button>}
          {!complete && <button style={btn2} onClick={draftSimRest}>Sim entire draft</button>}
          {complete && <button style={btn} onClick={() => go?.("freeagency")}>Open Free Agency →</button>}
        </div>
      </header>

      {/* on the clock banner */}
      {!complete && (
        <div style={{ background: yourPick ? "#1d2e22" : "var(--panel)", border: `1px solid ${yourPick ? "#2f9e5e" : "#223"}`, borderRadius: 12, padding: "12px 16px", marginBottom: 14, display: "flex", alignItems: "center", gap: 10 }}>
          <span style={{ width: 10, height: 24, borderRadius: 3, background: teamColor(onClockTeam).primary }} />
          <strong>{teamByTri(onClockTeam)?.short ?? onClockTeam}</strong>
          <span style={{ color: "var(--muted)" }}>on the clock</span>
          {yourPick && <span style={{ marginLeft: "auto", color: "#4ad17a", fontWeight: 700 }}>🎯 You're on the clock — pick a prospect below</span>}
          {!yourPick && you && <span style={{ marginLeft: "auto", color: "var(--muted)", fontSize: 12 }}>Your next pick in {yourRemaining} selection{yourRemaining === 1 ? "" : "s"}</span>}
        </div>
      )}
      {complete && (
        <div style={{ background: "#1d2e22", border: "1px solid #2f9e5e", borderRadius: 12, padding: "12px 16px", marginBottom: 14 }}>
          ✅ Draft complete. Your class: {myPicks.map((p) => `${p.playerName}`).join(", ") || "no picks"}.
        </div>
      )}

      <div style={{ display: "grid", gridTemplateColumns: "minmax(0, 1.5fr) minmax(0, 1fr)", gap: 16, alignItems: "start" }}>
        {/* available prospects */}
        <div style={{ background: "var(--panel)", borderRadius: 12, border: "1px solid #223", padding: "12px 14px" }}>
          <h3 style={{ fontSize: 13, letterSpacing: 1, color: "var(--muted)", margin: "0 0 8px" }}>BEST AVAILABLE ({available.length})</h3>
          <div style={{ maxHeight: 460, overflowY: "auto" }}>
            {available.slice(0, 80).map((p) => (
              <div key={p.id} onClick={() => yourPick && pick(p.id)}
                style={{ display: "flex", alignItems: "center", gap: 8, padding: "6px 6px", borderTop: "1px solid #182230", cursor: yourPick ? "pointer" : "default", opacity: yourPick ? 1 : 0.85 }}
                onMouseEnter={(e) => { if (yourPick) e.currentTarget.style.background = "#1a2430"; }}
                onMouseLeave={(e) => { e.currentTarget.style.background = "transparent"; }}>
                <span style={{ color: "var(--muted)", fontSize: 12, width: 24 }}>{p.pos}</span>
                <span style={{ flex: 1, fontSize: 13 }}>{p.name}</span>
                <span style={{ fontSize: 12.5 }}><strong>{p.overall}</strong> <span style={{ color: "var(--muted)" }}>→</span> <span style={{ color: "#4ad17a" }}>{p.potential}</span></span>
                {yourPick && <button style={{ ...btn, padding: "3px 10px", fontSize: 12 }} onClick={(e) => { e.stopPropagation(); pick(p.id); }}>Draft</button>}
              </div>
            ))}
          </div>
        </div>

        {/* draft log */}
        <div style={{ background: "var(--panel)", borderRadius: 12, border: "1px solid #223", padding: "12px 14px" }}>
          <h3 style={{ fontSize: 13, letterSpacing: 1, color: "var(--muted)", margin: "0 0 8px" }}>DRAFT BOARD</h3>
          <div style={{ maxHeight: 460, overflowY: "auto" }}>
            {[...draft.picks].reverse().map((p) => (
              <div key={p.overall} style={{ display: "flex", alignItems: "center", gap: 8, padding: "4px 4px", borderTop: "1px solid #182230", background: p.team === you ? "#17241b" : "transparent" }}>
                <span style={{ color: "var(--muted)", fontSize: 11, width: 30 }}>#{p.overall}</span>
                <span style={{ width: 7, height: 7, borderRadius: 2, background: teamColor(p.team).primary }} />
                <span style={{ color: "var(--muted)", fontSize: 11, width: 30 }}>{p.team}</span>
                <span style={{ flex: 1, fontSize: 12.5 }}>{p.playerName}</span>
              </div>
            ))}
            {draft.picks.length === 0 && <div style={{ color: "var(--muted)", fontSize: 13, padding: 6 }}>No picks yet.</div>}
          </div>
        </div>
      </div>
    </div>
  );
}
