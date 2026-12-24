import { useEffect, useRef, useState, type PointerEvent as ReactPointerEvent, type ReactNode } from "react";
import { useGm, usePlayerPool } from "../store.ts";
import { useNav } from "../nav.ts";
import { useRosterMove } from "../RosterMove.tsx";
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
import Modal, { ModalClose } from "../Modal.tsx";
import { usePhone } from "../usePhone.ts";
import { Seg } from "../kit.tsx";
import { shootoutLine } from "../season/ShootoutCard.tsx";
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
  // nobody to back up: the best healthy goalie in the minors could
  const farmGoalie = fullRoster.filter((p) => p.goalie && minors.has(p.id) && !hurt.has(p.id)).sort((a, b) => b.overall - a.overall)[0];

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
  /** What a spot shows: its position, his number, name and rating. */
  const face = (id: PlayerId | null, spot?: string, rate?: (p: (typeof skaters)[number]) => number) => {
    const p = id == null ? undefined : byId.get(id);
    return <>
      {spot && <span className="slot-pos">{spot}</span>}
      <span className="slot-no" aria-hidden>{p?.jersey ?? ""}</span>
      <span className="slot-name">{p ? last(p.id) : "Empty"}{p && isOut(p.id) && <span className="slot-out">{banned.has(p.id) ? "suspended" : "out"}</span>}</span>
      {p && <span className="slot-ovr">{rate ? rate(p) : p.overall}</span>}
    </>;
  };
  const chip = (r: Ref, label: string, spot?: string) => {
    const id = idAt(r);
    const on = picked != null && sameRef(picked, r);
    return (
      <button type="button" key={JSON.stringify(r)} data-qs={JSON.stringify(r)}
        className={`slot qs-chip${on ? " picked" : ""}${r.k === "X" ? " scratch" : ""}${drag?.moved && drag.over === JSON.stringify(r) && !sameRef(drag.r, r) ? " drop" : ""}${drag?.moved && sameRef(drag.r, r) ? " lifted" : ""}`}
        aria-label={`${label}: ${nameOf(id)}${on ? ", picked: choose where he goes" : ""}`} aria-pressed={on}
        onPointerDown={(e: ReactPointerEvent) => { if (e.button !== 0 || id == null) return; setDrag({ r, name: nameOf(id), x: e.clientX, y: e.clientY, sx: e.clientX, sy: e.clientY, moved: false, over: null }); }}
        onClick={() => { if (Date.now() - dragEnded.current < 400) return; if (picked) swapRefs(picked, r); else setPicked(r); }}>
        {face(id, spot)}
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
  type Choice = { label: string; pos: string | null; value: PlayerId | null; pool: typeof skaters; unit?: PlayerId[]; rate?: (p: (typeof skaters)[number]) => number /* what they’re chosen by, if it isn’t their overall */; onPick: (id: PlayerId) => void };
  const [choice, setChoice] = useState<Choice | null>(null);
  const phone = usePhone();
  const [shown, setShown] = useState<string | null>(null); // on a phone, one line at a time
  const slot = (c: Choice, spot?: string) => (
    <button type="button" key={c.label} className={`slot${c.value == null ? " empty-slot" : ""}`} aria-haspopup="dialog" aria-label={`${c.label}: ${nameOf(c.value)}${c.value != null ? `, ${c.rate ? `${c.rate(byId.get(c.value)!)} finishing` : `${byId.get(c.value)?.overall} overall`}` : ""}. Change`} onClick={() => setChoice(c)}>
      {face(c.value, spot, c.rate)}
    </button>
  );
  /** A line, pair or unit: its name, its spots, and a line of numbers about it. */
  const unit = (key: string, title: string, slots: ReactNode, facts: ReactNode, wide = 3) => (
    <div key={key} className="unit">
      <h3>{title}</h3>
      <div className="unit-slots" style={{ "--n": wide } as React.CSSProperties}>{slots}</div>
      <p className="unit-facts">{facts}</p>
    </div>
  );
  const chooser = () => {
    if (!choice) return null;
    const c = choice, close = () => setChoice(null);
    const fits = (p: (typeof skaters)[number]) => (c.pos == null ? 0 : p.pos === c.pos ? 0 : (p.pos === "D") === (c.pos === "D") ? 1 : 2);
    const list = [...c.pool].filter((p) => p.id !== c.value).sort((a, b) => fits(a) - fits(b) || (c.rate ? c.rate(b) - c.rate(a) : 0) || b.overall - a.overall);
    const inUnit = (id: PlayerId) => !!c.unit?.includes(id);
    const groups: [string, string, typeof skaters][] = [
      ["On this unit", "the two trade places", list.filter((p) => inUnit(p.id))],
      ["Scratched", c.unit ? "" : "he goes in and the player here comes out", list.filter((p) => !inUnit(p.id) && !spotOf.has(p.id) && !isOut(p.id))],
      ["In the lineup", c.unit ? "" : "the two trade places", list.filter((p) => !inUnit(p.id) && spotOf.has(p.id) && !isOut(p.id))],
      ["Out", "", list.filter((p) => !inUnit(p.id) && isOut(p.id))],
    ];
    const now = c.value == null ? undefined : byId.get(c.value);
    return (
      <Modal open onClose={close} title={`${c.label}: choose a player`} className="dialog chooser">
        <div className="dialog-head">
          <div className="dialog-title"><h2>{c.label}</h2><p className="muted small">{now ? `Now ${now.name}, ${now.pos}, ${c.rate ? `${c.rate(now)} finishing` : `${now.overall} overall`}` : "Empty"}{c.rate ? ". Rated by finishing, with this season’s shootout goals and attempts" : ""}</p></div>
          <ModalClose label="Close">Close</ModalClose>
        </div>
        <div className="chooser-list">
          {groups.filter(([, , ps]) => ps.length > 0).map(([t, note, ps]) => (
            <section key={t} aria-label={t}>
              <h3>{t}{note && <span className="muted small">: {note}</span>}</h3>
              {ps.map((p) => (
                <button key={p.id} type="button" className="slot choose" onClick={() => { c.onPick(p.id); close(); }}>
                  <span className="slot-no" aria-hidden>{p.jersey ?? ""}</span>
                  <span className="slot-name">{p.name}{isOut(p.id) && <span className="slot-out">{banned.has(p.id) ? "suspended" : "injured"}</span>}</span>
                  <span className="choose-spot">{c.rate ? shootoutLine(season?.playerStats[p.id]?.so) : spotOf.get(p.id) ?? ""}</span>
                  <span className="choose-pos">{p.pos}</span>
                  <span className="slot-ovr">{c.rate ? c.rate(p) : p.overall}</span>
                </button>
              ))}
            </section>
          ))}
        </div>
      </Modal>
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
  const special = (key: UnitKey, size: number, title: string, kind: "O" | "D" | "B" | "S") => {
    const ids = lineup[key] ?? [];
    const rating = kind === "O" ? `Offence ${lineOff(ids)}` : kind === "D" ? `Defence ${pairDef(ids)}` : kind === "B" ? `Offence and defence ${twoWay(ids)}` : `Finishing ${finishing(ids)}`;
    return unit(key, title, Array.from({ length: size }, (_, i) => slot({ label: `${title}, spot ${i + 1}`, pos: null, value: ids[i] ?? null, pool: skaters, unit: ids.filter((x): x is PlayerId => x != null), ...(kind === "S" ? { rate: (p) => p.skater?.finishing ?? 0 } : {}), onPick: (id) => setUnit(key, i, id) }, kind === "S" ? `${i + 1}` : undefined)), rating, 5);
  };

  if (part === "special") {
    const sets: [string, string, [UnitKey, number, string, "O" | "D" | "B" | "S"][]][] = [
      ["Power play", "the first unit takes about 80 seconds, the second the rest", [["powerPlay1", 5, "Power play 1", "O"], ["powerPlay2", 5, "Power play 2", "O"], ["fourOnThree", 4, "4-on-3", "O"]]],
      ["Penalty kill", "the first unit kills the first minute, the second the other; three men kill a 5-on-3", [["penaltyKill1", 4, "Penalty kill 1", "D"], ["penaltyKill2", 4, "Penalty kill 2", "D"], ["penaltyKill3", 3, "Three men", "D"]]],
      ["4-on-4", "when both sides are a man down", [["fourOnFour", 4, "4-on-4", "B"]]],
      ["Overtime, 3-on-3", "the two units alternate, about 45 seconds a shift", [["overtime1", 3, "Overtime 1", "O"], ["overtime2", 3, "Overtime 2", "O"]]],
      ["Shootout", "your shooters in order, rated by finishing; after five, the best finishers left. Coaching live, you can change it before the shootout", [["shootout", 5, "Shootout", "S"]]],
    ];
    const at = shown ?? "powerPlay1";
    return (
      <section className="sheet">
        <div className="sheet-head">
          <h2>Special teams</h2>
          <span className="note">every man-advantage, short-handed and overtime situation</span>
        </div>
        {phone && <div className="unit-pick"><select className="field" aria-label="Unit" value={at} onChange={(e) => setShown(e.target.value)}>{sets.flatMap(([, , us]) => us).map(([k, , t]) => <option key={k} value={k}>{t}</option>)}</select></div>}
        <div className="line-chart">
          {sets.map(([title, note, us]) => {
            const see = us.filter(([k]) => !phone || k === at);
            return see.length > 0 && <section key={title}><h3 className="chart-h">{title} <span className="muted small">{note}</span></h3>{see.map(([k, n, t, kind]) => special(k, n, t, kind))}</section>;
          })}
        </div>
        {chooser()}
      </section>
    );
  }

  return (
    <section className="sheet">
      <div className="sheet-head">
        <h2>Lines</h2>
        <span className="note">{lineups[tri] ? "Your lineup" : "Coach’s lineup"}</span>
        <div className="tools">
          {!phone && <button type="button" className="btn btn-sm" aria-pressed={quick} onClick={() => { setQuick(!quick); setPicked(null); }} title="Drag a player onto another spot and the two trade places, or click one and then the other">{quick ? "Done swapping" : "Quick swap"}</button>}
          <button type="button" className="btn btn-sm" onClick={bestLines} title="Fills every line, pair, goalie and special-teams unit with your best healthy players. You can still change any of it">Best lines</button>
          <button className="btn btn-sm" onClick={() => clearLineup(tri)} disabled={!lineups[tri]} title="The coach keeps the lineup up to date as players get hurt or come back">Let the coach set it</button>
        </div>
      </div>
      {hurtInLineup.length > 0 && (
        <div className="callout warn" style={{ margin: "var(--sp-3) var(--edge) 0" }}>
          <span>{hurtInLineup.map((p) => `${p.name}${banned.has(p.id) ? " (suspended)" : ""}`).join(", ")} {hurtInLineup.length === 1 ? "is" : "are"} out. Depth players dress in {hurtInLineup.length === 1 ? "that spot" : "those spots"} until you change it.</span>
        </div>
      )}
      {drag?.moved && <div className="qs-ghost" aria-hidden style={{ transform: `translate(${drag.x + 10}px, ${drag.y + 8}px)` }}>{drag.name}</div>}
      {empties > 0 && (
        <div className="callout" style={{ margin: "var(--sp-3) var(--edge) 0" }}>
          <span>{empties === 1 ? "One spot is" : `${empties} spots are`} empty: you haven’t enough healthy players on your NHL roster. The coach dresses someone from depth on game night, or call a player up from your AHL affiliate, or sign a free agent.</span>
          <span className="actions"><button className="btn btn-sm" onClick={() => go("affiliate")}>AHL affiliate</button><button className="btn btn-sm" onClick={() => go("freeagency")}>Free agency</button></span>
        </div>
      )}
      {quick && <p className="small muted qs-help">{picked ? `${nameOf(idAt(picked))} picked: click where he goes (Esc cancels).` : "Drag a player onto another spot, or onto a scratched player, and the two trade places. Or click one, then the other."}</p>}
      {phone && <div className="unit-pick"><Seg label="Line" value={shown ?? "F0"} onChange={setShown} options={[...[0, 1, 2, 3].map((l) => ({ v: `F${l}`, label: `L${l + 1}`, title: `Line ${l + 1}` })), ...[0, 1, 2].map((l) => ({ v: `D${l}`, label: `P${l + 1}`, title: `Pair ${l + 1}` })), { v: "G", label: "G", title: "Goalies" }]} /></div>}
      <div className="line-chart">
        <section>
          {!phone && <div className="unit chart-cols" aria-hidden><span /><div className="unit-slots" style={{ "--n": 3 } as React.CSSProperties}><span>Left wing</span><span>Centre</span><span>Right wing</span></div></div>}
          {[0, 1, 2, 3].filter((l) => !phone || (shown ?? "F0") === `F${l}`).map((l) => {
            const ids = [fwd[l * 3], fwd[l * 3 + 1], fwd[l * 3 + 2]];
            return unit(`F${l}`, `Line ${l + 1}`, [0, 1, 2].map((k) => {
              const label = `Line ${l + 1}, ${["left wing", "centre", "right wing"][k]}`, i = l * 3 + k, spot = phone ? ["LW", "C", "RW"][k] : undefined;
              return quick ? chip({ k: "F", i }, label, spot) : slot({ label, pos: ["LW", "C", "RW"][k], value: ids[k], pool: skaters, onPick: (id) => setF(i, id) }, spot);
            }), <><span title="Average offence of the three">Offence <b>{lineOff(ids)}</b></span><span>Chemistry <Chem c={chemFor("F", ids)} /></span><Together o={together("F", ids)} /></>);
          })}
        </section>
        <section>
          {!phone && <div className="unit chart-cols" aria-hidden><span /><div className="unit-slots" style={{ "--n": 3 } as React.CSSProperties}><span>Left defence</span><span>Right defence</span></div></div>}
          {[0, 1, 2].filter((l) => !phone || shown === `D${l}`).map((pr) => {
            const ids = [def[pr * 2], def[pr * 2 + 1]];
            return unit(`D${pr}`, `Pair ${pr + 1}`, [0, 1].map((k) => {
              const label = `Pair ${pr + 1}, ${k ? "right" : "left"} defence`, i = pr * 2 + k, spot = phone ? ["LD", "RD"][k] : undefined;
              return quick ? chip({ k: "D", i }, label, spot) : slot({ label, pos: "D", value: ids[k], pool: skaters, onPick: (id) => setD(i, id) }, spot);
            }), <><span title="Average defence of the pair">Defence <b>{pairDef(ids)}</b></span><span>Chemistry <Chem c={chemFor("D", ids)} /></span><Together o={together("D", ids)} /></>);
          })}
        </section>
        {(!phone || shown === "G") && <section>
          {!phone && <div className="unit chart-cols" aria-hidden><span /><div className="unit-slots" style={{ "--n": 3 } as React.CSSProperties}><span>Starter</span><span>Backup</span></div></div>}
          {unit("G", "Goal", quick ? [chip({ k: "G", i: 0 }, "Starting goalie"), chip({ k: "G", i: 1 }, "Backup goalie")] : [
            slot({ label: "Starting goalie", pos: "G", value: lineup.starter, pool: goalies, onPick: (id) => commit(id === lineup.backup ? { starter: id, backup: lineup.starter } : { starter: id }) }, phone ? "G1" : undefined),
            slot({ label: "Backup goalie", pos: "G", value: lineup.backup, pool: goalies, onPick: (id) => commit(id === lineup.starter ? { backup: id, starter: lineup.backup } : { backup: id }) }, phone ? "G2" : undefined),
          ], lineup.backup == null && farmGoalie ? <button className="btn btn-sm" onClick={() => useRosterMove.getState().open("up", farmGoalie.id)} title={`${farmGoalie.name}, ${farmGoalie.overall} overall, is your best healthy goalie in the minors`}>Call one up</button> : null)}
        </section>}
      </div>
      {chooser()}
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
        {!quick && <p className="small muted">{phone ? "Tap" : "Click"} a spot to choose who plays there. A scratched player goes in and the player there comes out; two dressed players trade places.</p>}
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
      <span className="dim">{Math.round(o.toi / 60)} min together,</span> CF <span className={t(cf)}>{Number.isFinite(cf) ? cf.toFixed(1) : "-"}%</span>, xGF <span className={t(xg)}>{Number.isFinite(xg) ? xg.toFixed(1) : "-"}%</span>, <span className="dim">goals {o.gf}–{o.ga}</span>
    </span>
  );
}
