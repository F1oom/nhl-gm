/**
 * The negotiating table: his ask, your offer (salary and term), and his
 * replies. Used for re-signing your own players, extensions and free agents.
 */
import { useEffect, useRef, useState } from "react";
import { useGm, usePlayerPool, talkFor, nextSeasonRoom } from "../store.ts";
import { allPlayers, teamByTri } from "../league.ts";
import { offerValue, type TalkKind } from "../../engine/negotiation.ts";
import { formatCap } from "../../engine/contracts.ts";
import { traitsOf, has } from "../../engine/personality.ts";
import Traits from "../Traits.tsx";
import { awardPremium } from "../../engine/season/awards.ts";
import { agentFor, STYLE_LABEL, STYLE_TIP } from "../../engine/agents.ts";
import { showOnPage } from "../showOnPage.ts";

const KIND_TITLE: Record<TalkKind, string> = { resign: "Re-signing", extend: "Extension talks with", fa: "Free-agent talks with" };
const toM = (n: number) => Math.round(n / 5e4) * 0.05; // dollars -> $M, to the nearest 0.05

export default function Negotiation({ playerId, kind, moodMult, onClose }: {
  playerId: number; kind: TalkKind; moodMult: number | null; onClose: () => void;
}) {
  const startTalks = useGm((s) => s.startTalks);
  const talkOffer = useGm((s) => s.talkOffer);
  const talk = useGm((s) => talkFor(s, playerId, kind));
  const pool = usePlayerPool();
  const history = useGm((s) => s.history);
  const seasonYear = useGm((s) => s.seasonYear);
  const honours = awardPremium(history, playerId, talk?.year ?? seasonYear);
  const players = allPlayers(pool);
  const p = players.find((x) => x.id === playerId);
  const [aav, setAav] = useState<number | null>(null); // $M
  const [years, setYears] = useState<number | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const box = useRef<HTMLElement>(null);

  useEffect(() => { if (moodMult != null) setErr(startTalks(playerId, kind, moodMult)); }, [playerId, kind, moodMult, startTalks]);
  // the button that opens this can be a long way down the page
  const shown = moodMult == null || err != null || talk != null;
  useEffect(() => { if (shown) showOnPage(box.current); }, [shown]);
  // prefill: a bit under his ask, then halfway between your last offer and his counter
  useEffect(() => {
    if (!talk) return;
    const last = talk.rounds.at(-1);
    setAav(toM(last ? (last.offer.aav + talk.ask.aav) / 2 : talk.ask.aav * 0.92));
    setYears(talk.ask.years);
  }, [talk?.rounds.length, talk?.ask.aav]); // eslint-disable-line react-hooks/exhaustive-deps

  if (!p) return null;
  const head = (
    <div className="sheet-head">
      <h2>{KIND_TITLE[kind]} {p.name}</h2>
      <span className="note">{p.pos}, {p.overall} overall, age {p.age}</span>
      <Traits p={p} />
      <div className="tools"><button className="btn btn-sm btn-quiet" onClick={onClose}>Close</button></div>
    </div>
  );
  const agent = agentFor(p.id, p.overall);
  const agentLine = <p className="small muted sheet-pad" style={{ paddingBottom: 0 }} title={STYLE_TIP[agent.style]}>You’re dealing with his agent, {agent.name} of {agent.agency}: <span className="strong">{STYLE_LABEL[agent.style].toLowerCase()}</span>. {STYLE_TIP[agent.style]}</p>;
  if (moodMult == null) {
    return <section ref={box} className="sheet" style={{ marginBottom: "var(--sp-4)" }}>{head}<div className="sheet-pad"><p className="bad-t">He’s too unhappy to talk about a contract. Fix what’s bothering him first.</p></div></section>;
  }
  if (!talk) return err ? <section ref={box} className="sheet" style={{ marginBottom: "var(--sp-4)" }}>{head}<div className="sheet-pad"><p className="bad-t">{err}</p></div></section> : null;
  const last = talk.rounds.at(-1);
  const aavV = aav ?? toM(last ? (last.offer.aav + talk.ask.aav) / 2 : talk.ask.aav * 0.92);
  const yearsV = years ?? talk.ask.years;
  const offer = { aav: aavV * 1e6, years: yearsV };
  const pct = Math.round((offerValue(offer, talk.prefYears, talk.age) / offerValue(talk.ask, talk.prefYears, talk.age)) * 100);
  const open = talk.status === "open";
  const yearsOpts = Array.from({ length: talk.maxYears }, (_, i) => i + 1);
  const send = (t: { aav: number; years: number }) => setErr(talkOffer(playerId, t));

  return (
    <section ref={box} className="sheet" style={{ marginBottom: "var(--sp-4)", borderColor: "var(--accent-line)" }}>
      {head}
      {agentLine}
      <div className="sheet-pad">
        <div className="stats" style={{ marginBottom: "var(--sp-3)" }}>
          <div className="stat"><div className="v">{formatCap(talk.ask.aav)}</div><div className="k">his ask, for {talk.ask.years} year{talk.ask.years === 1 ? "" : "s"}</div></div>
          <div className="stat"><div className="v" aria-label={`${talk.patience} of ${talk.startPatience} patience left`}>
            {Array.from({ length: talk.startPatience }, (_, i) => <span key={i} style={{ color: i < talk.patience ? "var(--accent)" : "var(--rule)" }}>●</span>)}
          </div><div className="k">patience left</div></div>
          <div className="stat"><div className="v">{talk.prefYears}</div><div className="k">years he wants{talk.age >= 30 && talk.prefYears >= 3 ? " (wants security)" : talk.age <= 24 ? " (won’t be locked up cheap)" : ""}</div></div>
        </div>
        {has(traitsOf(p), "loyal") && kind !== "fa" && <p className="small good-t" style={{ marginBottom: "var(--sp-2)" }}>He’s loyal to the club: a lower ask and more patience than most.</p>}
        {has(traitsOf(p), "mercenary") && <p className="small warn-t" style={{ marginBottom: "var(--sp-2)" }}>He’s a mercenary: he’s asking for more, and other clubs' interest pushes his price up.</p>}
        {honours.why.length > 0 && <p className="small warn-t" style={{ marginBottom: "var(--sp-2)" }}>Coming off {honours.why.join(", ")}: his agent has priced that in (+{Math.round((honours.mult - 1) * 100)}%).</p>}
        {kind === "extend" && open && <p className="small muted" style={{ marginBottom: "var(--sp-2)" }}>He plays out this season at {formatCap(p.contract?.capHit ?? 0)}. The new deal starts next season, when you’d have {formatCap(Math.max(0, nextSeasonRoom(useGm.getState(), players, p.id)))} in cap room for him.</p>}
        {talk.rfa && <p className="small" style={{ marginBottom: "var(--sp-2)" }}>
          He’s a restricted free agent, so he can’t sign anywhere else. {talk.rfa.filed ? "He’s filed for salary arbitration: settle here, or the arbitrator decides at the hearing." : talk.rfa.arb ? "If talks break down he’ll file for salary arbitration." : `If talks break down he’ll sign his qualifying offer (${formatCap(talk.rfa.qo)} for one year), and he’ll resent it.`}
        </p>}
        {talk.rivals.length > 0 && <p className="small warn-t" style={{ marginBottom: "var(--sp-2)" }}>
          {talk.rivals.length} other club{talk.rivals.length === 1 ? " is" : "s are"} interested ({talk.rivals.map((t) => teamByTri(t)?.short ?? t).join(", ")}), so he won’t come down far{kind === "fa" ? ", and he could sign elsewhere while you haggle" : ""}.
        </p>}

        {talk.rounds.length > 0 && (
          <div className="list" style={{ marginBottom: "var(--sp-3)" }}>
            {talk.rounds.map((r, i) => (
              <div key={i} className="small">
                <span className="muted">You offered {formatCap(r.offer.aav)} for {r.offer.years}.</span>{" "}
                <span className={r.reply === "accept" ? "good-t" : r.reply === "counter" ? "" : "bad-t"}>{r.line}</span>
              </div>
            ))}
          </div>
        )}

        {open ? (
          <>
            <div className="row-wrap" style={{ alignItems: "end" }}>
              <label className="small">Salary per season ($M)<br />
                <input className="field" type="number" min={0.775} step={0.05} value={aavV.toFixed(2)} onChange={(e) => setAav(Math.max(0.775, Number(e.target.value) || 0))} style={{ width: 110 }} />
              </label>
              <label className="small">Years<br />
                <select className="field" value={yearsV} onChange={(e) => setYears(Number(e.target.value))}>
                  {yearsOpts.map((y) => <option key={y} value={y}>{y}</option>)}
                </select>
              </label>
              <span className={`small ${pct >= 100 ? "good-t" : pct < 82 ? "bad-t" : "muted"}`} style={{ paddingBottom: 6 }}>
                {pct}% of his ask in value{pct < 82 ? ", risks insulting him" : ""}
              </span>
              <span className="spacer" />
              <button className="btn btn-primary" onClick={() => send(offer)}>Make offer</button>
              <button className="btn" onClick={() => send(talk.ask)} title="Agree to his current ask">Accept his ask</button>
            </div>
            <p className="small faint" style={{ marginTop: "var(--sp-2)" }}>Every offer he turns down costs patience, a lowball costs more. Fewer years than he wants costs you value{talk.age >= 30 ? ", a lot for a veteran" : ""}.</p>
          </>
        ) : talk.status === "signed" ? (
          <div className="callout good"><span><strong>Signed.</strong> {p.name}: {formatCap(talk.rounds.at(-1)!.offer.aav)} a season for {talk.rounds.at(-1)!.offer.years} year{talk.rounds.at(-1)!.offer.years === 1 ? "" : "s"}{kind === "extend" ? ", starting next season" : ""}.</span><span className="actions"><button className="btn btn-sm" onClick={onClose}>Done</button></span></div>
        ) : (
          <div className="callout bad"><span>{talk.status === "lost" ? `${p.name} signed with the ${teamByTri(talk.lostTo ?? "")?.name ?? talk.lostTo}.` : kind === "extend" ? "No extension this season. You can try again in the offseason, when his deal is up." : kind === "resign" ? (talk.rfa ? (talk.rfa.arb ? `${p.name} is headed to arbitration. The hearing is waiting above.` : `${p.name} has signed his qualifying offer.`) : `${p.name} has gone to the open market.`) : `${p.name} won’t negotiate with you again this summer.`}</span><span className="actions"><button className="btn btn-sm" onClick={onClose}>Close</button></span></div>
        )}
        {err && <p className="small bad-t" style={{ marginTop: "var(--sp-2)" }}>{err}</p>}
      </div>
    </section>
  );
}
