/** One proposed deal laid out as "You give / You get", with values and payroll change. */
import type { ReactNode } from "react";
import type { LeaguePlayer } from "../../engine/roster.ts";
import type { TradeOffer } from "../../engine/season/offers.ts";
import { valueOfPlayer } from "../../engine/trades.ts";
import { useGm, tradablePickYear } from "../store.ts";
import { peekSeason } from "../season/seasonSession.ts";
import { pickWorthNow } from "../pickOutlook.ts";
import { formatCap, termText } from "../../engine/contracts.ts";
import PlayerLink from "../PlayerLink.tsx";
import HurtTag from "../HurtTag.tsx";

export const pickLabel = (id: string) => {
  const [team, year, r] = id.split("-");
  const n = Number(r.slice(1));
  const top = useGm.getState().pickTop[id];
  return `${year} ${n}${["", "st", "nd", "rd"][n] ?? "th"}-round pick (${team}${top ? `, ${protectedText(top)}` : ""})`;
};
/** "top-10 protected". */
export const protectedText = (top: number) => `top-${top} protected`;

export default function Deal({ offer, byId, header, actions, worth = valueOfPlayer }: {
  offer: TradeOffer; byId: Map<number, LeaguePlayer>; header?: ReactNode; actions?: ReactNode;
  worth?: (p: LeaguePlayer) => number; // trade value with the contract counted (tradeOffice.tradeTerms)
}) {
  const send = offer.youSend.map((id) => byId.get(id)).filter((p): p is LeaguePlayer => !!p);
  const recv = offer.youReceive.map((id) => byId.get(id)).filter((p): p is LeaguePlayer => !!p);
  const pv = pickWorthNow(useGm.getState(), peekSeason(), tradablePickYear(useGm.getState()));
  const sendV = send.reduce((s, p) => s + worth(p), 0) + offer.sendPicks.reduce((s, id) => s + pv(id), 0);
  const recvV = recv.reduce((s, p) => s + worth(p), 0) + offer.recvPicks.reduce((s, id) => s + pv(id), 0);
  const capDelta = recv.reduce((s, p) => s + (p.contract?.capHit ?? 0), 0) - send.reduce((s, p) => s + (p.contract?.capHit ?? 0), 0);
  const line = (p: LeaguePlayer) => (
    <div key={p.id} style={{ padding: "2px 0" }}>
      <PlayerLink id={p.id} name={p.name} bold /><HurtTag id={p.id} />{" "}
      <span className="muted small">
        {p.pos}, {p.overall} overall{(p.potential ?? 0) > p.overall ? ` (potential ${p.potential})` : ""}, age {p.age}, {p.contract ? `${formatCap(p.contract.capHit)} for ${termText(p.contract)}` : "unsigned"}
      </span>
    </div>
  );
  return (
    <div style={{ padding: "var(--sp-3) 0" }}>
      {header && <div className="row" style={{ marginBottom: 6 }}>{header}</div>}
      <div className="cols cols-2" style={{ gap: "var(--sp-4)" }}>
        <div>
          <div className="small warn-t" style={{ fontWeight: 600, marginBottom: 2 }}>You give</div>
          {send.map(line)}
          {offer.sendPicks.map((id) => <div key={id}>{pickLabel(id)}</div>)}
        </div>
        <div>
          <div className="small good-t" style={{ fontWeight: 600, marginBottom: 2 }}>You get</div>
          {recv.map(line)}
          {offer.recvPicks.map((id) => <div key={id}>{pickLabel(id)}</div>)}
        </div>
      </div>
      <div className="row-wrap" style={{ marginTop: "var(--sp-2)" }}>
        <span className="small muted">
          Value {sendV.toFixed(0)} out, <span className={recvV >= sendV ? "good-t" : "warn-t"}>{recvV.toFixed(0)} in</span>.
          {" "}Payroll {capDelta > 0 ? "up" : capDelta < 0 ? "down" : "unchanged"}{capDelta !== 0 ? ` ${formatCap(Math.abs(capDelta))}` : ""}.
        </span>
        <span className="spacer" />
        {actions}
      </div>
    </div>
  );
}
