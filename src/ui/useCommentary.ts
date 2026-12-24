/**
 * The commentary for a game as it plays back (commentary.ts): what's on the air now. It follows the playback whichever
 * view is up, so switching between them partway through carries on from the same place.
 */
import { useEffect, useRef, useState } from "react";
import type { GameEvent } from "../engine/sim/events.ts";
import type { PlaybackState, Stoppage } from "./useMatchPlayback.ts";
import { CommentaryVoice, useVoicePref } from "./commentaryVoice.ts";
import type { Topic } from "./leagueTalk.ts";
import { Booth, Caller, Talker, sayable, type Call, type Names, type OnAir } from "./commentary.ts";

const BREATH = 0.25; // seconds between one line said and the next
const LOADING = 5; // the most seconds what's to be said waits for the opening clips to come in
const JUMP = 40; // this many events at once is a jump (skipped to the end, or a tab that was in the background): only how it ended is news

/** The stoppages with room for a chat. */
const CHATTY = new Set<Stoppage["cause"]>(["frozen", "icing", "offside", "out", "penalty", "goal", "period", "other"]);

export function useCommentary({ state, names, on, aloud = false, league, cup, startAt = 0, atBreak = false }: {
  state: PlaybackState; names: Names; on: boolean;
  aloud?: boolean; // said, not written: only what there's a clip of, and time for
  league?: readonly Topic[]; // what there is to say about the season it's part of
  cup: string | null; // who's won the Cup, if this game wins it
  startAt?: number; // the game clock it was picked up at, after a reload
  atBreak?: boolean; // stopped at an intermission: not a pause, so what's being said is finished
}): OnAir | null {
  const caller = useRef<Caller | null>(null), booth = useRef<Booth | null>(null), talker = useRef<Talker | null>(null), waiting = useRef<{ c: Call; due: number }[]>([]);
  const first = useRef<GameEvent | undefined>(undefined), so = useRef(false), clock = useRef({ t: 0, last: 0 }), held = useRef(0);
  const [air, setAir] = useState<OnAir | null>(null);
  const going = state.running || state.done || atBreak;
  const now = useRef(names); now.current = names;

  // the voice: there while it's wanted, and gone (mid-word) once it isn't
  const voice = useRef<CommentaryVoice | null>(null), volume = useVoicePref((s) => s.volume), mode = useRef(aloud);
  useEffect(() => {
    if (!aloud) return;
    held.current = 0;
    try { voice.current = new CommentaryVoice(useVoicePref.getState().volume); } catch { return; }
    const wake = () => voice.current?.wake();
    window.addEventListener("pointerdown", wake); window.addEventListener("keydown", wake);
    return () => { window.removeEventListener("pointerdown", wake); window.removeEventListener("keydown", wake); voice.current?.close(); voice.current = null; };
  }, [aloud]);
  useEffect(() => { voice.current?.volume(volume); }, [volume]);
  useEffect(() => { voice.current?.pause(!going); }, [going, aloud]);
  const newBooth = () => {
    const n: Names = { get home() { return now.current.home; }, get away() { return now.current.away; }, player: (id) => now.current.player(id), club: (t) => now.current.club(t) };
    return aloud ? new Booth(n, (line) => (voice.current?.seconds(line.id) ?? 0) + BREATH, undefined, undefined, (id) => !!voice.current?.has(id)) : new Booth(n);
  };

  const newTalker = () => new Talker({ home: names.home, away: names.away }, league, undefined, undefined, aloud ? (id) => !!voice.current?.has(id) : undefined);

  const step = () => {
    const c = clock.current, real = performance.now();
    const gone = going && c.last ? Math.min(0.5, (real - c.last) / 1000) : 0, hold = aloud && !!voice.current && !voice.current.ready && held.current < LOADING;
    if (hold) held.current += gone; else c.t += gone;
    c.last = going ? real : 0; // (none of a pause counts, or what's being said would be cut short after it)
    if (hold) return;
    let next = booth.current?.step(c.t) ?? null;
    // nobody's talking and play's stopped: the two of them might chat (a voice needs the time to)
    if (!next && talker.current && !state.done && !state.flying && !state.shootout && (atBreak || (state.stoppage && CHATTY.has(state.stoppage.cause))) && !(aloud && state.speed > 2)) {
      const chat = talker.current.next(state.revealed, c.t, state.show);
      if (chat) next = booth.current!.chat(chat, [state.homeGoals, state.awayGoals], c.t, aloud);
    }
    setAir((was) => (was === next ? was : next));
  };

  useEffect(() => {
    const evs = state.revealed;
    if (!caller.current || !caller.current.follows(evs) || (evs.length > 0 && first.current !== evs[0])) { // a new game, or this one from the start again
      caller.current = new Caller({ home: names.home, away: names.away }, startAt); booth.current = newBooth(); talker.current = newTalker();
      waiting.current = []; first.current = evs[0]; so.current = false; mode.current = aloud;
    }
    if (mode.current !== aloud) { mode.current = aloud; booth.current = newBooth(); talker.current = newTalker(); waiting.current = []; } // (the other view: what was on is dropped, and it goes on from the next call)
    if (going && !state.flying && state.pregame == null) { // (a goal's shot on its way: not a word until it's in; nor over the introductions and the anthem before the game)
      const jumped = evs.length - caller.current.count > JUMP, calls = caller.current.read(evs, cup);
      if (jumped) { waiting.current = []; booth.current!.clear(); }
      for (const c of calls) if (!jumped || c.moments[0].startsWith("final") || c.moments[0] === "cup" || c.moments[0] === "so.win") waiting.current.push({ c, due: jumped ? state.show : state.show + c.wait });
      if (state.shootout && !so.current) { so.current = true; if (state.shootout.phase === "intro") waiting.current.push({ c: caller.current.shootoutNext(), due: state.show }); }
      const ready = waiting.current.filter((w) => (state.show >= w.due || state.done) && !(w.c.drop && state.stoppage));
      if (ready.length) { waiting.current = waiting.current.filter((w) => !ready.includes(w)); booth.current!.add(ready.map((w) => w.c).filter((c) => !aloud || sayable(c, state.speed)).map((c) => (aloud && state.speed > 2 ? { ...c, react: 0 } : c)), clock.current.t); }
    }
    step();
  });
  // once play's stopped for good, or for the intermission, nothing else moves it on
  useEffect(() => {
    if (state.running || !going || (!air && !atBreak)) return;
    const t = setInterval(step, 200); return () => clearInterval(t);
  }, [state.running, going, air, atBreak]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => { if (aloud && air) void voice.current?.say(air.id); else voice.current?.hush(); }, [air, aloud]);

  return on || aloud ? air : null;
}
