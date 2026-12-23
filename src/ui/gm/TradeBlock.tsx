/**
 * Your trade block: players you're shopping (they draw more calls from AI
 * GMs), plus "shop" — the best package every AI team would offer right now for
 * one of your players, any of which you can take on the spot.
 */
import { useMemo, useState } from "react";
import { useGm, usePlayerPool, offerContext } from "../store.ts";
import { allPlayers, rosterOf, teamByTri } from "../league.ts";
import { formatCap } from "../../engine/contracts.ts";
import { valueOfPlayer } from "../../engine/trades.ts";
import { shopPlayer } from "../../engine/season/offers.ts";
import { currentDay } from "../../engine/season/season.ts";
import { peekSeason } from "../season/seasonSession.ts";
import { tradeTerms } from "../tradeOffice.ts";
import PlayerLink from "../PlayerLink.tsx";
import TeamLink from "../TeamLink.tsx";
import Deal from "./Deal.tsx";
import TradeConfirm, { tradeResult } from "./TradeConfirm.tsx";

export default function TradeBlock() {
  const you = useGm((s) => s.teamTri)!;
  const block = useGm((s) => s.tradeBlock);
  const toggleBlock = useGm((s) => s.toggleBlock);
  const executeOffer = useGm((s) => s.executeOffer);
  const locked = useGm((s) => s.tradeDeadline.passed && !s.draft && !s.fa);
  const offseason = useGm((s) => !!s.draft || !!s.fa);
  const pool = usePlayerPool();
  const [shopping, setShopping] = useState<number | null>(null);
  const [done, setDone] = useState<{ ok: boolean; text: string } | null>(null);
  const [confirming, setConfirming] = useState<string | null>(null); // an offer you've picked, waiting on your OK (beta review B-56)

  const players = allPlayers(pool);
  const byId = new Map(players.map((p) => [p.id, p]));
  const mine = rosterOf(you, pool).sort((a, b) => b.overall - a.overall);
  const onBlock = block.map((id) => byId.get(id)).filter((p) => p && p.team === you) as typeof mine;
  const notOnBlock = mine.filter((p) => !block.includes(p.id));

  const season = peekSeason();
  const terms = useMemo(() => tradeTerms(useGm.getState(), offseason ? null : season), [pool]); // eslint-disable-line react-hooks/exhaustive-deps
  const market = useMemo(() => {
    if (shopping == null) return [];
    const s = useGm.getState();
    const ctx = offerContext(s, players, offseason ? "offseason" : "season", offseason || !season ? 0 : currentDay(season), season?.records, terms);
    return shopPlayer(ctx, shopping, s.seasonYear * 31 + shopping).slice(0, 6);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [shopping, pool]);
  const fa = useGm((s) => s.fa); // a contract that ran out can't be traded
  const shoppingPlayer = shopping != null ? byId.get(shopping) : undefined;

  const picked = confirming ? market.find((o) => o.id === confirming) : undefined;

  return (
    <section className="sheet" style={{ marginBottom: "var(--sp-4)" }}>
      <div className="sheet-head">
        <h2>Trade block</h2>
        <span className="note">Players here draw more calls from other teams.</span>
        <div className="tools">
          <select className="field" aria-label="Add a player to the trade block" value="" onChange={(e) => { if (e.target.value) toggleBlock(Number(e.target.value)); }}>
            <option value="">Add a player</option>
            {notOnBlock.map((p) => <option key={p.id} value={p.id}>{p.name} ({p.pos}, {p.overall})</option>)}
          </select>
        </div>
      </div>
      {onBlock.length === 0 ? (
        <div className="empty">Nobody on the block. Add a player to start drawing offers, or shop one to see what teams would pay.</div>
      ) : (
        <table className="tbl compact">
          <tbody>
            {onBlock.map((p) => (
              <tr key={p.id} className={shopping === p.id ? "picked" : undefined}>
                <td className="l"><PlayerLink id={p.id} name={p.name} /> <span className="faint small">{p.pos}, {p.overall} overall, age {p.age}</span></td>
                <td className="dim">{p.contract ? formatCap(p.contract.capHit) : "-"}</td>
                <td className="dim" title="Trade value">{valueOfPlayer(p).toFixed(0)}</td>
                <td>
                  <span className="row" style={{ justifyContent: "flex-end", gap: 4 }}>
                    <button className="btn btn-sm" aria-pressed={shopping === p.id} onClick={() => setShopping(shopping === p.id ? null : p.id)} disabled={locked}>
                      {shopping === p.id ? "Hide offers" : "See what teams would give"}
                    </button>
                    <button className="btn btn-sm btn-quiet" onClick={() => { toggleBlock(p.id); if (shopping === p.id) setShopping(null); }}>Take off the block</button>
                  </span>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
      {done && <div className={`callout ${done.ok ? "good" : "warn"}`} role="status" style={{ margin: "var(--sp-3) var(--sp-4)" }}><span>{done.text}</span><span className="actions"><button className="btn btn-sm" onClick={() => setDone(null)}>OK</button></span></div>}
      {picked && <TradeConfirm offer={picked} byId={byId} onNo={() => setConfirming(null)} onYes={() => {
        const say = tradeResult(picked, byId);
        const ok = executeOffer(picked, terms);
        setConfirming(null); setDone({ ok, text: ok ? say.done : say.off });
        if (ok) setShopping(null);
      }} />}
      {shoppingPlayer && (
        <div style={{ borderTop: "1px solid var(--rule)", padding: "0 var(--edge) var(--sp-2)" }}>
          <h3 style={{ paddingTop: "var(--sp-3)" }}>Best offers for {shoppingPlayer.name}</h3>
          {market.length === 0 ? <div className="empty" style={{ paddingLeft: 0 }}>{fa?.yourExpiring.includes(shoppingPlayer.id) ? "His contract has run out, so you can’t trade him. Re-sign him first." : "No team can put together a fair, cap-legal package for him right now."}</div> : (
            <div className="list">
              {market.map((o) => (
                <Deal key={o.id} offer={o} byId={byId} worth={terms.worth}
                  header={<><TeamLink tri={o.from} label={<strong>{teamByTri(o.from)?.name ?? o.from}</strong>} /></>}
                  actions={<button className="btn btn-sm btn-primary" disabled={locked} onClick={() => setConfirming(o.id)}>Make this trade</button>}
                />
              ))}
            </div>
          )}
        </div>
      )}
    </section>
  );
}
