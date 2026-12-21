import { useEffect, useRef, useState, type PointerEvent as ReactPointerEvent } from "react";
import { useGm, usePlayerPool } from "../store.ts";
import { useNav } from "../nav.ts";
import { rosterOf, effectivePlayers, playerById, shortNames } from "../league.ts";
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
  // Injured players (from the season in progress) are flagged. The coach's own lineup is built around them; yours, depth fills their spots.
  const season = peekSeason();
  const hurt = season && season.phase !== "complete" ? injuredSet(season, currentDay(season)) : new Set<number>();
  const banned = season && season.phase !== "complete" ? suspendedIds(season.suspensions) : new Set<number>();
  const auto = autoLineupFor(effectivePlayers(pool), tri, new Set([...minors, ...hurt, ...banned]));
  const saved = lineups[tri];
  // older saved lineups lack the second and odd-man units: show (and save) the coach's
  const lineup: Lineup = saved ? withCoachUnits(saved, auto) : auto;
  const skaters = roster.filter((p) => p.skater).sort((a, b) => b.overall - a.overall);
  const goalies = roster.filter((p) => p.goalie).sort((a, b) => b.overall - a.overall);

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
  const shortById = shortNames(fullRoster);
  const last = (id: number) => shortById.get(id) ?? byId.get(id)?.name.split(" ").slice(-1)[0] ?? `#${id}`;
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

  // where each dressed player is now ("L2 RW", "P1 left", "Starter"), and who's scratched
  const spotOf = new Map<PlayerId, string>();
  fwd.forEach((id, i) => { if (id != null) spotOf.set(id, `L${Math.floor(i / 3) + 1} ${["LW", "C", "RW"][i % 3]}`); });
  def.forEach((id, i) => { if (id != null) spotOf.set(id, `P${Math.floor(i / 2) + 1} ${i % 2 ? "RD" : "LD"}`); });
  if (lineup.starter != null) spotOf.set(lineup.starter, "Starter");
  if (lineup.backup != null) spotOf.set(lineup.backup, "Backup");
  const isOut = (id: PlayerId) => hurt.has(id) || banned.has(id);
  const scratched = skaters.filter((p) => !spotOf.has(p.id) && !isOut(p.id));
  const scratchedG = goalies.filter((p) => !spotOf.has(p.id) && !isOut(p.id));
  const outOfLineup = [...skaters, ...goalies].filter((p) => !spotOf.has(p.id) && isOut(p.id));

  /** Best lines: the coach's lineup from your healthy players, saved as yours so you can change any of it. */
  const bestLines = () => {
    const skip = new Set([...minors, ...hurt, ...banned]);
    setLineup(tri, autoLineupFor(effectivePlayers(pool), tri, skip));
  };

  // quick swap: drag a player onto another spot (or onto a scratched player) and they trade places;
  // or click one, then the other
  type Ref = { k: "F"; i: number } | { k: "D"; i: number } | { k: "G"; i: 0 | 1 } | { k: "X"; id: PlayerId };
  const [quick, setQuick] = useState(false);
  const [picked, setPicked] = useState<Ref | null>(null);
  // a drag with the mouse, a trackpad or a finger: the chip follows the pointer and drops on whatever spot is under it
  const [drag, setDrag] = useState<{ r: Ref; name: string; x: number; y: number; sx: number; sy: number; moved: boolean; over: string | null } | null>(null);
  const dragEnded = useRef(0); // when the last drag dropped: the click a drag ends with isn't a pick
  const dragRef = useRef(drag); dragRef.current = drag;
  const refUnder = (x: number, y: number): string | null => (document.elementFromPoint(x, y)?.closest("[data-qs]") as HTMLElement | null)?.dataset.qs ?? null;
  useEffect(() => {
    if (!drag) return;
    const move = (e: PointerEvent) => {
      const d = dragRef.current; if (!d) return;
      const moved = d.moved || Math.hypot(e.clientX - d.sx, e.clientY - d.sy) > 6;
      setDrag({ ...d, x: e.clientX, y: e.clientY, moved, over: moved ? refUnder(e.clientX, e.clientY) : null });
    };
    const up = (e: PointerEvent) => {
      const d = dragRef.current; setDrag(null);
      if (!d?.moved) return; // a click: picked below
      dragEnded.current = Date.now();
      const target = refUnder(e.clientX, e.clientY);
      if (target) swapRefs(d.r, JSON.parse(target) as Ref);
    };
    const cancel = () => setDrag(null);
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", up);
    window.addEventListener("pointercancel", cancel);
    return () => { window.removeEventListener("pointermove", move); window.removeEventListener("pointerup", up); window.removeEventListener("pointercancel", cancel); };
  }, [!!drag]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (!picked) return;
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape" && !e.defaultPrevented) setPicked(null); };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [picked]);
  const sameRef = (a: Ref, b: Ref) => a.k === b.k && (a.k === "X" ? a.id === (b as { id: PlayerId }).id : a.i === (b as { i: number }).i);
  const idAt = (r: Ref): PlayerId | null => r.k === "F" ? fwd[r.i] : r.k === "D" ? def[r.i] : r.k === "G" ? (r.i ? lineup.backup : lineup.starter) : r.id;
  const swapRefs = (a: Ref, b: Ref) => {
    setPicked(null);
    if (sameRef(a, b) || (a.k === "X" && b.k === "X")) return;
    const goalie = (r: Ref) => r.k === "G" || (r.k === "X" && goalies.some((g) => g.id === (r as { id: PlayerId }).id));
    if (goalie(a) !== goalie(b)) return; // goalies trade places only with goalies
    const va = idAt(a), vb = idAt(b);
    const f = [...fwd], d = [...def];
    let starter = lineup.starter, backup = lineup.backup;
    const put = (r: Ref, id: PlayerId | null) => {
      if (r.k === "F") f[r.i] = id; else if (r.k === "D") d[r.i] = id;
      else if (r.k === "G") { if (r.i) backup = id; else starter = id; }
    };
    put(a, vb); put(b, va); // a scratched player taking a spot sends that spot's player to the press box
    commit({ forwardLines: unflattenF(f), defensePairs: unflattenD(d), starter, backup });
  };
  const nameOf = (id: PlayerId | null) => { const p = id == null ? undefined : byId.get(id); return p ? (p.name.split(" ").slice(1).join(" ") || p.name) : "Empty"; };
  const chip = (r: Ref, label: string) => {
    const id = idAt(r);
    const p = id == null ? undefined : byId.get(id);
    const on = picked != null && sameRef(picked, r);
    return (
      <button type="button" key={JSON.stringify(r)} data-qs={JSON.stringify(r)}
        className={`qs-chip${on ? " picked" : ""}${r.k === "X" ? " scratch" : ""}${id != null && isOut(id) ? " out" : ""}${drag?.moved && drag.over === JSON.stringify(r) && !sameRef(drag.r, r) ? " drop" : ""}${drag?.moved && sameRef(drag.r, r) ? " lifted" : ""}`}
        aria-label={`${label}: ${nameOf(id)}${on ? ", picked: choose where he goes" : ""}`} aria-pressed={on}
        onPointerDown={(e: ReactPointerEvent) => { if (e.button !== 0 || id == null) return; setDrag({ r, name: nameOf(id), x: e.clientX, y: e.clientY, sx: e.clientX, sy: e.clientY, moved: false, over: null }); }}
        onClick={() => { if (Date.now() - dragEnded.current < 400) return; if (picked) swapRefs(picked, r); else setPicked(r); }}>
        <span className="qs-name">{nameOf(id)}</span>{p && <span className="qs-meta">{p.overall} {p.pos}{isOut(p.id) ? (banned.has(p.id) ? ", suspended" : ", out") : ""}</span>}
      </button>
    );
  };

  const go = useNav((st) => st.go);
  const empties = [...fwd, ...def].filter((x) => x == null).length + (lineup.starter == null ? 1 : 0);

  const setF = (i: number, id: PlayerId) => commit({ forwardLines: unflattenF(swapInto(fwd, i, id)) });
  const setD = (i: number, id: PlayerId) => commit({ defensePairs: unflattenD(swapInto(def, i, id)) });
  type UnitKey = "powerPlay1" | "powerPlay2" | "penaltyKill1" | "penaltyKill2" | ExtraUnit;
  const setUnit = (key: UnitKey, i: number, id: PlayerId) => {
    const n = swapInto(lineup[key] ?? [], i, id).filter((x): x is PlayerId => x != null);
    commit({ [key]: n } as Partial<Lineup>);
  };

  const short = (p: (typeof skaters)[number]) => `${last(p.id)} (${p.overall} ${p.pos})`; // shared surnames get an initial (M. Tkachuk)
  const Slot = ({ value, onChange, pool, label, grouped }: { value: PlayerId | null; onChange: (id: PlayerId) => void; pool: typeof skaters; label: string; grouped?: boolean }) => {
    const opt = (p: (typeof skaters)[number], note: string) => <option key={p.id} value={p.id}>{short(p)}{note}</option>;
    if (!grouped) return (
      <select className="field compact" aria-label={label} value={value ?? ""} onChange={(e) => onChange(Number(e.target.value))}>
        {value == null && <option value="">Empty</option>}
        {pool.map((p) => opt(p, banned.has(p.id) ? ", suspended" : hurt.has(p.id) ? ", out" : ""))}
      </select>
    );
    const free = pool.filter((p) => !spotOf.has(p.id) && !isOut(p.id));
    const dressed = pool.filter((p) => spotOf.has(p.id));
    const out = pool.filter((p) => !spotOf.has(p.id) && isOut(p.id));
    return (
      <select className="field compact" aria-label={label} value={value ?? ""} onChange={(e) => onChange(Number(e.target.value))}>
        {value == null && <option value="">Empty</option>}
        {free.length > 0 && <optgroup label="Scratched: puts him in, the player here comes out">{free.map((p) => opt(p, " +"))}</optgroup>}
        <optgroup label="In the lineup: the two trade places">{dressed.map((p) => opt(p, p.id === value ? (isOut(p.id) ? ", out" : "") : `, now ${spotOf.get(p.id)}${isOut(p.id) ? ", out" : ""}`))}</optgroup>
        {out.length > 0 && <optgroup label="Out">{out.map((p) => opt(p, banned.has(p.id) ? ", suspended" : ", injured"))}</optgroup>}
      </select>
    );
  };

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
        <span className="note">{lineups[tri] ? "Your lineup" : "Coach’s lineup"}</span>
        <div className="tools">
          <button type="button" className="btn btn-sm" aria-pressed={quick} onClick={() => { setQuick(!quick); setPicked(null); }} title="Drag a player onto another spot and the two trade places, or click one and then the other">{quick ? "Done swapping" : "Quick swap"}</button>
          <button type="button" className="btn btn-sm" onClick={bestLines} title="Fills every line, pair, goalie and special-teams unit with your best healthy players. You can still change any of it">Best lines</button>
          <button className="btn btn-sm" onClick={() => clearLineup(tri)} disabled={!lineups[tri]} title="The coach keeps the lineup up to date as players get hurt or come back">Let the coach set it</button>
        </div>
      </div>
      {hurtInLineup.length > 0 && (
        <div className="callout warn" style={{ margin: "var(--sp-3) var(--sp-4) 0" }}>
          <span>{hurtInLineup.map((p) => `${p.name}${banned.has(p.id) ? " (suspended)" : ""}`).join(", ")} {hurtInLineup.length === 1 ? "is" : "are"} out. Depth players dress in {hurtInLineup.length === 1 ? "that spot" : "those spots"} until you change it.</span>
        </div>
      )}
      {drag?.moved && <div className="qs-ghost" aria-hidden style={{ transform: `translate(${drag.x + 10}px, ${drag.y + 8}px)` }}>{drag.name}</div>}
      {empties > 0 && (
        <div className="callout" style={{ margin: "var(--sp-3) var(--sp-4) 0" }}>
          <span>{empties === 1 ? "One spot is" : `${empties} spots are`} empty: you haven’t enough healthy players on your NHL roster. The coach dresses someone from depth on game night, or call a player up from your AHL affiliate, or sign a free agent.</span>
          <span className="actions"><button className="btn btn-sm" onClick={() => go("affiliate")}>AHL affiliate</button><button className="btn btn-sm" onClick={() => go("freeagency")}>Free agency</button></span>
        </div>
      )}
      {quick && <p className="small muted qs-help">{picked ? `${nameOf(idAt(picked))} picked: click where he goes (Esc cancels).` : "Drag a player onto another spot, or onto a scratched player, and the two trade places. Or click one, then the other."}</p>}
      <div className="tbl-wrap" style={{ padding: "0 var(--sp-2) var(--sp-2)" }}>
        <table className="tbl compact">
          <thead>
            <tr><th className="l">Forwards</th><th className="l">Left wing</th><th className="l">Center</th><th className="l">Right wing</th><th className="l" title="These three (or these two) together at 5-on-5 this season: minutes, shot-attempt share (CF%) and expected-goal share (xGF%)">Together at 5-on-5</th><th title="Line chemistry: fit, time together and how they’ve played together. Hover a value for what’s behind it">Chem</th><th title="Average offense of the unit">Off</th></tr>
          </thead>
          <tbody>
            {[0, 1, 2, 3].map((l) => {
              const ids = [fwd[l * 3], fwd[l * 3 + 1], fwd[l * 3 + 2]];
              return (
                <tr key={l}>
                  <td className="l dim">Line {l + 1}</td>
                  {[0, 1, 2].map((k) => { const label = `Line ${l + 1} ${["left wing", "center", "right wing"][k]}`; return <td key={k} className="l">{quick ? chip({ k: "F", i: l * 3 + k }, label) : <Slot grouped label={label} value={ids[k]} pool={skaters} onChange={(id) => setF(l * 3 + k, id)} />}</td>; })}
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
                  {[0, 1].map((k) => { const label = `Pair ${pr + 1} ${k ? "right" : "left"}`; return <td key={k} className="l">{quick ? chip({ k: "D", i: pr * 2 + k }, label) : <Slot grouped label={label} value={ids[k]} pool={skaters} onChange={(id) => setD(pr * 2 + k, id)} />}</td>; })}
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
              <td className="l">{quick ? chip({ k: "G", i: 0 }, "Starting goalie") : <Slot grouped label="Starting goalie" value={lineup.starter} pool={goalies} onChange={(id) => commit(id === lineup.backup ? { starter: id, backup: lineup.starter } : { starter: id })} />}</td>
              <td className="l">{quick ? chip({ k: "G", i: 1 }, "Backup goalie") : <Slot grouped label="Backup goalie" value={lineup.backup} pool={goalies} onChange={(id) => commit(id === lineup.starter ? { backup: id, starter: lineup.backup } : { backup: id })} />}</td>
              <td /><td /><td /><td />
            </tr>
          </tbody>
        </table>
      </div>
      <div className="scratch-box">
        <div className="scratch-row">
          <span className="scratch-k">Scratched</span>
          {scratched.length + scratchedG.length === 0 ? <span className="small faint">nobody: everyone healthy is dressed</span>
            : quick ? [...scratched, ...scratchedG].map((p) => chip({ k: "X", id: p.id }, "Scratched"))
            : <span className="small">{[...scratched, ...scratchedG].map((p) => short(p)).join(", ")}</span>}
        </div>
        {outOfLineup.length > 0 && (
          <div className="scratch-row">
            <span className="scratch-k">Out</span>
            <span className="small bad-t">{outOfLineup.map((p) => `${short(p)}, ${banned.has(p.id) ? "suspended" : "injured"}`).join("; ")}</span>
          </div>
        )}
        {!quick && <p className="small faint">In each spot’s list, scratched players come first, marked +. Choosing one puts him in and sends the player there to the press box; choosing a dressed player swaps the two.</p>}
      </div>
      {suggestions.length > 0 && (
        <div className="chem-suggest">
          <h3>Combinations that have worked</h3>
          <p className="small muted">Lines and pairs from your roster that have played together this season and clicked, outplaying the rest of the team. Putting one together swaps them in: a player it displaces takes the newcomer’s old spot, or comes out of the lineup if the newcomer wasn’t dressed.</p>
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
  if (!c) return <span className="faint">-</span>;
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
      <span className="dim">{Math.round(o.toi / 60)} min</span> CF <span className={t(cf)}>{Number.isFinite(cf) ? cf.toFixed(1) : "-"}%</span> xGF <span className={t(xg)}>{Number.isFinite(xg) ? xg.toFixed(1) : "-"}%</span> <span className="dim">GF {o.gf}-{o.ga}</span>
    </span>
  );
}
