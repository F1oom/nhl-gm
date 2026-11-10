/**
 * Player profile: opens over any page when a player's name is clicked.
 * Ratings, contract, status (NHL / minors, injury, mood for your own players),
 * development outlook, trophies, and season-by-season career stats.
 */
import { useEffect } from "react";
import { usePlayerModal } from "./playerModal.ts";
import TeamLink from "./TeamLink.tsx";
import { useGm, usePlayerPool, type CareerRow } from "./store.ts";
import { allPlayers, playerById, teamByTri } from "./league.ts";
import { teamColor } from "./teamColors.ts";
import { formatCap } from "../engine/contracts.ts";
import { valueOfPlayer } from "../engine/trades.ts";
import { devDelta } from "../engine/offseason/development.ts";
import { splitRoster, aiAssignments } from "../engine/minors.ts";
import { skaterOffense, skaterDefense, goalieQuality } from "../engine/playerPower.ts";
import { wantsTrade } from "../engine/morale.ts";
import { peekSeason, myTeamMorale } from "./season/seasonSession.ts";
import { currentDay } from "../engine/season/season.ts";
import type { LeaguePlayer } from "../engine/roster.ts";
import type { SkaterAttributes, GoalieAttributes } from "../engine/types.ts";

const SKATER_GROUPS: [string, [keyof SkaterAttributes, string][]][] = [
  ["Skating", [["speed", "Speed"], ["acceleration", "Acceleration"], ["agility", "Agility"]]],
  ["Offense", [["shooting", "Shooting"], ["finishing", "Finishing"], ["passing", "Passing"], ["puckHandling", "Puck handling"], ["offensiveIQ", "Offensive IQ"]]],
  ["Defense", [["defensiveIQ", "Defensive IQ"], ["checking", "Checking"], ["shotBlocking", "Shot blocking"], ["faceoffs", "Faceoffs"]]],
  ["Physical & mental", [["strength", "Strength"], ["stamina", "Stamina"], ["discipline", "Discipline"], ["hockeyIQ", "Hockey IQ"]]],
];
const GOALIE_ATTRS: [keyof GoalieAttributes, string][] = [
  ["reflexes", "Reflexes"], ["positioning", "Positioning"], ["glove", "Glove"], ["blocker", "Blocker"], ["lowShots", "Low shots"],
  ["reboundControl", "Rebound control"], ["puckHandling", "Puck handling"], ["composure", "Composure"], ["stamina", "Stamina"],
];

const barColor = (v: number) => (v >= 85 ? "var(--good)" : v >= 75 ? "var(--accent)" : v >= 60 ? "var(--ink-3)" : "var(--warn)");

function Bar({ label, value }: { label: string; value: number }) {
  return (
    <div className="bar">
      <span className="muted">{label}</span>
      <span className="track"><span className="fill" style={{ width: `${value}%`, background: barColor(value) }} /></span>
      <span className="num" style={{ textAlign: "right", fontWeight: 600 }}>{value}</span>
    </div>
  );
}

export default function PlayerCard() {
  const id = usePlayerModal((s) => s.id);
  const close = usePlayerModal((s) => s.close);
  const pool = usePlayerPool();
  const myTeam = useGm((s) => s.teamTri);
  const assignments = useGm((s) => s.assignments);
  const careers = useGm((s) => s.careers);
  const history = useGm((s) => s.history);
  const retired = useGm((s) => s.retired);

  useEffect(() => {
    if (id == null) return;
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") close(); };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [id, close]);

  if (id == null) return null;
  const everyone = allPlayers(pool);
  const p: LeaguePlayer | undefined = everyone.find((x) => x.id === id) ?? pool.prospects.find((x) => x.id === id) ?? playerById(id);
  if (!p) return null;
  const isRetired = retired.includes(id);
  const team = isRetired ? null : p.team && p.team !== "FA" ? p.team : null;
  const color = team ? teamColor(team).primary : "#456";
  const age = p.age ?? 27;
  const pot = p.potential ?? p.overall;

  // status
  const season = peekSeason();
  const inj = season && season.phase !== "complete" ? season.injuries[id] : undefined;
  const injured = inj && inj.returnDay > currentDay(season!) ? inj : undefined;
  const mine = !!myTeam && team === myTeam;
  const inMinors = mine
    ? splitRoster(everyone.filter((x) => x.team === myTeam), assignments).minors.some((x) => x.id === id)
    : !!team && (() => { const r = everyone.filter((x) => x.team === team); return splitRoster(r, aiAssignments(r)).minors.some((x) => x.id === id); })();
  const mood = mine ? myTeamMorale(season)?.get(id) : undefined;

  // development outlook
  const d = devDelta(p.overall, age, pot);
  const outlook = d > 0 ? `Still improving: about +${d} next summer (ceiling ${pot})`
    : age <= 27 ? "At his ceiling" : age <= 30 ? "In his prime: holding steady" : `Past his peak: about ${d} a year from here`;

  // trophies
  const trophies = history.flatMap((h) => Object.values(h.awards).filter((a): a is { trophy: string; playerId: number } & Record<string, unknown> =>
    !!a && typeof a === "object" && (a as { playerId?: number }).playerId === id).map((a) => `${a.trophy} ${h.year}–${String((h.year + 1) % 100).padStart(2, "0")}`));

  // career: completed seasons + the one in progress
  const rows: (CareerRow & { live?: boolean })[] = [...(careers[id] ?? [])].sort((a, b) => a[0] - b[0]);
  const live = season?.playerStats[id];
  if (live && live.gp > 0 && !rows.some((r) => r[0] === season!.year)) {
    const r = [season!.year, live.team, live.gp, live.g, live.a, live.pm, live.pim, live.sh, live.gWins, live.gLosses, live.gOtl, live.saves, live.shotsAgainst, live.shutouts] as CareerRow & { live?: boolean };
    r.live = true;
    rows.push(r);
  }
  const isG = p.pos === "G";
  const sum = (i: number) => rows.reduce((s, r) => s + (r[i] as number), 0);
  const seasonLabel = (y: number) => `${y}–${String((y + 1) % 100).padStart(2, "0")}`;
  const sk = p.skater, gk = p.goalie;
  const c = p.contract;
  const svp = (sv: number, sa: number) => (sa ? (sv / sa).toFixed(3).replace(/^0/, "") : "—");

  return (
    <div className="scrim" onClick={close}>
      <div className="dialog" role="dialog" aria-label={`${p.name} profile`} onClick={(e) => e.stopPropagation()}>
        <div className="dialog-head" style={{ alignItems: "stretch" }}>
          <span style={{ width: 6, borderRadius: 3, background: color }} />
          <div style={{ flex: 1, minWidth: 0 }}>
            <h2 style={{ fontSize: "var(--fs-xl)" }}>{p.name}{p.jersey != null && <span className="faint" style={{ fontWeight: 500 }}> #{p.jersey}</span>}</h2>
            <div className="muted" style={{ marginTop: 2 }}>
              {p.pos}, age {age}, shoots {p.shoots === "L" ? "left" : p.shoots === "R" ? "right" : "—"}. {isRetired ? "Retired" : team ? <span onClickCapture={close}><TeamLink tri={team} label={teamByTri(team)?.name} bare /></span> : "Free agent"}{team && inMinors ? " (in the minors)" : ""}
            </div>
          </div>
          <div className="stats" style={{ gap: "var(--sp-5)", alignItems: "center" }}>
            <div className="stat"><div className="v">{p.overall}</div><div className="k">overall</div></div>
            {pot > p.overall && <div className="stat"><div className="v good-t">{pot}</div><div className="k">ceiling</div></div>}
          </div>
          <button className="btn btn-quiet" onClick={close} aria-label="Close profile" style={{ alignSelf: "center" }}>Close</button>
        </div>

        <div className="dialog-body">
          <div className="cols cols-wide" style={{ marginBottom: "var(--sp-4)" }}>
            <div>
              {sk && SKATER_GROUPS.map(([g, attrs]) => (
                <div key={g} style={{ marginBottom: "var(--sp-3)" }}>
                  <h3 style={{ fontSize: "var(--fs-sm)", color: "var(--ink-2)", marginBottom: 4 }}>{g}</h3>
                  {attrs.map(([k, label]) => <Bar key={k} label={label} value={sk[k]} />)}
                </div>
              ))}
              {gk && (
                <div>
                  <h3 style={{ fontSize: "var(--fs-sm)", color: "var(--ink-2)", marginBottom: 4 }}>Goaltending</h3>
                  {GOALIE_ATTRS.map(([k, label]) => <Bar key={k} label={label} value={gk[k]} />)}
                </div>
              )}
              <p className="small muted" style={{ marginTop: "var(--sp-2)" }}>
                {sk && <>The sim rates him {Math.round(skaterOffense(sk))} on offense and {Math.round(skaterDefense(sk))} on defense.</>}
                {gk && <>The sim rates his goaltending {Math.round(goalieQuality(gk))}.</>}
              </p>
            </div>

            <div className="stack" style={{ gap: "var(--sp-3)" }}>
              {injured && <div className="callout bad"><span><strong>Injured:</strong> {injured.type.toLowerCase()} ({injured.severity}), out about {injured.returnDay - currentDay(season!)} more days.</span></div>}
              {mood && (
                <div className={`callout ${mood.score >= 70 ? "good" : mood.score < 32 ? "bad" : mood.score < 50 ? "warn" : ""}`}>
                  <div>
                    <strong>{mood.mood}</strong> <span className="muted">(morale {mood.score}){wantsTrade(mood.score) ? ", has asked to be traded" : ""}</span>
                    <div className="small muted" style={{ marginTop: 2 }}>{mood.factors.length ? mood.factors.map((f) => `${f.delta > 0 ? "+" : ""}${f.delta} ${f.label}`).join("; ") : "No complaints."}</div>
                  </div>
                </div>
              )}
              <section className="sheet sheet-pad">
                <h3 style={{ marginBottom: "var(--sp-2)" }}>Contract</h3>
                {c && c.yearsRemaining > 0 ? (
                  <dl className="kv" style={{ margin: 0 }}>
                    <dt>Cap hit</dt><dd className="strong">{formatCap(c.capHit)}</dd>
                    <dt>Years left</dt><dd>{c.yearsRemaining} of {c.yearsTotal}</dd>
                    <dt>When it ends</dt><dd>{c.expiryStatus === "UFA" ? "Unrestricted free agent" : "Restricted free agent"}</dd>
                    {c.clause !== "none" && <><dt>Clause</dt><dd>{c.clause === "NMC" ? "No-movement" : "No-trade"}</dd></>}
                    {c.entryLevel && <><dt>Type</dt><dd>Entry-level</dd></>}
                    {!isRetired && <><dt>Trade value</dt><dd>{valueOfPlayer(p).toFixed(0)}</dd></>}
                  </dl>
                ) : <p className="muted">{isRetired ? "Retired." : "Not under contract."}</p>}
              </section>
              <section className="sheet sheet-pad">
                <h3 style={{ marginBottom: "var(--sp-2)" }}>Outlook</h3>
                <p>{outlook}.</p>
                {mine && inMinors && age <= 21 && pot > p.overall && <p className="small good-t" style={{ marginTop: 4 }}>Big minutes in the minors add +1 this year.</p>}
              </section>
              {trophies.length > 0 && (
                <section className="sheet sheet-pad">
                  <h3 style={{ marginBottom: "var(--sp-2)" }}>Trophies</h3>
                  {trophies.map((t) => <div key={t}>{t}</div>)}
                </section>
              )}
            </div>
          </div>

          <section className="sheet">
            <div className="sheet-head"><h3>Career, regular season</h3></div>
            {rows.length === 0 ? <div className="empty">No games in your league yet. His stats build up season by season as you play.</div> : (
              <div className="tbl-wrap">
                <table className="tbl compact">
                  <thead>
                    <tr>
                      <th className="l">Season</th><th className="l">Team</th><th>GP</th>
                      {isG ? <><th>W</th><th>L</th><th>OTL</th><th>SV%</th><th>GAA</th><th>SO</th></>
                        : <><th>G</th><th>A</th><th>P</th><th>+/-</th><th>PIM</th><th>S</th><th>S%</th></>}
                    </tr>
                  </thead>
                  <tbody>
                    {rows.map((r) => (
                      <tr key={r[0]} className={r.live ? "mine" : undefined}>
                        <td className="l">{seasonLabel(r[0])}{r.live && <span className="faint"> (in progress)</span>}</td>
                        <td className="l">{r[1]}</td>
                        <td>{r[2]}</td>
                        {isG ? <>
                          <td>{r[8]}</td><td>{r[9]}</td><td>{r[10]}</td>
                          <td>{svp(r[11], r[12])}</td>
                          <td>{r[2] ? ((r[12] - r[11]) / r[2]).toFixed(2) : "—"}</td>
                          <td>{r[13]}</td>
                        </> : <>
                          <td>{r[3]}</td><td>{r[4]}</td><td className="strong">{r[3] + r[4]}</td>
                          <td>{r[5] > 0 ? `+${r[5]}` : r[5]}</td><td>{r[6]}</td><td>{r[7]}</td>
                          <td>{r[7] ? ((r[3] / r[7]) * 100).toFixed(1) : "—"}</td>
                        </>}
                      </tr>
                    ))}
                    {rows.length > 1 && (
                      <tr className="group">
                        <td>Totals</td><td /><td style={{ textAlign: "right" }}>{sum(2)}</td>
                        {isG ? <>
                          <td style={{ textAlign: "right" }}>{sum(8)}</td><td style={{ textAlign: "right" }}>{sum(9)}</td><td style={{ textAlign: "right" }}>{sum(10)}</td>
                          <td style={{ textAlign: "right" }}>{svp(sum(11), sum(12))}</td>
                          <td style={{ textAlign: "right" }}>{sum(2) ? ((sum(12) - sum(11)) / sum(2)).toFixed(2) : "—"}</td>
                          <td style={{ textAlign: "right" }}>{sum(13)}</td>
                        </> : <>
                          <td style={{ textAlign: "right" }}>{sum(3)}</td><td style={{ textAlign: "right" }}>{sum(4)}</td><td style={{ textAlign: "right" }}>{sum(3) + sum(4)}</td>
                          <td style={{ textAlign: "right" }}>{sum(5) > 0 ? `+${sum(5)}` : sum(5)}</td><td style={{ textAlign: "right" }}>{sum(6)}</td><td style={{ textAlign: "right" }}>{sum(7)}</td>
                          <td style={{ textAlign: "right" }}>{sum(7) ? ((sum(3) / sum(7)) * 100).toFixed(1) : "—"}</td>
                        </>}
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        </div>
      </div>
    </div>
  );
}
