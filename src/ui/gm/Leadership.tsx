/**
 * Captaincy and chemistry panels for the Lines & Tactics tab: name your captain
 * and alternates (with how the room would take each choice), and see where
 * team chemistry stands and what's moving it.
 */
import { count } from "../../engine/words.ts";
import { useEffect, useState } from "react";
import { useGm, usePlayerPool, captaincyFor } from "../store.ts";
import { allPlayers } from "../league.ts";
import { minorsSet } from "../../engine/minors.ts";
import { captainRespect, respectLabel, chemistryTarget, chemistryLabel, chemistryAdj, LINE_CHANGE_COST, SHAKE_UP_GAMES } from "../../engine/chemistry.ts";
import { traitsOf, has } from "../../engine/personality.ts";
import { peekSeason, myTeamMorale } from "../season/seasonSession.ts";
import { Sheet, Meter } from "../kit.tsx";
import Confirm from "../Confirm.tsx";
import { holdPage } from "../nav.ts";

export function CaptaincyPanel({ tri }: { tri: string }) {
  const pool = usePlayerPool();
  const gm = useGm();
  const players = allPlayers(pool);
  const roster = players.filter((p) => p.team === tri);
  const minors = minorsSet(players, gm.assignments, tri);
  const skaters = roster.filter((p) => p.pos !== "G" && !minors.has(p.id)).sort((a, b) => captainRespect(b, roster).score - captainRespect(a, roster).score || b.overall - a.overall);
  const current = captaincyFor(gm, tri, roster);
  const [draft, setDraft] = useState<{ c: number | null; a1: number | null; a2: number | null } | null>(null);
  const d = draft ?? { c: current.captain, a1: current.alternates[0] ?? null, a2: current.alternates[1] ?? null };
  const dirty = draft != null && (d.c !== current.captain || d.a1 !== (current.alternates[0] ?? null) || d.a2 !== (current.alternates[1] ?? null));
  // letters you've picked but not saved: ask before leaving them behind
  const [leaving, setLeaving] = useState<(() => void) | null>(null);
  useEffect(() => (dirty ? holdPage((go) => setLeaving(() => go)) : undefined), [dirty]);
  const season = peekSeason();
  const gp = season && season.year === gm.seasonYear ? season.records[tri]?.gp ?? 0 : 0;
  const midSeason = !!season && season.year === gm.seasonYear && season.phase === "regular" && gp > 0;

  const byId = new Map(roster.map((p) => [p.id, p]));
  const cap = d.c != null ? byId.get(d.c) : undefined;
  const capRespect = cap ? captainRespect(cap, roster) : null;
  const leadersOut = skaters.filter((p) => has(traitsOf(p), "leader") && p.id !== d.c && p.id !== d.a1 && p.id !== d.a2);
  const capIsLeader = !!cap && has(traitsOf(cap), "leader");
  const ch = gm.captainChange && gm.captainChange.year === gm.seasonYear ? gm.captainChange : null;
  const shakeLeft = ch ? SHAKE_UP_GAMES - (gp - ch.gp) : 0;

  const pick = (key: "c" | "a1" | "a2", label: string) => (
    <label className="small" style={{ display: "grid", gap: 2 }}>{label}
      <select className="field" value={d[key] ?? ""} onChange={(e) => {
        const v = e.target.value ? Number(e.target.value) : null;
        const next = { ...d, [key]: v };
        if (key === "c" && v != null) { if (next.a1 === v) next.a1 = null; if (next.a2 === v) next.a2 = null; } // can't wear both
        setDraft(next);
      }}>
        <option value="">None</option>
        {skaters.map((p) => {
          const r = captainRespect(p, roster).score;
          return <option key={p.id} value={p.id} disabled={(key !== "c" && p.id === d.c) || (key === "a1" && p.id === d.a2) || (key === "a2" && p.id === d.a1)}>{p.name} ({respectLabel(r).toLowerCase()})</option>;
        })}
      </select>
    </label>
  );

  return (
    <Sheet title="Captaincy" note={gm.captaincy ? "Your choices" : "The club’s current letters"}>
      {leaving && (
        <Confirm title="Leave without saving your letters?" yes="Leave them unsaved" no="Stay here" onNo={() => setLeaving(null)} onYes={() => { setDraft(null); setLeaving(null); leaving(); }}>
          <p>You’ve picked new letters but haven’t saved them. If you leave now, the club keeps the ones it has.</p>
        </Confirm>
      )}
      <div style={{ display: "grid", gap: "var(--sp-2)", gridTemplateColumns: "repeat(auto-fit, minmax(160px, 1fr))" }}>
        {pick("c", "Captain")}
        {pick("a1", "Alternate")}
        {pick("a2", "Alternate")}
      </div>
      {cap && capRespect && (
        <p className="small" style={{ marginTop: "var(--sp-3)" }}>
          <strong>{cap.name}</strong>: <span className={capRespect.score >= 3 ? "good-t" : capRespect.score >= 1 ? "" : "bad-t"}>{respectLabel(capRespect.score)}</span>
          {capRespect.parts.length > 0 && <span className="muted"> ({capRespect.parts.map((x) => x.label.toLowerCase()).join(", ")})</span>}.
          {" "}{capRespect.score >= 3 ? "The room gets +3 morale." : capRespect.score >= 1 ? "The room gets +1 morale." : "The room would doubt him: −2 morale."}
        </p>
      )}
      {!draft && current.alternates.length > 2 && (
        <p className="small muted" style={{ marginTop: "var(--sp-2)" }}>Also wearing an A: {current.alternates.slice(2).map((id) => byId.get(id)?.name).filter(Boolean).join(", ")}. Saving your own letters keeps two alternates.</p>
      )}
      {d.c == null && (current.real && !draft
        ? <p className="small muted" style={{ marginTop: "var(--sp-3)" }}>The club is going without a captain this season.</p>
        : <p className="small bad-t" style={{ marginTop: "var(--sp-3)" }}>No captain: −2 morale for everyone.</p>)}
      {!capIsLeader && leadersOut.length > 0 && <p className="small warn-t">{leadersOut.map((p) => p.name).join(", ")} {leadersOut.length === 1 ? "is a leader" : "are leaders"} without a letter: −3 morale each.</p>}
      {ch && shakeLeft > 0 && <p className="small warn-t">The room is still settling after the captaincy change ({count(shakeLeft, "more game")}).</p>}
      {dirty && (
        <div className="row-wrap" style={{ marginTop: "var(--sp-3)" }}>
          {midSeason && d.c !== current.captain && <span className="small warn-t">Changing captains now unsettles the room for {SHAKE_UP_GAMES} games{current.captain != null ? `, and ${byId.get(current.captain)?.name ?? "the old captain"} will take it hard` : ""}.</span>}
          <span className="spacer" />
          <button className="btn btn-sm btn-quiet" onClick={() => setDraft(null)}>Cancel</button>
          <button className="btn btn-sm btn-primary" onClick={() => { gm.setCaptaincy({ captain: d.c, alternates: [d.a1, d.a2].filter((x): x is number => x != null) }, midSeason ? gp : -1); setDraft(null); }}>Save letters</button>
        </div>
      )}
    </Sheet>
  );
}

export function ChemistryPanel({ tri }: { tri: string }) {
  const gm = useGm();
  usePlayerPool();
  const season = peekSeason();
  const live = gm.chemistry.year === gm.seasonYear && !!season && season.year === gm.seasonYear;
  const value = live ? gm.chemistry.value : 50;
  const rec = season && season.year === gm.seasonYear ? season.records[tri] : undefined;
  const morale = myTeamMorale(season);
  const scores = morale ? [...morale.values()].map((m) => m.score) : [];
  const avg = scores.length ? scores.reduce((a, b) => a + b, 0) / scores.length : null;
  const base = new Set(gm.chemistry.base);
  const players = allPlayers({ rosters: gm.rosters, playerMods: gm.playerMods, prospects: gm.prospects, contracts: gm.contracts, retired: gm.retired, ltir: gm.ltir });
  const minors = minorsSet(players, gm.assignments, tri);
  const newFaces = live ? players.filter((p) => p.team === tri && !minors.has(p.id) && !base.has(p.id)).length : 0;
  const t = chemistryTarget({ ptsPct: rec && rec.gp >= 5 ? rec.pts / (2 * rec.gp) : null, avgMorale: avg, newFaces });
  const adj = chemistryAdj(value);

  return (
    <Sheet title="Team chemistry" note={chemistryLabel(value)}>
      <div className="stats" style={{ marginBottom: "var(--sp-2)" }}>
        <div className="stat"><div className={`v ${value >= 60 ? "good-t" : value < 42 ? "bad-t" : ""}`}>{Math.round(value)}</div><div className="k">chemistry, out of 100</div></div>
        <div className="stat"><div className="v">{Math.round(t.target)}</div><div className="k">heading toward</div></div>
        <div className="stat"><div className={`v ${adj > 0.05 ? "good-t" : adj < -0.05 ? "bad-t" : ""}`}>{adj >= 0 ? "+" : "−"}{Math.abs(adj).toFixed(1)}</div><div className="k">rating on the ice</div></div>
      </div>
      <Meter pct={value} over={value < 35} />
      <div className="small" style={{ marginTop: "var(--sp-2)", display: "grid", gap: 2 }}>
        {t.parts.length === 0 ? <span className="muted">Nothing pushing it either way yet. It builds as the season goes.</span>
          : t.parts.map((x) => <span key={x.label}><span className={x.delta > 0 ? "good-t" : "bad-t"}>{x.delta > 0 ? "+" : "−"}{Math.abs(x.delta)}</span> {x.label}</span>)}
        {live && gm.chemistry.lastHit > 0 && <span className="warn-t">−{gm.chemistry.lastHit * LINE_CHANGE_COST} for {gm.chemistry.lastHit} reshuffled line{gm.chemistry.lastHit === 1 ? "" : "s"} last time out</span>}
      </div>
      <p className="small faint" style={{ marginTop: "var(--sp-2)" }}>Chemistry moves a little each day toward where it’s heading. Every line or pair you break up costs {LINE_CHANGE_COST}.</p>
    </Sheet>
  );
}
