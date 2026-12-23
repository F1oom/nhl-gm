/**
 * Plays the break's event. The 4 Nations and Olympic games are full 5-on-5
 * hockey through the game engine, with each tournament's overtime rules (so
 * any of them can be watched, replayed from its seed); the 3-on-3 All-Star
 * tournament runs on a simple scoring model, with the skills competition the
 * night before.
 */
import { count } from "./words.ts";
import type { LeaguePlayer, LeagueTeam } from "./roster.ts";
import { buildSimTeam } from "./roster.ts";
import { simulateGame, PLAYOFF_OT, type SimTeam, type OvertimeRules } from "./sim/engine.ts";
import type { SimResult } from "./sim/events.ts";
import {
  fillerPlayer, nationName, olympicGroups, worldCupGroups, table, simThreeOnThree, skillsCompetition,
  type BreakInfo, type IntlTeam, type Filler, type IntlGame, type IntlLine, type SkillResult, type Stage,
} from "./intl.ts";

export interface BreakRecord extends BreakInfo {
  day: number; // season day of the break
  teams: IntlTeam[];
  fillers: Filler[];
  played: boolean;
  games: IntlGame[];
  groups?: Record<string, string[]>;
  stats: Record<number, IntlLine>;
  podium: string[]; // gold, silver, bronze (Olympics); champion, runner-up otherwise
  mvp?: { id: number; name: string; nation: string; detail: string };
  goalie?: { id: number; name: string; nation: string; detail: string };
  skills?: SkillResult[];
  injured?: number[]; // NHL players hurt in the tournament
}

const seedOf = (year: number, i: number) => ((year * 7919 + i * 104729) >>> 0) || 1;

/** Everyone who can play in the event: NHL players (with their ratings now) plus the domestic fillers. */
function rosterPlayers(rec: BreakRecord, players: LeaguePlayer[]): Map<number, LeaguePlayer> {
  const byId = new Map(players.map((p) => [p.id, p]));
  for (const f of rec.fillers) byId.set(f.id, fillerPlayer(f));
  return byId;
}

function simTeams(rec: BreakRecord, byId: Map<number, LeaguePlayer>): Map<string, SimTeam> {
  const out = new Map<string, SimTeam>();
  for (const t of rec.teams) {
    const ps = t.players.map((id) => byId.get(id)).filter((p): p is LeaguePlayer => !!p).map((p) => ({ ...p, team: t.code, injury: undefined }));
    out.set(t.code, buildSimTeam(ps, { tri: t.code, name: t.name } as LeagueTeam));
  }
  return out;
}

/**
 * Overtime by tournament and stage. 4 Nations (2025): 10 minutes of 3-on-3 and
 * a shootout in the round robin; NHL playoff overtime (20-minute 5-on-5 periods
 * until a goal) in the final. Olympics (IIHF, 2026): 5 minutes of 3-on-3 and a
 * five-round shootout in the groups; 10 minutes of 3-on-3 and a shootout in the
 * qualification games, quarterfinals, semifinals and bronze game; 20-minute
 * 3-on-3 periods until a goal for gold.
 */
export function overtimeFor(kind: BreakRecord["kind"], stage: Stage): OvertimeRules {
  // World Cup: playoff overtime in every elimination game (announced for the semifinals and final); the round robin is assumed to follow the 4 Nations
  if (kind === "worldcup") return stage === "group" ? { length: 600, skaters: 3, untilGoal: false, shootoutRounds: 3 } : PLAYOFF_OT;
  if (kind === "fournations") return stage === "final" ? PLAYOFF_OT : { length: 600, skaters: 3, untilGoal: false, shootoutRounds: 3 };
  if (stage === "group") return { length: 300, skaters: 3, untilGoal: false, shootoutRounds: 5 };
  if (stage === "gold") return { length: 1200, skaters: 3, untilGoal: true, shootoutRounds: 0 };
  return { length: 600, skaters: 3, untilGoal: false, shootoutRounds: 5 };
}

/** Replay one 4 Nations / Olympic game exactly (for watching). */
export function replayGame(rec: BreakRecord, gameId: string, players: LeaguePlayer[]): SimResult | null {
  const g = rec.games.find((x) => x.id === gameId);
  if (!g || rec.kind === "allstar") return null;
  const teams = simTeams(rec, rosterPlayers(rec, players));
  return simulateGame(teams.get(g.home)!, teams.get(g.away)!, g.seed, undefined, 1, overtimeFor(rec.kind, g.stage));
}

/** Play the whole event. Pure: returns the finished record. */
export function playBreak(rec: BreakRecord, players: LeaguePlayer[], nationFor: (id: number) => string = () => ""): BreakRecord {
  const byId = rosterPlayers(rec, players);
  const stats: Record<number, IntlLine> = {};
  const line = (id: number) => (stats[id] ??= [0, 0, 0, 0, 0]);
  const games: IntlGame[] = [];
  let n = 0;
  const strength = (code: string) => {
    const t = rec.teams.find((x) => x.code === code)!;
    return t.players.map((id) => byId.get(id)?.overall ?? 60).sort((a, b) => b - a).slice(0, 18).reduce((s, x) => s + x, 0);
  };

  let podium: string[] = [];
  let groups: Record<string, string[]> | undefined;
  let skills: SkillResult[] | undefined;

  if (rec.kind === "allstar") {
    const side = (code: string) => {
      const t = rec.teams.find((x) => x.code === code)!;
      const ps = t.players.map((id) => byId.get(id)!).filter(Boolean);
      const off = (p: LeaguePlayer) => (p.skater ? (p.skater.offensiveIQ + p.skater.shooting + p.skater.finishing + p.skater.speed) / 4 : 0);
      const gs = ps.filter((p) => p.pos === "G");
      return { code, skaters: ps.filter((p) => p.pos !== "G").map((p) => ({ id: p.id, off: off(p) })), goalie: gs.length ? gs.reduce((s, g) => s + g.overall, 0) / gs.length : 75, gids: gs.map((g) => g.id) };
    };
    const play = (stage: Stage, h: string, a: string, minutes: number) => {
      const seed = seedOf(rec.year, n);
      const H = side(h), A = side(a);
      const r = simThreeOnThree(H, A, minutes, seed, stage === "final");
      games.push({ id: `G${n++}`, stage, home: h, away: a, hg: r.hg, ag: r.ag, end: r.end, seed, goals: r.goals });
      for (const id of [...H.skaters.map((s) => s.id), ...A.skaters.map((s) => s.id), ...H.gids, ...A.gids]) line(id)[0]++;
      for (const [s, as] of r.goals) { line(s)[1]++; if (as) line(as)[2]++; }
    };
    const codes = rec.teams.map((t) => t.code);
    // four five-minute games each (ties stand), then a ten-minute final for the top two
    for (let i = 0; i < codes.length; i++) for (let j = i + 1; j < codes.length; j++) play("rr", codes[i], codes[j], 5);
    const t = table(codes, games, true);
    play("final", t[0].code, t[1].code, 10);
    const fin = games[games.length - 1];
    podium = fin.hg > fin.ag ? [fin.home, fin.away] : [fin.away, fin.home];
    // the skills competition: ten players 25 or younger (All-Stars first, then the league's best young players)
    const asEntrant = (p: LeaguePlayer, nation: string) => ({ id: p.id, name: p.name, nation, pos: p.pos, age: p.age, sk: p.skater as unknown as Record<string, number> | null, gk: p.goalie as unknown as Record<string, number> | null });
    const allStars = rec.teams.flatMap((tm) => tm.players.map((id) => byId.get(id)!).filter(Boolean).map((p) => asEntrant(p, tm.code)));
    const young = allStars.filter((e) => e.sk && (e.age ?? 30) <= 25);
    const extra = players.filter((p) => p.skater && (p.age ?? 30) <= 25 && p.team && p.team !== "FA" && !young.some((y) => y.id === p.id))
      .sort((a, b) => b.overall - a.overall).slice(0, Math.max(0, 10 - young.length)).map((p) => asEntrant(p, nationFor(p.id)));
    skills = skillsCompetition([...young, ...extra], allStars.filter((e) => e.gk), seedOf(rec.year, 999));
  } else {
    const teams = simTeams(rec, byId);
    const play = (stage: Stage, h: string, a: string, group?: string) => {
      const seed = seedOf(rec.year, n);
      const r = simulateGame(teams.get(h)!, teams.get(a)!, seed, undefined, 1, overtimeFor(rec.kind, stage));
      const goals: [number, number, number][] = [];
      for (const e of r.events) if (e.type === "goal") goals.push([e.scorer, e.assists[0] ?? 0, e.team === h ? 0 : 1]);
      games.push({ id: `G${n++}`, stage, group, home: h, away: a, hg: r.final.home, ag: r.final.away, end: r.endedIn, seed, goals });
      for (const box of [r.home, r.away]) {
        for (const s of box.skaters) { const l = line(s.id); l[0]++; l[1] += s.goals; l[2] += s.assists; }
        for (const g of box.goalies) if (g.toiSeconds > 0) { const l = line(g.id); l[0]++; l[3] += g.shotsAgainst; l[4] += g.saves; }
      }
      return r.final.home > r.final.away ? h : a;
    };
    const seeded = [...rec.nations].sort((x, y) => strength(y) - strength(x));
    if (rec.kind === "worldcup") {
      groups = worldCupGroups(rec.nations, strength);
      for (const [g, cs] of Object.entries(groups)) for (let i = 0; i < cs.length; i++) for (let j = i + 1; j < cs.length; j++) play("group", cs[i], cs[j], g);
      const A = table(groups.A, games.filter((x) => x.group === "A")), B = table(groups.B, games.filter((x) => x.group === "B"));
      // second v third in each group, in that group's city; the winners get byes to the semifinals in Edmonton
      const qa = play("qf", A[1].code, A[2].code, "A"), qb = play("qf", B[1].code, B[2].code, "B");
      const sfPairs: [string, string][] = [[A[0].code, qb], [B[0].code, qa]];
      const sf = sfPairs.map(([h, a]) => play("sf", h, a));
      const champ = play("final", sf[0], sf[1]);
      podium = [champ, champ === sf[0] ? sf[1] : sf[0]];
    } else if (rec.kind === "fournations") {
      for (let i = 0; i < seeded.length; i++) for (let j = i + 1; j < seeded.length; j++) play("rr", seeded[i], seeded[j]);
      const t = table(seeded, games);
      const champ = play("final", t[0].code, t[1].code);
      podium = [champ, champ === t[0].code ? t[1].code : t[0].code, t[2].code];
    } else {
      groups = olympicGroups(seeded);
      for (const [g, cs] of Object.entries(groups)) for (let i = 0; i < cs.length; i++) for (let j = i + 1; j < cs.length; j++) play("group", cs[i], cs[j], g);
      // rank all twelve: group winners, then seconds, thirds, fourths (each by record)
      const tables = Object.entries(groups).map(([g, cs]) => table(cs, games.filter((x) => x.group === g)));
      const tier = (k: number) => tables.map((t) => t[k]).sort((x, y) => y.pts - x.pts || (y.gf - y.ga) - (x.gf - x.ga) || y.gf - x.gf).map((r) => r.code);
      const rank = [...tier(0), ...tier(1), ...tier(2), ...tier(3)];
      const q = [play("qual", rank[4], rank[11]), play("qual", rank[5], rank[10]), play("qual", rank[6], rank[9]), play("qual", rank[7], rank[8])];
      const qf = [play("qf", rank[0], q[3]), play("qf", rank[1], q[2]), play("qf", rank[2], q[1]), play("qf", rank[3], q[0])];
      // semifinals are reseeded: the best remaining team (by the 1-12 ranking) plays the worst, second plays third
      const left = [...qf].sort((x, y) => rank.indexOf(x) - rank.indexOf(y));
      const sfPairs: [string, string][] = [[left[0], left[3]], [left[1], left[2]]];
      const sf = sfPairs.map(([h, a]) => play("sf", h, a));
      const losers = sfPairs.map(([h, a], i) => (sf[i] === h ? a : h));
      const bronze = play("bronze", losers[0], losers[1]);
      const gold = play("gold", sf[0], sf[1]);
      podium = [gold, gold === sf[0] ? sf[1] : sf[0], bronze];
    }
  }

  // honours: the leading scorer (on the champion when tied) and the best goalie
  const nationOfId = new Map(rec.teams.flatMap((t) => t.players.map((id) => [id, t.code] as const)));
  const nameOf = (id: number) => byId.get(id)?.name ?? `#${id}`;
  const skaterLines = Object.entries(stats).map(([id, l]) => ({ id: Number(id), l })).filter((x) => byId.get(x.id)?.pos !== "G");
  const top = skaterLines.sort((a, b) => (b.l[1] + b.l[2]) - (a.l[1] + a.l[2]) || b.l[1] - a.l[1] || (nationOfId.get(b.id) === podium[0] ? 1 : 0) - (nationOfId.get(a.id) === podium[0] ? 1 : 0))[0];
  const mvp = top ? { id: top.id, name: nameOf(top.id), nation: nationOfId.get(top.id) ?? "", detail: `${top.l[1]}G ${top.l[2]}A in ${count(top.l[0], "game")}` } : undefined;
  let goalie: BreakRecord["goalie"];
  if (rec.kind !== "allstar") {
    const gl = Object.entries(stats).map(([id, l]) => ({ id: Number(id), l })).filter((x) => byId.get(x.id)?.pos === "G" && x.l[0] >= 2 && x.l[3] > 0)
      .sort((a, b) => b.l[4] / b.l[3] - a.l[4] / a.l[3])[0];
    if (gl) goalie = { id: gl.id, name: nameOf(gl.id), nation: nationOfId.get(gl.id) ?? "", detail: `${(gl.l[4] / gl.l[3]).toFixed(3).replace(/^0/, "")} SV% in ${count(gl.l[0], "game")}` };
  }
  return { ...rec, played: true, games, groups, stats, podium, mvp, goalie, skills };
}

/** "Canada beat Sweden 3-2 (OT)" */
export function gameLine(g: IntlGame): string {
  if (g.hg === g.ag) return `${nationName(g.away)} and ${nationName(g.home)} tie ${g.hg}-${g.ag}`;
  const hw = g.hg > g.ag;
  const w = nationName(hw ? g.home : g.away), l = nationName(hw ? g.away : g.home);
  return `${w} beat ${l} ${Math.max(g.hg, g.ag)}-${Math.min(g.hg, g.ag)}${g.end === "REG" ? "" : ` (${g.end})`}`;
}
