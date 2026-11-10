import { useState } from "react";
import { useGm, usePlayerPool, deadCapTotal, withPrice, currentCap, capYear } from "../store.ts";
import { peekSeason, myTeamMorale } from "../season/seasonSession.ts";
import { moralePriceMult, wantsTrade, type Mood } from "../../engine/morale.ts";
import { splitRoster, dressedSet, capCharge, NHL_ROSTER_MAX, BURIED_ALLOWANCE } from "../../engine/minors.ts";
import { TEAMS, rosterOf, teamByTri } from "../league.ts";
import { formatCap, buyoutTerms } from "../../engine/contracts.ts";
import { extensionContract, maxExtensionYears } from "../../engine/offseason/freeagency.ts";
import { teamColor } from "../teamColors.ts";
import LineupEditor from "./LineupEditor.tsx";
import TacticsPanel from "./TacticsPanel.tsx";
import PlayerLink from "../PlayerLink.tsx";
import { PageHead, Seg, Meter, seasonLabel } from "../kit.tsx";

const POS_ORDER: Record<string, number> = { C: 0, LW: 1, RW: 2, D: 3, G: 4 };
const MOOD_TONE: Record<Mood, string> = { Ecstatic: "good-t", Happy: "good-t", Content: "faint", Unhappy: "warn-t", Furious: "bad-t" };

function TeamPicker() {
  const setTeam = useGm((s) => s.setTeam);
  const byConf = ["Eastern", "Western"].map((c) => ({ c, teams: TEAMS.filter((t) => t.conference === c) }));
  return (
    <>
      <PageHead title="Choose your franchise" sub="Pick the club you'll run. You can switch later from the roster page." />
      <div className="cols cols-2">
        {byConf.map(({ c, teams }) => (
          <section key={c} className="sheet">
            <div className="sheet-head"><h2>{c} Conference</h2></div>
            <div className="list" style={{ padding: "0 var(--sp-4)" }}>
              {teams.map((t) => (
                <button key={t.tri} onClick={() => setTeam(t.tri)} className="row" style={{ border: 0, background: "none", cursor: "pointer", textAlign: "left", width: "100%" }}>
                  <span style={{ width: 6, height: 22, borderRadius: 2, background: teamColor(t.tri).primary }} />
                  <span style={{ fontWeight: 500 }}>{t.name}</span>
                  <span className="faint small" style={{ marginLeft: "auto" }}>{t.division}</span>
                </button>
              ))}
            </div>
          </section>
        ))}
      </div>
    </>
  );
}

export default function TeamPage() {
  const teamTri = useGm((s) => s.teamTri);
  const setTeam = useGm((s) => s.setTeam);
  const buyoutPlayer = useGm((s) => s.buyoutPlayer);
  const extendPlayer = useGm((s) => s.extendPlayer);
  const deadCap = useGm((s) => s.deadCap);
  const assignments = useGm((s) => s.assignments);
  const assignPlayer = useGm((s) => s.assignPlayer);
  const SALARY_CAP = useGm((s) => currentCap(s));
  const yearOfCap = useGm((s) => capYear(s));
  // re-render when your lines or tactics change — both feed morale
  useGm((s) => (s.teamTri ? s.lineups[s.teamTri] : undefined));
  useGm((s) => (s.teamTri ? s.tactics[s.teamTri] : undefined));
  const pool = usePlayerPool();
  const [tab, setTab] = useState<"roster" | "lines">("roster");
  const [confirmBuyout, setConfirmBuyout] = useState<number | null>(null);
  const [extendId, setExtendId] = useState<number | null>(null);
  const [extendYears, setExtendYears] = useState(4);
  if (!teamTri) return <TeamPicker />;

  const team = teamByTri(teamTri)!;
  const roster = rosterOf(teamTri, pool).sort((a, b) => (POS_ORDER[a.pos] - POS_ORDER[b.pos]) || b.overall - a.overall);
  const charges = deadCap[teamTri] ?? [];
  const dead = deadCapTotal(charges);
  const split = splitRoster(roster, assignments);
  const minorIds = new Set(split.minors.map((p) => p.id));
  const dressed = dressedSet(split.nhl);
  const nhlRoster = roster.filter((p) => !minorIds.has(p.id));
  const minorsRoster = roster.filter((p) => minorIds.has(p.id));
  const pinnedNhl = roster.filter((p) => assignments[p.id] === "NHL").length;
  const charge = (p: typeof roster[number]) => capCharge(p.contract?.capHit ?? 0, minorIds.has(p.id));
  const buriedRelief = minorsRoster.reduce((s, p) => s + (p.contract?.capHit ?? 0) - charge(p), 0);
  const capUsed = roster.reduce((s, p) => s + charge(p), 0) + dead;
  const morale = myTeamMorale(peekSeason());
  const moods = morale ? roster.map((p) => morale.get(p.id)!).filter(Boolean) : [];
  const avgMood = moods.length ? Math.round(moods.reduce((s, m) => s + m.score, 0) / moods.length) : null;
  const unhappy = moods.filter((m) => m.score < 50).length;
  const tradeReqs = roster.filter((p) => { const m = morale?.get(p.id); return m && wantsTrade(m.score); });
  const devNoteFor = (p: typeof roster[number], inMinors: boolean) => {
    const age = p.age ?? 27;
    if ((p.potential ?? 0) <= p.overall) return null;
    if (inMinors && age <= 21) return { text: "Developing", tone: "good", tip: "Big minutes in the minors: +1 development this year" };
    if (!inMinors && !dressed.has(p.id) && age <= 23) return { text: "Scratch", tone: "warn", tip: "Healthy scratch: development slowed by 1 this year" };
    return null;
  };
  const space = SALARY_CAP - capUsed;

  const confirmP = confirmBuyout != null ? roster.find((p) => p.id === confirmBuyout) : undefined;
  const confirmTerms = confirmP?.contract ? buyoutTerms(confirmP.contract.capHit, confirmP.contract.yearsRemaining, confirmP.age ?? 27) : null;

  const extendP = extendId != null ? roster.find((p) => p.id === extendId) : undefined;
  const extMax = extendP ? maxExtensionYears(extendP.age ?? 27) : 8;
  const extYears = Math.min(extendYears, extMax);
  const extendMorale = extendP ? morale?.get(extendP.id) : undefined;
  const extendMult = extendMorale ? moralePriceMult(extendMorale.score) : 1;
  const extendDeal = extendP && extendMult != null ? withPrice(extensionContract(extendP, extYears, yearOfCap + 1), extendMult) : null;
  const extendAfford = extendP && extendDeal ? (capUsed - charge(extendP)) + extendDeal.capHit <= SALARY_CAP : false;
  const openExtend = (p: typeof roster[number]) => { setConfirmBuyout(null); setExtendYears(Math.min(4, maxExtensionYears(p.age ?? 27))); setExtendId(p.id); };

  const rowFor = (p: typeof roster[number]) => {
    const canBuyout = !!p.contract && p.contract.yearsRemaining >= 1;
    const terms = canBuyout ? buyoutTerms(p.contract!.capHit, p.contract!.yearsRemaining, p.age ?? 27) : null;
    const inMinors = minorIds.has(p.id);
    const dev = devNoteFor(p, inMinors);
    const mo = morale?.get(p.id);
    const moodTip = mo ? `${mo.mood} (${mo.score})\n` + (mo.factors.length ? mo.factors.map((f) => `${f.delta > 0 ? "+" : ""}${f.delta}  ${f.label}`).join("\n") : "No complaints") : "";
    return (
      <tr key={p.id}>
        <td className="l">
          <span className="row" style={{ gap: 6 }}>
            <PlayerLink id={p.id} name={p.name} />
            {assignments[p.id] && <button className="link xs" onClick={() => assignPlayer(p.id, null)} title="You placed this player. Click to let the coach decide.">pinned</button>}
            {dev && <span className={`badge ${dev.tone}`} title={dev.tip}>{dev.text}</span>}
            {mo && wantsTrade(mo.score) && <span className="badge bad" title="Has asked to be traded">Wants out</span>}
          </span>
        </td>
        <td className="l dim">{p.pos}</td>
        <td>{p.age ?? "—"}</td>
        <td className="strong">{p.overall}</td>
        <td className={(p.potential ?? 0) > p.overall ? "good-t" : "dim"}>{p.potential ?? "—"}</td>
        <td title={moodTip} style={{ cursor: mo ? "help" : undefined }}>{mo ? <span className={MOOD_TONE[mo.mood]}>{mo.score}</span> : <span className="dim">—</span>}</td>
        <td>
          {p.contract ? formatCap(p.contract.capHit) : "—"}
          {inMinors && p.contract && charge(p) !== p.contract.capHit && <div className="xs accent-t">counts {formatCap(charge(p))}</div>}
        </td>
        <td>{p.contract?.yearsRemaining ?? "—"}</td>
        <td className="dim">{p.contract?.expiryStatus ?? ""}</td>
        <td>
          <span className={`row row-actions ${extendId === p.id || confirmBuyout === p.id ? "on" : ""}`} style={{ justifyContent: "flex-end", gap: 2 }}>
            {inMinors
              ? <button className="btn btn-sm btn-quiet" onClick={() => assignPlayer(p.id, "NHL")} disabled={pinnedNhl >= NHL_ROSTER_MAX} title="Call up to the NHL roster (the coach sends down the 23rd man)">Call up</button>
              : <button className="btn btn-sm btn-quiet" onClick={() => assignPlayer(p.id, "AHL")} title="Send to the minors (the coach calls up the best minor-leaguer)">Send down</button>}
            {!!p.contract && p.contract.yearsRemaining <= 2 && (
              <button className="btn btn-sm btn-quiet" aria-pressed={extendId === p.id} onClick={() => (extendId === p.id ? setExtendId(null) : openExtend(p))} title="Negotiate a contract extension">Extend</button>
            )}
            {canBuyout && (
              <button className="btn btn-sm btn-quiet danger" onClick={() => { setExtendId(null); setConfirmBuyout(confirmBuyout === p.id ? null : p.id); }} title={`Dead cap ${formatCap(terms!.annualCapHit)}/yr for ${terms!.years} years`}>Buy out</button>
            )}
          </span>
        </td>
      </tr>
    );
  };

  return (
    <>
      <PageHead
        title={team.name}
        sub={`${team.division} Division, ${team.conference} Conference`}
        actions={<>
          <Seg label="View" value={tab} onChange={setTab} options={[{ v: "roster", label: "Roster" }, { v: "lines", label: "Lines & tactics" }]} />
          <button className="btn btn-quiet" onClick={() => setTeam("")}>Change team</button>
        </>}
      />

      <section className="sheet sheet-pad" style={{ marginBottom: "var(--sp-4)" }}>
        <div className="stats" style={{ marginBottom: "var(--sp-3)" }}>
          <div className="stat"><div className="v">{formatCap(capUsed)}</div><div className="k">of {formatCap(SALARY_CAP)} cap, {seasonLabel(yearOfCap)}</div></div>
          <div className="stat"><div className={`v ${space >= 0 ? "" : "bad-t"}`}>{formatCap(Math.abs(space))}</div><div className="k">{space >= 0 ? "cap space" : "over the cap"}</div></div>
          <div className="stat"><div className="v">{nhlRoster.length}<span className="faint" style={{ fontSize: "var(--fs-md)" }}>/{NHL_ROSTER_MAX}</span></div><div className="k">NHL roster</div></div>
          <div className="stat"><div className="v">{minorsRoster.length}</div><div className="k">in the minors</div></div>
          {avgMood != null && <div className="stat"><div className="v">{avgMood}</div><div className="k">room morale{unhappy ? `, ${unhappy} unhappy` : ""}</div></div>}
        </div>
        <Meter pct={(capUsed / SALARY_CAP) * 100} over={capUsed > SALARY_CAP} />
        {(buriedRelief > 0 || charges.length > 0 || tradeReqs.length > 0) && (
          <div className="small muted" style={{ marginTop: "var(--sp-3)", display: "grid", gap: 2 }}>
            {tradeReqs.length > 0 && <div><span className="bad-t" style={{ fontWeight: 600 }}>Trade request{tradeReqs.length > 1 ? "s" : ""}:</span> {tradeReqs.map((p) => p.name).join(", ")}. Hover a player's morale to see why.</div>}
            {buriedRelief > 0 && <div><span className="accent-t" style={{ fontWeight: 600 }}>Buried relief {formatCap(buriedRelief)}.</span> Minor-leaguers count only above {formatCap(BURIED_ALLOWANCE)} each.</div>}
            {charges.length > 0 && <div><span className="warn-t" style={{ fontWeight: 600 }}>Dead cap {formatCap(dead)}:</span> {charges.map((c) => `${c.name} ${formatCap(c.annual)} for ${c.years} yr`).join(", ")}.</div>}
          </div>
        )}
      </section>

      {extendP && extendMult == null && (
        <div className="callout bad" style={{ marginBottom: "var(--sp-4)" }}>
          <span><strong>{extendP.name}</strong> won't negotiate an extension while he's this unhappy ({extendMorale?.factors.filter((f) => f.delta < 0).map((f) => f.label.toLowerCase()).join("; ")}). Fix what's bothering him first.</span>
          <span className="actions"><button className="btn" onClick={() => setExtendId(null)}>Close</button></span>
        </div>
      )}

      {extendP && extendDeal && (
        <div className="callout" style={{ marginBottom: "var(--sp-4)" }}>
          <span>Extend <strong>{extendP.name}</strong> <span className="muted">({extendP.pos}, {extendP.age}, {extendP.overall} overall)</span></span>
          <span className="row">
            <button className="btn btn-sm" aria-label="One year fewer" onClick={() => setExtendYears((y) => Math.max(1, Math.min(extMax, y) - 1))} disabled={extYears <= 1}>−</button>
            <strong style={{ minWidth: 64, textAlign: "center" }}>{extYears} year{extYears === 1 ? "" : "s"}</strong>
            <button className="btn btn-sm" aria-label="One year more" onClick={() => setExtendYears((y) => Math.min(extMax, y + 1))} disabled={extYears >= extMax}>+</button>
          </span>
          <span>
            <strong>{formatCap(extendDeal.capHit)}</strong> a year, <span className="muted">{formatCap(extendDeal.capHit * extYears)} total</span>
            {extendMult != null && extendMult < 1 && <span className="good-t"> with a hometown discount</span>}
            {extendMult != null && extendMult > 1 && <span className="warn-t"> (12% premium: he's unhappy)</span>}
            {!extendAfford && <span className="bad-t"> Doesn't fit under the cap.</span>}
          </span>
          <span className="actions">
            <button className="btn btn-primary" onClick={() => { extendPlayer(extendP.id, extYears, extendMult ?? 1); setExtendId(null); }} disabled={!extendAfford}>Sign extension</button>
            <button className="btn" onClick={() => setExtendId(null)}>Cancel</button>
          </span>
        </div>
      )}

      {confirmP && confirmTerms && (
        <div className="callout bad" style={{ marginBottom: "var(--sp-4)" }}>
          <span>
            Buy out <strong>{confirmP.name}</strong>? You shed {formatCap(confirmP.contract!.capHit)} a year now but carry{" "}
            <strong>{formatCap(confirmTerms.annualCapHit)} of dead cap for {confirmTerms.years} years</strong>. This can't be undone.
          </span>
          <span className="actions">
            <button className="btn btn-danger" onClick={() => { buyoutPlayer(confirmP.id); setConfirmBuyout(null); }}>Buy out contract</button>
            <button className="btn" onClick={() => setConfirmBuyout(null)}>Keep him</button>
          </span>
        </div>
      )}

      {tab === "roster" ? (
        <section className="sheet">
          <div className="tbl-wrap">
            <table className="tbl">
              <thead>
                <tr>
                  <th className="l">Player</th><th className="l">Pos</th><th>Age</th><th>OVR</th><th>POT</th>
                  <th title="Morale: hover a number for the reasons">Morale</th><th>Cap hit</th><th>Years</th><th>Then</th><th />
                </tr>
              </thead>
              <tbody>
                <tr className="group"><td colSpan={10}>NHL roster, {nhlRoster.length} of {NHL_ROSTER_MAX}</td></tr>
                {nhlRoster.map(rowFor)}
                <tr className="group"><td colSpan={10}>Minor-league affiliate, {minorsRoster.length} <span className="faint" style={{ fontWeight: 400, fontFamily: "var(--sans)" }}>(emergency call-ups when injuries leave the NHL club short)</span></td></tr>
                {minorsRoster.map(rowFor)}
              </tbody>
            </table>
          </div>
        </section>
      ) : (
        <div className="stack">
          <div className="cols cols-main">
            <LineupEditor tri={teamTri} part="lines" />
            <TacticsPanel tri={teamTri} />
          </div>
          <LineupEditor tri={teamTri} part="special" />
        </div>
      )}
    </>
  );
}
