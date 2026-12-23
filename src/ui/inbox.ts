/**
 * The inbox's postman. Messages come from two places:
 *  - a watcher on the GM store, which notices changes like a new trade offer,
 *    the owner's goals, the draft or free agency opening, or a new season;
 *  - a before/after diff around every sim (seasonSession.simWith), which
 *    catches injuries, players returning, milestones, streaks, playoff series
 *    and players asking out.
 * Every message id is tied to its event, so posting is idempotent.
 */
import { count } from "../engine/words.ts";
import type { Season } from "../engine/season/season.ts";
import { activeInjuries, currentDay } from "../engine/season/season.ts";
import { conferenceField, rank } from "../engine/season/standings.ts";
import { formatCap } from "../engine/contracts.ts";
import { useGm, staffFor, captaincyFor } from "./store.ts";
import { ROLES, ROLE_LABEL } from "../engine/coaches.ts";
import { splitRoster } from "../engine/minors.ts";
import { allPlayers, teamByTri } from "./league.ts";
import { seasonLabel } from "./kit.tsx";
import { rangeLabel, LTIR_DAYS } from "../engine/medical.ts";
import type { InboxMessage } from "./inboxTypes.ts";
import { outFor } from "./medicalOffice.ts";
import { peekSeason } from "./season/seasonSession.ts";
import { keptText } from "./pickOutlook.ts";

type Gm = ReturnType<typeof useGm.getState>;
type Draft = Omit<InboxMessage, "read">;

const short = (tri: string) => teamByTri(tri)?.short ?? tri;
const full = (tri: string) => teamByTri(tri)?.name ?? tri;
const poolOf = (s: Gm) => allPlayers({ rosters: s.rosters, playerMods: s.playerMods, prospects: s.prospects, contracts: s.contracts, retired: s.retired, ltir: s.ltir });
const post = (msgs: Draft[]) => { if (msgs.length) useGm.getState().postMessages(msgs.map((m) => ({ ...m, read: false }))); };
const list = (xs: string[]) => xs.length <= 1 ? xs.join("") : `${xs.slice(0, -1).join(", ")} and ${xs[xs.length - 1]}`;

/** "Day 34" in season, otherwise the phase. */
function when(s: Gm, season?: Season | null): string {
  if (s.draft || s.fa) return "Offseason";
  if (!season) return "Preseason";
  if (season.phase === "playoffs") return "Playoffs";
  if (season.phase === "complete") return "Season over";
  return season.nextGame === 0 ? "Preseason" : `Day ${currentDay(season)}`;
}

// ---------------------------------------------------------------- store watcher

function storeEvents(s: Gm, prev: Gm): Draft[] {
  const you = s.teamTri;
  if (!you) return [];
  const out: Draft[] = [];
  const at = when(s, null);
  const y = s.seasonYear;

  if (you !== prev.teamTri && prev.teamTri !== undefined) {
    out.push({ id: `job-${you}-${y}`, kind: "owner", year: y, when: at, title: `Welcome to the ${full(you)}`,
      body: `You’re the new general manager of the ${full(you)}. The owner will set goals for the season, so check in with them before the first game.`,
      links: [{ label: "Meet the owner", view: "owner" }, { label: "See the roster", view: "team" }] });
  }

  // trade offers that just arrived
  if (s.tradeOffers !== prev.tradeOffers) {
    const had = new Set(prev.tradeOffers.map((o) => o.id));
    const fresh = s.tradeOffers.filter((o) => !had.has(o.id));
    if (fresh.length) {
      const byId = new Map(poolOf(s).map((p) => [p.id, p]));
      for (const o of fresh) {
        const want = o.youSend.map((id) => byId.get(id)?.name ?? "a player");
        const give = o.youReceive.map((id) => byId.get(id)?.name ?? "a player");
        const hurt = [...o.youReceive, ...o.youSend].flatMap((id) => { const out = outFor(peekSeason(), id); return out ? [`${byId.get(id)?.name} is ${out}.`] : []; }).map((x) => ` ${x}`).join("");
        const picksIn = o.recvPicks.length ? `${give.length ? " plus " : ""}${o.recvPicks.length} draft pick${o.recvPicks.length === 1 ? "" : "s"}` : "";
        const picksOut = o.sendPicks.length ? `${want.length ? " and " : ""}${o.sendPicks.length} of your picks` : "";
        out.push({ id: `offer-${o.id}`, kind: "trade", year: y, when: o.phase === "offseason" ? "Offseason" : `Day ${o.day}`,
          title: o.kind === "cap" ? `${short(o.from)} offer ${give[0]} for your cap room` : o.kind === "sell" ? `${short(o.from)} shopping ${give[0]}` : o.kind === "goalie" ? `${short(o.from)} want your goalie, ${want[0]}` : `${short(o.from)} offer for ${want[0] ?? "your pick"}`,
          body: want.length || o.sendPicks.length ? `The ${full(o.from)} want ${list(want)}${picksOut}, and would send ${list(give)}${picksIn}. ${o.reason}${hurt}` : `The ${full(o.from)} would send ${list(give)}${picksIn}. ${o.reason}${hurt}`,
          links: [{ label: "Review the offer", view: "trades" }, { label: `${short(o.from)} club page`, club: o.from }] });
      }
    }
  }

  // the trade deadline's report comes from the deadline desk (deskOffice.ts)

  // the owner
  const g = s.owner.goals;
  if (g && g !== prev.owner.goals && g.team === you && (prev.owner.goals?.year !== g.year || prev.owner.goals?.team !== g.team)) {
    out.push({ id: `goals-${g.team}-${g.year}`, kind: "owner", year: g.year, when: "Preseason", title: `The owner’s goals for ${seasonLabel(g.year)}`,
      body: `The owner expects: ${g.goals.map((x) => x.text.charAt(0).toLowerCase() + x.text.slice(1)).join("; ")}. Your trust stands at ${s.owner.trust} out of 100.`,
      links: [{ label: "See the goals", view: "owner" }] });
  }
  if (s.owner.reviews.length > prev.owner.reviews.length) {
    const r = s.owner.reviews[s.owner.reviews.length - 1];
    const met = r.outcomes.filter((o) => o.met).length;
    out.push({ id: `review-${r.team}-${r.year}`, kind: "owner", year: r.year, when: "Season over",
      tone: r.trustAfter >= r.trustBefore ? "good" : r.trustAfter < 40 ? "bad" : "warn",
      title: `Season review: ${met} of ${r.outcomes.length} goals met`,
      body: `${r.verdict} Trust went from ${r.trustBefore} to ${r.trustAfter}. ${r.outcomes.map((o) => `${o.met ? "Met" : "Missed"}: ${o.text} (${o.detail}).`).join(" ")}`,
      links: [{ label: "Read the review", view: "owner" }] });
  }

  // the offseason calendar
  if (s.draft && !prev.draft) {
    const lot = s.draft.lottery;
    const slot = lot ? lot.field.indexOf(you) : -1;
    const first = s.draft.order.indexOf(you);
    if (lot && !s.draft.lotteryRevealed) {
      out.push({ id: `lottery-${s.draft.year}`, kind: "season", year: y, when: "Offseason", title: "It’s draft lottery night",
        body: slot >= 0
          ? `The 16 teams that missed the playoffs are drawn for the top two picks. You go in with the ${slot ? `${ordinal(slot + 1)}-` : ""}worst record and a ${lot.odds[slot]}% chance at first overall.`
          : `The 16 teams that missed the playoffs are drawn for the top two picks. You made the playoffs, so you’re not in it${first >= lot.field.length ? `: your first pick is ${ordinal(first + 1)} overall` : ""}.`,
        links: [{ label: "Watch the lottery", view: "draft" }] });
    } else {
      out.push({ id: `draft-${s.draft.year}`, kind: "season", year: y, when: "Offseason", title: `The ${s.draft.year} draft is open`,
        body: first >= 0 ? `Your first pick is number ${first + 1} overall. Your scouting reports decide how your board ranks the prospects.` : "You don’t have a pick in the first rounds this year, but you can still trade for one.",
        links: [{ label: "Go to the draft", view: "draft" }] });
    }
    // players of yours who retired at season's end
    const gone = new Set(prev.retired);
    const before = new Map(poolOf(prev).filter((p) => p.team === you).map((p) => [p.id, p]));
    const retirees = s.retired.filter((id) => !gone.has(id) && before.has(id)).map((id) => before.get(id)!);
    if (retirees.length) {
      out.push({ id: `retire-${y}`, kind: "player", year: y, when: "Offseason", title: `${retirees.length === 1 ? retirees[0].name : `${retirees.length} of your players`} retired`,
        body: `${list(retirees.map((p) => `${p.name} (${p.pos}, age ${p.age})`))} ${retirees.length === 1 ? "has" : "have"} hung up the skates.`,
        links: retirees.length === 1 ? [{ label: "Player profile", playerId: retirees[0].id }] : undefined });
    }
  }
  // lottery results, once you've watched them
  if (s.draft?.lottery && s.draft.lotteryRevealed && prev.draft && !prev.draft.lotteryRevealed) {
    const lot = s.draft.lottery;
    const slot = lot.field.indexOf(you), pick = lot.order.indexOf(you);
    const first = s.draft.order.indexOf(you);
    const jumps = lot.draws.map((d) => `the ${short(d.winner)} won the ${ordinal(d.pick)} draw from ${ordinal(d.fromSlot)}${d.jumpCapped ? " (capped at a 10-spot jump)" : ""}`);
    out.push({ id: `lottery-result-${s.draft.year}`, kind: "season", year: y, when: "Offseason", tone: slot >= 0 ? (pick < slot ? "good" : pick > slot ? "warn" : undefined) : undefined,
      title: `${short(lot.order[0])} win the draft lottery`,
      body: `In the lottery, ${list(jumps)}. ${slot >= 0 ? (pick < slot ? `You moved up from ${ordinal(slot + 1)} to ${ordinal(pick + 1)}.` : pick > slot ? `You dropped from ${ordinal(slot + 1)} to ${ordinal(pick + 1)}.` : `You stay at ${ordinal(pick + 1)}.`) : ""}${first >= 0 ? ` Your first pick is ${ordinal(first + 1)} overall.` : " You don’t have a first-round pick."}${(s.draft.kept ?? []).map((k) => ` ${keptText(k)}`).join("")}`,
      links: [{ label: "Go to the draft", view: "draft" }] });
  }

  if (s.fa && !prev.fa) {
    const n = s.fa.yourExpiring.length;
    out.push({ id: `fa-${s.fa.year}`, kind: "season", year: y, when: "Offseason", title: "Free agency is open",
      body: n ? `${n} of your players' contracts have run out. Re-sign the ones you want to keep before other clubs do, or let them walk.` : "None of your contracts ran out this summer. The market is open if you have cap room.",
      tone: n ? "warn" : undefined,
      links: [{ label: "Go to free agency", view: "freeagency" }] });
  }
  if (y > prev.seasonYear) {
    const players = poolOf(s);
    const rec = s.capReport && s.capReport.year === y ? ` To get under the cap, AI teams released ${s.capReport.released} contract${s.capReport.released === 1 ? "" : "s"}.` : "";
    out.push({ id: `season-${y}`, kind: "season", year: y, when: "Preseason", title: `Training camp opens for ${seasonLabel(y)}`,
      body: `A new season begins. You have ${players.filter((p) => p.team === you).length} players under contract.${rec} Set your lines and make sure you’re under the cap before opening night.`,
      links: [{ label: "Roster & Lines", view: "team" }, { label: "Standings", view: "season" }] });
  }

  // coaches whose contracts ran out at the start of the season
  if (y > prev.seasonYear && prev.teamTri === you) {
    const was = staffFor(prev, you), now = staffFor(s, you);
    for (const r of ROLES) {
      const c = was[r];
      if (!c || now[r]) continue;
      out.push({ id: `coach-expired-${y}-${r}`, kind: "season", year: y, when: "Preseason", tone: "warn", title: `Your ${ROLE_LABEL[r].toLowerCase()} has left`,
        body: `${c.name}'s contract ran out and he has moved on. The job is vacant until you hire someone, and an empty chair hurts more than an average coach.`,
        links: [{ label: "Hire a coach", view: "staff" }] });
    }
  }

  // your captain leaves (traded, claimed or let go)
  if (s.rosters !== prev.rosters && prev.teamTri === you) {
    const before = poolOf(prev).filter((p) => p.team === you);
    const c = captaincyFor(prev, you, before).captain;
    const now = c != null ? poolOf(s).find((p) => p.id === c) : undefined;
    if (now && now.team !== you) {
      out.push({ id: `captain-gone-${y}-${c}`, kind: "player", year: y, when: at, tone: "warn", title: `Your captain is gone`,
        body: `${now.name} wore the C, and he’s no longer with the club${now.team && now.team !== "FA" ? ` (now with the ${short(now.team)})` : ""}. ${s.captaincy
          ? "Until you name a new captain the room is without one, which costs morale."
          : (() => { const next = captaincyFor(s, you, poolOf(s).filter((p) => p.team === you)).captain; const n = next != null ? poolOf(s).find((p) => p.id === next)?.name : null; return n ? `The C passes to ${n} for now. You can name your own captain on Lines & Tactics.` : "Name a new captain on Lines & Tactics."; })()}`,
        links: [{ label: "Name a captain", view: "team" }] });
    }
  }

  // the waiver wire: players worth a look, and how claims involving you went
  if (s.waivers !== prev.waivers) {
    const had = new Set(prev.waivers.map((w) => w.playerId));
    const fresh = s.waivers.filter((w) => !had.has(w.playerId) && w.from !== you);
    if (fresh.length) {
      const players = poolOf(s);
      const byId = new Map(players.map((p) => [p.id, p]));
      const grp = (pos: string) => (pos === "G" ? "G" : pos === "D" ? "D" : "F");
      const myNhl = splitRoster(players.filter((p) => p.team === you), s.assignments).nhl;
      for (const w of fresh) {
        const p = byId.get(w.playerId);
        if (!p) continue;
        const worst = myNhl.filter((x) => grp(x.pos) === grp(p.pos)).sort((a, b) => a.overall - b.overall)[0];
        const upgrade = worst ? p.overall - worst.overall : 0;
        if (upgrade < 2 && p.overall < 72) continue; // not worth your time
        out.push({ id: `wv-${w.year}-${w.placed}-${p.id}`, kind: "trade", year: w.year, when: `Day ${w.placed}`, title: `${p.name} is on waivers`,
          body: `The ${full(w.from)} have put ${p.name} (${p.pos}, ${p.overall} overall, age ${p.age}${p.contract ? `, ${formatCap(p.contract.capHit)} for ${p.contract.yearsRemaining} more year${p.contract.yearsRemaining === 1 ? "" : "s"}` : ""}) on waivers.${upgrade > 0 && worst ? ` He’d be an upgrade on ${worst.name} (${worst.overall}).` : ""} Claims close in ${w.resolves - w.placed} days, and the lowest team in the standings that claims him gets him.`,
          links: [{ label: "Go to the waiver wire", view: "trades" }, { label: "Player profile", playerId: p.id }] });
      }
    }
  }
  if (s.waiverLog.length && s.waiverLog !== prev.waiverLog) {
    const seen = new Set(prev.waiverLog.map((r) => `${r.playerId}-${r.year}-${r.day}`));
    for (const r of s.waiverLog) {
      if (seen.has(`${r.playerId}-${r.year}-${r.day}`)) continue;
      const id = `wvr-${r.year}-${r.day}-${r.playerId}`;
      if (r.from === you) {
        out.push({ id, kind: "player", year: r.year, when: `Day ${r.day}`, tone: r.to ? "warn" : undefined,
          title: r.to ? `${r.name} claimed by the ${short(r.to)}` : `${r.name} cleared waivers`,
          body: r.to ? `The ${full(r.to)} claimed ${r.name} off waivers. His contract goes with him.` : `Nobody claimed ${r.name}, so he’s gone to the minors. He can be called up and sent down freely for the rest of the season.`,
          links: [{ label: "Roster & Lines", view: "team" }] });
      } else if (r.userClaimed) {
        out.push({ id, kind: "trade", year: r.year, when: `Day ${r.day}`, tone: r.to === you ? "good" : "warn",
          title: r.to === you ? `You claimed ${r.name}` : `Your claim on ${r.name} failed`,
          body: r.to === you ? `${r.name} is yours, off waivers from the ${full(r.from)}. He joins your NHL roster.` : r.to ? `The ${full(r.to)} also claimed ${r.name} and were lower in the standings, so they got him.` : `${r.name} cleared waivers, but your claim couldn’t go through (check your cap room and contract count).`,
          links: r.to === you ? [{ label: "Roster & Lines", view: "team" }, { label: "Player profile", playerId: r.playerId }] : [{ label: "Waiver wire", view: "trades" }] });
      }
    }
  }

  // notable trades between AI clubs
  if (s.transactions.length > prev.transactions.length) {
    const byId = new Map(poolOf(s).map((p) => [p.id, p]));
    for (const t of s.transactions.slice(prev.transactions.length)) {
      const best = Math.max(...t.players.map((id) => byId.get(id)?.overall ?? 0));
      if (best < 78) continue; // only the big ones make the news
      out.push({ id: `tx-${t.year}-${t.phase}-${t.day}-${t.players.join("-")}`, kind: "league", year: t.year, when: t.phase === "offseason" ? "Offseason" : `Day ${t.day}`,
        title: `Trade: ${short(t.teams[0])} and ${short(t.teams[1])}`, body: t.text,
        links: [{ label: short(t.teams[0]), club: t.teams[0] }, { label: short(t.teams[1]), club: t.teams[1] }] });
    }
  }

  // awards night: the big winners, and every honour for your club
  if (s.history !== prev.history) {
    for (const h of s.history) {
      if (prev.history.some((x) => x.year === h.year)) continue;
      const a = h.awards;
      const big = ([["Hart", a.hart], ["Vezina", a.vezina], ["Norris", a.norris], ["Calder", a.calder]] as const)
        .filter(([, w]) => w).map(([t, w]) => `${t}: ${w!.name} (${short(w!.team)})`);
      const mine: string[] = [];
      const trophies = { hart: "Hart", vezina: "Vezina", norris: "Norris", calder: "Calder", selke: "Selke", ladyByng: "Lady Byng", artRoss: "Art Ross", rocket: "Rocket Richard" } as const;
      for (const [k, label] of Object.entries(trophies)) {
        const lines = a.ballots?.[k as keyof typeof trophies] ?? [];
        lines.slice(0, 3).forEach((l, i) => { if (l.team === you && l.id >= 0) mine.push(i === 0 ? `${l.name} won the ${label}` : k === "artRoss" || k === "rocket" ? "" : `${l.name} was a ${label} finalist`); });
      }
      if (a.jackAdams?.team === you) mine.push(`${a.jackAdams.name} won the Jack Adams`);
      if (a.gmOfYear?.team === you) mine.push("you were named GM of the Year");
      for (const st of a.allStars?.first ?? []) if (st.team === you) mine.push(`${st.name} made the first All-Star team`);
      for (const st of a.allStars?.second ?? []) if (st.team === you) mine.push(`${st.name} made the second All-Star team`);
      for (const st of a.allStars?.rookies ?? []) if (st.team === you) mine.push(`${st.name} made the All-Rookie team`);
      const ours = mine.filter(Boolean);
      out.push({ id: `awards-${h.year}`, kind: "season", year: h.year, when: "Awards night", tone: ours.length ? "good" : undefined,
        title: `${seasonLabel(h.year)} awards night`,
        body: `${big.join(". ")}.${ours.length ? ` For the ${short(you)}: ${list(ours)}.` : ` No honours for the ${short(you)} this year.`}`,
        links: [{ label: "See the awards", view: "season" }] });
    }
  }
  return out;
}

let started = false;
/** Start watching the store for events. Call once at startup. */
export function startInbox() {
  if (started) return;
  started = true;
  // an existing save opens with the owner's current goals in an empty inbox
  const s0 = useGm.getState();
  if (s0.inbox.length === 0 && s0.teamTri && s0.owner.goals) post(storeEvents(s0, { ...s0, owner: { ...s0.owner, goals: null } }));
  useGm.subscribe((s, prev) => {
    if (s.inbox !== prev.inbox) return; // our own writes (or a reset)
    post(storeEvents(s, prev));
  });
}

// ---------------------------------------------------------------- sim diff

export interface SimSnapshot {
  phase: Season["phase"];
  injured: Set<number>;
  stats: Map<number, { g: number; p: number; so: number; w: number }>;
  streak: number;
  seriesWinners: string[];
  boxes: Set<string>; // your games' box scores so far
  rulings: number; // the Department of Player Safety's rulings so far
  suspended: Set<number>; // your players serving a suspension
}

export function snapshot(season: Season): SimSnapshot | null {
  const you = useGm.getState().teamTri;
  if (!you) return null;
  const mineNow = yourPlayers(useGm.getState(), you);
  const stats = new Map<number, { g: number; p: number; so: number; w: number }>();
  for (const st of Object.values(season.playerStats)) if (st.team === you) stats.set(st.id, { g: st.g, p: st.p, so: st.shutouts, w: st.gWins });
  return {
    phase: season.phase,
    injured: new Set(activeInjuries(season).filter((i) => mineNow.has(i.playerId)).map((i) => i.playerId)),
    stats,
    streak: season.records[you]?.streak ?? 0,
    seriesWinners: seriesOf(season, you).map((x) => x.winner ?? ""),
    boxes: new Set(Object.keys(season.boxes)),
    rulings: season.suspensions?.length ?? 0,
    suspended: new Set((season.suspensions ?? []).filter((s) => s.left > 0 && s.team === you).map((s) => s.playerId)),
  };
}

function seriesOf(season: Season, you: string) {
  return (season.playoffs?.rounds ?? []).map((r) => r.find((x) => x.high === you || x.low === you)).filter((x): x is NonNullable<typeof x> => !!x);
}

const MIN_INJURY_DAYS = 7;
const GOALS = [20, 30, 40, 50, 60, 70];
const POINTS = [50, 75, 100, 125, 150];
const WINS = [20, 30, 40];

/** Who's on your club right now (an injury keeps the club he was hurt with, so a player traded since doesn't count). */
function yourPlayers(gm: ReturnType<typeof useGm.getState>, you: string | null): Set<number> {
  if (!you) return new Set();
  return new Set(allPlayers({ rosters: gm.rosters, playerMods: gm.playerMods, prospects: gm.prospects, contracts: gm.contracts, retired: gm.retired, ltir: gm.ltir }).filter((p) => p.team === you).map((p) => p.id));
}

export function afterSim(before: SimSnapshot | null, season: Season) {
  const gm = useGm.getState();
  const you = gm.teamTri;
  if (!before || !you) return;
  const mine = yourPlayers(gm, you);
  const y = season.year;
  // a sim that ran past the end of the regular season can't date what happened in it precisely
  const at = before.phase === "regular" && season.phase !== "regular" ? "Late regular season" : when(gm, season);
  const out: Draft[] = [];

  // injuries and returns
  const now = activeInjuries(season).filter((i) => mine.has(i.playerId));
  for (const i of now) {
    if (before.injured.has(i.playerId)) continue;
    const days = i.returnDay - i.day;
    if (days < MIN_INJURY_DAYS) continue; // day-to-day knocks aren't worth a message
    out.push({ id: `inj-${y}-${i.playerId}-${i.day}`, kind: "injury", year: y, when: `Day ${i.day}`, tone: days >= 20 ? "bad" : "warn",
      title: `${i.name} injured`, body: `${i.name} (${i.pos}) has ${/^[aeiou]/i.test(i.type) ? "an" : "a"} ${i.type}${i.aggravated ? ", aggravated playing hurt" : ""}. The trainer’s estimate: ${i.est ? rangeLabel(i.est).toLowerCase() : `about ${days} days`}.${(i.est?.[1] ?? days) >= LTIR_DAYS ? " He may qualify for long-term injured reserve and its cap relief." : ""} The coach will adjust the lines, or you can set them yourself.`,
      links: [{ label: "Medical room", view: "medical" }, { label: "Adjust the lines", view: "team" }, { label: "Player profile", playerId: i.playerId }] });
  }
  const stillOut = new Set(now.map((i) => i.playerId));
  for (const id of before.injured) {
    if (stillOut.has(id) || !mine.has(id)) continue; // traded away since: his return isn't your news
    const inj = season.injuries[id];
    if (!inj || inj.returnDay - inj.day < MIN_INJURY_DAYS) continue;
    out.push({ id: `fit-${y}-${id}-${inj.day}`, kind: "injury", year: y, when: at, tone: "good", title: `${inj.name} is back`,
      body: `${inj.name} has recovered from his ${inj.type} injury and is available again.`, links: [{ label: "Adjust the lines", view: "team" }] });
  }

  // the Department of Player Safety: your players suspended or fined, and back
  for (const r of (season.suspensions ?? []).slice(before.rulings ?? 0)) {
    if (r.team !== you) continue;
    const id = `dops-${y}-${r.playerId}-${r.day}-${r.infraction}`;
    if (r.auto) out.push({ id, kind: "player", year: y, when: `Day ${r.day}`, tone: "warn", title: `${r.name} suspended one game`,
      body: `${r.name} picked up an instigator penalty in the last five minutes of a game, which brings an automatic one-game suspension (and a fine for the coach). The coach will dress someone else in his spot.`, links: [{ label: "Adjust the lines", view: "team" }, { label: "Player profile", playerId: r.playerId }] });
    else if (r.games) out.push({ id, kind: "player", year: y, when: `Day ${r.day}`, tone: "bad", title: `${r.name} suspended ${r.games} game${r.games === 1 ? "" : "s"}`,
      body: `The Department of Player Safety has suspended ${r.name} for ${r.games} game${r.games === 1 ? "" : "s"} for ${r.infraction.toLowerCase()}${r.repeat ? ". He’s a repeat offender under the CBA, which made it longer and costs him more of his salary" : ""}. He sits his club’s next ${r.games === 1 ? "game" : `${r.games} games`}, playoffs included; the coach will dress someone in his spot.`,
      links: [{ label: "Adjust the lines", view: "team" }, { label: "Player profile", playerId: r.playerId }] });
    else out.push({ id, kind: "player", year: y, when: `Day ${r.day}`, tone: "warn", title: `${r.name} fined, not suspended`,
      body: `The Department of Player Safety looked at ${r.name}'s ${r.infraction.toLowerCase()} major and fined him $5,000, the most the CBA allows, rather than suspending him.`, links: [{ label: "Player profile", playerId: r.playerId }] });
  }
  for (const pid of before.suspended ?? []) {
    if ((season.suspensions ?? []).some((s) => s.playerId === pid && s.left > 0)) continue;
    const r = (season.suspensions ?? []).filter((s) => s.playerId === pid).pop();
    if (r) out.push({ id: `dops-back-${y}-${pid}-${r.day}`, kind: "player", year: y, when: at, tone: "good", title: `${r.name} has served his suspension`,
      body: `${r.name} is eligible to play again.`, links: [{ label: "Adjust the lines", view: "team" }] });
  }

  // milestones (regular season)
  for (const st of Object.values(season.playerStats)) {
    if (st.team !== you) continue;
    const b = before.stats.get(st.id) ?? { g: 0, p: 0, so: 0, w: 0 };
    const crossed = (marks: number[], was: number, is: number) => marks.filter((m) => was < m && is >= m).pop();
    const g = crossed(GOALS, b.g, st.g), p = crossed(POINTS, b.p, st.p), w = crossed(WINS, b.w, st.gWins);
    const ms = (key: string, title: string, body: string) => out.push({ id: `ms-${y}-${st.id}-${key}`, kind: "milestone", year: y, when: at, club: you, tone: "good", title, body, links: [{ label: "Player profile", playerId: st.id }] });
    if (g) ms(`g${g}`, `${st.name} hits ${g} goals`, `${st.name} has ${count(st.g, "goal")} and ${count(st.p, "point")} in ${count(st.gp, "game")} this season.`);
    if (p) ms(`p${p}`, `${st.name} reaches ${p} points`, `${st.name} has ${count(st.p, "point")} (${count(st.g, "goal")}, ${count(st.a, "assist")}) in ${count(st.gp, "game")}.`);
    if (w) ms(`w${w}`, `${st.name} wins his ${w}th game`, `${st.name} is ${st.gWins}-${st.gLosses}-${st.gOtl} with ${st.shutouts} shutout${st.shutouts === 1 ? "" : "s"} this season.`);
  }

  // streaks
  const rec = season.records[you];
  if (rec && season.phase === "regular") {
    const crossedW = [5, 8, 10].filter((n) => rec.streak >= n && before.streak < n).pop();
    const crossedL = [5, 8, 10].filter((n) => rec.streak <= -n && before.streak > -n).pop();
    if (crossedW) out.push({ id: `streak-${y}-${rec.gp}-w${crossedW}`, kind: "season", year: y, when: at, tone: "good", title: `${rec.streak} straight wins`, body: `The team has won ${rec.streak} in a row and sits at ${rec.w}-${rec.l}-${rec.otl}.`, links: [{ label: "Standings", view: "season" }] });
    if (crossedL) out.push({ id: `streak-${y}-${rec.gp}-l${crossedL}`, kind: "season", year: y, when: at, tone: "bad", title: `${-rec.streak} straight losses`, body: `The team has lost ${-rec.streak} in a row and sits at ${rec.w}-${rec.l}-${rec.otl}. The owner is watching.`, links: [{ label: "Standings", view: "season" }, { label: "Tactics and lines", view: "team" }] });
  }

  // end of the regular season
  if (before.phase === "regular" && season.phase !== "regular") {
    const team = teamByTri(you);
    const confTeams = season.teams.filter((t) => t.conference === team?.conference).map((t) => t.tri);
    const place = rank(confTeams, season.records).indexOf(you) + 1;
    const inField = team ? conferenceField(season.teams, season.records, team.conference).some((m) => m.high === you || m.low === you) : false;
    out.push({ id: `regend-${y}`, kind: "season", year: y, when: "Regular season over", tone: inField ? "good" : "bad",
      title: inField ? "You’re in the playoffs" : "You missed the playoffs",
      body: `The ${short(you)} finished ${rec.w}-${rec.l}-${rec.otl} with ${rec.pts} points, ${ordinal(place)} in the ${team?.conference} Conference.${inField ? "" : " The draft and the offseason are next."}`,
      links: [{ label: inField ? "See the bracket" : "Standings", view: "season" }] });
  }

  // playoff series
  seriesOf(season, you).forEach((sr, r) => {
    if (!sr.winner || before.seriesWinners[r]) return;
    const opp = sr.high === you ? sr.low : sr.high;
    const yw = sr.high === you ? sr.highWins : sr.lowWins, ow = sr.high === you ? sr.lowWins : sr.highWins;
    const round = season.playoffs!.roundNames[r];
    const won = sr.winner === you;
    const cup = won && season.playoffs!.champion === you;
    out.push({ id: `series-${y}-${r}`, kind: "season", year: y, when: "Playoffs", tone: won ? "good" : "bad",
      title: cup ? "Stanley Cup champions!" : won ? `You beat the ${short(opp)} in the ${round}` : `Eliminated by the ${short(opp)}`,
      body: cup ? `The ${short(you)} beat the ${short(opp)} ${yw}-${ow} to win the Stanley Cup.` : won ? `A ${yw}-${ow} series win over the ${full(opp)}. On to the next round.` : `The ${full(opp)} won the ${round} series ${ow}-${yw}. Your season is over.`,
      links: [{ label: "See the bracket", view: "season" }] });
  });

  // players asking out: the locker room handles it now (roomOffice), with an agent's call, a deadline and promises

  post(out);
}

const ordinal = (n: number) => `${n}${n % 100 >= 11 && n % 100 <= 13 ? "th" : ["th", "st", "nd", "rd"][n % 10] ?? "th"}`;
