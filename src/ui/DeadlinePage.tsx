/**
 * The deadline desk: the countdown to the 3 p.m. ET buzzer, the deals as they
 * happen (time-stamped on deadline day), the rumour mill, who's buying and
 * who's selling, the top trade bait, and on deadline day the clock you run an
 * hour at a time, with the calls on your line. Afterwards, the recap: every
 * deal, winners and losers.
 */
import { count } from "../engine/words.ts";
import { signed } from "./format.ts";
import { useMemo, useState } from "react";
import { useGm, usePlayerPool } from "./store.ts";
import { allPlayers, teamByTri } from "./league.ts";
import { peekSeason } from "./season/seasonSession.ts";
import { deskFor, deadlineDay, stancesNow, advanceDeadlineHour, finishDeadline, gradeDeadline, hourLabel, OPEN_HOUR, CLOSE_HOUR, DESK_WINDOW } from "./deskOffice.ts";
import { tradeBait, dealLine, GROUP_WORDS, type DeskDeal, type Stance } from "../engine/season/deadlineDesk.ts";
import { currentDay } from "../engine/season/season.ts";
import { fmtDay } from "../engine/season/calendar.ts";
import { formatCap, termText } from "../engine/contracts.ts";
import OffersPanel from "./gm/OffersPanel.tsx";
import PlayerLink from "./PlayerLink.tsx";
import TeamLink from "./TeamLink.tsx";
import { PageHead, Seg } from "./kit.tsx";
import { useNav } from "./nav.ts";

const STANCE_LABEL: Record<Stance, string> = { buyer: "Buyers", bubble: "On the bubble", seller: "Sellers" };

export default function DeadlinePage() {
  const gm = useGm();
  const pool = usePlayerPool();
  const go = useNav((s) => s.go);
  const season = peekSeason();
  const [tab, setTab] = useState<"feed" | "board">("feed");
  const [, bump] = useState(0);
  const year = gm.seasonYear;
  const desk = deskFor(gm, year);
  const dl = deadlineDay(year);
  const passed = gm.tradeDeadline.passed && gm.tradeDeadline.year === year;
  const day = season && season.year === year && season.phase === "regular" ? currentDay(season) : null;
  const isDay = !passed && day === dl && desk.hour >= OPEN_HOUR;
  const full = (t: string) => teamByTri(t)?.name ?? t;
  const players = useMemo(() => allPlayers(pool), [pool]);
  const stances = useMemo(() => (season && season.year === year ? stancesNow(gm, season, players) : []), [gm, season, year, players]);
  const bait = useMemo(() => tradeBait(players, stances, gm.teamTri).slice(0, 20), [players, stances, gm.teamTri]);
  const deals = [...desk.deals].sort((a, b) => b.day - a.day || b.hour - a.hour || b.minute - a.minute);
  const dayDeals = desk.deals.filter((d) => d.hour > 0);
  const grades = gradeDeadline(desk.deals);
  const you = gm.teamTri;
  const mine = stances.find((s) => s.tri === you);

  const when = (d: DeskDeal) => (d.hour > 0 ? hourLabel(d.hour, d.minute) : fmtDay(year, d.day));
  const countdown = passed ? "The deadline has passed. The trade window reopens in the offseason."
    : isDay ? `Deadline day. It’s ${hourLabel(desk.hour)} ET; the buzzer goes at ${hourLabel(CLOSE_HOUR)}`
    : day != null ? `${fmtDay(year, dl, true)} at ${hourLabel(CLOSE_HOUR)} ET, ${dl - day} day${dl - day === 1 ? "" : "s"} away.${dl - day > DESK_WINDOW ? " The rumour mill starts three weeks out." : ""}`
    : `${fmtDay(year, dl, true)} at ${hourLabel(CLOSE_HOUR)} ET.`;

  return (
    <>
      <PageHead title="Trade deadline" sub={countdown}
        actions={<Seg label="View" value={tab} onChange={setTab} options={[{ v: "feed", label: passed ? "Recap" : "The feed" }, { v: "board", label: "Buyers and sellers" }]} />} />

      {isDay && season && (
        <section className="sheet sheet-pad" style={{ marginBottom: "var(--sp-4)", borderColor: "var(--warn)" }}>
          <div className="row" style={{ gap: "var(--sp-3)", flexWrap: "wrap", alignItems: "center" }}>
            <div className="stat"><div className="v">{hourLabel(desk.hour)}</div><div className="k">now, {CLOSE_HOUR - desk.hour} hour{CLOSE_HOUR - desk.hour === 1 ? "" : "s"} to the buzzer</div></div>
            <div className="stat"><div className="v">{dayDeals.length}</div><div className="k">trades so far today</div></div>
            <span className="spacer" />
            <button className="btn btn-primary" onClick={() => { advanceDeadlineHour(season); bump((x) => x + 1); }}>Run the clock to {hourLabel(desk.hour + 1)}</button>
            <button className="btn" onClick={() => { finishDeadline(season); bump((x) => x + 1); }}>Run it to the buzzer</button>
            <button className="btn btn-quiet" onClick={() => go("trades")}>Make a trade</button>
          </div>
          <p className="small muted" style={{ marginTop: "var(--sp-2)" }}>
            {mine ? `You’re ${mine.stance === "buyer" ? "a buyer" : mine.stance === "seller" ? "a seller" : "on the bubble"}: ${mine.back <= 0 ? `${count(-mine.back, "point")} clear of the last playoff spot` : `${count(mine.back, "point")} out`}, with ${formatCap(Math.max(0, mine.room))} in cap space and the biggest need ${GROUP_WORDS[mine.need]}.` : ""} Calls come in as the hours pass, and each comes off the table at the time shown. You can retain up to half of a player’s salary when you trade him (three retained contracts at a time).
          </p>
        </section>
      )}
      {isDay && <OffersPanel />}

      {tab === "feed" ? (
        <div className="stack">
          <section className="sheet">
            <div className="sheet-head"><h2>{passed ? "Every deal" : "Deals"}</h2><span className="note">{desk.deals.length} in all{dayDeals.length ? `, ${dayDeals.length} on deadline day` : ""}</span></div>
            {passed && (grades.winners.length > 0 || grades.losers.length > 0) && (
              <p className="small sheet-pad" style={{ paddingBottom: 0 }}>
                {grades.winners.length > 0 && <><span className="good-t strong">Winners:</span> {grades.winners.map(full).join(", ")}. </>}
                {grades.losers.length > 0 && <><span className="bad-t strong">Losers:</span> {grades.losers.map(full).join(", ")}.</>}
              </p>
            )}
            {deals.length === 0 ? <div className="empty">No deals yet.</div> : (
              <table className="tbl compact">
                <tbody>
                  {deals.map((d) => (
                    <tr key={d.id} className={d.buyer === you || d.seller === you ? "mine" : undefined}>
                      <td className="l small dim" style={{ whiteSpace: "nowrap", verticalAlign: "top" }}>{when(d)}</td>
                      <td className="l small wrap">
                        <span className="row-wrap" style={{ gap: "2px 6px", marginBottom: 2 }}><TeamLink tri={d.buyer} /> <span className="faint">from</span> <TeamLink tri={d.seller} />
                          {d.player.expiring && <span className="badge">rental</span>}{d.retained > 0 && <span className="badge accent">{Math.round(d.retained * 100)}% retained</span>}{d.broker && <span className="badge" title={`The ${d.broker.tri} keep another ${Math.round(d.broker.share * 100)}% of his salary${d.broker.pick ? ` for a ${d.broker.pick.label}-round pick` : ""}`}>three-way</span>}</span>
                        {dealLine(d, full)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </section>
          <section className="sheet">
            <div className="sheet-head"><h2>The rumour mill</h2><span className="note">league insiders</span></div>
            {desk.rumours.length === 0 ? <div className="empty">{day != null && dl - day > DESK_WINDOW ? "Quiet for now. The rumours start three weeks before the deadline." : "Nothing yet."}</div> : (
              <div className="list two-up">
                {[...desk.rumours].reverse().slice(0, 30).map((r) => {
                  const done = r.playerId != null && desk.deals.some((d) => d.player.id === r.playerId);
                  return (
                    <div key={r.id} className="small" style={{ padding: "var(--sp-2) 0" }}>
                      <span className="dim">{fmtDay(year, r.day)}, {r.who}:</span> {r.text}{done && <span className="badge good" style={{ marginLeft: 6 }}>it happened</span>}
                    </div>
                  );
                })}
              </div>
            )}
          </section>
        </div>
      ) : (
        <>
          <div className="cols cols-3" style={{ marginBottom: "var(--sp-4)" }}>
            {(["buyer", "bubble", "seller"] as Stance[]).map((k) => (
              <section key={k} className="sheet">
                <div className="sheet-head"><h2>{STANCE_LABEL[k]}</h2></div>
                <table className="tbl compact">
                  <thead><tr><th className="l">Club</th><th title="Points back of the last playoff spot (negative: clear of it)">Back</th><th>Space</th><th className="l">Need</th></tr></thead>
                  <tbody>
                    {stances.filter((s) => s.stance === k).sort((a, b) => a.back - b.back).map((s) => (
                      <tr key={s.tri} className={s.tri === you ? "mine" : undefined}><td className="l"><TeamLink tri={s.tri} /></td><td>{signed(s.back)}</td><td className="dim">{s.room > 0 ? formatCap(s.room) : "none"}</td><td className="l small">{GROUP_WORDS[s.need].replace(/^an? /, "")}</td></tr>
                    ))}
                  </tbody>
                </table>
              </section>
            ))}
          </div>
          <section className="sheet">
            <div className="sheet-head"><h2>Trade bait</h2><span className="note">sellers' pending free agents and veterans{passed ? ", as the deadline left them" : ""}</span></div>
            {bait.length === 0 ? <div className="empty">No one’s selling yet.</div> : (
              <table className="tbl compact">
                <thead><tr><th className="l">Player</th><th className="l">Club</th><th className="l">Pos</th><th>Age</th><th>OVR</th><th>Cap hit</th><th className="l">Contract</th></tr></thead>
                <tbody>
                  {bait.map((c) => (
                    <tr key={c.p.id}>
                      <td className="l"><PlayerLink id={c.p.id} name={c.p.name} /></td><td className="l"><TeamLink tri={c.p.team} /></td><td className="l dim">{c.p.pos}</td><td>{c.p.age}</td><td className="strong">{c.p.overall}</td>
                      <td className="dim">{formatCap(c.p.contract!.capHit)}</td>
                      <td className="l small">{c.expiring ? "Pending UFA" : c.p.contract!.extension ? `Extended: ${termText(c.p.contract!, "more")}` : `${c.p.contract!.yearsRemaining} more years`}{c.p.contract!.clause !== "none" ? `, ${c.p.contract!.clause}` : ""}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </section>
        </>
      )}
    </>
  );
}
