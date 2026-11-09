import { useMemo, useState } from "react";
import { useGm, usePlayerPool, capUsedFor, tradablePickYear, currentCap } from "../store.ts";
import { TEAMS, rosterOf, teamByTri } from "../league.ts";
import { teamColor } from "../teamColors.ts";
import { formatCap } from "../../engine/contracts.ts";
import { generatePicks, pickValue, valueOfPlayer, evaluateTrade } from "../../engine/trades.ts";
import type { LeaguePlayer } from "../../engine/roster.ts";
import OffersPanel from "./OffersPanel.tsx";
import PlayerLink from "../PlayerLink.tsx";


export default function TradeCenter() {
  const teamTri = useGm((s) => s.teamTri);
  const pool = usePlayerPool();
  const pickOwners = useGm((s) => s.pickOwners);
  const executeTrade = useGm((s) => s.executeTrade);
  const deadCap = useGm((s) => s.deadCap);
  const assignments = useGm((s) => s.assignments);
  const tradingLocked = useGm((s) => s.tradeDeadline.passed);
  const SALARY_CAP = useGm((s) => currentCap(s));
  const pickYear = useGm((s) => tradablePickYear(s));
  const ALL_PICKS = useMemo(() => generatePicks(TEAMS.map((t) => t.tri), pickYear), [pickYear]);

  const [partnerSel, setPartnerSel] = useState("");
  const [sendP, setSendP] = useState<Set<number>>(new Set());
  const [recvP, setRecvP] = useState<Set<number>>(new Set());
  const [sendPk, setSendPk] = useState<Set<string>>(new Set());
  const [recvPk, setRecvPk] = useState<Set<string>>(new Set());
  const [response, setResponse] = useState<{ ok: boolean; text: string } | null>(null);

  if (!teamTri) {
    return <div style={{ maxWidth: 640, margin: "60px auto", textAlign: "center", color: "var(--muted)" }}>
      Pick your franchise on the <strong>My Team</strong> tab to start making trades.
    </div>;
  }

  const you = teamTri;
  const partner = partnerSel && partnerSel !== you ? partnerSel : (TEAMS.find((t) => t.tri !== you)!.tri);

  const pickOwner = (id: string, orig: string) => pickOwners[id] ?? orig;
  const picksOf = (tri: string) => ALL_PICKS.filter((p) => pickOwner(p.id, p.originalTeam) === tri);

  const yourPlayers = rosterOf(you, pool);
  const partnerPlayers = rosterOf(partner, pool);
  const yourPicks = picksOf(you);
  const partnerPicks = picksOf(partner);

  const sel = <T,>(set: Set<T>, v: T, setter: (s: Set<T>) => void) => {
    const n = new Set(set); n.has(v) ? n.delete(v) : n.add(v); setter(n); setResponse(null);
  };
  const resetSel = () => { setSendP(new Set()); setRecvP(new Set()); setSendPk(new Set()); setRecvPk(new Set()); setResponse(null); };

  const sentPlayers = yourPlayers.filter((p) => sendP.has(p.id));
  const recvdPlayers = partnerPlayers.filter((p) => recvP.has(p.id));
  const sentPicks = yourPicks.filter((p) => sendPk.has(p.id));
  const recvdPicks = partnerPicks.filter((p) => recvPk.has(p.id));

  const sendValue = sentPlayers.reduce((s, p) => s + valueOfPlayer(p), 0) + sentPicks.reduce((s, p) => s + pickValue(p.round), 0);
  const recvValue = recvdPlayers.reduce((s, p) => s + valueOfPlayer(p), 0) + recvdPicks.reduce((s, p) => s + pickValue(p.round), 0);

  const verdict = evaluateTrade({
    youReceive: recvdPlayers, youSend: sentPlayers,
    youReceiveValue: recvValue, youSendValue: sendValue,
    yourCapBefore: capUsedFor(you, [...yourPlayers, ...partnerPlayers], assignments, you, deadCap),
    partnerCapBefore: capUsedFor(partner, [...yourPlayers, ...partnerPlayers], assignments, you, deadCap),
    cap: SALARY_CAP,
  });

  const nothingSelected = sentPlayers.length + recvdPlayers.length + sentPicks.length + recvdPicks.length === 0;

  const propose = () => {
    if (tradingLocked) { setResponse({ ok: false, text: "The trade deadline has passed — the window reopens in the offseason." }); return; }
    if (!verdict.yourCapLegal) { setResponse({ ok: false, text: "This would put your team over the salary cap." }); return; }
    if (verdict.accept) {
      executeTrade({ you, partner, sendPlayers: [...sendP], recvPlayers: [...recvP], sendPicks: [...sendPk], recvPicks: [...recvPk] });
      setResponse({ ok: true, text: `✅ Trade accepted! ${teamByTri(partner)!.short} agreed to the deal.` });
      resetSel();
    } else {
      setResponse({ ok: false, text: `❌ ${teamByTri(partner)!.short} GM: “${verdict.reason}”` });
    }
  };

  // --- asset rows ---
  const col = (header: React.ReactNode, players: LeaguePlayer[], picks: typeof ALL_PICKS, pset: Set<number>, pkset: Set<string>, tog: (id: number) => void, togPk: (id: string) => void, accent: string) => (
    <div style={{ flex: 1, minWidth: 280, background: "var(--panel)", borderRadius: 12, border: "1px solid #223", padding: 12 }}>
      <div style={{ marginBottom: 8 }}>{header}</div>
      <div style={{ maxHeight: 360, overflowY: "auto" }}>
        {players.map((p) => {
          const on = pset.has(p.id);
          return (
            <div key={p.id} onClick={() => tog(p.id)} style={{ display: "flex", alignItems: "center", gap: 8, padding: "5px 6px", borderRadius: 6, cursor: "pointer", background: on ? accent + "22" : "transparent", borderLeft: `3px solid ${on ? accent : "transparent"}` }}>
              <input type="checkbox" readOnly checked={on} />
              <span style={{ flex: 1, fontSize: 12.5 }}><span style={{ color: "var(--muted)", marginRight: 5 }}>{p.pos}</span><PlayerLink id={p.id} name={p.name} /></span>
              <span style={{ fontWeight: 800, fontSize: 12.5 }}>{p.overall}</span>
              <span style={{ color: "var(--muted)", fontSize: 11, width: 56, textAlign: "right" }}>{p.contract ? formatCap(p.contract.capHit) : ""}</span>
              <span style={{ color: accent, fontSize: 11, width: 34, textAlign: "right" }}>{valueOfPlayer(p).toFixed(0)}</span>
            </div>
          );
        })}
        <div style={{ fontSize: 11, color: "var(--muted)", margin: "8px 0 4px", letterSpacing: 1 }}>2027 DRAFT PICKS</div>
        {picks.map((p) => {
          const on = pkset.has(p.id);
          return (
            <div key={p.id} onClick={() => togPk(p.id)} style={{ display: "flex", alignItems: "center", gap: 8, padding: "4px 6px", borderRadius: 6, cursor: "pointer", background: on ? accent + "22" : "transparent", borderLeft: `3px solid ${on ? accent : "transparent"}` }}>
              <input type="checkbox" readOnly checked={on} />
              <span style={{ flex: 1, fontSize: 12.5 }}>Round {p.round}</span>
              <span style={{ color: accent, fontSize: 11 }}>{pickValue(p.round).toFixed(0)}</span>
            </div>
          );
        })}
      </div>
    </div>
  );

  const balance = sendValue - recvValue; // >0 you overpay
  const btn: React.CSSProperties = { padding: "10px 20px", borderRadius: 8, border: "none", cursor: nothingSelected ? "not-allowed" : "pointer", background: nothingSelected ? "#2a3a4a" : "var(--accent)", color: "#fff", fontSize: 14, fontWeight: 700 };

  return (
    <div style={{ maxWidth: 1040, margin: "0 auto", padding: "20px 20px 60px" }}>
      <h1 style={{ fontSize: 24, marginBottom: 4 }}>Trade Center</h1>
      <p style={{ color: "var(--muted)", fontSize: 13, marginTop: 0 }}>Select assets from each side. The other GM accepts only if the value works for them and it fits their cap.</p>
      {tradingLocked && (
        <div style={{ background: "#241a1a", border: "1px solid #3a2e1e", borderRadius: 10, padding: "10px 14px", margin: "10px 0", fontSize: 13, color: "#e0a064" }}>
          🔒 The trade deadline has passed. The trade window reopens in the offseason.
        </div>
      )}
      <OffersPanel />

      <div style={{ display: "flex", gap: 14, flexWrap: "wrap", marginTop: 14 }}>
        {col(
          <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
            <span style={{ width: 8, height: 18, borderRadius: 2, background: teamColor(you).primary }} />
            <strong>{teamByTri(you)!.short}</strong><span style={{ color: "var(--muted)", fontSize: 12 }}>(you send →)</span>
          </div>,
          yourPlayers, yourPicks, sendP, sendPk,
          (id) => sel(sendP, id, setSendP), (id) => sel(sendPk, id, setSendPk), teamColor(you).primary,
        )}
        {col(
          <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
            <span style={{ width: 8, height: 18, borderRadius: 2, background: teamColor(partner).primary }} />
            <select value={partner} onChange={(e) => { setPartnerSel(e.target.value); resetSel(); }} style={{ background: "#121a24", color: "var(--ink)", border: "1px solid #223", borderRadius: 6, padding: "4px 6px", fontSize: 13, fontWeight: 700 }}>
              {TEAMS.filter((t) => t.tri !== you).map((t) => <option key={t.tri} value={t.tri}>{t.short}</option>)}
            </select>
            <span style={{ color: "var(--muted)", fontSize: 12 }}>(← you receive)</span>
          </div>,
          partnerPlayers, partnerPicks, recvP, recvPk,
          (id) => sel(recvP, id, setRecvP), (id) => sel(recvPk, id, setRecvPk), teamColor(partner).primary,
        )}
      </div>

      {/* summary */}
      <div style={{ background: "var(--panel)", borderRadius: 12, border: "1px solid #223", padding: 16, marginTop: 14 }}>
        <div style={{ display: "flex", justifyContent: "space-between", fontSize: 13, marginBottom: 10, flexWrap: "wrap", gap: 8 }}>
          <span>You send <strong>{sendValue.toFixed(0)}</strong> value · {formatCap(sentPlayers.reduce((s, p) => s + (p.contract?.capHit ?? 0), 0))} cap</span>
          <span style={{ color: Math.abs(balance) < 4 ? "#4ad17a" : balance > 0 ? "#e0a064" : "#5aa8ff" }}>
            {Math.abs(balance) < 4 ? "Fair deal" : balance > 0 ? `You overpay by ${balance.toFixed(0)}` : `You gain ${(-balance).toFixed(0)} in value`}
          </span>
          <span>You receive <strong>{recvValue.toFixed(0)}</strong> value · {formatCap(recvdPlayers.reduce((s, p) => s + (p.contract?.capHit ?? 0), 0))} cap</span>
        </div>
        <div style={{ fontSize: 12, color: verdict.yourCapLegal ? "var(--muted)" : "#e06464", marginBottom: 12 }}>
          Your cap after: {formatCap(verdict.yourCapAfter)} / {formatCap(SALARY_CAP)} {verdict.yourCapLegal ? "" : "— over the cap!"} · {teamByTri(partner)!.short} after: {formatCap(verdict.partnerCapAfter)}
        </div>
        <div style={{ display: "flex", alignItems: "center", gap: 14 }}>
          <button style={{ ...btn, ...(tradingLocked ? { background: "#2a3a4a", cursor: "not-allowed" } : {}) }} disabled={nothingSelected || tradingLocked} onClick={propose}>Propose Trade</button>
          {!nothingSelected && <button onClick={resetSel} style={{ background: "transparent", border: "1px solid #2a3a4a", color: "var(--muted)", padding: "9px 14px", borderRadius: 8, cursor: "pointer" }}>Clear</button>}
          {response && <span style={{ fontWeight: 600, color: response.ok ? "#4ad17a" : "#e0a064" }}>{response.text}</span>}
        </div>
      </div>
    </div>
  );
}
