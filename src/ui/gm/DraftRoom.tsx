import { useMemo, useState } from "react";
import { useGm, draftClassYear, type DraftState } from "../store.ts";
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

  if (draft.lottery && !draft.lotteryRevealed) {
    return (
      <>
        <PageHead title={`${draft.year} draft lottery`} sub="The 16 teams that missed the playoffs are drawn for the first two picks. The worst record has the best odds, but no team can jump more than 10 spots." />
        <LotteryNight draft={draft} you={you} />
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
          <span>Your class: {myPicks.map((p) => p.playerName).join(", ") || "no picks"}. They report to their junior, college or European clubs: sign them from your Prospects page.</span>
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

const ordinal = (n: number) => `${n}${n % 100 >= 11 && n % 100 <= 13 ? "th" : ["th", "st", "nd", "rd"][n % 10] ?? "th"}`;

/**
 * Lottery night: the picks are revealed from 16th up to 1st, like the TV show,
 * with each team's slot before the draw so you can see who jumped and who fell.
 */
function LotteryNight({ draft, you }: { draft: DraftState; you: string | null }) {
  const lot = draft.lottery!;
  const revealLottery = useGm((s) => s.revealLottery);
  const n = lot.field.length;
  const [shown, setShown] = useState(0); // picks revealed, counting up from the bottom
  const done = shown >= n;
  const yourSlot = you ? lot.field.indexOf(you) : -1;
  const yourPick = you ? lot.order.indexOf(you) : -1;
  const owner = (i: number) => draft.order[i]; // traded picks belong to someone else
  const name = (t: string) => teamByTri(t)?.name ?? t;

  return (
    <>
      <div className={`callout ${done && yourPick >= 0 ? (yourPick < yourSlot ? "good" : yourPick > yourSlot ? "warn" : "") : ""}`} style={{ marginBottom: "var(--sp-4)" }}>
        <span>
          {yourSlot < 0 ? <>You made the playoffs, so you're not in the lottery. Your first pick is {ordinal(draft.order.indexOf(you ?? "") + 1)} overall.</>
            : !done ? <>You go in with the {ordinal(yourSlot + 1)}-worst record and a <strong>{lot.odds[yourSlot]}%</strong> chance at the first pick.</>
            : yourPick < yourSlot ? <><strong>You moved up!</strong> You pick {ordinal(yourPick + 1)}, up from {ordinal(yourSlot + 1)}.</>
            : yourPick > yourSlot ? <>Bad luck. You drop to {ordinal(yourPick + 1)}, from {ordinal(yourSlot + 1)}.</>
            : <>No change: you pick {ordinal(yourPick + 1)}.</>}
        </span>
        <span className="actions">
          {!done && <button className="btn btn-sm btn-primary" onClick={() => setShown(shown + 1)}>{shown >= n - 2 ? `Reveal pick ${n - shown}` : "Reveal the next pick"}</button>}
          {!done && <button className="btn btn-sm" onClick={() => setShown(n)}>Reveal all</button>}
          {done && <button className="btn btn-sm btn-primary" onClick={revealLottery}>On to the draft</button>}
        </span>
      </div>

      <div className="cols cols-2">
        <section className="sheet">
          <div className="sheet-head"><h2>Lottery results</h2><span className="note">{done ? "Final" : `${shown} of ${n} revealed`}</span></div>
          <table className="tbl">
            <thead><tr><th className="l">Pick</th><th className="l">Team</th><th>Before the draw</th></tr></thead>
            <tbody>
              {lot.order.map((t, i) => {
                const revealed = i >= n - shown;
                const from = lot.field.indexOf(t);
                const moved = from - i;
                const fresh = revealed && i === n - shown;
                return (
                  <tr key={i} className={`${revealed && (t === you || owner(i) === you) ? "mine" : ""} ${fresh ? "lottery-fresh" : ""}`}>
                    <td className="l strong" style={{ width: 60 }}>{i + 1}</td>
                    <td className="l">
                      {revealed ? <>
                        <TeamTag tri={t} label={<strong>{name(t)}</strong>} />
                        {owner(i) !== t && <span className="faint small"> pick owned by {teamByTri(owner(i))?.short ?? owner(i)}</span>}
                      </> : <span className="faint">To be revealed</span>}
                    </td>
                    <td className={revealed ? (moved > 0 ? "good-t" : moved < 0 ? "bad-t" : "dim") : "faint"}>
                      {revealed ? `${ordinal(from + 1)}${moved > 0 ? `, up ${moved}` : moved < 0 ? `, down ${-moved}` : ""}` : ""}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </section>

        <section className="sheet">
          <div className="sheet-head"><h2>The odds</h2><span className="note">Chance at the first pick</span></div>
          <table className="tbl compact">
            <tbody>
              {lot.field.map((t, i) => (
                <tr key={t} className={t === you ? "mine" : undefined}>
                  <td className="l dim" style={{ width: 44 }}>{i + 1}</td>
                  <td className="l"><TeamTag tri={t} label={name(t)} /></td>
                  <td>{lot.odds[i]}%</td>
                  <td style={{ width: 120 }}><div className="meter"><span style={{ width: `${(lot.odds[i] / lot.odds[0]) * 100}%` }} /></div></td>
                </tr>
              ))}
            </tbody>
          </table>
          <div className="sheet-foot small muted">Two picks are drawn. A team that wins from further than 10 spots back moves up 10, and the pick goes to the best-placed team left.</div>
        </section>
      </div>
    </>
  );
}
