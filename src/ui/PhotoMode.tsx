/**
 * Photo mode, over the 3D view: play's stopped and the camera is yours. Drag to go round, drag with two fingers (or
 * with the right button, or Shift) to slide across, wheel or pinch to come nearer; the arrow keys do it too. The
 * picture is taken by the engine itself, at up to twice the size of the view and without any of the graphics
 * (unity Bridge.Photo), and saved as a file.
 */
import { useEffect, useRef, useState } from "react";
import type { UnityInstance } from "./engine3d.ts";

const WIDE = 2560;
export default function PhotoMode({ engine, name, onClose }: { engine: UnityInstance; name: string; onClose: () => void }) {
  const tell = (m: string) => engine.SendMessage("Bridge", "Photo", m);
  const pad = useRef<HTMLDivElement>(null);
  const [lens, setLens] = useState(35);
  const [shot, setShot] = useState<{ url: string; file: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const taken = useRef(0), last = useRef<string | null>(null);

  // Esc leaves it, and only it (not the pop-up or the game it's over)
  const close = useRef(onClose); close.current = onClose;
  useEffect(() => {
    const esc = (e: KeyboardEvent) => { if (e.key === "Escape") { e.preventDefault(); e.stopImmediatePropagation(); close.current(); } };
    window.addEventListener("keydown", esc, true);
    return () => window.removeEventListener("keydown", esc, true);
  }, []);
  useEffect(() => {
    tell("on"); pad.current?.focus({ preventScroll: true });
    return () => { tell("off"); if (last.current) URL.revokeObjectURL(last.current); };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  // the picture's ready: save it, and keep a small print of it on the screen
  useEffect(() => {
    const got = (e: Event) => {
      const url = URL.createObjectURL((e as CustomEvent<Blob>).detail), file = `${name}${++taken.current > 1 ? ` ${taken.current}` : ""}.jpg`;
      if (last.current) URL.revokeObjectURL(last.current); last.current = url;
      const a = document.createElement("a"); a.href = url; a.download = file; a.click();
      setBusy(false); setShot({ url, file });
    };
    window.addEventListener("nhl3d-picture", got);
    return () => window.removeEventListener("nhl3d-picture", got);
  }, [name]);
  const take = () => { if (busy) return; setBusy(true); setShot(null); tell(`take|${WIDE}`); setTimeout(() => setBusy(false), 6000); };

  // the wheel has to be ours before the page scrolls (React's own listener can't stop it)
  useEffect(() => {
    const el = pad.current!;
    const wheel = (e: WheelEvent) => { e.preventDefault(); tell(`dolly|${Math.exp(Math.max(-120, Math.min(120, e.deltaY)) * 0.0014).toFixed(4)}`); };
    el.addEventListener("wheel", wheel, { passive: false });
    return () => el.removeEventListener("wheel", wheel);
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const down = useRef(new Map<number, { x: number; y: number }>());
  const move = (e: React.PointerEvent) => {
    const at = down.current.get(e.pointerId); if (!at) return;
    const dx = e.clientX - at.x, dy = e.clientY - at.y, high = pad.current!.clientHeight, all = down.current;
    if (all.size === 2) {
      const other = [...all].find(([k]) => k !== e.pointerId)![1], was = Math.hypot(at.x - other.x, at.y - other.y), now = Math.hypot(e.clientX - other.x, e.clientY - other.y);
      if (was > 8 && now > 8) tell(`dolly|${(was / now).toFixed(4)}`);
      tell(`pan|${(dx / 2 / high).toFixed(4)}|${(dy / 2 / high).toFixed(4)}`);
    } else if (e.shiftKey || e.buttons & 2 || e.buttons & 4) tell(`pan|${(dx / high).toFixed(4)}|${(dy / high).toFixed(4)}`);
    else tell(`orbit|${(dx * 0.22).toFixed(2)}|${(dy * 0.16).toFixed(2)}`);
    all.set(e.pointerId, { x: e.clientX, y: e.clientY });
  };
  const up = (e: React.PointerEvent) => { down.current.delete(e.pointerId); };
  const KEYS: Record<string, string> = { ArrowLeft: "orbit|4|0", ArrowRight: "orbit|-4|0", ArrowUp: "orbit|0|3", ArrowDown: "orbit|0|-3", w: "walk|0|1", s: "walk|0|-1", a: "walk|-1|0", d: "walk|1|0", "+": "dolly|0.92", "=": "dolly|0.92", "-": "dolly|1.087" };
  const key = (e: React.KeyboardEvent) => {
    if (e.ctrlKey || e.metaKey || e.altKey || (e.target as HTMLElement).tagName === "INPUT") return;
    const m = KEYS[e.key.length === 1 ? e.key.toLowerCase() : e.key]; if (!m) return;
    e.preventDefault(); tell(m);
  };

  return (
    <div className="photo" role="group" aria-label="Photo mode" onKeyDown={key}>
      <div ref={pad} className="photo-pad" tabIndex={0} aria-label="The camera: drag or use the arrow keys to go round, W A S D to move, plus and minus to come nearer or back off"
        onPointerDown={(e) => { e.currentTarget.setPointerCapture(e.pointerId); down.current.set(e.pointerId, { x: e.clientX, y: e.clientY }); }}
        onPointerMove={move} onPointerUp={up} onPointerCancel={up} onContextMenu={(e) => e.preventDefault()} />
      <p className="photo-how">Drag to go round, scroll to come closer, Shift and drag to slide across</p>
      {shot && <a className="photo-print" href={shot.url} download={shot.file} title="Save it again"><img src={shot.url} alt="The picture you just took" /><span>Saved to your downloads</span></a>}
      <div className="photo-bar">
        <label className="photo-lens">Zoom
          <input type="range" min={0} max={100} value={100 - ((lens - 8) / 62) * 100} onChange={(e) => { const v = 8 + ((100 - Number(e.target.value)) / 100) * 62; setLens(v); tell(`lens|${v.toFixed(1)}`); }} />
        </label>
        <button type="button" className="btn btn-primary" onClick={take} disabled={busy}>{busy ? "Taking it…" : "Take the picture"}</button>
        <button type="button" className="btn" onClick={onClose}>Done</button>
      </div>
    </div>
  );
}
