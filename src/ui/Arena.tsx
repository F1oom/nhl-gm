/**
 * Where hockey's played and watched: a place of its own over the whole game, dark as a building before the lights come
 * up, with none of the front office's menus. A game you coach, an exhibition, a tournament game and the highlights all
 * open in it, on the full screen unless Settings says not to.
 */
import * as Dialog from "@radix-ui/react-dialog";
import { useEffect, useRef, type ReactNode } from "react";
import { goFull, holdScreen, isFull, leaveFull, useGameFull, useIsFull } from "./arenaScreen.ts";
import { lockScroll } from "./scrollLock.ts";

export default function Arena({ title, onLeave, full = true, children }: {
  title: string; // read out by screen readers
  onLeave: () => void; // Escape, once it isn't on the full screen: leave, or ask first
  full?: boolean; // on to the full screen now (left out before a game's started)
  children: ReactNode;
}) {
  const el = useRef<HTMLDivElement>(null), off = useRef(0);
  useEffect(() => { const unlock = lockScroll(), give = holdScreen(); return () => { unlock(); give(); }; }, []);
  useEffect(() => { if (full && useGameFull.getState().on) goFull(); }, [full]);
  useEffect(() => {
    const f = () => { if (!isFull()) off.current = Date.now(); };
    document.addEventListener("fullscreenchange", f); return () => document.removeEventListener("fullscreenchange", f);
  }, []);
  return (
    <Dialog.Root open>
      <Dialog.Portal>
        <Dialog.Content ref={el} className="arena" aria-describedby={undefined}
          onOpenAutoFocus={(e) => { e.preventDefault(); el.current?.focus({ preventScroll: true }); }}
          onPointerDownOutside={(e) => e.preventDefault()} onInteractOutside={(e) => e.preventDefault()}
          onEscapeKeyDown={(e) => {
            // the first Escape gives the screen back and stays at the game; the next one leaves. (The browser takes the
            // first one itself, and it can still arrive here after; one held down isn't a second press)
            e.preventDefault();
            if (e.repeat || Date.now() - off.current < 600) return;
            if (isFull()) leaveFull(); else onLeave();
          }}>
          <Dialog.Title className="sr-only">{title}</Dialog.Title>
          {children}
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}

/** On to the full screen, or back to the window. */
export function FullScreenButton() {
  const full = useIsFull(), say = full ? "Leave full screen" : "Full screen";
  if (typeof document !== "undefined" && !document.fullscreenEnabled) return null; // (an iPhone hasn't one)
  return (
    <button type="button" className="btn btn-quiet arena-icon" aria-label={say} title={full ? "Leave full screen (Esc)" : say} onClick={() => (full ? leaveFull() : goFull())}>
      <svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true">{full ? <path d="M6 1v5H1M10 1v5h5M6 15v-5H1M10 15v-5h5" /> : <path d="M1 6V1h5M15 6V1h-5M1 10v5h5M15 10v5h-5" />}</svg>
    </button>
  );
}

export function SoundButton({ on, onChange }: { on: boolean; onChange: (on: boolean) => void }) {
  const say = on ? "Sound on" : "Sound off";
  return (
    <button type="button" className="btn btn-quiet arena-icon" aria-label="Sound" aria-pressed={on} title={`${say}: the goal horn, the whistle, the shots and the hits`} onClick={() => onChange(!on)}>
      <svg width="18" height="16" viewBox="0 0 18 16" fill="none" stroke="currentColor" strokeWidth="1.6" aria-hidden="true"><path d="M1 5.5h3L8 2v12l-4-3.5H1z" fill="currentColor" />{on ? <path d="M11 5a4 4 0 0 1 0 6M13.4 2.6a7.6 7.6 0 0 1 0 10.8" /> : <path d="M11.5 5.5l5 5M16.5 5.5l-5 5" />}</svg>
    </button>
  );
}
