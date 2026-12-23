/**
 * The locker room, week by week: moods are logged, grievances escalate (or
 * settle), promises come due, departures ripple through the room, and it all
 * reaches the inbox and the news. Meetings with unhappy players happen here.
 */
import { yearsSigned } from "../engine/contracts.ts";
import { useGm, type NewsItem, type NewsCat } from "./store.ts";
import type { InboxMessage } from "./inboxTypes.ts";
import { allPlayers, teamByTri } from "./league.ts";
import { currentDay, type Season } from "../engine/season/season.ts";
import { traitsOf, has } from "../engine/personality.ts";
import { wantsTrade, type Morale } from "../engine/morale.ts";
import { agentFor } from "../engine/agents.ts";
import { FRESH_ROOM, stepGrievance, meetingOutcome, roomFactors, PROMISE_DAYS, type RoomState, type RoomEffect, type Meeting } from "../engine/locker.ts";

type Gm = ReturnType<typeof useGm.getState>;
const last = (name: string) => name.split(" ").slice(1).join(" ") || name;

/** This season's room (a fresh one if it's a new season). */
export function roomFor(gm: Gm, year: number): RoomState {
  return gm.room?.year === year ? gm.room : { ...FRESH_ROOM, year };
}

/** The room's effects on each of your players today, for the morale model. */
export function roomExtras(gm: Gm, year: number, day: number, ids: number[]): Record<number, { label: string; delta: number }[]> {
  const room = roomFor(gm, year);
  const out: Record<number, { label: string; delta: number }[]> = {};
  for (const id of ids) { const f = roomFactors(room, id, year, day); if (f.length) out[id] = f; }
  return out;
}

/** Your players whose trade requests are public: other clubs know you have to move them. */
export function publicRequests(gm: Gm): Set<number> {
  return new Set(Object.values(gm.room?.grievances ?? {}).filter((g) => g.year === gm.seasonYear && g.stage === "public").map((g) => g.id));
}

/** Once a week in the regular season: log moods, ripple departures through the room, move every grievance along. */
export function afterRoom(season: Season, morale: Map<number, Morale> | null) {
  const gm = useGm.getState();
  const you = gm.teamTri;
  if (!you || !morale || season.phase !== "regular") return;
  const day = currentDay(season);
  const prev = roomFor(gm, season.year);
  if (day - prev.lastTick < 7) return;
  const players = allPlayers(gm);
  const byId = new Map(players.map((p) => [p.id, p]));
  const roster = players.filter((p) => p.team === you);
  const year = season.year;
  const effects: RoomEffect[] = prev.effects.filter((e) => e.year === year && e.until >= day);
  const grievances = { ...prev.grievances };
  const log = { ...prev.log };
  const msgs: InboxMessage[] = [];
  const news: NewsItem[] = [];
  const at = `Day ${day}`;
  const club = teamByTri(you)?.name ?? you;
  const msg = (id: string, title: string, body: string, tone?: "good" | "warn" | "bad", playerId?: number) =>
    msgs.push({ id: `${id}-${year}`, kind: "player", year, when: at, title, body, tone, read: false, links: [{ label: "Locker room", view: "locker" }, ...(playerId ? [{ label: "Player", playerId }] : [])] });
  const story = (id: string, title: string, body: string, pid: number, weight = 2) =>
    news.push({ id: `n-room-${id}-${year}`, year, when: at, cat: "office" as NewsCat, weight, teams: [you], players: [pid], title, body });

  // departures since last week: losing a leader stings; moving a distraction is a relief
  const now = new Set(roster.map((p) => p.id));
  if (prev.roster.length) {
    for (const id of prev.roster) {
      if (now.has(id)) continue;
      const p = byId.get(id);
      const g = grievances[id];
      if (p && has(traitsOf(p), "leader")) effects.push({ year, until: day + 21, label: `Lost a leader in ${last(p.name)}`, delta: -4 });
      if (g && (g.stage === "public" || g.wasPublic)) effects.push({ year, until: day + 14, label: `The ${last(g.name)} saga is over`, delta: 3 });
      if (g?.promise?.kind === "trade") msg(`room-kept-${id}`, `${g.name} got his trade`, `You promised ${g.name} a trade and delivered. The room noticed you keep your word.`, "good", id);
      delete grievances[id];
    }
  }

  // this week's moods, and each grievance's next step
  for (const p of roster) {
    const m = morale.get(p.id);
    if (!m) continue;
    log[p.id] = [...(log[p.id] ?? []), m.score].slice(-26);
    const worst = [...m.factors].filter((f) => f.delta < 0).sort((a, b) => a.delta - b.delta)[0];
    const g0 = grievances[p.id];
    const kept = !!g0?.promise && (g0.promise.kind === "role" ? !m.factors.some((f) => f.label.startsWith("Expects ")) : g0.promise.kind === "extension" ? yearsSigned(p.contract) > (g0.promise.years ?? 99) : false);
    const agent = agentFor(p.id, p.overall);
    const { g, events } = stepGrievance(p.id, g0, { scores: log[p.id], wantsOut: wantsTrade(m.score), day, year, name: p.name, cause: worst?.label ?? "the way the season is going", showman: agent.style === "showman", kept });
    if (g) grievances[p.id] = g; else delete grievances[p.id];
    const cause = (g ?? g0)?.cause.toLowerCase() ?? "";
    for (const ev of events) {
      if (ev === "simmer") msg(`room-simmer-${p.id}`, `${p.name} is frustrated`, `${p.name} isn’t happy (${cause}). Nothing’s been said in public, yet. A word from you now could head it off.`, "warn", p.id);
      if (ev === "leak") story(`leak-${p.id}`, `Sources: ${p.name} frustrated in ${teamByTri(you)?.short}`, `People close to ${p.name} say he’s unhappy with ${cause}. His agent, ${agent.name}, isn’t denying it.`, p.id);
      if (ev === "request") msg(`room-request-${p.id}`, `${p.name} asks for a trade`, `${agent.name}, ${p.name}'s agent, called: his client wants out (${cause}). He’s keeping it quiet for now and wants an answer within ${10} days. Meet with ${last(p.name)}, or it goes public.`, "bad", p.id);
      if (ev === "public") {
        const loud = has(traitsOf(p), "volatile") || has(traitsOf(p), "leader");
        effects.push({ year, until: day + 28, label: `Distracted by ${last(p.name)}'s trade request`, delta: loud ? -4 : -2, except: [p.id] });
        story(`public-${p.id}`, `${p.name} wants out of ${teamByTri(you)?.short}`, `${p.name} has gone public with his trade request: ${cause}. Every club knows the ${club} have to move him now, and the price will reflect it.`, p.id, 3);
        msg(`room-public-${p.id}`, `${p.name} goes public`, `With no answer from you, ${p.name}'s trade request is out. Expect questions from reporters, a distracted room, and lower offers: everyone knows you have to move him.`, "bad", p.id);
      }
      if (ev === "broken") {
        effects.push({ year, until: 999, label: "You broke your promise", delta: -15, ids: [p.id] });
        effects.push({ year, until: day + 30, label: "The GM’s word isn’t worth much", delta: -3, except: [p.id] });
        story(`broken-${p.id}`, `${p.name}: the club broke its word`, `${p.name} says the ${club} promised him ${g0?.promise?.kind === "role" ? "a bigger role" : g0?.promise?.kind === "trade" ? "a trade" : "a new contract"} and didn’t deliver. He wants out.`, p.id, 3);
        msg(`room-broken-${p.id}`, `You broke your promise to ${p.name}`, `The deadline passed. ${p.name} is furious, he’s gone public, and the rest of the room took note.`, "bad", p.id);
      }
      if (ev === "kept") {
        effects.push({ year, until: day + 30, label: "You kept your word", delta: 8, ids: [p.id] });
        msg(`room-kept-${p.id}`, `${p.name}: promise kept`, `You delivered what you promised ${p.name}. He’s grateful.`, "good", p.id);
      }
      if (ev === "resolved") msg(`room-ok-${p.id}`, `${p.name} is in a better place`, `Whatever was eating ${p.name} has passed. No more talk of a trade.`, "good", p.id);
    }
  }
  gm.setRoom({ year, lastTick: day, grievances, effects, log, roster: roster.map((p) => p.id) });
  if (msgs.length) gm.postMessages(msgs);
  if (news.length) gm.postNews(news);
}

/** Meet with an unhappy player: make a promise, or tell him to earn it. */
export function meetPlayer(season: Season, id: number, choice: Meeting): string | null {
  const gm = useGm.getState();
  const room = roomFor(gm, season.year);
  const g = room.grievances[id];
  if (!g) return "He has nothing to raise with you.";
  if (g.stage === "promised") return "You’ve already made him a promise.";
  const day = currentDay(season);
  if (g.met != null && day - g.met < 14 && choice === "earn") return "You talked two weeks ago. Give it time.";
  const p = allPlayers(gm).find((x) => x.id === id);
  if (!p) return "He’s no longer with the club.";
  const years = yearsSigned(p.contract);
  if (choice === "extension" && years > 2) return `He’s signed for ${years} more seasons: an extension promise doesn’t mean much yet.`;
  const { g: ng, effect } = meetingOutcome(g, choice, day, traitsOf(p), years);
  const effects = [...room.effects.filter((e) => !(e.ids?.length === 1 && e.ids[0] === id && e.label.startsWith("Promised"))), { year: season.year, until: day + effect.days, label: effect.label, delta: effect.delta, ids: [id] }];
  gm.setRoom({ ...room, grievances: { ...room.grievances, [id]: ng }, effects });
  if (choice === "trade" && !gm.tradeBlock.includes(id)) gm.toggleBlock(id);
  return null;
}

export const MEETING_TEXT: Record<Meeting, { label: string; detail: string }> = {
  role: { label: "Promise a bigger role", detail: `Give him the role his game deserves within ${PROMISE_DAYS.role} days.` },
  trade: { label: "Promise a trade", detail: `Move him within ${PROMISE_DAYS.trade} days. He goes on the trade block.` },
  extension: { label: "Promise an extension", detail: `Sign him to a new deal within ${PROMISE_DAYS.extension} days.` },
  earn: { label: "Tell him to earn it", detail: "No promise. Professionals and competitors respect it; volatile players don’t." },
};
