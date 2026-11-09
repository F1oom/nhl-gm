import { useGm, usePlayerPool } from "../store.ts";
import { rosterOf, effectivePlayers, playerById } from "../league.ts";
import { autoLineupFor } from "../../engine/roster.ts";
import { skaterOffense, skaterDefense } from "../../engine/playerPower.ts";
import type { Lineup, PlayerId, LineF, PairD, SkaterAttributes } from "../../engine/types.ts";
import { peekSeason } from "../season/seasonSession.ts";
import { splitRoster } from "../../engine/minors.ts";
import { injuredSet, currentDay } from "../../engine/season/season.ts";

export default function LineupEditor({ tri }: { tri: string }) {
  const lineups = useGm((s) => s.lineups);
  const setLineup = useGm((s) => s.setLineup);
  const clearLineup = useGm((s) => s.clearLineup);

  const assignments = useGm((s) => s.assignments);
  const pool = usePlayerPool();
  const fullRoster = rosterOf(tri, pool);
  const minors = new Set(splitRoster(fullRoster, assignments).minors.map((p) => p.id));
  const roster = fullRoster.filter((p) => !minors.has(p.id)); // only the NHL roster dresses
  const auto = autoLineupFor(effectivePlayers(pool), tri, minors);
  const saved = lineups[tri];
  // older saved lineups have no second units — show (and save) the auto ones
  const lineup: Lineup = saved
    ? { ...saved, powerPlay2: saved.powerPlay2?.length ? saved.powerPlay2 : auto.powerPlay2, penaltyKill2: saved.penaltyKill2?.length ? saved.penaltyKill2 : auto.penaltyKill2 }
    : auto;
  const skaters = roster.filter((p) => p.skater).sort((a, b) => b.overall - a.overall);
  const goalies = roster.filter((p) => p.goalie).sort((a, b) => b.overall - a.overall);

  // Injured players (from the season in progress) are flagged; the coach dresses depth in their place.
  const season = peekSeason();
  const hurt = season && season.phase !== "complete" ? injuredSet(season, currentDay(season)) : new Set<number>();
  const usedIds = new Set([...lineup.forwardLines.flat(), ...lineup.defensePairs.flat(), lineup.starter]);
  const hurtInLineup = roster.filter((p) => hurt.has(p.id) && usedIds.has(p.id));

  const fwd = lineup.forwardLines.flat();
  const def = lineup.defensePairs.flat();

  const commit = (next: Partial<Lineup>) => setLineup(tri, { ...lineup, ...next });

  const unflattenF = (arr: (PlayerId | null)[]) =>
    [[arr[0], arr[1], arr[2]], [arr[3], arr[4], arr[5]], [arr[6], arr[7], arr[8]], [arr[9], arr[10], arr[11]]] as [LineF, LineF, LineF, LineF];
  const unflattenD = (arr: (PlayerId | null)[]) =>
    [[arr[0], arr[1]], [arr[2], arr[3]], [arr[4], arr[5]]] as [PairD, PairD, PairD];

  const swapInto = (arr: (PlayerId | null)[], i: number, id: PlayerId) => {
    const next = [...arr];
    const j = next.indexOf(id);
    if (j >= 0 && j !== i) { [next[i], next[j]] = [next[j], next[i]]; } else { next[i] = id; }
    return next;
  };

  const setF = (i: number, id: PlayerId) => commit({ forwardLines: unflattenF(swapInto(fwd, i, id)) });
  const setD = (i: number, id: PlayerId) => commit({ defensePairs: unflattenD(swapInto(def, i, id)) });
  type UnitKey = "powerPlay1" | "powerPlay2" | "penaltyKill1" | "penaltyKill2";
  const setUnit = (key: UnitKey, i: number, id: PlayerId) => {
    const n = swapInto(lineup[key] ?? [], i, id).filter((x): x is PlayerId => x != null);
    commit({ [key]: n } as Partial<Lineup>);
  };

  const Slot = ({ value, onChange, pool }: { value: PlayerId | null; onChange: (id: PlayerId) => void; pool: typeof skaters }) => (
    <select
      value={value ?? ""}
      onChange={(e) => onChange(Number(e.target.value))}
      style={{ background: "#121a24", color: "var(--ink)", border: "1px solid #223", borderRadius: 6, padding: "5px 6px", fontSize: 12.5, width: "100%" }}
    >
      {value == null && <option value="">— empty —</option>}
      {pool.map((p) => <option key={p.id} value={p.id}>{hurt.has(p.id) ? "🚑 " : ""}{p.name} · {p.overall} {p.pos}</option>)}
    </select>
  );

  const rosterById = new Map(roster.map((p) => [p.id, p]));
  const attrsOf = (ids: (PlayerId | null)[]): SkaterAttributes[] =>
    ids.map((id) => (id != null ? (rosterById.get(id)?.skater ?? playerById(id)?.skater) : null)).filter((s): s is SkaterAttributes => !!s);
  const avg = (ns: number[]) => (ns.length ? Math.round(ns.reduce((a, b) => a + b, 0) / ns.length) : 0);
  const lineOff = (ids: (PlayerId | null)[]) => avg(attrsOf(ids).map(skaterOffense));
  const pairDef = (ids: (PlayerId | null)[]) => avg(attrsOf(ids).map(skaterDefense));

  const section: React.CSSProperties = { marginBottom: 16 };
  const label: React.CSSProperties = { fontSize: 12, letterSpacing: 1, color: "var(--muted)", fontWeight: 700, marginBottom: 8 };
  const rating = (n: number, kind: "O" | "D") => (
    <span style={{ fontSize: 11, fontWeight: 700, color: kind === "O" ? "#4ad17a" : "#5aa8ff", whiteSpace: "nowrap" }}>{kind}{n}</span>
  );

  return (
    <div style={{ background: "var(--panel)", borderRadius: 12, border: "1px solid #223", padding: 16 }}>
      <div style={{ display: "flex", alignItems: "center", marginBottom: 14 }}>
        <h3 style={{ fontSize: 15, margin: 0 }}>Lineup</h3>
        <span style={{ marginLeft: 10, fontSize: 12, color: lineups[tri] ? "#d8a13a" : "var(--muted)" }}>
          {lineups[tri] ? "Custom lineup" : "Auto lineup"}
        </span>
        <button onClick={() => clearLineup(tri)} style={{ marginLeft: "auto", padding: "5px 10px", borderRadius: 6, border: "1px solid #2a3a4a", background: "#1a2430", color: "var(--ink)", fontSize: 12, cursor: "pointer" }}>
          Reset to auto
        </button>
      </div>

      {hurtInLineup.length > 0 && (
        <div style={{ fontSize: 12, color: "#e0a0a0", background: "#2a1a1a", border: "1px solid #4a2a2a", borderRadius: 8, padding: "7px 10px", marginBottom: 12 }}>
          🚑 {hurtInLineup.map((p) => p.name).join(", ")} {hurtInLineup.length === 1 ? "is" : "are"} injured — depth players will dress in {hurtInLineup.length === 1 ? "that spot" : "those spots"} until you change it.
        </div>
      )}

      <div style={section}>
        <div style={label}>FORWARD LINES &nbsp; <span style={{ color: "#567" }}>LW · C · RW</span></div>
        {[0, 1, 2, 3].map((l) => {
          const ids = [fwd[l * 3], fwd[l * 3 + 1], fwd[l * 3 + 2]];
          return (
            <div key={l} style={{ display: "grid", gridTemplateColumns: "20px 1fr 1fr 1fr 34px", gap: 6, alignItems: "center", marginBottom: 6 }}>
              <span style={{ color: "var(--muted)", fontSize: 12 }}>{l + 1}</span>
              {[0, 1, 2].map((k) => <Slot key={k} value={ids[k]} pool={skaters} onChange={(id) => setF(l * 3 + k, id)} />)}
              {rating(lineOff(ids), "O")}
            </div>
          );
        })}
      </div>

      <div style={section}>
        <div style={label}>DEFENSE PAIRS &nbsp; <span style={{ color: "#567" }}>LD · RD</span></div>
        {[0, 1, 2].map((p) => {
          const ids = [def[p * 2], def[p * 2 + 1]];
          return (
            <div key={p} style={{ display: "grid", gridTemplateColumns: "20px 1fr 1fr 34px", gap: 6, alignItems: "center", marginBottom: 6 }}>
              <span style={{ color: "var(--muted)", fontSize: 12 }}>{p + 1}</span>
              {[0, 1].map((k) => <Slot key={k} value={ids[k]} pool={skaters} onChange={(id) => setD(p * 2 + k, id)} />)}
              {rating(pairDef(ids), "D")}
            </div>
          );
        })}
      </div>

      <div style={section}>
        <div style={label}>GOALTENDING &nbsp; <span style={{ color: "#567" }}>STARTER · BACKUP</span></div>
        <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 6 }}>
          <Slot value={lineup.starter} pool={goalies} onChange={(id) => commit({ starter: id })} />
          <Slot value={lineup.backup} pool={goalies} onChange={(id) => commit({ backup: id })} />
        </div>
      </div>

      <div style={section}>
        <div style={label}>POWER PLAY &nbsp; <span style={{ color: "#567" }}>PP1 takes the first ~70s, PP2 the rest</span></div>
        {(["powerPlay1", "powerPlay2"] as const).map((key, u) => {
          const ids = lineup[key] ?? [];
          return (
            <div key={key} style={{ display: "grid", gridTemplateColumns: "30px repeat(5, 1fr) 34px", gap: 6, alignItems: "center", marginBottom: 6 }}>
              <span style={{ color: "var(--muted)", fontSize: 11 }}>PP{u + 1}</span>
              {[0, 1, 2, 3, 4].map((i) => <Slot key={i} value={ids[i] ?? null} pool={skaters} onChange={(id) => setUnit(key, i, id)} />)}
              {rating(lineOff(ids), "O")}
            </div>
          );
        })}
      </div>

      <div>
        <div style={label}>PENALTY KILL &nbsp; <span style={{ color: "#567" }}>PK1 kills the first minute, PK2 the second</span></div>
        {(["penaltyKill1", "penaltyKill2"] as const).map((key, u) => {
          const ids = lineup[key] ?? [];
          return (
            <div key={key} style={{ display: "grid", gridTemplateColumns: "30px repeat(4, 1fr) 34px", gap: 6, alignItems: "center", marginBottom: 6 }}>
              <span style={{ color: "var(--muted)", fontSize: 11 }}>PK{u + 1}</span>
              {[0, 1, 2, 3].map((i) => <Slot key={i} value={ids[i] ?? null} pool={skaters} onChange={(id) => setUnit(key, i, id)} />)}
              {rating(pairDef(ids), "D")}
            </div>
          );
        })}
      </div>
    </div>
  );
}
