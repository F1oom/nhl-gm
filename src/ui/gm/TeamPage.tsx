import { useState } from "react";
import { useGm, usePlayerPool, deadCapTotal, withPrice, currentCap, capYear } from "../store.ts";
import { peekSeason, myTeamMorale } from "../season/seasonSession.ts";
import { moralePriceMult, wantsTrade, MOOD_COLOR } from "../../engine/morale.ts";
import { splitRoster, dressedSet, capCharge, NHL_ROSTER_MAX, BURIED_ALLOWANCE } from "../../engine/minors.ts";
import { TEAMS, rosterOf, teamByTri } from "../league.ts";
import { formatCap, buyoutTerms } from "../../engine/contracts.ts";
import { extensionContract, maxExtensionYears } from "../../engine/offseason/freeagency.ts";
import { teamColor } from "../teamColors.ts";
import LineupEditor from "./LineupEditor.tsx";
import TacticsPanel from "./TacticsPanel.tsx";
import PlayerLink from "../PlayerLink.tsx";

const POS_ORDER: Record<string, number> = { C: 0, LW: 1, RW: 2, D: 3, G: 4 };

function TeamPicker() {
  const setTeam = useGm((s) => s.setTeam);
  return (
    <div style={{ maxWidth: 900, margin: "0 auto", padding: "40px 20px" }}>
      <h1 style={{ fontSize: 26 }}>Choose your franchise</h1>
      <p style={{ color: "var(--muted)" }}>Pick the team you'll manage. You can change it any time.</p>
      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(150px, 1fr))", gap: 10, marginTop: 20 }}>
        {TEAMS.map((t) => (
          <button key={t.tri} onClick={() => setTeam(t.tri)}
            style={{ display: "flex", alignItems: "center", gap: 10, padding: "12px 14px", borderRadius: 10, border: "1px solid #223", background: "var(--panel)", color: "var(--ink)", cursor: "pointer", textAlign: "left" }}>
            <span style={{ width: 10, height: 26, borderRadius: 3, background: teamColor(t.tri).primary }} />
            <span><span style={{ color: "var(--muted)", fontWeight: 700, fontSize: 12 }}>{t.tri}</span><br />{t.short}</span>
          </button>
        ))}
      </div>
    </div>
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
  const sections = [
    { title: "NHL ROSTER", list: nhlRoster, count: `${nhlRoster.length}/${NHL_ROSTER_MAX}` },
    { title: "MINORS", list: minorsRoster, count: `${minorsRoster.length}` },
  ];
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
    if (inMinors && age <= 21) return { text: "developing", color: "#4ad17a", tip: "Big minutes in the minors: +1 development this year" };
    if (!inMinors && !dressed.has(p.id) && age <= 23) return { text: "scratch", color: "#e0a064", tip: "Healthy scratch: development slowed by 1 this year" };
    return null;
  };
  const capPct = Math.min(100, (capUsed / SALARY_CAP) * 100);
  const space = SALARY_CAP - capUsed;
  const color = teamColor(teamTri).primary;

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

  const td: React.CSSProperties = { textAlign: "right", padding: "4px 8px", fontVariantNumeric: "tabular-nums" };
  const th: React.CSSProperties = { textAlign: "right", padding: "6px 8px", color: "var(--muted)", fontSize: 11, fontWeight: 600 };

  return (
    <div style={{ maxWidth: 1180, margin: "0 auto", padding: "20px 20px 60px" }}>
      <header style={{ display: "flex", alignItems: "center", gap: 12, marginBottom: 16 }}>
        <span style={{ width: 12, height: 34, borderRadius: 4, background: color }} />
        <h1 style={{ fontSize: 24, margin: 0 }}>{team.name}</h1>
        <span style={{ color: "var(--muted)", fontSize: 13 }}>{team.division} · {team.conference}</span>
        <button onClick={() => setTeam("")} style={{ marginLeft: "auto", padding: "6px 12px", borderRadius: 8, border: "1px solid #2a3a4a", background: "#1a2430", color: "var(--ink)", cursor: "pointer", fontSize: 13 }}>Change team</button>
      </header>

      {/* cap summary */}
      <div style={{ background: "var(--panel)", borderRadius: 12, border: "1px solid #223", padding: "14px 18px", marginBottom: 16 }}>
        <div style={{ display: "flex", justifyContent: "space-between", fontSize: 13, marginBottom: 8 }}>
          <span><strong>{formatCap(capUsed)}</strong> <span style={{ color: "var(--muted)" }}>used of {formatCap(SALARY_CAP)} ({yearOfCap}–{String((yearOfCap + 1) % 100).padStart(2, "0")} cap)</span></span>
          <span style={{ color: space >= 0 ? "#4ad17a" : "#e06464" }}>{space >= 0 ? formatCap(space) + " space" : formatCap(-space) + " over"} · {nhlRoster.length}/{NHL_ROSTER_MAX} NHL · {minorsRoster.length} minors</span>
        </div>
        <div style={{ height: 8, borderRadius: 4, background: "#0d141c", overflow: "hidden" }}>
          <div style={{ width: `${capPct}%`, height: "100%", background: capUsed > SALARY_CAP ? "#e06464" : color }} />
        </div>
        {avgMood != null && (
          <div style={{ marginTop: 10, fontSize: 11.5, color: "var(--muted)" }}>
            <span style={{ color: "var(--ink)", fontWeight: 600 }}>Room morale {avgMood}</span>
            {unhappy > 0 && <span style={{ color: "#e0a064" }}> · {unhappy} unhappy</span>}
            {tradeReqs.length > 0 && <span style={{ color: "#e06464" }}> · ⚠ trade request{tradeReqs.length > 1 ? "s" : ""}: {tradeReqs.map((p) => p.name).join(", ")}</span>}
            <span> — hover a player's mood to see why. Happy players play better and sign cheaper.</span>
          </div>
        )}
        {buriedRelief > 0 && (
          <div style={{ marginTop: 10, fontSize: 11.5, color: "var(--muted)" }}>
            <span style={{ color: "#5aa8ff", fontWeight: 600 }}>Buried relief {formatCap(buriedRelief)}</span>
            {" — "}minor-leaguers count only above {formatCap(BURIED_ALLOWANCE)} each
          </div>
        )}
        {charges.length > 0 && (
          <div style={{ marginTop: 10, fontSize: 11.5, color: "var(--muted)" }}>
            <span style={{ color: "#e0a064", fontWeight: 600 }}>Dead cap {formatCap(dead)}</span>
            {" — "}
            {charges.map((c, i) => (
              <span key={c.id}>{i > 0 && ", "}{c.name} {formatCap(c.annual)} ({c.years}y)</span>
            ))}
          </div>
        )}
      </div>

      {extendP && extendMult == null && (
        <div style={{ background: "#241a1a", border: "1px solid #9e3f3f", borderRadius: 12, padding: "12px 16px", marginBottom: 16, display: "flex", alignItems: "center", gap: 12 }}>
          <span style={{ fontSize: 13.5 }}>😠 <strong>{extendP.name}</strong> refuses to talk extension — he's furious ({extendMorale?.factors.filter((f) => f.delta < 0).map((f) => f.label.toLowerCase()).join("; ")}). Fix what's bothering him first.</span>
          <button onClick={() => setExtendId(null)} style={{ marginLeft: "auto", padding: "7px 14px", borderRadius: 8, border: "1px solid #2a3a4a", background: "transparent", color: "var(--muted)", cursor: "pointer", fontSize: 13 }}>Close</button>
        </div>
      )}

      {extendP && extendDeal && (
        <div style={{ background: "#16231b", border: "1px solid #2f9e5e", borderRadius: 12, padding: "12px 16px", marginBottom: 16, display: "flex", alignItems: "center", gap: 14, flexWrap: "wrap" }}>
          <span style={{ fontSize: 13.5 }}>Extend <strong>{extendP.name}</strong> <span style={{ color: "var(--muted)" }}>({extendP.pos}, {extendP.age}, {extendP.overall} OVR)</span></span>
          <span style={{ display: "inline-flex", alignItems: "center", gap: 8 }}>
            <button onClick={() => setExtendYears((y) => Math.max(1, Math.min(extMax, y) - 1))} disabled={extYears <= 1}
              style={{ width: 26, height: 26, borderRadius: 6, border: "1px solid #2a3a4a", background: "#1a2430", color: "var(--ink)", cursor: extYears <= 1 ? "not-allowed" : "pointer", fontSize: 15 }}>−</button>
            <span style={{ minWidth: 86, textAlign: "center", fontSize: 13 }}><strong>{extYears}</strong> year{extYears === 1 ? "" : "s"}</span>
            <button onClick={() => setExtendYears((y) => Math.min(extMax, y + 1))} disabled={extYears >= extMax}
              style={{ width: 26, height: 26, borderRadius: 6, border: "1px solid #2a3a4a", background: "#1a2430", color: "var(--ink)", cursor: extYears >= extMax ? "not-allowed" : "pointer", fontSize: 15 }}>+</button>
          </span>
          <span style={{ fontSize: 13 }}>
            <strong>{formatCap(extendDeal.capHit)}</strong>/yr · <span style={{ color: "var(--muted)" }}>{formatCap(extendDeal.capHit * extYears)} total</span>
            {extendMult != null && extendMult < 1 && <span style={{ color: "#4ad17a", marginLeft: 8 }}>hometown discount (he's happy)</span>}
            {extendMult != null && extendMult > 1 && <span style={{ color: "#e0a064", marginLeft: 8 }}>+12% — he's unhappy</span>}
            {!extendAfford && <span style={{ color: "#e06464", marginLeft: 8 }}>over the cap</span>}
          </span>
          <span style={{ marginLeft: "auto", display: "flex", gap: 8 }}>
            <button onClick={() => { extendPlayer(extendP.id, extYears, extendMult ?? 1); setExtendId(null); }} disabled={!extendAfford}
              style={{ padding: "7px 14px", borderRadius: 8, border: "none", background: extendAfford ? "#2f9e5e" : "#2a3a4a", color: "#fff", cursor: extendAfford ? "pointer" : "not-allowed", fontSize: 13, fontWeight: 700 }}>Sign extension</button>
            <button onClick={() => setExtendId(null)}
              style={{ padding: "7px 14px", borderRadius: 8, border: "1px solid #2a3a4a", background: "transparent", color: "var(--muted)", cursor: "pointer", fontSize: 13 }}>Cancel</button>
          </span>
        </div>
      )}

      {confirmP && confirmTerms && (
        <div style={{ background: "#241a1a", border: "1px solid #9e3f3f", borderRadius: 12, padding: "12px 16px", marginBottom: 16, display: "flex", alignItems: "center", gap: 12, flexWrap: "wrap" }}>
          <span style={{ fontSize: 13.5 }}>
            Buy out <strong>{confirmP.name}</strong>? You shed {formatCap(confirmP.contract!.capHit)}/yr now, but carry{" "}
            <span style={{ color: "#e0a064", fontWeight: 600 }}>{formatCap(confirmTerms.annualCapHit)} dead cap for {confirmTerms.years} years</span>. This can't be undone.
          </span>
          <span style={{ marginLeft: "auto", display: "flex", gap: 8 }}>
            <button onClick={() => { buyoutPlayer(confirmP.id); setConfirmBuyout(null); }}
              style={{ padding: "7px 14px", borderRadius: 8, border: "none", background: "#9e3f3f", color: "#fff", cursor: "pointer", fontSize: 13, fontWeight: 700 }}>Confirm buyout</button>
            <button onClick={() => setConfirmBuyout(null)}
              style={{ padding: "7px 14px", borderRadius: 8, border: "1px solid #2a3a4a", background: "transparent", color: "var(--muted)", cursor: "pointer", fontSize: 13 }}>Cancel</button>
          </span>
        </div>
      )}

      <div style={{ display: "grid", gridTemplateColumns: "minmax(0, 1fr) minmax(0, 1.15fr)", gap: 16, alignItems: "start" }}>
        {/* roster */}
        <div style={{ background: "var(--panel)", borderRadius: 12, border: "1px solid #223", padding: "12px 14px", overflowX: "auto" }}>
          <h3 style={{ fontSize: 13, letterSpacing: 1, color: "var(--muted)", margin: "0 0 8px" }}>ROSTER</h3>
          <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 12.5 }}>
            <thead>
              <tr>
                <th style={{ ...th, textAlign: "left" }}>Player</th>
                <th style={th}>Mood</th><th style={th}>Pos</th><th style={th}>Age</th>
                <th style={{ ...th, color: "var(--ink)" }}>OVR</th><th style={th}>POT</th>
                <th style={th}>Cap Hit</th><th style={th}>Yrs</th><th style={th}>Exp</th>
                <th style={th}></th>
              </tr>
            </thead>
            <tbody>
              {sections.flatMap(({ title, list, count }) => [
                <tr key={title}>
                  <td colSpan={10} style={{ padding: "12px 8px 4px", fontSize: 11, letterSpacing: 1, fontWeight: 700, color: "var(--muted)" }}>
                    {title} <span style={{ color: "#567" }}>{count}</span>
                    {title === "MINORS" && <span style={{ color: "#567", fontWeight: 500, letterSpacing: 0 }}> — emergency call-ups when injuries leave the NHL club short</span>}
                  </td>
                </tr>,
                ...list.map((p) => {
                const canBuyout = !!p.contract && p.contract.yearsRemaining >= 1;
                const terms = canBuyout ? buyoutTerms(p.contract!.capHit, p.contract!.yearsRemaining, p.age ?? 27) : null;
                const inMinors = minorIds.has(p.id);
                const devNote = devNoteFor(p, inMinors);
                return (
                <tr key={p.id} style={{ borderTop: "1px solid #182230", opacity: inMinors ? 0.85 : 1 }}>
                  <td style={{ padding: "4px 8px" }}>
                    <PlayerLink id={p.id} name={p.name} />
                    {assignments[p.id] && <button onClick={() => assignPlayer(p.id, null)} title="You placed this player — click to let the coach decide" style={{ marginLeft: 5, border: "none", background: "none", cursor: "pointer", fontSize: 10, padding: 0 }}>📌</button>}
                    {devNote && <span title={devNote.tip} style={{ marginLeft: 6, fontSize: 10, color: devNote.color, border: `1px solid ${devNote.color}55`, borderRadius: 4, padding: "0 4px" }}>{devNote.text}</span>}
                  </td>
                  <td style={td}>{(() => {
                    const mo = morale?.get(p.id);
                    if (!mo) return "—";
                    const tip = `${mo.mood} (${mo.score})\n` + (mo.factors.length ? mo.factors.map((f) => `${f.delta > 0 ? "+" : ""}${f.delta}  ${f.label}`).join("\n") : "No complaints") + (wantsTrade(mo.score) ? "\n⚠ Has asked to be traded" : "");
                    return <span title={tip} style={{ color: MOOD_COLOR[mo.mood], cursor: "help", whiteSpace: "nowrap" }}>● {mo.score}{wantsTrade(mo.score) && " ⚠"}</span>;
                  })()}</td>
                  <td style={{ ...td, color: "var(--muted)" }}>{p.pos}</td>
                  <td style={td}>{p.age ?? "—"}</td>
                  <td style={{ ...td, fontWeight: 800 }}>{p.overall}</td>
                  <td style={{ ...td, color: (p.potential ?? 0) > p.overall ? "#4ad17a" : "var(--muted)" }}>{p.potential ?? "—"}</td>
                  <td style={td}>
                    {p.contract ? formatCap(p.contract.capHit) : "—"}
                    {inMinors && p.contract && <div style={{ fontSize: 10, color: "#5aa8ff" }}>counts {formatCap(charge(p))}</div>}
                  </td>
                  <td style={td}>{p.contract?.yearsRemaining ?? "—"}</td>
                  <td style={{ ...td, color: "var(--muted)" }}>{p.contract?.expiryStatus ?? ""}</td>
                  <td style={{ ...td, whiteSpace: "nowrap" }}>
                    {inMinors ? (
                      <button onClick={() => assignPlayer(p.id, "NHL")} disabled={pinnedNhl >= NHL_ROSTER_MAX} title="Call up to the NHL roster (the coach sends down the 23rd man)"
                        style={{ padding: "2px 8px", borderRadius: 6, border: "1px solid #2a3a4a", background: "transparent", color: "#5aa8ff", cursor: "pointer", fontSize: 11, marginRight: 5 }}>Call up</button>
                    ) : (
                      <button onClick={() => assignPlayer(p.id, "AHL")} title="Send to the minors (the coach calls up the best minor-leaguer to fill the spot)"
                        style={{ padding: "2px 8px", borderRadius: 6, border: "1px solid #2a3a4a", background: "transparent", color: "var(--muted)", cursor: "pointer", fontSize: 11, marginRight: 5 }}>Send down</button>
                    )}
                    {!!p.contract && p.contract.yearsRemaining <= 2 && (
                      <button onClick={() => (extendId === p.id ? setExtendId(null) : openExtend(p))} title="Negotiate a contract extension"
                        style={{ padding: "2px 8px", borderRadius: 6, border: `1px solid ${extendId === p.id ? "#2f9e5e" : "#2a3a4a"}`, background: extendId === p.id ? "#17241b" : "transparent", color: "#5ec98a", cursor: "pointer", fontSize: 11, marginRight: 5 }}>Extend</button>
                    )}
                    {canBuyout && (
                      <button onClick={() => setConfirmBuyout(confirmBuyout === p.id ? null : p.id)} title={`Dead cap ${formatCap(terms!.annualCapHit)}/yr for ${terms!.years}y`}
                        style={{ padding: "2px 8px", borderRadius: 6, border: `1px solid ${confirmBuyout === p.id ? "#9e3f3f" : "#3a2a2a"}`, background: confirmBuyout === p.id ? "#2a1a1a" : "transparent", color: "#c98a6a", cursor: "pointer", fontSize: 11 }}>Buy out</button>
                    )}
                  </td>
                </tr>
                );
              })])}
            </tbody>
          </table>
        </div>

        <div style={{ display: "grid", gap: 16, minWidth: 0 }}>
          <TacticsPanel tri={teamTri} />
          <LineupEditor tri={teamTri} />
        </div>
      </div>
    </div>
  );
}
