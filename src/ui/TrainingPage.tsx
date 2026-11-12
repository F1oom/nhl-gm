/**
 * Training: your club's practice intensity and each player's development
 * focus. Changes to focus show up in the offseason, when players develop.
 */
import { useGm, usePlayerPool } from "./store.ts";
import { rosterOf } from "./league.ts";
import { arcOf, curveDelta, ARC_LABEL, ARC_NOTE } from "../engine/arcs.ts";
import {
  SKATER_FOCUS, GOALIE_FOCUS, FOCUS_LABEL, FOCUS_ATTRS, INTENSITY_LABEL, INTENSITY_EFFECT, INJURY_RISK,
  weakestFocus, focusAverage, type Focus, type Intensity,
} from "../engine/training.ts";
import { PageHead, Sheet, Seg } from "./kit.tsx";
import PlayerLink from "./PlayerLink.tsx";

const outlook = (d: number) => (d > 0 ? `+${d} a year` : d < 0 ? `−${-d} a year` : "Holding steady");

export default function TrainingPage() {
  const tri = useGm((s) => s.teamTri);
  const training = useGm((s) => s.training);
  const setFocus = useGm((s) => s.setFocus);
  const setIntensity = useGm((s) => s.setIntensity);
  const pool = usePlayerPool();
  if (!tri) return <PageHead title="Training" sub="Pick a team on Roster & lines first." />;

  const roster = rosterOf(tri, pool).sort((a, b) => (a.age ?? 27) - (b.age ?? 27) || b.overall - a.overall);
  const vets = roster.filter((p) => (p.age ?? 27) >= 30).length;
  const focused = Object.keys(training.focus).filter((id) => roster.some((p) => p.id === Number(id))).length;
  const risk = INJURY_RISK[training.intensity];

  return (
    <>
      <PageHead title="Training" sub="Practice intensity applies all season. Development focus pays off in the offseason, when players develop." />

      <Sheet title="Practice intensity" tools={<Seg label="Practice intensity" value={training.intensity} onChange={(v: Intensity) => setIntensity(v)} options={(["light", "normal", "hard"] as Intensity[]).map((v) => ({ v, label: INTENSITY_LABEL[v] }))} />}>
        <p>{INTENSITY_EFFECT[training.intensity]}</p>
        <div className="stats" style={{ marginTop: "var(--sp-3)" }}>
          <div className="stat"><div className={`v ${risk > 1 ? "bad-t" : risk < 1 ? "good-t" : ""}`}>{risk === 1 ? "Normal" : `${risk > 1 ? "+" : "−"}${Math.round(Math.abs(risk - 1) * 100)}%`}</div><div className="k">injury rate</div></div>
          <div className="stat"><div className="v">{vets}</div><div className="k">veterans 30+ {training.intensity === "hard" ? "grumbling (−3 morale)" : training.intensity === "light" ? "enjoying it (+2 morale)" : "on the roster"}</div></div>
        </div>
      </Sheet>

      <div style={{ height: "var(--sp-4)" }} />
      <Sheet title="Development focus" note={`${focused} player${focused === 1 ? "" : "s"} with a focus`} pad={false}>
        <table className="tbl">
          <thead><tr><th className="l">Player</th><th>Age</th><th>OVR</th><th>POT</th><th className="l">Outlook</th><th className="l">Arc</th><th className="l">Focus</th><th className="l">Focus area</th></tr></thead>
          <tbody>
            {roster.map((p) => {
              const isG = p.pos === "G";
              const attrs = (p.skater ?? p.goalie ?? {}) as unknown as Record<string, number>;
              const focus: Focus = training.focus[p.id] ?? "balanced";
              const arc = arcOf(p.id);
              const d = curveDelta(p.overall, p.age ?? 27, p.potential ?? p.overall, p.pos, arc);
              const suggest = weakestFocus(attrs, isG);
              const avg = focus !== "balanced" ? focusAverage(attrs, focus) : null;
              return (
                <tr key={p.id}>
                  <td className="l"><PlayerLink id={p.id} name={p.name} /> <span className="faint small">{p.pos}</span></td>
                  <td>{p.age}</td>
                  <td className="strong">{p.overall}</td>
                  <td className={(p.potential ?? 0) > p.overall ? "good-t" : "dim"}>{p.potential ?? "—"}</td>
                  <td className={`l small ${d > 0 ? "good-t" : d < 0 ? "warn-t" : "muted"}`}>{outlook(d)}</td>
                  <td className={`l small ${arc === "steady" ? "faint" : ""}`} title={ARC_NOTE[arc]}>{ARC_LABEL[arc]}</td>
                  <td className="l">
                    <select className="field" style={{ width: 150 }} aria-label={`Development focus for ${p.name}`} value={focus} onChange={(e) => setFocus(p.id, e.target.value as Focus)}>
                      {(isG ? GOALIE_FOCUS : SKATER_FOCUS).map((f) => <option key={f} value={f}>{FOCUS_LABEL[f]}{f === suggest ? " (weakest area)" : ""}</option>)}
                    </select>
                  </td>
                  <td className="l small" title={focus !== "balanced" ? FOCUS_ATTRS[focus].join(", ") : undefined}>
                    {avg != null ? <>{FOCUS_LABEL[focus]} <strong>{avg}</strong></> : <span className="faint">Even spread</span>}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
        <div className="sheet-foot small muted">
          The arc is your staff's read on each player's career curve: late bloomers keep growing longer, early peakers slip sooner, some age slowly and some fade fast. Every summer can bring a surprise either way, and production, ice time and a veteran linemate tilt the odds. A growing player's focus area grows twice as fast while the rest grows a little slower. For a veteran in decline, the focus area holds steady while the rest fades faster.
          Overall rating doesn't change with focus; how he plays does.
        </div>
      </Sheet>
    </>
  );
}
