/**
 * The agents' desk: weekly, a furious star may refuse to play (his agent
 * demanding a trade to one of the clubs he'd accept) and a pending free
 * agent may tell you he won't re-sign; an unsigned RFA has until 5 p.m. ET
 * on December 1 to sign or he sits out the season; AI clubs trade their
 * holdouts away; and the real 2026-27 holdout (Dylan Larkin in Detroit,
 * suspended without pay on October 29, 2026) is in the league from that day.
 */
import { andJoin, count, roundPick } from "../engine/words.ts";
import { yearsSigned } from "../engine/contracts.ts";
import type { Season } from "../engine/season/season.ts";
import { currentDay } from "../engine/season/season.ts";
import { dateOf, seasonCalendar } from "../engine/season/calendar.ts";
import { agentFor, approvedList, holdoutChance, wontResignChance, STYLE_LABEL } from "../engine/agents.ts";
import { traitsOf } from "../engine/personality.ts";
import { Rng } from "../engine/sim/rng.ts";
import { useGm, type Holdout, type NewsItem } from "./store.ts";
import { allPlayers, LEAGUE, teamByTri } from "./league.ts";
import { myTeamMorale } from "./season/seasonSession.ts";
import { stancesNow, tradeAway, deadlineDay } from "./deskOffice.ts";
import type { InboxMessage } from "./inboxTypes.ts";

type Gm = ReturnType<typeof useGm.getState>;
const poolOf = (s: Gm) => allPlayers({ rosters: s.rosters, playerMods: s.playerMods, prospects: s.prospects, contracts: s.contracts, retired: s.retired, ltir: s.ltir });
const full = (tri: string) => teamByTri(tri)?.name ?? tri;
const DAY = 86_400_000;
const dayOf = (year: number, m: number, d: number, y = year) => Math.round((Date.UTC(y, m, d) - dateOf(year, 0).getTime()) / DAY);
/** December 1 (5 p.m. ET): the last day an unsigned RFA can sign and still play this season. */
export const rfaDeadline = (year: number) => dayOf(year, 11, 1);

/** The real holdout of 2026-27: Detroit suspended Dylan Larkin without pay on October 29, 2026, after he said he wouldn't play for them again. His list: Carolina, Colorado, Dallas, New Jersey and Tampa Bay, among others. */
const REAL_HOLDOUTS = [{ name: "Dylan Larkin", team: "DET", year: 2026, date: [9, 29] as const, approved: ["CAR", "COL", "DAL", "NJD", "TBL"] }];

/** Salary a suspended player has given up so far (his pay over the regular season's days). */
export function forfeited(h: Holdout, capHit: number, day: number, year: number): number {
  if (h.kind !== "suspended") return 0;
  return Math.max(0, day - h.since) * (capHit / (seasonCalendar(year).lastDay + 1));
}

export function afterAgents(season: Season) {
  let gm = useGm.getState();
  const you = gm.teamTri;
  if (season.year !== gm.seasonYear || season.phase !== "regular") return;
  const day = currentDay(season);
  const players = poolOf(gm);
  const byId = new Map(players.map((p) => [p.id, p]));
  const msgs: Omit<InboxMessage, "read">[] = [];
  const news: NewsItem[] = [];

  // the real holdout, from the day it happened
  for (const r of REAL_HOLDOUTS) {
    const p = players.find((x) => x.name === r.name);
    const flag = `holdout-${r.name}-${r.year}`;
    if (!p || season.year !== r.year || day < dayOf(r.year, r.date[0], r.date[1]) || gm.storyFlags.includes(flag)) continue;
    gm.addStoryFlags([flag]);
    if (p.team !== r.team) continue; // traded before it happened
    gm.setHoldout({ id: p.id, name: p.name, team: r.team, year: r.year, since: dayOf(r.year, r.date[0], r.date[1]), kind: "suspended", approved: r.approved, meetings: 0, real: true });
    news.push({ id: `n-${flag}`, year: r.year, when: `Day ${day}`, cat: "office", weight: 4, teams: [r.team], players: [p.id],
      title: `${full(r.team)} suspend ${p.name} without pay`,
      body: `${p.name} has told the ${full(r.team)} he won’t play for them again, and the club has suspended him without pay. He has a no-trade clause, so he decides where he goes: his list includes ${r.approved.map(full).join(", ")}.` });
    if (r.team === you) msgs.push({ id: `ho-${p.id}-${r.year}`, kind: "player", year: r.year, when: `Day ${day}`, tone: "bad", title: `${p.name} refuses to play: suspended without pay`,
      body: `Your captain has told you he won’t play for the club again, and you’ve suspended him without pay. His no-trade clause means he picks his destination: ${r.approved.map(full).join(", ")}. Trade him, or try to make peace.`, links: [{ label: "Roster", view: "team" }, { label: "Trades", view: "trades" }] });
  }

  // traded: the holdout or the demand is over
  for (const h of Object.values(gm.holdouts ?? {})) {
    const p = byId.get(h.id);
    if (!p || p.team === h.team) continue;
    gm.setHoldout(null, h.id);
    news.push({ id: `n-ho-end-${h.id}-${season.year}`, year: season.year, when: `Day ${day}`, cat: "move", weight: 3, teams: [h.team, p.team], players: [h.id],
      title: `${h.name}'s holdout ends with a trade`, body: `The ${full(h.team)} have dealt ${h.name} to the ${full(p.team)}, ending his standoff with the club. He reports to his new team.` });
  }
  for (const d of Object.values(gm.demands ?? {})) { const p = byId.get(d.id); if (!p || p.team !== d.team || yearsSigned(p.contract) > 1) gm.setDemand(null, d.id); } // traded, or signed for next season after all

  // December 1: an unsigned RFA who hasn't signed sits out the season
  gm = useGm.getState();
  for (const h of Object.values(gm.holdouts ?? {})) {
    if (h.kind !== "rfa" || day < rfaDeadline(season.year)) continue;
    gm.setHoldout({ ...h, kind: "ineligible" });
    news.push({ id: `n-rfa-out-${h.id}-${season.year}`, year: season.year, when: `Day ${day}`, cat: "office", weight: 3, teams: [h.team], players: [h.id],
      title: `${h.name} misses the deadline and will sit out the season`, body: `The December 1 deadline has passed without a deal, so ${h.name} can’t play in the NHL this season. The ${full(h.team)} keep his rights; he can play in Europe in the meantime.` });
    if (h.team === you) msgs.push({ id: `ho-rfa-${h.id}-${season.year}`, kind: "player", year: season.year, when: `Day ${day}`, tone: "bad", title: `${h.name} won’t play this season`,
      body: `The December 1 deadline passed without a contract. He can’t play in the NHL this season; you keep his rights, and he’ll be a restricted free agent again in the summer.`, links: [{ label: "Roster", view: "team" }] });
  }
  if (day === rfaDeadline(season.year) - 7) for (const h of Object.values(gm.holdouts ?? {})) if (h.kind === "rfa" && h.team === you)
    msgs.push({ id: `ho-rfa-warn-${h.id}-${season.year}`, kind: "player", year: season.year, when: `Day ${day}`, tone: "warn", title: `A week to get ${h.name} signed`,
      body: `Unsigned RFAs must sign by 5 p.m. ET on December 1 to play this season. Reopen talks from his player page or the roster.`, links: [{ label: "Roster", view: "team" }] });

  // once a week: your players' moods and agents
  const week = Math.floor(day / 7);
  const flag = `agents-${season.year}-${week}`;
  gm = useGm.getState();
  if (you && !gm.storyFlags.includes(flag) && day >= 14) {
    gm.addStoryFlags([flag]);
    const morale = myTeamMorale(season, players);
    const rng = new Rng((season.year * 977 + week * 131) >>> 0);
    const stances = stancesNow(gm, season, players);
    const contenders = stances.filter((s) => s.stance === "buyer").map((s) => s.tri);
    const rebuilding = gm.owner.goals?.team === you && gm.owner.goals.tier === "rebuild" || stances.find((s) => s.tri === you)?.stance === "seller";
    const beforeDeadline = day < deadlineDay(season.year) && !gm.tradeDeadline.passed;
    let events = 0;
    for (const p of players.filter((x) => x.team === you).sort((a, b) => b.overall - a.overall)) {
      if (events || gm.holdouts?.[p.id] || gm.demands?.[p.id] || !p.contract || p.contract.unsigned) continue;
      const talking = gm.talks?.[p.id]?.status === "open" && gm.talks[p.id].year === season.year; // he's at the table with you: he won't walk away from it on his own
      const m = morale?.get(p.id)?.score ?? 60;
      const agent = agentFor(p.id, p.overall);
      const traits = traitsOf(p);
      if (rng.chance(holdoutChance({ morale: m, overall: p.overall, style: agent.style, traits }))) {
        const approved = approvedList(p.id, p.contract.clause, contenders, LEAGUE.teams.map((t) => t.tri), you);
        gm.setHoldout({ id: p.id, name: p.name, team: you, year: season.year, since: day, kind: "refuses", approved, meetings: 0 });
        msgs.push({ id: `ho-${p.id}-${season.year}`, kind: "player", year: season.year, when: `Day ${day}`, tone: "bad", title: `${p.name} refuses to play`,
          body: `${p.name} (morale ${m}) has told you he won’t play for the club again. His agent, ${agent.name} of ${agent.agency}, wants a trade${p.contract.clause !== "none" ? `, and with his ${p.contract.clause === "NMC" ? "no-move" : "no-trade"} clause he’ll only accept ${approved.map((t) => teamByTri(t)?.short ?? t).join(", ")}` : ""}. Suspend him without pay, try to make peace, or trade him.`,
          links: [{ label: "Roster", view: "team" }, { label: "Trades", view: "trades" }] });
        news.push({ id: `n-ho-${p.id}-${season.year}`, year: season.year, when: `Day ${day}`, cat: "office", weight: 3, teams: [you], players: [p.id], title: `${p.name} refuses to play for the ${full(you)}`, body: `${p.name}'s agent says his client wants out, and he won’t suit up again until he’s traded.` });
        events++;
      } else if (beforeDeadline && !talking && yearsSigned(p.contract) <= 1 && p.contract.expiryStatus === "UFA" && rng.chance(wontResignChance({ morale: m, overall: p.overall, style: agent.style, traits, rebuilding: !!rebuilding }))) {
        gm.setDemand({ id: p.id, name: p.name, team: you, year: season.year, since: day });
        msgs.push({ id: `dm-${p.id}-${season.year}`, kind: "player", year: season.year, when: `Day ${day}`, tone: "warn", title: `${p.name} won’t re-sign`,
          body: `${agent.name}, ${p.name}'s agent, has told you his client won’t sign an extension and will test free agency in the summer${rebuilding ? ": he doesn’t want to be part of a rebuild" : ""}. Trade him before the deadline, or lose him for nothing. He’s still playing hard in the meantime.`,
          links: [{ label: "Trades", view: "trades" }] });
        events++;
      }
    }
    // AI clubs move their holdouts on (a couple of weeks in, to one of the clubs he'd accept)
    for (const h of Object.values(useGm.getState().holdouts ?? {})) {
      if (h.team === you || (h.kind !== "refuses" && h.kind !== "suspended") || day - h.since < 10 || !rng.chance(0.3)) continue;
      const d = tradeAway(season, h.id, h.approved);
      if (d) {
        useGm.getState().setHoldout(null, h.id);
        news.push({ id: `n-ho-trade-${h.id}-${season.year}`, year: season.year, when: `Day ${day}`, cat: "move", weight: 4, teams: [d.buyer, d.seller], players: [h.id],
          title: `${h.name} traded to the ${full(d.buyer)}, ending his holdout`,
          body: `The ${full(d.seller)} have moved ${h.name} to the ${full(d.buyer)} for ${andJoin([...d.picks.map((p) => roundPick(p.label)), ...d.back.map((b) => (b.kind === "prospect" ? `prospect ${b.name}` : b.name))]) || "future considerations"}${d.retained ? `, retaining ${Math.round(d.retained * 100)}% of his salary` : ""}. With his say over where he went, the return was less than he’d have fetched otherwise.` });
      }
    }
  }
  if (news.length) useGm.getState().postNews(news);
  if (msgs.length) useGm.getState().postMessages(msgs.map((m) => ({ ...m, read: false })));
}

/** Leave him out for now: the season goes on without him (your assistant keeps him on the list). */
export function leaveOut(id: number) {
  const h = useGm.getState().holdouts?.[id];
  if (h) useGm.getState().setHoldout({ ...h, seen: true });
}

/** Suspend a player who's refusing to play: he forfeits his pay for every day he's out. */
export function suspend(id: number, day: number) {
  const h = useGm.getState().holdouts?.[id];
  if (h && h.kind === "refuses") useGm.getState().setHoldout({ ...h, kind: "suspended", since: day, seen: true });
}

/** Sit down with him and his agent: a dealmaker or a loyalist might come round; a hardball agent rarely does. Once a week, three tries at most. */
export function meet(id: number, season: Season): { ok: boolean; text: string } {
  const gm = useGm.getState();
  const h = gm.holdouts?.[id];
  const p = poolOf(gm).find((x) => x.id === id);
  if (!h || !p) return { ok: false, text: "There’s nothing to talk about." };
  const day = currentDay(season);
  if (h.meetings >= 3) return { ok: false, text: "His agent has stopped taking your calls." };
  if (h.lastMeeting != null && day - h.lastMeeting < 7) return { ok: false, text: "You met with them this week. Give it a few days." };
  const agent = agentFor(p.id, p.overall);
  const chance = { dealmaker: 0.4, loyalist: 0.45, market: 0.2, showman: 0.15, hardball: 0.1 }[agent.style] - h.meetings * 0.05 - (h.kind === "suspended" ? 0.05 : 0);
  const ok = new Rng((id * 31 + day) >>> 0).chance(chance);
  if (ok) {
    gm.setHoldout(null, id);
    gm.addBoosts([{ year: season.year, until: day + 45, label: "Made peace with the club", ids: { [id]: 30 } }]);
    const text = `${agent.name} and ${p.name} have agreed to end the standoff. He’s back with the team, for now: keep him happy.`;
    gm.postMessages([{ id: `ho-peace-${id}-${season.year}-${day}`, kind: "player", year: season.year, when: `Day ${day}`, read: false, tone: "good", title: `${p.name} ends his holdout`, body: text, links: [{ label: "Roster", view: "team" }] }]);
    gm.postNews([{ id: `n-ho-peace-${id}-${season.year}`, year: season.year, when: `Day ${day}`, cat: "office", weight: 3, teams: [h.team], players: [id], title: `${p.name} and the ${full(h.team)} make peace`, body: `After ${count(day - h.since, "day")} away, ${p.name} is back with the ${full(h.team)}. His agent, ${agent.name}, says the two sides have worked things out.` }]);
    return { ok, text };
  }
  gm.setHoldout({ ...h, meetings: h.meetings + 1, lastMeeting: day, seen: true });
  return { ok, text: `${agent.name} says the only meeting his client wants is with his new team. (${STYLE_LABEL[agent.style].toLowerCase()} agents rarely back down.)` };
}
