import { useRef, useState } from "react";
import { useGm, usePlayerPool } from "../store.ts";
import { allPlayers, teamByTri } from "../league.ts";
import { formatCap, termText } from "../../engine/contracts.ts";
import { pickValue } from "../../engine/trades.ts";
import type { LeaguePlayer } from "../../engine/roster.ts";
import PlayerLink from "../PlayerLink.tsx";
import TeamLink from "../TeamLink.tsx";
import { hourLabel } from "../../engine/season/deadlineDesk.ts";
import { tradeTerms } from "../tradeOffice.ts";
import { peekSeason } from "../season/seasonSession.ts";
import HurtTag from "../HurtTag.tsx";
import TradeConfirm, { tradeResult } from "./TradeConfirm.tsx";

const pickLabel = (id: string) => {
  const [team, year, r] = id.split("-");
  return `${year} ${r.replace("R", "")}${["", "st", "nd", "rd"][Number(r.slice(1))] ?? "th"}-round pick (${team})`;
};
const pickRound = (id: string) => Number(id.split("-R")[1]);

/** Incoming trade proposals from AI GMs: accept or decline. */
export default function OffersPanel() {
  const offers = useGm((s) => s.tradeOffers);
  const executeOffer = useGm((s) => s.executeOffer);
  const declineOffer = useGm((s) => s.declineOffer);
  const locked = useGm((s) => s.tradeDeadline.passed && !s.draft && !s.fa);
  const pool = usePlayerPool();
  const [asking, setAsking] = useState<string | null>(null); // an offer you've accepted, waiting on your OK
  const [result, setResult] = useState<{ ok: boolean; text: string } | null>(null);
  const declined = useRef(0); // when you last turned one down: the next offer slides up under the cursor
  const note = result && (
    <div className={`callout ${result.ok ? "good" : "warn"}`} role="status" style={{ marginBottom: "var(--sp-4)" }}>
      <span>{result.text}</span><span className="actions"><button className="btn btn-sm btn-quiet" onClick={() => setResult(null)}>Dismiss</button></span>
    </div>
  );
  if (locked || !offers.length) return note;

  const byId = new Map(allPlayers(pool).map((p) => [p.id, p]));
  const gm = useGm.getState();
  const you = gm.teamTri ?? "";
  const terms = tradeTerms(gm, gm.draft || gm.fa ? null : peekSeason());
  const worth = (p: LeaguePlayer | undefined) => (p ? terms.worth(p) : 0);
  const line = (p: LeaguePlayer | undefined) => p && (
    <div key={p.id} style={{ padding: "2px 0" }}>
      <PlayerLink id={p.id} name={p.name} bold /><HurtTag id={p.id} />{" "}
      <span className="muted small">
        {p.pos}, {p.overall} overall{(p.potential ?? 0) > p.overall ? ` (ceiling ${p.potential})` : ""}, age {p.age}, {p.contract ? `${formatCap(p.contract.capHit)} for ${termText(p.contract)}` : "unsigned"}
      </span>
    </div>
  );

  const asked = offers.find((o) => o.id === asking);

  return (<>
    {note}
    {asked && <TradeConfirm offer={asked} byId={byId} onNo={() => setAsking(null)} onYes={() => {
      const say = tradeResult(asked, byId);
      const ok = executeOffer(asked, terms);
      setAsking(null); setResult({ ok, text: ok ? say.done : say.off });
    }} />}
    <section className="sheet" style={{ marginBottom: "var(--sp-4)", borderColor: "var(--accent-line)" }}>
      <div className="sheet-head">
        <h2>Offers from other teams</h2>
        <span className="note">{offers.length} waiting. {offers.some((o) => o.expires != null) ? "Deadline-day calls come off the table at the hour shown." : "Each expires after about 10 days, or when a player in it moves."}</span>
      </div>
      <div className="list" style={{ padding: "0 var(--sp-4)" }}>
        {offers.map((o) => {
          const send = o.youSend.map((id) => byId.get(id));
          const recv = o.youReceive.map((id) => byId.get(id));
          const sendV = send.reduce((s, p) => s + worth(p), 0) + o.sendPicks.reduce((s, id) => s + pickValue(pickRound(id)), 0);
          const recvV = recv.reduce((s, p) => s + worth(p), 0) + o.recvPicks.reduce((s, id) => s + pickValue(pickRound(id)), 0);
          // salary retained on a player in the deal: whoever keeps it carries that share
          const kept = (p: LeaguePlayer | undefined) => (p && o.retained?.id === p.id ? (p.contract?.capHit ?? 0) * o.retained.pct : 0);
          // a player with a clause has to agree to where he goes
          const blocked = [...send.map((p) => p && terms.block(p, o.from)), ...recv.map((p) => p && terms.block(p, you))].find(Boolean) ?? null;
          const capDelta = recv.reduce((s, p) => s + (p?.contract?.capHit ?? 0) - kept(p), 0) - send.reduce((s, p) => s + (p?.contract?.capHit ?? 0) - kept(p), 0);
          return (
            <div key={o.id} style={{ padding: "var(--sp-3) 0" }}>
              <div className="row" style={{ marginBottom: 6 }}>
                <TeamLink tri={o.from} label={<strong>{teamByTri(o.from)?.name ?? o.from}</strong>} />
                {o.expires != null && <span className="badge warn">until {hourLabel(o.expires)}</span>}
                {o.kind && <span className="badge">{o.kind === "sell" ? "They’re selling" : o.kind === "cap" ? "Cap dump" : "Need a goalie"}</span>}
                {o.retained && <span className="badge accent">{o.retained.by === o.from ? `${teamByTri(o.from)?.short} retain` : "you retain"} {Math.round(o.retained.pct * 100)}%</span>}
                <span className="muted small">{o.reason}</span>
              </div>
              <div className="cols cols-2" style={{ gap: "var(--sp-4)" }}>
                <div>
                  <div className="small warn-t" style={{ fontWeight: 600, marginBottom: 2 }}>You give</div>
                  {send.map(line)}
                  {o.sendPicks.map((id) => <div key={id}>{pickLabel(id)}</div>)}
                  {!send.length && !o.sendPicks.length && <div className="muted">Nothing: just the cap room</div>}
                </div>
                <div>
                  <div className="small good-t" style={{ fontWeight: 600, marginBottom: 2 }}>You get</div>
                  {recv.map(line)}
                  {o.recvPicks.map((id) => <div key={id}>{pickLabel(id)}</div>)}
                </div>
              </div>
              <div className="row-wrap" style={{ marginTop: "var(--sp-2)" }}>
                <span className="small muted">
                  Value {sendV.toFixed(0)} out, <span className={recvV >= sendV ? "good-t" : "warn-t"}>{recvV.toFixed(0)} in</span>.
                  {" "}Payroll {capDelta > 0 ? "up" : capDelta < 0 ? "down" : "unchanged"}{capDelta !== 0 ? ` ${formatCap(Math.abs(capDelta))}` : ""}.
                </span>
                <span className="spacer" />
                {blocked && <span className="small warn-t">{blocked}</span>}
                <button className="btn btn-primary btn-sm" onClick={() => { setResult(null); setAsking(o.id); }} disabled={!!blocked} title={blocked ?? undefined}>Accept</button>
                <button className="btn btn-sm" onClick={() => { if (Date.now() - declined.current < 400) return; declined.current = Date.now(); declineOffer(o.id); }}>Decline</button>
              </div>
            </div>
          );
        })}
      </div>
    </section>
  </>);
}
