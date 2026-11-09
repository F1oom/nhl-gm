import { useGm } from "../store.ts";
import { REGULAR_SEASON_GAMES } from "../../engine/season/schedule.ts";
import { DEFAULT_TACTICS, BACKUP_SHARE, TACTIC_LABELS, type Tactics } from "../../engine/tactics.ts";

type Key = keyof typeof TACTIC_LABELS;

const HELP: Record<Key, Record<string, string>> = {
  style: {
    offensive: "Push the pace: more chances for, but more left behind. Higher-event games favour the better team.",
    balanced: "No tilt either way.",
    defensive: "Clog the neutral zone: fewer chances against, fewer for. Low-event games give underdogs a shot.",
  },
  forecheck: {
    passive: "Sit back: fewer penalties and fresher legs, but opponents get more looks.",
    normal: "Standard pressure.",
    aggressive: "Hound the puck: more turnovers forced, but more penalties and faster fatigue.",
  },
  deployment: {
    ride: "Stars play big minutes and wear down late; the 4th line barely plays.",
    balanced: "A typical depth chart — top lines lean a little heavier.",
    roll: "Even minutes across all four lines; fresh legs, but your depth plays real time.",
  },
  goalieWorkload: {
    heavy: "Starter plays nearly every night, but tires (less so with high stamina).",
    normal: "A typical starter / backup split.",
    split: "Backup gets close to half the starts; the starter stays fresh.",
  },
  goaliePull: {
    conservative: "Pull late (~1:15 down one): fewer empty-netters against, less time to tie it.",
    normal: "Pull around 2:10 down one, 3:10 down two.",
    aggressive: "Pull early (~3:20 down one): more time with six attackers, more empty-netters against.",
  },
};

const TITLES: Record<Key, string> = { style: "STYLE", forecheck: "FORECHECK", deployment: "LINE DEPLOYMENT", goalieWorkload: "GOALIE WORKLOAD", goaliePull: "PULLING THE GOALIE" };

export default function TacticsPanel({ tri }: { tri: string }) {
  const saved = useGm((s) => s.tactics[tri]);
  const setTactics = useGm((s) => s.setTactics);
  const t: Tactics = { ...DEFAULT_TACTICS, ...saved };
  const set = (patch: Partial<Tactics>) => setTactics(tri, { ...t, ...patch });
  const isDefault = (Object.keys(DEFAULT_TACTICS) as (keyof Tactics)[]).every((k) => t[k] === DEFAULT_TACTICS[k]);

  const label: React.CSSProperties = { fontSize: 12, letterSpacing: 1, color: "var(--muted)", fontWeight: 700, marginBottom: 6 };
  const starts = Math.round(REGULAR_SEASON_GAMES * (1 - BACKUP_SHARE[t.goalieWorkload]));

  const Seg = ({ k }: { k: Key }) => {
    const opts = Object.entries(TACTIC_LABELS[k]) as [string, string][];
    const value = t[k] as string;
    return (
      <div>
        <div style={label}>
          {TITLES[k]}
          {k === "goalieWorkload" && <span style={{ color: "#567", fontWeight: 600, letterSpacing: 0 }}> &nbsp;· starter ≈ {starts} of {REGULAR_SEASON_GAMES} starts</span>}
        </div>
        <div role="radiogroup" aria-label={TITLES[k]} style={{ display: "grid", gridTemplateColumns: `repeat(${opts.length}, 1fr)`, gap: 4, background: "#0e151d", padding: 3, borderRadius: 8, border: "1px solid #1f2b38" }}>
          {opts.map(([v, text]) => (
            <button key={v} role="radio" aria-checked={value === v} onClick={() => set({ [k]: v } as Partial<Tactics>)}
              style={{ padding: "6px 4px", borderRadius: 6, border: "none", cursor: "pointer", fontSize: 12.5, fontWeight: 600,
                background: value === v ? "var(--accent)" : "transparent", color: value === v ? "#fff" : "var(--muted)" }}>
              {text}
            </button>
          ))}
        </div>
        <div style={{ fontSize: 11.5, color: "var(--muted)", marginTop: 5, minHeight: 30, lineHeight: 1.35 }}>{HELP[k][value]}</div>
      </div>
    );
  };

  return (
    <div style={{ background: "var(--panel)", borderRadius: 12, border: "1px solid #223", padding: 16 }}>
      <div style={{ display: "flex", alignItems: "center", marginBottom: 12 }}>
        <h3 style={{ fontSize: 15, margin: 0 }}>Tactics</h3>
        <span style={{ marginLeft: 10, fontSize: 12, color: isDefault ? "var(--muted)" : "#d8a13a" }}>{isDefault ? "Default" : "Custom"}</span>
        <button onClick={() => setTactics(tri, DEFAULT_TACTICS)} disabled={isDefault}
          style={{ marginLeft: "auto", padding: "5px 10px", borderRadius: 6, border: "1px solid #2a3a4a", background: "#1a2430", color: "var(--ink)", fontSize: 12, cursor: isDefault ? "default" : "pointer", opacity: isDefault ? 0.5 : 1 }}>
          Reset
        </button>
      </div>
      <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "10px 18px" }}>
        <Seg k="style" />
        <Seg k="forecheck" />
        <Seg k="deployment" />
        <Seg k="goalieWorkload" />
        <Seg k="goaliePull" />
      </div>
      <label style={{ display: "flex", alignItems: "center", gap: 8, fontSize: 12.5, marginTop: 4, cursor: "pointer" }}>
        <input type="checkbox" checked={t.adaptive} onChange={(e) => set({ adaptive: e.target.checked })} />
        <span><b>Adapt to the score</b> <span style={{ color: "var(--muted)" }}>— last 10 minutes: chase when trailing, lock it down when leading</span></span>
      </label>
      <div style={{ fontSize: 11.5, color: "#567", marginTop: 10 }}>Changes take effect from your next game, including mid-season.</div>
    </div>
  );
}
