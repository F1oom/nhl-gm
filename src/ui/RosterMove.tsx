/**
 * A call-up or a send-down, done the way NHL clubs do it: calling someone up
 * means picking who goes down to make room (unless there's an open spot), and
 * sending someone down means picking who comes up (or carrying one fewer). In
 * the regular season a player who isn't exempt has to clear waivers to go down;
 * the player coming up waits until he's gone. Training camp and the preseason
 * are free.
 */
import { useState } from "react";
import { create } from "zustand";
import Modal, { ModalClose } from "./Modal.tsx";
import { useGm, usePlayerPool, waiverStatusFor, recallsLeft } from "./store.ts";
import { allPlayers } from "./league.ts";
import { peekSeason } from "./season/seasonSession.ts";
import { currentDay, injuredSet } from "../engine/season/season.ts";
import { splitRoster, activeCount, NHL_ROSTER_MAX } from "../engine/minors.ts";
import { isDepthPlayer } from "../engine/ahl.ts";
import { DEADLINE_RECALLS, NHL_ROSTER_MIN, type WaiverStatus } from "../engine/waivers.ts";
import { formatCap } from "../engine/contracts.ts";
import type { LeaguePlayer } from "../engine/roster.ts";

type Mode = "up" | "down";
export const useRosterMove = create<{ mode: Mode | null; id: number | null; open: (mode: Mode, id: number) => void; close: () => void }>((set) => ({
  mode: null, id: null,
  open: (mode, id) => set({ mode, id }),
  close: () => set({ mode: null, id: null }),
}));

const groupOf = (pos: string) => (pos === "G" ? "G" : pos === "D" ? "D" : "F");
const TONE: Record<WaiverStatus["kind"], string> = { exempt: "good", cleared: "accent", needs: "warn" };

export default function RosterMove() {
  const { mode, id, close } = useRosterMove();
  if (!mode || id == null) return null;
  return <Picker key={`${mode}-${id}`} mode={mode} id={id} close={close} />;
}

function Picker({ mode, id, close }: { mode: Mode; id: number; close: () => void }) {
  const gm = useGm();
  const pool = usePlayerPool();
  const [pick, setPick] = useState<number | null | undefined>(undefined); // undefined: nothing chosen yet; null: nobody
  const [err, setErr] = useState<string | null>(null);
  const you = gm.teamTri;
  const mine = allPlayers(pool).filter((p) => p.team === you);
  const subject = mine.find((p) => p.id === id);
  if (!you || !subject) return null;

  const season = peekSeason();
  const live = season && season.year === gm.seasonYear ? season : null;
  const offseason = !!(gm.draft || gm.fa);
  const waiversOn = !offseason && !!live && live.phase === "regular" && live.nextGame > 0;
  const preseason = !offseason && !!live && live.phase === "regular" && live.nextGame === 0;
  const day = live ? currentDay(live) : 0;
  const gp = (pid: number) => live?.playerStats[pid]?.gp ?? 0;
  const status = (p: LeaguePlayer) => waiverStatusFor(gm, p, gp(p.id), day);
  const hurt = live ? injuredSet(live, day) : new Set<number>();
  const onWire = new Set(gm.waivers.filter((w) => w.from === you).map((w) => w.playerId));
  const waiting = new Set(gm.waivers.filter((w) => w.from === you && w.replacement != null).map((w) => w.replacement!));

  const split = splitRoster(mine, gm.assignments);
  const nhl = split.nhl;
  const active = activeCount(nhl); // of the 23: injured reserve doesn't count
  const goalies = nhl.filter((p) => p.pos === "G").length;
  const healthy = (g: string) => nhl.filter((p) => groupOf(p.pos) === g && !hurt.has(p.id)).length;
  const emergency = waiversOn && (healthy("F") < 12 || healthy("D") < 6 || healthy("G") < 2);
  const recalls = recallsLeft(gm);

  const g = groupOf(subject.pos);
  const up = mode === "up" ? subject : pick != null ? mine.find((p) => p.id === pick) : undefined;
  const down = mode === "down" ? subject : pick != null ? mine.find((p) => p.id === pick) : undefined;
  const downStatus = down ? status(down) : null;
  const downWaives = waiversOn && downStatus?.kind === "needs";

  // who could go the other way
  const candidates = (mode === "up"
    ? nhl.filter((p) => !onWire.has(p.id))
    : split.minors.filter((p) => !!p.contract && !isDepthPlayer(p.id) && !waiting.has(p.id)))
    .sort((a, b) => Number(groupOf(b.pos) === g) - Number(groupOf(a.pos) === g) || (mode === "up" ? a.overall - b.overall : b.overall - a.overall));
  const blocked = (p: LeaguePlayer): string | null => {
    if (mode === "up") {
      if (hurt.has(p.id)) return "Injured players can’t be sent down";
      if (p.contract?.clause === "NMC") return "No-move clause: he can’t be sent down";
      if (p.pos === "G" && goalies <= (subject.pos === "G" ? 1 : 2)) return "You need two goalies";
    } else {
      if (hurt.has(p.id)) return "Injured: he can come up once he’s healthy";
      if (subject.pos === "G" && goalies <= 2 && p.pos !== "G") return "A goalie has to come up";
    }
    return null;
  };
  const after = active + (mode === "up" ? 1 : -1);
  const nobodyOk = mode === "up"
    ? active < NHL_ROSTER_MAX
    : !(subject.pos === "G" && goalies <= 2) && (!waiversOn || after >= NHL_ROSTER_MIN);
  const nobodyLabel = mode === "up"
    ? `Nobody: there’s an open spot (${active} of ${NHL_ROSTER_MAX} now)`
    : waiversOn ? `Nobody: carry ${after}` : "Let the coach fill the spot";

  // an injured player can't be assigned to the minors (the CBA), any more than he can come up
  const hurtUp = hurt.has(subject.id) || (mode === "down" && subject.contract?.clause === "NMC");
  const confirm = () => {
    if (hurtUp) { setErr(hurt.has(subject.id) ? (mode === "down" ? `${subject.name} is injured: an injured player can’t be sent to the minors. Out a week or more, he’s on injured reserve and doesn’t take a roster spot.` : `${subject.name} is injured. Call him up once he’s healthy.`) : `${subject.name} has a no-move clause: he can’t be sent to the minors or put on waivers.`); return; }
    if (pick === undefined) { setErr(mode === "up" ? "Pick who goes down, or nobody if there’s room." : "Pick who comes up, or nobody."); return; }
    const why = gm.rosterMove({ up: up?.id ?? null, down: down?.id ?? null, day, waivers: waiversOn, downNeedsWaivers: !!downWaives, emergency });
    if (why) setErr(why); else close();
  };
  const action = !down ? `Call up ${up!.name}`
    : downWaives ? (up ? `Waive ${down.name}; ${up.name} comes up when he’s gone` : `Put ${down.name} on waivers`)
    : up ? `Call up ${up.name}, send down ${down.name}` : `Send down ${down.name}`;

  return (
    <Modal open onClose={close} title={mode === "up" ? `Call up ${subject.name}` : `Send down ${subject.name}`}>
      <div className="dialog-head">
        <div className="dialog-title">
          <h2 style={{ fontSize: "var(--fs-xl)" }}>{mode === "up" ? `Call up ${subject.name}` : `Send down ${subject.name}`}</h2>
          <div className="dim small">{subject.pos}, age {subject.age}, {subject.overall} overall{subject.contract ? `, ${formatCap(subject.contract.capHit)}` : ""}. NHL roster: {active} of {NHL_ROSTER_MAX}.</div>
        </div>
        <ModalClose label="Close">Close</ModalClose>
      </div>
      <div className="dialog-body stack" style={{ gap: "var(--sp-3)" }}>
        {hurtUp && <div className="callout bad"><span>{mode === "down" ? `${subject.name} has a no-move clause: he can’t be sent to the minors or put on waivers.` : `${subject.name} is injured. Call him up once he’s healthy.`}</span></div>}
        {offseason || preseason
          ? <div className="callout"><span>{offseason ? "The offseason" : "Training camp"}: no waivers until the first game of the season, so anyone can go down freely. The status column shows who will need them once it starts.</span></div>
          : waiversOn && mode === "down" && downStatus?.kind === "needs"
            ? <div className="callout warn"><span><strong>{subject.name} has to clear waivers.</strong> {downStatus.tip} He stays with the club until the next day is played, and whoever you pick comes up once he’s gone, cleared or claimed.</span></div>
            : waiversOn && mode === "down" && downStatus
              ? <div className="callout"><span>{downStatus.tip}</span></div>
              : null}
        {waiversOn && recalls != null && mode === "up" && (
          <div className={`callout ${recalls === 0 && !emergency ? "bad" : ""}`}><span>
            {emergency ? "Emergency recall: you’re short of healthy players, so this doesn’t use one of your recalls."
              : `Since the trade deadline you get ${DEADLINE_RECALLS} regular recalls. ${recalls === 0 ? "You’ve used them all; only an emergency allows another." : `${recalls} left.`}`}
          </span></div>
        )}
        <h3 className="small">{mode === "up" ? "Who goes down to make room?" : "Who comes up?"}</h3>
        <div className="tbl-wrap"><table className="tbl compact pick-table">
          <thead><tr><th /><th className="l">Player</th><th className="l">Pos</th><th>Age</th><th>OVR</th><th>Cap hit</th><th className="l">Waivers</th></tr></thead>
          <tbody>
            {nobodyOk && (
              <tr className={pick === null ? "picked" : undefined} onClick={() => { setPick(null); setErr(null); }}>
                <td><input type="radio" name="pick" checked={pick === null} onChange={() => setPick(null)} aria-label={nobodyLabel} /></td>
                <td className="l" colSpan={6}>{nobodyLabel}</td>
              </tr>
            )}
            {candidates.map((p) => {
              const no = blocked(p);
              const st = status(p);
              return (
                <tr key={p.id} className={pick === p.id ? "picked" : no ? "faint" : undefined} onClick={() => { if (!no) { setPick(p.id); setErr(null); } }} title={no ?? undefined}>
                  <td><input type="radio" name="pick" disabled={!!no} checked={pick === p.id} onChange={() => setPick(p.id)} aria-label={p.name} /></td>
                  <td className="l">{p.name}{hurt.has(p.id) && <span className="bad-t xs"> injured</span>}</td>
                  <td className="l dim">{p.pos}</td>
                  <td>{p.age}</td>
                  <td>{p.overall}</td>
                  <td className="dim">{p.contract ? formatCap(p.contract.capHit) : "-"}</td>
                  <td className="l">{mode === "up" ? <span className={`badge ${TONE[st.kind]}`} title={st.tip}>{st.label}</span> : <span className="dim xs" title={st.tip}>{st.label}</span>}</td>
                </tr>
              );
            })}
          </tbody>
        </table></div>
        {candidates.length === 0 && !nobodyOk && <div className="empty">Nobody can go the other way right now.</div>}
        {err && <div className="callout bad"><span>{err}</span></div>}
        <div className="row-wrap" style={{ justifyContent: "flex-end", gap: "var(--sp-2)" }}>
          <button className="btn btn-quiet" onClick={close}>Cancel</button>
          <button className="btn btn-primary" onClick={confirm} disabled={pick === undefined || hurtUp}>{pick === undefined ? (mode === "up" ? "Pick who goes down" : "Pick who comes up") : action}</button>
        </div>
      </div>
    </Modal>
  );
}
