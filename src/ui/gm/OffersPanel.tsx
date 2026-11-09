import { useGm, usePlayerPool } from "../store.ts";
import { allPlayers, teamByTri } from "../league.ts";
import { teamColor } from "../teamColors.ts";
import { formatCap } from "../../engine/contracts.ts";
import { valueOfPlayer, pickValue } from "../../engine/trades.ts";
import type { LeaguePlayer } from "../../engine/roster.ts";
import PlayerLink from "../PlayerLink.tsx";

const pickLabel = (id: string) => {
  const [team, year, r] = id.split("-");
  return `${year} ${r.replace("R", "")}${["", "st", "nd", "rd"][Number(r.slice(1))] ?? "th"}-round pick (${team})`;
};
const pickRound = (id: string) => Number(id.split("-R")[1]);

/** Incoming trade proposals from AI GMs: accept or decline. */
export default function OffersPanel() {
  const offers = useGm((s) => s.tradeOffers);
  const acceptOffer = useGm((s) => s.acceptOffer);
  const declineOffer = useGm((s) => s.declineOffer);
  const locked = useGm((s) => s.tradeDeadline.passed && !s.draft && !s.fa);
  const pool = usePlayerPool();
  if (locked || !offers.length) return null;

  const byId = new Map(allPlayers(pool).map((p) => [p.id, p]));
  const line = (p: LeaguePlayer | undefined) => p && (
    <div key={p.id} style={{ fontSize: 12.5, padding: "2px 0" }}>
      <span style={{ color: "var(--muted)", display: "inline-block", width: 24 }}>{p.pos}</span>
      <PlayerLink id={p.id} name={p.name} bold />
      <span style={{ color: "var(--muted)" }}> · {p.overall} OVR{(p.potential ?? 0) > p.overall ? ` → ${p.potential}` : ""} · {p.age}y · {p.contract ? `${formatCap(p.contract.capHit)} × ${p.contract.yearsRemaining}y` : "—"}</span>
    </div>
  );

  return (
    <div style={{ background: "var(--panel)", border: "1px solid #2f5e9e", borderRadius: 12, padding: "12px 16px", margin: "12px 0" }}>
      <h3 style={{ fontSize: 13, letterSpacing: 1, color: "#5aa8ff", margin: "0 0 10px" }}>📞 INCOMING OFFERS ({offers.length})</h3>
      <div style={{ display: "grid", gap: 10 }}>
        {offers.map((o) => {
          const send = o.youSend.map((id) => byId.get(id));
          const recv = o.youReceive.map((id) => byId.get(id));
          const sendV = send.reduce((s, p) => s + (p ? valueOfPlayer(p) : 0), 0) + o.sendPicks.reduce((s, id) => s + pickValue(pickRound(id)), 0);
          const recvV = recv.reduce((s, p) => s + (p ? valueOfPlayer(p) : 0), 0) + o.recvPicks.reduce((s, id) => s + pickValue(pickRound(id)), 0);
          const capDelta = recv.reduce((s, p) => s + (p?.contract?.capHit ?? 0), 0) - send.reduce((s, p) => s + (p?.contract?.capHit ?? 0), 0);
          return (
            <div key={o.id} style={{ border: "1px solid #223", borderRadius: 10, padding: "10px 12px", background: "#0f1720" }}>
              <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 8 }}>
                <span style={{ width: 8, height: 20, borderRadius: 2, background: teamColor(o.from).primary }} />
                <strong style={{ fontSize: 13.5 }}>{teamByTri(o.from)?.name ?? o.from}</strong>
                <span style={{ color: "var(--muted)", fontSize: 12.5 }}>— {o.reason}</span>
              </div>
              <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 12 }}>
                <div>
                  <div style={{ fontSize: 11, letterSpacing: 1, color: "#e0a064", fontWeight: 700, marginBottom: 2 }}>YOU GIVE</div>
                  {send.map(line)}
                  {o.sendPicks.map((id) => <div key={id} style={{ fontSize: 12.5 }}>🎟 {pickLabel(id)}</div>)}
                </div>
                <div>
                  <div style={{ fontSize: 11, letterSpacing: 1, color: "#4ad17a", fontWeight: 700, marginBottom: 2 }}>YOU GET</div>
                  {recv.map(line)}
                  {o.recvPicks.map((id) => <div key={id} style={{ fontSize: 12.5 }}>🎟 {pickLabel(id)}</div>)}
                </div>
              </div>
              <div style={{ display: "flex", alignItems: "center", gap: 10, marginTop: 8, flexWrap: "wrap" }}>
                <span style={{ fontSize: 12, color: "var(--muted)" }}>
                  Value: give <strong style={{ color: "var(--ink)" }}>{sendV.toFixed(0)}</strong> · get <strong style={{ color: recvV >= sendV ? "#4ad17a" : "#e0a064" }}>{recvV.toFixed(0)}</strong>
                  {" · "}Cap {capDelta > 0 ? "+" : capDelta < 0 ? "−" : ""}{formatCap(Math.abs(capDelta))}
                </span>
                <span style={{ marginLeft: "auto", display: "flex", gap: 8 }}>
                  <button onClick={() => acceptOffer(o.id)}
                    style={{ padding: "6px 14px", borderRadius: 8, border: "none", background: "#2f9e5e", color: "#fff", cursor: "pointer", fontSize: 12.5, fontWeight: 700 }}>Accept</button>
                  <button onClick={() => declineOffer(o.id)}
                    style={{ padding: "6px 14px", borderRadius: 8, border: "1px solid #2a3a4a", background: "transparent", color: "var(--muted)", cursor: "pointer", fontSize: 12.5 }}>Decline</button>
                </span>
              </div>
            </div>
          );
        })}
      </div>
      <div style={{ fontSize: 11.5, color: "#567", marginTop: 8 }}>Offers expire after about 10 days, or when the players involved move.</div>
    </div>
  );
}
