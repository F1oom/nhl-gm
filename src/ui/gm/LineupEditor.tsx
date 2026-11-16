import { useGm, usePlayerPool } from "../store.ts";
import { rosterOf, effectivePlayers, playerById } from "../league.ts";
import { autoLineupFor, withCoachUnits } from "../../engine/roster.ts";
import { skaterOffense, skaterDefense } from "../../engine/playerPower.ts";
import type { Lineup, PlayerId, LineF, PairD, SkaterAttributes, ExtraUnit } from "../../engine/types.ts";
import { peekSeason } from "../season/seasonSession.ts";
import { splitRoster } from "../../engine/minors.ts";
import { injuredSet, currentDay } from "../../engine/season/season.ts";
import { suspendedIds } from "../../engine/season/safety.ts";
import { cfPct, xgfPct } from "../../engine/advstats.ts";
import type { OnIce } from "../../engine/sim/events.ts";
import { unitKey, lineChemistry, lineChemLabel, lineChemRating, type ChemPart } from "../../engine/lineChem.ts";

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
  // older saved lineups lack the second and odd-man units: show (and save) the coach's
  const lineup: Lineup = saved ? withCoachUnits(saved, auto) : auto;
  const skaters = roster.filter((p) => p.skater).sort((a, b) => b.overall - a.overall);
  const goalies = roster.filter((p) => p.goalie).sort((a, b) => b.overall - a.overall);

  // Injured players (from the season in progress) are flagged; the coach dresses depth in their place.
  const season = peekSeason();
  const hurt = season && season.phase !== "complete" ? injuredSet(season, currentDay(season)) : new Set<number>();
  const banned = season && season.phase !== "complete" ? suspendedIds(season.suspensions) : new Set<number>();
  // what a line or pair has done together at 5-on-5 this season
  const together = (kind: "F" | "D", ids: (PlayerId | null)[]): OnIce | undefined =>
    season && ids.every((x) => x != null) ? season.unitAdv?.[unitKey(kind, ids as PlayerId[])] : undefined;
  const byId = new Map(fullRoster.map((p) => [p.id, p]));
  const chemFor = (kind: "F" | "D", ids: (PlayerId | null)[]) => {
    const ps = ids.map((id) => (id == null ? undefined : byId.get(id)));
    return ps.every((p) => !!p) ? lineChemistry(kind, ps as NonNullable<(typeof ps)[number]>[], together(kind, ids), season?.teamAdv?.[tri]) : null;
  };
  // combinations that have worked: units of healthy players on your roster, with time together, that aren't together now
  const current = new Set([...lineup.forwardLines.map((l) => l.every((x) => x != null) ? unitKey("F", l as PlayerId[]) : ""), ...lineup.defensePairs.map((d) => d.every((x) => x != null) ? unitKey("D", d as PlayerId[]) : "")]);
  const available = new Set(roster.filter((p) => p.skater && !hurt.has(p.id)).map((p) => p.id));
  const worked = Object.entries(season?.unitAdv ?? {})
    .filter(([k, o]) => !current.has(k) && o.toi >= 40 * 60)
    .map(([k, o]) => ({ kind: k[0] as "F" | "D", ids: k.slice(2).split(",").map(Number), o }))
    .filter((u) => u.ids.every((id) => available.has(id)))
    .map((u) => ({ ...u, chem: chemFor(u.kind, u.ids)! }))
    .filter((u) => u.chem && u.chem.value >= 56)
    .sort((a, b) => b.chem.value - a.chem.value);
  const suggestions = [...worked.filter((u) => u.kind === "F").slice(0, 3), ...worked.filter((u) => u.kind === "D").slice(0, 2)];
  /** Put a unit together on a line or pair: a centre in the middle, wingers and defencemen on their natural sides. */
  const placeUnit = (kind: "F" | "D", slot: number, ids: number[]) => {
    const ps = ids.map((id) => byId.get(id)!);
    let order: number[];
    if (kind === "F") {
      const c = ps.find((p) => p.pos === "C") ?? ps[0];
      const rest = ps.filter((p) => p !== c);
      const lw = rest.find((p) => p.pos === "LW") ?? rest.find((p) => p.shoots === "L") ?? rest[0];
      const rw = rest.find((p) => p !== lw)!;
      order = [lw.id, c.id, rw.id];
      let arr = fwd;
      order.forEach((id, k) => { arr = swapInto(arr, slot * 3 + k, id); });
      commit({ forwardLines: unflattenF(arr) });
    } else {
      const left = ps.find((p) => p.shoots === "L") ?? ps[0];
      order = [left.id, ps.find((p) => p !== left)!.id];
      let arr = def;
      order.forEach((id, k) => { arr = swapInto(arr, slot * 2 + k, id); });
      commit({ defensePairs: unflattenD(arr) });
    }
  };
  const last = (id: number) => byId.get(id)?.name.split(" ").slice(-1)[0] ?? `#${id}`;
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
  type UnitKey = "powerPlay1" | "powerPlay2" | "penaltyKill1" | "penaltyKill2" | ExtraUnit;
  const setUnit = (key: UnitKey, i: number, id: PlayerId) => {
    const n = swapInto(lineup[key] ?? [], i, id).filter((x): x is PlayerId => x != null);
    commit({ [key]: n } as Partial<Lineup>);
  };

  const Slot = ({ value, onChange, pool, label }: { value: PlayerId | null; onChange: (id: PlayerId) => void; pool: typeof skaters; label: string }) => (
    <select className="field compact" aria-label={label} value={value ?? ""} onChange={(e) => onChange(Number(e.target.value))}>
      {value == null && <option value="">Empty</option>}
      {pool.map((p) => <option key={p.id} value={p.id}>{p.name.split(" ").slice(1).join(" ") || p.name} ({p.overall} {p.pos}){banned.has(p.id) ? ", suspended" : hurt.has(p.id) ? ", out" : ""}</option>)}
    </select>
  );

  const rosterById = new Map(roster.map((p) => [p.id, p]));
  const attrsOf = (ids: (PlayerId | null)[]): SkaterAttributes[] =>
    ids.map((id) => (id != null ? (rosterById.get(id)?.skater ?? playerById(id)?.skater) : null)).filter((s): s is SkaterAttributes => !!s);
  const avg = (ns: number[]) => (ns.length ? Math.round(ns.reduce((a, b) => a + b, 0) / ns.length) : 0);
  const lineOff = (ids: (PlayerId | null)[]) => avg(attrsOf(ids).map(skaterOffense));
  const pairDef = (ids: (PlayerId | null)[]) => avg(attrsOf(ids).map(skaterDefense));

  const finishing = (ids: (PlayerId | null)[]) => avg(attrsOf(ids).map((a) => a.finishing));
  const twoWay = (ids: (PlayerId | null)[]) => avg(attrsOf(ids).map((a) => (skaterOffense(a) + skaterDefense(a)) / 2));
  const unitRow = (key: UnitKey, size: number, label: string, kind: "O" | "D" | "B" | "S") => {
    const ids = lineup[key] ?? [];
    return (
      <tr key={key}>
        <td className="l dim">{label}</td>
        {Array.from({ length: size }, (_, i) => <td key={i} className="l"><Slot label={`${label} slot ${i + 1}`} value={ids[i] ?? null} pool={skaters} onChange={(id) => setUnit(key, i, id)} /></td>)}
        {Array.from({ length: 5 - size }, (_, i) => <td key={`e${i}`} />)}
        <td className="dim" title={kind === "O" ? "Average offence" : kind === "D" ? "Average defence" : kind === "B" ? "Average of offence and defence" : "Average finishing"}>{kind === "O" ? lineOff(ids) : kind === "D" ? pairDef(ids) : kind === "B" ? twoWay(ids) : finishing(ids)}</td>
      </tr>
    );
  };
  const group = (title: string, note: string) => <tr key={title} className="group"><td colSpan={7}>{title} <span className="faint" style={{ fontWeight: 400 }}>{note}</span></td></tr>;

  if (part === "special") {
    return (
      <section className="sheet">
        <div className="sheet-head">
          <h2>Special teams</h2>
          <span className="note">every man-advantage, short-handed and overtime situation</span>
        </div>
        <div className="tbl-wrap" style={{ padding: "0 var(--sp-2) var(--sp-2)" }}>
          <table className="tbl compact">
            <thead><tr><th className="l">Unit</th><th className="l" colSpan={5}>Players</th><th title="Offence (power play), defence (penalty kill), both (4-on-4), finishing (shootout)">Rating</th></tr></thead>
            <tbody>
              {group("Power play", "PP1 takes the first ~80 seconds, PP2 the rest")}
              {unitRow("powerPlay1", 5, "PP1", "O")}
              {unitRow("powerPlay2", 5, "PP2", "O")}
              {unitRow("fourOnThree", 4, "4-on-3", "O")}
              {group("Penalty kill", "PK1 kills the first minute, PK2 the second; three men kill a 5-on-3")}
              {unitRow("penaltyKill1", 4, "PK1", "D")}
              {unitRow("penaltyKill2", 4, "PK2", "D")}
              {unitRow("penaltyKill3", 3, "PK 3-man", "D")}
              {group("4-on-4", "when both sides are a man down")}
              {unitRow("fourOnFour", 4, "4-on-4", "B")}
              {group("Overtime, 3-on-3", "the two units alternate, about 45 seconds a shift")}
              {unitRow("overtime1", 3, "OT1", "O")}
              {unitRow("overtime2", 3, "OT2", "O")}
              {group("Shootout", "your shooters in order; after five, the best finishers left")}
              {unitRow("shootout", 5, "Order", "S")}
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
          <span>{hurtInLineup.map((p) => `${p.name}${banned.has(p.id) ? " (suspended)" : ""}`).join(", ")} {hurtInLineup.length === 1 ? "is" : "are"} out. Depth players dress in {hurtInLineup.length === 1 ? "that spot" : "those spots"} until you change it.</span>
        </div>
      )}
      <div className="tbl-wrap" style={{ padding: "0 var(--sp-2) var(--sp-2)" }}>
        <table className="tbl compact">
          <thead>
            <tr><th className="l">Forwards</th><th className="l">Left wing</th><th className="l">Center</th><th className="l">Right wing</th><th className="l" title="These three (or these two) together at 5-on-5 this season: minutes, shot-attempt share (CF%) and expected-goal share (xGF%)">Together at 5-on-5</th><th title="Line chemistry: fit, time together and how they've played together. Hover a value for what's behind it">Chem</th><th title="Average offense of the unit">Off</th></tr>
          </thead>
          <tbody>
            {[0, 1, 2, 3].map((l) => {
              const ids = [fwd[l * 3], fwd[l * 3 + 1], fwd[l * 3 + 2]];
              return (
                <tr key={l}>
                  <td className="l dim">Line {l + 1}</td>
                  {[0, 1, 2].map((k) => <td key={k} className="l"><Slot label={`Line ${l + 1} ${["left wing", "center", "right wing"][k]}`} value={ids[k]} pool={skaters} onChange={(id) => setF(l * 3 + k, id)} /></td>)}
                  <td className="l"><Together o={together("F", ids)} /></td>
                  <td><Chem c={chemFor("F", ids)} /></td>
                  <td className="dim">{lineOff(ids)}</td>
                </tr>
              );
            })}
          </tbody>
          <thead>
            <tr><th className="l">Defense</th><th className="l">Left</th><th className="l">Right</th><th /><th /><th /><th title="Average defense of the pair">Def</th></tr>
          </thead>
          <tbody>
            {[0, 1, 2].map((pr) => {
              const ids = [def[pr * 2], def[pr * 2 + 1]];
              return (
                <tr key={pr}>
                  <td className="l dim">Pair {pr + 1}</td>
                  {[0, 1].map((k) => <td key={k} className="l"><Slot label={`Pair ${pr + 1} ${k ? "right" : "left"}`} value={ids[k]} pool={skaters} onChange={(id) => setD(pr * 2 + k, id)} /></td>)}
                  <td /><td className="l"><Together o={together("D", ids)} /></td>
                  <td><Chem c={chemFor("D", ids)} /></td>
                  <td className="dim">{pairDef(ids)}</td>
                </tr>
              );
            })}
          </tbody>
          <thead>
            <tr><th className="l">Goal</th><th className="l">Starter</th><th className="l">Backup</th><th /><th /><th /><th /></tr>
          </thead>
          <tbody>
            <tr>
              <td className="l dim">Net</td>
              <td className="l"><Slot label="Starting goalie" value={lineup.starter} pool={goalies} onChange={(id) => commit({ starter: id })} /></td>
              <td className="l"><Slot label="Backup goalie" value={lineup.backup} pool={goalies} onChange={(id) => commit({ backup: id })} /></td>
              <td /><td /><td /><td />
            </tr>
          </tbody>
        </table>
      </div>
      {suggestions.length > 0 && (
        <div className="chem-suggest">
          <h3>Combinations that have worked</h3>
          <p className="small muted">Lines and pairs from your roster that have played together this season and clicked, outplaying the rest of the team. Putting one together swaps them in: a player it displaces takes the newcomer's old spot, or comes out of the lineup if the newcomer wasn't dressed.</p>
          <ul>{suggestions.map((u) => (
            <li key={unitKey(u.kind, u.ids)}>
              <span className="grow"><strong>{u.ids.map(last).join(" – ")}</strong> <span className="small dim">{Math.round(u.o.toi / 60)} min together, xGF {xgfPct(u.o).toFixed(1)}%</span></span>
              <Chem c={u.chem} />
              <span className="row-wrap" style={{ gap: 4 }}>{(u.kind === "F" ? [0, 1, 2, 3] : [0, 1, 2]).map((i) => (
                <button key={i} className="btn btn-sm" title={`Put them together as ${u.kind === "F" ? "line" : "pair"} ${i + 1}`} onClick={() => placeUnit(u.kind, i, u.ids)}>{u.kind === "F" ? "L" : "P"}{i + 1}</button>
              ))}</span>
            </li>
          ))}</ul>
        </div>
      )}
    </section>
  );
}

/** A unit's chemistry, with what's behind it on hover. */
function Chem({ c }: { c: { value: number; parts: ChemPart[] } | null }) {
  if (!c) return <span className="faint">—</span>;
  const tone = c.value >= 58 ? "good-t" : c.value < 45 ? "bad-t" : "";
  const r = lineChemRating(c.value);
  const why = `${lineChemLabel(c.value)} (${r >= 0 ? "+" : "−"}${Math.abs(r).toFixed(1)} on the ice). ${c.parts.length ? c.parts.map((x) => `${x.delta > 0 ? "+" : "−"}${Math.abs(x.delta)} ${x.label}`).join("; ") : "Nothing for or against yet"}.`;
  return <span className={`strong ${tone}`} title={why} aria-label={`Chemistry ${c.value}: ${why}`}>{c.value}</span>;
}

/** Minutes together at 5-on-5 and the shares, coloured when they're clearly good or bad. */
function Together({ o }: { o?: OnIce }) {
  if (!o || o.toi < 60) return <span className="faint small">not together yet</span>;
  const cf = cfPct(o), xg = xgfPct(o);
  const t = (v: number) => (!Number.isFinite(v) || o.toi < 20 * 60 ? "" : v >= 53 ? "good-t" : v < 47 ? "bad-t" : "");
  return (
    <span className="small" title={`${Math.round(o.toi / 60)} minutes together at 5-on-5. Shot attempts ${o.cf}–${o.ca}, expected goals ${o.xgf.toFixed(1)}–${o.xga.toFixed(1)}, goals ${o.gf}–${o.ga}.`}>
      <span className="dim">{Math.round(o.toi / 60)} min</span> CF <span className={t(cf)}>{Number.isFinite(cf) ? cf.toFixed(1) : "—"}%</span> xGF <span className={t(xg)}>{Number.isFinite(xg) ? xg.toFixed(1) : "—"}%</span> <span className="dim">GF {o.gf}–{o.ga}</span>
    </span>
  );
}
