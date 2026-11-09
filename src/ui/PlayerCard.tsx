/**
 * Player profile: opens over any page when a player's name is clicked.
 * Ratings, contract, status (NHL / minors, injury, mood for your own players),
 * development outlook, trophies, and season-by-season career stats.
 */
import { useEffect } from "react";
import { usePlayerModal } from "./playerModal.ts";
import { useGm, usePlayerPool, type CareerRow } from "./store.ts";
import { allPlayers, playerById, teamByTri } from "./league.ts";
import { teamColor } from "./teamColors.ts";
import { formatCap } from "../engine/contracts.ts";
import { valueOfPlayer } from "../engine/trades.ts";
import { devDelta } from "../engine/offseason/development.ts";
import { splitRoster, aiAssignments } from "../engine/minors.ts";
import { skaterOffense, skaterDefense, goalieQuality } from "../engine/playerPower.ts";
import { MOOD_COLOR, wantsTrade } from "../engine/morale.ts";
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

const barColor = (v: number) => (v >= 85 ? "#4ad17a" : v >= 75 ? "#8fd16a" : v >= 65 ? "#d8c13a" : v >= 55 ? "#e0a064" : "#e06464");

function Bar({ label, value }: { label: string; value: number }) {
  return (
    <div style={{ display: "grid", gridTemplateColumns: "112px 1fr 26px", gap: 8, alignItems: "center", fontSize: 12, marginBottom: 3 }}>
      <span style={{ color: "var(--muted)" }}>{label}</span>
      <span style={{ height: 6, background: "#0d141c", borderRadius: 3, overflow: "hidden" }}>
        <span style={{ display: "block", width: `${value}%`, height: "100%", background: barColor(value) }} />
      </span>
      <span style={{ textAlign: "right", fontVariantNumeric: "tabular-nums", fontWeight: 600 }}>{value}</span>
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
  const td: React.CSSProperties = { textAlign: "right", padding: "4px 6px", fontVariantNumeric: "tabular-nums" };
  const th: React.CSSProperties = { ...td, color: "var(--muted)", fontSize: 11, fontWeight: 600 };
  const seasonLabel = (y: number) => `${y}–${String((y + 1) % 100).padStart(2, "0")}`;

  const sk = p.skater, gk = p.goalie;
  const c = p.contract;

  return (
    <div onClick={close} style={{ position: "fixed", inset: 0, background: "rgba(4,8,12,0.72)", zIndex: 50, display: "flex", alignItems: "flex-start", justifyContent: "center", padding: "40px 16px", overflowY: "auto" }}>
      <div role="dialog" aria-label={`${p.name} profile`} onClick={(e) => e.stopPropagation()}
        style={{ width: "min(860px, 100%)", background: "var(--bg)", border: "1px solid #223", borderRadius: 14, overflow: "hidden", boxShadow: "0 20px 60px rgba(0,0,0,0.5)" }}>
        {/* header */}
        <div style={{ display: "flex", alignItems: "center", gap: 14, padding: "16px 20px", borderBottom: "1px solid #1c2733", background: `linear-gradient(90deg, ${color}33, transparent 60%)` }}>
          <span style={{ width: 8, alignSelf: "stretch", borderRadius: 3, background: color }} />
          <div style={{ flex: 1, minWidth: 0 }}>
            <div style={{ fontSize: 22, fontWeight: 800 }}>{p.name} {p.jersey != null && <span style={{ color: "var(--muted)", fontWeight: 600, fontSize: 16 }}>#{p.jersey}</span>}</div>
            <div style={{ color: "var(--muted)", fontSize: 13, marginTop: 2 }}>
              {p.pos} · {age} years old · shoots {p.shoots ?? "—"} · {isRetired ? "Retired" : team ? teamByTri(team)?.name : "Free agent"}
              {team && inMinors && " (minors)"}
            </div>
          </div>
          <div style={{ textAlign: "center" }}>
            <div style={{ fontSize: 30, fontWeight: 800, lineHeight: 1 }}>{p.overall}</div>
            <div style={{ fontSize: 11, color: "var(--muted)" }}>OVR{pot > p.overall && <span style={{ color: "#4ad17a" }}> · POT {pot}</span>}</div>
          </div>
          <button onClick={close} aria-label="Close" style={{ marginLeft: 8, width: 30, height: 30, borderRadius: 8, border: "1px solid #2a3a4a", background: "#1a2430", color: "var(--ink)", cursor: "pointer", fontSize: 15 }}>✕</button>
        </div>

        <div style={{ display: "grid", gridTemplateColumns: "minmax(0, 1.1fr) minmax(0, 1fr)", gap: 18, padding: "16px 20px" }}>
          {/* ratings */}
          <div>
            {sk && SKATER_GROUPS.map(([g, attrs]) => (
              <div key={g} style={{ marginBottom: 10 }}>
                <div style={{ fontSize: 11, letterSpacing: 1, fontWeight: 700, color: "var(--muted)", marginBottom: 4 }}>{g.toUpperCase()}</div>
                {attrs.map(([k, label]) => <Bar key={k} label={label} value={sk[k]} />)}
              </div>
            ))}
            {gk && (
              <div>
                <div style={{ fontSize: 11, letterSpacing: 1, fontWeight: 700, color: "var(--muted)", marginBottom: 4 }}>GOALTENDING</div>
                {GOALIE_ATTRS.map(([k, label]) => <Bar key={k} label={label} value={gk[k]} />)}
              </div>
            )}
            <div style={{ fontSize: 12, color: "var(--muted)", marginTop: 6 }}>
              {sk && <>Sim ratings: offense <strong style={{ color: "var(--ink)" }}>{Math.round(skaterOffense(sk))}</strong> · defense <strong style={{ color: "var(--ink)" }}>{Math.round(skaterDefense(sk))}</strong></>}
              {gk && <>Sim rating: goaltending <strong style={{ color: "var(--ink)" }}>{Math.round(goalieQuality(gk))}</strong></>}
            </div>
          </div>

          {/* status / contract / outlook */}
          <div style={{ display: "grid", gap: 10, alignContent: "start" }}>
            {(injured || mood) && (
              <div style={{ display: "grid", gap: 6 }}>
                {injured && <div style={{ fontSize: 12.5, background: "#2a1a1a", border: "1px solid #4a2a2a", borderRadius: 8, padding: "7px 10px" }}>🚑 {injured.type} ({injured.severity}) — out about {injured.returnDay - currentDay(season!)} more days</div>}
                {mood && (
                  <div style={{ fontSize: 12.5, background: "#0f1720", border: "1px solid #223", borderRadius: 8, padding: "7px 10px" }}>
                    <span style={{ color: MOOD_COLOR[mood.mood], fontWeight: 700 }}>● {mood.mood} ({mood.score})</span>
                    {wantsTrade(mood.score) && <span style={{ color: "#e06464" }}> · has asked to be traded</span>}
                    <div style={{ color: "var(--muted)", marginTop: 3 }}>{mood.factors.length ? mood.factors.map((f) => `${f.delta > 0 ? "+" : ""}${f.delta} ${f.label}`).join(" · ") : "No complaints"}</div>
                  </div>
                )}
              </div>
            )}
            <div style={{ background: "var(--panel)", border: "1px solid #223", borderRadius: 10, padding: "10px 12px", fontSize: 12.5 }}>
              <div style={{ fontSize: 11, letterSpacing: 1, fontWeight: 700, color: "var(--muted)", marginBottom: 6 }}>CONTRACT</div>
              {c && c.yearsRemaining > 0 ? (
                <>
                  <div><strong style={{ fontSize: 15 }}>{formatCap(c.capHit)}</strong> <span style={{ color: "var(--muted)" }}>× {c.yearsRemaining} more year{c.yearsRemaining === 1 ? "" : "s"} (of {c.yearsTotal})</span></div>
                  <div style={{ color: "var(--muted)", marginTop: 3 }}>
                    Then {c.expiryStatus}{c.clause !== "none" ? ` · ${c.clause}` : ""}{c.entryLevel ? " · entry-level" : ""}
                  </div>
                </>
              ) : <div style={{ color: "var(--muted)" }}>{isRetired ? "Retired" : "Unsigned"}</div>}
              {!isRetired && <div style={{ color: "var(--muted)", marginTop: 3 }}>Trade value <strong style={{ color: "var(--ink)" }}>{valueOfPlayer(p).toFixed(0)}</strong></div>}
            </div>
            <div style={{ background: "var(--panel)", border: "1px solid #223", borderRadius: 10, padding: "10px 12px", fontSize: 12.5 }}>
              <div style={{ fontSize: 11, letterSpacing: 1, fontWeight: 700, color: "var(--muted)", marginBottom: 6 }}>OUTLOOK</div>
              <div>{outlook}</div>
              {mine && inMinors && age <= 21 && pot > p.overall && <div style={{ color: "#4ad17a", marginTop: 3 }}>Big minutes in the minors: +1 extra this year</div>}
            </div>
            {trophies.length > 0 && (
              <div style={{ background: "var(--panel)", border: "1px solid #223", borderRadius: 10, padding: "10px 12px", fontSize: 12.5 }}>
                <div style={{ fontSize: 11, letterSpacing: 1, fontWeight: 700, color: "var(--muted)", marginBottom: 6 }}>TROPHIES</div>
                {trophies.map((t) => <div key={t}>🏆 {t}</div>)}
              </div>
            )}
          </div>
        </div>

        {/* career */}
        <div style={{ padding: "0 20px 18px" }}>
          <div style={{ fontSize: 11, letterSpacing: 1, fontWeight: 700, color: "var(--muted)", marginBottom: 6 }}>CAREER (REGULAR SEASON)</div>
          {rows.length === 0 ? (
            <div style={{ color: "var(--muted)", fontSize: 12.5 }}>No games played in your league yet. Stats build up season by season as you play.</div>
          ) : (
            <div style={{ overflowX: "auto" }}>
              <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 12.5 }}>
                <thead>
                  <tr>
                    <th style={{ ...th, textAlign: "left" }}>Season</th><th style={{ ...th, textAlign: "left" }}>Team</th><th style={th}>GP</th>
                    {isG ? <><th style={th}>W</th><th style={th}>L</th><th style={th}>OTL</th><th style={th}>SV%</th><th style={th}>GAA</th><th style={th}>SO</th></>
                      : <><th style={th}>G</th><th style={th}>A</th><th style={th}>P</th><th style={th}>+/-</th><th style={th}>PIM</th><th style={th}>S</th><th style={th}>S%</th></>}
                  </tr>
                </thead>
                <tbody>
                  {rows.map((r) => (
                    <tr key={r[0]} style={{ borderTop: "1px solid #182230", fontStyle: r.live ? "italic" : undefined }}>
                      <td style={{ ...td, textAlign: "left" }}>{seasonLabel(r[0])}{r.live && <span style={{ color: "var(--muted)" }}> (in progress)</span>}</td>
                      <td style={{ ...td, textAlign: "left" }}>{r[1]}</td>
                      <td style={td}>{r[2]}</td>
                      {isG ? <>
                        <td style={td}>{r[8]}</td><td style={td}>{r[9]}</td><td style={td}>{r[10]}</td>
                        <td style={td}>{r[12] ? (r[11] / r[12]).toFixed(3).replace(/^0/, "") : "—"}</td>
                        <td style={td}>{r[2] ? ((r[12] - r[11]) / r[2]).toFixed(2) : "—"}</td>
                        <td style={td}>{r[13]}</td>
                      </> : <>
                        <td style={td}>{r[3]}</td><td style={td}>{r[4]}</td><td style={{ ...td, fontWeight: 700 }}>{r[3] + r[4]}</td>
                        <td style={td}>{r[5] > 0 ? `+${r[5]}` : r[5]}</td><td style={td}>{r[6]}</td><td style={td}>{r[7]}</td>
                        <td style={td}>{r[7] ? ((r[3] / r[7]) * 100).toFixed(1) : "—"}</td>
                      </>}
                    </tr>
                  ))}
                  {rows.length > 1 && (
                    <tr style={{ borderTop: "1px solid #2a3a4a", fontWeight: 700 }}>
                      <td style={{ ...td, textAlign: "left" }}>Totals</td><td style={td} /><td style={td}>{sum(2)}</td>
                      {isG ? <>
                        <td style={td}>{sum(8)}</td><td style={td}>{sum(9)}</td><td style={td}>{sum(10)}</td>
                        <td style={td}>{sum(12) ? (sum(11) / sum(12)).toFixed(3).replace(/^0/, "") : "—"}</td>
                        <td style={td}>{sum(2) ? ((sum(12) - sum(11)) / sum(2)).toFixed(2) : "—"}</td>
                        <td style={td}>{sum(13)}</td>
                      </> : <>
                        <td style={td}>{sum(3)}</td><td style={td}>{sum(4)}</td><td style={td}>{sum(3) + sum(4)}</td>
                        <td style={td}>{sum(5) > 0 ? `+${sum(5)}` : sum(5)}</td><td style={td}>{sum(6)}</td><td style={td}>{sum(7)}</td>
                        <td style={td}>{sum(7) ? ((sum(3) / sum(7)) * 100).toFixed(1) : "—"}</td>
                      </>}
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
