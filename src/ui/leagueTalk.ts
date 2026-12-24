/** What the two commentators could say about the season a game is part of (commentaryTalk.ts): only what's true of it as it stands before the opening faceoff. */
import type { Season } from "../engine/season/season.ts";
import { conferenceField, rank } from "../engine/season/standings.ts";
import type { Subject } from "./commentaryTalk.ts";
import type { Who } from "./commentary.ts";

export interface Topic { subject: Subject; who: Who }
const HOT = 70; // how heated a rivalry is before it's billed as one (storyOffice.ts)

export function leagueTopics(s: Pick<Season, "teams" | "records" | "playerStats" | "playoffs">, home: string, away: string, playoff: boolean, heat: number): Topic[] {
  const out: Topic[] = [], both = [home, away], other = (t: string) => (t === home ? away : home);
  const add = (subject: Subject, club?: string, more: Who = {}) => out.push({ subject, who: { ...(club ? { club, opp: other(club) } : {}), ...more } });
  if (heat >= HOT) add("rivals", home);
  if (playoff) {
    add("playoffs");
    const round = s.playoffs?.rounds.findIndex((r) => r.some((x) => !x.winner && both.includes(x.high) && both.includes(x.low))) ?? -1, x = round >= 0 ? s.playoffs!.rounds[round].find((y) => both.includes(y.high))! : null;
    if (!x) return out;
    if (round === 3) add("cupFinal");
    if (x.highWins === 3 && x.lowWins === 3) add("seven");
    else if (x.highWins === 3) add("elimination", x.low);
    else if (x.lowWins === 3) add("elimination", x.high);
    else if (x.highWins === x.lowWins && x.highWins > 0) add("level");
    return out;
  }
  const rec = (t: string) => s.records[t], h = rec(home), a = rec(away); if (!h || !a) return out;
  const gp = Math.min(h.gp, a.gp);
  for (const t of both) { const n = rec(t).streak; if (n >= 4) add("streak", t, { n }); if (n <= -4) add("skid", t, { n: -n }); }
  if (Math.max(h.gp, a.gp) < 10) add("early");
  if (gp >= 20) { const all = rank(s.teams.map((t) => t.tri), s.records); if (both.includes(all[0])) add("best", all[0]); if (both.includes(all[all.length - 1])) add("bottom", all[all.length - 1]); }
  if (gp >= 30) {
    const field = new Map<string, Set<string>>(), confOf = (t: string) => s.teams.find((x) => x.tri === t)!.conference;
    for (const t of both) if (!field.has(confOf(t))) field.set(confOf(t), new Set(conferenceField(s.teams, s.records, confOf(t)).flatMap((m) => [m.high, m.low])));
    const inIt = (t: string) => field.get(confOf(t))!.has(t);
    if (both.every(inIt)) add("contenders");
    if (gp >= 60) for (const t of both) {
      const rivals = s.teams.filter((x) => x.conference === confOf(t)).map((x) => x.tri), pts = (x: string) => rec(x).pts;
      const gap = inIt(t) ? pts(t) - Math.max(...rivals.filter((x) => !inIt(x)).map(pts)) : Math.min(...rivals.filter(inIt).map(pts)) - pts(t);
      if (Math.abs(gap) <= 4) add("race", t);
    }
  }
  if (gp >= 15) { const top = Object.values(s.playerStats).sort((p, q) => q.p - p.p); if (top[0] && top[0].p > (top[1]?.p ?? 0) && both.includes(top[0].team)) add("leader", top[0].team, { scorer: top[0].id, n: top[0].p }); }
  return out;
}
