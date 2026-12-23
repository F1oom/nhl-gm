/**
 * Your standoffs: players refusing to play (suspend them, try to make peace,
 * or trade them to a club on their list), suspended players and what they've
 * forfeited, unsigned RFAs (sign by December 1), and players who've told you
 * they won't re-sign.
 */
import { useState } from "react";
import { useGm, usePlayerPool } from "../store.ts";
import { allPlayers, teamByTri } from "../league.ts";
import { peekSeason } from "../season/seasonSession.ts";
import { suspend, meet, leaveOut, forfeited, rfaDeadline } from "../agentOffice.ts";
import { agentFor, STYLE_LABEL, STYLE_TIP } from "../../engine/agents.ts";
import { currentDay } from "../../engine/season/season.ts";
import { fmtDay } from "../../engine/season/calendar.ts";
import { formatCap } from "../../engine/contracts.ts";
import PlayerLink from "../PlayerLink.tsx";
import { useNav } from "../nav.ts";
import Negotiation from "./Negotiation.tsx";

export default function HoldoutPanel() {
  const gm = useGm();
  const pool = usePlayerPool();
  const shop = useNav((s) => s.shop);
  const [note, setNote] = useState<{ id: number; text: string; ok: boolean } | null>(null);
  const [talking, setTalking] = useState<number | null>(null);
  const you = gm.teamTri;
  const season = peekSeason();
  const holds = Object.values(gm.holdouts ?? {}).filter((h) => h.team === you);
  const demands = Object.values(gm.demands ?? {}).filter((d) => d.team === you);
  if (!holds.length && !demands.length) return null;
  const byId = new Map(allPlayers(pool).map((p) => [p.id, p]));
  const day = season && season.phase === "regular" ? currentDay(season) : 0;
  const KIND = { refuses: "Refusing to play", suspended: "Suspended without pay", rfa: "Unsigned RFA, holding out", ineligible: "Out for the season (missed the December 1 deadline)" } as const;

  return (
    <section className="sheet" style={{ marginBottom: "var(--sp-4)", borderColor: "var(--bad)" }}>
      <div className="sheet-head"><h2>Standoffs</h2><span className="note">players who won’t play, or won’t re-sign</span></div>
      <div className="list" style={{ padding: "0 var(--edge)" }}>
        {holds.map((h) => {
          const p = byId.get(h.id);
          const agent = p ? agentFor(p.id, p.overall) : null;
          const lost = p?.contract ? forfeited(h, p.contract.capHit, day, gm.seasonYear) : 0;
          return (
            <div key={h.id} style={{ padding: "var(--sp-3) 0" }}>
              <div className="row" style={{ gap: 8, flexWrap: "wrap" }}>
                <PlayerLink id={h.id} name={h.name} bold /><span className="badge bad">{KIND[h.kind]}</span>
                {agent && <span className="small muted" title={STYLE_TIP[agent.style]}>Agent: {agent.name}, {agent.agency} ({STYLE_LABEL[agent.style].toLowerCase()})</span>}
              </div>
              <p className="small" style={{ margin: "4px 0" }}>
                {h.kind === "rfa" ? `He won’t sign his qualifying offer. He must sign by 5 p.m. ET on ${season ? fmtDay(gm.seasonYear, rfaDeadline(gm.seasonYear), true) : "December 1"} to play this season.`
                  : h.kind === "ineligible" ? "He can’t play in the NHL this season. You keep his rights; he’ll be a restricted free agent again in the summer."
                  : <>Out since {season ? fmtDay(gm.seasonYear, h.since) : "the start of the season"}.{h.approved.length < 31 ? ` He’ll only accept a trade to the ${h.approved.map((t) => teamByTri(t)?.short ?? t).join(", ").replace(/, ([^,]+)$/, " or $1")}.` : " He’ll go anywhere."}{h.kind === "suspended" && lost > 0 ? ` He’s forfeited ${formatCap(lost)} in pay so far.` : ""}</>}
              </p>
              <div className="row-wrap">
                {h.kind === "rfa" && <button className="btn btn-sm btn-primary" onClick={() => setTalking(h.id)}>Reopen talks</button>}
                {(h.kind === "refuses" || h.kind === "suspended") && <>
                  {h.kind === "refuses" && <button className="btn btn-sm" onClick={() => suspend(h.id, day)}>Suspend without pay</button>}
                  <button className="btn btn-sm" disabled={!season || season.phase !== "regular"} onClick={() => { const r = meet(h.id, season!); setNote({ id: h.id, ...r }); }}>Meet with him and his agent</button>
                  <button className="btn btn-sm btn-primary" onClick={() => shop(h.id)}>Shop him</button>
                  {!h.seen && <button className="btn btn-sm btn-quiet" onClick={() => leaveOut(h.id)} title="He sits out, and the season goes on without him">Leave him out for now</button>}
                </>}
                {note?.id === h.id && <span className={`small ${note.ok ? "good-t" : "warn-t"}`}>{note.text}</span>}
              </div>
              {talking === h.id && <div style={{ marginTop: "var(--sp-2)" }}><Negotiation playerId={h.id} kind="resign" moodMult={1} onClose={() => setTalking(null)} /></div>}
            </div>
          );
        })}
        {demands.map((d) => {
          const p = byId.get(d.id);
          const agent = p ? agentFor(p.id, p.overall) : null;
          return (
            <div key={d.id} style={{ padding: "var(--sp-3) 0" }}>
              <div className="row" style={{ gap: 8, flexWrap: "wrap" }}>
                <PlayerLink id={d.id} name={d.name} bold /><span className="badge warn">Won’t re-sign</span>
                {agent && <span className="small muted" title={STYLE_TIP[agent.style]}>Agent: {agent.name}, {agent.agency} ({STYLE_LABEL[agent.style].toLowerCase()})</span>}
              </div>
              <p className="small" style={{ margin: "4px 0" }}>He’s told you he’ll test free agency in the summer. Trade him before the deadline, or lose him for nothing.</p>
              <button className="btn btn-sm btn-primary" onClick={() => shop(d.id)}>Shop him</button>
            </div>
          );
        })}
      </div>
    </section>
  );
}
