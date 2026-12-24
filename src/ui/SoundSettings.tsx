/** The Sound section of the settings: on or off, how loud, and a bit of a game to try it with. */
import { useEffect, useRef } from "react";
import { ArenaSound, useSoundPref, useVolume } from "./arenaSound.ts";
import { Seg } from "./kit.tsx";

export default function SoundSettings() {
  const [on, setOn] = useSoundPref(), { volume, set } = useVolume();
  const snd = useRef<ArenaSound | null>(null);
  const hush = () => { snd.current?.close(); snd.current = null; };
  useEffect(() => hush, []);
  const listen = () => {
    try { const a = (snd.current ??= new ArenaSound()); a.resume(); a.shot(true); a.net(0.35); a.horn(0.7); a.whistle(4.6); } catch { /* no sound in this browser */ }
  };
  return (
    <section className="sheet sheet-pad">
      <h3 style={{ marginBottom: 4 }}>Sound</h3>
      <p className="small muted" style={{ margin: "0 0 var(--sp-3)" }}>The goal horn, the whistle, the shots and hits, and the anthem before a game. The sound button beside a game turns it on and off too.</p>
      <Seg label="Sound" value={on ? "on" : "off"} onChange={(v) => { setOn(v === "on"); if (v !== "on") hush(); }} options={[{ v: "on", label: "On" }, { v: "off", label: "Off" }]} />
      <div className="volume">
        <label htmlFor="volume">Volume</label>
        <input id="volume" type="range" min={0} max={100} step={5} value={volume} onChange={(e) => { const v = Number(e.target.value); set(v); if (!on && v > 0) setOn(true); }} aria-valuetext={`${volume}%`} />
        <output htmlFor="volume" className="num">{volume}%</output>
        <button type="button" className="btn" disabled={!on} onClick={listen}>Hear a goal</button>
      </div>
    </section>
  );
}
