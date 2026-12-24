/**
 * Around the League: the news desk. After every sim it reads the notes on
 * every game played (engine/season/gameNotes.ts) and the league's streak
 * counters, and files stories with a headline and a short write-up:
 *
 *  - big nights: hat tricks, five-point games, heavy-workload shutouts;
 *  - streaks and slumps: point streaks (and when they end), scorers' droughts,
 *    shutout runs, and clubs on long winning or losing streaks;
 *  - stars hurt, anywhere in the league;
 *  - a star's first game against his old club;
 *  - career milestones and chases (real NHL totals plus this league's);
 *  - weekly columns: the award races, the playoff bubble, the pace watch.
 *
 * Trades, the deadline, award nights, the Hall of Fame, retired numbers and the
 * midseason break come in from the inbox. A long sim keeps only the biggest
 * stories, so the feed reads like a news cycle rather than a log.
 */
import { an, count } from "../engine/words.ts";
import type { Season } from "../engine/season/season.ts";
import { currentDay } from "../engine/season/season.ts";
import { fmtDay } from "../engine/season/calendar.ts";
import { rank } from "../engine/season/standings.ts";
import { computeAwards } from "../engine/season/awards.ts";
import { milestoneEvents, MILESTONES, RECORD_NOTE, type MilestoneKind } from "../engine/rivalry.ts";
import { useGm, staffFor, type NewsItem, type NewsCat } from "./store.ts";
import { allPlayers, teamByTri, TEAMS } from "./league.ts";
import { LEGACY } from "./legacyOffice.ts";
import { awardContext } from "./awardsOffice.ts";
import type { SimSnapshot } from "./inbox.ts";
import type { LeaguePlayer } from "../engine/roster.ts";
import { seatHeats } from "./frontOfficeDesk.ts";
import { seatLabel } from "../engine/frontOffice.ts";

const short = (tri: string) => teamByTri(tri)?.short ?? tri;
const full = (tri: string) => teamByTri(tri)?.name ?? tri;
const num = (x: number) => x.toLocaleString("en-US");
const pl = (n: number, w: string) => `${n} ${w}${n === 1 ? "" : "s"}`;
const svp = (sv: number, sa: number) => (sa ? (sv / sa).toFixed(3).replace(/^0/, "") : "-");
/** Stories a sim keeps: about four a day, sixteen at most (the biggest); weekly columns and anything major always stay. */
const perSim = (days: number) => Math.min(16, 2 + 2 * Math.max(1, days));

export function afterNews(before: SimSnapshot | null, season: Season) {
  const gm = useGm.getState();
  const you = gm.teamTri;
  const notes = season.notes ?? [];
  season.notes = [];
  if (!you || season.year !== gm.seasonYear) return;
  const y = season.year;
  const flags = new Set(gm.storyFlags ?? []);
  const fresh: string[] = [];
  const flag = (f: string) => { if (flags.has(f)) return false; flags.add(f); fresh.push(f); return true; };
  const out: NewsItem[] = [];
  const add = (id: string, when: string, cat: NewsCat, weight: number, title: string, body: string, teams: string[], players?: number[]) =>
    out.push({ id: `n-${y}-${id}`, year: y, when, cat, title, body, teams, players, weight });
  const nowWhen = before?.phase === "regular" && season.phase !== "regular" ? "Late regular season" : season.phase === "regular" ? `Day ${currentDay(season)}` : "Playoffs";
  const dayWhen = (d: number, po: boolean) => (po ? "Playoffs" : `Day ${Math.max(1, d)}`);

  const pool = allPlayers({ rosters: gm.rosters, playerMods: gm.playerMods, prospects: gm.prospects, contracts: gm.contracts, retired: gm.retired, ltir: gm.ltir });
  const byId = new Map<number, LeaguePlayer>(pool.map((p) => [p.id, p]));
  const stat = (id: number) => season.playerStats[id];
  const seasonLine = (id: number) => { const s = stat(id); return s ? `He has ${pl(s.g, "goal")} and ${pl(s.p, "point")} in ${count(s.gp, "game")} this season.` : ""; };

  // ---- big nights and first games back, from every game played ----
  // clubs he left since last season: real ones he played for last season (2025-26), this league's last
  // season, or the club he started this season with before a trade
  const formerClubs = (id: number, now: string) => {
    const set = new Set<string>();
    for (const [tri, [gp, , last]] of Object.entries(LEGACY.players[id]?.clubs ?? {})) if (gp >= 82 && last === y && tri !== now) set.add(tri);
    for (const r of gm.careers[id] ?? []) if (r[0] === y - 1 && r[2] >= 20 && r[1] !== now) set.add(r[1]);
    const started = stat(id)?.team;
    if (started && started !== now) set.add(started);
    return set;
  };
  for (const n of notes) {
    // his club in this game: where he plays now, else where he started the season
    const teamOf = (id: number) => { const t = byId.get(id)?.team; if (t === n.h || t === n.a) return t; const st = stat(id)?.team; return st === n.a ? n.a : n.h; };
    const result = (tri: string) => {
      const mine = tri === n.h ? n.hg : n.ag, theirs = tri === n.h ? n.ag : n.hg, opp = tri === n.h ? n.a : n.h;
      const extra = n.end === "OT" ? " in overtime" : n.end === "SO" ? " in a shootout" : "";
      return { won: mine > theirs, opp, text: `${mine > theirs ? "beat" : "fell to"} the ${full(opp)} ${Math.max(mine, theirs)}-${Math.min(mine, theirs)}${extra}` };
    };
    const when = dayWhen(n.day, n.po);
    for (const [id, g, a] of n.pts) {
      const p = byId.get(id);
      if (!p) continue;
      const tri = teamOf(id);
      const r = result(tri);
      if (g >= 3 && (g >= 4 || n.po || p.overall >= 82 || tri === gm.teamTri)) { // (a depth player's hat trick only makes your own papers)
        add(`hat-${id}-${n.day}-${n.po ? "p" : "r"}-${r.opp}`, when, "night", (g >= 4 || p.overall >= 92 ? 3 : p.overall >= 85 ? 2 : 1) + (n.po ? 1 : 0),
          `${p.name} ${g >= 4 ? `scores ${g}` : "hat trick"}${r.won ? `, ${short(tri)} win` : " in a losing cause"}`,
          `${p.name} scored ${pl(g, "goal")}${a ? ` and added ${pl(a, "assist")}` : ""} as the ${full(tri)} ${r.text}${n.po ? " in the playoffs" : ""}. ${n.po ? "" : seasonLine(id)}`, [tri, r.opp], [id]);
      } else if (g + a >= 5) {
        add(`big-${id}-${n.day}-${r.opp}`, when, "night", 3 + (n.po ? 1 : 0), `${p.name} piles up ${g + a} points`,
          `${p.name} had ${pl(g, "goal")} and ${pl(a, "assist")} as the ${full(tri)} ${r.text}. ${n.po ? "" : seasonLine(id)}`, [tri, r.opp], [id]);
      }
    }
    for (const [id, sa, sv] of n.gk) {
      const p = byId.get(id);
      if (!p || sa !== sv || (sa < 35 && !n.po)) continue;
      const tri = teamOf(id);
      const r = result(tri);
      const s = stat(id);
      add(`so-${id}-${n.day}-${r.opp}`, when, "night", n.po ? 3 : 2, `${p.name} stops all ${sa} shots`,
        `${p.name} made ${sa} saves for ${n.po ? "a playoff shutout" : "the shutout"} as the ${full(tri)} ${r.text}.${s && !n.po ? ` He’s ${s.gWins}-${s.gLosses}-${s.gOtl} with a ${svp(s.saves, s.shotsAgainst)} save percentage.` : ""}`, [tri, r.opp], [id]);
    }
    // a star's first game against his old club
    if (!n.po) for (const id of n.dressed) {
      const p = byId.get(id);
      if (!p || p.overall < 85) continue;
      const tri = teamOf(id);
      const opp = tri === n.h ? n.a : n.h;
      if ((p.overall < 90 && tri !== gm.teamTri && opp !== gm.teamTri) || !formerClubs(id, tri).has(opp) || !flag(`revenge-${id}-${y}`)) continue; // (once a season for each, and the big names or your own games only)
      const line = n.pts.find((x) => x[0] === id);
      const r = result(tri);
      const gp = (LEGACY.players[id]?.clubs[opp]?.[0] ?? 0) + (gm.careers[id] ?? []).filter((r) => r[1] === opp).reduce((t, r) => t + r[2], 0);
      add(`rev-${id}-${opp}`, when, "rivalry", p.overall >= 92 ? 3 : 2, `${p.name} meets the ${short(opp)} for the first time since leaving`,
        `${gp ? `After ${num(gp)} games with the ${full(opp)}, ` : ""}${p.name} faced his old club for the first time and ${line ? `had ${pl(line[1], "goal")} and ${pl(line[2], "assist")}` : "was held off the scoresheet"} as the ${full(tri)} ${r.text}.`, [tri, opp], [id]);
    }
  }

  // ---- streaks and slumps ----
  const streaks = season.streaks ?? {};
  const MARKS = [10, 13, 15, 18, 20, 25, 30];
  const longest = Object.entries(streaks).filter(([, s]) => s[0] > 0).sort((a, b) => b[1][0] - a[1][0])[0];
  for (const [key, st] of Object.entries(streaks)) {
    const id = Number(key);
    const p = byId.get(id);
    if (!p) continue;
    const tri = stat(id)?.team ?? p.team;
    const reached = MARKS.filter((m) => st[0] >= m);
    const top = reached[reached.length - 1];
    if (top) {
      const newOnes = reached.filter((m) => flag(`pst-${y}-${id}-${st[1]}-${m}`));
      if (newOnes.includes(top)) add(`pst-${id}-${st[1]}-${top}`, nowWhen, "streak", top >= 20 ? 4 : top >= 15 ? 3 : 2, `${p.name}'s point streak reaches ${top}`,
        `${p.name} has at least a point in ${st[0]} straight games for the ${full(tri)}, a run that began on ${fmtDay(y, st[1])}${longest && Number(longest[0]) === id ? ", the longest active streak in the league" : ""}. ${seasonLine(id)}`, [tri], [id]);
    }
    if (st[2] >= 12 && flag(`pend-${y}-${id}-${st[3]}`)) {
      add(`pend-${id}-${st[3]}`, dayWhen(st[3], false), "streak", 2, `${p.name}'s ${st[2]}-game point streak ends`,
        `${p.name} was held without a point on ${fmtDay(y, st[3])}, ending ${an(st[2])} ${st[2]}-game point streak. ${seasonLine(id)}`, [tri], [id]);
    }
    // a scorer's drought (a real goal scorer: a quarter of a goal a game or better over his career)
    const real = LEGACY.players[id]?.r;
    const s = stat(id);
    if (p.pos !== "G" && real && real[0] >= 150 && real[1] / real[0] >= 0.28 && s && s.gp >= 15) {
      const m = [15, 20, 25, 30].filter((x) => st[4] >= x).pop();
      if (m && flag(`dry-${y}-${id}-${m}-${s.gp - st[4]}`)) add(`dry-${id}-${m}-${s.gp}`, nowWhen, "streak", m >= 20 ? 2 : 1, `${p.name} hasn’t scored in ${st[4]} games`,
        `${p.name} has gone ${st[4]} games without a goal for the ${full(tri)}. He has ${pl(s.g, "goal")} in ${count(s.gp, "game")} this season, after scoring ${num(real[1])} in ${num(real[0])} NHL games before it.`, [tri], [id]);
    }
    if (p.pos === "G" && st[5] >= 2 && flag(`sos-${y}-${id}-${st[5]}-${stat(id)?.gp ?? 0}`)) {
      add(`sos-${id}-${st[5]}-${stat(id)?.gp ?? 0}`, nowWhen, "streak", st[5] >= 3 ? 3 : 2, `${p.name} posts ${st[5]} shutouts in a row`,
        `${p.name} hasn’t allowed a goal in ${st[5]} straight starts for the ${full(tri)}.${s ? ` He’s ${s.gWins}-${s.gLosses}-${s.gOtl} with a ${svp(s.saves, s.shotsAgainst)} save percentage.` : ""}`, [tri], [id]);
    }
  }
  // clubs on long streaks (a losing one puts the coach on the hot seat)
  if (season.phase === "regular" || before?.phase === "regular") for (const t of TEAMS) {
    const rec = season.records[t.tri];
    if (!rec) continue;
    const len = Math.abs(rec.streak);
    const m = [7, 10, 13].filter((x) => len >= x).pop();
    if (!m || !flag(`tst-${y}-${t.tri}-${rec.gp - len}-${m}`)) continue;
    const coach = staffFor(gm, t.tri).head?.name;
    if (rec.streak > 0) add(`tst-${t.tri}-${rec.gp - len}-${m}`, nowWhen, "streak", m >= 10 ? 3 : 2, `The ${t.short} have won ${len} straight`,
      `The ${t.name} have won ${len} games in a row and sit at ${rec.w}-${rec.l}-${rec.otl} with ${count(rec.pts, "point")}.`, [t.tri]);
    else add(`tst-${t.tri}-${rec.gp - len}-${m}`, nowWhen, "streak", m >= 10 ? 3 : 2, `${t.short} lose ${len} straight${coach && len >= 8 ? `; ${coach} on the hot seat` : ""}`,
      `The ${t.name} have lost ${len} in a row and fallen to ${rec.w}-${rec.l}-${rec.otl}.${coach && len >= 8 ? ` Questions are mounting about head coach ${coach}.` : ""}`, [t.tri]);
  }

  // ---- the Department of Player Safety: every suspension in the league ----
  for (const r of season.suspensions ?? []) {
    if (!r.games || !flag(`dops-${r.playerId}-${r.day}-${r.infraction}`)) continue;
    const p = byId.get(r.playerId);
    add(`dops-${r.playerId}-${r.day}`, dayWhen(r.day, season.phase !== "regular" && r.day >= season.totalDays), "safety", r.team === you ? 3 : r.games >= 4 || (p?.overall ?? 0) >= 88 ? 2 : 1,
      r.auto ? `${r.name} suspended one game for instigating late` : `${r.name} suspended ${r.games} game${r.games === 1 ? "" : "s"} for ${r.infraction.toLowerCase()}`,
      r.auto ? `${r.name} of the ${full(r.team)} sits a game automatically after an instigator penalty in the last five minutes, and his coach is fined.`
        : `The Department of Player Safety has suspended ${r.name} of the ${full(r.team)} for ${r.games} game${r.games === 1 ? "" : "s"} for ${r.infraction.toLowerCase()}${r.repeat ? `; as a repeat offender he forfeits his pay by the game, not the day` : ""}.`,
      [r.team], [r.playerId]);
  }

  // ---- stars hurt anywhere ----
  const ns = gm.newsState?.year === y ? gm.newsState : { year: y, injDay: -1, week: 0 };
  let injDay = ns.injDay;
  const stars = new Map<string, Set<number>>();
  for (const t of TEAMS) stars.set(t.tri, new Set(pool.filter((p) => p.team === t.tri).sort((a, b) => b.overall - a.overall).slice(0, 3).map((p) => p.id)));
  for (const inj of Object.values(season.injuries)) {
    if (inj.day <= ns.injDay || inj.day < 1) continue; // (injuries carried into the season aren't news)
    injDay = Math.max(injDay, inj.day);
    const days = inj.returnDay - inj.day;
    const p = byId.get(inj.playerId);
    if (!p || days < 20 || !stars.get(inj.team)?.has(inj.playerId)) continue;
    const rec = season.records[inj.team];
    add(`inj-${inj.playerId}-${inj.day}`, `Day ${Math.max(1, inj.day)}`, "injury", p.overall >= 90 ? 3 : 2, `${p.name} out about ${Math.round(days / 7)} weeks`,
      `The ${full(inj.team)} will be without ${p.name} (${inj.type}) for about ${days} days.${stat(p.id)?.gp ? ` He has ${pl(stat(p.id)!.p, "point")} in ${count(stat(p.id)!.gp, "game")} this season.` : ""}${rec?.gp ? ` The ${short(inj.team)} are ${rec.w}-${rec.l}-${rec.otl}.` : ""}`, [inj.team], [p.id]);
  }

  // ---- career milestones and chases ----
  if (season.phase === "regular" || before?.phase === "regular") {
    for (const s of Object.values(season.playerStats)) {
      const real = LEGACY.players[s.id]?.r ?? [0, 0, 0, 0, 0];
      const past = (gm.careers[s.id] ?? []).filter((r) => r[0] < y);
      const sum = (i: number) => past.reduce((t, r) => t + (r[i] as number), 0);
      const lines: [MilestoneKind, number, number][] = s.pos === "G"
        ? [["gp", real[0], real[0] + sum(2) + s.gp], ["w", real[3], real[3] + sum(8) + s.gWins]]
        : [["gp", real[0], real[0] + sum(2) + s.gp], ["g", real[1], real[1] + sum(3) + s.g], ["a", real[2], real[2] + sum(4) + s.a], ["p", real[1] + real[2], real[1] + real[2] + sum(3) + sum(4) + s.p]];
      for (const [kind, realTot, total] of lines) {
        if (total < MILESTONES[kind].marks[0] - MILESTONES[kind].window) continue;
        const evs = milestoneEvents(kind, realTot, total);
        const last = evs.filter((e) => e.type === "reached").pop();
        const noun = MILESTONES[kind].noun;
        for (const e of evs) {
          const rec = RECORD_NOTE[`${kind}-${e.mark}`];
          if (e.type === "reached") {
            if (!flag(`ms-${s.id}-${kind}-${e.mark}`) || e !== last) continue;
            const title = kind === "gp" ? `${s.name} plays his ${num(e.mark)}th NHL game` : `${s.name} reaches ${num(e.mark)} career ${noun}`;
            const big = rec || (kind === "g" && e.mark >= 600) || (kind === "p" && e.mark >= 1300) || (kind === "w" && e.mark >= 450);
            add(`ms-${s.id}-${kind}-${e.mark}`, nowWhen, "milestone", rec ? 4 : big ? 3 : 2, title,
              `${s.name} of the ${full(s.team)} now has ${num(total)} career ${noun} in the NHL${rec ? `: ${rec}` : ""}. ${kind === "gp" ? "" : `${num(realTot)} of them came before this season.`}`.trim(), [s.team], [s.id]);
          } else if (season.phase === "regular" && (kind !== "gp" || rec) && flag(`chase-${s.id}-${kind}-${e.mark}`)) {
            const left = e.mark - total;
            add(`chase-${s.id}-${kind}-${e.mark}`, nowWhen, "milestone", rec ? 3 : 1, `${s.name} closing in on ${num(e.mark)} ${kind === "gp" ? "games" : noun}`,
              `${s.name} needs ${left} more ${left === 1 ? (kind === "gp" ? "game" : noun.replace(/s$/, "")) : kind === "gp" ? "games" : noun} for ${num(e.mark)} career ${kind === "gp" ? "NHL games" : noun}${rec ? ` (${rec})` : ""}.`, [s.team], [s.id]);
          }
        }
      }
    }
  }

  // ---- weekly columns ----
  let week = ns.week;
  const day = currentDay(season);
  const wk = Math.floor(day / 7);
  if ((season.phase === "regular" || before?.phase === "regular") && wk > ns.week && day >= 21) {
    week = wk;
    const when = season.phase === "regular" ? `Day ${day}` : "Late regular season";
    // the award races
    const aw = computeAwards(season.playerStats, season.records, { ...awardContext(season, gm), partial: day / season.totalDays });
    const race = (k: "hart" | "vezina" | "norris" | "calder", label: string) => {
      const b = aw.ballots?.[k] ?? [];
      return b.length ? `${label}: ${b.slice(0, 3).map((x) => `${x.name} (${short(x.team)}, ${x.detail.split(" (")[0].split(",")[0]})`).join(", ")}.` : "";
    };
    // the headline goes to a race it hasn't led with: the same name on top again isn't news
    const awardTitle = () => {
      const names = { hart: "Hart", norris: "Norris", vezina: "Vezina", calder: "Calder" } as const;
      for (const k of Object.keys(names) as (keyof typeof names)[]) {
        const b = aw.ballots?.[k]?.[0];
        if (b && flag(`race-${y}-${k}-${b.id}`)) return `Award watch: ${b.name} leads the ${names[k]} race`;
      }
      return "Award watch: the leaders hold their ground";
    };
    if (wk % 2 === 0) add(`col-awards-${wk}`, when, "column", 2, awardTitle(),
      [race("hart", "Hart"), race("vezina", "Vezina"), race("norris", "Norris"), race("calder", "Calder")].filter(Boolean).join(" "), [...new Set((["hart", "vezina", "norris", "calder"] as const).map((k) => aw.ballots?.[k]?.[0]?.team).filter((x): x is string => !!x))]);
    // the playoff bubble (each conference: the last spots and who's chasing)
    if (day >= 60) {
      const parts: string[] = [];
      const involved: string[] = [];
      for (const conf of ["Eastern", "Western"]) {
        const tris = rank(TEAMS.filter((t) => t.conference === conf).map((t) => t.tri), season.records);
        const cut = season.records[tris[7]];
        const near = tris.slice(5, 11).map((t) => ({ t, r: season.records[t] })).filter(({ r }) => Math.abs(r.pts - cut.pts) <= 6);
        involved.push(...near.map((x) => x.t));
        parts.push(`${conf}: the ${short(tris[7])} hold the last spot at ${count(cut.pts, "point")}; ${near.filter((x) => x.t !== tris[7]).map(({ t, r }) => `${short(t)} ${r.pts}${r.gp !== cut.gp ? ` (${r.gp} GP)` : ""}`).join(", ") || "nobody is close"}.`);
      }
      add(`col-bubble-${wk}`, when, "column", 2, "Bubble watch: the race for the last playoff spots", parts.join(" "), involved);
    }
    // the hot seat: coaches in trouble, every other week from a month in
    if (day >= 28 && wk % 2 === 1) {
      const seats = seatHeats(gm, season).filter((x) => x.heat >= 18).slice(0, 4);
      if (seats.length) add(`col-seat-${wk}`, when, "office", 2, `Hot seat: ${seats[0].coach}'s job in danger with the ${short(seats[0].tri)}`,
        seats.map((x) => { const r = season.records[x.tri]; return `${x.coach} (${full(x.tri)}, ${r.w}-${r.l}-${r.otl}): ${seatLabel(x.heat).toLowerCase()}.`; }).join(" "), seats.map((x) => x.tri));
    }
    // the pace watch, every other week once the sample means something, and only while there's a season left to pace
    // (beta review B-63: written as the season ended, it put 38 goals in 52 games above the 58 that won the race). Rates
    // only count for players who've played most of the games: a hot month isn't a pace
    if (day >= 50 && wk % 2 === 1 && season.phase === "regular") {
      const all = Object.values(season.playerStats).filter((s) => s.pos !== "G");
      const most = Math.max(0, ...all.map((s) => s.gp));
      const sk = all.filter((s) => s.gp >= Math.max(20, most * 0.7));
      const pace = (x: number, gp: number) => Math.round((x / gp) * 84);
      const goals = [...sk].sort((a, b) => b.g / b.gp - a.g / a.gp).slice(0, 3);
      const points = [...sk].sort((a, b) => b.p / b.gp - a.p / a.gp).slice(0, 3);
      add(`col-pace-${wk}`, when, "column", 1, `Pace watch: ${goals[0]?.name} on pace for ${pace(goals[0]?.g ?? 0, goals[0]?.gp ?? 1)} goals`,
        `Goals: ${goals.map((s) => `${s.name} ${s.g} in ${s.gp} (on pace for ${pace(s.g, s.gp)})`).join(", ")}. Points: ${points.map((s) => `${s.name} ${s.p} in ${s.gp} (${pace(s.p, s.gp)})`).join(", ")}.`,
        [...new Set([...goals, ...points].map((s) => s.team))], [...goals, ...points].map((s) => s.id));
    }
  }

  useGm.getState().setNewsState({ year: y, injDay, week });
  if (fresh.length) useGm.getState().addStoryFlags(fresh);
  // a long sim keeps the biggest stories
  const cap = perSim(new Set(notes.filter((x) => !x.po).map((x) => x.day)).size + (notes.some((x) => x.po) ? 1 : 0));
  const keep = out.length > cap ? [...out].sort((a, b) => b.weight - a.weight).filter((n, i) => i < cap || n.cat === "column" || n.weight >= 4) : out;
  if (keep.length) useGm.getState().postNews(keep);
}

// ---- league events that arrive through the inbox ----

const MIRROR: [RegExp, NewsCat, number][] = [
  [/^tx-/, "move", 2], [/^awards-/, "honour", 3], [/^hof-/, "honour", 3], [/^number-/, "honour", 2],
  [/^break-result-/, "honour", 3], [/^break-rosters-/, "column", 2], [/^po-rival-/, "rivalry", 2], [/^fo-/, "office", 3],
];
let started = false;
/** Mirror league-wide inbox events (trades, award nights, the Hall of Fame...) into the news. Call once at startup. */
export function startNews() {
  if (started) return;
  started = true;
  useGm.subscribe((s, prev) => {
    if (s.inbox === prev.inbox) return;
    const had = new Set(prev.inbox.map((m) => m.id));
    const items: NewsItem[] = [];
    for (const m of s.inbox) {
      if (had.has(m.id)) continue;
      const hit = MIRROR.find(([re]) => re.test(m.id));
      if (!hit) continue;
      const teams = (m.links ?? []).map((l) => l.club).filter((x): x is string => !!x);
      const players = (m.links ?? []).map((l) => l.playerId).filter((x): x is number => x != null);
      items.push({ id: `n-in-${m.id}`, year: m.year, when: m.when, cat: hit[1], title: m.title, body: m.body, teams, players, weight: hit[2] });
    }
    if (items.length) useGm.getState().postNews(items);
  });
}
