/** The commentary's voice, in the bar under the 3D view: on or off, and how loud. */
import { useVoicePref } from "./commentaryVoice.ts";

export function VoiceVolume({ className }: { className?: string }) {
  const { volume, setVolume, on } = useVoicePref();
  return <input type="range" className={className} min={0} max={100} step={5} value={volume} disabled={!on} aria-label="Commentary volume" title={`Commentary volume: ${volume}%`} onChange={(e) => setVolume(Number(e.target.value))} />;
}

export default function VoiceControl() {
  const { on, set } = useVoicePref();
  return (
    <span className="voice-control">
      <button type="button" className="btn btn-quiet arena-icon" aria-label="Commentary voice" aria-pressed={on} title={`Commentary voice ${on ? "on" : "off"}`} onClick={() => set(!on)}>
        <svg width="16" height="18" viewBox="0 0 16 18" fill="none" stroke="currentColor" strokeWidth="1.6" aria-hidden="true"><rect x="5" y="1" width="6" height="9.5" rx="3" fill="currentColor" /><path d="M2 8.5a6 6 0 0 0 12 0M8 14.5V17" />{!on && <path d="M1.5 16.5L14.5 1.5" strokeWidth="2" />}</svg>
      </button>
      <VoiceVolume className="voice-volume" />
    </span>
  );
}
