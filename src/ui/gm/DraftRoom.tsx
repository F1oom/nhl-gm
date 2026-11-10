import { useMemo, useState } from "react";
import { useGm, draftClassYear } from "../store.ts";
import { teamByTri } from "../league.ts";
import { generateProspectClass } from "../../engine/offseason/prospects.ts";
import {
  scoutReport, perceivedValue, consensusValue, SCOUT_BUDGET, MAX_SCOUT_LEVEL, SCOUT_LEVEL_LABEL,
} from "../../engine/offseason/scouting.ts";
import type { LeaguePlayer } from "../../engine/roster.ts";
import type { View } from "../../App.tsx";
import { PageHead, Seg, TeamTag } from "../kit.tsx";

type SortKey = "consensus" | "mine";
const POS_FILTERS = ["All", "F", "D", "G"] as const;

/** The scouting board: prospects with your reports, a budget, and a scout button. */
function ProspectBoard({ prospects, canDraft, onDraft, title }: {
  prospects: LeaguePlayer[]; canDraft: boolean; onDraft?: (id: number) => void; title: string;
}) {
  const scoutProspect = useGm((s) => s.scoutProspect);
  const scouting = useGm((s) => s.scouting);
  const classYear = useGm((s) => draftClassYear(s));
  const levelOf = (id: number) => (scouting.year === classYear ? (scouting.levels[id] ?? 0) : 0);
  const [sortBy, setSortBy] = useState<SortKey>("consensus");
  const [pos, setPos] = useState<(typeof POS_FILTERS)[number]>("All");

  const spent = scouting.year === classYear ? Object.values(scouting.levels).reduce((a, b) => a + b, 0) : 0;
  const left = SCOUT_BUDGET - spent;

  const consensusRank = useMemo(() => {
    const m = new Map<number, number>();
    [...prospects].sort((a, b) => consensusValue(b) - consensusValue(a)).forEach((p, i) => m.set(p.id, i + 1));
    return m;
  }, [prospects]);

  const rows = prospects
    .filter((p) => pos === "All" || (pos === "F" ? p.pos !== "D" && p.pos !== "G" : p.pos === pos))
    .map((p) => ({ p, r: scoutReport(p, levelOf(p.id)) }))
    .sort((a, b) => sortBy === "consensus"
      ? consensusRank.get(a.p.id)! - consensusRank.get(b.p.id)!
      : perceivedValue(b.p, b.r) - perceivedValue(a.p, a.r))
    .slice(0, 120);

  const rating = (est: number, half: number, exact: boolean, good?: boolean) => (
    <span className={good ? "good-t" : undefined}><strong>{est}</strong>{!exact && <span className="faint xs"> ±{half}</span>}</span>
  );

  return (
    <section className="sheet">
      <div className="sheet-head" style={{ flexWrap: "wrap", alignItems: "center" }}>
        <h2>{title}</h2>
        <Seg label="Order" value={sortBy} onChange={setSortBy} options={[{ v: "consensus", label: "Consensus rank" }, { v: "mine", label: "My board" }]} />
        <Seg label="Position" value={pos} onChange={setPos} options={POS_FILTERS.map((f) => ({ v: f, label: f }))} />
        <span className="tools small">
          <strong className={left > 0 ? "accent-t" : "bad-t"}>{left}</strong> <span className="muted">of {SCOUT_BUDGET} scouting assignments left</span>
        </span>
      </div>
      <div className="tbl-wrap" style={{ maxHeight: 560, overflowY: "auto" }}>
        <table className="tbl compact">
          <thead>
            <tr>
              <th className="l" title="Public consensus rank">Rank</th><th className="l">Prospect</th><th className="l">Pos</th><th>Age</th>
              <th title="Estimated current rating">OVR</th><th title="Estimated ceiling">POT</th><th className="l">Report</th><th />
            </tr>
          </thead>
          <tbody>
            {rows.map(({ p, r }) => (
              <tr key={p.id}>
                <td className="l dim">{consensusRank.get(p.id)}</td>
                <td className="l">{p.name}</td>
                <td className="l dim">{p.pos}</td>
                <td>{p.age}</td>
                <td>{rating(r.ovr, (r.ovrHi - r.ovrLo) / 2, r.exact)}</td>
                <td>{rating(r.pot, Math.round((r.potHi - r.potLo) / 2), r.exact)}</td>
                <td className="l">
                  <span className="row" style={{ gap: 3 }} title={SCOUT_LEVEL_LABEL[r.level]} aria-label={SCOUT_LEVEL_LABEL[r.level]}>
                    {Array.from({ length: MAX_SCOUT_LEVEL }, (_, i) => (
                      <span key={i} style={{ width: 14, height: 5, borderRadius: 2, background: i < r.level ? (r.exact ? "var(--good)" : "var(--accent)") : "var(--rule)" }} />
                    ))}
                    <span className="xs faint" style={{ marginLeft: 4 }}>{SCOUT_LEVEL_LABEL[r.level]}</span>
                  </span>
                </td>
                <td>
                  <span className="row" style={{ justifyContent: "flex-end", gap: 4 }}>
                    {!r.exact && <button className="btn btn-sm btn-quiet" onClick={() => scoutProspect(p.id)} disabled={left <= 0} title="Spend one assignment to sharpen this report">Scout</button>}
                    {canDraft && onDraft && <button className="btn btn-sm btn-primary" onClick={() => onDraft(p.id)}>Draft</button>}
                  </span>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div className="sheet-foot">
        Ratings are your scouts' estimates; the true value is inside the ± range. Each assignment narrows it, and a full report ({MAX_SCOUT_LEVEL} assignments) shows the truth.
        The consensus rank is the public board and is sometimes wrong. Other teams draft from their own imperfect boards.
      </div>
    </section>
  );
}

export default function DraftRoom({ go }: { go?: (v: View) => void }) {
  const draft = useGm((s) => s.draft);
  const you = useGm((s) => s.teamTri);
  const classYear = useGm((s) => draftClassYear(s));
  const draftSelect = useGm((s) => s.draftSelect);
  const draftAutoTo = useGm((s) => s.draftAutoTo);
  const draftSimRest = useGm((s) => s.draftSimRest);
  const upcoming = useMemo(() => (draft ? [] : generateProspectClass(classYear, 240, classYear)), [draft, classYear]);

  if (!draft) {
    return (
      <>
        <PageHead title={`${classYear} draft: scouting`} sub="The draft opens when you start the offseason. Scout the class now so you know who to take." />
        <ProspectBoard prospects={upcoming} canDraft={false} title={`${classYear} class, ${upcoming.length} prospects`} />
      </>
    );
  }

  const complete = draft.onClock >= draft.order.length;
  const onClockTeam = draft.order[draft.onClock];
  const yourPick = onClockTeam === you;
  const yourRemaining = draft.order.slice(draft.onClock).filter((t) => t === you).length;
  const pick = (id: number) => { draftSelect(id); if (you) draftAutoTo(you); };
  const myPicks = draft.picks.filter((p) => p.team === you);

  return (
    <>
      <PageHead
        title={`${draft.year} NHL draft`}
        sub={complete ? "The draft is complete." : `Pick ${draft.onClock + 1} of ${draft.order.length}, round ${Math.floor(draft.onClock / 32) + 1}.`}
        actions={<>
          {!complete && !yourPick && <button className="btn btn-primary" onClick={() => you && draftAutoTo(you)}>Skip to my pick</button>}
          {!complete && <button className="btn" onClick={draftSimRest} title="Your picks come from your scouting board">Sim the rest of the draft</button>}
          {complete && <button className="btn btn-primary" onClick={() => go?.("freeagency")}>Go to free agency</button>}
        </>}
      />

      {!complete && (
        <div className={`callout ${yourPick ? "good" : ""}`} style={{ marginBottom: "var(--sp-4)" }}>
          <TeamTag tri={onClockTeam} label={<strong>{teamByTri(onClockTeam)?.name ?? onClockTeam}</strong>} />
          <span className="muted">{yourPick ? "You're on the clock. Pick a prospect below." : "on the clock"}</span>
          {!yourPick && you && <span className="actions small muted">Your next pick is {yourRemaining === 0 ? "not in this draft" : `${draft.order.slice(draft.onClock).indexOf(you)} selections away`}</span>}
        </div>
      )}
      {complete && (
        <div className="callout good" style={{ marginBottom: "var(--sp-4)" }}>
          <span>Your class: {myPicks.map((p) => p.playerName).join(", ") || "no picks"}. Their true ratings are on your roster page.</span>
        </div>
      )}

      <div className="cols cols-main">
        <ProspectBoard prospects={draft.pool} canDraft={yourPick && !complete} onDraft={pick} title={`Available, ${draft.pool.length}`} />
        <section className="sheet">
          <div className="sheet-head"><h2>Selections</h2><span className="note">{draft.picks.length} made</span></div>
          <div className="tbl-wrap" style={{ maxHeight: 600, overflowY: "auto" }}>
            {draft.picks.length === 0 ? <div className="empty">No picks yet.</div> : (
              <table className="tbl compact">
                <tbody>
                  {[...draft.picks].reverse().map((p) => (
                    <tr key={p.overall} className={p.team === you ? "mine" : undefined}>
                      <td className="l dim" style={{ width: 44 }}>{p.overall}</td>
                      <td className="l" style={{ width: 70 }}><TeamTag tri={p.team} /></td>
                      <td className="l">{p.playerName}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>
        </section>
      </div>
    </>
  );
}
