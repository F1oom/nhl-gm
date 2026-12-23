import { useEffect, useMemo, useState } from "react";
import { settleProtected, keptText, insteadText } from "../pickOutlook.ts";
import { useGm, draftClassYear, type DraftState } from "../store.ts";
import { teamByTri } from "../league.ts";
import { generateProspectClass } from "../../engine/offseason/prospects.ts";
import {
  scoutReport, perceivedValue, consensusValue, MAX_SCOUT_LEVEL, SCOUT_LEVEL_LABEL,
} from "../../engine/offseason/scouting.ts";
import { REGION } from "../../engine/scoutTrips.ts";
import { draftAge, prospectRegionOf, runScouting } from "../scoutingOffice.ts";
import { useNav } from "../nav.ts";
import type { LeaguePlayer } from "../../engine/roster.ts";
import type { View } from "../../App.tsx";
import { PageHead, Seg, TeamTag } from "../kit.tsx";
import TeamLogo from "../TeamLogo.tsx";
import Traits from "../Traits.tsx";
import { traitsOf } from "../../engine/personality.ts";
import { combineClass, combineResults, showResult, testField, rankIn, TESTS, COMBINE_INVITES, type TestKey } from "../../engine/offseason/combine.ts";
import { combineHeld } from "../combineOffice.ts";
import { saveStorage } from "../saveStore.ts";
import { ProspectName } from "../ProspectCard.tsx";
import { usePhone } from "../usePhone.ts";

/** Time on the clock for each pick: the NHL gives a club three minutes to make its selection. */
const PICK_SECONDS = 180;
const CLOCK_KEY = "nhl-gm-draft-clock";
type ClockPref = "real" | "fast" | "off";

/** A draft class by id (generated the same way the draft's pool is), kept for the year in view. */
let classMemo: { year: number; byId: Map<number, LeaguePlayer> } | null = null;
function classById(year: number): Map<number, LeaguePlayer> {
  if (classMemo?.year !== year) classMemo = { year, byId: new Map(generateProspectClass(year, 240, year).map((p) => [p.id, p])) };
  return classMemo.byId;
}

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
  const phone = usePhone(); // the ratings right after the name there, with his position and age under it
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
    <span className={good ? "good-t" : undefined}><strong>{est}</strong>{!exact && !phone && <span className="faint xs"> ±{half}</span>}</span>
  );

  return (
    <section id="draft-board" className="sheet">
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
                <th className="l" title="What the interviews turned up">Interview</th><th className="act"><span className="sr-only">Actions</span></th>
              </tr>
            ) : (
            <tr>
              <th className="l" title="Public consensus rank">Rank</th><th className="l">Prospect</th>{!phone && <><th className="l">Pos</th><th>Age</th><th className="l" title="Where he plays: send an amateur scout there to see him">Region</th></>}
              <th title="Estimated current rating">OVR</th><th title="Estimated potential">POT</th><th className="l">Report</th><th className="act"><span className="sr-only">Actions</span></th>
            </tr>
            )}
          </thead>
          <tbody>
            {rows.map(({ p, r }) => showCombine ? (
              <tr key={p.id}>
                <td className="l dim">{consensusRank.get(p.id)}</td>
                <td className="l"><ProspectName p={p} /></td>
                <td className="l dim">{p.pos}</td>
                {COMBINE_COLS.map((k) => {
                  const v = combineResults(p)[k];
                  if (v == null) return <td key={k} className="faint">-</td>;
                  const rk = rankIn(field![k], k, v);
                  return <td key={k} className={rk <= 10 ? "good-t strong" : rk > field![k].length - 10 ? "dim" : undefined} title={`${TESTS[k].label}: ${showResult(k, v)} ${TESTS[k].unit}, ${rk} of ${field![k].length}`}>{showResult(k, v)}</td>;
                })}
                <td className="l">{traitsLine(p)}</td>
                <td className="act">{canDraft && onDraft && <button className="btn btn-sm btn-primary" onClick={() => onDraft(p.id)}>Draft</button>}</td>
              </tr>
            ) : (
              <tr key={p.id}>
                <td className="l dim">{consensusRank.get(p.id)}</td>
                <td className="l"><ProspectName p={p} />{phone && <div className="faint small">{p.pos}, {draftAge(p, classYear)}</div>}{invited?.has(p.id) && <div><Traits p={p} /></div>}</td>
                {!phone && <><td className="l dim">{p.pos}</td>
                <td>{draftAge(p, classYear)}</td>
                <td className="l small muted">{REGION[prospectRegionOf(p)].name}</td></>}
                <td>{rating(r.ovr, (r.ovrHi - r.ovrLo) / 2, r.exact)}</td>
                <td>{rating(r.pot, Math.round((r.potHi - r.potLo) / 2), r.exact)}</td>
                <td className="l">
                  <span className="row" style={{ gap: 3 }} role="img" title={SCOUT_LEVEL_LABEL[r.level]} aria-label={SCOUT_LEVEL_LABEL[r.level]}>
                    {Array.from({ length: MAX_SCOUT_LEVEL }, (_, i) => {
                      const fill = Math.max(0, Math.min(1, progress(p.id) - i)); // part-way to the next level, from the games your scouts have seen him in
                      return <span key={i} style={{ width: 14, height: 5, borderRadius: 2, background: `linear-gradient(90deg, ${r.exact ? "var(--good)" : "var(--ink-2)"} ${fill * 100}%, var(--rule) ${fill * 100}%)` }} />;
                    })}
                  </span>
                </td>
                <td className="act">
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
  const draftAdvance = useGm((s) => s.draftAdvance);
  const [watching, setWatching] = useState(false); // the other clubs pick on their own, one after another
  const [clockPref, setClockPrefState] = useState<ClockPref>(() => { try { const v = saveStorage.getItem(CLOCK_KEY); return v === "fast" || v === "off" ? v : "real"; } catch { return "real"; } });
  const setClockPref = (v: ClockPref) => { setClockPrefState(v); try { saveStorage.setItem(CLOCK_KEY, v); } catch { /* not saved: fine */ } };
  const [timedOut, setTimedOut] = useState<string | null>(null);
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
  const pick = (id: number) => draftSelect(id); // then the next club goes on the clock
  const myPicks = draft.picks.filter((p) => p.team === you);
  const classOf = classById(draft.year); // the drafted too, for their profiles

  return (
    <>
      <PageHead
        title={`${draft.year} NHL draft`}
        sub={complete ? "The draft is complete." : `Pick ${draft.onClock + 1} of ${draft.order.length}, round ${Math.floor(draft.onClock / 32) + 1}.`}
        actions={<>
          {!complete && !yourPick && <button className="btn btn-primary" onClick={draftAdvance} title="The club on the clock makes its pick">Advance a pick</button>}
          {!complete && !yourPick && <button className="btn" onClick={() => you && draftAutoTo(you)}>Skip to my pick</button>}
          {!complete && <button className="btn" onClick={draftSimRest} title="Your picks come from your scouting board">Sim the rest of the draft</button>}
          {complete && <button className="btn btn-primary" onClick={() => go?.("freeagency")}>Go to free agency</button>}
        </>}
      />

      {!complete && (
        <div className={`callout draft-clock-box ${yourPick ? "good" : ""}`} style={{ marginBottom: "var(--sp-4)" }}>
          <DraftClock key={draft.onClock} yours={yourPick} pref={clockPref} watching={watching && !yourPick}
            onExpire={() => {
              if (yourPick) {
                draftAdvance();
                setTimedOut(`Your time ran out on pick ${draft.onClock + 1}: your scouting staff made the call from your board.`);
              } else draftAdvance();
            }} />
          <div className="draft-clock-who">
            <TeamTag tri={onClockTeam} label={<strong>{teamByTri(onClockTeam)?.name ?? onClockTeam}</strong>} />
            <span className="muted">{yourPick ? "You’re on the clock. Pick a prospect below." : "on the clock"}</span>
            {draft.picks.length > 0 && (() => { const l = draft.picks[draft.picks.length - 1]; return <span className="small">Last pick: {l.overall}, {teamByTri(l.team)?.short ?? l.team} took <strong>{l.playerName}</strong></span>; })()}
          </div>
          <span className="actions">
            {!yourPick && <button type="button" className="btn btn-sm" aria-pressed={watching} onClick={() => setWatching(!watching)} title="The clubs ahead of you pick on their own, one after another, stopping when you’re on the clock">{watching ? "Pause" : "Watch the picks"}</button>}
            <Seg label="Your clock" value={clockPref} onChange={setClockPref} options={[{ v: "real", label: "3:00" }, { v: "fast", label: "1:00" }, { v: "off", label: "No clock" }]} />
          </span>
          {!yourPick && you && <span className="small muted" style={{ flexBasis: "100%" }}>Your next pick is {yourRemaining === 0 ? "not in this draft" : `${draft.order.slice(draft.onClock).indexOf(you)} selection${draft.order.slice(draft.onClock).indexOf(you) === 1 ? "" : "s"} away`}</span>}
        </div>
      )}
      {timedOut && <div className="callout warn" role="status" style={{ marginBottom: "var(--sp-4)" }}><span>{timedOut}</span><span className="actions"><button className="btn btn-sm btn-quiet" onClick={() => setTimedOut(null)}>Dismiss</button></span></div>}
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
                      <td className="l">{(() => { const pl = classOf.get(p.playerId); return pl ? <ProspectName p={pl} /> : p.playerName; })()}</td>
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

/**
 * The pick clock. Yours runs in real time (three minutes, or one); when it hits zero your
 * scouting staff picks from your board. The other clubs' clocks run only while you watch the picks,
 * fast (each takes a little of its three minutes before it calls a name).
 */
function DraftClock({ yours, pref, watching, onExpire }: { yours: boolean; pref: ClockPref; watching: boolean; onExpire: () => void }) {
  const total = yours && pref === "fast" ? 60 : PICK_SECONDS;
  const [left, setLeft] = useState(total);
  // how long an AI club takes: most call a name within the first minute
  const [uses] = useState(() => 20 + Math.round(Math.random() * Math.random() * 140));
  const runs = yours ? pref !== "off" : watching;
  useEffect(() => { setLeft(total); }, [total]);
  useEffect(() => {
    if (!runs) return;
    const step = yours ? 1 : 6; // the others' clocks run 30 times faster: a pick every few seconds
    const t = window.setInterval(() => setLeft((v) => Math.max(0, v - step)), yours ? 1000 : 200);
    return () => window.clearInterval(t);
  }, [runs, yours]);
  useEffect(() => {
    if (!runs) return;
    if (left <= 0 || (!yours && total - left >= uses)) onExpire();
  }, [left]); // eslint-disable-line react-hooks/exhaustive-deps
  const shown = !yours && !watching ? total : left;
  const low = yours && runs && left <= 30;
  return (
    <div className={`draft-clock${low ? " low" : ""}${!runs && yours ? " off" : ""}`} role="timer" aria-label={yours && pref === "off" ? "No pick clock" : `${Math.floor(shown / 60)} minutes ${shown % 60} seconds left`}>
      <span className="num">{yours && pref === "off" ? "--:--" : `${Math.floor(shown / 60)}:${String(shown % 60).padStart(2, "0")}`}</span>
    </div>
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
  const pickOwners = useGm((s) => s.pickOwners), pickTop = useGm((s) => s.pickTop);
  // traded picks belong to someone else, unless a protection sends them home
  const result = useMemo(() => settleProtected(draft, { pickOwners, pickTop }).draft, [draft, pickOwners, pickTop]);
  const owner = (i: number) => result.order[i], keptAt = (i: number) => result.kept?.find((k) => k.spot === i + 1);
  const yourFirst = you ? result.order.indexOf(you) : -1;
  const name = (t: string) => teamByTri(t)?.name ?? t;
  const at = n - shown, latest = shown > 0 ? lot.order[at] : null; // the pick just revealed
  const jump = latest ? lot.field.indexOf(latest) - at : 0;

  return (
    <>
      <div className={`callout ${done && yourPick >= 0 ? (yourPick < yourSlot ? "good" : yourPick > yourSlot ? "warn" : "") : ""}`} style={{ marginBottom: "var(--sp-4)" }}>
        <span>
          {yourSlot < 0 ? <>You made the playoffs, so you’re not in the lottery.{yourFirst >= n || (done && yourFirst >= 0) ? <> Your first pick is {ordinal(yourFirst + 1)} overall.</> : null}</>
            : !done ? <>You go in with the {yourSlot ? `${ordinal(yourSlot + 1)}-` : ""}worst record and a <strong>{lot.odds[yourSlot]}%</strong> chance at the first pick.</>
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

      <section className="sheet lottery-stage" aria-live="polite">
        {latest ? (
          <div className="lottery-pick" key={at}>
            <span className="lottery-no num" aria-label={`Pick ${at + 1}`}>{at + 1}</span>
            <TeamLogo tri={latest} size={72} />
            <div>
              <h2>{name(latest)}</h2>
              <p className={jump > 0 ? "good-t" : jump < 0 ? "bad-t" : "muted"}>
                {jump > 0 ? `Up ${jump} from ${ordinal(at + jump + 1)}` : jump < 0 ? `Down ${-jump} from ${ordinal(at + jump + 1)}` : "Right where they were"}
                {owner(at) !== latest && <span className="muted">. The {teamByTri(owner(at))?.short ?? owner(at)} own this pick</span>}
                {keptAt(at) && <span className="muted">. {keptText(keptAt(at)!)}</span>}
              </p>
            </div>
          </div>
        ) : <p className="muted">The {ordinal(n)} pick comes out first, and the first pick last.</p>}
      </section>

      <div className="cols cols-2">
        <section className="sheet">
          <div className="sheet-head"><h2>Lottery results</h2><span className="note">{done ? "Final" : `${shown} of ${n} revealed`}</span></div>
          <table className="tbl">
            <thead><tr><th className="l">Pick</th><th className="l">Club</th><th>Before the draw</th></tr></thead>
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
                        {keptAt(i) && <span className="faint small"> protected: the {teamByTri(keptAt(i)!.holder)?.short} get {insteadText(keptAt(i)!)} instead</span>}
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
