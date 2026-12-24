/**
 * The 3D match view: the Unity build (unity/, built into public/unity by
 * scripts/build-unity.ps1) running in a canvas, fed by the position layer
 * (engine/choreo). It gets the home club's arena (engine/arenas.ts), both
 * clubs' colours and logos, and the timeline a little ahead of the playback
 * clock, and follows the show's clock (game seconds plus the dead time of the
 * stoppages: see useMatchPlayback), the speed and pauses.
 *
 * Like a broadcast it has graphics (the score bar, goals, penalties: see
 * Broadcast.tsx) and replays: every goal again in slow
 * motion from three cameras while play is stopped after it, and at the start
 * of each period the last one's goals and best saves from two. It keeps the frames
 * around each of those moments as the timeline is worked out, and tells Unity
 * when on the show's clock to play each one (engine/choreo REPLAY).
 * The camera can be the broadcast view, the director's cuts or ice level.
 */
import { useEffect, useLayoutEffect, useRef, useState, type ReactNode, type RefObject } from "react";
import type { GameEvent } from "../engine/sim/events.ts";
import type { Stoppage } from "./useMatchPlayback.ts";
import { Choreographer, REPLAY, deadBefore, highlightsBefore, replayLength, stopCause, type Frame, type Role } from "../engine/choreo/choreo.ts";
import { skinOf } from "../engine/choreo/skin.ts";
import { CUP, type CupNight } from "../engine/choreo/cup.ts";
import { stopPlan, type StopPlan } from "../engine/choreo/broadcast.ts";
import { arenaFor, arenaForUnity } from "../engine/arenas.ts";
import { teamColor } from "./teamColors.ts";
import { playerById, teamByTri } from "./league.ts";
import { useGm } from "./store.ts";
import { realRetired } from "./legacyOffice.ts";
import historyData from "../data/generated/history.json";
import { saveStorage } from "./saveStore.ts";
import Broadcast from "./Broadcast.tsx";
import { USUAL, kitFor3D, standsFor, type Jerseys } from "./kitRoom.ts";
import type { KitJson } from "./kitArt.ts";
import type { ArenaSound } from "./arenaSound.ts";
import { IceSounds, type IceSound } from "../engine/choreo/iceSounds.ts";
import { No3D, putAway3D, show3D, type UnityInstance } from "./engine3d.ts";
import { mmss, periodName, type GoalEvent, type ScoreBug, type SeasonSoFar, type Sent } from "./tvGraphics.ts";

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

const BASE = import.meta.env.BASE_URL;
/**
 * The clubs' logos for the 3D view. Unity won't fetch over plain http ("Insecure connection not allowed": the dev
 * server, a local copy), so on an http page each logo is fetched here and handed over as a blob URL (beta review
 * B-60). The desktop app and an https site pass the address as it is.
 */
const logoBlobs = new Map<string, string>();
const logoUrl = (tri: string) => logoBlobs.get(tri) ?? `${location.origin}${BASE}logos/hd/${tri}.png`; // (1024 px, made by scripts/visual/logos.mjs)
async function prepLogos(tris: string[]) {
  if (location.protocol !== "http:") return;
  await Promise.all(tris.filter((t) => !logoBlobs.has(t)).map(async (t) => {
    try { const r = await fetch(`${BASE}logos/hd/${t}.png`); if (r.ok) logoBlobs.set(t, URL.createObjectURL(await r.blob())); } catch { /* no crest: fine */ }
  }));
}
const AHEAD = 30; // show-seconds of timeline kept ahead of the clock
export type Camera3D = "broadcast" | "director" | "ice" | "close";
const CAMS: { v: Camera3D; label: string }[] = [{ v: "broadcast", label: "Broadcast" }, { v: "director", label: "Director" }, { v: "ice", label: "Ice level" }, { v: "close", label: "Close-up" }];

/** A player, or one of your prospects you've called up. */
const findPlayer = (id: number) => playerById(id) ?? useGm.getState().prospects.find((p) => p.id === id);
const info = (id: number) => {
  const p = findPlayer(id);
  if (!p) return undefined;
  const s = p.skater;
  return { pos: p.pos, skating: s ? (s.speed + s.acceleration + s.agility) / 3 : 60, name: p.name, number: p.jersey ?? null };
};

/** How far through the period play is (0 to 1): the ice is flooded before each one and cut up by its end (only shovelled before overtime). */
const iceUse = (b: ScoreBug) => Math.min(1, b.period <= 3 ? 1 - b.remaining / 1200 : 0.45 + 0.1 * (b.period - 3));

export default function Match3D({ events, homeTri, awayTri, show: clock, speed, running, held, stoppage, homeGoals, awayGoals, bug, clock: gameClock, goal, goalCard, revealed, season, nameOf, sound, jerseys = USUAL, cupNight, cup = null }: {
  events: readonly GameEvent[]; homeTri: string; awayTri: string; show: number; speed: number; running: boolean; held: boolean; stoppage: Stoppage | null; homeGoals: number; awayGoals: number; bug: ScoreBug;
  clock: number; goal: GoalEvent | null; goalCard: ReactNode /* the 2D rink's, for while there's no picture to put the graphics on */; revealed: readonly GameEvent[]; season?: SeasonSoFar; nameOf: (id: number) => string;
  sound?: RefObject<ArenaSound | null>;
  jerseys?: Jerseys;
  cupNight?: CupNight; cup?: { winner: string; at: number } | null; // a win tonight wins the Cup; it's been won, and it's being celebrated
}) {
  const view = useRef<HTMLDivElement>(null); // the engine's canvas goes in here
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
  const sentStops = useRef(new Set<GameEvent>()), sentCup = useRef(false);
  // what the play between the shots sounds like: read off the frames as they're made, heard as the clock gets there
  const ear = useRef(new IceSounds());
  const toHear = useRef<IceSound[]>([]);
  const [sent, setSent] = useState<Sent[]>([]);
  const [status, setStatus] = useState<"loading" | "ready" | "missing" | "offline" | "error">("loading");
  const [progress, setProgress] = useState(0);
  const [cam, setCam] = useState<Camera3D>(() => { try { return (saveStorage.getItem("nhl-gm-3d-cam") as Camera3D) || "broadcast"; } catch { return "broadcast"; } });

  // what they're wearing: drawn before the match goes in, and again whenever it's changed
  const kits = useRef<{ home: KitJson; away: KitJson } | null>(null);
  const wear = useRef(jerseys);
  wear.current = jerseys;
  const dress = async () => { const j = wear.current, [home, away] = await Promise.all([kitFor3D(homeTri, j.home), kitFor3D(awayTri, j.away)]); return { home, away }; };

  const look = (id: number) => { const s = skinOf(id, homeTri); return { skin: s.tone, body: s.body ?? "" }; };
  const roleJson = (r: Role) => ({ id: r.id, team: r.team === "REF" ? "ref" : r.team === homeTri ? "home" : "away", kind: r.kind, number: r.number ?? -1, name: r.name, ...look(r.id) });

  // bring the engine in (the first time, it has to load), then the match; put it away as the view closes, while its canvas is still in the page
  useLayoutEffect(() => {
    const el = view.current!;
    let dead = false;
    setStatus("loading");
    (async () => {
      try {
        const [u, on] = await Promise.all([show3D(el, `3D view of the game at ${arenaFor(homeTri).name}`, (p) => { if (!dead) setProgress(p); }), dress().catch(() => null) /* (plain ones, then) */, prepLogos([homeTri, awayTri])]);
        if (dead) return;
        inst.current = u; kits.current = on;
        start(u);
        // two frames, so the cover comes off this arena and not the last one
        await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
        if (!dead) setStatus("ready");
      } catch (e) { if (!(e instanceof No3D)) console.error(e); if (!dead) setStatus(e instanceof No3D ? e.why : "error"); }
    })();
    return () => { dead = true; inst.current = null; putAway3D(el); };
  }, [homeTri, awayTri]); // eslint-disable-line react-hooks/exhaustive-deps

  /** Build the arena and clubs, and start the timeline from the top. */
  function start(u: UnityInstance) {
    const club = (tri: string) => ({ tri, name: teamByTri(tri)?.name ?? tri, shortName: teamByTri(tri)?.short ?? tri, primary: teamColor(tri).primary, secondary: teamColor(tri).secondary, logo: logoUrl(tri), ...(kits.current ? { kit: kits.current[tri === homeTri ? "home" : "away"] } : {}) });
    startedOn.current = evs.current;
    const c = new Choreographer({ home: homeTri, away: awayTri, events: evs.current, info, cup: cupNight });
    choreo.current = c;
    pushed.current = 0; ear.current = new IceSounds(); toHear.current = [];
    sentRoles.current = c.roles.length;
    clips.current = new Map(); scanned.current = 0; sentKeys.current = new Set(); sentStops.current = new Set(); sentCup.current = false; setSent([]);
    const crowd = standsFor(homeTri, awayTri, wear.current);
    u.SendMessage("Bridge", "LoadMatch", JSON.stringify({
      arena: arenaForUnity(homeTri, bannersFor(homeTri), season?.outdoor), wear: crowd.wear,
      home: club(homeTri), away: club(awayTri),
      roles: c.roles.map(roleJson),
    }));
    u.SendMessage("Bridge", "SetCamera", cam);
    void crowd.url().then((sheet) => { if (inst.current === u && choreo.current === c) u.SendMessage("Bridge", "Stands", sheet); }).catch(() => { /* plain sweaters in the clubs' colours, then */ });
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
    toHear.current.push(...ear.current.read(frames, c.roles));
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
    const name = (id: number) => findPlayer(id)?.name ?? "";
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
        add.push({ from, to: from + replayLength(REPLAY.goalSpeed), title: "Replay", line: `${name(g.scorer)} scores`, tri: g.team, goal: g });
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
    // the Cup's won: the director has the whole celebration
    const k = c.cup;
    if (k && !sentCup.current) { sentCup.current = true; stops.push({ from: k.from, to: k.from + CUP.length, replay: 0, replayEnd: 0, cause: "cup", team: k.team, who: [k.hero, k.beaten, ...k.hands] }); }
    if (stops.length) u.SendMessage("Bridge", "Stops", JSON.stringify({ stops }));
  }

  // a change of jerseys, on the players where they stand
  useEffect(() => {
    if (status !== "ready") return;
    let stale = false;
    void dress().then((on) => {
      if (stale || !inst.current || (on.home === kits.current?.home && on.away === kits.current?.away)) return;
      kits.current = on; inst.current.SendMessage("Bridge", "Dress", JSON.stringify(on));
    }).catch(() => { /* they keep what they have on */ });
    return () => { stale = true; };
  }, [jerseys.home, jerseys.away, status]); // eslint-disable-line react-hooks/exhaustive-deps

  // follow the playback
  useEffect(() => {
    const u = inst.current;
    if (!u || status !== "ready") return;
    feed(clock);
    u.SendMessage("Bridge", "SetClock", `${clock.toFixed(2)}|${speed}|${running ? 0 : 1}|${iceUse(bug).toFixed(2)}|${bug.period}`);
    const q = toHear.current, a = sound?.current;
    while (q.length && q[0].t <= clock + 0.03 * speed) {
      const e = q.shift()!;
      if (a && running && !stoppage && !held && speed <= 4 && clock - e.t < 0.3 * speed) a.ice(e, (e.t - clock) / speed); // (not while play's dead, nor the ones a jump went past)
    }
  }, [clock, speed, running, status]); // eslint-disable-line react-hooks/exhaustive-deps
  // the arena's own scoreboard, over the ice
  const board = `${bug.period}|${bug.so ? "SO" : mmss(bug.remaining)}|${bug.shots.home}|${bug.shots.away}|${bug.so ? "" : bug.pp?.tri ?? ""}|${bug.pp && !bug.so ? mmss(bug.pp.left) : ""}`;
  useEffect(() => { if (status === "ready") inst.current?.SendMessage("Bridge", "SetBoard", board); }, [board, status]);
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
      <div ref={view} className="match3d-canvas" />
      {status !== "ready" && (
        <div className="match3d-cover">
          {status === "loading" && <span>Loading the arena{progress > 0 ? ` (${Math.round(progress * 100)}%)` : ""}…</span>}
          {status === "offline" && <span>The 3D view can’t be downloaded right now: you’re offline, or the game’s server isn’t answering. Once it has loaded online, it works offline after that. The 2D rink still works.</span>}
          {status === "missing" && <span>The 3D view isn’t built yet. Build it with <code>scripts/build-unity.ps1</code>.</span>}
          {status === "error" && <span>The 3D view couldn’t start in this browser. The 2D rink still works.</span>}
        </div>
      )}
      {status === "ready" ? <Broadcast home={homeTri} away={awayTri} goals={{ home: homeGoals, away: awayGoals }} bug={bug} show={clock} clock={gameClock} speed={speed} stoppage={stoppage} goal={goal} revealed={revealed} sent={sent} cup={cup && { ...cup, hands: choreo.current?.cup?.hands ?? [] }} season={season} nameOf={nameOf} /> : goalCard}
      <div className="match3d-cams seg" role="radiogroup" aria-label="Camera">
        {CAMS.map((c) => <button key={c.v} type="button" role="radio" aria-checked={cam === c.v} onClick={() => setCam(c.v)}>{c.label}</button>)}
      </div>
    </div>
  );
}
