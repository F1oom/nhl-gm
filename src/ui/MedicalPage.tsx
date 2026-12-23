/**
 * The medical room: your injured players with the trainer's estimate, and the
 * calls a GM makes (rush him back, put him on LTIR, activate him); your
 * medical staff; the season's injury report; and who's hurt around the league.
 */
import { count } from "../engine/words.ts";
import { ord } from "../engine/rankings.ts";
import { useState } from "react";
import { useGm, currentCap, staffFor } from "./store.ts";
import { allPlayers, teamByTri } from "./league.ts";
import { getSeason, useSeasonTick } from "./season/seasonSession.ts";
import { currentDay, type Season } from "../engine/season/season.ts";
import type { Injury } from "../engine/season/injuries.ts";
import { ltirLimit, durabilityOf, DURABILITY_LABEL, typeOf, LTIR_DAYS, LTIR_GAMES } from "../engine/medical.ts";
import { ROLE_LABEL, MEDICAL_ROLES, grade, describeEffect, VACANT } from "../engine/coaches.ts";
import { onLtir } from "../engine/minors.ts";
import { ltirCheck, placeOnLtir, activateFromLtir, activationShortfall, rushInfo, rushBack, estimateFromToday } from "./medicalOffice.ts";
import { PageHead } from "./kit.tsx";
import PlayerLink from "./PlayerLink.tsx";
import TeamLink from "./TeamLink.tsx";

const fmt = (n: number) => `$${(n / 1e6).toFixed(2)}M`;

export default function MedicalPage() {
  useSeasonTick((t) => t.n);
  const gm = useGm();
  const you = gm.teamTri;
  const season = getSeason(gm.seasonEpoch, gm.seasonYear);
  const [note, setNote] = useState<string | null>(null);
  const [, redraw] = useState(0);
  if (!you) return null;
  const today = currentDay(season);
  const players = allPlayers(gm);
  const byId = new Map(players.map((p) => [p.id, p]));
  const hurt = Object.values(season.injuries).filter((i) => byId.get(i.playerId)?.team === you && (i.returnDay > today || gm.ltir?.[i.playerId])).sort((a, b) => b.returnDay - a.returnDay);
  const rushed = Object.entries(season.rushed ?? {}).filter(([id, r]) => byId.get(+id)?.team === you && r.until > today);
  const act = (f: () => string | null, ok: string) => { const err = f(); setNote(err ?? ok); redraw((n) => n + 1); };
  const limit = ltirLimit(season.year, currentCap(gm));
  const mineLtir = Object.entries(gm.ltir ?? {}).filter(([, s]) => s.team === you);
  const relief = mineLtir.reduce((a, [, s]) => a + s.relief, 0);

  return (
    <>
      <PageHead title="Medical room" sub="Your injured players, the trainer’s estimates and the calls only you can make: rush a player back, or put him on long-term injured reserve for cap relief." />
      {note && <p className="small accent-t" style={{ marginBottom: "var(--sp-3)" }}>{note}</p>}
      <section className="sheet">
        <div className="sheet-head"><h2>Injured</h2><span className="note">{hurt.length ? `${hurt.length} out` : "everyone’s healthy"}</span></div>
        {hurt.length === 0 ? <div className="empty">Nobody on your club is hurt right now.</div> : (
          <div className="tbl-wrap"><table className="tbl compact">
            <thead><tr><th className="l">Player</th><th className="l">Injury</th><th className="l">Out</th><th style={{ width: 120 }}>Recovery</th><th className="l">Status</th><th className="l" /></tr></thead>
            <tbody>{hurt.map((i) => <InjuredRow key={i.playerId} i={i} season={season} onAct={act} />)}</tbody>
          </table></div>
        )}
        <div className="sheet-foot small muted">Estimates are your trainer’s, and a good trainer’s are tighter; injuries can suffer setbacks. LTIR needs him expected out at least {LTIR_DAYS} days and {LTIR_GAMES} games. Relief is limited to {fmt(limit)} a player (the previous season’s average salary) unless he’s out for the season, which gives full relief but rules him out of the playoffs. A player out a week or more is on injured reserve and doesn’t take one of your 23 roster spots. To bring one back from LTIR you have to fit him under the cap.</div>
      </section>
      {rushed.length > 0 && (
        <section className="sheet" style={{ marginTop: "var(--sp-4)" }}>
          <div className="sheet-head"><h2>Playing hurt</h2><span className="note">rushed back</span></div>
          <table className="tbl compact"><tbody>{rushed.map(([id, r]) => { const p = byId.get(+id); const info = { left: r.until - today }; return (
            <tr key={id}><td className="l"><PlayerLink id={+id} name={p?.name ?? `#${id}`} /></td><td className="l small">{r.type}</td><td className="l small warn-t">Playing below his best for about {count(info.left, "more day")}; every game risks aggravating it</td></tr>
          ); })}</tbody></table>
        </section>
      )}
      <div className="cols cols-2" style={{ marginTop: "var(--sp-4)" }}>
        <Staff />
        <section className="sheet">
          <div className="sheet-head"><h2>Long-term injured reserve</h2></div>
          <div className="sheet-body">
            <p className="v-big">{fmt(relief)}</p>
            <p className="small muted">in cap relief from {mineLtir.length} player{mineLtir.length === 1 ? "" : "s"}{mineLtir.length ? `: ${mineLtir.map(([id, s]) => `${byId.get(+id)?.name ?? id} (${fmt(s.relief)}${s.seasonEnding ? ", season" : ""})`).join(", ")}` : ""}.</p>
          </div>
        </section>
      </div>
      <Report season={season} you={you} />
    </>
  );
}

function InjuredRow({ i, season, onAct }: { i: Injury; season: Season; onAct: (f: () => string | null, ok: string) => void }) {
  const gm = useGm();
  const today = currentDay(season);
  const spot = gm.ltir?.[i.playerId];
  const p = allPlayers(gm).find((x) => x.id === i.playerId);
  const healed = i.returnDay <= today;
  const done = Math.max(0, Math.min(1, (today - i.day) / Math.max(1, i.returnDay - i.day)));
  const lt = ltirCheck(season, i.playerId);
  const rush = rushInfo(season, i.playerId);
  const short = spot && healed && season.phase === "regular" ? activationShortfall(i.playerId) : 0;
  return (
    <tr>
      <td className="l"><PlayerLink id={i.playerId} name={i.name} /> <span className="faint small">{i.pos}</span></td>
      <td className="l small">{i.type}{i.aggravated ? <span className="bad-t"> (aggravated)</span> : null}{typeOf(i.type)?.seasonEnding ? <span className="bad-t"> season-ending</span> : null}</td>
      <td className="l small">{healed ? "Healed" : estimateFromToday(i, today)}</td>
      <td><div className="meter" title={`${Math.round(done * 100)}% of the way`}><span style={{ width: `${healed ? 100 : Math.round(done * 100)}%` }} /></div></td>
      <td className="l small">{spot ? <span className="accent-t">LTIR, {fmt(spot.relief)} relief{spot.seasonEnding ? " (season)" : ""}</span> : <span className="dim">{p && onLtir(p) ? "LTIR since opening night" : p?.injury ? "Injured reserve" : "Day to day"}</span>}{i.setbackDay && i.setbackDay <= today ? <span className="bad-t"> setback</span> : null}</td>
      <td className="l"><div className="row-wrap" style={{ gap: 6 }}>
        {spot && healed && <button className="btn btn-sm btn-primary" disabled={short > 0} title={short > 0 ? `You’d be ${fmt(short)} over the cap` : undefined} onClick={() => onAct(() => activateFromLtir(season, i.playerId), `${i.name} is off LTIR and available.`)}>{short > 0 ? `Activate (need ${fmt(short)})` : "Activate"}</button>}
        {!spot && !healed && <button className="btn btn-sm" disabled={!lt.ok} title={lt.ok ? `Relieves ${fmt(lt.relief)} of his cap hit${lt.seasonEnding ? ", but he can’t play in the playoffs" : ""}` : lt.why} onClick={() => onAct(() => placeOnLtir(season, i.playerId), `${i.name} is on LTIR: ${fmt(lt.relief)} of cap relief.`)}>LTIR{lt.ok ? ` (+${fmt(lt.relief)})` : ""}</button>}
        {!spot && !healed && <button className="btn btn-sm btn-quiet" disabled={!rush.ok} title={rush.ok ? `Plays at about −${rush.penalty.toFixed(1)} rating; ${(rush.risk * 100).toFixed(1)}% chance a game of aggravating it` : rush.why}
          onClick={() => { if (confirm(`Rush ${i.name} back? He’d play at about −${rush.penalty.toFixed(1)} rating until he’d have healed, with a ${(rush.risk * 100).toFixed(1)}% chance each game of aggravating the ${i.type}, which would keep him out longer than now.`)) onAct(() => rushBack(season, i.playerId), `${i.name} is back in the lineup, playing hurt.`); }}>Rush back</button>}
      </div></td>
    </tr>
  );
}

function Staff() {
  const gm = useGm();
  const staff = staffFor(gm, gm.teamTri!);
  return (
    <section className="sheet">
      <div className="sheet-head"><h2>Medical staff</h2><span className="note">hire and fire on the Coaching staff page</span></div>
      <table className="tbl compact"><tbody>{MEDICAL_ROLES.map((r) => { const c = staff[r]; return (
        <tr key={r}><td className="l"><div className="strong">{ROLE_LABEL[r]}</div><div className="small dim">{c ? `${c.name}, ${grade(c.rating)} (${c.rating})` : `Vacant (plays like ${VACANT})`}</div></td><td className="l small wrap">{describeEffect(staff, r)}</td></tr>
      ); })}</tbody></table>
    </section>
  );
}

function Report({ season, you }: { season: Season; you: string }) {
  const gm = useGm();
  const today = currentDay(season);
  const log = season.injuryLog ?? [];
  const lost = (team: string) => log.filter((i) => i.team === team).reduce((a, i) => a + season.schedule.filter((g) => g.day >= i.day && g.day < Math.min(i.returnDay, today) && (g.homeTri === team || g.awayTri === team)).length, 0);
  const teams = [...new Set(season.teams.map((t) => t.tri))];
  const lostBy = teams.map((t) => ({ t, n: lost(t) })).sort((a, b) => b.n - a.n);
  const rank = lostBy.findIndex((x) => x.t === you) + 1;
  const mine = log.filter((i) => i.team === you);
  const byPlayer = new Map<number, { name: string; n: number; types: string[] }>();
  for (const i of mine) { const x = byPlayer.get(i.playerId) ?? { name: i.name, n: 0, types: [] }; x.n++; x.types.push(i.type); byPlayer.set(i.playerId, x); }
  const roster = allPlayers(gm).filter((p) => p.team === you).map((p) => ({ p, d: durabilityOf(p.id) })).sort((a, b) => b.d - a.d);
  const players = new Map(allPlayers(gm).map((p) => [p.id, p]));
  const league = Object.values(season.injuries).filter((i) => i.returnDay > today && players.get(i.playerId)?.team !== you).map((i) => ({ i, ovr: players.get(i.playerId)?.overall ?? 0 })).sort((a, b) => b.ovr - a.ovr).slice(0, 10);
  const avg = lostBy.reduce((a, x) => a + x.n, 0) / Math.max(1, lostBy.length);
  return (
    <div className="cols cols-2" style={{ marginTop: "var(--sp-4)" }}>
      <section className="sheet">
        <div className="sheet-head"><h2>This season</h2><span className="note">man-games lost: {lost(you)} ({lost(you) === 0 ? "none lost yet" : rank ? `${ord(rank)} most of 32` : "-"}, league average {Math.round(avg)})</span></div>
        {byPlayer.size === 0 ? <div className="empty">No injuries yet this season.</div> : (
          <table className="tbl compact"><tbody>{[...byPlayer.entries()].sort((a, b) => b[1].n - a[1].n).slice(0, 10).map(([id, x]) => (
            <tr key={id}><td className="l"><PlayerLink id={id} name={x.name} /></td><td className="l small dim">{x.types.join(", ")}</td><td>{x.n}</td></tr>
          ))}</tbody></table>
        )}
        <div className="sheet-foot small muted">Durability (your staff’s read on who holds up): {roster.slice(0, 3).map((x) => `${x.p.name} ${DURABILITY_LABEL(x.d).toLowerCase()}`).join(", ")}; sturdiest: {roster.slice(-2).map((x) => x.p.name).join(", ")}.</div>
      </section>
      <section className="sheet">
        <div className="sheet-head"><h2>Around the league</h2><span className="note">the biggest names out</span></div>
        {league.length === 0 ? <div className="empty">Nobody notable is hurt.</div> : (
          <table className="tbl compact"><tbody>{league.map(({ i, ovr }) => (
            <tr key={i.playerId}><td className="l"><PlayerLink id={i.playerId} name={i.name} /> <span className="faint small">{ovr}</span></td><td className="l"><TeamLink tri={players.get(i.playerId)?.team ?? i.team} label={teamByTri(players.get(i.playerId)?.team ?? i.team)?.short} /></td><td className="l small">{i.type}</td><td className="l small dim">{estimateFromToday(i, today)}{gm.ltir?.[i.playerId] ? ", LTIR" : ""}</td></tr>
          ))}</tbody></table>
        )}
      </section>
    </div>
  );
}
