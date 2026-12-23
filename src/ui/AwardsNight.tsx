/**
 * Awards night: every trophy with its winner and two finalists (voting points
 * and first-place votes), the Conn Smythe and Presidents' Trophy, and the
 * All-Star and All-Rookie teams. Older seasons recorded before awards night
 * show just their winners.
 */
import type { SeasonAwards, AllStar, BallotKey } from "../engine/season/awards.ts";
import { TROPHIES } from "../engine/season/awards.ts";
import type { BallotLine } from "../engine/season/voting.ts";
import { teamByTri } from "./league.ts";
import PlayerLink from "./PlayerLink.tsx";
import TeamLink from "./TeamLink.tsx";
import TeamLogo from "./TeamLogo.tsx";

const short = (tri: string) => teamByTri(tri)?.short ?? tri;
const SLOT_LABEL: Record<AllStar["slot"], string> = { C: "Centre", LW: "Left wing", RW: "Right wing", D: "Defence", G: "Goal", F: "Forward" };

export default function AwardsNight({ awards, you }: { awards: SeasonAwards; you: string | null }) {
  const a = awards as SeasonAwards & Record<string, unknown>;
  const cards = TROPHIES.map((t) => ({ ...t, lines: awards.ballots?.[t.key] ?? fallback(a, t.key) })).filter((t) => t.lines.length);
  const stars = awards.allStars;
  return (
    <div className="stack">
      <div className="row-wrap small" style={{ gap: "var(--sp-4)" }}>
        {awards.connSmythe && <span><span className="muted">Conn Smythe (playoff MVP):</span> <PlayerLink id={awards.connSmythe.playerId} name={awards.connSmythe.name} /> <span className="faint">{short(awards.connSmythe.team)}, {awards.connSmythe.detail}</span></span>}
        {awards.presidentsTeam && <span><span className="muted">Presidents' Trophy:</span> <TeamLink tri={awards.presidentsTeam} label={teamByTri(awards.presidentsTeam)?.name ?? awards.presidentsTeam} /> <span className="faint">{awards.presidentsDetail}</span></span>}
      </div>
      <div className="cols cols-2">
        {cards.map((t) => <TrophyCard key={t.key} name={t.name} what={t.what} panel={t.panel} lines={t.lines} voted={t.key !== "artRoss" && t.key !== "rocket" && !!awards.ballots} you={you} />)}
      </div>
      {stars && (stars.first.length > 0 || stars.rookies.length > 0) && (
        <div className="cols cols-2">
          {stars.first.length > 0 && (
            <section className="sheet">
              <div className="sheet-head"><h3>All-Star teams</h3><span className="note">writers' vote by position</span></div>
              <div className="tbl-wrap"><table className="tbl compact">
                <thead><tr><th className="l">Position</th><th className="l">First team</th><th className="l">Second team</th></tr></thead>
                <tbody>
                  {stars.first.map((s, i) => {
                    const two = stars.second[i];
                    return (
                      <tr key={i}>
                        <td className="l dim">{SLOT_LABEL[s.slot]}</td>
                        <td className={`l ${s.team === you ? "strong" : ""}`}><PlayerLink id={s.playerId} name={s.name} /> <span className="faint">{short(s.team)}</span></td>
                        <td className={`l ${two?.team === you ? "strong" : ""}`}>{two ? <><PlayerLink id={two.playerId} name={two.name} /> <span className="faint">{short(two.team)}</span></> : "-"}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table></div>
            </section>
          )}
          {stars.rookies.length > 0 && (
            <section className="sheet">
              <div className="sheet-head"><h3>All-Rookie team</h3></div>
              <div className="tbl-wrap"><table className="tbl compact">
                <tbody>
                  {stars.rookies.map((s) => (
                    <tr key={s.playerId}>
                      <td className="l dim">{SLOT_LABEL[s.slot]}</td>
                      <td className={`l ${s.team === you ? "strong" : ""}`}><PlayerLink id={s.playerId} name={s.name} /> <span className="faint">{short(s.team)}</span></td>
                      <td className="l dim small">{s.detail}</td>
                    </tr>
                  ))}
                </tbody>
              </table></div>
            </section>
          )}
        </div>
      )}
    </div>
  );
}

const votes = (n: number) => `${n.toLocaleString("en-US")} voting point${n === 1 ? "" : "s"}`;

function TrophyCard({ name, what, panel, lines, voted, you }: { name: string; what: string; panel: string; lines: BallotLine[]; voted: boolean; you: string | null }) {
  const [w, ...rest] = lines;
  const who = (l: BallotLine) => (l.id >= 0 ? <PlayerLink id={l.id} name={l.name} /> : <span>{l.name}</span>);
  return (
    <section className="sheet" style={w.team === you ? { borderColor: "var(--accent-line)" } : undefined}>
      <div className="sheet-head"><h3>{name}</h3><span className="note">{what}</span></div>
      <div className="sheet-pad" style={{ paddingTop: "var(--sp-2)" }}>
        <div className="trophy-win">
          <TeamLogo tri={w.team} size={40} />
          <div>
            <div className="trophy-name">{who(w)} {!w.name.includes(short(w.team)) && <span className="muted">{short(w.team)}</span>}</div>
            <div>{w.detail}</div>
            {voted && <div className="small dim">{votes(w.points)}, {w.first} first-place vote{w.first === 1 ? "" : "s"}</div>}
          </div>
        </div>
        {rest.length > 0 && (
          <div className="small" style={{ marginTop: "var(--sp-2)", display: "grid", gap: 2 }}>
            {rest.slice(0, 2).map((l, i) => (
              <div key={i} className={l.team === you ? "strong" : undefined}>
                <span className="faint">{i + 2}.</span> {who(l)} {!l.name.includes(short(l.team)) && <span className="faint">{short(l.team)}</span>}
                <span className="dim">, {voted ? `${votes(l.points)}${l.first ? `, ${l.first} first-place` : ""}` : l.detail}</span>
              </div>
            ))}
          </div>
        )}
        <div className="xs faint" style={{ marginTop: "var(--sp-2)" }}>{panel}</div>
      </div>
    </section>
  );
}

/** Seasons recorded before awards night: just the winner, as a one-line ballot. */
function fallback(a: Record<string, unknown>, key: BallotKey): BallotLine[] {
  const w = a[key] as { playerId?: number; name: string; team: string; pos?: string; detail: string } | null | undefined;
  return w ? [{ id: w.playerId ?? -1, name: w.name, team: w.team, pos: w.pos ?? "", points: 0, first: 0, detail: w.detail }] : [];
}
