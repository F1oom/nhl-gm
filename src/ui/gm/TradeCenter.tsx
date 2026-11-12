import { useEffect, useMemo, useState } from "react";
import { publicRequests } from "../roomOffice.ts";
import { PUBLIC_DISCOUNT } from "../../engine/locker.ts";
import { useGm, usePlayerPool, capUsedFor, tradablePickYear, currentCap, retainedCount } from "../store.ts";
import { TEAMS, rosterOf, teamByTri } from "../league.ts";
import { formatCap } from "../../engine/contracts.ts";
import { generatePicks, pickValue, valueOfPlayer, evaluateTrade, playerTradeValue } from "../../engine/trades.ts";
import type { LeaguePlayer } from "../../engine/roster.ts";
import OffersPanel from "./OffersPanel.tsx";
import TradeBlock from "./TradeBlock.tsx";
import WaiverWire from "./WaiverWire.tsx";
import { PageHead, TeamTag } from "../kit.tsx";
import { useNav } from "../nav.ts";
import TeamLink from "../TeamLink.tsx";
import PlayerLink from "../PlayerLink.tsx";
import { knower, rangeText } from "../scoutingOffice.ts";


export default function TradeCenter() {
  const teamTri = useGm((s) => s.teamTri);
  const offseasonWire = useGm((s) => !!s.draft || !!s.fa); // the waiver wire runs in season only
  const pool = usePlayerPool();
  const pickOwners = useGm((s) => s.pickOwners);
  const executeTrade = useGm((s) => s.executeTrade);
  const deadCap = useGm((s) => s.deadCap);
  const assignments = useGm((s) => s.assignments);
  const tradingLocked = useGm((s) => s.tradeDeadline.passed);
  const SALARY_CAP = useGm((s) => currentCap(s));
  const pickYear = useGm((s) => tradablePickYear(s));
  const ALL_PICKS = useMemo(() => generatePicks(TEAMS.map((t) => t.tri), pickYear), [pickYear]);

  const tradePartner = useNav((s) => s.tradePartner);
  const [partnerSel, setPartnerSel] = useState(tradePartner ?? "");
  // arriving from a club page's "Propose a trade": start with that team
  useEffect(() => { if (tradePartner) { setPartnerSel(tradePartner); useNav.setState({ tradePartner: null }); } }, [tradePartner]);
  const [sendP, setSendP] = useState<Set<number>>(new Set());
  const [recvP, setRecvP] = useState<Set<number>>(new Set());
  const [sendPk, setSendPk] = useState<Set<string>>(new Set());
  const [recvPk, setRecvPk] = useState<Set<string>>(new Set());
  const [response, setResponse] = useState<{ ok: boolean; text: string } | null>(null);
  const [retain, setRetain] = useState<{ id: number; pct: number } | null>(null); // salary you keep on a player you send

  if (!teamTri) {
    return <><PageHead title="Trades" /><section className="sheet"><div className="empty">Pick your franchise under Roster & lines to start making trades.</div></section></>;
  }

  const you = teamTri;
  const partner = partnerSel && partnerSel !== you ? partnerSel : (TEAMS.find((t) => t.tri !== you)!.tri);

  const pickOwner = (id: string, orig: string) => pickOwners[id] ?? orig;
  const picksOf = (tri: string) => ALL_PICKS.filter((p) => pickOwner(p.id, p.originalTeam) === tri);

  const yourPlayers = rosterOf(you, pool).sort((a, b) => b.overall - a.overall);
  const partnerPlayers = rosterOf(partner, pool).sort((a, b) => b.overall - a.overall);
  const yourPicks = picksOf(you);
  const partnerPicks = picksOf(partner);

  const sel = <T,>(set: Set<T>, v: T, setter: (s: Set<T>) => void) => {
    const n = new Set(set); n.has(v) ? n.delete(v) : n.add(v); setter(n); setResponse(null);
  };
  const resetSel = () => { setSendP(new Set()); setRecvP(new Set()); setSendPk(new Set()); setRecvPk(new Set()); setResponse(null); setRetain(null); };
  const retainSlots = 3 - retainedCount(deadCap[you]);

  const sentPlayers = yourPlayers.filter((p) => sendP.has(p.id));
  const recvdPlayers = partnerPlayers.filter((p) => recvP.has(p.id));
  const sentPicks = yourPicks.filter((p) => sendPk.has(p.id));
  const recvdPicks = partnerPicks.filter((p) => recvPk.has(p.id));

  // retained salary: the player goes out cheaper (worth more to them), and you carry the rest
  const retained = retain && sendP.has(retain.id) ? retain : null;
  const retainedHit = retained ? Math.round(((sentPlayers.find((p) => p.id === retained.id)?.contract?.capHit ?? 0) * retained.pct) / 2_500) * 2_500 : 0;
  const sentForCap = sentPlayers.map((p) => (retained && p.id === retained.id && p.contract ? { ...p, contract: { ...p.contract, capHit: p.contract.capHit - retainedHit } } : p));
  const see = knower(useGm.getState(), [...yourPlayers, ...partnerPlayers]);
  const publicReq = publicRequests(useGm.getState()); // everyone knows you have to move them
  const sendValue = sentPlayers.reduce((s, p) => s + valueOfPlayer(p) * (publicReq.has(p.id) ? PUBLIC_DISCOUNT : 1), 0) + sentPicks.reduce((s, p) => s + pickValue(p.round), 0) + (retainedHit / 1_000_000) * 1.5;
  const recvValue = recvdPlayers.reduce((s, p) => s + valueOfPlayer(p), 0) + recvdPicks.reduce((s, p) => s + pickValue(p.round), 0);
  // what you think you're getting: your scouts' estimate for players you haven't fully scouted (the other GM decides on the true values)
  const recvShown = recvdPlayers.reduce((s, p) => { const k = see(p); return s + (k.known.level >= 3 ? valueOfPlayer(p) : playerTradeValue(k.report.ovr, p.age ?? 27, k.report.pot)); }, 0) + recvdPicks.reduce((s, p) => s + pickValue(p.round), 0);
  const estimated = recvdPlayers.some((p) => see(p).known.level < 3);

  const verdict = evaluateTrade({
    youReceive: recvdPlayers, youSend: sentForCap,
    youReceiveValue: recvValue, youSendValue: sendValue,
    yourCapBefore: capUsedFor(you, [...yourPlayers, ...partnerPlayers], assignments, you, deadCap),
    partnerCapBefore: capUsedFor(partner, [...yourPlayers, ...partnerPlayers], assignments, you, deadCap),
    cap: SALARY_CAP,
  });

  const nothingSelected = sentPlayers.length + recvdPlayers.length + sentPicks.length + recvdPicks.length === 0;

  const propose = () => {
    if (tradingLocked) { setResponse({ ok: false, text: "The trade deadline has passed. The window reopens in the offseason." }); return; }
    if (!verdict.yourCapLegal) { setResponse({ ok: false, text: "This would put your team over the salary cap." }); return; }
    if (verdict.accept) {
      executeTrade({ you, partner, sendPlayers: [...sendP], recvPlayers: [...recvP], sendPicks: [...sendPk], recvPicks: [...recvPk], ...(retained ? { retain: retained } : {}) });
      setResponse({ ok: true, text: `Trade done. The ${teamByTri(partner)!.short} accepted.` });
      resetSel();
    } else {
      setResponse({ ok: false, text: `The ${teamByTri(partner)!.short} GM declined: “${verdict.reason}”` });
    }
  };

  // --- asset lists ---
  const col = (title: React.ReactNode, tools: React.ReactNode, players: LeaguePlayer[], picks: typeof ALL_PICKS, pset: Set<number>, pkset: Set<string>, tog: (id: number) => void, togPk: (id: string) => void) => (
    <section className="sheet">
      <div className="sheet-head"><h2>{title}</h2><div className="tools">{tools}</div></div>
      <div className="tbl-wrap" style={{ maxHeight: 420, overflowY: "auto" }}>
        <table className="tbl compact">
          <thead><tr><th style={{ width: 28 }} /><th className="l">Player</th><th className="l">Pos</th><th>OVR</th><th>Cap hit</th><th title="Trade value">Value</th></tr></thead>
          <tbody>
            {players.map((p) => {
              const on = pset.has(p.id);
              return (
                <tr key={p.id} className={on ? "mine" : undefined} onClick={() => tog(p.id)} style={{ cursor: "pointer" }}>
                  <td className="c"><input type="checkbox" readOnly checked={on} aria-label={`Include ${p.name}`} /></td>
                  <td className="l"><PlayerLink id={p.id} name={p.name} /></td>
                  <td className="l dim">{p.pos}</td>
                  {(() => { const { known, report: r } = see(p); const sure = known.level >= 3; return <>
                    <td className="strong">{known.ovrExact ? p.overall : <span className="range" title="Your scouts' range">{rangeText(r.ovrLo, r.ovrHi)}</span>}</td>
                    <td className="dim">{p.contract ? formatCap(p.contract.capHit) : ""}</td>
                    <td title={sure ? undefined : "Your scouts' estimate: scout him for a full report"}>{sure ? valueOfPlayer(p).toFixed(0) : <span className="range">~{playerTradeValue(r.ovr, p.age ?? 27, r.pot).toFixed(0)}</span>}</td>
                  </>; })()}
                </tr>
              );
            })}
            <tr className="group"><td colSpan={6}>{pickYear} draft picks</td></tr>
            {picks.map((p) => {
              const on = pkset.has(p.id);
              return (
                <tr key={p.id} className={on ? "mine" : undefined} onClick={() => togPk(p.id)} style={{ cursor: "pointer" }}>
                  <td className="c"><input type="checkbox" readOnly checked={on} aria-label={`Include round ${p.round} pick`} /></td>
                  <td className="l" colSpan={4}>Round {p.round}{p.originalTeam !== (pset === sendP ? you : partner) ? <span className="faint"> (from {p.originalTeam})</span> : null}</td>
                  <td>{pickValue(p.round).toFixed(0)}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </section>
  );

  const balance = sendValue - recvShown; // >0 you overpay (as far as you know)
  const sendCap = sentForCap.reduce((s, p) => s + (p.contract?.capHit ?? 0), 0);
  const recvCap = recvdPlayers.reduce((s, p) => s + (p.contract?.capHit ?? 0), 0);

  return (
    <>
      <PageHead title="Trades" sub="Pick what each side gives. The other GM accepts only if the value works for them and the deal fits their cap." />
      {tradingLocked && <div className="callout warn" style={{ marginBottom: "var(--sp-4)" }}>The trade deadline has passed. The window reopens in the offseason.</div>}
      <OffersPanel />
      {!tradingLocked && <TradeBlock />}
      {!offseasonWire && <WaiverWire />}

      <div className="cols cols-2" style={{ marginBottom: "var(--sp-4)" }}>
        {col(<TeamTag tri={you} label={`${teamByTri(you)!.short} give`} />, null, yourPlayers, yourPicks, sendP, sendPk, (id) => sel(sendP, id, setSendP), (id) => sel(sendPk, id, setSendPk))}
        {col(<span className="row" style={{ gap: 6 }}><TeamLink tri={partner} label={teamByTri(partner)!.short} /> give</span>,
          <select className="field" aria-label="Trade partner" value={partner} onChange={(e) => { setPartnerSel(e.target.value); resetSel(); }}>
            {TEAMS.filter((t) => t.tri !== you).map((t) => <option key={t.tri} value={t.tri}>{t.name}</option>)}
          </select>,
          partnerPlayers, partnerPicks, recvP, recvPk, (id) => sel(recvP, id, setRecvP), (id) => sel(recvPk, id, setRecvPk))}
      </div>

      <section className={`sheet sheet-pad ${nothingSelected ? "" : "dock"}`}>
        <div className="stats" style={{ marginBottom: "var(--sp-3)" }}>
          <div className="stat"><div className="v">{sendValue.toFixed(0)}</div><div className="k">value you give, {formatCap(sendCap)} in salary</div></div>
          <div className="stat"><div className="v">{estimated ? "~" : ""}{recvShown.toFixed(0)}</div><div className="k">value you get{estimated ? " (your scouts' estimate)" : ""}, {formatCap(recvCap)} in salary</div></div>
          <div className="stat">
            <div className={`v ${Math.abs(balance) < 4 ? "good-t" : balance > 0 ? "warn-t" : "accent-t"}`}>{Math.abs(balance) < 4 ? "Even" : balance > 0 ? `−${balance.toFixed(0)}` : `+${(-balance).toFixed(0)}`}</div>
            <div className="k">{Math.abs(balance) < 4 ? "a fair deal" : balance > 0 ? "you overpay" : "in your favor"}</div>
          </div>
        </div>
        <p className={`small ${verdict.yourCapLegal ? "muted" : "bad-t"}`} style={{ marginBottom: "var(--sp-3)" }}>
          After the trade you'd carry {formatCap(verdict.yourCapAfter)} of a {formatCap(SALARY_CAP)} cap{verdict.yourCapLegal ? "" : ", which is over the limit"}. The {teamByTri(partner)!.short} would carry {formatCap(verdict.partnerCapAfter)}.
        </p>
        {sentPlayers.some((p) => (p.contract?.capHit ?? 0) > 1_000_000) && (
          <div className="row-wrap small" style={{ marginBottom: "var(--sp-3)" }}>
            <span className="muted">Retain salary:</span>
            <select className="field" aria-label="Player to retain salary on" value={retained?.id ?? ""} disabled={retainSlots <= 0 && !retained}
              onChange={(e) => { const id = Number(e.target.value); setRetain(id ? { id, pct: retained?.pct ?? 0.5 } : null); setResponse(null); }}>
              <option value="">None</option>
              {sentPlayers.filter((p) => (p.contract?.capHit ?? 0) > 1_000_000).map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
            </select>
            {retained && <select className="field" aria-label="Share retained" value={retained.pct} onChange={(e) => { setRetain({ ...retained, pct: Number(e.target.value) }); setResponse(null); }}>
              <option value={0.25}>25%</option><option value={0.5}>50%</option>
            </select>}
            <span className="faint">{retained ? `You'd carry ${formatCap(retainedHit)} a season for the rest of his deal.` : retainSlots <= 0 ? "You're already retaining on three contracts, the most allowed." : `Up to 50% of his cap hit, for the rest of his contract; ${retainSlots} of 3 retention slots open.`}</span>
          </div>
        )}
        <div className="row-wrap">
          <button className="btn btn-primary" disabled={nothingSelected || tradingLocked} onClick={propose}>Propose trade</button>
          {!nothingSelected && <button className="btn btn-quiet" onClick={resetSel}>Clear</button>}
          {response && <span className={response.ok ? "good-t" : "warn-t"} style={{ fontWeight: 500 }}>{response.text}</span>}
        </div>
      </section>
    </>
  );
}
