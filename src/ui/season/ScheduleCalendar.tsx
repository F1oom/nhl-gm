/**
 * Your schedule as a calendar: a month at a time, every night with your game
 * (opponent, home or away, the result once it's played), your nights off, the
 * league's breaks and big events, and today. Pick a night to see your game's
 * actions and every game in the league that night.
 */
import { useState } from "react";
import type { Season } from "../../engine/season/season.ts";
import type { GameResult } from "../../engine/season/types.ts";
import { seasonCalendar, dateOf, fmtDay, MONTHS, WEEKDAYS } from "../../engine/season/calendar.ts";
import { teamByTri } from "../league.ts";
import TeamLink from "../TeamLink.tsx";
import TeamLogo from "../TeamLogo.tsx";
import { usePhone } from "../usePhone.ts";
import HighlightsButton from "../HighlightReel.tsx";

export interface CalRow { key: string; day?: number; home: string; away: string; result?: GameResult; gameId?: number; rec?: string; label: string }

const DAY = 86_400_000;

export default function ScheduleCalendar({ season, you, rows, nextKey, canSim, onWatch, onSimTo, onBox, today }: {
  season: Season; you: string; rows: CalRow[]; nextKey?: string; canSim: boolean; today: number;
  onWatch: (r: CalRow) => void; onSimTo: (gameId: number) => void; onBox: (key: string) => void;
}) {
  const cal = seasonCalendar(season.year), phone = usePhone();
  const byDay = new Map<number, CalRow>();
  for (const r of rows) if (r.day != null) byDay.set(r.day, r);
  // the months the season spans
  const months: { y: number; m: number }[] = [];
  for (let d = 0; d <= cal.lastDay; d += 1) {
    const dt = dateOf(season.year, d);
    const key = { y: dt.getUTCFullYear(), m: dt.getUTCMonth() };
    if (!months.some((x) => x.y === key.y && x.m === key.m)) months.push(key);
  }
  const todayDate = dateOf(season.year, Math.min(today, cal.lastDay));
  const startIdx = Math.max(0, months.findIndex((x) => x.y === todayDate.getUTCFullYear() && x.m === todayDate.getUTCMonth()));
  const [mi, setMi] = useState(startIdx);
  const [picked, setPicked] = useState<number | null>(null);
  const month = months[Math.min(mi, months.length - 1)];

  // the grid: Sunday-first weeks covering the month
  const first = Date.UTC(month.y, month.m, 1);
  const daysIn = new Date(Date.UTC(month.y, month.m + 1, 0)).getUTCDate();
  const lead = new Date(first).getUTCDay();
  const seasonDay = (date: number) => Math.round((date - cal.start) / DAY);
  const cells: (number | null)[] = [...Array(lead).fill(null), ...Array.from({ length: daysIn }, (_, i) => first + i * DAY)];
  while (cells.length % 7) cells.push(null);

  const breakOf = (d: number) => cal.breaks.find((b) => d >= b.from && d <= b.to);
  // the season's outdoor games and Global Series, with their clubs (seasons saved before them keep the calendar's plain labels)
  const mq = season.marquee ?? [];
  const tag = (tri: string) => teamByTri(tri)?.short ?? tri;
  const eventsOf = (d: number) => [
    // (a season they joined mid-way keeps the calendar's label for an event already past)
    ...cal.events.filter((e) => e.day === d && !(mq.length && /Classic|Series/.test(e.label) && (season.marqueeFrom == null || mq.some((m) => m.day === d)))),
    ...mq.filter((e) => e.day === d).map((e) => ({ day: e.day, label: `${e.name}${e.kind === "global" ? ` (${e.city})` : ""}: ${tag(e.away)} ${e.kind === "global" ? "vs" : "at"} ${tag(e.home)}` })),
  ];
  const monthRec = (() => {
    let w = 0, l = 0, o = 0;
    for (const r of rows) {
      if (r.day == null || !r.result) continue;
      const dt = dateOf(season.year, r.day);
      if (dt.getUTCFullYear() !== month.y || dt.getUTCMonth() !== month.m) continue;
      if (r.result.winner === you) w++; else if (r.result.endedIn === "REG") l++; else o++;
    }
    return w + l + o ? `${w}-${l}-${o} this month` : "";
  })();

  // on a phone the squares are too small for words: the month's events and breaks are listed under it
  const notes = cells.flatMap((c) => {
    const d = c == null ? -1 : seasonDay(c);
    if (d < 0 || d > cal.lastDay) return [];
    const b = breakOf(d);
    return [...(b && d === b.from ? [b.label] : []), ...eventsOf(d).map((e) => e.label)].map((text) => ({ d, text }));
  });

  const pickedDay = picked;
  const pickedRow = pickedDay != null ? byDay.get(pickedDay) : undefined;
  const nightGames = pickedDay != null ? season.schedule.filter((g) => g.day === pickedDay) : [];

  return (
    <section className="sheet">
      <div className="sheet-head">
        <h2>{MONTHS[month.m]} {month.y}</h2>
        <span className="note">{monthRec}</span>
        <div className="tools">
          <button className="btn btn-sm btn-quiet" disabled={mi <= 0} onClick={() => setMi(mi - 1)} aria-label="Previous month">Previous</button>
          <div className="seg" role="radiogroup" aria-label="Month">
            {months.map((x, i) => (
              <button key={`${x.y}-${x.m}`} type="button" role="radio" aria-checked={i === mi} onClick={() => setMi(i)}>{MONTHS[x.m]}</button>
            ))}
          </div>
          <button className="btn btn-sm btn-quiet" disabled={mi >= months.length - 1} onClick={() => setMi(mi + 1)} aria-label="Next month">Next</button>
        </div>
      </div>
      <div className="cal">
        {WEEKDAYS.map((w) => <div key={w} className="cal-wd">{w}</div>)}
        {cells.map((date, i) => {
          if (date == null) return <div key={`x${i}`} className="cal-cell empty" />;
          const d = seasonDay(date);
          const inSeason = d >= 0 && d <= cal.lastDay;
          const r = inSeason ? byDay.get(d) : undefined;
          const brk = inSeason ? breakOf(d) : undefined;
          const evs = inSeason ? eventsOf(d) : [];
          const isToday = inSeason && d === today && season.phase === "regular";
          const home = r ? r.home === you : false;
          const opp = r ? (home ? r.away : r.home) : "";
          const res = r?.result;
          const won = res?.winner === you;
          const mine = res ? (home ? res.homeGoals : res.awayGoals) : 0, theirs = res ? (home ? res.awayGoals : res.homeGoals) : 0;
          const cls = ["cal-cell", !inSeason ? "out" : "", brk ? "brk" : "", isToday ? "today" : "", r ? (home ? "home" : "away") : "", picked === d ? "picked" : "", r?.key === nextKey ? "next" : ""].filter(Boolean).join(" ");
          return (
            <button key={date} type="button" className={cls} disabled={!inSeason} onClick={() => { setPicked(picked === d ? null : d); if (r?.result && season.boxes[r.key]) onBox(r.key); }}
              aria-label={`${fmtDay(season.year, d, true)}${r ? `, ${home ? "home against" : "at"} ${teamByTri(opp)?.name}` : brk ? `, ${brk.label}` : ", off"}`}>
              <span className="cal-date">{new Date(date).getUTCDate()}</span>
              {r ? (
                <span className="cal-game">
                  <span className="cal-opp"><TeamLogo tri={opp} size={phone ? 20 : 16} /> {phone ? <span className="nowrap">{home ? "" : "@"}{opp}</span> : <>{home ? "vs" : "@"} {teamByTri(opp)?.short ?? opp}</>}</span>
                  {res ? <span className={`cal-res ${won ? "good-t" : res.endedIn === "REG" ? "bad-t" : "warn-t"}`}>{won ? "W" : res.endedIn === "REG" ? "L" : "OTL"} {`${mine}\u2060-\u2060${theirs}`}{res.endedIn !== "REG" ? ` ${res.endedIn}` : ""}</span>
                    : r.key === nextKey ? <span className="cal-res accent-t">{phone ? "Next" : "Next game"}</span> : null}
                </span>
              ) : inSeason && !brk ? <span className="cal-off">Off</span> : null}
              {r && byDay.has(d - 1) && <span className="cal-note warn-t" title="The second night of a back-to-back: tired legs, and usually the backup in goal">{phone ? "B2B" : "Back-to-back"}</span>}
              {brk && !phone && d === brk.from && <span className="cal-note">{brk.label}</span>}
              {evs.map((e) => <span key={e.label} className="cal-note" title={e.label}>{phone ? "★" : `★ ${e.label}`}</span>)}
            </button>
          );
        })}
      </div>
      {phone && notes.length > 0 && <ul className="small muted sheet-pad cal-list">{notes.map((n) => <li key={n.d + n.text}><strong>{fmtDay(season.year, n.d)}</strong> {n.text}</li>)}</ul>}
      <div className="small faint sheet-pad" style={{ paddingTop: 0 }}>Home games shaded;{phone ? " B2B is the second night of a back-to-back;" : ""} ★ marks league events. Opening night {fmtDay(season.year, 0, true)}; the regular season ends {fmtDay(season.year, cal.lastDay, true)}; trade deadline {fmtDay(season.year, cal.deadline, true)}.</div>

      {pickedDay != null && (
        <div className="sheet-pad" style={{ borderTop: "1px solid var(--rule)" }}>
          <div className="row" style={{ justifyContent: "space-between", flexWrap: "wrap", gap: "var(--sp-2)" }}>
            <h3>{fmtDay(season.year, pickedDay, true)}{breakOf(pickedDay) ? `: ${breakOf(pickedDay)!.label}` : ""}{eventsOf(pickedDay).length ? <span className="small muted" style={{ fontWeight: 400 }}>, ★ {eventsOf(pickedDay).map((e) => e.label).join(", ")}</span> : null}</h3>
            {pickedRow && (
              <span className="row" style={{ gap: 4 }}>
                <span className="small muted">Game {pickedRow.label}{pickedRow.rec ? `, record after: ${pickedRow.rec}` : ""}</span>
                {pickedRow.result ? (season.boxes[pickedRow.key] && <><HighlightsButton game={pickedRow.key} className="btn btn-sm" /><button className="btn btn-sm" onClick={() => onBox(pickedRow.key)}>Box score</button></>)
                  : canSim && pickedRow.gameId != null && <>
                    {pickedRow.key === nextKey && <button className="btn btn-sm btn-primary" onClick={() => onWatch(pickedRow)}>Watch</button>}
                    <button className="btn btn-sm" onClick={() => onSimTo(pickedRow.gameId!)}>{pickedRow.key === nextKey ? "Sim it" : "Sim to here"}</button>
                  </>}
              </span>
            )}
          </div>
          {nightGames.length === 0 ? <p className="small muted">No games in the league tonight.</p> : (
            <table className="tbl compact" style={{ marginTop: "var(--sp-2)" }}>
              <tbody>
                {nightGames.map((g) => {
                  const r = g.result;
                  const hw = r ? r.homeGoals > r.awayGoals : false;
                  return (
                    <tr key={g.id} className={g.homeTri === you || g.awayTri === you ? "mine" : undefined}>
                      <td className={`l ${r && !hw ? "strong" : ""}`}><TeamLink tri={g.awayTri} label={teamByTri(g.awayTri)?.short} /></td>
                      <td className="strong" style={{ whiteSpace: "nowrap" }}>{r ? `${r.awayGoals}-${r.homeGoals}${r.endedIn !== "REG" ? ` ${r.endedIn}` : ""}` : <span className="faint">at</span>}</td>
                      <td className={`l ${r && hw ? "strong" : ""}`}>{r ? "at " : ""}<TeamLink tri={g.homeTri} label={teamByTri(g.homeTri)?.short} /></td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          )}
        </div>
      )}
    </section>
  );
}
