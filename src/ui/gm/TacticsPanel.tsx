import { useGm } from "../store.ts";
import { REGULAR_SEASON_GAMES } from "../../engine/season/schedule.ts";
import { DEFAULT_TACTICS, BACKUP_SHARE, TACTIC_LABELS, type Tactics } from "../../engine/tactics.ts";

type Key = keyof typeof TACTIC_LABELS;

const HELP: Record<Key, Record<string, string>> = {
  style: {
    offensive: "Push the pace: more chances for, but more left behind. Higher-event games favour the better team.",
    balanced: "No tilt either way.",
    defensive: "Clog the neutral zone: fewer chances against, fewer for. Low-event games give underdogs a shot.",
  },
  forecheck: {
    passive: "Sit back: fewer penalties and fresher legs, but opponents get more looks.",
    normal: "Standard pressure.",
    aggressive: "Hound the puck: more turnovers forced, but more penalties and faster fatigue.",
  },
  deployment: {
    ride: "Stars play big minutes and wear down late; the 4th line barely plays.",
    balanced: "A typical depth chart — top lines lean a little heavier.",
    roll: "Even minutes across all four lines; fresh legs, but your depth plays real time.",
  },
  goalieWorkload: {
    heavy: "Starter plays nearly every night, but tires (less so with high stamina).",
    normal: "A typical starter / backup split.",
    split: "Backup gets close to half the starts; the starter stays fresh.",
  },
  goaliePull: {
    conservative: "Pull late (~1:15 down one): fewer empty-netters against, less time to tie it.",
    normal: "Pull around 2:10 down one, 3:10 down two.",
    aggressive: "Pull early (~3:20 down one): more time with six attackers, more empty-netters against.",
  },
};

const TITLES: Record<Key, string> = { style: "Style", forecheck: "Forecheck", deployment: "Line deployment", goalieWorkload: "Goalie workload", goaliePull: "Pulling the goalie" };

export default function TacticsPanel({ tri }: { tri: string }) {
  const saved = useGm((s) => s.tactics[tri]);
  const setTactics = useGm((s) => s.setTactics);
  const t: Tactics = { ...DEFAULT_TACTICS, ...saved };
  const set = (patch: Partial<Tactics>) => setTactics(tri, { ...t, ...patch });
  const isDefault = (Object.keys(DEFAULT_TACTICS) as (keyof Tactics)[]).every((k) => t[k] === DEFAULT_TACTICS[k]);

  const starts = Math.round(REGULAR_SEASON_GAMES * (1 - BACKUP_SHARE[t.goalieWorkload]));

  const Row = ({ k }: { k: Key }) => {
    const opts = Object.entries(TACTIC_LABELS[k]) as [string, string][];
    const value = t[k] as string;
    return (
      <div style={{ padding: "var(--sp-3) 0", borderBottom: "1px solid var(--rule)" }}>
        <div className="row-wrap" style={{ justifyContent: "space-between" }}>
          <h3 style={{ fontSize: "var(--fs-base)" }}>{TITLES[k]}</h3>
          <div className="seg" role="radiogroup" aria-label={TITLES[k]}>
            {opts.map(([v, text]) => (
              <button key={v} type="button" role="radio" aria-checked={value === v} onClick={() => set({ [k]: v } as Partial<Tactics>)}>{text}</button>
            ))}
          </div>
        </div>
        <p className="small muted" style={{ marginTop: 6 }}>
          {HELP[k][value]}
          {k === "goalieWorkload" && ` The starter gets about ${starts} of ${REGULAR_SEASON_GAMES} starts.`}
        </p>
      </div>
    );
  };

  return (
    <section className="sheet">
      <div className="sheet-head">
        <h2>Tactics</h2>
        <span className="note">{isDefault ? "Standard" : "Your settings"}</span>
        <div className="tools"><button className="btn btn-sm" onClick={() => setTactics(tri, DEFAULT_TACTICS)} disabled={isDefault}>Reset</button></div>
      </div>
      <div style={{ padding: "0 var(--sp-4) var(--sp-3)" }}>
        <Row k="style" />
        <Row k="forecheck" />
        <Row k="deployment" />
        <Row k="goalieWorkload" />
        <Row k="goaliePull" />
        <label className="row" style={{ paddingTop: "var(--sp-3)", cursor: "pointer", alignItems: "flex-start" }}>
          <input type="checkbox" checked={t.adaptive} onChange={(e) => set({ adaptive: e.target.checked })} style={{ marginTop: 3 }} />
          <span><strong>Adapt to the score.</strong> <span className="muted">In the last 10 minutes, chase when trailing and lock it down when leading.</span></span>
        </label>
      </div>
      <div className="sheet-foot">Changes apply from your next game, mid-season included. A new style or forecheck is a system your players have to learn: it costs a little until they do. Plans for single opponents are under Club, Game plan.</div>
    </section>
  );
}
