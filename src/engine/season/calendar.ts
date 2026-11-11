/**
 * The season's calendar. A season "day" is a calendar day counted from
 * opening night (day 0). The 2026-27 season runs on the real dates: opening
 * night Tuesday, September 29, 2026, the last night Saturday, April 10, 2027
 * (every club plays), no games December 24-26, the All-Star Weekend break in
 * early February, and the trade deadline the first Friday of March. Later
 * seasons follow the same pattern (opening on the Tuesday closest to October
 * 1, closing on the Saturday closest to April 12), with a longer February
 * break in World Cup and Olympic years.
 */

export interface CalendarBreak { from: number; to: number; label: string } // season days, inclusive
export interface CalendarEvent { day: number; label: string }
export interface SeasonCalendar {
  year: number;
  start: number; // UTC ms of opening night
  lastDay: number; // season day of the final night
  breaks: CalendarBreak[];
  events: CalendarEvent[];
  deadline: number; // season day of the trade deadline
  breakStart: number; // first day of the February break (when the All-Star Weekend, 4 Nations or Olympics happen)
}

const DAY = 86_400_000;
const utc = (y: number, m: number, d: number) => Date.UTC(y, m, d);
/** The weekday (0 Sun .. 6 Sat) closest to a date. */
function nearest(y: number, m: number, d: number, weekday: number): number {
  const t = utc(y, m, d);
  const wd = new Date(t).getUTCDay();
  let diff = weekday - wd;
  if (diff > 3) diff -= 7;
  if (diff < -3) diff += 7;
  return t + diff * DAY;
}
/** The nth weekday of a month (n = 1 for the first). */
function nth(y: number, m: number, weekday: number, n: number): number {
  const first = utc(y, m, 1);
  const wd = new Date(first).getUTCDay();
  return first + (((weekday - wd + 7) % 7) + (n - 1) * 7) * DAY;
}

// the Winter Olympics in years the NHL goes (opening and closing ceremonies)
const OLYMPICS: Record<number, [number, number, number, number]> = { 2030: [1, 1, 1, 17], 2034: [1, 10, 1, 26], 2038: [1, 5, 1, 21] };

const cache = new Map<number, SeasonCalendar>();

export function seasonCalendar(year: number): SeasonCalendar {
  const hit = cache.get(year);
  if (hit) return hit;
  const start = year === 2026 ? utc(2026, 8, 29) : nearest(year, 9, 1, 2);
  const end = year === 2026 ? utc(2027, 3, 10) : nearest(year + 1, 3, 12, 6);
  const day = (t: number) => Math.round((t - start) / DAY);
  const feb = year + 1;
  const breaks: CalendarBreak[] = [{ from: day(utc(year, 11, 24)), to: day(utc(year, 11, 26)), label: "Christmas break" }];
  let breakStart: number;
  if (feb % 4 === 2 && feb >= 2030) {
    const [m1, d1, m2, d2] = OLYMPICS[feb] ?? [1, 6, 1, 22];
    breakStart = day(utc(feb, m1, d1) - 3 * DAY);
    breaks.push({ from: breakStart, to: day(utc(feb, m2, d2) + 2 * DAY), label: "Olympic break" });
  } else if (feb % 4 === 0) {
    // the World Cup of Hockey: the NHL pauses for 17 days in February (2028's dates aren't announced; mid-February assumed)
    breakStart = day(nth(feb, 1, 1, 2) - 3 * DAY); // the Friday before the second Monday
    breaks.push({ from: breakStart, to: breakStart + 16, label: "World Cup break" });
  } else {
    const fri = feb === 2027 ? utc(2027, 1, 5) : nth(feb, 1, 5, 1); // the All-Star Weekend (2027: Feb 5-6, Long Island)
    breakStart = day(fri - 2 * DAY);
    breaks.push({ from: breakStart, to: day(fri + 2 * DAY), label: "All-Star break" });
  }
  // the trade deadline: Monday, March 1, 2027 for 2026-27 (as reported); otherwise the first Friday of March
  const deadline = feb === 2027 ? day(utc(2027, 2, 1)) : day(nth(feb, 2, 5, 1));
  const events: CalendarEvent[] = year === 2026 ? [
    { day: day(utc(2026, 9, 25)), label: "Heritage Classic, Winnipeg" },
    { day: day(utc(2026, 10, 12)), label: "Global Series, Helsinki" },
    { day: day(utc(2026, 10, 14)), label: "Global Series, Helsinki" },
    { day: day(utc(2026, 11, 18)), label: "Global Series, Düsseldorf" },
    { day: day(utc(2026, 11, 20)), label: "Global Series, Düsseldorf" },
    { day: day(utc(2026, 11, 31)), label: "Winter Classic, Salt Lake City" },
    { day: day(utc(2027, 1, 5)), label: "All-Star Skills, Long Island" },
    { day: day(utc(2027, 1, 6)), label: "All-Star Game, Long Island" },
    { day: day(utc(2027, 1, 20)), label: "Stadium Series, Arlington" },
  ] : [{ day: day(utc(year + 1, 0, 1)), label: "Winter Classic" }];
  // the World Junior Championship, December 26 to January 5 (the NHL plays on)
  events.push({ day: day(utc(year, 11, 26)), label: "World Juniors begin" });
  events.push({ day: day(utc(year + 1, 0, 5)), label: "World Juniors gold medal game" });
  events.push({ day: deadline, label: "Trade deadline" });
  events.push({ day: day(end), label: year === 2026 ? "Final night of the regular season" : "Final night: every club plays" });
  const cal: SeasonCalendar = { year, start, lastDay: day(end), breaks, events, deadline, breakStart };
  cache.set(year, cal);
  return cal;
}

/** Nights games can be played: every day from opening night to the last, minus the breaks. */
export function gameNights(cal: SeasonCalendar): number[] {
  const out: number[] = [];
  for (let d = 0; d <= cal.lastDay; d++) if (!cal.breaks.some((b) => d >= b.from && d <= b.to)) out.push(d);
  return out;
}

/** The calendar date of a season day. */
export const dateOf = (year: number, day: number) => new Date(seasonCalendar(year).start + day * DAY);
const MON = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const WD = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
/** "Oct 14", or with the weekday "Tue, Oct 14". */
export function fmtDay(year: number, day: number, weekday = false): string {
  const d = dateOf(year, day);
  return `${weekday ? `${WD[d.getUTCDay()]}, ` : ""}${MON[d.getUTCMonth()]} ${d.getUTCDate()}`;
}
export const MONTHS = MON;
export const WEEKDAYS = WD;
/** A stored "Day N" label as a date ("Day 34" -> "Nov 2"); anything else unchanged. */
export function whenLabel(when: string, year: number): string {
  const m = when.match(/^Day (\d+)$/);
  return m ? fmtDay(year, Number(m[1])) : when;
}
