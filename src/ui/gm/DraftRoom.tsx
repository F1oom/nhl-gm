import { useEffect, useMemo, useState } from "react";
import { useGm, draftClassYear, type DraftState } from "../store.ts";
import { teamByTri } from "../league.ts";
import { generateProspectClass } from "../../engine/offseason/prospects.ts";
import {
  scoutReport, perceivedValue, consensusValue, MAX_SCOUT_LEVEL, SCOUT_LEVEL_LABEL,
} from "../../engine/offseason/scouting.ts";
import { REGION } from "../../engine/scoutTrips.ts";
import { prospectRegionOf, runScouting } from "../scoutingOffice.ts";
import { useNav } from "../nav.ts";
import type { LeaguePlayer } from "../../engine/roster.ts";
import type { View } from "../../App.tsx";
import { PageHead, Seg, TeamTag } from "../kit.tsx";
import Traits from "../Traits.tsx";
import { traitsOf } from "../../engine/personality.ts";
import { combineClass, combineResults, showResult, testField, rankIn, TESTS, COMBINE_INVITES, type TestKey } from "../../engine/offseason/combine.ts";
import { combineHeld } from "../combineOffice.ts";

const COMBINE_COLS: TestKey[] = ["sprint", "agility", "strength", "endurance", "shot", "reaction"];
const SHORT: Record<TestKey, string> = { sprint: "Sprint", agility: "Agility", strength: "Bench", endurance: "VO2", shot: "Shot", reaction: "Reaction" };

type SortKey = "consensus" | "mine";
type BoardView = "board" | "combine";

/** What a prospect's combine interviews turned up: his traits, or nothing out of the ordinary. */
const traitsLine = (p: LeaguePlayer) => (traitsOf(p).length ? <Traits p={p} /> : <span className="faint small">Nothing stood out</span>);
const POS_FILTERS = ["All", "F", "D", "G"] as const;

/** The scouting board: prospects with your reports (built up by your amateur scouts' trips) and your scouting list. */
function ProspectBoard({ prospects, canDraft, onDraft, title }: {
  prospects: LeaguePlayer[]; canDraft: boolean; onDraft?: (id: number) => void; title: string;
}) {
  const toggleWatch = useGm((s) => s.toggleWatch);
  const watch = useGm((s) => s.scoutDesk?.watch ?? []);
  const scouts = useGm((s) => s.scoutDesk?.scouts ?? []);
  const scouting = useGm((s) => s.scouting);
  const classYear = useGm((s) => draftClassYear(s));
  const go = useNav((s) => s.go);
  useEffect(() => { runScouting(); }, []);
  const progress = (id: number) => (scouting.year === classYear ? (scouting.levels[id] ?? 0) : 0);
  const levelOf = (id: number) => Math.floor(progress(id) + 1e-9);
  const [sortBy, setSortBy] = useState<SortKey>("consensus");
  const [pos, setPos] = useState<(typeof POS_FILTERS)[number]>("All");
  const held = useGm((s) => combineHeld(s, classYear));
  const [view, setView] = useState<BoardView>("board");
  const showCombine = held && view === "combine";
  const invited = held ? combineClass(classYear).ids : null;
  const field = useMemo(() => (held ? testField(classYear) : null), [held, classYear]);

  const full = prospects.filter((p) => levelOf(p.id) >= MAX_SCOUT_LEVEL).length, started = prospects.filter((p) => progress(p.id) > 0).length;
  const out = scouts.filter((s) => s.kind === "amateur" && s.trip).map((s) => REGION[s.trip!.region].name);

  const consensusRank = useMemo(() => {
    const m = new Map<number, number>();
    [...prospects].sort((a, b) => consensusValue(b) - consensusValue(a)).forEach((p, i) => m.set(p.id, i + 1));
    return m;
  }, [prospects]);

  const rows = prospects
    .filter((p) => pos === "All" || (pos === "F" ? p.pos !== "D" && p.pos !== "G" : p.pos === pos))
    .filter((p) => !showCombine || invited!.has(p.id))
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
        {held && <Seg label="Show" value={view} onChange={setView} options={[{ v: "board", label: "Scouting reports" }, { v: "combine", label: "Combine results" }]} />}
        <span className="tools small">
          <strong className="accent-t">{full}</strong> <span className="muted">full reports, {started} seen by your scouts{out.length ? `; scouts in ${out.join(", ")}` : "; no amateur scouts out"}</span>
          <button className="btn btn-sm btn-quiet" onClick={() => go("scouting")}>Scouting</button>
        </span>
      </div>
      <div className="tbl-wrap" style={{ maxHeight: 560, overflowY: "auto" }}>
        <table className="tbl compact">
          <thead>
            {showCombine ? (
              <tr>
                <th className="l" title="Public consensus rank">Rank</th><th className="l">Prospect</th><th className="l">Pos</th>
                {COMBINE_COLS.map((k) => <th key={k} title={`${TESTS[k].label} (${TESTS[k].unit}${TESTS[k].lowerIsBetter ? ", lower is better" : ""}): ${TESTS[k].about}`}>{SHORT[k]}</th>)}
                <th className="l" title="What the interviews turned up">Interview</th><th />
              </tr>
            ) : (
            <tr>
              <th className="l" title="Public consensus rank">Rank</th><th className="l">Prospect</th><th className="l">Pos</th><th>Age</th><th className="l" title="Where he plays: send an amateur scout there to see him">Region</th>
              <th title="Estimated current rating">OVR</th><th title="Estimated ceiling">POT</th><th className="l">Report</th><th />
            </tr>
            )}
          </thead>
          <tbody>
            {rows.map(({ p, r }) => showCombine ? (
              <tr key={p.id}>
                <td className="l dim">{consensusRank.get(p.id)}</td>
                <td className="l">{p.name}</td>
                <td className="l dim">{p.pos}</td>
                {COMBINE_COLS.map((k) => {
                  const v = combineResults(p)[k];
                  if (v == null) return <td key={k} className="faint">-</td>;
                  const rk = rankIn(field![k], k, v);
                  return <td key={k} className={rk <= 10 ? "good-t strong" : rk > field![k].length - 10 ? "dim" : undefined} title={`${TESTS[k].label}: ${showResult(k, v)} ${TESTS[k].unit}, ${rk} of ${field![k].length}`}>{showResult(k, v)}</td>;
                })}
                <td className="l">{traitsLine(p)}</td>
                <td>{canDraft && onDraft && <button className="btn btn-sm btn-primary" onClick={() => onDraft(p.id)}>Draft</button>}</td>
              </tr>
            ) : (
              <tr key={p.id}>
                <td className="l dim">{consensusRank.get(p.id)}</td>
                <td className="l"><span className="row" style={{ gap: 6 }}>{p.name}{invited?.has(p.id) && <Traits p={p} />}</span></td>
                <td className="l dim">{p.pos}</td>
                <td>{p.age}</td>
                <td className="l small muted">{REGION[prospectRegionOf(p)].name}</td>
                <td>{rating(r.ovr, (r.ovrHi - r.ovrLo) / 2, r.exact)}</td>
                <td>{rating(r.pot, Math.round((r.potHi - r.potLo) / 2), r.exact)}</td>
                <td className="l">
                  <span className="row" style={{ gap: 3 }} title={SCOUT_LEVEL_LABEL[r.level]} aria-label={SCOUT_LEVEL_LABEL[r.level]}>
                    {Array.from({ length: MAX_SCOUT_LEVEL }, (_, i) => {
                      const fill = Math.max(0, Math.min(1, progress(p.id) - i)); // part-way to the next level, from the games your scouts have seen him in
                      return <span key={i} style={{ width: 14, height: 5, borderRadius: 2, background: `linear-gradient(90deg, ${r.exact ? "var(--good)" : "var(--accent)"} ${fill * 100}%, var(--rule) ${fill * 100}%)` }} />;
                    })}
                    <span className="xs faint" style={{ marginLeft: 4 }}>{SCOUT_LEVEL_LABEL[r.level]}</span>
                  </span>
                </td>
                <td>
                  <span className="row" style={{ justifyContent: "flex-end", gap: 4 }}>
                    {!r.exact && <button className="btn btn-sm btn-quiet" aria-pressed={watch.includes(p.id)} onClick={() => toggleWatch(p.id)} title="Your scouting list: your amateur scouts watch him first whenever they’re in his region">{watch.includes(p.id) ? "Watching" : "Watch"}</button>}
                    {canDraft && onDraft && <button className="btn btn-sm btn-primary" onClick={() => onDraft(p.id)}>Draft</button>}
                  </span>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div className="sheet-foot">
        {showCombine
          ? <>The top {COMBINE_INVITES} on the public board were tested and interviewed. The tests measure the body, not the hockey: they follow a player’s real speed, strength and engine, with a good or bad day mixed in. The top ten in each test are marked. </>
          : held ? <>The combine is done: its {COMBINE_INVITES} invitees are at least Scouted on your board, and their interviews show their personalities. </>
          : <>The draft combine is held when the regular season ends: the top {COMBINE_INVITES} on the public board are tested and interviewed, in front of every club. </>}
        Ratings are your scouts' estimates; the true value is inside the ± range. Every game your amateur scouts see a prospect in narrows it, and a full report shows the truth: send them to the regions where the players you want play, and put the ones you care about on your scouting list.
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
          <span className="muted">{yourPick ? "You’re on the clock. Pick a prospect below." : "on the clock"}</span>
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
          {yourSlot < 0 ? <>You made the playoffs, so you’re not in the lottery. Your first pick is {ordinal(draft.order.indexOf(you ?? "") + 1)} overall.</>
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
