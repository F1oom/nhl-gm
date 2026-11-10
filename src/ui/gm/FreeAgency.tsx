import { useEffect, useState } from "react";
import { useGm, usePlayerPool, capUsedFor, withPrice, talkFor } from "../store.ts";
import Negotiation from "./Negotiation.tsx";
import { peekSeason, myTeamMorale } from "../season/seasonSession.ts";
import { moralePriceMult, type Mood } from "../../engine/morale.ts";
import { allPlayers, rosterOf } from "../league.ts";
import { capForYear, formatCap } from "../../engine/contracts.ts";
import { faAsk, FA_TEAM } from "../../engine/offseason/freeagency.ts";
import type { LeaguePlayer } from "../../engine/roster.ts";
import type { View } from "../../App.tsx";
import PlayerLink from "../PlayerLink.tsx";
import { PageHead, Seg, Meter, seasonLabel } from "../kit.tsx";

const POS_ORDER: Record<string, number> = { C: 0, LW: 1, RW: 2, D: 3, G: 4 };
const POS_FILTERS = ["All", "C", "LW", "RW", "D", "G"] as const;
const MOOD_TONE: Record<Mood, string> = { Ecstatic: "good", Happy: "good", Content: "", Unhappy: "warn", Furious: "bad" };

export default function FreeAgency({ go }: { go?: (v: View) => void }) {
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

  // Run training-camp cuts once when the market opens (idempotent via fa.trimmed).
  useEffect(() => {
    if (fa && !fa.trimmed) openFreeAgency();
  }, [fa, openFreeAgency]);

  if (!fa) {
    return (
      <>
        <PageHead title="Free agency" />
        <section className="sheet"><div className="empty">The market is closed. It opens after the draft, once you've finished a season and started the offseason.</div></section>
      </>
    );
  }

  const everyone = allPlayers(pool);
  const roster = you ? rosterOf(you, pool) : [];
  const capUsed = you ? capUsedFor(you, everyone, assignments, you, deadCap) : 0;
  const space = SALARY_CAP - capUsed;
  const over = capUsed > SALARY_CAP;

  const expiring = fa.yourExpiring
    .map((id) => everyone.find((p) => p.id === id))
    .filter((p): p is NonNullable<typeof p> => !!p)
    .sort((a, b) => (POS_ORDER[a.pos] - POS_ORDER[b.pos]) || b.overall - a.overall);

  const market = everyone
    .filter((p) => p.team === FA_TEAM && (posFilter === "All" || p.pos === posFilter))
    .sort((a, b) => b.overall - a.overall)
    .slice(0, 120);

  const canAfford = (capHit: number) => capUsed + capHit <= SALARY_CAP;
  const finish = () => { startNextSeason(); go?.("season"); };

  // Your own players' asks depend on their mood: discount if happy, premium if not, no deal if furious.
  const morale = myTeamMorale(peekSeason(), everyone);
  const resignAsk = (p: LeaguePlayer) => {
    const mo = morale?.get(p.id);
    const mult = mo ? moralePriceMult(mo.score) : 1;
    return { mo, mult, ask: mult == null ? null : withPrice(faAsk(p, fa.year), mult) };
  };

  const playerCells = (p: LeaguePlayer) => <>
    <td className="l dim">{p.pos}</td>
    <td>{p.age ?? "—"}</td>
    <td className="strong">{p.overall}</td>
    <td className={(p.potential ?? 0) > p.overall ? "good-t" : "dim"}>{p.potential ?? "—"}</td>
  </>;

  return (
    <>
      <PageHead
        title={`${fa.year} free agency`}
        sub="Teams are cut down to 30 contracts (23 NHL plus the minors). Re-sign your own players, then shop the open market."
        actions={<button className="btn btn-primary" disabled={over} onClick={finish} title={over ? "Get under next season's cap first" : undefined}>Start the {seasonLabel(fa.year)} season</button>}
      />

      {you && (
        <section className="sheet sheet-pad" style={{ marginBottom: "var(--sp-4)" }}>
          <div className="stats" style={{ marginBottom: "var(--sp-3)" }}>
            <div className="stat"><div className="v">{formatCap(capUsed)}</div><div className="k">of next season's {formatCap(SALARY_CAP)} cap</div></div>
            <div className="stat"><div className={`v ${space >= 0 ? "" : "bad-t"}`}>{formatCap(Math.abs(space))}</div><div className="k">{space >= 0 ? "cap space" : "over the cap"}</div></div>
            <div className="stat"><div className="v">{roster.length}</div><div className="k">players under contract</div></div>
          </div>
          <Meter pct={(capUsed / SALARY_CAP) * 100} over={over} />
          {over && <p className="small bad-t" style={{ marginTop: "var(--sp-2)" }}>You can't start the season over the cap. Let players walk, or trade or buy out salary.</p>}
        </section>
      )}

      {talking && (
        <Negotiation key={`${talking.kind}-${talking.id}`} playerId={talking.id} kind={talking.kind}
          moodMult={talking.kind === "resign" ? (() => { const r = resignAsk(everyone.find((x) => x.id === talking.id)!); return r.mult; })() : 1}
          onClose={() => setTalking(null)} />
      )}

      <div className="cols cols-wide">
        <section className="sheet">
          <div className="sheet-head"><h2>Your expiring contracts</h2><span className="note">{expiring.length}</span></div>
          {expiring.length === 0 ? <div className="empty">No expiring contracts. Your core is locked up.</div> : (
            <div className="tbl-wrap">
              <table className="tbl compact">
                <thead><tr><th className="l">Player</th><th className="l">Pos</th><th>Age</th><th>OVR</th><th>POT</th><th>Asking</th><th /></tr></thead>
                <tbody>
                  {expiring.map((p) => {
                    const { mo, mult, ask } = resignAsk(p);
                    const ok = !!ask && canAfford(ask.capHit);
                    return (
                      <tr key={p.id}>
                        <td className="l">
                          <PlayerLink id={p.id} name={p.name} />
                          {mo && MOOD_TONE[mo.mood] && <span className={`badge ${MOOD_TONE[mo.mood]}`} style={{ marginLeft: 6 }} title={mo.factors.map((f) => `${f.delta > 0 ? "+" : ""}${f.delta}  ${f.label}`).join("\n") || "No complaints"}>{mo.mood}</span>}
                        </td>
                        {playerCells(p)}
                        <td>{ask ? <>{formatCap(ask.capHit)} <span className="faint">for {ask.yearsTotal}</span></> : <span className="bad-t small">won't negotiate</span>}</td>
                        <td>
                          <span className="row" style={{ justifyContent: "flex-end", gap: 4 }}>
                            {ask && <button className="btn btn-sm btn-primary" aria-pressed={talking?.id === p.id} disabled={!ok && !talkFor(gmState, p.id, "resign")} onClick={() => setTalking({ id: p.id, kind: "resign" })}
                              title={!ok ? "Not enough cap space for his ask" : mult! < 1 ? "He'd give you a hometown discount" : mult! > 1 ? "He wants a premium to stay" : undefined}>Negotiate</button>}
                            <button className="btn btn-sm btn-quiet" onClick={() => releasePlayer(p.id)}>Let go</button>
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
            <div className="tools"><Seg label="Position" value={posFilter} onChange={setPosFilter} options={POS_FILTERS.map((f) => ({ v: f, label: f }))} /></div>
          </div>
          {market.length === 0 ? <div className="empty">No free agents left at this position.</div> : (
            <div className="tbl-wrap" style={{ maxHeight: 620, overflowY: "auto" }}>
              <table className="tbl compact">
                <thead><tr><th className="l">Player</th><th className="l">Pos</th><th>Age</th><th>OVR</th><th>POT</th><th>Asking</th><th /></tr></thead>
                <tbody>
                  {market.map((p) => {
                    const ask = faAsk(p, fa.year);
                    const afford = canAfford(ask.capHit * 0.85); // room to work a deal
                    const t = talkFor(gmState, p.id, "fa");
                    const closed = !!t && t.status !== "open";
                    return (
                      <tr key={p.id}>
                        <td className="l"><PlayerLink id={p.id} name={p.name} /></td>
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
