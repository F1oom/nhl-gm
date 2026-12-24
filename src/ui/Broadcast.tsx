/**
 * The broadcast's graphics over the 3D view, in one style of our own: the score bar (logos, goals, shots, the period's
 * clock, a power play's clock, why play stopped), one big graphic at a time along the bottom (the matchup, a goal,
 * penalties, a period break, a penalty shot, the shootout, the final) and the replay label. What they say and when
 * is in tvGraphics.ts. Everything is sized from the picture's width, so it reads the same in the page and full
 * screen. A club's crest sits on white and its colour ends on a slant, as in the replay wipe (unity Wipe.cs).
 */
import { Fragment, useEffect, useRef, useState, type CSSProperties, type ReactNode } from "react";
import type { GameEvent } from "../engine/sim/events.ts";
import type { Stoppage } from "./useMatchPlayback.ts";
import { arenaFor } from "../engine/arenas.ts";
import { SHOT_TYPE_LABEL, ZONE_LABEL, zoneOf, shotDistance } from "../engine/sim/shotLoc.ts";
import { tvClub } from "./teamColors.ts";
import { playerById, teamByTri } from "./league.ts";
import PregameGraphics from "./PregameGraphics.tsx";
import TeamLogo, { hasLogo } from "./TeamLogo.tsx";
import { toi } from "./format.ts";
import { byPeriod, goalTitle, graphicNow, manpower, mmss, ofPeriod, penaltyRows, periodName, periodWords, replayNow, tally, whistleNow, type GoalEvent, type Graphic, type Moment, type ScoreBug, type SeasonSoFar, type Sent } from "./tvGraphics.ts";

const short = (tri: string) => teamByTri(tri)?.short ?? tri;
/** A club's colours, for a graphic of it. */
export const tvStyle = (tri?: string): CSSProperties => {
  const c = tri ? tvClub(tri) : { fill: "var(--tv-stripe)", on: "var(--tv-ink)", line: "var(--tv-ink-3)" };
  return { ["--club" as string]: c.fill, ["--on" as string]: c.on, ["--line" as string]: c.line };
};
/** The club's crest; a country, which hasn't one here, gets its letters. */
export const Crest = ({ tri }: { tri: string }) => <span className="tv-crest">{hasLogo(tri) ? <TeamLogo tri={tri} size={96} /> : <b className="tv-code" aria-hidden="true">{tri}</b>}</span>;

/** Keeps the last graphic up for a moment as it slides away. */
export function Slot({ k, className, children }: { k: string | null; className: string; children: ReactNode }) {
  const last = useRef<{ k: string; node: ReactNode } | null>(null);
  const [old, setOld] = useState<{ k: string; node: ReactNode } | null>(null);
  useEffect(() => {
    if (!last.current || last.current.k === k) return;
    setOld(last.current);
    const t = setTimeout(() => setOld(null), 240);
    return () => clearTimeout(t);
  }, [k]);
  useEffect(() => { last.current = k ? { k, node: children } : null; });
  return (
    <>
      {old && old.k !== k && <div key={old.k} className={`${className} tv-out`} aria-hidden>{old.node}</div>}
      {k && <div key={k} className={className}>{children}</div>}
    </>
  );
}

export function Bar({ home, away, goals, bug, tab, scored }: { home: string; away: string; goals: { home: number; away: number }; bug: ScoreBug; tab: string | null; scored: string | null }) {
  const mp = manpower(bug, home, away), so = bug.so;
  const side = (tri: string, n: number, shots: number, marks?: boolean[]) => (
    <div className={`tv-club${scored === tri ? " tv-scored" : ""}`} style={tvStyle(tri)}>
      <Crest tri={tri} />
      <span className="tv-tri"><b>{tri}</b><small>{shots} {shots === 1 ? "shot" : "shots"}</small></span>
      <span key={n} className="tv-goals num">{n}</span>
      {marks ? <span className="tv-under tv-marks">{marks.map((g, i) => <i key={i} className={g ? "so-goal" : "so-miss"} />)}{Array.from({ length: Math.max(0, 3 - marks.length) }, (_, i) => <i key={`r${i}`} />)}</span>
        : mp?.tri === tri ? <span className="tv-under"><span>{mp.text}</span>{mp.left != null && <span className="num">{mmss(mp.left)}</span>}</span> : null}
    </div>
  );
  const clock = bug.done ? "Final" : so ? "Shootout" : null;
  return (
    <div className="tv-bar">
      <div className="tv-clubs" role="img" aria-label={`${short(away)} ${goals.away}, ${short(home)} ${goals.home}. Shots ${bug.shots.away} to ${bug.shots.home}. ${clock ?? `${periodWords(bug.period)}, ${mmss(bug.remaining)} left`}${mp ? `. ${short(mp.tri)}, ${mp.text.toLowerCase()}${mp.left != null ? `, ${mmss(mp.left)} left` : ""}` : ""}${so ? `. Shootout goals ${so.away.filter(Boolean).length} to ${so.home.filter(Boolean).length}` : ""}`}>
        {side(away, goals.away, bug.shots.away, so?.away)}
        {side(home, goals.home, bug.shots.home, so?.home)}
        <div className="tv-clock">{clock ? <b className="tv-word">{clock}</b> : <><small>{periodName(bug.period)}</small><b className="num">{mmss(bug.remaining)}</b></>}</div>
      </div>
      <div className="tv-tabs" role="status"><Slot k={tab} className="tv-tab">{tab}</Slot></div>
    </div>
  );
}

/** A player's line: crest, number on the club's colour, name, and what about him. */
export function Row({ tri, id, name, title, children, stat, statLabel }: { tri: string; id: number; name: string; title?: string; children?: ReactNode; stat?: number; statLabel?: string }) {
  const n = playerById(id)?.jersey;
  return (
    <div className="tv-row" style={tvStyle(tri)}>
      <Crest tri={tri} />
      <span className="tv-num"><b className="num">{n ?? ""}</b></span>
      <div className="tv-say">
        {title && <small className="tv-title">{title}</small>}
        <b className="tv-name">{name}</b>
        {children && <span className="tv-line">{children}</span>}
      </div>
      {stat != null && <div className="tv-stat"><b className="num">{stat}</b><small>{statLabel}</small></div>}
    </div>
  );
}

export const howScored = (g: GoalEvent) => g.awarded ? "Hauled down with the goalie pulled" : g.emptyNet ? "Into the empty net" : g.x != null && g.shotType ? `${SHOT_TYPE_LABEL[g.shotType].replace(/^./, (c) => c.toUpperCase())} from ${ZONE_LABEL[zoneOf({ x: g.x, y: g.y ?? 0 })]}, ${Math.round(shotDistance({ x: g.x, y: g.y ?? 0 }))} ft${g.rebound ? ", off a rebound" : g.rush ? ", off the rush" : ""}` : "";

export default function Broadcast({ home, away, goals, bug, show, clock, speed, stoppage, goal, revealed, sent, season, nameOf, cup = null, pregame = null, bar = true }: {
  home: string; away: string; goals: { home: number; away: number }; bug: ScoreBug; show: number; clock: number; speed: number;
  stoppage: Stoppage | null; goal: GoalEvent | null; revealed: readonly GameEvent[]; sent: readonly Sent[]; season?: SeasonSoFar; nameOf: (id: number) => string; cup?: Moment["cup"];
  pregame?: Moment["pregame"]; bar?: boolean; // the show before the game, while it’s on; the score bar (the 2D rink has its own)
}) {
  const name = (id: number) => playerById(id)?.name ?? nameOf(id);
  // when things began, on the show's clock: this stoppage, the last goal, and the game (as the picture came up)
  const seen = useRef<{ stop: Stoppage | null; stopAt: number; last: { goal: GoalEvent; at: number } | null; introAt: number | null; show: number } | null>(null);
  if (!seen.current || show < seen.current.show - 1) seen.current = { stop: null, stopAt: show, last: null, introAt: bug.period === 1 && show >= 0 && show < 90 ? show : null, show }; // the first time, or played again from the start
  const s = seen.current;
  if (s.show < 0 && show >= 0 && show - s.show > 1) s.introAt = show; // (the show was skipped: the matchup, then)
  s.show = show;
  if (s.stop !== stoppage) { s.stop = stoppage; s.stopAt = show; }
  if (goal && s.last?.goal !== goal) s.last = { goal, at: show };

  const m: Moment = { show, speed, period: bug.period, clock, done: bug.done, revealed, stoppage, stopAt: s.stopAt, goal, last: s.last, introAt: s.introAt, sent, so: bug.so ?? null, cup, pregame, home, away, short, full: (tri) => teamByTri(tri)?.name ?? tri, name };
  const g = graphicNow(m), r = replayNow(sent, show);

  const draw = (g: Graphic): ReactNode => {
    switch (g.kind) {
      case "goal": {
        const n = tally(revealed, g.goal, g.goal.scorer, "g", season);
        const a = g.goal.assists.map((id) => { const t = tally(revealed, g.goal, id, "a", season); return `${name(id)}${t.season != null ? ` (${t.season})` : ""}`; });
        const start = revealed.find((e) => e.type === "periodStart" && e.period === g.goal.period)?.clock ?? 0;
        return (
          <Row tri={g.goal.team} id={g.goal.scorer} name={name(g.goal.scorer)} title={`${goalTitle(g.goal, n.tonight)}, ${toi(g.goal.clock - start)} ${ofPeriod(g.goal.period)}`}
            stat={n.season ?? (n.tonight > 1 ? n.tonight : undefined)} statLabel={n.season != null ? (season!.playoffs ? "in the playoffs" : "this season") : "tonight"}>
            {g.assists && !g.goal.awarded ? (a.length ? `Assists: ${a.join(", ")}` : "Unassisted") : howScored(g.goal)}
          </Row>
        );
      }
      case "penalties": return penaltyRows(g.pens).slice(0, 3).map((p, i) => <Row key={p.id} tri={p.team} id={p.id} name={name(p.id)} title={i ? undefined : `Penalt${g.pens.length > 1 ? "ies" : "y"}`}>{p.line}</Row>);
      case "shot": return <Row tri={g.team} id={g.shooter} name={name(g.shooter)} title={g.title}>{g.line}</Row>;
      case "pregame": return <PregameGraphics g={g.g} />;
      case "words": return <div className="tv-row" style={tvStyle(g.team)}>{g.team ? <Crest tri={g.team} /> : <><Crest tri={away} /><Crest tri={home} /></>}<div className="tv-say"><small className="tv-title">{g.title}</small><b className="tv-name">{g.text}</b>{g.line && <span className="tv-line">{g.line}</span>}</div></div>;
      case "matchup": {
        const goalie = (tri: string) => { const e = revealed.find((x) => x.type === "lineChange" && x.team === tri && x.goalie != null); return e?.type === "lineChange" ? e.goalie ?? null : null; };
        const arena = arenaFor(home), side = (tri: string, at: string) => {
          const id = goalie(tri), rec = id != null ? season?.goalies[id] : undefined;
          return (
            <div className={`tv-side ${at}`} style={tvStyle(tri)}>
              <Crest tri={tri} />
              <div className="tv-say"><b className="tv-name">{teamByTri(tri)?.name ?? tri}</b>{season?.records[tri] && <span className="tv-line num">{season.records[tri]}</span>}{id != null && <span className="tv-line">In goal: {name(id)}{rec ? `, ${rec}` : ""}</span>}</div>
            </div>
          );
        };
        return <><div className="tv-sides">{side(away, "tv-away")}<span className="tv-at">at</span>{side(home, "tv-home")}</div><div className="tv-foot">{season?.venue ?? `${arena.name}${arena.city ? `, ${arena.city}` : ""}`}</div></>;
      }
      case "board": {
        const t = byPeriod(revealed, home, g.after, bug.so ?? null), tied = goals.home === goals.away, lead = goals.home > goals.away ? home : away;
        const how = bug.so ? " in a shootout" : g.after > 3 ? " in overtime" : "", hi = Math.max(goals.home, goals.away), lo = Math.min(goals.home, goals.away);
        const line = (tri: string, by: number[], n: number, shots: number) => (
          <tr style={tvStyle(tri)}><th scope="row"><Crest tri={tri} /><b>{short(tri)}</b></th>{by.map((x, i) => <td key={i} className="num">{x}</td>)}<td className="num tv-sum">{n}</td><td className="num tv-shots">{shots}</td></tr>
        );
        return (
          <>
            <div className="tv-head"><b>{g.final ? "Final" : g.after <= 3 ? `After the ${periodName(g.after)}` : `After ${periodWords(g.after)}`}</b><span>{g.final ? `${short(lead)} win ${hi} to ${lo}${how}` : tied ? `Tied at ${hi}` : `${short(lead)} lead ${hi} to ${lo}`}</span></div>
            <table><thead><tr><td />{t.cols.map((c) => <th key={c} scope="col">{c}</th>)}<th scope="col">Goals</th><th scope="col">Shots</th></tr></thead><tbody>{line(away, t.away, goals.away, bug.shots.away)}{line(home, t.home, goals.home, bug.shots.home)}</tbody></table>
          </>
        );
      }
    }
  };

  const counted = goal ?? (stoppage?.cause === "goal" && speed <= 1 && s.last && show - s.last.at < 5 ? s.last.goal : null);
  return (
    <div className="tv">
      <div className="tv-area">
        {bar && <Bar home={home} away={away} goals={goals} bug={bug} tab={bug.done ? null : whistleNow(m)} scored={counted?.team ?? null} />}
        <div role="status"><Slot k={r ? `r${r.from}` : null} className="tv-replay">{r && <Fragment>{r.tri && <span style={tvStyle(r.tri)}><Crest tri={r.tri} /></span>}<div className="tv-say"><small className="tv-title">{r.title}</small><b>{r.line}</b></div></Fragment>}</Slot></div>
        <div role="status"><Slot k={g?.key ?? null} className={`tv-lower tv-${g?.kind === "pregame" ? g.g.kind : g?.kind ?? "gone"}`}>{g && draw(g)}</Slot></div>
      </div>
    </div>
  );
}
