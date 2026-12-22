/**
 * The 3D match view: the Unity build (unity/, built into public/unity by
 * scripts/build-unity.ps1) running in a canvas, fed by the position layer
 * (engine/choreo). It gets the home club's arena (engine/arenas.ts), both
 * clubs' colours and logos, and the timeline a little ahead of the playback
 * clock, and follows the show's clock (game seconds plus the dead time of the
 * stoppages: see useMatchPlayback), the speed and pauses. While play is dead
 * a caption says why (icing, offside, a frozen puck...).
 *
 * Like a broadcast it has a scorebug (the score, the period and its clock,
 * shots, a power play's time left) and replays: every goal again in slow
 * motion from three cameras while play is stopped after it, and at the start
 * of each period the last one's goals and best saves from two. It keeps the frames
 * around each of those moments as the timeline is worked out, and tells Unity
 * when on the show's clock to play each one (engine/choreo REPLAY).
 * The camera can be the broadcast view, the director's cuts or ice level.
 */
import { useEffect, useRef, useState } from "react";
import type { GameEvent } from "../engine/sim/events.ts";
import type { ShootoutView, Stoppage } from "./useMatchPlayback.ts";
import { Choreographer, PS, REPLAY, deadBefore, highlightsBefore, replayLength, stopCause, type Frame, type Role } from "../engine/choreo/choreo.ts";
import { skinOf } from "../engine/choreo/skin.ts";
import { stopPlan, type StopPlan } from "../engine/choreo/broadcast.ts";
import { arenaFor, arenaForUnity } from "../engine/arenas.ts";
import { teamColor } from "./teamColors.ts";
import { playerById, teamByTri } from "./league.ts";
import { useGm } from "./store.ts";
import { realRetired } from "./legacyOffice.ts";
import historyData from "../data/generated/history.json";
import { saveStorage } from "./saveStore.ts";

/** A club's banners: its Stanley Cups (the real ones, then any won in this league) and its retired numbers. */
function bannersFor(tri: string) {
  const gm = useGm.getState();
  const real = (historyData as unknown as { champions: Record<string, string>; throughSeason: number });
  const cups = Object.entries(real.champions).filter(([, t]) => t === tri).map(([y]) => Number(y));
  for (const h of gm.history ?? []) if (h.champion === tri && h.year + 1 > real.throughSeason) cups.push(h.year + 1);
  const numbers = [...realRetired(tri).filter((r) => !r.upcoming).map((r) => ({ number: r.number, name: r.name })), ...(gm.numbers ?? []).filter((n) => n.tri === tri).map((n) => ({ number: n.number, name: n.name }))];
  const seen = new Set<number>();
  return [
    ...[...new Set(cups)].sort((a, b) => a - b).map((y) => ({ kind: "cup", top: "STANLEY CUP CHAMPIONS", big: String(y) })),
    ...numbers.filter((n) => !seen.has(n.number) && seen.add(n.number)).map((n) => ({ kind: "number", top: n.name.split(" ").slice(-1)[0], big: String(n.number) })),
  ].slice(0, 48);
}

interface UnityInstance { SendMessage: (obj: string, method: string, arg?: string | number) => void; Quit: () => Promise<void> }
declare global { interface Window { createUnityInstance?: (canvas: HTMLCanvasElement, config: Record<string, unknown>, onProgress?: (p: number) => void) => Promise<UnityInstance> } }

const BASE = import.meta.env.BASE_URL;
/**
 * The clubs' logos for the 3D view. Unity won't fetch over plain http ("Insecure connection not allowed": the dev
 * server, a local copy), so on an http page each logo is fetched here and handed over as a blob URL (beta review
 * B-60). The desktop app and an https site pass the address as it is.
 */
const logoBlobs = new Map<string, string>();
const logoUrl = (tri: string) => logoBlobs.get(tri) ?? `${location.origin}${BASE}logos/hd/${tri}.png`; // (512 px, redrawn by scripts/visual/logos.mjs)
async function prepLogos(tris: string[]) {
  if (location.protocol !== "http:") return;
  await Promise.all(tris.filter((t) => !logoBlobs.has(t)).map(async (t) => {
    try { const r = await fetch(`${BASE}logos/hd/${t}.png`); if (r.ok) logoBlobs.set(t, URL.createObjectURL(await r.blob())); } catch { /* no crest: fine */ }
  }));
}
const AHEAD = 30; // show-seconds of timeline kept ahead of the clock
export type Camera3D = "broadcast" | "director" | "ice" | "close";
const CAMS: { v: Camera3D; label: string }[] = [{ v: "broadcast", label: "Broadcast" }, { v: "director", label: "Director" }, { v: "ice", label: "Ice level" }, { v: "close", label: "Close-up" }];

const scripts = new Map<string, Promise<void>>();
/** Load a script once (the same promise for every caller, so a second mount waits for the first load). */
function loadScript(src: string): Promise<void> {
  let p = scripts.get(src);
  if (!p) {
    p = new Promise<void>((res, rej) => {
      const s = document.createElement("script");
      s.src = src; s.async = true; s.dataset.unity = src;
      s.onload = () => res(); s.onerror = () => { scripts.delete(src); rej(new Error(`Couldn’t load ${src}`)); };
      document.body.appendChild(s);
    });
    scripts.set(src, p);
  }
  return p;
}

const info = (id: number) => {
  const p = playerById(id);
  if (!p) return undefined;
  const s = p.skater;
  return { pos: p.pos, skating: s ? (s.speed + s.acceleration + s.agility) / 3 : 60, name: p.name, number: p.jersey ?? null };
};

/** What the caption says while play is dead. */
function whistleText(s: Stoppage, short: (tri: string) => string, name: (id: number) => string): string | null {
  const who = s.team ? short(s.team) : "";
  switch (s.cause) {
    case "fight": return s.who?.length === 2 ? `Fight: ${name(s.who[0])} and ${name(s.who[1])}` : "Fight";
    case "scrum": return s.who?.length === 2 ? `Scrum at the net: ${name(s.who[0])} and ${name(s.who[1])}` : "Scrum at the net";
    case "frozen": return "Whistle: the goalie covers the puck";
    case "icing": return `Icing, ${who}`;
    case "offside": return `Offside, ${who}`;
    case "out": return "Whistle: the puck is out of play";
    case "penalty": return `Whistle: penalty on ${who}`;
    case "period": return "Faceoff to start the period";
    case "goal": return null; // the goal banner says it
    case "shootout": return null; // the shootout graphic says it
    case "penaltyShot": return null; // the penalty shot graphic says it
    default: return "Whistle";
  }
}

/** What the scorebug shows. */
export interface ScoreBug { period: number; remaining: number; shots: { home: number; away: number }; pp: { tri: string; left: number } | null; so?: ShootoutView | null }

/** A replay sent to Unity: when it runs on the show's clock, and what the graphic says. */
interface Sent { from: number; to: number; title: string; line: string; tri?: string }

/** How far through the period play is (0 to 1): the ice is flooded before each one and cut up by its end (only shovelled before overtime). */
const iceUse = (b?: ScoreBug) => !b ? 0.35 : Math.min(1, b.period <= 3 ? 1 - b.remaining / 1200 : 0.45 + 0.1 * (b.period - 3));
const periodName = (p: number) => (p === 1 ? "1st" : p === 2 ? "2nd" : p === 3 ? "3rd" : p === 4 ? "OT" : `${p - 3}OT`);
const mmss = (s: number) => { const v = Math.max(0, Math.ceil(s)); return `${Math.floor(v / 60)}:${String(v % 60).padStart(2, "0")}`; };

/** One engine at a time: two on the same canvas (the clubs changed while the first was still loading) crash each other. */
let engine: Promise<unknown> = Promise.resolve();
const quit = (u: UnityInstance) => Promise.race([u.Quit().catch(() => {}), new Promise((r) => setTimeout(r, 3000))]);

export default function Match3D({ events, homeTri, awayTri, show: clock, speed, running, held, stoppage, homeGoals, awayGoals, bug }: {
  events: readonly GameEvent[]; homeTri: string; awayTri: string; show: number; speed: number; running: boolean; held: boolean; stoppage: Stoppage | null; homeGoals: number; awayGoals: number; bug?: ScoreBug;
}) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const inst = useRef<UnityInstance | null>(null);
  const choreo = useRef<Choreographer | null>(null);
  // the events as of this render: Unity loads for a few seconds, and a new game may have begun meanwhile
  const evs = useRef(events);
  evs.current = events;
  const startedOn = useRef<readonly GameEvent[]>(events);
  const pushed = useRef(0);
  const sentRoles = useRef(0);
  // replays: the frames kept around each moment worth showing again, and what's been sent to Unity
  const clips = useRef(new Map<GameEvent, { at: number; frames: Frame[]; done: boolean }>());
  const scanned = useRef(0);
  const sentKeys = useRef(new Set<GameEvent>());
  const sentStops = useRef(new Set<GameEvent>());
  const [sent, setSent] = useState<Sent[]>([]);
  const [status, setStatus] = useState<"loading" | "ready" | "missing" | "offline" | "error">("loading");
  const [progress, setProgress] = useState(0);
  const [cam, setCam] = useState<Camera3D>(() => { try { return (saveStorage.getItem("nhl-gm-3d-cam") as Camera3D) || "broadcast"; } catch { return "broadcast"; } });

  const look = (id: number) => { const s = skinOf(id, homeTri); return { skin: s.tone, body: s.body ?? "" }; };
  const roleJson = (r: Role) => ({ id: r.id, team: r.team === "REF" ? "ref" : r.team === homeTri ? "home" : "away", kind: r.kind, number: r.number ?? -1, name: r.name, ...look(r.id) });

  // load the build, then the match
  useEffect(() => {
    let dead = false;
    const before = engine;
    engine = (async () => {
      // a mount torn down at once (React's development double mount) shouldn't boot a second engine on the same canvas
      await new Promise((r) => setTimeout(r, 40));
      if (dead) return;
      await before; // (the last one is still loading, or closing)
      if (dead) return;
      let manifest: { loader: string; data: string; framework: string; wasm: string; built?: string };
      try {
        let r: Response;
        try { r = await fetch(`${BASE}unity/build.json`, { cache: "no-store" }); }
        catch { if (!dead) setStatus("offline"); return; } // no answer at all: offline, or the server's down (a missing file is a 404)
        if (!r.ok) throw new Error("no build");
        manifest = await r.json();
      } catch { if (!dead) setStatus("missing"); return; }
      try {
        const dir = `${BASE}unity/Build/`;
        const v = `?v=${encodeURIComponent(manifest.built ?? "")}`; // a new build gets new addresses: no stale copy from the browser's cache
        await loadScript(dir + manifest.loader + v);
        if (!window.createUnityInstance || !canvas.current) throw new Error("no loader");
        const ready = new Promise<void>((res) => window.addEventListener("nhl3d-ready", () => res(), { once: true }));
        const u = await window.createUnityInstance(canvas.current, {
          dataUrl: dir + manifest.data + v, frameworkUrl: dir + manifest.framework + v, codeUrl: dir + manifest.wasm + v,
          companyName: "NHL GM", productName: "NHL GM 3D", productVersion: "1", devicePixelRatio: Math.min(2, window.devicePixelRatio || 1),
        }, (p) => setProgress(p));
        await ready;
        await prepLogos([homeTri, awayTri]);
        if (dead) { await quit(u); return; }
        inst.current = u;
        start(u);
        setStatus("ready");
      } catch (e) { console.error(e); if (!dead) setStatus("error"); }
    })();
    return () => { dead = true; const u = inst.current; inst.current = null; if (u) engine = Promise.all([engine, quit(u)]); };
  }, [homeTri, awayTri]); // eslint-disable-line react-hooks/exhaustive-deps

  /** Build the arena and clubs, and start the timeline from the top. */
  function start(u: UnityInstance) {
    const club = (tri: string) => ({ tri, name: teamByTri(tri)?.name ?? tri, shortName: teamByTri(tri)?.short ?? tri, primary: teamColor(tri).primary, secondary: teamColor(tri).secondary, logo: logoUrl(tri) });
    startedOn.current = evs.current;
    const c = new Choreographer({ home: homeTri, away: awayTri, events: evs.current, info });
    choreo.current = c;
    pushed.current = 0;
    sentRoles.current = c.roles.length;
    clips.current = new Map(); scanned.current = 0; sentKeys.current = new Set(); sentStops.current = new Set(); setSent([]);
    u.SendMessage("Bridge", "LoadMatch", JSON.stringify({
      arena: arenaForUnity(homeTri, bannersFor(homeTri)),
      home: club(homeTri), away: club(awayTri),
      roles: c.roles.map(roleJson),
    }));
    u.SendMessage("Bridge", "SetCamera", cam);
    feed(clock);
  }

  /** Keep the timeline a little ahead of the clock. */
  function feed(now: number) {
    const u = inst.current, c = choreo.current;
    if (!u || !c) return;
    if (startedOn.current[0] !== evs.current[0]) { start(u); return; } // a different game (the same two clubs again)
    if (now < pushed.current - AHEAD * 2) { start(u); return; } // played back from the start: begin again
    if (pushed.current > now + AHEAD / 2) return;
    const to = Math.max(now, pushed.current) + AHEAD;
    const frames = c.advanceTo(to);
    pushed.current = to;
    const roles = c.roles.slice(sentRoles.current).map(roleJson);
    sentRoles.current = c.roles.length;
    if (frames.length || roles.length) u.SendMessage("Bridge", "PushFrames", JSON.stringify({ frames, roles }));
    keepClips(c, frames);
    sendReplays(u, c);
    sendStops(u, c);
  }

  /** The moments worth a replay (goals and the best saves) as the timeline reaches them, and the frames around each. */
  function keepClips(c: Choreographer, frames: Frame[]) {
    const events = startedOn.current;
    for (; scanned.current < events.length; scanned.current++) {
      const e = events[scanned.current];
      if (!(e.type === "goal" || (e.type === "shot" && e.result === "save" && e.danger === "high"))) continue;
      const at = c.showTime(e);
      if (at == null) break; // not worked out yet: look again next time
      clips.current.set(e, { at, frames: [], done: false });
    }
    for (const clip of clips.current.values()) {
      if (clip.done) continue;
      for (const f of frames) if (f.t >= clip.at - REPLAY.before && f.t <= clip.at + REPLAY.after) clip.frames.push(f);
      if (frames.length && frames[frames.length - 1].t >= clip.at + REPLAY.after) clip.done = true;
    }
  }

  /** Tell Unity when to play each replay: a goal's in the stoppage after it, a period's highlights at the start of the next. */
  function sendReplays(u: UnityInstance, c: Choreographer) {
    const out: { from: number; to: number; at: number; cam: string; side: number; team: string; frames: Frame[] }[] = [];
    const whose = (tri: string) => (tri === homeTri ? "home" : "away");
    const add: Sent[] = [];
    const name = (id: number) => playerById(id)?.name ?? "";
    const sideOf = (clip: { at: number; frames: Frame[] }) => { const f = clip.frames.find((x) => x.t >= clip.at) ?? clip.frames[clip.frames.length - 1]; return f && f.puck[0] < 0 ? -1 : 1; };
    const events = startedOn.current;
    events.forEach((f, i) => {
      if (f.type !== "faceoff" || sentKeys.current.has(f)) return;
      const drop = c.showTime(f);
      if (drop == null) return;
      const cause = stopCause(events, i);
      if (cause === "goal") {
        let g: GameEvent | undefined;
        for (let j = i - 1; j >= 0 && events[j].clock === f.clock; j--) if (events[j].type === "goal") { g = events[j]; break; }
        const clip = g && clips.current.get(g);
        if (!g || g.type !== "goal" || !clip || !clip.done) return;
        const from = clip.at + REPLAY.goalAt;
        out.push({ from, to: from + replayLength(REPLAY.goalSpeed), at: clip.at, cam: "goal", side: sideOf(clip), team: whose(g.team), frames: clip.frames });
        add.push({ from, to: from + replayLength(REPLAY.goalSpeed), title: "Replay", line: `${name(g.scorer)} scores`, tri: g.team });
        sentKeys.current.add(f);
      } else if (cause === "period") {
        const moments = highlightsBefore(events, i);
        const list = moments.map((m) => clips.current.get(m));
        if (list.some((x) => !x || !x.done)) return;
        let from = drop - deadBefore(events, i) + REPLAY.reelAt;
        moments.forEach((m, k) => {
          const clip = list[k]!;
          const len = replayLength(REPLAY.reelSpeed);
          out.push({ from, to: from + len, at: clip.at, cam: k % 2 ? "reel2" : "reel", side: sideOf(clip), team: whose(m.type === "goal" || m.team !== homeTri ? (m.type === "goal" ? m.team : homeTri) : awayTri), frames: clip.frames });
          add.push({ from, to: from + len, title: `${periodName(m.period)}${m.period >= 4 ? "" : " period"} highlights`, line: m.type === "goal" ? `Goal: ${name(m.scorer)}` : `Save: ${name(m.goalie)} on ${name(m.shooter)}`, tri: m.type === "goal" ? m.team : (m.team === homeTri ? awayTri : homeTri) });
          from += len + REPLAY.gap;
        });
        sentKeys.current.add(f);
      }
    });
    if (out.length) { u.SendMessage("Bridge", "Replay", JSON.stringify({ clips: out })); setSent((s) => [...s, ...add]); }
  }

  /** Tell Unity's director about each stoppage before it comes. */
  function sendStops(u: UnityInstance, c: Choreographer) {
    const stops: StopPlan[] = [], events = startedOn.current;
    events.forEach((f, i) => {
      if (f.type !== "faceoff" || sentStops.current.has(f)) return;
      const drop = c.showTime(f);
      if (drop == null) return;
      sentStops.current.add(f);
      if (drop > 0) stops.push(stopPlan(events, i, drop, homeTri, (e) => c.showTime(e)));
    });
    if (stops.length) u.SendMessage("Bridge", "Stops", JSON.stringify({ stops }));
  }

  // follow the playback
  useEffect(() => {
    const u = inst.current;
    if (!u || status !== "ready") return;
    feed(clock);
    u.SendMessage("Bridge", "SetClock", `${clock.toFixed(2)}|${speed}|${running ? 0 : 1}|${iceUse(bug).toFixed(2)}|${bug?.period ?? 1}`);
  }, [clock, speed, running, status]); // eslint-disable-line react-hooks/exhaustive-deps
  // the arena's own scoreboard, over the ice
  const board = bug ? `${bug.period}|${bug.so ? "SO" : mmss(bug.remaining)}|${bug.shots.home}|${bug.shots.away}|${bug.so ? "" : bug.pp?.tri ?? ""}|${bug.pp && !bug.so ? mmss(bug.pp.left) : ""}` : "";
  useEffect(() => { if (status === "ready" && board) inst.current?.SendMessage("Bridge", "SetBoard", board); }, [board, status]);
  useEffect(() => { if (status === "ready") inst.current?.SendMessage("Bridge", "Hold", held ? "goal" : ""); }, [held, status]);
  // no flashing or sweeping lights after a goal for anyone whose system asks for less motion
  useEffect(() => {
    if (status !== "ready") return;
    const q = window.matchMedia("(prefers-reduced-motion: reduce)");
    const tell = () => inst.current?.SendMessage("Bridge", "Calm", q.matches ? "1" : "0");
    tell(); q.addEventListener("change", tell);
    return () => q.removeEventListener("change", tell);
  }, [status]);
  useEffect(() => { if (status === "ready") inst.current?.SendMessage("Bridge", "SetScore", `${homeGoals}|${awayGoals}`); }, [homeGoals, awayGoals, status]);
  useEffect(() => {
    if (status === "ready") inst.current?.SendMessage("Bridge", "SetCamera", cam);
    try { saveStorage.setItem("nhl-gm-3d-cam", cam); } catch { /* not saved: fine */ }
  }, [cam, status]);

  return (
    <div className="match3d">
      <canvas ref={canvas} id="nhl3d-canvas" className="match3d-canvas" tabIndex={-1} aria-label={`3D view of the game at ${arenaFor(homeTri).name}`} />
      {status !== "ready" && (
        <div className="match3d-cover">
          {status === "loading" && <span>Loading the arena{progress > 0 ? ` (${Math.round(progress * 100)}%)` : ""}…</span>}
          {status === "offline" && <span>The 3D view can’t be downloaded right now: you’re offline, or the game’s server isn’t answering. Once it has loaded online, it works offline after that. The 2D rink still works.</span>}
          {status === "missing" && <span>The 3D view isn’t built yet. Build it with <code>scripts/build-unity.ps1</code>.</span>}
          {status === "error" && <span>The 3D view couldn’t start in this browser. The 2D rink still works.</span>}
        </div>
      )}
      {status === "ready" && bug && (() => {
        const ab = (tri: string) => teamByTri(tri)?.short ?? tri;
        const row = (tri: string, goals: number, shots: number) => (
          <div className="bug-team" style={{ ["--club" as string]: teamColor(tri).primary }}>
            <span className="bug-tri">{tri}</span><span className="bug-goals num">{goals}</span><span className="bug-sog num" title="Shots on goal">{shots}</span>
          </div>
        );
        return (
          <div className="match3d-bug" aria-label={`${ab(awayTri)} ${awayGoals}, ${ab(homeTri)} ${homeGoals}, ${bug.so ? "shootout" : `${periodName(bug.period)} period, ${mmss(bug.remaining)} left`}`}>
            {row(awayTri, awayGoals, bug.shots.away)}
            {row(homeTri, homeGoals, bug.shots.home)}
            {bug.so ? <div className="bug-clock"><span>SO</span></div> : <div className="bug-clock"><span>{periodName(bug.period)}</span><span className="num">{mmss(bug.remaining)}</span></div>}
            {bug.so && (
              <div className="bug-so" aria-label={`Shootout: ${ab(awayTri)} ${bug.so.away.filter(Boolean).length}, ${ab(homeTri)} ${bug.so.home.filter(Boolean).length}`}>
                {([[awayTri, bug.so.away], [homeTri, bug.so.home]] as const).map(([tri, shots]) => (
                  <span key={tri} className="bug-so-team" style={{ ["--club" as string]: teamColor(tri).primary }}>
                    <span className="bug-tri">{tri}</span>
                    {shots.map((g, i) => <i key={i} className={g ? "so-goal" : "so-miss"} />)}
                    {Array.from({ length: Math.max(0, 3 - shots.length) }, (_, i) => <i key={`r${i}`} className="so-left" />)}
                  </span>
                ))}
              </div>
            )}
            {!bug.so && bug.pp && <div className="bug-pp" style={{ ["--club" as string]: teamColor(bug.pp.tri).primary }}><span>PP {bug.pp.tri}</span><span className="num">{mmss(bug.pp.left)}</span></div>}
          </div>
        );
      })()}
      {status === "ready" && bug?.so && (() => {
        // the shootout graphic: who's shooting, then how it went; the winners at the end
        const so = bug.so, name = (id: number) => playerById(id)?.name ?? "";
        const short = (tri: string) => teamByTri(tri)?.short ?? tri;
        const c = so.current;
        const [key, tri, title, line] = so.phase === "intro" ? ["intro", undefined, "Shootout", `${short(awayTri)} and ${short(homeTri)}`]
          : so.phase === "outro" ? ["outro", so.winner, "Shootout", `${short(so.winner ?? homeTri)} win it`]
          : c ? [`${c.round}-${c.team}-${c.scored ?? "n"}`, c.team, `Shootout, round ${c.round}`, c.scored == null ? name(c.shooter) : c.scored ? `${name(c.shooter)} scores` : `${name(c.shooter)} is stopped by ${name(c.goalie)}`]
          : ["none", undefined, "", ""];
        if (!title) return null;
        return (
          <div key={key} className="match3d-replay" style={{ ["--club" as string]: tri ? teamColor(tri).primary : "var(--tv-ink)" }} role="status">
            <span className="replay-title">{title}</span>
            <span className="replay-line">{line}</span>
          </div>
        );
      })()}
      {status === "ready" && !bug?.so && (() => {
        const r = sent.find((x) => clock >= x.from && clock < x.to);
        if (!r) return null;
        return (
          <div key={r.from} className="match3d-replay" style={{ ["--club" as string]: r.tri ? teamColor(r.tri).primary : "var(--tv-ink)" }} role="status">
            <span className="replay-title">{r.title}</span>
            <span className="replay-line">{r.line}</span>
          </div>
        );
      })()}
      {status === "ready" && stoppage?.ps && !sent.some((x) => clock >= x.from && clock < x.to) && (() => {
        // a penalty shot: the foul, then who's going in on whom, then how it went
        const ps = stoppage.ps, t = clock - ps.start, name = (id: number) => playerById(id)?.name ?? "";
        const goalie = (stoppage.team === homeTri ? awayTri : homeTri);
        const [key, tri, line] = t < PS.go - 1 ? ["foul", stoppage.team, `${name(ps.shooter)} is hauled down by ${name(ps.fouler)} (${ps.infraction.toLowerCase()})`]
          : t < PS.release ? ["on", stoppage.team, `${name(ps.shooter)} against ${name(ps.goalie)}`]
          : t < PS.release + (ps.scored ? 0.6 : 5) ? ["done", ps.scored ? stoppage.team : goalie, ps.scored ? `${name(ps.shooter)} scores` : `${name(ps.goalie)} stops ${name(ps.shooter)}`]
          : [null, undefined, ""];
        if (!key) return null;
        return (
          <div key={key} className="match3d-replay" style={{ ["--club" as string]: tri ? teamColor(tri).primary : "var(--tv-ink)" }} role="status">
            <span className="replay-title">Penalty shot</span>
            <span className="replay-line">{line}</span>
          </div>
        );
      })()}
      {status === "ready" && stoppage && !sent.some((x) => clock >= x.from && clock < x.to) && (() => {
        const text = whistleText(stoppage, (tri) => teamByTri(tri)?.short ?? tri, (id) => playerById(id)?.name ?? "");
        return text ? <div className="match3d-whistle" role="status">{text}</div> : null;
      })()}
      <div className="match3d-cams seg" role="radiogroup" aria-label="Camera">
        {CAMS.map((c) => <button key={c.v} type="button" role="radio" aria-checked={cam === c.v} onClick={() => setCam(c.v)}>{c.label}</button>)}
      </div>
    </div>
  );
}
