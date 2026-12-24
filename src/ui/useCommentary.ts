/**
 * The commentary for a game as it plays back (commentary.ts): what's on the air now. It follows the playback whichever
 * view is up, so switching between them partway through carries on from the same place.
 */
import { useEffect, useRef, useState } from "react";
import type { GameEvent } from "../engine/sim/events.ts";
import type { PlaybackState } from "./useMatchPlayback.ts";
import { Booth, Caller, type Call, type Names, type OnAir } from "./commentary.ts";

const JUMP = 40; // this many events at once is a jump (skipped to the end, or a tab that was in the background): only how it ended is news

export function useCommentary({ state, names, on, cup, startAt = 0, atBreak = false }: {
  state: PlaybackState; names: Names; on: boolean;
  cup: string | null; // who's won the Cup, if this game wins it
  startAt?: number; // the game clock it was picked up at, after a reload
  atBreak?: boolean; // stopped at an intermission: not a pause, so what's being said is finished
}): OnAir | null {
  const caller = useRef<Caller | null>(null), booth = useRef<Booth | null>(null), waiting = useRef<{ c: Call; due: number }[]>([]);
  const first = useRef<GameEvent | undefined>(undefined), so = useRef(false), clock = useRef({ t: 0, last: 0 });
  const [air, setAir] = useState<OnAir | null>(null);
  const going = state.running || state.done || atBreak;
  const now = useRef(names); now.current = names;

  const step = () => {
    const c = clock.current, real = performance.now();
    if (going && c.last) c.t += Math.min(0.5, (real - c.last) / 1000);
    c.last = real;
    const next = booth.current?.step(c.t) ?? null;
    setAir((was) => (was === next ? was : next));
  };

  useEffect(() => {
    const evs = state.revealed;
    if (!caller.current || !caller.current.follows(evs) || (evs.length > 0 && first.current !== evs[0])) { // a new game, or this one from the start again
      const n: Names = { get home() { return now.current.home; }, get away() { return now.current.away; }, player: (id) => now.current.player(id), club: (t) => now.current.club(t) };
      caller.current = new Caller({ home: names.home, away: names.away }, startAt); booth.current = new Booth(n);
      waiting.current = []; first.current = evs[0]; so.current = false;
    }
    if (going && !state.flying) { // (a goal's shot on its way: not a word until it's in)
      const jumped = evs.length - caller.current.count > JUMP, calls = caller.current.read(evs, cup);
      if (jumped) { waiting.current = []; booth.current!.clear(); }
      for (const c of calls) if (!jumped || c.moments[0].startsWith("final") || c.moments[0] === "cup" || c.moments[0] === "so.win") waiting.current.push({ c, due: jumped ? state.show : state.show + c.wait });
      if (state.shootout && !so.current) { so.current = true; if (state.shootout.phase === "intro") waiting.current.push({ c: caller.current.shootoutNext(), due: state.show }); }
      const ready = waiting.current.filter((w) => (state.show >= w.due || state.done) && !(w.c.drop && state.stoppage));
      if (ready.length) { waiting.current = waiting.current.filter((w) => !ready.includes(w)); booth.current!.add(ready.map((w) => w.c), clock.current.t); }
    }
    step();
  });
  // once play's stopped for good, or for the intermission, nothing else moves it on
  useEffect(() => {
    if (state.running || !going || !air) return;
    const t = setInterval(step, 200); return () => clearInterval(t);
  }, [state.running, going, air]); // eslint-disable-line react-hooks/exhaustive-deps

  return on ? air : null;
}
