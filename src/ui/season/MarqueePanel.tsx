/**
 * The season's outdoor games and Global Series on the Schedule page: when and
 * where, the forecast in the last week before each, the result, crowd and
 * weather after, and your bid to host an outdoor game next season.
 */
import type { Season } from "../../engine/season/season.ts";
import { currentDay } from "../../engine/season/season.ts";
import { fmtDay } from "../../engine/season/calendar.ts";
import { weatherFor, weatherLine, crowdFor, venueOf } from "../../engine/marquee.ts";
import { useGm } from "../store.ts";
import { teamByTri } from "../league.ts";
import { bidToHost } from "../marqueeOffice.ts";
import TeamLink from "../TeamLink.tsx";
import { seasonLabel } from "../kit.tsx";

export default function MarqueePanel({ season, you, onBox }: { season: Season; you: string; onBox: (key: string) => void }) {
  const bid = useGm((s) => s.outdoorBid);
  const year = useGm((s) => s.seasonYear);
  const events = season.marquee ?? [];
  const today = season.phase === "regular" ? currentDay(season) : season.totalDays;
  const venue = venueOf(you);
  const bidOn = bid === year + 1;
  const hostingNow = events.some((e) => e.home === you && e.kind !== "global");

  return (
    <section className="sheet">
      <div className="sheet-head">
        <h2>Outdoor games and Global Series</h2>
        {events.length > 0 && <span className="note">{season.marqueeFrom != null ? `Added to this season from ${fmtDay(season.year, season.marqueeFrom)}; earlier ones aren’t included` : `${events.length} games this season`}</span>}
      </div>
      {events.length === 0 ? (
        <div className="empty" style={{ padding: "var(--sp-3) var(--sp-4)" }}>This season was too far along when the outdoor games were added. They’ll be on the schedule from next season.</div>
      ) : (
        <div className="tbl-wrap">
          <table className="tbl compact">
            <thead><tr><th className="l">Date</th><th className="l">Event</th><th className="l">Game</th><th className="l">Venue</th><th className="l">Result or forecast</th><th /></tr></thead>
            <tbody>
              {events.map((e) => {
                const g = season.schedule.find((x) => x.day === e.day && x.homeTri === e.home && x.awayTri === e.away);
                const w = weatherFor(e, season.seed);
                const mine = e.home === you || e.away === you;
                const r = g?.result;
                const short = (t: string) => teamByTri(t)?.short ?? t;
                const score = r ? `${short(e.away)} ${r.awayGoals}, ${short(e.home)} ${r.homeGoals}${r.endedIn !== "REG" ? ` (${r.endedIn})` : ""}` : null;
                const soon = !r && e.day - today <= 7 && e.day >= today;
                return (
                  <tr key={e.id} className={mine ? "mine" : undefined}>
                    <td className="l dim" style={{ whiteSpace: "nowrap" }}>{fmtDay(season.year, e.day, true)}</td>
                    <td className="l"><strong>{e.name}</strong>{e.kind === "global" && <span className="muted"> {e.city}</span>}</td>
                    <td className="l"><TeamLink tri={e.away} label={short(e.away)} /> <span className="faint">{e.kind === "global" ? "vs" : "at"}</span> <TeamLink tri={e.home} label={short(e.home)} /></td>
                    <td className="l small">{e.venue}{e.kind !== "global" ? `, ${e.city}` : ""}<span className="faint">{e.outdoor && !e.roof ? "" : e.roof ? ", roof closed" : ", indoors"}</span></td>
                    <td className="l small">
                      {score ? <><strong>{score}</strong><span className="muted">. {crowdFor(e, season.seed).toLocaleString("en-US")} fans{e.outdoor && !e.roof ? `, ${weatherLine(e, w)}` : ""}</span></>
                        : soon && e.outdoor && !e.roof ? <span>Forecast: {w.temp}°C, {w.sky === "clear" ? "clear" : w.sky === "overcast" ? "cloudy" : w.sky === "sun" ? "sunny" : w.sky}</span>
                        : <span className="faint">{e.outdoor ? `Capacity ${e.capacity.toLocaleString("en-US")}` : "-"}</span>}
                    </td>
                    <td>{r && g && season.boxes[`R${g.id}`] ? <button className="btn btn-sm btn-quiet" onClick={() => onBox(`R${g.id}`)}>Box score</button> : null}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
      {venue && (
        <div className="sheet-pad small row" style={{ gap: "var(--sp-3)", flexWrap: "wrap" }}>
          <label className="row" style={{ gap: 6 }}>
            <input type="checkbox" checked={bidOn} onChange={(ev) => bidToHost(ev.target.checked)} />
            Bid to host an outdoor game in {seasonLabel(year + 1)} at {venue.venue}{venue.roof ? " (roof closed)" : ""}
          </label>
          <span className="muted">{bidOn ? "The league will weigh your bid when it sets next season’s games: it makes you a much likelier host." : hostingNow ? "You’re hosting one this season already." : "Hosting lifts the fans; playing in one lifts the players."}</span>
        </div>
      )}
    </section>
  );
}
