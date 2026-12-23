/**
 * Restricted free agency in the Free Agency room: your qualifying offers,
 * rival clubs' offer sheets for your players, arbitration hearings, and your
 * own offer sheets for other clubs' RFAs.
 */
import { count } from "../../engine/words.ts";
import { useState } from "react";
import { useGm, capUsedFor, currentCap, type YourRfa, type SheetResult } from "../store.ts";
import { allPlayers, teamByTri } from "../league.ts";
import { formatCap } from "../../engine/contracts.ts";
import { marketAav } from "../../engine/offseason/freeagency.ts";
import {
  compensation, describeComp, compAav, compTiers, pickId, comparables, arbValue, playerFiling, walkAwayThreshold, SHEET_MAX_YEARS, MATCH_DAYS,
} from "../../engine/rfa.ts";
import type { LeaguePlayer } from "../../engine/roster.ts";
import PlayerLink from "../PlayerLink.tsx";
import TeamLink from "../TeamLink.tsx";
import Traits from "../Traits.tsx";

const clubName = (tri: string) => teamByTri(tri)?.name ?? tri;
const toM = (n: number) => (Math.round(n / 5e4) * 5) / 100; // to the nearest $0.05M (in whole cents: 19 * 0.05 isn't 0.95 in floating point)
const floorM = (n: number) => Math.ceil(n / 1e4) / 100; // a floor in $M, never below the figure itself (his qualifying offer)
const picksText = (picks: { year: number; round: number }[]) => describeComp(picks);

/** Before the market opens: tender (or don't) a qualifying offer to each of your RFAs. */
export function QualifyingOffers({ players }: { players: LeaguePlayer[] }) {
  const fa = useGm((s) => s.fa);
  const submit = useGm((s) => s.submitQualifyingOffers);
  const rfa = fa?.rfa ?? {};
  const ids = Object.keys(rfa).map(Number).filter((id) => !rfa[id].done && fa?.yourExpiring.includes(id));
  const [off, setOff] = useState<Set<number>>(new Set());
  if (!fa || fa.qoDone || !ids.length) return null;
  const list = ids.map((id) => players.find((p) => p.id === id)).filter((p): p is LeaguePlayer => !!p).sort((a, b) => b.overall - a.overall);
  const total = list.filter((p) => !off.has(p.id)).reduce((s, p) => s + rfa[p.id].qo, 0);
  const toggle = (id: number) => setOff((o) => { const n = new Set(o); if (n.has(id)) n.delete(id); else n.add(id); return n; });
  return (
    <section className="sheet" style={{ marginBottom: "var(--sp-4)", borderColor: "var(--accent-line)" }}>
      <div className="sheet-head"><h2>Qualifying offers</h2><span className="note">due before the market opens</span></div>
      <div className="sheet-pad" style={{ paddingBottom: 0 }}>
        <p className="small">
          To keep the rights to a restricted free agent you must tender him a one-year qualifying offer: 110% of his old cap hit under $1.25M, 105% up to $1.75M, 100% above.
          Anyone you don’t qualify becomes an unrestricted free agent. Once the market opens, rival clubs can sign your qualified RFAs to offer sheets, and players eligible for arbitration can file.
        </p>
      </div>
      <div className="tbl-wrap">
        <table className="tbl compact">
          <thead><tr><th className="l">Qualify</th><th className="l">Player</th><th className="l">Pos</th><th>Age</th><th>OVR</th><th>POT</th><th>Qualifying offer</th><th title="Market value of a new deal">Worth</th><th className="l">Arbitration</th></tr></thead>
          <tbody>
            {list.map((p) => (
              <tr key={p.id}>
                <td className="l"><input type="checkbox" aria-label={`Qualify ${p.name}`} checked={!off.has(p.id)} onChange={() => toggle(p.id)} /></td>
                <td className="l"><PlayerLink id={p.id} name={p.name} /> <Traits p={p} /></td>
                <td className="l dim">{p.pos}</td><td>{p.age}</td><td className="strong">{p.overall}</td><td className="dim">{p.potential ?? "-"}</td>
                <td>{formatCap(rfa[p.id].qo)}</td>
                <td className="dim">{formatCap(marketAav(p.overall, p.age ?? 25, fa.year))}</td>
                <td className="l small">{rfa[p.id].arb ? "Eligible" : <span className="faint">Not yet</span>}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div className="sheet-pad row" style={{ justifyContent: "flex-end", gap: "var(--sp-3)" }}>
        <span className="small muted">{list.length - off.size} qualified, {formatCap(total)} in offers{off.size ? `; ${off.size} will become unrestricted` : ""}</span>
        <button className="btn btn-primary" onClick={() => submit(list.filter((p) => !off.has(p.id)).map((p) => p.id))}>Submit qualifying offers</button>
      </div>
    </section>
  );
}

/** Rival offer sheets waiting on your answer, and arbitration hearings to hold. */
export function RfaDecisions({ players }: { players: LeaguePlayer[] }) {
  const fa = useGm((s) => s.fa);
  const rfa = fa?.rfa ?? {};
  const all = Object.entries(rfa).map(([id, r]) => ({ id: Number(id), r }));
  const open = all.filter(({ r }) => !r.done && (r.sheet || r.filed));
  const results = all.filter(({ r }) => r.done && (r.sheet || r.hearing));
  if (!fa || (!open.length && !results.length)) return null;
  const nameOf = (id: number) => players.find((x) => x.id === id)?.name ?? "He";
  return (
    <div className="stack" style={{ marginBottom: "var(--sp-4)" }}>
      {open.map(({ id, r }) => {
        const p = players.find((x) => x.id === id);
        if (!p) return null;
        return r.sheet ? <SheetDecision key={id} p={p} r={r} /> : <Hearing key={id} p={p} r={r} players={players} />;
      })}
      {results.length > 0 && (
        <section className="sheet sheet-pad">
          <div className="small strong" style={{ marginBottom: 4 }}>Restricted free agency this summer</div>
          <div className="list small">
            {results.map(({ id, r }) => (
              <div key={id}>
                <PlayerLink id={id} name={nameOf(id)} />:{" "}
                {r.hearing ? <>the arbitrator awarded {formatCap(r.hearing.award)} for {r.hearing.years} year{r.hearing.years === 1 ? "" : "s"} (you filed {formatCap(r.hearing.club)}, he filed {formatCap(r.hearing.player)}){r.done === "walked" ? (r.hearing.years === 2 ? ". You walked away from the second year." : ". You walked away; he’s an unrestricted free agent.") : "."}</>
                  : r.done === "matched" ? <>you matched the {clubName(r.sheet!.team)}' offer sheet ({formatCap(r.sheet!.aav)} x {r.sheet!.years}).</>
                  : <>joined the {clubName(r.sheet!.team)} on their offer sheet; you get {picksText(r.sheet!.picks)}.</>}
              </div>
            ))}
          </div>
        </section>
      )}
    </div>
  );
}

function SheetDecision({ p, r }: { p: LeaguePlayer; r: YourRfa }) {
  const answer = useGm((s) => s.answerSheet);
  const sh = r.sheet!;
  return (
    <div className="callout warn">
      <span>
        <strong>Offer sheet.</strong> <PlayerLink id={p.id} name={p.name} /> ({p.pos}, {p.overall} overall, age {p.age}) has signed with the <TeamLink tri={sh.team} label={clubName(sh.team)} />: <strong>{formatCap(sh.aav)}</strong> a season for {count(sh.years, "year")}.
        {" "}You have {MATCH_DAYS} days to match. Let him go and you get {sh.picks.length ? picksText(sh.picks) : "nothing back"}.
        <span className="muted"> Matching keeps him on exactly those terms; you’ll still need to be under the cap before the season.</span>
      </span>
      <span className="actions">
        <button className="btn btn-sm btn-primary" onClick={() => answer(p.id, true)}>Match</button>
        <button className="btn btn-sm" onClick={() => answer(p.id, false)}>Take the picks</button>
      </span>
    </div>
  );
}

function Hearing({ p, r, players }: { p: LeaguePlayer; r: YourRfa; players: LeaguePlayer[] }) {
  const fa = useGm((s) => s.fa)!;
  const arbitrate = useGm((s) => s.arbitrate);
  const settle = useGm((s) => s.settleAward);
  const comps = comparables(p, players.filter((x) => x.team !== "FA"));
  const value = arbValue(p, comps, fa.year, r.qo);
  const theirs = playerFiling(p, value, fa.year);
  const [mine, setMine] = useState(() => Math.max(floorM(r.qo), toM(Math.max(r.qo, value * 0.78))));
  const [years, setYears] = useState<1 | 2>(1);
  const walk = walkAwayThreshold(fa.year);
  const h = r.hearing;
  return (
    <section className="sheet" style={{ borderColor: "var(--accent-line)" }}>
      <div className="sheet-head">
        <h2>Arbitration: {p.name}</h2>
        <span className="note">{p.pos}, {p.overall} overall, age {p.age}</span>
      </div>
      <div className="sheet-pad">
        {!h ? <>
          <p className="small">
            He’s filed for salary arbitration. You can still settle with him (Negotiate, under your expiring contracts); otherwise an arbitrator hears both sides and sets his salary.
            His side has filed at <strong>{formatCap(theirs)}</strong>. You file your figure (at least his {formatCap(r.qo)} qualifying offer) and, since he elected arbitration, you choose the term.
            Arbitrators usually land between the two, guided by comparable contracts. A lowball filing barely moves them. Hearings can sour a player on the club for a season.
          </p>
          {comps.length > 0 && (
            <div className="tbl-wrap" style={{ margin: "var(--sp-2) 0" }}>
              <table className="tbl compact">
                <thead><tr><th className="l">Comparable</th><th className="l">Club</th><th>Age</th><th>OVR</th><th>Cap hit</th></tr></thead>
                <tbody>{comps.map((c) => <tr key={c.id}><td className="l"><PlayerLink id={c.id} name={c.name} /></td><td className="l dim">{teamByTri(c.team)?.short ?? c.team}</td><td>{c.age}</td><td>{c.overall}</td><td>{formatCap(c.capHit)}</td></tr>)}</tbody>
              </table>
            </div>
          )}
          <div className="row-wrap" style={{ alignItems: "end" }}>
            <label className="small">Your filing ($M)<br />
              <input className="field" type="number" step={0.01} min={floorM(r.qo)} value={mine.toFixed(2)} onChange={(e) => setMine(Math.max(floorM(r.qo), Number(e.target.value) || 0))} style={{ width: 110 }} />
            </label>
            <label className="small">Term<br />
              <select className="field" value={years} onChange={(e) => setYears(Number(e.target.value) as 1 | 2)}>
                <option value={1}>1 year</option><option value={2}>2 years</option>
              </select>
            </label>
            <span className="spacer" />
            <button className="btn btn-primary" onClick={() => arbitrate(p.id, mine * 1e6, years)}>Go to the hearing</button>
          </div>
          <p className="small faint" style={{ marginTop: "var(--sp-2)" }}>An award of {formatCap(walk)} or more lets you walk away: he becomes an unrestricted free agent (on a two-year award, after one season).</p>
        </> : (
          <div className="callout">
            <span>
              The arbitrator awarded <strong>{formatCap(h.award)}</strong> for {h.years} year{h.years === 1 ? "" : "s"} (you filed {formatCap(h.club)}, he filed {formatCap(h.player)}).
              {" "}It’s over the {formatCap(walk)} walk-away line, so you can decline it{h.years === 2 ? ": he’d play one season at the award, then leave as an unrestricted free agent." : " and he becomes an unrestricted free agent."}
            </span>
            <span className="actions">
              <button className="btn btn-sm btn-primary" onClick={() => settle(p.id, true)}>Accept the award</button>
              <button className="btn btn-sm" onClick={() => settle(p.id, false)}>Walk away</button>
            </span>
          </div>
        )}
      </div>
    </section>
  );
}

/** Other clubs' unsigned RFAs, and the offer sheet form. */
export function OfferSheetMarket({ players, posFilter }: { players: LeaguePlayer[]; posFilter: string }) {
  const fa = useGm((s) => s.fa);
  const you = useGm((s) => s.teamTri);
  const [open, setOpen] = useState<number | null>(null);
  if (!fa) return null;
  const pool = fa.rfaPool ?? {};
  const list = Object.keys(pool).map(Number)
    .map((id) => players.find((p) => p.id === id))
    .filter((p): p is LeaguePlayer => !!p && p.team !== "FA" && (p.team !== you || !!pool[p.id].sheet) && (posFilter === "All" || p.pos === posFilter))
    .sort((a, b) => b.overall - a.overall);
  if (!list.length) return <div className="empty">No restricted free agents{posFilter !== "All" ? " at this position" : ""} this summer.</div>;
  return (
    <>
      <p className="small muted sheet-pad" style={{ paddingBottom: 0 }}>
        Other clubs' restricted free agents. Sign one to an offer sheet (up to {SHEET_MAX_YEARS} years) and his club has {MATCH_DAYS} days to match.
        If it doesn’t, he’s yours and it gets your own draft picks, on a scale set by the deal’s value (total salary over the lesser of the term and five years).
      </p>
      {open != null && <SheetForm key={open} p={players.find((x) => x.id === open)!} onClose={() => setOpen(null)} />}
      <div className="tbl-wrap" style={{ maxHeight: 560, overflowY: "auto" }}>
        <table className="tbl compact">
          <thead><tr><th className="l">Player</th><th className="l">Club</th><th className="l">Pos</th><th>Age</th><th>OVR</th><th>POT</th><th>QO</th><th /></tr></thead>
          <tbody>
            {list.map((p) => {
              const e = pool[p.id];
              return (
                <tr key={p.id}>
                  <td className="l"><PlayerLink id={p.id} name={p.name} /> <Traits p={p} /></td>
                  <td className="l dim">{teamByTri(e.team)?.short ?? e.team}</td>
                  <td className="l dim">{p.pos}</td><td>{p.age}</td><td className="strong">{p.overall}</td>
                  <td className={(p.potential ?? 0) > p.overall ? "good-t" : "dim"}>{p.potential ?? "-"}</td>
                  <td className="dim">{formatCap(e.qo)}</td>
                  <td>{e.sheet ? <span className={`small ${e.sheet.result === "declined" ? "good-t" : "faint"}`}>{e.sheet.result === "declined" ? "Signed with you" : "Matched"}</span>
                    : <button className="btn btn-sm" aria-pressed={open === p.id} onClick={() => setOpen(p.id)}>Offer sheet</button>}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </>
  );
}

function SheetForm({ p, onClose }: { p: LeaguePlayer; onClose: () => void }) {
  const st = useGm();
  const tender = useGm((s) => s.tenderSheet);
  const fa = st.fa!;
  const you = st.teamTri!;
  const entry = fa.rfaPool![p.id];
  const worth = marketAav(p.overall, p.age ?? 25, fa.year);
  const [aav, setAav] = useState(() => toM(worth * 1.1));
  const [years, setYears] = useState(Math.min(SHEET_MAX_YEARS, p.overall >= 82 ? 5 : 3));
  const [res, setRes] = useState<SheetResult | null>(null);
  const dollars = Math.round(aav * 1e6 / 25_000) * 25_000;
  const picks = compensation(dollars, years, fa.year);
  const lost = picks.filter((pk) => (st.pickOwners[pickId(you, pk)] ?? you) !== you);
  const room = currentCap(st) - capUsedFor(you, allOf(st), st.assignments, you, st.deadCap);
  const v = compAav(dollars, years);
  const tiers = compTiers(fa.year);
  const band = tiers.findIndex(([top]) => v <= top);
  const below = band > 0 ? tiers[band - 1][0] : null;
  return (
    <section className="sheet" style={{ margin: "var(--sp-3)", borderColor: "var(--accent-line)" }}>
      <div className="sheet-head">
        <h3>Offer sheet: {p.name}</h3>
        <span className="note">{p.pos}, {p.overall} overall, age {p.age}, rights held by the {clubName(entry.team)}</span>
        <div className="tools"><button className="btn btn-sm btn-quiet" onClick={onClose}>Close</button></div>
      </div>
      <div className="sheet-pad">
        {res ? (
          <div className={`callout ${res.ok && !res.matched ? "good" : res.ok ? "" : "bad"}`}><span>{res.text}</span><span className="actions"><button className="btn btn-sm" onClick={res.ok ? onClose : () => setRes(null)}>{res.ok ? "Done" : "Revise"}</button></span></div>
        ) : <>
          <div className="row-wrap" style={{ alignItems: "end" }}>
            <label className="small">Salary per season ($M)<br />
              <input className="field" type="number" step={0.01} min={floorM(entry.qo)} value={aav.toFixed(2)} onChange={(e) => setAav(Math.max(floorM(entry.qo), Number(e.target.value) || 0))} style={{ width: 110 }} />
            </label>
            <label className="small">Years<br />
              <select className="field" value={years} onChange={(e) => setYears(Number(e.target.value))}>
                {Array.from({ length: SHEET_MAX_YEARS }, (_, i) => i + 1).map((y) => <option key={y} value={y}>{y}</option>)}
              </select>
            </label>
            <span className="spacer" />
            <button className="btn btn-primary" disabled={dollars > room || lost.length > 0} onClick={() => setRes(tender(p.id, { aav: dollars, years }))}
              title={dollars > room ? "Not enough cap room" : lost.length ? "You’ve traded a pick it would cost" : undefined}>Sign the offer sheet</button>
          </div>
          <div className="small" style={{ marginTop: "var(--sp-2)", display: "grid", gap: 2 }}>
            <div>Compensation if it isn’t matched: <strong>{picksText(picks)}</strong> <span className="faint">(value for compensation {formatCap(v)}{years > 5 ? `, ${formatCap(dollars)} x ${years} over 5` : ""})</span></div>
            {below != null && <div className="faint">Stay at or under {formatCap(below)} in value to drop a compensation tier.</div>}
            <div className={dollars > room ? "bad-t" : "faint"}>Your cap room: {formatCap(Math.max(0, room))}. Market value of a new deal for him: about {formatCap(worth)}.</div>
            {lost.length > 0 && <div className="bad-t">You’ve traded away {describeComp(lost)}: offer sheet compensation has to be your own picks.</div>}
          </div>
        </>}
      </div>
    </section>
  );
}

const allOf = (s: ReturnType<typeof useGm.getState>) => allPlayers({ rosters: s.rosters, playerMods: s.playerMods, prospects: s.prospects, contracts: s.contracts, retired: s.retired, ltir: s.ltir });
