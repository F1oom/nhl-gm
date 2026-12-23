/**
 * The waiver wire: players other clubs are trying to send down, free to claim
 * (you take on the contract). The lowest team in the standings that claims a
 * player gets him. Your own waived players show here too.
 */
import { useState } from "react";
import { useGm, usePlayerPool, userClaimProblem } from "../store.ts";
import { fmtDay } from "../../engine/season/calendar.ts";
import { allPlayers, teamByTri } from "../league.ts";
import { splitRoster } from "../../engine/minors.ts";
import { formatCap } from "../../engine/contracts.ts";
import { currentDay } from "../../engine/season/season.ts";
import { peekSeason } from "../season/seasonSession.ts";
import PlayerLink from "../PlayerLink.tsx";
import TeamLink from "../TeamLink.tsx";
import { usePhone } from "../usePhone.ts";

const groupOf = (pos: string) => (pos === "G" ? "G" : pos === "D" ? "D" : "F");
const GROUP_NAME = { F: "forward", D: "defenceman", G: "goalie" } as const;

export default function WaiverWire() {
  const phone = usePhone(); // one cell with everything about him, and the button
  const you = useGm((s) => s.teamTri)!;
  const waivers = useGm((s) => s.waivers);
  const log = useGm((s) => s.waiverLog);
  const assignments = useGm((s) => s.assignments);
  const claimWaiver = useGm((s) => s.claimWaiver);
  const seasonYear = useGm((s) => s.seasonYear);
  const pool = usePlayerPool();
  const [all, setAll] = useState(false); // every result this season, not just the last five
  const [err, setErr] = useState<string | null>(null);

  const players = allPlayers(pool);
  const byId = new Map(players.map((p) => [p.id, p]));
  const season = peekSeason();
  const day = season && season.year === seasonYear ? currentDay(season) : 0;
  const myNhl = splitRoster(players.filter((p) => p.team === you), assignments).nhl;
  const worstAt = (g: string) => myNhl.filter((p) => groupOf(p.pos) === g).sort((a, b) => a.overall - b.overall)[0];

  const live = waivers.filter((w) => byId.get(w.playerId)?.team === w.from).sort((a, b) => (byId.get(b.playerId)?.overall ?? 0) - (byId.get(a.playerId)?.overall ?? 0));
  const results = log.filter((r) => r.year === seasonYear).reverse();
  const recent = all ? results : results.slice(0, 5);

  return (
    <section className="sheet" style={{ marginBottom: "var(--sp-4)" }}>
      <div className="sheet-head">
        <h2>Waiver wire</h2>
        <span className="note">Claim a player for nothing but his contract. If several teams claim him, the lowest in the standings gets him.</span>
      </div>
      {err && <div className="callout bad" style={{ margin: "var(--sp-3) var(--edge) 0" }}><span>{err}</span><span className="actions"><button className="btn btn-sm" onClick={() => setErr(null)}>OK</button></span></div>}
      {live.length === 0 ? <div className="empty">Nobody on waivers right now. Clubs put veterans on the wire as the season goes on.</div> : (
        <table className="tbl">
          <thead><tr><th className="l">Player</th>{!phone && <><th className="l">Placed by</th><th>Cap hit</th><th>Years</th><th className="l">Claims close</th></>}<th /></tr></thead>
          <tbody>
            {live.map((w) => {
              const p = byId.get(w.playerId)!;
              const mine = w.from === you;
              const worst = worstAt(groupOf(p.pos));
              const upgrade = worst ? p.overall - worst.overall : 0;
              const left = Math.max(0, w.resolves - day);
              return (
                <tr key={w.playerId} className={mine || w.userClaim ? "mine" : undefined}>
                  <td className="l" style={{ whiteSpace: "normal" }}>
                    <PlayerLink id={p.id} name={p.name} bold /> <span className="faint small">{p.pos}, {p.overall} overall, age {p.age}</span>
                    {phone && <div className="small muted">{mine ? "Your player" : `From the ${teamByTri(w.from)?.short ?? w.from}`}, {p.contract ? `${formatCap(p.contract.capHit)} for ${p.contract.yearsRemaining} year${p.contract.yearsRemaining === 1 ? "" : "s"}` : "no contract"}. Claims close {left === 0 ? "after the next game day" : `in ${left} day${left === 1 ? "" : "s"}`}.</div>}
                    {mine && w.replacement != null && byId.get(w.replacement) && <div className="small muted">{byId.get(w.replacement)!.name} comes up once he’s gone, cleared or claimed</div>}
                    {!mine && worst && <div className={`small ${upgrade > 0 ? "good-t" : "muted"}`}>{upgrade > 0 ? `${upgrade} better than your worst ${GROUP_NAME[groupOf(p.pos)]} (${worst.name}, ${worst.overall})` : `No better than your worst ${GROUP_NAME[groupOf(p.pos)]}`}</div>}
                  </td>
                  {!phone && <><td className="l">{mine ? <span className="muted">You</span> : <TeamLink tri={w.from} />}</td>
                  <td className="dim">{p.contract ? formatCap(p.contract.capHit) : "-"}</td>
                  <td className="dim">{p.contract?.yearsRemaining ?? "-"}</td>
                  <td className="l dim">{left === 0 ? "After the next game day" : `In ${left} day${left === 1 ? "" : "s"}`}</td></>}
                  <td>
                    {mine ? <span className="badge warn">Your player</span> : (
                      <button className={`btn btn-sm ${w.userClaim ? "" : "btn-primary"}`} aria-pressed={w.userClaim}
                        title={w.userClaim ? "Withdraw your claim" : userClaimProblem(useGm.getState(), p.id) ?? "Put in a claim"}
                        onClick={() => setErr(claimWaiver(p.id))}>
                        {w.userClaim ? (phone ? "Withdraw" : "Claim in, withdraw") : phone ? "Claim" : "Put in a claim"}
                      </button>
                    )}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      )}
      {recent.length > 0 && (
        <div style={{ borderTop: "1px solid var(--rule)", padding: "var(--sp-2) var(--edge) var(--sp-3)" }}>
          <h3 style={{ marginBottom: 4 }}>Recent results</h3>
          {recent.map((r) => (
            <div key={`${r.playerId}-${r.day}`} className="small">
              <strong>{r.name}</strong> ({teamByTri(r.from)?.short ?? r.from}){" "}
              {r.to ? <>claimed by <span className={r.to === you ? "good-t" : undefined}>{r.to === you ? "you" : teamByTri(r.to)?.short ?? r.to}</span></> : "cleared and went to the minors"}
              {r.userClaimed && r.to !== you ? <span className="warn-t">, your claim lost out</span> : null}
              <span className="faint"> ({fmtDay(r.year, r.day)})</span>
            </div>
          ))}
          {results.length > 5 && <button className="linkish small" style={{ marginTop: 4 }} aria-expanded={all} onClick={() => setAll(!all)}>{all ? "Show fewer" : `Show ${results.length - 5} more`}</button>}
        </div>
      )}
    </section>
  );
}
