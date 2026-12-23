/**
 * The locker room: how the room feels, who's unhappy and how far it's gone,
 * the meetings you can call, every player's mood and its trend, and what's
 * weighing on (or lifting) the room right now.
 */
import { signed } from "./format.ts";
import { yearsSigned } from "../engine/contracts.ts";
import { useState } from "react";
import { useGm } from "./store.ts";
import { allPlayers } from "./league.ts";
import { getSeason, myTeamMorale, useSeasonTick } from "./season/seasonSession.ts";
import { currentDay } from "../engine/season/season.ts";
import { moodOf, type Mood } from "../engine/morale.ts";
import { traitsOf, has } from "../engine/personality.ts";
import { agentFor, STYLE_LABEL as AGENT_STYLE_LABEL } from "../engine/agents.ts";
import { stageLabel, type Meeting } from "../engine/locker.ts";
import { roomFor, meetPlayer, MEETING_TEXT } from "./roomOffice.ts";
import { PageHead } from "./kit.tsx";
import PlayerLink from "./PlayerLink.tsx";

/** each mood in the status colours: good, plain, caution, bad */
const MOOD_TONE: Record<Mood, string> = { Ecstatic: "good-t", Happy: "good-t", Content: "", Unhappy: "warn-t", Furious: "bad-t" };

export default function LockerRoom() {
  useSeasonTick((t) => t.n);
  const gm = useGm();
  const you = gm.teamTri;
  const season = getSeason(gm.seasonEpoch, gm.seasonYear);
  const [note, setNote] = useState<string | null>(null);
  const [, redraw] = useState(0);
  if (!you) return null;
  const day = currentDay(season);
  const morale = myTeamMorale(season);
  const players = allPlayers(gm).filter((p) => p.team === you);
  const room = roomFor(gm, season.year);
  const scores = players.map((p) => morale?.get(p.id)?.score ?? 60);
  const avg = scores.length ? scores.reduce((a, b) => a + b, 0) / scores.length : 60;
  const leaders = players.filter((p) => has(traitsOf(p), "leader"));
  const open = Object.values(room.grievances).filter((g) => players.some((p) => p.id === g.id));
  const effects = room.effects.filter((e) => e.year === season.year && e.until >= day && !e.ids);
  const act = (id: number, m: Meeting) => { const err = meetPlayer(season, id, m); setNote(err ?? `${players.find((p) => p.id === id)?.name}: ${MEETING_TEXT[m].label.toLowerCase()}.`); redraw((n) => n + 1); };

  return (
    <>
      <PageHead title="Locker room" sub="How the room feels, who’s unhappy and how far it’s gone. Grievances build over weeks: frustrated, then a private trade request, then public. A meeting and a promise can head it off, if you keep your word." />
      {note && <p className="small accent-t" style={{ marginBottom: "var(--sp-3)" }}>{note}</p>}
      <section className="sheet sheet-pad locker-head">
        <div><span className="k">The room</span><span className={`v ${MOOD_TONE[moodOf(avg)]}`}>{moodOf(avg)}</span><span className="s dim">average morale {Math.round(avg)}</span></div>
        <div><span className="k">Unhappy</span><span className="v">{scores.filter((s) => s < 50).length}</span><span className="s dim">of {players.length}</span></div>
        <div><span className="k">Open situations</span><span className="v">{open.length}</span><span className="s dim">{open.filter((g) => g.stage === "public").length} public</span></div>
        <div><span className="k">Leaders</span><span className="v">{leaders.length}</span><span className="s dim">{leaders.slice(0, 3).map((p) => p.name.split(" ").slice(-1)[0]).join(", ") || "none"}</span></div>
        <div><span className="k">Chemistry</span><span className="v">{gm.chemistry?.year === season.year ? Math.round(gm.chemistry.value) : "-"}</span><span className="s dim">see Roster & Lines</span></div>
      </section>

      <section className="sheet" style={{ marginTop: "var(--sp-4)" }}>
        <div className="sheet-head"><h2>Situations</h2><span className="note">{open.length ? "players with something to raise" : "nobody’s unhappy enough to say so"}</span></div>
        {open.length === 0 ? <div className="empty">A quiet room. Keep an eye on anyone whose mood is sliding below.</div> : (
          <div className="locker-situations">{open.sort((a, b) => ["public", "requested", "promised", "simmering"].indexOf(a.stage) - ["public", "requested", "promised", "simmering"].indexOf(b.stage)).map((g) => {
            const p = players.find((x) => x.id === g.id)!;
            const agent = agentFor(p.id, p.overall);
            const m = morale?.get(p.id);
            return (
              <article key={g.id} className={`locker-case ${g.stage}`}>
                <div className="row" style={{ justifyContent: "space-between", gap: "var(--sp-2)", flexWrap: "wrap" }}>
                  <div><PlayerLink id={p.id} name={p.name} /> <span className="faint small">{p.pos}, {p.overall}, morale {m?.score ?? "-"}</span></div>
                  <span className={`badge ${g.stage === "public" ? "bad" : g.stage === "requested" ? "warn" : ""}`}>{stageLabel(g, day)}</span>
                </div>
                <p className="small muted">What’s eating him: {g.cause.toLowerCase()}. His agent: {agent.name} ({AGENT_STYLE_LABEL[agent.style].toLowerCase()}).{traitsOf(p).length ? ` ${traitsOf(p).join(", ")}.` : ""}</p>
                {g.stage !== "promised" && (
                  <div className="locker-meet">{(["role", "trade", "extension", "earn"] as Meeting[]).map((k) => {
                    const ext = k === "extension" && yearsSigned(p.contract) > 2;
                    return <button key={k} className={`btn btn-sm ${k === "earn" ? "btn-quiet" : ""}`} disabled={ext} title={ext ? "He’s signed for years yet" : MEETING_TEXT[k].detail} onClick={() => act(p.id, k)}>{MEETING_TEXT[k].label}</button>;
                  })}</div>
                )}
              </article>
            );
          })}</div>
        )}
        <div className="sheet-foot small muted">A role promise is kept once he’s in the role his game deserves (Roster & Lines). A trade promise, once he’s moved. An extension, once he signs (talks start from his player card). Break one and he goes public, furious, and the room trusts your word less. A public request costs you leverage: other clubs pay about 15% less for him.</div>
      </section>

      <div className="cols cols-main" style={{ marginTop: "var(--sp-4)" }}>
        <section className="sheet">
          <div className="sheet-head"><h2>Everyone</h2><span className="note">unhappiest first; the line is the last eight weeks</span></div>
          <div className="tbl-wrap"><table className="tbl compact">
            <thead><tr><th className="l">Player</th><th>Mood</th><th style={{ width: 90 }}>Trend</th><th className="l">Biggest reason</th></tr></thead>
            <tbody>{[...players].sort((a, b) => (morale?.get(a.id)?.score ?? 60) - (morale?.get(b.id)?.score ?? 60)).map((p) => {
              const m = morale?.get(p.id);
              const top = m ? [...m.factors].sort((a, b) => Math.abs(b.delta) - Math.abs(a.delta))[0] : undefined;
              return (
                <tr key={p.id}>
                  <td className="l"><PlayerLink id={p.id} name={p.name} /> <span className="faint small">{p.pos}</span></td>
                  <td><span className={`strong ${m ? MOOD_TONE[m.mood] : ""}`}>{m?.score ?? "-"}</span></td>
                  <td><Trend points={room.log[p.id] ?? []} /></td>
                  <td className={`l small ${top ? (top.delta < 0 ? "bad-t" : "good-t") : "dim"}`}>{top ? `${top.label} (${signed(top.delta)})` : "-"}</td>
                </tr>
              );
            })}</tbody>
          </table></div>
        </section>
        <section className="sheet">
          <div className="sheet-head"><h2>In the room</h2><span className="note">what everyone feels right now</span></div>
          {effects.length === 0 ? <div className="empty">Nothing in particular: no lost leaders, no distractions.</div> : (
            <ul className="review-list">{effects.map((e, i) => <li key={i} className={e.delta < 0 ? "bad-t" : "good-t"}>{e.label} ({signed(e.delta)}){e.until < 900 ? `, about ${Math.max(1, Math.round((e.until - day) / 7))} more week${Math.round((e.until - day) / 7) === 1 ? "" : "s"}` : ""}</li>)}</ul>
          )}
          <div className="sheet-foot small muted">Also in every player’s mood: winning or losing, the captaincy, leaders in the room, an unhappy volatile player unsettling everyone, what you’ve said to the press, and training load.</div>
        </section>
      </div>
    </>
  );
}

function Trend({ points }: { points: number[] }) {
  const pts = points.slice(-8);
  if (pts.length < 2) return <span className="faint small">-</span>;
  const W = 80, H = 22;
  const x = (i: number) => (i * W) / (pts.length - 1);
  const y = (v: number) => H - 2 - (v / 100) * (H - 4);
  const up = pts[pts.length - 1] >= pts[0];
  return (
    <svg width={W} height={H} viewBox={`0 0 ${W} ${H}`} role="img" aria-label={`Morale over the last ${pts.length} weeks: ${pts.join(", ")}`}>
      <line x1="0" x2={W} y1={y(50)} y2={y(50)} stroke="var(--rule)" strokeDasharray="2 3" />
      <polyline points={pts.map((v, i) => `${x(i)},${y(v)}`).join(" ")} fill="none" stroke={up ? "var(--good)" : "var(--bad)"} strokeWidth="1.8" />
    </svg>
  );
}
