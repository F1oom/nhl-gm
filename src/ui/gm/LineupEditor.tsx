import { useGm, usePlayerPool } from "../store.ts";
import { rosterOf, effectivePlayers, playerById } from "../league.ts";
import { autoLineupFor } from "../../engine/roster.ts";
import { skaterOffense, skaterDefense } from "../../engine/playerPower.ts";
import type { Lineup, PlayerId, LineF, PairD, SkaterAttributes } from "../../engine/types.ts";
import { peekSeason } from "../season/seasonSession.ts";
import { splitRoster } from "../../engine/minors.ts";
import { injuredSet, currentDay } from "../../engine/season/season.ts";

export default function LineupEditor({ tri, part = "lines" }: { tri: string; part?: "lines" | "special" }) {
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

  const Slot = ({ value, onChange, pool, label }: { value: PlayerId | null; onChange: (id: PlayerId) => void; pool: typeof skaters; label: string }) => (
    <select className="field compact" aria-label={label} value={value ?? ""} onChange={(e) => onChange(Number(e.target.value))}>
      {value == null && <option value="">Empty</option>}
      {pool.map((p) => <option key={p.id} value={p.id}>{p.name.split(" ").slice(1).join(" ") || p.name} ({p.overall} {p.pos}){hurt.has(p.id) ? ", injured" : ""}</option>)}
    </select>
  );

  const rosterById = new Map(roster.map((p) => [p.id, p]));
  const attrsOf = (ids: (PlayerId | null)[]): SkaterAttributes[] =>
    ids.map((id) => (id != null ? (rosterById.get(id)?.skater ?? playerById(id)?.skater) : null)).filter((s): s is SkaterAttributes => !!s);
  const avg = (ns: number[]) => (ns.length ? Math.round(ns.reduce((a, b) => a + b, 0) / ns.length) : 0);
  const lineOff = (ids: (PlayerId | null)[]) => avg(attrsOf(ids).map(skaterOffense));
  const pairDef = (ids: (PlayerId | null)[]) => avg(attrsOf(ids).map(skaterDefense));

  const unitRows = (keys: readonly ("powerPlay1" | "powerPlay2" | "penaltyKill1" | "penaltyKill2")[], size: number, name: string, kind: "O" | "D") =>
    keys.map((key, u) => {
      const ids = lineup[key] ?? [];
      return (
        <tr key={key}>
          <td className="l dim">{name}{u + 1}</td>
          {Array.from({ length: size }, (_, i) => <td key={i} className="l"><Slot label={`${name}${u + 1} slot ${i + 1}`} value={ids[i] ?? null} pool={skaters} onChange={(id) => setUnit(key, i, id)} /></td>)}
          {size < 5 && <td />}
          <td className="dim">{kind === "O" ? lineOff(ids) : pairDef(ids)}</td>
        </tr>
      );
    });

  if (part === "special") {
    return (
      <section className="sheet">
        <div className="sheet-head">
          <h2>Special teams</h2>
          <span className="note">PP1 takes the first ~80 seconds of a power play, PK1 the first minute of a kill</span>
        </div>
        <div className="tbl-wrap" style={{ padding: "0 var(--sp-2) var(--sp-2)" }}>
          <table className="tbl compact">
            <thead><tr><th className="l">Unit</th><th className="l" colSpan={5}>Players</th><th title="Average offense (power play) or defense (penalty kill)">Rating</th></tr></thead>
            <tbody>
              {unitRows(["powerPlay1", "powerPlay2"] as const, 5, "PP", "O")}
              {unitRows(["penaltyKill1", "penaltyKill2"] as const, 4, "PK", "D")}
            </tbody>
          </table>
        </div>
      </section>
    );
  }

  return (
    <section className="sheet">
      <div className="sheet-head">
        <h2>Lines</h2>
        <span className="note">{lineups[tri] ? "Your lineup" : "Coach's lineup"}</span>
        <div className="tools"><button className="btn btn-sm" onClick={() => clearLineup(tri)} disabled={!lineups[tri]}>Let the coach set it</button></div>
      </div>
      {hurtInLineup.length > 0 && (
        <div className="callout warn" style={{ margin: "var(--sp-3) var(--sp-4) 0" }}>
          <span>{hurtInLineup.map((p) => p.name).join(", ")} {hurtInLineup.length === 1 ? "is" : "are"} injured. Depth players dress in {hurtInLineup.length === 1 ? "that spot" : "those spots"} until you change it.</span>
        </div>
      )}
      <div className="tbl-wrap" style={{ padding: "0 var(--sp-2) var(--sp-2)" }}>
        <table className="tbl compact">
          <thead>
            <tr><th className="l">Forwards</th><th className="l">Left wing</th><th className="l">Center</th><th className="l">Right wing</th><th /><th title="Average offense of the unit">Off</th></tr>
          </thead>
          <tbody>
            {[0, 1, 2, 3].map((l) => {
              const ids = [fwd[l * 3], fwd[l * 3 + 1], fwd[l * 3 + 2]];
              return (
                <tr key={l}>
                  <td className="l dim">Line {l + 1}</td>
                  {[0, 1, 2].map((k) => <td key={k} className="l"><Slot label={`Line ${l + 1} ${["left wing", "center", "right wing"][k]}`} value={ids[k]} pool={skaters} onChange={(id) => setF(l * 3 + k, id)} /></td>)}
                  <td />
                  <td className="dim">{lineOff(ids)}</td>
                </tr>
              );
            })}
          </tbody>
          <thead>
            <tr><th className="l">Defense</th><th className="l">Left</th><th className="l">Right</th><th /><th /><th title="Average defense of the pair">Def</th></tr>
          </thead>
          <tbody>
            {[0, 1, 2].map((pr) => {
              const ids = [def[pr * 2], def[pr * 2 + 1]];
              return (
                <tr key={pr}>
                  <td className="l dim">Pair {pr + 1}</td>
                  {[0, 1].map((k) => <td key={k} className="l"><Slot label={`Pair ${pr + 1} ${k ? "right" : "left"}`} value={ids[k]} pool={skaters} onChange={(id) => setD(pr * 2 + k, id)} /></td>)}
                  <td /><td />
                  <td className="dim">{pairDef(ids)}</td>
                </tr>
              );
            })}
          </tbody>
          <thead>
            <tr><th className="l">Goal</th><th className="l">Starter</th><th className="l">Backup</th><th /><th /><th /></tr>
          </thead>
          <tbody>
            <tr>
              <td className="l dim">Net</td>
              <td className="l"><Slot label="Starting goalie" value={lineup.starter} pool={goalies} onChange={(id) => commit({ starter: id })} /></td>
              <td className="l"><Slot label="Backup goalie" value={lineup.backup} pool={goalies} onChange={(id) => commit({ backup: id })} /></td>
              <td /><td /><td />
            </tr>
          </tbody>
        </table>
      </div>
    </section>
  );
}
