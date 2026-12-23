/**
 * Your assistant GM: what to look at next, from your club as it stands and the time of year. Each piece of
 * advice is worked out fresh from the game (nothing is stored but what you've waved off), so it goes away by
 * itself once it's dealt with. Advice only: it never holds up a sim. What does (a press conference, a trade
 * offer, the salary floor before opening night) is in tasks.ts and isn't repeated here. It uses only what you
 * can see: your own players' ratings, results, and what other pages already show.
 */
import { count } from "../engine/words.ts";
import { useGm, capUsedFor, currentCap, staffFor, type GmState } from "./store.ts";
import { allPlayers, teamByTri, LEAGUE } from "./league.ts";
import type { TeamTab, View } from "./nav.ts";
import type { LeaguePlayer } from "../engine/roster.ts";
import { autoLineupFor } from "../engine/roster.ts";
import type { Season } from "../engine/season/season.ts";
import { currentDay, injuredSet } from "../engine/season/season.ts";
import { conferenceField, rank } from "../engine/season/standings.ts";
import { fmtDay, MONTHS } from "../engine/season/calendar.ts";
import { DESK_WINDOW, GROUP_WORDS } from "../engine/season/deadlineDesk.ts";
import { splitRoster, onLtir } from "../engine/minors.ts";
import { formatCap } from "../engine/contracts.ts";
import { goalStatus } from "../engine/owner.ts";
import { moralePriceMult, type Morale } from "../engine/morale.ts";
import { unitKey } from "../engine/lineChem.ts";
import { xgfPct } from "../engine/advstats.ts";
import { ord } from "../engine/rankings.ts";
import { ROLES, ROLE_LABEL } from "../engine/coaches.ts";
import { canSignNow } from "../engine/pipeline.ts";
import { liveState } from "./ownerOffice.ts";
import { myTeamMorale } from "./season/seasonSession.ts";
import { ltirCheck, ltirOut, activationShortfall, backSoon } from "./medicalOffice.ts";
import { deadlineDay, stancesNow } from "./deskOffice.ts";
import { rfaDeadline } from "./agentOffice.ts";
import { prospectDate } from "./prospectOffice.ts";
import { canSend } from "./scoutingOffice.ts";
import { firstWeekDone, firstWeekOver } from "./Onboarding.tsx";
import { FIRST_WEEK } from "./helpContent.ts";
import { MISSED } from "./offseason.ts";

export interface Advice {
  id: string; // what it's about: waving it off hides this one, not the next of its kind
  kind: string;
  weight: number; // most pressing first
  title: string;
  why: string; // the reason, with the numbers
  view: View; // where to deal with it
  action: string; // the button
  tab?: TeamTab; // which part of Roster & Lines
}

/** How many pieces of advice you get at once, and on Home. */
export const ADVICE_MAX = 7;
export const ADVICE_HOME = 3;
/** Days a piece of advice you've waved off stays away in the season (then it's raised again if it still holds). */
export const QUIET_DAYS = 21;

type Group = "F" | "D" | "G";
const groupOf = (p: { pos: string }): Group => (p.pos === "G" ? "G" : p.pos === "D" ? "D" : "F");
const LINEUP: Record<Group, number> = { F: 12, D: 6, G: 2 }; // who dresses on a night
const MANY: Record<Group, string> = { F: "forwards", D: "defencemen", G: "goalies" };
const ONE: Record<Group, string> = { F: "forward", D: "defenceman", G: "goalie" };
const REGULAR = 72; // an NHL regular's rating (the roster page's third tier)
const list = (xs: string[]) => (xs.length <= 1 ? xs[0] ?? "" : `${xs.slice(0, -1).join(", ")} and ${xs.at(-1)}`);
/** The first few, then how many more. */
const some = (xs: string[], n = 3) => (xs.length <= n ? list(xs) : `${xs.slice(0, n).join(", ")} and ${xs.length - n} more`);
const s = (n: number) => (n === 1 ? "" : "s");
const short = (tri: string) => teamByTri(tri)?.short ?? tri;
const ORDINAL = ["top", "second", "third", "fourth"];

/** The part of the year it is, for you. */
export function stretchOf(gm: GmState, season: Season | null): "regular" | "playoffs" | "complete" | "draft" | "fa" {
  return gm.draft ? "draft" : gm.fa ? "fa" : season && season.year === gm.seasonYear ? season.phase : "regular";
}

/** Everything worth raising right now, most pressing first (waved off or not). */
export function adviceFor(gm: GmState, seasonNow: Season | null): Advice[] {
  const you = gm.teamTri;
  if (!you || gm.owner.fired) return [];
  const out: Advice[] = [];
  const add = (kind: string, about: string | number, weight: number, title: string, why: string, view: View, action: string, tab?: TeamTab) =>
    out.push({ id: `${kind}:${about}`, kind, weight, title, why, view, action, ...(tab ? { tab } : {}) });
  const season = seasonNow && seasonNow.year === gm.seasonYear && !gm.draft && !gm.fa ? seasonNow : null;
  const today = season ? currentDay(season) : 0;
  const players = allPlayers(gm);
  const byId = new Map(players.map((p) => [p.id, p]));
  const roster = players.filter((p) => p.team === you).sort((a, b) => b.overall - a.overall);
  const { nhl, minors } = splitRoster(roster, gm.assignments);
  const cap = currentCap(gm);
  const space = cap - capUsedFor(you, players, gm.assignments, you, gm.deadCap);
  const rec = season?.records[you];
  const gp = rec?.gp ?? 0;
  const regular = !!season && season.phase === "regular";
  const deadline = deadlineDay(gm.seasonYear);
  const canTrade = regular && !(gm.tradeDeadline.passed && gm.tradeDeadline.year === gm.seasonYear);
  const deadlineNear = canTrade && today >= deadline - DESK_WINDOW;
  const holdouts = gm.holdouts ?? {}, demands = gm.demands ?? {};
  // a player this unhappy won't talk about a contract at all, here as on the roster and free agency pages (beta review B-74)
  let moods: Map<number, Morale> | null | undefined;
  const moodOf = (id: number) => (moods === undefined ? (moods = myTeamMorale(seasonNow, players)) : moods)?.get(id);
  const wontTalk = (p: LeaguePlayer) => { const m = moodOf(p.id); return !!m && moralePriceMult(m.score) == null; };

  // ---- the lineup: who can play, and who can't -------------------------------
  const unavailable = new Set<number>(season ? [...injuredSet(season, today), ...ltirOut(season)] : []);
  for (const p of roster) if (onLtir(p) || holdouts[p.id] || p.contract?.unsigned) unavailable.add(p.id);
  if (season && season.phase !== "complete") {
    for (const g of ["F", "D", "G"] as Group[]) {
      const fit = nhl.filter((p) => groupOf(p) === g && !unavailable.has(p.id));
      if (fit.length >= LINEUP[g]) continue;
      const missing = nhl.filter((p) => groupOf(p) === g && unavailable.has(p.id));
      const up = minors.filter((p) => groupOf(p) === g && !unavailable.has(p.id));
      add("cover", g, 96, fit.length ? `Only ${fit.length} healthy ${fit.length === 1 ? ONE[g] : MANY[g]}` : `No healthy ${MANY[g]}`,
        `A full lineup dresses ${LINEUP[g]}.${missing.length ? ` ${some(missing.map((p) => p.name))} can’t play.` : ""} ${up.length ? `${up[0].name} (${up[0].overall}) is the best you could call up.` : `There’s no healthy one in the minors, and you have ${formatCap(Math.max(0, space))} of cap room.`}`,
        up.length ? "team" : "freeagency", up.length ? "Call someone up" : "See free agents");
    }
  }
  const saved = gm.lineups[you];
  if (saved && season && season.phase !== "complete") {
    const on = new Set(nhl.map((p) => p.id));
    const gone = [...new Set([...saved.forwardLines.flat(), ...saved.defensePairs.flat(), saved.starter, saved.backup].filter((id): id is number => id != null && !on.has(id)))];
    if (gone.length) add("lines", [...gone].sort((a, b) => a - b).join("-"), 72, `Your lines name ${gone.length === 1 ? "someone who isn’t" : `${gone.length} players who aren’t`} on the NHL roster`,
      `${some(gone.map((id) => byId.get(id)?.name ?? "A player who’s left"))} ${gone.length === 1 ? "is" : "are"} still in the lineup you set.`, "team", "Fix the lines", "lines");
  }

  // ---- the cap ---------------------------------------------------------------
  if (space < 0 && (regular || gm.fa)) {
    add("cap", "over", 92, `You’re ${formatCap(-space)} over the cap`,
      `Payroll is ${formatCap(cap - space)} against a ${formatCap(cap)} cap${gm.fa ? " for next season, and the season can’t start until it fits" : ""}.`, canTrade || gm.fa ? "trades" : "team", canTrade || gm.fa ? "Move salary" : "See the roster");
  }
  if (regular) {
    for (const [id, spot] of Object.entries(gm.ltir ?? {})) {
      if (spot.team !== you || spot.year !== season!.year || (season!.injuries[+id]?.returnDay ?? 0) > today) continue;
      const over = activationShortfall(+id), p = byId.get(+id);
      if (over > 0 && p) add("ltirBack", id, 84, `${p.name} is healthy but stuck on LTIR`, `Bringing him back would put you ${formatCap(over)} over the cap. He can’t play until it fits.`, canTrade ? "trades" : "team", canTrade ? "Move salary" : "See the roster");
    }
    for (const x of backSoon(season!)) add("ltirBack", x.id, 80, `${x.name} is nearly back from LTIR`, `His cap relief ends when he’s healthy, and you’d be ${formatCap(x.over)} over. Make room before then, or he can’t play.`, canTrade ? "trades" : "team", canTrade ? "Move salary" : "See the roster");
    if (space < 3e6) {
      const best = Object.values(season!.injuries).filter((i) => i.returnDay > today && byId.get(i.playerId)?.team === you && !gm.ltir?.[i.playerId])
        .map((i) => ({ i, c: ltirCheck(season!, i.playerId) })).filter((x) => x.c.ok && x.c.relief >= 1e6).sort((a, b) => b.c.relief - a.c.relief)[0];
      if (best) add("ltir", best.i.playerId, space < 0 ? 94 : 66, `${best.i.name} could go on LTIR`,
        `That frees ${formatCap(best.c.relief)}, and you ${space < 0 ? `are ${formatCap(-space)} over the cap` : `have only ${formatCap(space)} of room`}.${best.c.seasonEnding ? " He’d be out for the playoffs too." : ""}`, "medical", "Medical room");
    }
  }

  // ---- contracts -------------------------------------------------------------
  if (regular) {
    for (const h of Object.values(holdouts)) {
      const p = byId.get(h.id);
      if ((h.kind !== "refuses" && h.kind !== "suspended") || p?.team !== you) continue;
      add("holdout", h.id, 90, `${h.name} won’t play for you`, `He’s ${p.overall} overall, and he’s sat out since ${fmtDay(gm.seasonYear, h.since)}. ${h.approved.length < 31 ? `He’ll accept a trade to the ${list(h.approved.map(short)).replace(/ and ([^,]+)$/, " or $1")}` : "He’ll go to any club"}${h.meetings < 3 ? ", or you can try to make peace" : ", and his agent has stopped taking your calls"}.`, "team", "See the standoff");
    }
    const by = rfaDeadline(gm.seasonYear);
    for (const h of Object.values(holdouts)) {
      if (h.kind !== "rfa" || h.year !== gm.seasonYear || byId.get(h.id)?.team !== you || today > by) continue;
      add("rfa", h.id, 86, `${h.name} still isn’t signed`, `He has to sign by ${fmtDay(gm.seasonYear, by)} or he can’t play this season.`, "team", "Reopen talks");
    }
    // the players who matter most: the starter, and the eight best skaters
    const key = [...roster.filter((p) => p.pos !== "G").slice(0, 8), ...roster.filter((p) => p.pos === "G").slice(0, 1)];
    const walked = (id: number) => { const t = gm.talks?.[id]; return !!t && t.kind === "extend" && t.year === gm.seasonYear && t.status === "walked"; };
    const lastYear = key.filter((p) => p.contract && p.contract.yearsRemaining === 1 && !p.contract.unsigned && !p.contract.extension && p.contract.expiryStatus === "UFA" && !holdouts[p.id]);
    const leaving = roster.filter((p) => (demands[p.id] || (walked(p.id) && lastYear.includes(p))) && !p.contract?.extension);
    if (canTrade && leaving.length) {
      add("leaving", leaving.map((p) => p.id).sort((a, b) => a - b).join("-"), deadlineNear ? 88 : 70, leaving.length === 1 ? `${leaving[0].name} won’t sign an extension` : `${leaving.length} players won’t sign extensions`,
        `${leaving.length === 1 ? "" : `${some(leaving.map((p) => p.name))}. `}Trade ${leaving.length === 1 ? "him" : "them"} by the ${fmtDay(gm.seasonYear, deadline)} deadline or risk losing ${leaving.length === 1 ? "him" : "them"} for nothing in the summer.`, "trades", "See the trade market");
    }
    const staying = lastYear.filter((p) => !leaving.includes(p));
    const upset = staying.filter(wontTalk), open = staying.filter((p) => !upset.includes(p));
    if (upset.length) {
      const one = upset.length === 1;
      const trouble = [...(moodOf(upset[0].id)?.factors ?? [])].filter((f) => f.delta < 0).sort((a, b) => a.delta - b.delta).slice(0, 2).map((f) => (roster.some((p) => f.label.startsWith(p.name)) ? f.label : lower(f.label)));
      add("upset", upset.map((p) => p.id).sort((a, b) => a - b).join("-"), deadlineNear ? 75 : today >= 90 ? 61 : 46,
        one ? `${upset[0].name} is too unhappy to talk extension` : `${upset.length} key players are too unhappy to talk extension`,
        `${one ? (trouble.length ? `The trouble: ${list(trouble)}. ` : "") : `${some(upset.map((p) => p.name))}. `}${one ? "His deal ends" : "Their deals end"} this summer, so ${one ? "his" : "their"} mood has to come up before you can make an offer.`, "locker", "Locker room");
    }
    if (open.length) {
      add("expiring", open.map((p) => p.id).sort((a, b) => a - b).join("-"), deadlineNear ? 74 : today >= 90 ? 60 : 44,
        open.length === 1 ? `${open[0].name} is in the last year of his deal` : `${open.length} key players are in the last year of their deals`,
        `${open.length === 1 ? `He makes ${formatCap(open[0].contract!.capHit)} and can leave as an unrestricted free agent` : `${some(open.map((p) => `${p.name} (${p.pos}, ${formatCap(p.contract!.capHit)})`))} can leave as unrestricted free agents`} in the summer. You can talk about an extension now.`, "team", "Talk extension");
    }
  }

  // ---- the owner -------------------------------------------------------------
  const goals = gm.owner.goals;
  if (regular && goals && goals.year === gm.seasonYear && goals.team === you) {
    const live = liveState(season);
    if (live && live.gamesPlayed > 0) for (const g of goals.goals) {
      const st = goalStatus(g, live);
      if (st.status !== "at risk") continue;
      if (g.kind === "playoffRounds" && gp >= 12) {
        const conf = teamByTri(you)!.conference;
        // the clubs whose place you could take: third in your division, and the last wild card (not another division's third)
        const third = rank(LEAGUE.teams.filter((t) => t.division === teamByTri(you)!.division).map((t) => t.tri), season!.records)[2];
        const wild = conferenceField(LEAGUE.teams, season!.records, conf).find((m) => m.label.endsWith("WC2"))!.low;
        const catchable = rank([third, wild], season!.records)[1], back = season!.records[catchable].pts - rec!.pts;
        add("ownerWin", g.kind, 76, "You’re outside the playoff spots", `${count(rec!.pts, "point")} in ${count(gp, "game")}${back > 0 ? `, ${back} behind the ${short(catchable)} for the nearest spot` : `, level with the ${short(catchable)}, who hold the nearest spot on the tiebreaker`}. The owner’s goal: ${lower(g.text)}.`, "owner", "The owner’s goals");
      } else if (g.kind === "points" && live.gamesPlayed >= 12) {
        add("ownerWin", g.kind, 76, "You’re behind the owner’s points goal", `${st.note}. The owner’s goal: ${lower(g.text)}.`, "owner", "The owner’s goals");
      } else if (g.kind === "youth" && live.gamesPlayed >= 15) {
        add("ownerYouth", g.kind, 52, "The kids aren’t getting enough games", `${st.note}, and the owner wants ${g.players}. The goal: ${lower(g.text)}.`, "team", "See the roster");
      } else if (g.kind === "payroll" && space >= 0 && live.payroll > g.max) {
        add("ownerPay", g.kind, 62, `Payroll is ${formatCap(live.payroll - g.max)} over the owner’s limit`, `You’re spending ${formatCap(live.payroll)}, and the owner asked for ${formatCap(g.max)} or less by season’s end.`, "trades", "Move salary");
      }
    }
  }

  // ---- how the team is playing -------------------------------------------------
  if (season && season.phase !== "complete" && gp >= 10) {
    if (regular) {
      const last = season.schedule.filter((g) => g.result && (g.homeTri === you || g.awayTri === you)).slice(-10);
      let w = 0, l = 0, o = 0, gf = 0, ga = 0;
      for (const g of last) {
        const home = g.homeTri === you, r = g.result!;
        gf += home ? r.homeGoals : r.awayGoals; ga += home ? r.awayGoals : r.homeGoals;
        if (r.winner === you) w++; else if (r.endedIn === "REG") l++; else o++;
      }
      if (last.length === 10 && 2 * w + o <= 6) add("slump", "last10", 68, `You’re ${w}-${l}-${o} in the last ten`, `You’ve ${gf < ga ? "been outscored" : gf > ga ? "outscored them" : "scored as many as you’ve allowed:"} ${gf < ga ? `${ga}-${gf}` : `${gf}-${ga}`} over those games. The lines, the system and the goalie are yours to change.`, "team", "Lines and tactics", "lines");
    }
    const lineup = saved ?? autoLineupFor(players, you, new Set([...minors.map((p) => p.id), ...unavailable]));
    const club = season.teamAdv?.[you];
    if (club) {
      const units = [...lineup.forwardLines.map((ids, i) => ({ kind: "F" as const, slot: i, ids, name: `${ORDINAL[i] ?? "extra"} line` })), ...lineup.defensePairs.map((ids, i) => ({ kind: "D" as const, slot: i, ids, name: `${ORDINAL[i] ?? "extra"} pair` }))];
      const clubPct = xgfPct(club);
      const worst = units.flatMap((u) => {
        const ids = u.ids.filter((x): x is number => x != null);
        const on = ids.length === u.ids.length ? season.unitAdv?.[unitKey(u.kind, ids)] : undefined;
        if (!on || on.toi < 120 * 60) return [];
        const pct = xgfPct(on);
        return pct < 43 && clubPct - pct >= 5 ? [{ ...u, ids, on, pct }] : [];
      }).sort((a, b) => a.pct - b.pct)[0];
      if (worst) add("unit", worst.name, worst.slot < 2 ? 57 : 42, // by its place, not who's on it: the coach shuffles the bottom lines
         `Your ${worst.name} is losing its minutes`, `${list(worst.ids.map((id) => byId.get(id)?.name ?? "?"))} have had ${Math.round(worst.pct)}% of the expected goals in ${Math.round(worst.on.toi / 60)} minutes together at 5-on-5. The club’s at ${Math.round(clubPct)}%.`, "team", "Change the lines", "lines");
    }
    const [a, b] = [lineup.starter, lineup.backup].map((id) => (id != null ? season.playerStats[id] : undefined));
    if (a && b && a.gp >= 12 && b.gp >= 8 && a.shotsAgainst > 0 && b.shotsAgainst > 0 && !unavailable.has(b.id)) {
      const pa = a.saves / a.shotsAgainst, pb = b.saves / b.shotsAgainst;
      const fmt = (x: number) => x.toFixed(3).replace(/^0/, "");
      if (pb - pa >= 0.015) add("goalie", `${a.id}-${b.id}`, 58, `${b.name} is outplaying ${a.name}`, `${fmt(pb)} in ${b.gp} games against ${fmt(pa)} in ${a.gp}. The backup could get more starts.`, "team", "Set the goalies", "lines");
    }
  }
  if (season?.phase === "playoffs" && season.playoffs) {
    const po = season.playoffs;
    const sr = po.rounds[po.currentRound]?.find((x) => (x.high === you || x.low === you) && !x.winner);
    const opp = sr && (sr.high === you ? sr.low : sr.high);
    if (sr && opp && !gm.gamePlans[opp]) {
      const [mine, theirs] = sr.high === you ? [sr.highWins, sr.lowWins] : [sr.lowWins, sr.highWins];
      add("plan", opp, 78, `You have no game plan for the ${short(opp)}`, `${mine === theirs ? (mine ? `The series is tied ${mine}-${theirs}` : "The series is about to start") : mine > theirs ? `You lead the series ${mine}-${theirs}` : `You trail the series ${theirs}-${mine}`}, and every game of it is against the same club.`, "gameplan", "Make a plan");
    }
  }

  // ---- the room and the staff --------------------------------------------------
  if (season && season.phase !== "complete" && gm.room?.year === season.year) {
    const RANK = { public: 3, requested: 2, simmering: 1, promised: 0 } as const;
    const g = Object.values(gm.room.grievances).filter((x) => x.stage !== "promised" && byId.get(x.id)?.team === you).sort((x, y) => RANK[y.stage] - RANK[x.stage] || x.since - y.since);
    if (g.length) add("room", `${g[0].id}-${g[0].stage}`, g[0].stage === "simmering" ? 54 : g[0].stage === "requested" ? 79 : 82,
      g[0].stage === "simmering" ? `${g[0].name} is unhappy` : g[0].stage === "requested" ? `${g[0].name} has privately asked for a trade` : `${g[0].name} has gone public about wanting out`,
      `The trouble: ${lower(g[0].cause)}.${g.length > 1 ? ` ${g.length - 1} other${s(g.length - 1)} in the room ${g.length === 2 ? "is" : "are"} unhappy too.` : ""}`, "locker", "Meet with him");
  }
  const staff = staffFor(gm, you);
  const empty = ROLES.filter((r) => !staff[r]);
  if (empty.length) add("staff", empty.join("-"), 50, empty.length === 1 ? `You have no ${lower(ROLE_LABEL[empty[0]])}` : `${empty.length} staff jobs are empty`, empty.length === 1 ? "The job is vacant, and the club does worse without one." : `Vacant: ${list(empty.map((r) => lower(ROLE_LABEL[r])))}. The club does worse without them.`, "staff", "Hire someone");
  if (!gm.scoutDesk?.auto && gm.scoutDesk?.team === you && gm.scoutDesk.scouts.length) {
    const idle = gm.scoutDesk.scouts.filter((x) => canSend(x, gm) == null).length;
    if (idle) add("scouts", "idle", 34, idle === 1 ? "One of your scouts is at home" : `${idle === gm.scoutDesk.scouts.length ? "All" : ""} ${idle} of your scouts are at home`.trim(), "They only learn about players on a trip. Send them out, or let your scouting director do it.", "scouting", "Send them out");
  }

  // ---- the deadline --------------------------------------------------------------
  if (deadlineNear && gp > 0) {
    const mine = stancesNow(gm, season!, players).find((x) => x.tri === you);
    if (mine) {
      const days = deadline - today;
      const when = days <= 0 ? "The trade deadline is today" : `The trade deadline is ${days} day${s(days)} away`;
      const where = mine.back < 0 ? `You’re ${-mine.back} point${s(-mine.back)} clear of the last playoff spot` : mine.back === 0 ? "You’re right on the last playoff spot" : `You’re ${mine.back} point${s(mine.back)} out of a playoff spot`;
      const rentals = roster.filter((p) => p.overall >= REGULAR && p.contract?.yearsRemaining === 1 && !p.contract.extension && !p.contract.unsigned && p.contract.expiryStatus === "UFA");
      if (mine.stance === "buyer") add("deadline", "buy", 80, `${when}: time to add`, `${where}, with ${formatCap(Math.max(0, space))} of cap room. The biggest need is ${GROUP_WORDS[mine.need]}.`, "deadline", "Deadline desk");
      else if (mine.stance === "seller") add("deadline", "sell", 80, `${when}: time to sell`, `${where}.${rentals.length ? ` ${some(rentals.map((p) => p.name))} can leave for nothing in the summer.` : ""}`, "deadline", "Deadline desk");
      else add("deadline", "bubble", 71, `${when}: buy, sell or stand pat?`, `${where}, with ${formatCap(Math.max(0, space))} of cap room${rentals.length ? ` and ${rentals.length} regular${s(rentals.length)} on ${rentals.length === 1 ? "an expiring deal" : "expiring deals"}` : ""}.`, "deadline", "Deadline desk");
    }
  }

  // ---- prospects and the summer ---------------------------------------------------
  const summer = !!gm.draft || !!gm.fa;
  if (summer || (regular && today >= deadline) || (season && season.phase !== "regular")) {
    const cutoff = `${gm.seasonYear + 1}-09-01`, date = prospectDate(seasonNow, gm.seasonYear, summer);
    const due = Object.values(gm.pipeline?.players ?? {}).filter((p) => p.team === you && p.status === "unsigned" && !!p.mustSignBy && p.mustSignBy < cutoff && canSignNow(p, gm.seasonYear, date, summer) == null).sort((a, b) => b.pot - a.pot);
    if (due.length) add("rights", due.map((p) => p.id).sort((a, b) => a - b).join("-"), summer ? 75 : 53, due.length === 1 ? `Sign ${due[0].name} or lose his rights` : `${due.length} prospects’ rights run out this summer`,
      `${due.length === 1 ? `His rights are yours until ${longDate(due[0].mustSignBy!)}` : `${some(due.map((p) => `${p.name} (${p.pos})`))}. Unsigned, they’re gone`}.`, "prospects", "See prospects");
  }
  if (gm.draft) {
    const d = gm.draft;
    if (d.lottery && !d.lotteryRevealed) add("draft", "lottery", 85, "The draft lottery is next", "It settles the top of the first round.", "draft", "Watch the lottery");
    else {
      const left = d.order.map((t, i) => [t, i] as const).filter(([t, i]) => t === you && i >= d.onClock).map(([, i]) => i + 1);
      if (left.length) add("draft", "picks", 85, left[0] === d.onClock + 1 ? "You’re on the clock" : `Your next pick is ${ord(left[0])} overall`, `You have ${left.length} pick${s(left.length)} left in this draft.`, "draft", "Go to the draft");
    }
  }
  if (gm.fa) {
    const fa = gm.fa, rfa = fa.rfa ?? {};
    const openRfa = Object.entries(rfa).filter(([, r]) => !r.done);
    const sheet = openRfa.find(([, r]) => r.sheet);
    if (sheet) add("sheet", sheet[0], 95, `${byId.get(+sheet[0])?.name ?? "Your player"} has signed an offer sheet`, `The ${short(sheet[1].sheet!.team)} offered ${formatCap(sheet[1].sheet!.aav)} for ${sheet[1].sheet!.years} year${s(sheet[1].sheet!.years)}. Match it or take the picks.`, "freeagency", "Answer it");
    if (!fa.qoDone && openRfa.length) add("qualify", fa.year, 90, `Qualify your ${openRfa.length} restricted free agent${s(openRfa.length)}`, `${some(openRfa.map(([id]) => byId.get(+id)?.name ?? "A player"))}. Without a qualifying offer, ${openRfa.length === 1 ? "he’s" : "they’re"} free to go anywhere.`, "freeagency", "Send the offers");
    const own = fa.yourExpiring.map((id) => byId.get(id)).filter((p): p is LeaguePlayer => !!p && (!rfa[p.id] || !!rfa[p.id].done) && p.overall >= MISSED && gm.talks?.[p.id]?.status !== "lost" && gm.talks?.[p.id]?.status !== "walked" && !demands[p.id] && !wontTalk(p)).sort((a, b) => b.overall - a.overall);
    if (own.length) add("resign", own.map((p) => p.id).sort((a, b) => a - b).join("-"), 80, own.length === 1 ? `${own[0].name} is still unsigned` : `${own.length} of your own regulars are unsigned`, `${some(own.map((p) => `${p.name} (${p.pos}, ${p.overall})`))}. When next season starts, ${own.length === 1 ? "he’s" : "they’re"} gone.`, "freeagency", "Make an offer");
    if (space > 1e6) {
      const leaving = new Set(fa.yourExpiring);
      const thin = (["G", "D", "F"] as Group[]).map((g) => ({ g, have: roster.filter((p) => groupOf(p) === g && p.overall >= REGULAR && !leaving.has(p.id) && !p.contract?.unsigned).length })).filter((x) => x.have < LINEUP[x.g]);
      if (thin.length) add("thin", thin.map((x) => x.g).join("-"), 73, `You’re short of ${list(thin.map((x) => MANY[x.g]))} for next season`,
        `Signed and rated ${REGULAR} or better: ${list(thin.map((x) => `${x.have} of the ${LINEUP[x.g]} ${MANY[x.g]}`))} a full lineup needs. You have ${formatCap(space)} to spend.`, "freeagency", "See the market");
    }
  }

  // ---- your first week: where everything is -----------------------------------------
  if (!gm.onboarding?.hidden && regular && !firstWeekOver(gm)) {
    const done = firstWeekDone(gm);
    FIRST_WEEK.forEach((x, i) => { if (!done.has(x.key) && x.view) add("week", x.key, 65 - i, x.label, x.detail, x.view, "Go"); });
  }
  return out.sort((a, b) => b.weight - a.weight || a.id.localeCompare(b.id));
}
/** "2027-06-01" as "Jun 1, 2027". */
function longDate(iso: string) { const [y, m, d] = iso.split("-").map(Number); return `${MONTHS[m - 1]} ${d}, ${y}`; }
/** A goal or a cause mid-sentence ("Win a playoff round" to "win a playoff round"). */
function lower(t: string) { return t.charAt(0).toLowerCase() + t.slice(1); }

/** An id's kind, and the players (or jobs) it's about. */
const partsOf = (id: string): [string, string[]] => { const i = id.indexOf(":"); return [id.slice(0, i), id.slice(i + 1).split("-")]; };

/**
 * What you waved off that covers this one, not long enough ago to bring it up again. One about three players also
 * covers what's left of it (you signed one of them): only someone new brings it back.
 */
function marksFor(gm: GmState, season: Season | null, id: string): string[] {
  const [kind, about] = partsOf(id), stretch = stretchOf(gm, season), pre = `${gm.teamTri}:`;
  return Object.entries(gm.advice ?? {}).filter(([k, m]) => {
    if (!k.startsWith(pre) || m.year !== gm.seasonYear || m.stretch !== stretch) return false;
    const [mk, ma] = partsOf(k.slice(pre.length));
    if (mk !== kind || !about.every((x) => ma.includes(x))) return false;
    return stretch !== "regular" || !season || currentDay(season) - m.day < QUIET_DAYS;
  }).map(([k]) => k);
}
export const isQuiet = (gm: GmState, season: Season | null, id: string) => marksFor(gm, season, id).length > 0;

/** What you see: the most pressing few you haven't waved off. */
export function assistantAdvice(gm: GmState, season: Season | null): Advice[] {
  return adviceFor(gm, season).filter((a) => !isQuiet(gm, season, a.id)).slice(0, ADVICE_MAX);
}

/** Not now: it's dropped for three weeks (or until the next part of the year). */
export function dismissAdvice(season: Season | null, id: string) {
  const gm = useGm.getState();
  gm.quietAdvice(`${gm.teamTri}:${id}`, { year: gm.seasonYear, stretch: stretchOf(gm, season), day: season && season.year === gm.seasonYear ? currentDay(season) : 0 });
}

/** Changed your mind: bring it back now. */
export function restoreAdvice(season: Season | null, id: string) {
  const gm = useGm.getState();
  for (const k of marksFor(gm, season, id)) gm.quietAdvice(k, null);
}
