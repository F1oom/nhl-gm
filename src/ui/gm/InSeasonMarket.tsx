/**
 * The free-agent market once the season is under way: whoever went unsigned in the summer (and
 * anyone released since) signs a one-year deal for the rest of the season. Rare in the real league,
 * but it's there for a club riddled with injuries; AI clubs use it the same way.
 */
import { useEffect, useState } from "react";
import { useGm, usePlayerPool, capUsedFor, currentCap } from "../store.ts";
import { allPlayers } from "../league.ts";
import { formatCap } from "../../engine/contracts.ts";
import { inSeasonAsk, FA_TEAM } from "../../engine/offseason/freeagency.ts";
import { peekSeason, seasonLeftOf, useSeasonTick } from "../season/seasonSession.ts";
import { injuredSet, currentDay } from "../../engine/season/season.ts";
import { CONTRACT_LIMIT } from "../../engine/minors.ts";
import PlayerLink from "../PlayerLink.tsx";
import Traits from "../Traits.tsx";
import { usePhone } from "../usePhone.ts";
import { PageHead, Seg, SortTh, useSort, sortRows } from "../kit.tsx";

const POS_ORDER: Record<string, number> = { C: 0, LW: 1, RW: 2, D: 3, G: 4 };
const POS_FILTERS = ["All", "C", "LW", "RW", "D", "G"] as const;

export default function InSeasonMarket() {
  useSeasonTick((s) => s.n); // the market changes as the days are simmed
  const pool = usePlayerPool();
  const phone = usePhone(); // position and age go under the name there
  const gm = useGm();
  const you = gm.teamTri;
  const signInSeason = useGm((s) => s.signInSeason);
  const [posFilter, setPosFilter] = useState<(typeof POS_FILTERS)[number]>("All");
  const [sort, toggleSort] = useSort<"name" | "pos" | "age" | "ovr" | "ask">({ key: "ovr", desc: true });
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const season = peekSeason();
  const open = !!season && season.year === gm.seasonYear && season.phase === "regular";
  const ensureFreeAgents = useGm((s) => s.ensureFreeAgents);
  useEffect(() => { if (open) ensureFreeAgents(); }, [open, ensureFreeAgents]);

  if (!open || !you) {
    return (
      <>
        <PageHead title="Free agency" />
        <section className="sheet"><div className="empty">{season?.phase === "playoffs" ? "The market is closed for the playoffs. It opens again after the draft." : "The market is closed. It opens after the draft, once you’ve finished a season and started the offseason."}</div></section>
      </>
    );
  }

  const left = seasonLeftOf(season);
  const everyone = allPlayers(pool);
  const mine = everyone.filter((p) => p.team === you);
  const cap = currentCap(gm);
  const capUsed = capUsedFor(you, everyone, gm.assignments, you, gm.deadCap);
  const held = mine.filter((p) => p.contract && p.contract.yearsRemaining > 0).length;
  const out = injuredSet(season, currentDay(season));
  const hurt = mine.filter((p) => out.has(p.id));
  const rows = sortRows(everyone.filter((p) => p.team === FA_TEAM && (posFilter === "All" || p.pos === posFilter)).sort((a, b) => b.overall - a.overall).slice(0, 120), sort,
    (p, k) => (k === "name" ? p.name.split(" ").slice(1).join(" ") || p.name : k === "pos" ? POS_ORDER[p.pos] : k === "age" ? p.age ?? null : k === "ovr" ? p.overall : inSeasonAsk(p, gm.seasonYear, left).capHit));

  const sign = (id: number, name: string) => {
    const why = signInSeason(id, left);
    const minors = useGm.getState().assignments[id] === "AHL";
    setMsg(why ? { ok: false, text: why } : { ok: true, text: minors ? `${name} signs for the rest of the season. Your NHL roster is full, so he reports to your AHL affiliate: call him up from there once you make room.` : `${name} signs for the rest of the season. He’s on your NHL roster: put him in your lines under Roster & Lines.` });
  };

  return (
    <>
      <PageHead title="Free agency" sub={(season.records[gm.teamTri ?? ""]?.gp ?? 0) === 0
        ? "Free agency’s rush is over: whoever went unsigned over the summer is still out there, on one-year deals. Their price drops as the season goes on."
        : "The season is under way: whoever went unsigned is still out there, on one-year deals for the rest of the season. Their price drops as the season goes on."} />
      <section className="sheet">
        <div className="figures">
          <div className="figure static"><span className="k">Cap space</span><span className="v">{formatCap(cap - capUsed)}</span><span className="s">of {formatCap(cap)}</span></div>
          <div className="figure static"><span className="k">Contracts</span><span className="v">{held}</span><span className="s">of {CONTRACT_LIMIT}</span></div>
          <div className="figure static"><span className="k">Out hurt</span><span className="v">{hurt.length}</span><span className="s">{hurt.length ? hurt.slice(0, 3).map((p) => p.name.split(" ").slice(-1)[0]).join(", ") + (hurt.length > 3 ? " and more" : "") : "everyone healthy"}</span></div>
        </div>
      </section>
      {msg && <div className={`callout ${msg.ok ? "good" : "bad"}`} role="status" style={{ marginTop: "var(--sp-4)" }}><span>{msg.text}</span></div>}
      <section className="sheet" style={{ marginTop: "var(--sp-4)" }}>
        <div className="sheet-head">
          <h2>Unsigned free agents</h2>
          <span className="note">one-year deals</span>
          <div className="tools"><Seg label="Position" value={posFilter} onChange={setPosFilter} options={POS_FILTERS.map((p) => ({ v: p, label: p }))} /></div>
        </div>
        {rows.length === 0 ? <div className="empty">Nobody{posFilter === "All" ? "" : ` at ${posFilter}`} is left on the market.</div> : (
          <div className="tbl-wrap">
            <table className="tbl compact">
              <thead><tr>{([["name", "Player", "l", false], ["pos", "Pos", "l", false], ["age", "Age", "", false], ["ovr", "OVR", "", true], ["ask", "Asking", "", true]] as ["name" | "pos" | "age" | "ovr" | "ask", string, string, boolean][]).filter(([k]) => !phone || (k !== "pos" && k !== "age")).map(([k, label, cls, firstDesc]) => <SortTh key={k} label={label} className={cls} active={sort.key === k} desc={sort.desc} onSort={() => toggleSort(k, firstDesc)} />)}<th /></tr></thead>
              <tbody>
                {rows.map((p) => {
                  const ask = inSeasonAsk(p, gm.seasonYear, left).capHit;
                  const fits = capUsed + ask <= cap && held < CONTRACT_LIMIT;
                  return (
                    <tr key={p.id}>
                      <td className="l"><PlayerLink id={p.id} name={p.name} /> {phone && <span className="faint small">{p.pos}, {p.age}</span>} <Traits p={p} /></td>
                      {!phone && <td className="l">{p.pos}</td>}
                      {!phone && <td>{p.age ?? "-"}</td>}
                      <td className="strong">{p.overall}</td>
                      <td>{formatCap(ask)}</td>
                      <td><button className="btn btn-sm" disabled={!fits} title={fits ? "A one-year deal for the rest of the season, at his asking price" : held >= CONTRACT_LIMIT ? `You’re at the ${CONTRACT_LIMIT}-contract limit` : "Not enough cap space"} onClick={() => sign(p.id, p.name)}>Sign</button></td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </>
  );
}
