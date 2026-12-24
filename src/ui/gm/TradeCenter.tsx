import { Fragment, useEffect, useMemo, useRef, useState } from "react";
import { publicRequests } from "../roomOffice.ts";
import { PUBLIC_DISCOUNT } from "../../engine/locker.ts";
import { useGm, usePlayerPool, capUsedFor, capAfterTrade, tradablePicks, currentCap, retainedCount } from "../store.ts";
import { TEAMS, rosterOf, teamByTri } from "../league.ts";
import { formatCap } from "../../engine/contracts.ts";
import { worthOfPick, valueOfPlayer, evaluateTrade, playerTradeValue, firstInstead, type DraftPickAsset } from "../../engine/trades.ts";
import type { LeaguePlayer } from "../../engine/roster.ts";
import OffersPanel from "./OffersPanel.tsx";
import { pickSlots, recordsNow, slotText } from "../pickOutlook.ts";
import { protectedText } from "./Deal.tsx";
import OldDeals from "./OldDeals.tsx";
import TradeBlock from "./TradeBlock.tsx";
import WaiverWire from "./WaiverWire.tsx";
import { PageHead, TeamTag } from "../kit.tsx";
import { useNav } from "../nav.ts";
import { showOnPage } from "../showOnPage.ts";
import Confirm from "../Confirm.tsx";
import TeamLink from "../TeamLink.tsx";
import PlayerLink from "../PlayerLink.tsx";
import { knower, rangeText } from "../scoutingOffice.ts";
import { marketNow, tradeTerms, PLAN_WORDS } from "../tradeOffice.ts";
import { marketValue, pickMarket, retentionCost, findBroker, contractBurden, packageWorth, BROKER_SHARE } from "../../engine/tradeMarket.ts";
import { peekSeason } from "../season/seasonSession.ts";
import { tradeTolerance } from "../../engine/difficulty.ts";


export default function TradeCenter() {
  const teamTri = useGm((s) => s.teamTri);
  const offseasonWire = useGm((s) => !!s.draft || !!s.fa); // the waiver wire runs in season only
  const pool = usePlayerPool();
  const pickOwners = useGm((s) => s.pickOwners);
  const executeTrade = useGm((s) => s.executeTrade);
  const deadCap = useGm((s) => s.deadCap);
  const assignments = useGm((s) => s.assignments);
  const tradeLevel = useGm((s) => s.difficulty?.trades ?? "normal");
  const tradingLocked = useGm((s) => s.tradeDeadline.passed);
  const SALARY_CAP = useGm((s) => currentCap(s));
  const draft = useGm((s) => s.draft), seasonYear = useGm((s) => s.seasonYear);
  const records = recordsNow(useGm.getState(), peekSeason());
  const slots = pickSlots(useGm.getState(), records); // (the same map until something changes)
  const pickWorth = worthOfPick;
  const ALL_PICKS = useMemo(() => tradablePicks(useGm.getState(), records), [slots, draft, seasonYear]); // eslint-disable-line react-hooks/exhaustive-deps

  const start = useNav((s) => s.tradeStart);
  const [partnerSel, setPartnerSel] = useState(start?.partner ?? "");
  const builder = useRef<HTMLDivElement>(null);
  const [giveaway, setGiveaway] = useState(false); // asking first: you'd get nothing back
  const [sendP, setSendP] = useState<Set<number>>(new Set());
  const [recvP, setRecvP] = useState<Set<number>>(new Set());
  const [sendPk, setSendPk] = useState<Set<string>>(new Set());
  const [recvPk, setRecvPk] = useState<Set<string>>(new Set());
  const [response, setResponse] = useState<{ ok: boolean; text: string } | null>(null);
  const [guard, setGuard] = useState<Record<string, number>>({}); // protection this deal puts on a first: 10 is top-10 protected
  const [openDeal, setOpenDeal] = useState(false); // the trade bar's details
  const [retain, setRetain] = useState<{ id: number; pct: number } | null>(null); // salary you keep on a player you send
  const [theirRetain, setTheirRetain] = useState<{ id: number; pct: number } | null>(null); // salary they keep on a player you get
  const [brokerOn, setBrokerOn] = useState<number | null>(null); // a third club takes a quarter of this player's salary
  const market = useMemo(() => marketNow(useGm.getState(), peekSeason()), [pool, deadCap, pickOwners]); // eslint-disable-line react-hooks/exhaustive-deps

  // arriving from "Propose a trade", "Trade talks" or "Shop him": that club and player picked, with the builder in view
  useEffect(() => {
    if (!start || !teamTri) return;
    useNav.setState({ tradeStart: null });
    const gm = useGm.getState();
    const him = start.send != null ? rosterOf(teamTri, pool).find((p) => p.id === start.send) : undefined;
    const club = start.partner ?? (him ? bestClubFor(him, teamTri, gm) : undefined);
    if (club) setPartnerSel(club);
    resetSel();
    if (him) setSendP(new Set([him.id]));
    if (start.get != null && rosterOf(start.partner ?? "", pool).some((p) => p.id === start.get)) setRecvP(new Set([start.get]));
    requestAnimationFrame(() => {
      showOnPage(builder.current);
      // each list scrolls on its own: his row too
      builder.current?.querySelectorAll<HTMLElement>("tr.picked").forEach((tr) => { const box = tr.closest<HTMLElement>(".tbl-wrap"); if (box) box.scrollTop = tr.offsetTop - box.clientHeight / 2; });
    });
  }, [start]); // eslint-disable-line react-hooks/exhaustive-deps

  if (!teamTri) {
    return <><PageHead title="Trades" /><section className="sheet"><div className="empty">Pick your franchise under Roster & Lines to start making trades.</div></section></>;
  }

  const you = teamTri;
  const partner = partnerSel && partnerSel !== you ? partnerSel : (TEAMS.find((t) => t.tri !== you)!.tri);

  const pickOwner = (id: string, orig: string) => pickOwners[id] ?? orig;
  const picksOf = (tri: string) => ALL_PICKS.filter((p) => pickOwner(p.id, p.originalTeam) === tri).sort((a, b) => a.year - b.year || a.round - b.round);

  const yourPlayers = rosterOf(you, pool).sort((a, b) => b.overall - a.overall);
  const partnerPlayers = rosterOf(partner, pool).sort((a, b) => b.overall - a.overall);
  const yourPicks = picksOf(you);
  const partnerPicks = picksOf(partner);

  const sel = <T,>(set: Set<T>, v: T, setter: (s: Set<T>) => void) => {
    const n = new Set(set); n.has(v) ? n.delete(v) : n.add(v); setter(n); setResponse(null);
  };
  function resetSel() { setSendP(new Set()); setRecvP(new Set()); setSendPk(new Set()); setRecvPk(new Set()); setResponse(null); setRetain(null); setTheirRetain(null); setBrokerOn(null); setGuard({}); }
  const retainSlots = 3 - retainedCount(deadCap[you]);

  const sentPlayers = yourPlayers.filter((p) => sendP.has(p.id));
  const recvdPlayers = partnerPlayers.filter((p) => recvP.has(p.id));
  // a club can protect its own first, as long as it has a later one to give instead (and the lottery hasn't settled it)
  const ownersAfter: Record<string, string> = { ...pickOwners };
  for (const id of sendPk) ownersAfter[id] = partner;
  for (const id of recvPk) ownersAfter[id] = you;
  const canProtect = (p: DraftPickAsset, giver: string) => (p.round === 1 && p.originalTeam === giver && !(draft && draft.year === p.year && (draft.lotteryRevealed || !draft.lottery)) ? firstInstead(ownersAfter, giver, p.year) : null);
  const withTop = (p: DraftPickAsset, giver: string) => (guard[p.id] && canProtect(p, giver) ? { ...p, top: guard[p.id] } : p);
  const sentPicks = yourPicks.filter((p) => sendPk.has(p.id)).map((p) => withTop(p, you));
  const recvdPicks = partnerPicks.filter((p) => recvPk.has(p.id)).map((p) => withTop(p, partner));
  const protect = Object.fromEntries([...sentPicks, ...recvdPicks].flatMap((p) => (p.top && guard[p.id] ? [[p.id, p.top]] : [])));

  // retained salary: the player goes out cheaper (worth more to them), and you carry the rest
  const retained = retain && sendP.has(retain.id) ? retain : null;
  const retainedHit = retained ? Math.round(((sentPlayers.find((p) => p.id === retained.id)?.contract?.capHit ?? 0) * retained.pct) / 2_500) * 2_500 : 0;
  const sentForCap = sentPlayers.map((p) => (retained && p.id === retained.id && p.contract ? { ...p, contract: { ...p.contract, capHit: p.contract.capHit - retainedHit } } : p));
  const publicReq = publicRequests(useGm.getState()); // everyone knows you have to move them
  // salary they keep on a player you get, and a third club taking a quarter of it for a pick
  const partnerSlots = 3 - retainedCount(deadCap[partner]);
  const theirs = theirRetain && recvP.has(theirRetain.id) ? theirRetain : null;
  const hitOf = (id: number) => recvdPlayers.find((p) => p.id === id)?.contract?.capHit ?? 0;
  const yearsOf = (id: number) => recvdPlayers.find((p) => p.id === id)?.contract?.yearsRemaining ?? 1;
  const theirKept = theirs ? Math.round((hitOf(theirs.id) * theirs.pct) / 2_500) * 2_500 : 0;
  const brokerId = brokerOn != null && recvP.has(brokerOn) ? brokerOn : null;
  const broker = brokerId != null ? findBroker(market.brokers, hitOf(brokerId), yearsOf(brokerId), [you, partner]) : null;
  const brokerPick = broker ? [...yourPicks].filter((pk) => !sendPk.has(pk.id) && pickWorth(pk) >= broker.price).sort((a, b) => pickWorth(a) - pickWorth(b))[0] ?? null : null;
  const brokerKept = broker && brokerPick ? broker.kept : 0;
  const recvForCap = recvdPlayers.map((p) => {
    const off = (theirs && p.id === theirs.id ? theirKept : 0) + (brokerId === p.id ? brokerKept : 0);
    return off && p.contract ? { ...p, contract: { ...p.contract, capHit: p.contract.capHit - off } } : p;
  });
  // contracts count: what a player is still owed beyond his worth, to the end of his deal (the part of this season he'll miss hurt is dead money)
  const gmNow = useGm.getState();
  const tt = tradeTerms(gmNow, peekSeason(), market, offseasonWire);
  const termYear = tt.year;
  const missOf = tt.miss;
  const terms = (p: LeaguePlayer) => ({ year: termYear, miss: missOf(p) });
  // no-move and no-trade clauses: each player with one has to agree to where he's going
  const clauseIssue = [...sentPlayers.map((p) => tt.block(p, partner)), ...recvdPlayers.map((p) => tt.block(p, you))].find(Boolean) ?? null;
  // the other club's view: its plan, and the deadline market (contenders pay for help now, more as the deadline nears)
  const plan = market.plans.get(partner) ?? "bubble";
  const yearsSent = (id: number) => sentPlayers.find((p) => p.id === id)?.contract?.yearsRemaining ?? 1;
  // several players for fewer: the extra ones are worth less to them (packageWorth)
  const theyGet = packageWorth(sentPlayers.map((p) => marketValue(plan, p, market.demand, "in") * (publicReq.has(p.id) ? PUBLIC_DISCOUNT : 1) + contractBurden(p, termYear, missOf(p))), recvdPlayers.length) + sentPicks.reduce((s, p) => s + pickMarket(plan, p.round, market.demand, p.slot, p.away, p.top), 0) + (retained ? retentionCost(retainedHit, yearsSent(retained.id)) : 0);
  const theyGive = recvdPlayers.reduce((s, p) => s + marketValue(plan, p, market.demand, "out", terms(p)), 0) + recvdPicks.reduce((s, p) => s + pickMarket(plan, p.round, market.demand, p.slot, p.away, p.top), 0) + (theirs ? retentionCost(theirKept, yearsOf(theirs.id)) : 0);
  const see = knower(useGm.getState(), [...yourPlayers, ...partnerPlayers]);
  const sendValue = sentPlayers.reduce((s, p) => s + valueOfPlayer(p) * (publicReq.has(p.id) ? PUBLIC_DISCOUNT : 1) + contractBurden(p, termYear, missOf(p)), 0) + sentPicks.reduce((s, p) => s + pickWorth(p), 0) + (retainedHit / 1_000_000) * 1.5;
  // what you think you're getting: your scouts' estimate for players you haven't fully scouted (the other GM decides on the true values)
  const recvShown = recvdPlayers.reduce((s, p) => { const k = see(p); return s + (k.known.level >= 3 ? valueOfPlayer(p) : playerTradeValue(k.report.ovr, p.age ?? 27, k.report.pot)) + contractBurden(p, termYear, missOf(p)); }, 0) + recvdPicks.reduce((s, p) => s + pickWorth(p), 0);
  const estimated = recvdPlayers.some((p) => see(p).known.level < 3);

  const verdict = evaluateTrade({
    youReceive: recvForCap, youSend: sentForCap,
    youReceiveValue: theyGive, youSendValue: theyGet,
    yourCapBefore: capUsedFor(you, [...yourPlayers, ...partnerPlayers], assignments, you, deadCap),
    partnerCapBefore: capUsedFor(partner, [...yourPlayers, ...partnerPlayers], assignments, you, deadCap),
    cap: SALARY_CAP,
    tolerance: tradeTolerance(tradeLevel, theyGive, { forNothing: !sentPlayers.length && !sentPicks.length, onlyPicks: !recvdPlayers.length && !!recvdPicks.length }),
    capAfter: capAfterTrade([...yourPlayers, ...partnerPlayers], you, partner, sentForCap, recvForCap, assignments, deadCap, { you: retainedHit, partner: theirKept }),
  });

  const nothingSelected = sentPlayers.length + recvdPlayers.length + sentPicks.length + recvdPicks.length === 0;

  const propose = (sure = false) => {
    setGiveaway(false);
    if (tradingLocked) { setResponse({ ok: false, text: "The trade deadline has passed. The window reopens in the offseason." }); return; }
    if (!verdict.yourCapLegal) { setResponse({ ok: false, text: "This would put your team over the salary cap." }); return; }
    if (clauseIssue) { setResponse({ ok: false, text: clauseIssue }); return; }
    if (verdict.accept && !sure && !recvdPlayers.length && !recvdPicks.length) { setGiveaway(true); return; }
    if (verdict.accept) {
      const names = (ps: LeaguePlayer[], pks: typeof sentPicks) => [...ps.map((p) => p.name), ...pks.map((p) => `a ${p.top ? `${protectedText(p.top)} ` : ""}${p.year} round-${p.round} pick`)].join(", ") || "nothing";
      const summary = `Trade done. The ${teamByTri(partner)!.short} accepted: you get ${names(recvdPlayers, recvdPicks)} for ${names(sentPlayers, sentPicks)}. You now carry ${formatCap(verdict.yourCapAfter)} of a ${formatCap(SALARY_CAP)} cap`;
      executeTrade({ you, partner, sendPlayers: [...sendP], recvPlayers: [...recvP], sendPicks: [...sendPk], recvPicks: [...recvPk], protect, ...(retained ? { retain: retained } : {}),
        ...(theirs ? { theirRetain: theirs } : {}), ...(broker && brokerPick && brokerId != null ? { broker: { tri: broker.tri, id: brokerId, kept: broker.kept, pickId: brokerPick.id } } : {}) });
      resetSel(); // (clears the message too, so it goes after)
      setResponse({ ok: true, text: `${summary}${broker && brokerPick ? `; the ${teamByTri(broker.tri)!.short} took a quarter of the salary for your pick (a three-way deal)` : ""}.` });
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
          <thead><tr><th style={{ width: 28 }} /><th className="l">Player</th><th className="l">Pos</th><th>OVR</th><th>Cap hit</th><th className="l" title="NMC: no-move clause. NTC: no-trade clause. Either way he has to agree to where he goes.">Clause</th><th title="Trade value">Value</th></tr></thead>
          <tbody>
            {players.map((p) => {
              const on = pset.has(p.id);
              return (
                <tr key={p.id} className={on ? "picked" : undefined} onClick={() => tog(p.id)} style={{ cursor: "pointer" }}>
                  <td className="c"><input type="checkbox" readOnly checked={on} aria-label={`Include ${p.name}`} /></td>
                  <td className="l"><PlayerLink id={p.id} name={p.name} />{missOf(p) > 0 && <span className="bad-t xs" title={`Injured: out for about ${Math.round(missOf(p) * 100)}% of what's left of the season. The time he misses is priced into his value.`}> injured</span>}</td>
                  <td className="l dim">{p.pos}</td>
                  {(() => { const { known, report: r } = see(p); const sure = known.level >= 3; return <>
                    <td className="strong">{known.ovrExact ? p.overall : <span className="range" title="Your scouts' range">{rangeText(r.ovrLo, r.ovrHi)}</span>}</td>
                    <td className="dim">{p.contract ? formatCap(p.contract.capHit) : ""}</td>
                    <td className="l dim">{p.contract && p.contract.clause !== "none" ? p.contract.clause : ""}</td>
                    {(() => { const burden = contractBurden(p, termYear, missOf(p)); const tip = [sure ? null : "Your scouts' estimate: scout him for a full report.", burden < 0 ? `Includes ${burden.toFixed(0)} for his contract: he's paid more than he's likely worth over the rest of it.` : null, p.contract && p.contract.clause !== "none" ? `${p.contract.clause === "NMC" ? "No-move" : "No-trade"} clause: he has to agree to where he goes.` : null].filter(Boolean).join(" ") || undefined;
                      return <td title={tip} className={burden <= -5 ? "warn-t" : undefined}>{sure ? (valueOfPlayer(p) + burden).toFixed(0) : <span className="range">~{(playerTradeValue(r.ovr, p.age ?? 27, r.pot) + burden).toFixed(0)}</span>}</td>; })()}
                  </>; })()}
                </tr>
              );
            })}
            {picks.map((p, i) => {
              const on = pkset.has(p.id);
              return (<Fragment key={p.id}>
                {p.year !== picks[i - 1]?.year && <tr className="group"><td colSpan={7}>{p.year} draft picks</td></tr>}
                <tr className={on ? "picked" : undefined} onClick={() => togPk(p.id)} style={{ cursor: "pointer" }}>
                  <td className="c"><input type="checkbox" readOnly checked={on} aria-label={`Include ${p.year} round ${p.round} pick`} /></td>
                  <td className="l" colSpan={5}>Round {p.round}{p.round === 1 && !p.away && <span className="faint">, {slotText(useGm.getState(), peekSeason(), p.originalTeam)}</span>}{p.originalTeam !== (pset === sendP ? you : partner) ? <span className="faint"> (from {p.originalTeam}{p.top ? `, ${protectedText(p.top)}` : ""})</span> : null}</td>
                  <td title={p.away ? "A later pick is worth a little less for the wait, and nobody knows where it will fall" : undefined}>{pickWorth(withTop(p, pset === sendP ? you : partner)).toFixed(0)}</td>
                </tr>
              </Fragment>);
            })}
          </tbody>
        </table>
      </div>
    </section>
  );

  const balance = sendValue - recvShown; // >0 you overpay (as far as you know)
  const sendCap = sentForCap.reduce((s, p) => s + (p.contract?.capHit ?? 0), 0);
  const recvCap = recvForCap.reduce((s, p) => s + (p.contract?.capHit ?? 0), 0);

  return (
    <>
      <PageHead title="Trades" sub="Pick what each side gives. The other GM accepts only if the value works for them and the deal fits their cap." />
      {tradingLocked && <div className="callout warn" style={{ marginBottom: "var(--sp-4)" }}>The trade deadline has passed. The window reopens in the offseason.</div>}
      <OffersPanel />

      <div ref={builder} className="cols cols-2" style={{ marginBottom: "var(--sp-4)" }}>
        {col(<TeamTag tri={you} label={`${teamByTri(you)!.short} give`} />, null, yourPlayers, yourPicks, sendP, sendPk, (id) => sel(sendP, id, setSendP), (id) => sel(sendPk, id, setSendPk))}
        {col(<span className="row" style={{ gap: 6 }}><TeamLink tri={partner} label={teamByTri(partner)!.short} /> give</span>,
          <select className="field" aria-label="Trade partner" value={partner} onChange={(e) => { setPartnerSel(e.target.value); resetSel(); }}>
            {TEAMS.filter((t) => t.tri !== you).map((t) => <option key={t.tri} value={t.tri}>{t.name}</option>)}
          </select>,
          partnerPlayers, partnerPicks, recvP, recvPk, (id) => sel(recvP, id, setRecvP), (id) => sel(recvPk, id, setRecvPk))}
      </div>

      <section className={`sheet trade-bar ${nothingSelected ? "" : "dock"}`} aria-label="The deal" style={{ marginBottom: "var(--sp-4)" }}>
        {!nothingSelected && (
          <div className="trade-row">
            <button type="button" className="trade-sum" aria-expanded={openDeal} onClick={() => setOpenDeal(!openDeal)}>
              <span>Give {sendValue.toFixed(0)}, get {estimated ? "about " : ""}{recvShown.toFixed(0)}, <b className={Math.abs(balance) < 4 || balance < 0 ? "good-t" : "warn-t"}>{Math.abs(balance) < 4 ? "a fair deal" : balance > 0 ? `you overpay ${balance.toFixed(0)}` : `${(-balance).toFixed(0)} in your favour`}</b></span>
              <span className="trade-more">{openDeal ? "Hide details" : "Details"}</span>
            </button>
            <button className="btn btn-quiet" onClick={resetSel}>Clear</button>
            <button className="btn btn-primary" disabled={tradingLocked} onClick={() => propose()}>Propose trade</button>
          </div>
        )}
        {!nothingSelected && !openDeal && (response || !verdict.yourCapLegal || clauseIssue) && (
          <p className={`trade-say small ${response?.ok ? "good-t" : response || clauseIssue ? "warn-t" : "bad-t"}`} role="status">{response ? response.text : !verdict.yourCapLegal ? `You’d be over the cap, at ${formatCap(verdict.yourCapAfter)} of ${formatCap(SALARY_CAP)}.` : clauseIssue}</p>
        )}
        {(nothingSelected || openDeal) && <div className="sheet-pad trade-details">
        <div className="stats" style={{ marginBottom: "var(--sp-3)" }}>
          <div className="stat"><div className="v">{sendValue.toFixed(0)}</div><div className="k">value you give, {formatCap(sendCap)} in salary{sentPlayers.length > Math.max(1, recvdPlayers.length) && <span title="Quantity doesn’t buy quality: past as many players as they send back, each extra one is a roster spot they have to clear, so it counts for less with them.">. Extra players count for less with them</span>}</div></div>
          <div className="stat"><div className="v">{estimated ? "~" : ""}{recvShown.toFixed(0)}</div><div className="k">value you get{estimated ? " (your scouts' estimate)" : ""}, {formatCap(recvCap)} in salary</div></div>
          <div className="stat">
            <div className={`v ${Math.abs(balance) < 4 ? "good-t" : balance > 0 ? "warn-t" : "good-t"}`}>{Math.abs(balance) < 4 ? "Even" : balance > 0 ? `−${balance.toFixed(0)}` : `+${(-balance).toFixed(0)}`}</div>
            <div className="k">Balance: {Math.abs(balance) < 4 ? "a fair deal" : balance > 0 ? "you overpay" : "in your favour"}</div>
          </div>
        </div>
        <p className={`small ${verdict.yourCapLegal ? "muted" : "bad-t"}`} style={{ marginBottom: "var(--sp-3)" }}>
          After the trade you’d carry {formatCap(verdict.yourCapAfter)} of a {formatCap(SALARY_CAP)} cap{verdict.yourCapLegal ? "" : ", which is over the limit"}. The {teamByTri(partner)!.short} would carry {formatCap(verdict.partnerCapAfter)}.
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
            <span className="faint">{retained ? `You’d carry ${formatCap(retainedHit)} a season for the rest of his deal.` : retainSlots <= 0 ? "You’re already retaining on three contracts, the most allowed." : `Up to 50% of his cap hit, for the rest of his contract; ${retainSlots} of 3 retention slots open.`}</span>
          </div>
        )}
        {recvdPlayers.some((p) => (p.contract?.capHit ?? 0) > 1_000_000) && (
          <div className="row-wrap small" style={{ marginBottom: "var(--sp-3)" }}>
            <span className="muted">Ask them to retain:</span>
            <select className="field" aria-label="Player they retain salary on" value={theirs?.id ?? ""} disabled={partnerSlots <= 0 && !theirs}
              onChange={(e) => { const id = Number(e.target.value); setTheirRetain(id ? { id, pct: theirs?.pct ?? 0.5 } : null); setResponse(null); }}>
              <option value="">None</option>
              {recvdPlayers.filter((p) => (p.contract?.capHit ?? 0) > 1_000_000).map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
            </select>
            {theirs && <select className="field" aria-label="Share they retain" value={theirs.pct} onChange={(e) => { setTheirRetain({ ...theirs, pct: Number(e.target.value) }); setResponse(null); }}>
              <option value={0.25}>25%</option><option value={0.5}>50%</option>
            </select>}
            <span className="faint">{theirs ? `They’d carry ${formatCap(theirKept)} a season, and want more back for it.` : partnerSlots <= 0 ? `The ${teamByTri(partner)!.short} are already retaining on three contracts.` : "They keep up to half his cap hit for the rest of his deal, for a better return."}</span>
          </div>
        )}
        {recvdPlayers.some((p) => (p.contract?.capHit ?? 0) > 1_000_000) && (
          <div className="row-wrap small" style={{ marginBottom: "var(--sp-3)" }}>
            <span className="muted">A third club retains:</span>
            <select className="field" aria-label="Player a third club retains on" value={brokerId ?? ""} onChange={(e) => { const id = Number(e.target.value); setBrokerOn(id || null); setResponse(null); }}>
              <option value="">None</option>
              {recvdPlayers.filter((p) => (p.contract?.capHit ?? 0) > 1_000_000).map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
            </select>
            <span className="faint">{brokerId == null ? `Make it a three-way deal: a club with cap room takes ${Math.round(BROKER_SHARE * 100)}% of his salary, for a pick from you.`
              : !broker ? "No club has the cap room and a free retention slot for it."
                : !brokerPick ? `The ${teamByTri(broker.tri)!.short} would do it, but you’ve no pick left that covers it.`
                  : `The ${teamByTri(broker.tri)!.short} take ${formatCap(broker.kept)} a season for the rest of his deal, for your ${brokerPick.year} round-${brokerPick.round} pick.`}</span>
          </div>
        )}
        {[...sentPicks.map((p) => ({ p, giver: you })), ...recvdPicks.map((p) => ({ p, giver: partner }))].map(({ p, giver }) => {
          const instead = canProtect(p, giver), mine = giver === you, short = teamByTri(giver)!.short;
          if (p.round !== 1 || p.originalTeam !== giver) return null;
          return (
            <div key={p.id} className="row-wrap small" style={{ marginBottom: "var(--sp-3)" }}>
              <span className="muted">{mine ? "Protect your" : `Let the ${short} protect their`} {p.year} first:</span>
              <select className="field" aria-label={`Protection on the ${short}’ ${p.year} first`} value={instead ? guard[p.id] ?? 0 : 0} disabled={!instead}
                onChange={(e) => { setGuard({ ...guard, [p.id]: Number(e.target.value) }); setResponse(null); }}>
                <option value={0}>No protection</option><option value={3}>Top 3</option><option value={5}>Top 5</option><option value={10}>Top 10</option><option value={16}>Whole lottery (top 16)</option>
              </select>
              <span className="faint">{!instead ? (draft?.year === p.year ? "The draft order is set, so there’s nothing to protect." : `${mine ? "You have" : "They have"} no later first to give instead.`)
                : p.top ? `If it lands in the top ${p.top}, ${mine ? "you keep it and they get your" : "they keep it and you get their"} ${instead.split("-")[1]} first instead.`
                  : mine ? "Keep it if it lands high, and give a later first instead. It’s worth less to them." : "They’d ask for less, but keep it if it lands high and give you a later one."}</span>
            </div>
          );
        })}
        <p className="small muted" style={{ marginBottom: "var(--sp-3)" }}>
          The {teamByTri(partner)!.short} are {PLAN_WORDS[plan]}{plan === "contender" ? ": they pay for players who help now and spend picks freely" : plan === "rebuilding" ? ": they want youth and picks, and don’t pay for veterans" : ""}.
          {market.daysLeft != null && market.demand > 0 ? ` The deadline is ${market.daysLeft === 0 ? "today" : `${market.daysLeft} day${market.daysLeft === 1 ? "" : "s"} away`}, and the market’s ${market.demand >= 0.7 ? "red hot" : market.demand >= 0.35 ? "heating up" : "warming"}: contenders pay a premium for help now.` : ""}
          {" "}In their eyes you give {theyGet.toFixed(0)} and they give {theyGive.toFixed(0)}.
        </p>
        {clauseIssue && <p className="small warn-t" style={{ marginBottom: "var(--sp-3)" }}>{clauseIssue}{/clause/.test(clauseIssue) ? " Players with a clause go only to the clubs on their list, mostly contenders." : ""}</p>}
        <div className="row-wrap">
          {nothingSelected && <button className="btn btn-primary" disabled>Propose trade</button>}
          {response && <span className={response.ok ? "good-t" : "warn-t"} style={{ fontWeight: 500 }}>{response.text}</span>}
        </div>
        </div>}
      </section>

      {!tradingLocked && <TradeBlock />}
      <OldDeals />
      {!offseasonWire && <WaiverWire />}
      {giveaway && (
        <Confirm title="Give them away for nothing?" yes="Trade for nothing" danger onYes={() => propose(true)} onNo={() => setGiveaway(false)}>
          <p>You’d send the {teamByTri(partner)!.short} {[...sentPlayers.map((p) => p.name), ...sentPicks.map((p) => `your ${p.year} round-${p.round} pick`)].join(", ")} and get no players or picks back. A trade can’t be undone.</p>
        </Confirm>
      )}
    </>
  );
}

/** The club to start with when you shop a player: the one that values him most, of those he'd go to. */
function bestClubFor(p: LeaguePlayer, you: string, gm: ReturnType<typeof useGm.getState>): string | undefined {
  const season = peekSeason(), market = marketNow(gm, season), terms = tradeTerms(gm, season, market), wants = gm.holdouts?.[p.id]?.approved ?? [];
  const worth = (tri: string) => marketValue(market.plans.get(tri) ?? "bubble", p, market.demand, "in") + (wants.includes(tri) ? 1000 : 0);
  return TEAMS.map((t) => t.tri).filter((t) => t !== you && !terms.block(p, t)).sort((a, b) => worth(b) - worth(a))[0];
}
