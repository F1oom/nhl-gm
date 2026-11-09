import { useMemo, useState } from "react";
import { useGm, draftClassYear } from "../store.ts";
import { teamByTri } from "../league.ts";
import { teamColor } from "../teamColors.ts";
import { generateProspectClass } from "../../engine/offseason/prospects.ts";
import {
  scoutReport, perceivedValue, consensusValue, SCOUT_BUDGET, MAX_SCOUT_LEVEL, SCOUT_LEVEL_LABEL,
} from "../../engine/offseason/scouting.ts";
import type { LeaguePlayer } from "../../engine/roster.ts";

type View = "team" | "trades" | "season" | "draft" | "freeagency" | "match";
type SortKey = "consensus" | "mine";
const POS_FILTERS = ["ALL", "F", "D", "G"] as const;

const btn: React.CSSProperties = { padding: "8px 14px", borderRadius: 8, border: "1px solid #2a3a4a", cursor: "pointer", background: "var(--accent)", color: "#fff", fontSize: 13, fontWeight: 600 };
const btn2: React.CSSProperties = { ...btn, background: "#1a2430", color: "var(--ink)" };

/** The scouting board: prospects with your reports, a budget, and a scout button. */
function ProspectBoard({ prospects, canDraft, onDraft, title }: {
  prospects: LeaguePlayer[]; canDraft: boolean; onDraft?: (id: number) => void; title: string;
}) {
  const scoutProspect = useGm((s) => s.scoutProspect);
  const scouting = useGm((s) => s.scouting);
  const classYear = useGm((s) => draftClassYear(s));
  const levelOf = (id: number) => (scouting.year === classYear ? (scouting.levels[id] ?? 0) : 0);
  const [sortBy, setSortBy] = useState<SortKey>("consensus");
  const [pos, setPos] = useState<(typeof POS_FILTERS)[number]>("ALL");

  const spent = scouting.year === classYear ? Object.values(scouting.levels).reduce((a, b) => a + b, 0) : 0;
  const left = SCOUT_BUDGET - spent;

  const consensusRank = useMemo(() => {
    const m = new Map<number, number>();
    [...prospects].sort((a, b) => consensusValue(b) - consensusValue(a)).forEach((p, i) => m.set(p.id, i + 1));
    return m;
  }, [prospects]);

  const rows = prospects
    .filter((p) => pos === "ALL" || (pos === "F" ? p.pos !== "D" && p.pos !== "G" : p.pos === pos))
    .map((p) => ({ p, r: scoutReport(p, levelOf(p.id)) }))
    .sort((a, b) => sortBy === "consensus"
      ? consensusRank.get(a.p.id)! - consensusRank.get(b.p.id)!
      : perceivedValue(b.p, b.r) - perceivedValue(a.p, a.r))
    .slice(0, 120);

  const chip = (active: boolean): React.CSSProperties => ({ padding: "4px 10px", borderRadius: 6, border: "1px solid #2a3a4a", background: active ? "var(--accent)" : "transparent", color: active ? "#fff" : "var(--muted)", cursor: "pointer", fontSize: 12 });
  const rating = (est: number, half: number, exact: boolean, color?: string) => (
    <span style={{ color, fontVariantNumeric: "tabular-nums" }}>
      <strong>{est}</strong>{!exact && <span style={{ color: "var(--muted)", fontSize: 11 }}> ±{half}</span>}
    </span>
  );

  return (
    <div style={{ background: "var(--panel)", borderRadius: 12, border: "1px solid #223", padding: "12px 14px" }}>
      <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap", marginBottom: 8 }}>
        <h3 style={{ fontSize: 13, letterSpacing: 1, color: "var(--muted)", margin: 0 }}>{title}</h3>
        <span style={{ marginLeft: "auto", fontSize: 12.5 }}>
          Scouting <strong style={{ color: left > 0 ? "#5aa8ff" : "#e06464" }}>{left}</strong>
          <span style={{ color: "var(--muted)" }}> / {SCOUT_BUDGET} assignments left</span>
        </span>
      </div>
      <div style={{ display: "flex", gap: 6, flexWrap: "wrap", marginBottom: 8 }}>
        <button style={chip(sortBy === "consensus")} onClick={() => setSortBy("consensus")}>Consensus rank</button>
        <button style={chip(sortBy === "mine")} onClick={() => setSortBy("mine")}>My board</button>
        <span style={{ width: 10 }} />
        {POS_FILTERS.map((f) => <button key={f} style={chip(pos === f)} onClick={() => setPos(f)}>{f}</button>)}
      </div>
      <div style={{ maxHeight: 480, overflowY: "auto" }}>
        <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 12.5 }}>
          <thead>
            <tr style={{ color: "var(--muted)", fontSize: 11, textAlign: "right" }}>
              <th style={{ textAlign: "left", padding: "4px 6px" }}>#</th>
              <th style={{ textAlign: "left", padding: "4px 6px" }}>Prospect</th>
              <th style={{ padding: "4px 6px" }}>Age</th>
              <th style={{ padding: "4px 6px" }}>OVR</th>
              <th style={{ padding: "4px 6px" }}>POT</th>
              <th style={{ padding: "4px 6px", textAlign: "left" }}>Report</th>
              <th />
            </tr>
          </thead>
          <tbody>
            {rows.map(({ p, r }) => (
              <tr key={p.id} style={{ borderTop: "1px solid #182230" }}>
                <td style={{ padding: "5px 6px", color: "var(--muted)", fontSize: 11 }}>{consensusRank.get(p.id)}</td>
                <td style={{ padding: "5px 6px" }}><span style={{ color: "var(--muted)", fontSize: 11, display: "inline-block", width: 22 }}>{p.pos}</span>{p.name}</td>
                <td style={{ padding: "5px 6px", textAlign: "right" }}>{p.age}</td>
                <td style={{ padding: "5px 6px", textAlign: "right" }}>{rating(r.ovr, (r.ovrHi - r.ovrLo) / 2, r.exact)}</td>
                <td style={{ padding: "5px 6px", textAlign: "right" }}>{rating(r.pot, Math.round((r.potHi - r.potLo) / 2), r.exact, "#4ad17a")}</td>
                <td style={{ padding: "5px 6px", whiteSpace: "nowrap" }} title={SCOUT_LEVEL_LABEL[r.level]}>
                  <span style={{ letterSpacing: 1, color: r.exact ? "#4ad17a" : "#5aa8ff" }}>{"●".repeat(r.level)}</span>
                  <span style={{ letterSpacing: 1, color: "#2a3a4a" }}>{"●".repeat(MAX_SCOUT_LEVEL - r.level)}</span>
                </td>
                <td style={{ padding: "5px 6px", textAlign: "right", whiteSpace: "nowrap" }}>
                  {!r.exact && (
                    <button onClick={() => scoutProspect(p.id)} disabled={left <= 0} title="Spend one scouting assignment to sharpen this report"
                      style={{ padding: "2px 8px", borderRadius: 6, border: "1px solid #2a3a4a", background: "transparent", color: left > 0 ? "#5aa8ff" : "#456", cursor: left > 0 ? "pointer" : "not-allowed", fontSize: 11, marginRight: canDraft ? 5 : 0 }}>Scout</button>
                  )}
                  {canDraft && onDraft && <button style={{ ...btn, padding: "3px 10px", fontSize: 12 }} onClick={() => onDraft(p.id)}>Draft</button>}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div style={{ fontSize: 11.5, color: "#567", marginTop: 8 }}>
        Ratings are your scouts' estimates — the true value lies within the ± range. Each assignment narrows it; three ({SCOUT_LEVEL_LABEL[MAX_SCOUT_LEVEL].toLowerCase()}) reveal the truth.
        The consensus rank is the public board, and it's not always right. Other teams draft from their own imperfect boards.
      </div>
    </div>
  );
}

export default function DraftRoom({ go }: { go?: (v: View) => void }) {
  const draft = useGm((s) => s.draft);
  const you = useGm((s) => s.teamTri);
  const classYear = useGm((s) => draftClassYear(s));
  const draftSelect = useGm((s) => s.draftSelect);
  const draftAutoTo = useGm((s) => s.draftAutoTo);
  const draftSimRest = useGm((s) => s.draftSimRest);
  const upcoming = useMemo(() => (draft ? [] : generateProspectClass(classYear, 240, classYear)), [draft, classYear]);

  if (!draft) {
    return (
      <div style={{ maxWidth: 1080, margin: "0 auto", padding: "20px 20px 60px" }}>
        <header style={{ display: "flex", alignItems: "baseline", gap: 14, flexWrap: "wrap", marginBottom: 14 }}>
          <h1 style={{ fontSize: 24, margin: 0 }}>{classYear} Draft — Scouting</h1>
          <span style={{ color: "var(--muted)", fontSize: 13 }}>
            The draft opens when you enter the offseason. Scout the class now so you know who to take.
          </span>
        </header>
        <ProspectBoard prospects={upcoming} canDraft={false} title={`${classYear} DRAFT CLASS (${upcoming.length})`} />
      </div>
    );
  }

  const complete = draft.onClock >= draft.order.length;
  const onClockTeam = draft.order[draft.onClock];
  const yourPick = onClockTeam === you;
  const yourRemaining = draft.order.slice(draft.onClock).filter((t) => t === you).length;
  const pick = (id: number) => { draftSelect(id); if (you) draftAutoTo(you); };
  const myPicks = draft.picks.filter((p) => p.team === you);

  return (
    <div style={{ maxWidth: 1180, margin: "0 auto", padding: "20px 20px 60px" }}>
      <header style={{ display: "flex", alignItems: "center", gap: 14, flexWrap: "wrap", marginBottom: 14 }}>
        <h1 style={{ fontSize: 24, margin: 0 }}>{draft.year} NHL Entry Draft</h1>
        {!complete && <span style={{ color: "var(--muted)", fontSize: 13 }}>Pick {draft.onClock + 1} of {draft.order.length} · Round {Math.floor(draft.onClock / 32) + 1}</span>}
        <div style={{ marginLeft: "auto", display: "flex", gap: 8 }}>
          {!complete && !yourPick && <button style={btn} onClick={() => you && draftAutoTo(you)}>Advance to my pick →</button>}
          {!complete && <button style={btn2} onClick={draftSimRest} title="Your picks are made from your scouting board">Sim entire draft</button>}
          {complete && <button style={btn} onClick={() => go?.("freeagency")}>Open Free Agency →</button>}
        </div>
      </header>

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
          ✅ Draft complete. Your class: {myPicks.map((p) => `${p.playerName}`).join(", ") || "no picks"}. Their true ratings are on your roster page.
        </div>
      )}

      <div style={{ display: "grid", gridTemplateColumns: "minmax(0, 1.6fr) minmax(0, 1fr)", gap: 16, alignItems: "start" }}>
        <ProspectBoard prospects={draft.pool} canDraft={yourPick && !complete} onDraft={pick} title={`AVAILABLE (${draft.pool.length})`} />

        <div style={{ background: "var(--panel)", borderRadius: 12, border: "1px solid #223", padding: "12px 14px" }}>
          <h3 style={{ fontSize: 13, letterSpacing: 1, color: "var(--muted)", margin: "0 0 8px" }}>DRAFT BOARD</h3>
          <div style={{ maxHeight: 520, overflowY: "auto" }}>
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
