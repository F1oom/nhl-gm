import { signed } from "../format.ts";
import { useEffect, useRef, useState } from "react";
import { useGm, usePlayerPool, capUsedFor, withPrice, talkFor, askMultFor } from "../store.ts";
import Negotiation from "./Negotiation.tsx";
import { QualifyingOffers, RfaDecisions, OfferSheetMarket } from "./Restricted.tsx";
import Traits from "../Traits.tsx";
import { usePhone } from "../usePhone.ts";
import { peekSeason, myTeamMorale } from "../season/seasonSession.ts";
import { moralePriceMult, type Mood } from "../../engine/morale.ts";
import { allPlayers, rosterOf } from "../league.ts";
import { capForYear, formatCap } from "../../engine/contracts.ts";
import { faAsk, FA_TEAM, MAX_TERM_NEW, maxExtensionYears } from "../../engine/offseason/freeagency.ts";
import { awardPremium } from "../../engine/season/awards.ts";
import type { LeaguePlayer } from "../../engine/roster.ts";
import type { View } from "../../App.tsx";
import PlayerLink from "../PlayerLink.tsx";
import InSeasonMarket from "./InSeasonMarket.tsx";
import Confirm from "../Confirm.tsx";
import { MISSED, walkingFrom } from "../offseason.ts";
import { START_SEASON } from "../TopBar.tsx";
import { PageHead, Seg, Meter, SortTh, useSort, sortRows, seasonLabel } from "../kit.tsx";

const POS_ORDER: Record<string, number> = { C: 0, LW: 1, RW: 2, D: 3, G: 4 };
const POS_FILTERS = ["All", "C", "LW", "RW", "D", "G"] as const;
const MOOD_TONE: Record<Mood, string> = { Ecstatic: "good", Happy: "good", Content: "", Unhappy: "warn", Furious: "bad" };

export default function FreeAgency({ go }: { go?: (v: View) => void }) {
  const phone = usePhone(); // the name, the rating, the price and the button there: position and age go under the name
  const fa = useGm((s) => s.fa);
  const you = useGm((s) => s.teamTri);
  const pool = usePlayerPool();
  const gmState = useGm();
  const [talking, setTalking] = useState<{ id: number; kind: "resign" | "fa" } | null>(null);
  const releasePlayer = useGm((s) => s.releasePlayer);
  const openFreeAgency = useGm((s) => s.openFreeAgency);
  const startNextSeason = useGm((s) => s.startNextSeason);
  const deadCap = useGm((s) => s.deadCap);
  const assignments = useGm((s) => s.assignments);
  const SALARY_CAP = capForYear(fa?.year ?? 2026); // next season's cap applies to this market
  const [posFilter, setPosFilter] = useState<(typeof POS_FILTERS)[number]>("All");
  const [leaving, setLeaving] = useState(false); // asking about your unsigned players before the season starts
  const [marketTab, setMarketTab] = useState<"ufa" | "rfa">("ufa");
  const [mSort, toggleMSort] = useSort<"name" | "pos" | "age" | "ovr" | "pot" | "ask">({ key: "ovr", desc: true });

  // Run training-camp cuts once when the market opens (idempotent via fa.trimmed).
  useEffect(() => {
    if (fa && !fa.trimmed) openFreeAgency();
  }, [fa, openFreeAgency]);

  // the top bar's "Start the season" does what the button here does; if something's in the way, the top of the page says what
  const start = useRef<() => void>(() => {});
  useEffect(() => { const f = () => start.current(); window.addEventListener(START_SEASON, f); return () => window.removeEventListener(START_SEASON, f); }, []);

  if (!fa) return <InSeasonMarket />; // the season is on (or the market is closed)

  const everyone = allPlayers(pool);
  const roster = you ? rosterOf(you, pool) : [];
  const capUsed = you ? capUsedFor(you, everyone, assignments, you, deadCap) : 0;
  const space = SALARY_CAP - capUsed;
  const over = capUsed > SALARY_CAP;

  const expiring = fa.yourExpiring
    .map((id) => everyone.find((p) => p.id === id))
    .filter((p): p is NonNullable<typeof p> => !!p)
    .sort((a, b) => (POS_ORDER[a.pos] - POS_ORDER[b.pos]) || b.overall - a.overall);

  const market = sortRows(everyone
    .filter((p) => p.team === FA_TEAM && (posFilter === "All" || p.pos === posFilter))
    .sort((a, b) => b.overall - a.overall)
    .slice(0, 120), mSort, (p, k) => k === "name" ? p.name.split(" ").slice(1).join(" ") || p.name : k === "pos" ? POS_ORDER[p.pos] : k === "age" ? p.age ?? null
      : k === "ovr" ? p.overall : k === "pot" ? p.potential ?? p.overall : withPrice(faAsk(p, fa.year), awardPremium(gmState.history, p.id, fa.year).mult * (askMultFor(gmState, p, "fa") ?? 1)).capHit);

  const canAfford = (capHit: number) => capUsed + capHit <= SALARY_CAP;
  const finish = () => { startNextSeason(); go?.("season"); };
  const rfa = fa.rfa ?? {};
  const rfaOpen = Object.values(rfa).filter((r) => !r.done);
  const blocker = !fa.qoDone && rfaOpen.length ? "Submit your qualifying offers"
    : rfaOpen.some((r) => r.sheet) ? "Answer the offer sheet for your player"
    : rfaOpen.some((r) => r.filed) ? "Settle or hold your arbitration hearings"
    : over ? "Get under next season’s cap" : null;
  const walking = walkingFrom({ fa }, everyone);
  const unsigned = walking.length, missed = walking.filter((p) => p.overall >= MISSED);
  start.current = () => (blocker ? window.scrollTo(0, 0) : missed.length ? setLeaving(true) : finish());
  const onQo = expiring.filter((p) => rfa[p.id]?.qualified && !rfa[p.id].done).length;

  // Your own players' asks depend on their mood: discount if happy, premium if not, no deal if furious.
  const morale = myTeamMorale(peekSeason(), everyone);
  const resignAsk = (p: LeaguePlayer) => {
    const mo = morale?.get(p.id);
    if (gmState.demands?.[p.id]) return { mo, mult: null, ask: null }; // he said he'd test free agency (B-59)
    const mult = mo ? moralePriceMult(mo.score) : 1;
    return { mo, mult, ask: mult == null ? null : withPrice(faAsk(p, fa.year), mult * awardPremium(gmState.history, p.id, fa.year).mult * (askMultFor(gmState, p, "resign") ?? 1)) }; // (the price talks open at)
  };

  const playerCells = (p: LeaguePlayer) => phone ? <td className="strong">{p.overall}</td> : <>
    <td className="l dim">{p.pos}</td>
    <td>{p.age ?? "-"}</td>
    <td className="strong">{p.overall}</td>
    <td className={(p.potential ?? 0) > p.overall ? "good-t" : "dim"}>{p.potential ?? "-"}</td>
  </>;

  return (
    <>
      <PageHead
        title={`${fa.year} free agency`}
        sub="Teams are cut down to 30 contracts (23 NHL plus the minors). Re-sign your own players, then shop the open market."
        actions={<button className="btn btn-primary" disabled={!!blocker} onClick={() => start.current()} title={blocker ? `${blocker} before the season can start` : undefined}>Start the {seasonLabel(fa.year)} season</button>}
      />
      {leaving && (
        <Confirm title={missed.length === 1 ? `Start the season without ${missed[0].name}?` : `Start the season without these ${missed.length} players?`} yes="Start the season" no="Go back" onYes={finish} onNo={() => setLeaving(false)}>
          <p>{missed.length === 1 ? "He hasn’t signed a new deal, so he" : "They haven’t signed new deals, so they"}’ll leave for free agency and you get nothing for {missed.length === 1 ? "him" : "them"}.</p>
          <table className="tbl compact" style={{ marginTop: "var(--sp-3)" }}>
            <thead><tr><th className="l">Player</th><th className="l">Pos</th><th>Age</th><th>OVR</th></tr></thead>
            <tbody>{missed.map((p) => <tr key={p.id}><td className="l">{p.name}</td><td className="l dim">{p.pos}</td><td>{p.age}</td><td className="strong">{p.overall}</td></tr>)}</tbody>
          </table>
          {unsigned > missed.length && <p className="small muted" style={{ marginTop: "var(--sp-3)" }}>{unsigned - missed.length} other{unsigned - missed.length === 1 ? "" : "s"} rated under {MISSED} will leave too.</p>}
        </Confirm>
      )}
      {blocker && !over && <p className="small warn-t" style={{ marginTop: "calc(-1 * var(--sp-2))", marginBottom: "var(--sp-3)" }}>{blocker} before the season can start.</p>}
      {(unsigned > 0 || onQo > 0) && !blocker && (
        <p className="small muted" style={{ marginTop: "calc(-1 * var(--sp-2))", marginBottom: "var(--sp-3)" }}>
          When the season starts{onQo ? `, ${onQo} qualified RFA${onQo === 1 ? "" : "s"} you haven’t signed will sign ${onQo === 1 ? "his" : "their"} qualifying offer${onQo === 1 ? "" : "s"}` : ""}{onQo && unsigned ? " and" : ""}{unsigned ? ` ${unsigned} unsigned free agent${unsigned === 1 ? "" : "s"} will leave for the open market` : ""}.
        </p>
      )}

      {you && (
        <section className="sheet sheet-pad" style={{ marginBottom: "var(--sp-4)" }}>
          <div className="stats" style={{ marginBottom: "var(--sp-3)" }}>
            <div className="stat"><div className="v">{formatCap(capUsed)}</div><div className="k">of next season’s {formatCap(SALARY_CAP)} cap</div></div>
            <div className="stat"><div className={`v ${space >= 0 ? "" : "bad-t"}`}>{formatCap(Math.abs(space))}</div><div className="k">{space >= 0 ? "cap space" : "over the cap"}</div></div>
            <div className="stat"><div className="v">{roster.length}</div><div className="k">players under contract</div></div>
          </div>
          <Meter pct={(capUsed / SALARY_CAP) * 100} over={over} />
          {over && <p className="small bad-t" style={{ marginTop: "var(--sp-2)" }}>You can’t start the season over the cap. Let players walk, or trade or buy out salary.</p>}
        </section>
      )}

      <QualifyingOffers players={everyone} />
      <RfaDecisions players={everyone} />

      {talking && (
        <Negotiation key={`${talking.kind}-${talking.id}`} playerId={talking.id} kind={talking.kind}
          moodMult={talking.kind === "resign" ? (() => { const r = resignAsk(everyone.find((x) => x.id === talking.id)!); return r.mult; })() : 1}
          onClose={() => setTalking(null)} />
      )}

      <div className="cols cols-market">
        <section className="sheet">
          <div className="sheet-head"><h2>Your expiring contracts</h2><span className="note">{expiring.length}</span></div>
          {expiring.length === 0 ? <div className="empty">No expiring contracts. Your core is locked up.</div> : (
            <div className="tbl-wrap">
              <table className="tbl compact">
                <thead><tr><th className="l">Player</th>{!phone && <><th className="l">Pos</th><th>Age</th></>}<th>OVR</th>{!phone && <th>POT</th>}<th>Asking</th><th /></tr></thead>
                <tbody>
                  {expiring.map((p) => {
                    const { mo, mult, ask: rawAsk } = resignAsk(p);
                    const r = rfa[p.id];
                    const live = talkFor(gmState, p.id, "resign"); // once you're talking, show where his agent is now
                    const ask = rawAsk && live?.status === "open" ? { ...rawAsk, capHit: live.ask.aav, yearsTotal: live.ask.years } : rawAsk && r ? { ...rawAsk, capHit: Math.max(rawAsk.capHit, r.qo) } : rawAsk;
                    const ok = !!ask && canAfford(ask.capHit);
                    const rfaWait = !!r && !r.done && (!fa.qoDone || !!r.sheet);
                    return (
                      <tr key={p.id}>
                        <td className="l">
                          <PlayerLink id={p.id} name={p.name} />{phone && <span className="faint small"> {p.pos}, {p.age}</span>} <Traits p={p} />
                          <span className={`badge ${r ? "accent" : ""}`} style={{ marginLeft: 6 }} title={r ? `Restricted: qualifying offer ${formatCap(r.qo)}${r.arb ? ", arbitration eligible" : ""}` : "Unrestricted"}>{r ? "RFA" : "UFA"}</span>
                          {r?.filed && !r.done && <span className="badge warn" style={{ marginLeft: 4 }}>Arbitration</span>}
                          {r?.sheet && !r.done && <span className="badge warn" style={{ marginLeft: 4 }}>Offer sheet</span>}
                          {mo && MOOD_TONE[mo.mood] && <span className={`badge ${MOOD_TONE[mo.mood]}`} style={{ marginLeft: 6 }} title={mo.factors.map((f) => `${signed(f.delta)}  ${f.label}`).join("\n") || "No complaints"}>{mo.mood}</span>}
                        </td>
                        {playerCells(p)}
                        <td>{ask ? <>{formatCap(ask.capHit)} <span className="faint">for {ask.yearsTotal}</span></> : <span className="bad-t small">won’t negotiate</span>}</td>
                        <td>
                          <span className="row" style={{ justifyContent: "flex-end", gap: 4 }}>
                            {ask && <button className="btn btn-sm btn-primary" aria-pressed={talking?.id === p.id} disabled={rfaWait || (!ok && !talkFor(gmState, p.id, "resign"))} onClick={() => setTalking({ id: p.id, kind: "resign" })}
                              title={rfaWait ? (r?.sheet ? "Answer his offer sheet first" : "Submit your qualifying offers first") : !ok ? "Not enough cap space for his ask" : mult! < 1 ? "He’d give you a hometown discount" : mult! > 1 ? "He wants a premium to stay" : undefined}>Negotiate</button>}
                            {!(r?.sheet && !r.done) && <button className="btn btn-sm btn-quiet" onClick={() => releasePlayer(p.id)} title={r ? "Renounce his rights: he becomes an unrestricted free agent" : undefined}>Let go</button>}
                          </span>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </section>

        <section className="sheet">
          <div className="sheet-head">
            <h2>Open market</h2>
            <div className="tools">
              <Seg label="Market" value={marketTab} onChange={setMarketTab} options={[{ v: "ufa", label: "Unrestricted" }, { v: "rfa", label: "Offer sheets" }]} />
              <Seg label="Position" value={posFilter} onChange={setPosFilter} options={POS_FILTERS.map((f) => ({ v: f, label: f }))} />
            </div>
          </div>
          {marketTab === "rfa" ? <OfferSheetMarket players={everyone} posFilter={posFilter} /> : market.length === 0 ? <div className="empty">No free agents left at this position.</div> : (
            <div className="tbl-wrap" style={{ maxHeight: 620, overflowY: "auto" }}>
              <table className="tbl compact">
                <thead><tr>{([["name", "Player", "l", false], ["pos", "Pos", "l", false], ["age", "Age", "", false], ["ovr", "OVR", "", true], ["pot", "POT", "", true], ["ask", "Asking", "", true]] as ["name" | "pos" | "age" | "ovr" | "pot" | "ask", string, string, boolean][]).filter(([k]) => !phone || !["pos", "age", "pot"].includes(k)).map(([k, label, cls, firstDesc]) => <SortTh key={k} label={label} className={cls} active={mSort.key === k} desc={mSort.desc} onSort={() => toggleMSort(k, firstDesc)} />)}<th /></tr></thead>
                <tbody>
                  {market.map((p) => {
                    // the term a new club can offer (talks cap it the same way); once you're talking, his agent's live ask
                    const listed = withPrice(faAsk(p, fa.year, Math.min(MAX_TERM_NEW, maxExtensionYears(p.age ?? 27))), awardPremium(gmState.history, p.id, fa.year).mult * (askMultFor(gmState, p, "fa") ?? 1)); // the price talks open at
                    const live = talkFor(gmState, p.id, "fa");
                    const ask = live?.status === "open" ? { ...listed, capHit: live.ask.aav, yearsTotal: live.ask.years } : listed;
                    const afford = canAfford(ask.capHit * 0.85); // room to work a deal
                    const t = talkFor(gmState, p.id, "fa");
                    const closed = !!t && t.status !== "open";
                    return (
                      <tr key={p.id}>
                        <td className="l"><PlayerLink id={p.id} name={p.name} />{phone && <span className="faint small"> {p.pos}, {p.age}</span>} <Traits p={p} /></td>
                        {playerCells(p)}
                        <td>{formatCap(ask.capHit)} <span className="faint">for {ask.yearsTotal}</span></td>
                        <td>{closed ? <span className="small faint">Not talking</span>
                          : <button className="btn btn-sm" aria-pressed={talking?.id === p.id} disabled={!afford} onClick={() => setTalking({ id: p.id, kind: "fa" })} title={afford ? undefined : "Not enough cap space"}>{t ? "Talks open" : "Negotiate"}</button>}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </section>
      </div>
    </>
  );
}
