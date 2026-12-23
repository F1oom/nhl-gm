/**
 * The deadline desk: runs the three weeks before the trade deadline (the
 * rumour mill, buyers and sellers, a few early deals) and deadline day itself,
 * an hour at a time from 9 a.m. to the 3 p.m. ET buzzer: the league's deals
 * as they happen, and calls to you that come off the table when the hour's up.
 * Longer sims stop on the morning of deadline day; if you sim through it, the
 * day plays out on its own.
 */
import type { Season } from "../engine/season/season.ts";
import { currentDay } from "../engine/season/season.ts";
import { seasonCalendar } from "../engine/season/calendar.ts";
import type { LeaguePlayer } from "../engine/roster.ts";
import { minorsSet } from "../engine/minors.ts";
import { generatePicks, pickValue, evaluateTrade } from "../engine/trades.ts";
import { pickSlots } from "./pickOutlook.ts";
import { makeOffers, type TradeOffer } from "../engine/season/offers.ts";
import type { DeadlineDeal } from "../engine/season/deadline.ts";
import { ageIn } from "../engine/pipeline.ts";
import { Rng } from "../engine/sim/rng.ts";
import {
  teamStances, tradeBait, makeDeadlineDeal, prospectPrice, retainShare, rumoursFor, dealLine, deadlineDayPlan, earlyDealDays, deadlinePrice, hourLabel,
  DESK_WINDOW, OPEN_HOUR, CLOSE_HOUR, RETAIN_SLOTS, type DeskDeal, type DealContext, type TeamStance,
} from "../engine/season/deadlineDesk.ts";
import { useGm, capUsedFor, currentCap, tradablePickYear, offerContext, retainedCount, type NewsItem, type DeskState } from "./store.ts";
import { tradeTerms } from "./tradeOffice.ts";
import { allPlayers, LEAGUE, teamByTri } from "./league.ts";
import type { InboxMessage } from "./inboxTypes.ts";

type Gm = ReturnType<typeof useGm.getState>;
const poolOf = (s: Gm) => allPlayers({ rosters: s.rosters, playerMods: s.playerMods, prospects: s.prospects, contracts: s.contracts, retired: s.retired, ltir: s.ltir });
const name = (tri: string) => teamByTri(tri)?.short ?? tri;
const full = (tri: string) => teamByTri(tri)?.name ?? tri;

export const deadlineDay = (year: number) => seasonCalendar(year).deadline;

/** Where longer sims should stop: the morning of deadline day, until the deadline has passed. */
export function deadlineStop(season: Season): number {
  const gm = useGm.getState();
  return gm.tradeDeadline.passed && gm.tradeDeadline.year === season.year ? Infinity : deadlineDay(season.year);
}

/** The desk for this season (a fresh one if it's a new season). */
export function deskFor(gm: Gm, year: number): DeskState {
  return gm.desk?.year === year ? gm.desk : { year, day: deadlineDay(year) - DESK_WINDOW - 1, hour: 0, deals: [], rumours: [] };
}

/** Buyers, sellers and the bubble right now. */
export function stancesNow(gm: Gm, season: Season, players = poolOf(gm)): TeamStance[] {
  const rosters = new Map<string, LeaguePlayer[]>();
  for (const p of players) if (p.team && p.team !== "FA") (rosters.get(p.team) ?? rosters.set(p.team, []).get(p.team)!).push(p);
  const cap = currentCap(gm);
  return teamStances(LEAGUE.teams, season.records, (tri) => cap - capUsedFor(tri, players, gm.assignments, gm.teamTri, gm.deadCap), rosters);
}

function context(gm: Gm, season: Season, day: number, moved: Set<number>, done: DeskDeal[]): { ctx: DealContext; players: LeaguePlayer[] } {
  const players = poolOf(gm);
  const minors = new Set<number>();
  for (const t of LEAGUE.teams) for (const id of minorsSet(players, gm.assignments, t.tri)) minors.add(id);
  const year = season.year;
  const ctx: DealContext = {
    players, minors, moved, done, you: gm.teamTri, year, day,
    prospects: Object.values(gm.pipeline?.players ?? {}).filter((p) => p.status === "unsigned").map((p) => ({ id: p.id, name: p.name, pos: p.pos, team: p.team, ovr: p.ovr, pot: p.pot, age: ageIn(p.born, year) })),
    picks: generatePicks(LEAGUE.teams.map((t) => t.tri), tradablePickYear(gm), pickSlots(gm, season.records)),
    pickOwner: (id, orig) => gm.pickOwners[id] ?? orig,
    capUsed: (tri) => capUsedFor(tri, players, gm.assignments, gm.teamTri, gm.deadCap),
    capAfter: (tri, add, remove) => {
      const out = new Set(remove);
      const after = players.map((x) => (x.id === add.p.id ? { ...x, team: tri, contract: x.contract && { ...x.contract, capHit: add.hit } } : out.has(x.id) ? { ...x, team: "FA" } : x));
      return capUsedFor(tri, after, gm.assignments, gm.teamTri, gm.deadCap);
    },
    cap: currentCap(gm),
    stances: stancesNow(gm, season, players),
    retainedCount: (tri) => retainedCount(gm.deadCap[tri]),
  };
  return { ctx, players };
}

/** An AI club trades a player (a holdout) to one of the clubs he'd accept, at a discount: everyone knows he has to go. */
export function tradeAway(season: Season, playerId: number, buyers: string[], discount = 0.85): DeskDeal | null {
  const gm = useGm.getState();
  const day = season.phase === "regular" ? currentDay(season) : deadlineDay(season.year);
  const { ctx, players } = context(gm, season, day, new Set(), []);
  const p = players.find((x) => x.id === playerId);
  if (!p) return null;
  const d = makeDeadlineDeal(ctx, new Rng((playerId * 31 + day * 7) >>> 0), 0, { chip: p, buyers, discount });
  return d && gm.applyDeskDeal(d) ? d : null;
}

/** Make (and carry out) up to `count` AI deals. */
function runDeals(season: Season, day: number, hour: number, count: number, seed: number): DeskDeal[] {
  const out: DeskDeal[] = [];
  const rng = new Rng(seed);
  for (let i = 0; i < count; i++) {
    const gm = useGm.getState();
    const desk = deskFor(gm, season.year);
    const moved = new Set([...desk.deals, ...out].flatMap((d) => [d.player.id, ...d.back.map((b) => b.id)]));
    const { ctx } = context(gm, season, day, moved, [...desk.deals, ...out]);
    const d = makeDeadlineDeal(ctx, rng, hour);
    if (d && gm.applyDeskDeal(d)) out.push(d);
  }
  return out;
}

function newsFor(d: DeskDeal, when: string): NewsItem {
  return { id: `n-${d.id}`, year: d.year, when, cat: "move", weight: d.player.ovr >= 82 ? 3 : 2, teams: [d.buyer, d.seller], players: [d.player.id],
    title: `${name(d.buyer)} land ${d.player.name}`,
    body: `${dealLine(d, full)} ${d.player.expiring ? `He’s a pending free agent, a rental for the stretch run.` : `He comes with term: his deal runs past this season.`}` };
}

/** After a sim: the rumour mill and early deals in the three weeks before the deadline; deadline day opens when the season reaches it. */
export function afterDesk(season: Season) {
  const gm = useGm.getState();
  if (season.year !== gm.seasonYear || (gm.tradeDeadline.passed && gm.tradeDeadline.year === season.year)) return;
  const dl = deadlineDay(season.year);
  const today = season.phase === "regular" ? currentDay(season) : dl + 1;
  let desk = deskFor(gm, season.year);
  const news: NewsItem[] = [];
  const msgs: Omit<InboxMessage, "read">[] = [];
  const early = new Set(earlyDealDays(season.year).map((d) => dl + d));
  const longSim = today - desk.day > 7; // a long sim keeps only the biggest stories
  // each day of the window since the last sim
  for (let day = Math.max(desk.day + 1, dl - DESK_WINDOW); day <= Math.min(today, dl - 1); day++) {
    const g = useGm.getState();
    const players = poolOf(g);
    const stances = stancesNow(g, season, players);
    const bait = tradeBait(players, stances, g.teamTri);
    const yours = tradeBait(players.filter((p) => p.team === g.teamTri), stances.map((s) => ({ ...s, stance: s.tri === g.teamTri ? "seller" as const : s.stance })), null);
    const rumours = rumoursFor(day, stances, bait, full, g.teamTri, yours, new Rng(season.year * 911 + day * 17), season.year);
    const deals = early.has(day) ? runDeals(season, day, 0, 1, season.year * 4093 + day) : [];
    if (!longSim) for (const d of deals) news.push(newsFor(d, `Day ${day}`));
    desk = { ...deskFor(useGm.getState(), season.year), day, rumours: [...desk.rumours, ...rumours].slice(-80), deals: [...desk.deals, ...deals] };
    useGm.getState().setDesk(desk);
    if (day === dl - DESK_WINDOW) msgs.push({ id: `desk-open-${season.year}`, kind: "trade", year: season.year, when: `Day ${day}`, title: "Three weeks to the trade deadline",
      body: `The deadline is ${hourLabel(CLOSE_HOUR)} ET on deadline day. Buyers and sellers are sorting themselves out, and the rumour mill is running: follow it on the deadline desk.`, links: [{ label: "Deadline desk", view: "deadline" }] });
  }
  // deadline day: the phones open at 9
  if (today === dl && desk.hour === 0) {
    desk = { ...deskFor(useGm.getState(), season.year), day: dl, hour: OPEN_HOUR };
    useGm.getState().setDesk(desk);
    msgs.push({ id: `desk-day-${season.year}`, kind: "trade", year: season.year, when: `Day ${dl}`, tone: "warn", title: "It’s deadline day",
      body: `The phones are open until ${hourLabel(CLOSE_HOUR)} ET. Run the clock an hour at a time on the deadline desk: deals will happen around the league, and offers to you only stay on the table for an hour or two. Make your own moves on the Trades page before the buzzer.`,
      links: [{ label: "Deadline desk", view: "deadline" }, { label: "Trades", view: "trades" }] });
  }
  if (news.length) useGm.getState().postNews(news);
  if (msgs.length) useGm.getState().postMessages(msgs.map((m) => ({ ...m, read: false })));
  // simmed past deadline day without running the desk: the day plays out on its own
  if (today > dl) finishDeadline(season, true);
}

/** Offers to you in an hour of deadline day: contenders after your pending free agents, sellers pitching their rentals. */
function deskOffers(season: Season, hour: number): TradeOffer[] {
  const gm = useGm.getState();
  const you = gm.teamTri;
  if (!you) return [];
  const rng = new Rng(season.year * 31 + hour * 7919);
  if (!rng.chance(0.65)) return [];
  const players = poolOf(gm);
  const stances = stancesNow(gm, season, players);
  const mine = stances.find((s) => s.tri === you);
  const out: TradeOffer[] = [];
  const day = deadlineDay(season.year);
  const expires = Math.min(CLOSE_HOUR, hour + 2 + (rng.chance(0.4) ? 1 : 0)); // made during this hour, good through the next (or two)
  if (mine && mine.stance !== "buyer" && rng.chance(0.6)) {
    // contenders want your pending free agents and veterans
    const yours = tradeBait(players.filter((p) => p.team === you), stances.map((s) => (s.tri === you ? { ...s, stance: "seller" as const } : s)), null);
    const target = yours[rng.int(0, Math.min(2, yours.length - 1))];
    if (target) for (const o of makeOffers(offerContext(gm, players, "season", day, season.records, tradeTerms(gm, season)), rng, 1, target.p.id))
      out.push({ ...o, id: `${o.id}-h${hour}`, expires, reason: `Deadline day: ${stances.find((x) => x.tri === o.from)?.stance === "buyer" ? `the ${full(o.from)} are loading up for a playoff run.` : `the ${full(o.from)} are calling.`} ${o.reason}` });
  } else {
    // a seller pitches you a rental, for picks and young players
    const bait = tradeBait(players, stances, you).slice(0, 15);
    const chip = bait[rng.int(0, Math.max(0, bait.length - 1))];
    if (chip) {
      const p = chip.p, seller = p.team;
      const pickYear = tradablePickYear(gm);
      const myPicks = generatePicks(LEAGUE.teams.map((t) => t.tri), pickYear, pickSlots(gm, season.records)).filter((pk) => (gm.pickOwners[pk.id] ?? pk.originalTeam) === you && pk.round <= 4);
      const minors = minorsSet(players, gm.assignments, you);
      const myKids = players.filter((x) => x.team === you && minors.has(x.id) && (x.age ?? 30) <= 24);
      const room = currentCap(gm) - capUsedFor(you, players, gm.assignments, you, gm.deadCap);
      const hit = p.contract!.capHit;
      const pct = hit > room ? retainShare((hit - room) / hit) : 0;
      if (hit * (1 - pct) <= room + 1 && (pct === 0 || retainedCount(gm.deadCap[seller]) < RETAIN_SLOTS)) {
        const price = deadlinePrice(chip) * (1 + pct * 0.4);
        const pool = [...myPicks.map((pk) => ({ id: pk.id, v: pickValue(pk.round, pk.slot), pick: true })), ...myKids.map((k) => ({ id: String(k.id), v: prospectPrice(k.overall, k.age ?? 22, k.potential ?? k.overall), pick: false }))];
        const picked: typeof pool = [];
        let left = price * (0.98 + rng.next() * 0.12);
        for (let i = 0; i < 3 && left > price * 0.1; i++) {
          let bi = -1, be = Infinity;
          pool.forEach((a, j) => { if (a.v > left * 1.2 + 1) return; const e = Math.abs(left - a.v); if (e < be) { be = e; bi = j; } });
          if (bi < 0) break;
          picked.push(pool[bi]); left -= pool[bi].v; pool.splice(bi, 1);
        }
        const got = picked.reduce((s, a) => s + a.v, 0);
        const youSend = players.filter((x) => picked.some((a) => !a.pick && a.id === String(x.id)));
        const v = evaluateTrade({ youSend, youReceive: [{ ...p, contract: { ...p.contract!, capHit: hit * (1 - pct) } }], youSendValue: got, youReceiveValue: got, yourCapBefore: currentCap(gm) - room, partnerCapBefore: capUsedFor(seller, players, gm.assignments, you, gm.deadCap), cap: currentCap(gm) });
        if (picked.length && got >= price * 0.85 && v.yourCapLegal) {
          out.push({
            id: `pitch-${season.year}-${hour}-${p.id}`, from: seller, youSend: youSend.map((x) => x.id), youReceive: [p.id],
            sendPicks: picked.filter((a) => a.pick).map((a) => a.id), recvPicks: [],
            reason: `Deadline day: the ${full(seller)} are selling, and ${p.name} (${p.pos}, ${p.overall}) is ${chip.expiring ? "a pending free agent" : "signed beyond this season"}.${pct ? ` They’ll retain ${Math.round(pct * 100)}% of his salary to make it fit your cap.` : ""}`,
            year: season.year, phase: "season", day, expires, ...(pct ? { retained: { id: p.id, pct, by: seller } } : {}),
          });
        }
      }
    }
  }
  return out;
}

/** Run deadline day's clock forward an hour: that hour's deals, new calls to you, and expired ones gone. At 3 p.m. the deadline passes. */
export function advanceDeadlineHour(season: Season, quiet = false) {
  const gm = useGm.getState();
  const desk = deskFor(gm, season.year);
  if (desk.hour < OPEN_HOUR || desk.hour >= CLOSE_HOUR || (gm.tradeDeadline.passed && gm.tradeDeadline.year === season.year)) return;
  const h = desk.hour;
  const plan = deadlineDayPlan(season.year);
  const dl = deadlineDay(season.year);
  const deals = runDeals(season, dl, h, plan[h - OPEN_HOUR] ?? 0, season.year * 6007 + h * 101).sort((a, b) => a.minute - b.minute);
  const g = useGm.getState();
  // offers: the ones whose hour is up come off the table; new calls come in
  const next = h + 1;
  const kept = g.tradeOffers.filter((o) => o.expires == null || o.expires > next);
  const fresh = next < CLOSE_HOUR ? deskOffers(season, h).filter((o) => !kept.some((k) => k.id === o.id)) : [];
  useGm.setState({ tradeOffers: [...kept, ...fresh].slice(-5) });
  useGm.getState().setDesk({ ...deskFor(useGm.getState(), season.year), hour: next, deals: [...deskFor(useGm.getState(), season.year).deals, ...deals] });
  const big = deals.filter((d) => d.player.ovr >= 76);
  if (big.length && !quiet) useGm.getState().postNews(big.map((d) => newsFor(d, "Deadline day")));
  if (fresh.length) useGm.getState().postMessages(fresh.map((o) => ({ id: `desk-call-${o.id}`, kind: "trade" as const, year: season.year, when: `Deadline day, ${hourLabel(h)}`, read: false,
    title: `${name(o.from)} on the line: offer until ${hourLabel(o.expires ?? CLOSE_HOUR)}`, body: o.reason, links: [{ label: "Deadline desk", view: "deadline" as const }, { label: "Trades", view: "trades" as const }] })));
  if (next >= CLOSE_HOUR) close(season);
}

/** Play out whatever is left of deadline day and close the window. */
export function finishDeadline(season: Season, quiet = false) {
  const gm = useGm.getState();
  if (gm.tradeDeadline.passed && gm.tradeDeadline.year === season.year) return;
  let desk = deskFor(gm, season.year);
  if (desk.hour < OPEN_HOUR) { desk = { ...desk, hour: OPEN_HOUR, day: deadlineDay(season.year) }; useGm.getState().setDesk(desk); }
  for (let i = 0; i < 8 && deskFor(useGm.getState(), season.year).hour < CLOSE_HOUR; i++) advanceDeadlineHour(season, quiet);
  // simmed through: just the day's three biggest deals make their own stories (the column covers the rest)
  if (quiet) useGm.getState().postNews(deskFor(useGm.getState(), season.year).deals.filter((d) => d.hour > 0).sort((a, b) => b.player.ovr - a.player.ovr).slice(0, 3).map((d) => newsFor(d, "Deadline day")));
  if (!(useGm.getState().tradeDeadline.passed && useGm.getState().tradeDeadline.year === season.year)) close(season);
}

function close(season: Season) {
  const gm = useGm.getState();
  const desk = deskFor(gm, season.year);
  const report: DeadlineDeal[] = desk.deals.map((d) => ({ playerId: d.player.id, playerName: d.player.name, pos: d.player.pos, overall: d.player.ovr, fromTeam: d.seller, toTeam: d.buyer,
    pickLabel: d.picks[0]?.label ?? (d.back[0] ? d.back[0].name : "future considerations"), pickId: d.picks[0]?.id ?? null }));
  const dayDeals = desk.deals.filter((d) => d.hour > 0);
  const players = new Set(dayDeals.flatMap((d) => [d.player.id, ...d.back.filter((b) => b.kind === "player").map((b) => b.id)])).size;
  const grades = gradeDeadline(desk.deals);
  useGm.getState().postNews([{ id: `n-deadline-${season.year}`, year: season.year, when: "Deadline day", cat: "column", weight: 4, teams: [...new Set(dayDeals.flatMap((d) => [d.buyer, d.seller]))],
    title: `Deadline day: ${dayDeals.length} trades, ${players} players on the move`,
    body: `${dayDeals.length ? `The biggest: ${dayDeals.slice().sort((a, b) => b.player.ovr - a.player.ovr).slice(0, 3).map((d) => `${d.player.name} to the ${full(d.buyer)}`).join("; ")}.` : "A quiet day."} ${grades.winners.length ? `Winners: ${grades.winners.map((w) => full(w)).join(", ")}.` : ""} ${desk.deals.filter((d) => d.retained).length ? `${desk.deals.filter((d) => d.retained).length} deals had salary retained.` : ""}`.trim() }]);
  useGm.getState().setDesk({ ...desk, hour: CLOSE_HOUR });
  useGm.getState().closeDeadline(report);
  const you = gm.teamTri;
  const yourMoves = desk.deals.filter((d) => d.buyer === you || d.seller === you);
  useGm.getState().postMessages([{ id: `deadline-${season.year}`, kind: "league", year: season.year, when: "Trade deadline", read: false, title: "The trade deadline has passed",
    body: `${dayDeals.length} trade${dayDeals.length === 1 ? "" : "s"} on deadline day, ${desk.deals.length} in all over the last three weeks. ${dayDeals.slice().sort((a, b) => b.player.ovr - a.player.ovr).slice(0, 3).map((d) => dealLine(d, full)).join(" ")}${yourMoves.length ? ` Your club: ${yourMoves.map((d) => dealLine(d, full)).join(" ")}` : ""} ${grades.winners.length ? `The day’s winners, by the beat writers' reckoning: ${grades.winners.map(full).join(", ")}.` : ""} Your trade window is closed until the offseason.`.replace(/\s+/g, " ").trim(),
    links: [{ label: "Deadline desk", view: "deadline" }] }]);
}

/** Deadline winners and losers: buyers who added the most, sellers who got the best returns. */
export function gradeDeadline(deals: DeskDeal[]): { winners: string[]; losers: string[]; score: Record<string, number> } {
  const score: Record<string, number> = {};
  for (const d of deals) {
    score[d.buyer] = (score[d.buyer] ?? 0) + (d.player.ovr - 70) * 0.8 - d.value.got * 0.3;
    score[d.seller] = (score[d.seller] ?? 0) + d.value.got * 0.6 - d.value.sent * 0.3;
  }
  const ranked = Object.entries(score).sort((a, b) => b[1] - a[1]);
  return { winners: ranked.slice(0, 3).filter(([, v]) => v > 0).map(([t]) => t), losers: ranked.slice(-2).filter(([, v]) => v < 0).map(([t]) => t), score };
}

export { hourLabel, OPEN_HOUR, CLOSE_HOUR, DESK_WINDOW };
