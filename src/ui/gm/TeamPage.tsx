import { signed } from "../format.ts";
import { useEffect, useMemo, useState } from "react";

type RosterKey = "name" | "pos" | "age" | "ovr" | "pot" | "morale" | "cap" | "years";
import { ord } from "../../engine/rankings.ts";
import { useGm, usePlayerPool, deadCapTotal, currentCap, capYear, waiverStatusFor, staffFor } from "../store.ts";
import { useRosterMove } from "../RosterMove.tsx";
import { currentDay, injuredSet } from "../../engine/season/season.ts";
import { peekSeason, myTeamMorale, freshLeague, leagueUnderway } from "../season/seasonSession.ts";
import { clubOutlooks } from "../ownerOffice.ts";
import { moralePriceMult, wantsTrade, moodTone } from "../../engine/morale.ts";
import { useNav, leavePage, type TeamTab } from "../nav.ts";
import { showOnPage } from "../showOnPage.ts";
import { splitRoster, activeCount, onReserve, dressedIn, capCharge, teamCapCharge, onLtir, NHL_ROSTER_MAX, BURIED_ALLOWANCE } from "../../engine/minors.ts";
import { ahlLine, ahlForm } from "../ahlSession.ts";
import { TEAMS, LEAGUE, rosterOf, teamByTri, allPlayers } from "../league.ts";
import { formatCap, buyoutTerms } from "../../engine/contracts.ts";
import LineupEditor from "./LineupEditor.tsx";
import TacticsPanel from "./TacticsPanel.tsx";
import PlayerLink from "../PlayerLink.tsx";
import Negotiation from "./Negotiation.tsx";
import HoldoutPanel from "./HoldoutPanel.tsx";
import Traits from "../Traits.tsx";
import FranchiseHistory from "../FranchiseHistory.tsx";
import { CaptaincyPanel, ChemistryPanel } from "./Leadership.tsx";
import { captaincyFor } from "../store.ts";
import { chemistryLabel } from "../../engine/chemistry.ts";
import { PageHead, Seg, Meter, SortTh, useSort, sortRows, seasonLabel } from "../kit.tsx";
import TeamLogo from "../TeamLogo.tsx";
import Confirm from "../Confirm.tsx";
import { readCareers, startNewCareer, cancelNewCareer, wayBack, type CareerEntry } from "../careers.ts";
import { downloadBackup } from "../backup.ts";
import { shelfKept } from "../saveStore.ts";
import { autoLineupFor } from "../../engine/roster.ts";
import { activeInjuries } from "../../engine/season/season.ts";
import { suspendedIds } from "../../engine/season/safety.ts";
import type { Lineup } from "../../engine/types.ts";
import type { SeasonPlayerStat } from "../../engine/season/types.ts";
import { usePhone } from "../usePhone.ts";

const POS_ORDER: Record<string, number> = { C: 0, LW: 1, RW: 2, D: 3, G: 4 };

/** Leaving your club: this career is put away, whole, and a new one starts in a league of its own. */
function ChangeTeam({ name, onClose }: { name: string; onClose: () => void }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const kept = shelfKept();
  const leave = () => {
    setBusy(true); setError(null);
    startNewCareer().then(() => window.location.reload(), () => { setError("Your career couldn’t be put away just now, so nothing has changed. Try again."); setBusy(false); });
  };
  return (
    <Confirm title={`Leave the ${name}?`} yes={kept ? "Start a new career" : "Replace this career"} no="Stay" danger={!kept} busy={busy} onYes={leave} onNo={onClose}>
      {kept
        ? <p>You’ll start a new career with another club, from opening day. This one stays saved: it’s under Load career on the main menu, and in Settings.</p>
        : <p>This browser keeps only one career, so a new one takes the place of this one. Download a backup first if you want to keep it.</p>}
      {!kept && <p><button className="btn btn-sm" onClick={downloadBackup}>Download a backup</button></p>}
      {error && <p className="bad-t" role="alert">{error}</p>}
    </Confirm>
  );
}

function TeamPicker() {
  const setTeam = useGm((s) => s.setTeam);
  const openMenu = useNav((s) => s.openMenu);
  const [back, setBack] = useState<CareerEntry | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const underway = leagueUnderway();
  useEffect(() => { if (shelfKept()) readCareers().then((c) => setBack(wayBack(c)), () => {}); }, []);
  const run = (fn: () => Promise<void>) => {
    setBusy(true); setError(null);
    fn().then(() => window.location.reload(), (e) => { setError(e instanceof Error && e.message ? e.message : "That didn’t work. Try again."); setBusy(false); });
  };
  const pool = usePlayerPool();
  const outlook = useMemo(() => clubOutlooks(useGm.getState()), [pool]);
  const byConf = ["Eastern", "Western"].map((c) => ({ c, teams: TEAMS.filter((t) => t.conference === c) }));
  return (
    <>
      <PageHead title="Choose your franchise" sub="Pick the club you’ll run. You can start another career whenever you like; this one stays saved."
        actions={back
          ? <button className="btn" disabled={busy} onClick={() => run(cancelNewCareer)}>{back.club ? `Back to the ${back.club}` : "Back to your last career"}</button>
          : <button className="btn" onClick={openMenu}>Main menu</button>} />
      {error && <div className="callout bad" role="alert" style={{ marginBottom: "var(--sp-4)" }}>{error}</div>}
      {underway && (
        <div className="callout warn" style={{ marginBottom: "var(--sp-4)" }}>
          <span>This league is already under way. Pick your old club to carry on with it, or start a new career from opening day.</span>
          {shelfKept() && <span className="actions"><button className="btn" disabled={busy} onClick={() => run(() => startNewCareer())}>Start a new career</button></span>}
        </div>
      )}
      <div className="cols cols-2">
        {byConf.map(({ c, teams }) => (
          <section key={c} className="sheet">
            <div className="sheet-head"><h2>{c} Conference</h2></div>
            <div className="list" style={{ padding: "0 var(--edge)" }}>
              <div className="pick-row pick-head" aria-hidden><span /><span>Club</span><span className="n">Roster</span><span className="n">Cap space</span><span className="pick-goal">The owner wants you to</span></div>
              {teams.map((t) => {
                const o = outlook[t.tri];
                const room = o.space >= 0 ? formatCap(o.space) : `${formatCap(-o.space)} over`;
                return (
                <button key={t.tri} disabled={busy} onClick={() => { setTeam(t.tri); freshLeague(); }} className="pick-row">
                  <TeamLogo tri={t.tri} size={26} />
                  <span className="pick-name"><b>{t.name}</b><span className="small dim"><span className="pick-phone">Roster {ord(o.rank)} of 32, {o.space >= 0 ? `${room} in cap space` : `${room} the cap`}. {o.goal}.</span><span className="pick-wide">{t.division}</span></span></span>
                  <span className="n pick-wide"><span className="sr-only">Roster ranked </span>{ord(o.rank)}</span>
                  <span className={`n pick-wide${o.space < 0 ? " bad-t" : ""}`}><span className="sr-only">Cap space </span>{room}</span>
                  <span className="pick-wide pick-goal"><span className="sr-only">The owner wants you to </span>{o.goal}</span>
                </button>
                );
              })}
            </div>
          </section>
        ))}
      </div>
    </>
  );
}

/** Each player's job in the lineup: "L1 C", "P2 LD", "Starter"... (empty if he isn't in it). */
function rolesOf(l: Lineup): Map<number, { label: string; rank: number; special: string[] }> {
  const m = new Map<number, { label: string; rank: number; special: string[] }>();
  l.forwardLines.forEach((line, i) => line.forEach((id, j) => { if (id != null) m.set(id, { label: `L${i + 1} ${["LW", "C", "RW"][j]}`, rank: i * 3 + j, special: [] }); }));
  l.defensePairs.forEach((pair, i) => pair.forEach((id, j) => { if (id != null) m.set(id, { label: `P${i + 1} ${["LD", "RD"][j]}`, rank: 20 + i * 2 + j, special: [] }); }));
  if (l.starter != null) m.set(l.starter, { label: "Starter", rank: 30, special: [] });
  if (l.backup != null) m.set(l.backup, { label: "Backup", rank: 31, special: [] });
  const tag = (ids: number[] | undefined, t: string) => (ids ?? []).forEach((id) => m.get(id)?.special.push(t));
  tag(l.powerPlay1, "PP1"); tag(l.powerPlay2, "PP2"); tag(l.penaltyKill1, "PK1"); tag(l.penaltyKill2, "PK2");
  return m;
}
/** A rating as a colored chip: elite, top-line, regular, depth. */
const ovrTier = (o: number) => (o >= 90 ? "elite" : o >= 82 ? "top" : o >= 72 ? "reg" : "depth");
const GROUPS: { key: "F" | "D" | "G"; label: string }[] = [{ key: "F", label: "Forwards" }, { key: "D", label: "Defence" }, { key: "G", label: "Goalies" }];
const groupOf = (pos: string) => (pos === "G" ? "G" : pos === "D" ? "D" : "F");

const NONE_HOLD: Record<number, import("../store.ts").Holdout> = {};
const NONE_DEM: Record<number, import("../store.ts").Demand> = {};

export default function TeamPage() {
  const phone = usePhone();
  const teamTri = useGm((s) => s.teamTri);
  const [leaving, setLeaving] = useState(false);
  const buyoutPlayer = useGm((s) => s.buyoutPlayer);
  const deadCap = useGm((s) => s.deadCap);
  const assignments = useGm((s) => s.assignments);
  const assignPlayer = useGm((s) => s.assignPlayer);
  const openMove = useRosterMove((s) => s.open);
  const rosterLock = useGm((s) => s.rosterLock);
  const waivers = useGm((s) => s.waivers);
  const clearedWaivers = useGm((s) => s.clearedWaivers);
  const careers = useGm((s) => s.careers);
  const seasonYear = useGm((s) => s.seasonYear);
  const offseasonNow = useGm((s) => !!s.draft || !!s.fa);
  const SALARY_CAP = useGm((s) => currentCap(s));
  const holdouts = useGm((st) => st.holdouts ?? NONE_HOLD);
  const demands = useGm((st) => st.demands ?? NONE_DEM);
  const yearOfCap = useGm((s) => capYear(s));
  // re-render when your lines or tactics change — both feed morale
  useGm((s) => (s.teamTri ? s.lineups[s.teamTri] : undefined));
  useGm((s) => (s.teamTri ? s.tactics[s.teamTri] : undefined));
  const pool = usePlayerPool();
  const [tab, setTab] = useState<TeamTab>(() => useNav.getState().teamTab ?? "roster");
  const [confirmBuyout, setConfirmBuyout] = useState<number | null>(null);
  const [extendId, setExtendId] = useState<number | null>(null);
  const [sort, toggleSort] = useSort<RosterKey>({ key: null, desc: true }, true);
  if (!teamTri) return <TeamPicker />;

  const team = teamByTri(teamTri)!;
  const roster = rosterOf(teamTri, pool).sort((a, b) => (POS_ORDER[a.pos] - POS_ORDER[b.pos]) || b.overall - a.overall);
  const charges = deadCap[teamTri] ?? [];
  const dead = deadCapTotal(charges);
  const split = splitRoster(roster, assignments);
  const minorIds = new Set(split.minors.map((p) => p.id));
  const nhlRoster = roster.filter((p) => !minorIds.has(p.id));
  const minorsRoster = roster.filter((p) => minorIds.has(p.id));
  const waiting = new Set(waivers.filter((w) => w.from === teamTri && w.replacement != null).map((w) => w.replacement!));
  // what he counts against the cap, by the same rule as the team total (teamCapCharge): LTIR relief first, then the buried part
  const charge = (p: typeof roster[number]) => (p.ltirRelief != null ? Math.max(0, (p.contract?.capHit ?? 0) - p.ltirRelief) : onLtir(p) ? 0 : capCharge(p.contract?.capHit ?? 0, minorIds.has(p.id)));
  const buriedRelief = minorsRoster.reduce((s, p) => s + (p.contract?.capHit ?? 0) - charge(p), 0);
  const capUsed = teamCapCharge(roster, minorIds) + dead; // LTIR relief included, as everywhere else
  const morale = myTeamMorale(peekSeason());
  const moods = morale ? roster.map((p) => morale.get(p.id)!).filter(Boolean) : [];
  const avgMood = moods.length ? Math.round(moods.reduce((s, m) => s + m.score, 0) / moods.length) : null;
  const unhappy = moods.filter((m) => m.score < 50).length;
  const tradeReqs = roster.filter((p) => { const m = morale?.get(p.id); return m && wantsTrade(m.score); });
  const devNoteFor = (p: typeof roster[number], inMinors: boolean) => {
    const age = p.age ?? 27;
    if ((p.potential ?? 0) <= p.overall) return null;
    if (inMinors && age <= 21) return { text: "Developing", tone: "good", tip: "Big minutes in the minors: +1 development this year" };
    if (!inMinors && !dressed.has(p.id) && !outTonight.has(p.id) && age <= 23) return { text: "Scratch", tone: "warn", tip: "Healthy scratch: development slowed by 1 this year" };
    return null;
  };
  const space = SALARY_CAP - capUsed;
  const seasonNow = peekSeason();
  const players = allPlayers(pool);
  // no lineup of yours: the coach’s, built around who’s hurt or suspended tonight (as the lines editor and game night have it)
  const outTonight = seasonNow && seasonNow.year === seasonYear && seasonNow.phase !== "complete" ? new Set([...injuredSet(seasonNow, currentDay(seasonNow)), ...suspendedIds(seasonNow.suspensions)]) : new Set<number>();
  const lineup = useGm.getState().lineups[teamTri] ?? autoLineupFor(players, teamTri, new Set([...minorIds, ...outTonight]));
  const roles = rolesOf(lineup);
  const dressed = dressedIn(lineup); // (as your lines have it, not the coach's idea of the best 20)
  const statOf = (id: number): SeasonPlayerStat | undefined => (seasonNow && seasonNow.year === seasonYear ? seasonNow.playerStats[id] : undefined);
  const rec = seasonNow?.year === seasonYear ? seasonNow.records[teamTri] : undefined;
  const divTeams = LEAGUE.teams.filter((t) => t.division === team.division).map((t) => seasonNow?.records[t.tri]).filter(Boolean).sort((a, b) => b!.pts - a!.pts || a!.gp - b!.gp);
  const divRank = divTeams.findIndex((r) => r!.tri === teamTri) + 1;
  const form: string[] = [];
  if (seasonNow && seasonNow.year === seasonYear) for (let i = Math.min(seasonNow.nextGame, seasonNow.schedule.length) - 1; i >= 0 && form.length < 5; i--) {
    const g = seasonNow.schedule[i];
    if (g.result && (g.homeTri === teamTri || g.awayTri === teamTri)) form.unshift(g.result.winner === teamTri ? "w" : g.result.endedIn === "REG" ? "l" : "o");
  }
  const hurt = seasonNow && seasonNow.year === seasonYear ? activeInjuries(seasonNow).filter((i) => i.team === teamTri) : [];
  const hurtIds = new Set(hurt.map((i) => i.playerId));
  const banned = seasonNow && seasonNow.year === seasonYear ? suspendedIds(seasonNow.suspensions) : new Set<number>();
  const expiring = roster.filter((p) => p.contract && p.contract.yearsRemaining <= 1 && !p.contract.unsigned && !p.contract.extension);
  const coach = staffFor(useGm.getState(), teamTri).head;

  const confirmP = confirmBuyout != null ? roster.find((p) => p.id === confirmBuyout) : undefined;
  const confirmTerms = confirmP?.contract ? buyoutTerms(confirmP.contract.capHit, confirmP.contract.yearsRemaining, confirmP.age ?? 27) : null;

  const extendP = extendId != null ? roster.find((p) => p.id === extendId) : undefined;
  const extendMorale = extendP ? morale?.get(extendP.id) : undefined;
  const extendMult = extendMorale ? moralePriceMult(extendMorale.score) : 1;
  const openExtend = (p: typeof roster[number]) => { setConfirmBuyout(null); setExtendId(p.id); };

  const season = peekSeason();
  // waivers apply once the regular season is under way, not in training camp or the offseason
  const waiverSeason = !offseasonNow && !!season && season.year === seasonYear && season.phase === "regular" && season.nextGame > 0;
  const locked = rosterLock?.year === seasonYear && !offseasonNow;
  const today = season && season.year === seasonYear ? currentDay(season) : 0;
  const onWire = new Set(waivers.filter((w) => w.from === teamTri).map((w) => w.playerId));
  const letters = captaincyFor(useGm.getState(), teamTri, roster);
  const chem = useGm.getState().chemistry;
  const chemValue = chem.year === seasonYear ? chem.value : 50;
  const rosterValue = (p: typeof roster[number], k: RosterKey): number | string | null => k === "name" ? p.name.split(" ").slice(1).join(" ") || p.name
    : k === "pos" ? POS_ORDER[p.pos] : k === "age" ? p.age ?? null : k === "ovr" ? p.overall : k === "pot" ? p.potential ?? p.overall
    : k === "morale" ? morale?.get(p.id)?.score ?? null : k === "cap" ? p.contract?.capHit ?? null : p.contract?.yearsRemaining ?? null;
  // on a phone the name and the rating come first
  const roleHead = <th className="l" title="His place in your lineup (set it under Lines & Tactics)">Role</th>;
  const nameHead = <SortTh label="Player" className="l" active={sort.key === "name"} desc={sort.desc} onSort={() => toggleSort("name", false)} />;
  const ovrHead = <SortTh label="OVR" active={sort.key === "ovr"} desc={sort.desc} onSort={() => toggleSort("ovr", true)} />;
  const rowFor = (p: typeof roster[number]) => {
    const canBuyout = !!p.contract && p.contract.yearsRemaining >= 1 && !hurtIds.has(p.id); // the CBA doesn't allow buying out an injured player
    const terms = canBuyout ? buyoutTerms(p.contract!.capHit, p.contract!.yearsRemaining, p.age ?? 27) : null;
    const inMinors = minorIds.has(p.id);
    const dev = devNoteFor(p, inMinors);
    const mo = morale?.get(p.id);
    const moodTip = mo ? `${mo.mood} (${mo.score})\n` + (mo.factors.length ? mo.factors.map((f) => `${signed(f.delta)}  ${f.label}`).join("\n") : "No complaints") : "";
    const role = <td className="l role-cell">{(() => { const r = roles.get(p.id); if (hurtIds.has(p.id)) return <span className="bad-t" title={onReserve(p) ? "On injured reserve: he doesn’t take one of the 23 roster spots" : undefined}>{p.ltirRelief != null || onLtir(p) ? "On LTIR" : p.injury ? "On IR" : "Injured"}</span>; if (banned.has(p.id)) { const left = seasonNow?.suspensions?.find((x) => x.playerId === p.id && x.left > 0)?.left ?? 0; return <span className="bad-t" title={`Suspended by the Department of Player Safety: ${left} more game${left === 1 ? "" : "s"}`}>Suspended ({left})</span>; } if (inMinors) return <span className="faint">Minors</span>; if (!r) return <span className="warn-t" title="Healthy scratch: not in your lineup">Scratch</span>; return <>{r.label}{r.special.length > 0 && <span className="faint"> {r.special.join(" ")}</span>}</>; })()}</td>;
    const ovr = <td><span className={`ovr ${ovrTier(p.overall)}`}>{p.overall}</span></td>;
    return (
      <tr key={p.id}>
        {!phone && role}
        <td className="l">
          <span className="row" style={{ gap: 6 }}>
            <PlayerLink id={p.id} name={p.name} />
            {letters.captain === p.id && <span className="badge accent" title="Captain">C</span>}
            {letters.alternates.includes(p.id) && <span className="badge" title="Alternate captain">A</span>}
            {assignments[p.id] && !locked && <button className="link xs" onClick={() => assignPlayer(p.id, null)} title="You placed this player. Click to let the coach decide.">pinned</button>}
            {dev && <span className={`badge ${dev.tone}`} title={dev.tip}>{dev.text}</span>}
            <Traits p={p} />
            {holdouts[p.id] ? <span className="badge bad" title="See Standoffs above">{holdouts[p.id].kind === "suspended" ? "Suspended" : holdouts[p.id].kind === "rfa" ? "Unsigned" : holdouts[p.id].kind === "ineligible" ? "Out for season" : "Holding out"}</span>
              : demands[p.id] ? <span className="badge warn" title="He’s told you he won’t re-sign">Won’t re-sign</span>
              : mo && wantsTrade(mo.score) && <span className="badge bad" title="Has asked to be traded">Wants out</span>}
            {onWire.has(p.id) && <span className="badge warn" title="Other teams can claim him until the next day is played">On waivers</span>}
          </span>
        </td>
        {phone && <>{ovr}{role}</>}
        <td className="l dim">{p.pos}</td>
        <td>{p.age ?? "-"}</td>
        {!phone && ovr}
        <td className={(p.potential ?? 0) > p.overall ? "good-t" : "dim"}>{p.potential ?? "-"}</td>
        {(() => { const st = statOf(p.id); if (!st || !st.gp) {
            // a minor-leaguer: his AHL line instead, with his last ten games
            const al = minorIds.has(p.id) ? ahlLine(p.id) : null;
            if (!al || !al.gp) return <><td className="dim">-</td><td /><td /></>;
            const f = ahlForm(p.id).reduce((a, b) => a + b, 0);
            return p.pos === "G"
              ? <><td title="AHL games">{al.gp}<span className="faint xs"> AHL</span></td><td className="dim">{al.w}-{al.l}-{al.otl}</td><td title={`AHL save percentage; ${f} goals against in his last ${ahlForm(p.id).length}`}>{al.sa ? (al.sv / al.sa).toFixed(3).replace(/^0/, "") : "-"}</td></>
              : <><td title="AHL games">{al.gp}<span className="faint xs"> AHL</span></td><td className="dim" title="AHL goals-assists">{al.g}-{al.a}</td><td className={f >= 8 ? "good-t strong" : "strong"} title={`AHL points; ${f} in his last ${ahlForm(p.id).length} games`}>{al.p}</td></>;
          }
          return p.pos === "G"
            ? <><td>{st.gp}</td><td className="dim" title="Wins-losses-overtime losses">{st.gWins}-{st.gLosses}-{st.gOtl}</td><td title="Save percentage">{st.shotsAgainst ? (st.saves / st.shotsAgainst).toFixed(3).replace(/^0/, "") : "-"}</td></>
            : <><td>{st.gp}</td><td className="dim" title="Goals-assists">{st.g}-{st.a}</td><td className="strong">{st.p}</td></>; })()}
        <td title={moodTip} style={{ cursor: mo ? "help" : undefined }}>{mo ? <span className={moodTone(mo.score) ? `${moodTone(mo.score)}-t` : undefined}>{mo.score}</span> : <span className="dim">-</span>}</td>
        <td>
          {p.contract ? formatCap(p.contract.capHit) : "-"}
          {p.contract && charge(p) !== p.contract.capHit && <div className="xs accent-t" title={p.ltirRelief != null || onLtir(p) ? "On long-term injured reserve: the relief comes off his cap hit" : "Buried in the minors: only the part above the allowance counts against the cap"}>{charge(p) > 0 ? <>counts {formatCap(charge(p))}</> : "off the cap"}</div>}
        </td>
        <td title={p.contract?.extension ? `Signed an extension: ${p.contract.extension.years} years at ${formatCap(p.contract.extension.capHit)} from next season` : undefined}>{p.contract?.yearsRemaining ?? "-"}{p.contract?.extension && <span className="dim xs"> +{p.contract.extension.years}</span>}</td>
        <td className="dim">{p.contract?.extension ? "Extended" : p.contract?.expiryStatus ?? ""}</td>
        <td>
          <span className={`row row-actions ${extendId === p.id || confirmBuyout === p.id ? "on" : ""}`} style={{ justifyContent: "flex-end", gap: 2 }}>
            {inMinors
              ? (waiting.has(p.id) ? <span className="faint xs" title="He comes up once the player you put on waivers is gone">Coming up</span>
                : <button className="btn btn-sm btn-quiet" onClick={() => openMove("up", p.id)} title="Call up to the NHL roster: you pick who goes down">Call up</button>)
              : onWire.has(p.id) ? null
              : (() => { const st = waiverStatusFor({ careers, clearedWaivers, seasonYear }, p, statOf(p.id)?.gp ?? 0, today); const waive = waiverSeason && st.kind === "needs";
                  if (hurtIds.has(p.id)) return <span className="faint xs" title="An injured player can’t be sent to the minors or waived. The medical room can put him on injured reserve.">Injured</span>;
                  return <button className="btn btn-sm btn-quiet" onClick={() => openMove("down", p.id)} title={`${waiverSeason ? st.tip : "No waivers until the first game."} You pick who comes up.`}>{waive ? "Waive" : "Send down"}</button>; })()}
            {/* the CBA allows an extension only in the last year of a deal (from July 1) */}
            {!!p.contract && p.contract.yearsRemaining === 1 && !p.contract.unsigned && !p.contract.extension && (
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
      <section className="club-head">
        <TeamLogo tri={teamTri} size={72} />
        <div className="club-id">
          <h1>{team.name}</h1>
          <p className="muted">{team.division} Division, {team.conference} Conference</p>
        </div>
        <dl className="club-facts">
          {rec && rec.gp > 0 && <div><dt>Record</dt><dd>{rec.w}-{rec.l}-{rec.otl} <span className="faint">({rec.pts} pts)</span></dd></div>}
          {rec && rec.gp > 0 && divRank > 0 && <div><dt>Standing</dt><dd>{ord(divRank)} in the {team.division}</dd></div>}
          {form.length > 0 && <div><dt>Last {form.length}</dt><dd className="form">{form.map((f, i) => <span key={i} className={f}>{f === "w" ? "W" : f === "l" ? "L" : "OTL"}</span>)}</dd></div>}
          {letters.captain != null && <div><dt>Captain</dt><dd><PlayerLink id={letters.captain} name={roster.find((x) => x.id === letters.captain)?.name ?? ""} /></dd></div>}
          {coach && <div><dt>Head coach</dt><dd>{coach.name}</dd></div>}
        </dl>
        <div className="club-tools">
          <Seg label="View" value={tab} onChange={(t) => leavePage(() => setTab(t))} options={[{ v: "roster", label: "Roster" }, { v: "lines", label: "Lines & Tactics" }, { v: "history", label: "History" }]} />
          <button className="btn btn-quiet" onClick={() => leavePage(() => setLeaving(true))}>Change team</button>
        </div>
      </section>

      {leaving && <ChangeTeam name={team.name} onClose={() => setLeaving(false)} />}
      <HoldoutPanel />
      {extendP && extendMult == null && (
        <div ref={showOnPage} key={`cant-${extendP.id}`} className="callout bad" style={{ marginBottom: "var(--sp-4)" }}>
          <span><strong>{extendP.name}</strong> won’t negotiate an extension while he’s this unhappy ({extendMorale?.factors.filter((f) => f.delta < 0).map((f) => f.label.toLowerCase()).join("; ")}). Fix what’s bothering him first.</span>
          <span className="actions"><button className="btn" onClick={() => setExtendId(null)}>Close</button></span>
        </div>
      )}

      {extendP && extendMult != null && (
        <Negotiation key={`extend-${extendP.id}`} playerId={extendP.id} kind="extend" moodMult={extendMult} onClose={() => setExtendId(null)} />
      )}

      {confirmP && confirmTerms && (
        <div ref={showOnPage} key={`buyout-${confirmP.id}`} className="callout bad" style={{ marginBottom: "var(--sp-4)" }}>
          <span>
            Buy out <strong>{confirmP.name}</strong>? You shed {formatCap(confirmP.contract!.capHit)} a year now but carry{" "}
            <strong>{formatCap(confirmTerms.annualCapHit)} of dead cap for {confirmTerms.years} years</strong>. This can’t be undone.
          </span>
          <span className="actions">
            <button className="btn btn-danger" onClick={() => { buyoutPlayer(confirmP.id); setConfirmBuyout(null); }}>Buy out contract</button>
            <button className="btn" onClick={() => setConfirmBuyout(null)}>Keep him</button>
          </span>
        </div>
      )}

      {tab === "roster" ? (
        <>
          <section className="sheet squad">
            <div className="tbl-wrap">
              <table className="tbl">
                <thead>
                  <tr>
                    {!phone && roleHead}
                    {phone && <>{nameHead}{ovrHead}{roleHead}</>}
                    {([["name", "Player", "l", false], ["pos", "Pos", "l", false], ["age", "Age", "", false], ["ovr", "OVR", "", true], ["pot", "POT", "", true]] as [RosterKey, string, string, boolean][]).filter(([k]) => !phone || (k !== "ovr" && k !== "name")).map(([k, label, cls, firstDesc]) => (
                      <SortTh key={k} label={label} className={cls} active={sort.key === k} desc={sort.desc} onSort={() => toggleSort(k, firstDesc)} title={sort.key === k ? "Click again to flip; a third click returns to lineup order" : undefined} />
                    ))}
                    <th title="Games played this season">GP</th><th title="Goals-assists, or a goalie’s record">G-A</th><th title="Points, or save percentage">P</th>
                    {([["morale", "Morale", "", true], ["cap", "Cap hit", "", true], ["years", "Years", "", true]] as [RosterKey, string, string, boolean][]).map(([k, label, cls, firstDesc]) => (
                      <SortTh key={k} label={label} className={cls} active={sort.key === k} desc={sort.desc} onSort={() => toggleSort(k, firstDesc)} title={k === "morale" ? "Morale: hover a number for the reasons" : undefined} />
                    ))}
                    <th title="What he becomes when his deal runs out: an unrestricted free agent (UFA), who can sign anywhere, or a restricted one (RFA), whose club keeps his rights">Expires as</th><th />
                  </tr>
                </thead>
                <tbody>
                  {GROUPS.map((g) => {
                    const rows = nhlRoster.filter((p) => groupOf(p.pos) === g.key)
                      .sort((a, b) => (roles.get(a.id)?.rank ?? 99) - (roles.get(b.id)?.rank ?? 99) || b.overall - a.overall);
                    if (!rows.length) return null;
                    return [<tr key={g.key} className="group"><td colSpan={15}>{g.label} <span className="faint" style={{ fontWeight: 400 }}>{rows.length}</span></td></tr>, ...sortRows(rows, sort, rosterValue).map(rowFor)];
                  })}
                  <tr className="group"><td colSpan={15}>Minor-league affiliate <span className="faint" style={{ fontWeight: 400 }}>{minorsRoster.length}, called up when injuries leave the NHL club short</span></td></tr>
                  {sortRows(minorsRoster, sort, rosterValue).map(rowFor)}
                </tbody>
              </table>
            </div>
          </section>

          <div className="figures squad-figures">
            <div className="figure static">
              <span className="k">Cap space, {seasonLabel(yearOfCap)}</span>
              <span className={`v ${space < 0 ? "bad-t" : ""}`}>{formatCap(Math.abs(space))}</span>
              <span className="s">{space < 0 ? "over" : "under"} the {formatCap(SALARY_CAP)} cap, {formatCap(capUsed)} used</span>
              <Meter pct={(capUsed / SALARY_CAP) * 100} over={capUsed > SALARY_CAP} />
            </div>
            <div className="figure static"><span className="k">NHL roster</span><span className={`v ${activeCount(nhlRoster) > NHL_ROSTER_MAX ? "bad-t" : ""}`}>{activeCount(nhlRoster)}<span className="faint" style={{ fontSize: 18 }}>/{NHL_ROSTER_MAX}</span></span><span className="s">{nhlRoster.length > activeCount(nhlRoster) ? `and ${nhlRoster.length - activeCount(nhlRoster)} on injured reserve, ` : ""}{minorsRoster.length} in the minors</span></div>
            <div className="figure static" title={unhappy ? "Hover a player’s morale for the reasons" : undefined}><span className="k">Room morale</span><span className="v">{avgMood ?? "-"}</span><span className="s">{unhappy ? `${unhappy} unhappy` : "no complaints"}</span></div>
            <div className="figure static" title="See Lines & Tactics for what’s driving it"><span className="k">Chemistry</span><span className="v">{Math.round(chemValue)}</span><span className="s">{chemistryLabel(chemValue)}</span></div>
            <div className="figure static"><span className="k">Injuries</span><span className={`v ${hurt.length >= 3 ? "warn-t" : ""}`}>{hurt.length}</span><span className="s">{hurt.length ? hurt.slice(0, 3).map((i) => i.name.split(" ").slice(-1)[0]).join(", ") : "everyone’s healthy"}</span></div>
            <div className="figure static"><span className="k">Contracts ending</span><span className="v">{expiring.length}</span><span className="s">{expiring.length ? `${expiring.filter((p) => p.contract!.expiryStatus === "UFA").length} UFA, ${expiring.filter((p) => p.contract!.expiryStatus === "RFA").length} RFA` : "none this summer"}</span></div>
          </div>
          {(buriedRelief > 0 || charges.length > 0 || tradeReqs.length > 0) && (
            <div className="small muted" style={{ marginTop: "var(--sp-3)", display: "grid", gap: 2 }}>
              {tradeReqs.length > 0 && <div><span className="bad-t" style={{ fontWeight: 600 }}>Trade request{tradeReqs.length > 1 ? "s" : ""}:</span> {tradeReqs.map((p) => p.name).join(", ")}. Hover a player’s morale to see why.</div>}
              {buriedRelief > 0 && <div><span className="accent-t" style={{ fontWeight: 600 }}>Buried relief {formatCap(buriedRelief)}.</span> Minor-leaguers count only above {formatCap(BURIED_ALLOWANCE)} each.</div>}
              {charges.length > 0 && <div><span className="warn-t" style={{ fontWeight: 600 }}>Dead cap {formatCap(dead)}:</span> {charges.map((c) => `${c.name} ${formatCap(c.annual)} for ${c.years} yr`).join(", ")}.</div>}
            </div>
          )}
        </>
      ) : tab === "history" ? <FranchiseHistory tri={teamTri} /> : (
        <div className="stack">
          <div className="cols cols-main">
            <LineupEditor tri={teamTri} part="lines" />
            <TacticsPanel tri={teamTri} />
          </div>
          <div className="cols cols-2">
            <CaptaincyPanel tri={teamTri} />
            <ChemistryPanel tri={teamTri} />
          </div>
          <LineupEditor tri={teamTri} part="special" />
        </div>
      )}
    </>
  );
}
