/**
 * The trade deadline, as the league lives it: three weeks of buyers and
 * sellers sorting themselves out and rumours flying, a handful of early
 * deals, then deadline day itself, 9 a.m. to the 3 p.m. ET buzzer, with
 * about 20 trades (the NHL's last few deadline days averaged 22; 2026 had 20,
 * moving 33 players), most of them in the last couple of hours.
 *
 * Real rules modelled:
 *  - Salary retention: a club may keep up to 50% of a traded player's cap
 *    hit, for the rest of his contract, on no more than three contracts at a
 *    time. (The 2025 CBA also bars re-retaining a contract within 75
 *    regular-season days; with trading shut after the deadline, that can't
 *    come up here.)
 *  - No-move and no-trade clauses: a player with a no-move clause has to
 *    agree to go (most don't, unless it's to a contender); one with a no-trade
 *    clause sometimes blocks a move.
 *  - Every deal is cap-legal for the buyer: the seller retains salary, a
 *    third club takes a further quarter for a pick (a three-way "double
 *    retention" trade), or salary comes back the other way.
 *  - Contenders pay a premium on deadline day (more in the last two hours),
 *    bubble clubs a little.
 */
import { yearsSigned } from "../contracts.ts";
import type { LeaguePlayer } from "../roster.ts";
import type { TeamRecord } from "./types.ts";
import { valueOfPlayer, playerTradeValue, pickValue, type DraftPickAsset } from "../trades.ts";
import { retentionCost, BROKER_SHARE } from "../tradeMarket.ts";
import { Rng } from "../sim/rng.ts";

export type Stance = "buyer" | "bubble" | "seller";
export type Group = "F" | "D" | "G";
const groupOf = (pos: string): Group => (pos === "G" ? "G" : pos === "D" ? "D" : "F");
export const GROUP_WORDS: Record<Group, string> = { F: "a forward", D: "a defenceman", G: "a goalie" };

export interface TeamStance { tri: string; conf: string; stance: Stance; rank: number; back: number; room: number; need: Group }

/** The deadline's window: rumours and early deals start this many days out. */
export const DESK_WINDOW = 21;
/** Deadline day runs from 9 a.m. to the 3 p.m. buzzer, an hour at a time. */
export const OPEN_HOUR = 9;
export const CLOSE_HOUR = 15;
export const RETAIN_MAX = 0.5;
export const RETAIN_SLOTS = 3;

export const hourLabel = (h: number, m = 0) => `${h > 12 ? h - 12 : h}:${String(m).padStart(2, "0")} ${h >= 12 ? "p.m." : "a.m."}`;

/**
 * Buyers, sellers and the bubble: each conference's top eight are in a
 * playoff spot; clubs well clear buy, clubs well out sell, the rest wait.
 */
export function teamStances(
  teams: { tri: string; conference: string }[], records: Record<string, TeamRecord>,
  room: (tri: string) => number, rosters: Map<string, LeaguePlayer[]>,
): TeamStance[] {
  const pct = (t: string) => { const r = records[t]; return r && r.gp ? r.pts / (2 * r.gp) : 0.5; };
  const out: TeamStance[] = [];
  const strength = (ps: LeaguePlayer[], g: Group) => { const top = ps.filter((p) => groupOf(p.pos) === g).sort((a, b) => b.overall - a.overall).slice(0, g === "F" ? 9 : g === "D" ? 6 : 1); return top.length ? top.reduce((s, p) => s + p.overall, 0) / top.length : 0; };
  const league: Record<Group, number> = { F: 0, D: 0, G: 0 };
  for (const g of ["F", "D", "G"] as Group[]) { const v = [...rosters.values()].map((ps) => strength(ps, g)); league[g] = v.reduce((a, b) => a + b, 0) / Math.max(1, v.length); }
  for (const conf of [...new Set(teams.map((t) => t.conference))]) {
    const ranked = teams.filter((t) => t.conference === conf).sort((a, b) => pct(b.tri) - pct(a.tri));
    const eighth = pct(ranked[Math.min(7, ranked.length - 1)].tri);
    ranked.forEach((t, i) => {
      const gp = records[t.tri]?.gp ?? 0;
      const back = Math.round((eighth - pct(t.tri)) * 2 * gp); // points back of the last playoff spot (negative: clear of it)
      const stance: Stance = (i < 6 && back <= -4) || back <= -8 ? "buyer" : i >= 11 || back >= 9 ? "seller" : "bubble";
      const ps = rosters.get(t.tri) ?? [];
      let need: Group = "F", gap = -Infinity;
      for (const g of ["F", "D", "G"] as Group[]) { const d = (league[g] - strength(ps, g)) * (g === "G" ? 0.8 : 1); if (d > gap) { gap = d; need = g; } }
      out.push({ tri: t.tri, conf, stance, rank: i + 1, back, room: room(t.tri), need });
    });
  }
  return out;
}

export interface Chip { p: LeaguePlayer; heat: number; expiring: boolean }

/** Trade bait: sellers' rentals (pending free agents) and veterans worth a pick or a prospect. */
export function tradeBait(players: LeaguePlayer[], stances: TeamStance[], you: string | null): Chip[] {
  const st = new Map(stances.map((s) => [s.tri, s]));
  const out: Chip[] = [];
  const byTeam = new Map<string, LeaguePlayer[]>();
  for (const p of players) if (p.team) (byTeam.get(p.team) ?? byTeam.set(p.team, []).get(p.team)!).push(p);
  for (const [tri, ps] of byTeam) {
    const s = st.get(tri);
    if (!s || tri === you || s.stance === "buyer") continue;
    const bubble = s.stance === "bubble";
    const goalies = ps.filter((p) => p.pos === "G");
    const starter = goalies.sort((a, b) => b.overall - a.overall)[0]?.id;
    for (const p of ps) {
      if (p.overall < 68 || p.id === starter || !p.contract) continue;
      if (p.pos === "G" && goalies.length <= 2) continue; // a seller keeps two goalies (one may have gone earlier in the season)
      const expiring = yearsSigned(p.contract) <= 1 && p.contract.expiryStatus === "UFA";
      const vet = (p.age ?? 27) >= 30 && p.overall >= 74 && yearsSigned(p.contract) <= 3;
      if (!expiring && !vet) continue;
      if (bubble && p.overall >= 85) continue; // a club still in the race keeps its stars
      const star = p.overall >= 90 ? 0.3 : 1; // stars rarely move at the deadline
      const heat = valueOfPlayer(p) * (expiring ? 1.25 : 0.8) * (bubble ? 0.45 : 1) * star * (p.contract.clause === "NMC" ? 0.4 : p.contract.clause === "NTC" ? 0.8 : 1);
      out.push({ p, heat, expiring });
    }
  }
  return out.sort((a, b) => b.heat - a.heat);
}

/** Retention comes in round numbers: a quarter or half of his cap hit. */
export function retainShare(needed: number): number { return needed <= 0 ? 0 : needed <= 0.25 ? 0.25 : RETAIN_MAX; }

/** What a prospect is worth on the deadline market: the best are worth about a first-round pick and a bit (34 is a first). */
export function prospectPrice(ovr: number, age: number, pot: number): number { return Math.min(45, playerTradeValue(ovr, age, pot) * 0.4); }

/** What a buyer pays at the deadline: rentals go cheap, players with term cost more. */
export function deadlinePrice(c: Chip): number { return valueOfPlayer(c.p) * (c.expiring ? 0.55 : 0.8); }

export interface DeskDeal {
  id: string;
  year: number;
  day: number;
  hour: number; // 0 = before deadline day
  minute: number;
  seller: string;
  buyer: string;
  player: { id: number; name: string; pos: string; age: number; ovr: number; capHit: number; expiring: boolean };
  back: { id: number; name: string; pos: string; ovr: number; kind: "player" | "prospect"; capHit?: number }[];
  picks: { id: string; label: string }[];
  retained: number; // share of his cap hit the seller keeps (0-0.5)
  broker?: { tri: string; share: number; pick: { id: string; label: string } | null }; // a third club keeps this share of his original cap hit, for the buyer's pick
  value: { sent: number; got: number }; // the seller's view: player value out, return in
}

export interface DeskProspect { id: number; name: string; pos: string; team: string; ovr: number; pot: number; age: number }

export interface DealContext {
  players: LeaguePlayer[];
  prospects: DeskProspect[]; // pipeline prospects (rights can be traded)
  minors: Set<number>;
  picks: DraftPickAsset[];
  pickOwner: (id: string, orig: string) => string;
  capUsed: (tri: string) => number;
  /** The buyer's cap after a deal, with its roster refilled from the minors as it would be (when the caller can work it out). */
  capAfter?: (tri: string, add: { p: LeaguePlayer; hit: number }, remove: number[]) => number;
  cap: number;
  stances: TeamStance[];
  retainedCount: (tri: string) => number;
  moved: Set<number>; // players already dealt this deadline
  done: DeskDeal[]; // this deadline's deals so far
  you: string | null;
  year: number;
  day: number;
}

/** What a buyer pays over the price: contenders a premium on deadline day (more in its last two hours), bubble clubs a little; nothing in the weeks before. */
export function deadlinePremium(stance: string, hour: number): number {
  return 1 + (hour > 0 ? (stance === "buyer" ? 0.12 : 0.05) + (hour >= CLOSE_HOUR - 2 ? 0.06 : 0) : 0);
}

const ROUND = ["1st", "2nd", "3rd", "4th", "5th", "6th", "7th"];
type Asset = { kind: "pick"; pick: DraftPickAsset; v: number } | { kind: "player"; p: LeaguePlayer; v: number } | { kind: "prospect"; q: DeskProspect; v: number };

function pack(pool: Asset[], target: number): Asset[] | null {
  const out: Asset[] = [];
  let left = target;
  const avail = [...pool];
  for (let i = 0; i < 3 && left > target * 0.12; i++) {
    let bi = -1, be = Infinity;
    for (let j = 0; j < avail.length; j++) { const v = avail[j].v; if (v > left * 1.2 + 1) continue; const e = Math.abs(left - v); if (e < be) { be = e; bi = j; } }
    if (bi < 0) break;
    out.push(avail[bi]); left -= avail[bi].v; avail.splice(bi, 1);
  }
  const got = out.reduce((s, a) => s + a.v, 0);
  return got >= target * 0.85 ? out : null;
}

/**
 * One deadline deal: a seller's piece of trade bait to the buyer who wants
 * him most and can fit him, paid for in picks and prospects. Null if no deal
 * can be made right now.
 */
export function makeDeadlineDeal(ctx: DealContext, rng: Rng, hour: number, opts?: { chip?: LeaguePlayer; buyers?: string[]; discount?: number }): DeskDeal | null {
  // a forced deal (a holdout going to one of the clubs he'd accept) or the hottest trade bait
  const forced = opts?.chip ? [{ p: opts.chip, heat: 1, expiring: !!opts.chip.contract && yearsSigned(opts.chip.contract) <= 1 && opts.chip.contract.expiryStatus === "UFA" }] : null;
  const bait = forced ?? tradeBait(ctx.players.filter((p) => !ctx.moved.has(p.id)), ctx.stances, ctx.you).slice(0, 30);
  if (!bait.length) return null;
  const st = new Map(ctx.stances.map((s) => [s.tri, s]));
  for (let tries = 0; tries < 6; tries++) {
    // the hotter the name, the likelier he goes
    const total = bait.reduce((s, c) => s + c.heat, 0);
    let r = rng.next() * total, chip = bait[0];
    for (const c of bait) { r -= c.heat; if (r <= 0) { chip = c; break; } }
    const p = chip.p, seller = p.team;
    const hit = p.contract!.capHit;
    const g = groupOf(p.pos);
    // buyers who need him most, then the bubble teams taking a swing
    // a contender makes three deadline deals at most, a bubble team one; nobody adds a goalie he doesn't need, or two
    const bought = (tri: string) => ctx.done.filter((d) => d.buyer === tri).length;
    const buyers = ctx.stances.filter((s) => s.tri !== seller && s.tri !== ctx.you && (opts?.buyers ? opts.buyers.includes(s.tri) : (s.stance === "buyer" || (s.stance === "bubble" && rng.chance(0.3))))
      && (!!opts?.buyers || bought(s.tri) < (s.stance === "buyer" ? 3 : 1))
      && (!!opts?.buyers || p.pos !== "G" || (s.need === "G" && !ctx.done.some((d) => d.buyer === s.tri && d.player.pos === "G"))))
      .map((s) => ({ s, score: (s.need === g ? 2 : 0) + (s.stance === "buyer" ? 1 : 0) + Math.min(2, s.room / 3_000_000) + rng.next() * 1.5 }))
      .sort((a, b) => b.score - a.score);
    for (const { s: b } of buyers.slice(0, 4)) {
      // clauses: a no-move player only waives for a contender; a no-trade list blocks some moves
      if (!opts?.buyers && p.contract!.clause === "NMC" && (b.stance !== "buyer" || rng.chance(0.5))) continue;
      if (!opts?.buyers && p.contract!.clause === "NTC" && rng.chance(0.25)) continue;
      const room = ctx.cap - ctx.capUsed(b.tri);
      let retained = 0;
      let need = hit - room;
      const back: Asset[] = [];
      if (need > 0 && ctx.retainedCount(seller) < RETAIN_SLOTS) {
        retained = retainShare(need / hit);
        need -= hit * retained;
      }
      // still too much: a third club keeps another quarter, for one of the buyer's picks
      let broker: DeskDeal["broker"] | undefined;
      if (need > 0) {
        const kept = Math.round((hit * BROKER_SHARE) / 2_500) * 2_500;
        const mid = ctx.stances.filter((s) => s.tri !== seller && s.tri !== b.tri && s.tri !== ctx.you && s.stance !== "buyer" && s.room >= kept && ctx.retainedCount(s.tri) < RETAIN_SLOTS
          && !ctx.done.some((d) => d.broker?.tri === s.tri)).sort((x, y) => y.room - x.room)[0];
        const cost = retentionCost(kept, p.contract!.yearsRemaining);
        const fee = mid ? ctx.picks.filter((pk) => pk.round >= 2 && pk.round <= 6 && ctx.pickOwner(pk.id, pk.originalTeam) === b.tri && pickValue(pk.round, pk.slot) >= cost).sort((x, y) => pickValue(x.round, x.slot) - pickValue(y.round, y.slot))[0] : undefined;
        if (mid && fee && kept >= need) {
          broker = { tri: mid.tri, share: BROKER_SHARE, pick: { id: fee.id, label: `${fee.year} ${ROUND[fee.round - 1]}${fee.originalTeam !== b.tri ? ` (from ${fee.originalTeam})` : ""}` } };
          need -= kept;
        }
      }
      if (need > 0) {
        // salary going back: the buyer's cheapest-value player who clears the gap (off the NHL roster:
        // a minor-leaguer's salary doesn't count against the cap, so sending him clears nothing)
        const dump = ctx.players.filter((x) => x.team === b.tri && !ctx.moved.has(x.id) && !ctx.minors.has(x.id) && x.pos !== "G" && (x.contract?.capHit ?? 0) >= need && x.overall < p.overall)
          .sort((x, y) => valueOfPlayer(x) - valueOfPlayer(y))[0];
        if (!dump) continue;
        back.push({ kind: "player", p: dump, v: valueOfPlayer(dump) * 0.5 });
      }
      const keptShare = retained + (broker ? broker.share : 0);
      if (ctx.capAfter && ctx.capAfter(b.tri, { p, hit: hit * (1 - keptShare) }, back.flatMap((a) => (a.kind === "player" ? [a.p.id] : []))) > ctx.cap + 1) continue;
      const premium = deadlinePremium(b.stance, hour);
      const price = (forced ? valueOfPlayer(p) * 0.8 : deadlinePrice(chip) * premium) * (opts?.discount ?? 1) * (1 + retained * 0.4) - back.reduce((s, a) => s + a.v, 0); // retained salary costs extra
      const pool: Asset[] = [];
      for (const pk of ctx.picks) if (pk.round <= 5 && pk.id !== broker?.pick?.id && ctx.pickOwner(pk.id, pk.originalTeam) === b.tri) pool.push({ kind: "pick", pick: pk, v: pickValue(pk.round, pk.slot) });
      const theirPros = ctx.prospects.filter((q) => q.team === b.tri && !ctx.moved.has(q.id)).sort( // rights picked up earlier today aren't flipped
        (x, y) => y.pot - x.pot);
      for (const q of theirPros.slice(1, 8)) pool.push({ kind: "prospect", q, v: prospectPrice(q.ovr, q.age, q.pot) }); // never their best prospect
      for (const x of ctx.players) if (x.team === b.tri && ctx.minors.has(x.id) && (x.age ?? 30) <= 24 && !ctx.moved.has(x.id) && !back.some((a) => a.kind === "player" && a.p.id === x.id)) pool.push({ kind: "player", p: x, v: prospectPrice(x.overall, x.age ?? 22, x.potential ?? x.overall) });
      const paid = price > 1.5 ? pack(pool, price * (0.92 + rng.next() * 0.16)) : [];
      if (!paid) continue;
      const all = [...back, ...paid];
      const minute = hour === 0 ? 0 : hour === CLOSE_HOUR - 1 ? rng.int(0, 59) : rng.int(0, 59);
      return {
        id: `dl-${ctx.year}-${ctx.day}-${hour}-${p.id}`, year: ctx.year, day: ctx.day, hour, minute, seller, buyer: b.tri,
        player: { id: p.id, name: p.name, pos: p.pos, age: p.age ?? 27, ovr: p.overall, capHit: hit, expiring: chip.expiring },
        back: all.flatMap((a): DeskDeal["back"] => a.kind === "player" ? [{ id: a.p.id, name: a.p.name, pos: a.p.pos, ovr: a.p.overall, kind: "player" as const, capHit: a.p.contract?.capHit }]
          : a.kind === "prospect" ? [{ id: a.q.id, name: a.q.name, pos: a.q.pos, ovr: a.q.ovr, kind: "prospect" as const }] : []),
        picks: all.flatMap((a) => (a.kind === "pick" ? [{ id: a.pick.id, label: `${a.pick.year} ${ROUND[a.pick.round - 1]}${a.pick.originalTeam !== b.tri ? ` (from ${a.pick.originalTeam})` : ""}` }] : [])),
        retained, ...(broker ? { broker } : {}), value: { sent: valueOfPlayer(p), got: all.reduce((s, a) => s + a.v, 0) },
      };
    }
    void st;
  }
  return null;
}

/** "Edmonton acquire Name (C) from Chicago for a 2027 2nd and prospect X; Chicago retain 50%." */
export function dealLine(d: DeskDeal, name: (tri: string) => string): string {
  const parts = [...d.picks.map((p) => `a ${p.label}-round pick`), ...d.back.map((b) => (b.kind === "prospect" ? `the rights to prospect ${b.name}` : `${b.name} (${b.pos})`))];
  const ret = (d.retained ? `; the ${name(d.seller)} retain ${Math.round(d.retained * 100)}% of his salary` : "")
    + (d.broker ? `; in a three-way deal the ${name(d.broker.tri)} keep another ${Math.round(d.broker.share * 100)}%${d.broker.pick ? ` for a ${d.broker.pick.label}-round pick` : ""}` : "");
  return `The ${name(d.buyer)} acquire ${d.player.name} (${d.player.pos}, ${d.player.ovr}) from the ${name(d.seller)} for ${parts.length ? list(parts) : "future considerations"}${ret}.`;
}
const list = (xs: string[]) => (xs.length <= 1 ? xs.join("") : `${xs.slice(0, -1).join(", ")} and ${xs[xs.length - 1]}`);

/** How many deals happen in each hour of deadline day (9-10 a.m. through 2-3 p.m.), most at the end. */
export function deadlineDayPlan(year: number): number[] {
  const rng = new Rng(year * 7477 + 3);
  const total = 17 + rng.int(0, 7); // about 20
  const weights = [0.06, 0.08, 0.11, 0.14, 0.23, 0.38];
  const counts = weights.map((w) => Math.floor(total * w));
  let left = total - counts.reduce((a, b) => a + b, 0);
  for (let i = counts.length - 1; left > 0; i--, left--) counts[(i + counts.length) % counts.length]++;
  return counts;
}
/** Days (relative to the deadline) with an early deal, in the two weeks before. */
export function earlyDealDays(year: number): number[] {
  const rng = new Rng(year * 8191 + 5);
  const days: number[] = [];
  for (let d = -14; d <= -1; d++) if (rng.chance(d >= -3 ? 0.65 : 0.35)) days.push(d);
  return days;
}

// ---- rumours ---------------------------------------------------------------

export interface Rumour { id: string; day: number; who: string; text: string; tri: string[]; playerId?: number }
/** The insiders (fictional). */
const INSIDERS = ["Dana Kowalski", "Marc Pelletier", "Rob Lindqvist", "Jess Haldane", "Tom Okafor"];

/** A day's rumours: who's selling, who's shopping, the asking prices, the clauses. */
export function rumoursFor(day: number, stances: TeamStance[], bait: Chip[], name: (tri: string) => string, you: string | null, yours: Chip[], rng: Rng, year: number): Rumour[] {
  const out: Rumour[] = [];
  const n = 1 + (rng.chance(0.55) ? 1 : 0);
  const fmt = (x: number) => `$${(x / 1e6).toFixed(x >= 1e7 ? 1 : 2).replace(/\.?0+$/, "")}M`;
  for (let i = 0; i < n; i++) {
    const who = INSIDERS[rng.int(0, INSIDERS.length - 1)];
    const kind = rng.next();
    const chip = bait[Math.min(bait.length - 1, Math.floor(rng.next() * rng.next() * Math.min(12, bait.length)))];
    const buyers = stances.filter((s) => s.stance === "buyer" && s.tri !== you);
    const id = `rm-${year}-${day}-${i}`;
    if (kind < 0.35 && chip) {
      const c = chip.p.contract!;
      out.push({ id, day, who, playerId: chip.p.id, tri: [chip.p.team], text: `The ${name(chip.p.team)} are taking calls on ${chip.p.name} (${chip.p.pos}, ${chip.p.age}), ${chip.expiring ? `a pending free agent at ${fmt(c.capHit)}` : `${fmt(c.capHit)} for ${c.yearsRemaining} more season${c.yearsRemaining > 1 ? "s" : ""}`}.` });
    } else if (kind < 0.55 && buyers.length) {
      const b = buyers[rng.int(0, buyers.length - 1)];
      out.push({ id, day, who, tri: [b.tri], text: `The ${name(b.tri)} are shopping for ${GROUP_WORDS[b.need]} before the deadline, with ${b.room > 0 ? `${fmt(b.room)} in cap space` : "no cap space, so salary would have to go back"}.` });
    } else if (kind < 0.7 && chip) {
      const price = deadlinePrice(chip);
      const ask = price >= 30 ? "a first-round pick and a prospect" : price >= 18 ? "a first-round pick" : price >= 10 ? "a second-round pick" : "a mid-round pick";
      out.push({ id, day, who, playerId: chip.p.id, tri: [chip.p.team], text: `The asking price for ${chip.p.name}: ${ask}${chip.p.contract!.capHit > 3_000_000 ? ", and the " + name(chip.p.team) + " are willing to retain salary" : ""}.` });
    } else if (kind < 0.8 && chip && chip.p.contract!.clause !== "none") {
      out.push({ id, day, who, playerId: chip.p.id, tri: [chip.p.team], text: `${chip.p.name} has a ${chip.p.contract!.clause === "NMC" ? "no-move clause; he'd only waive it for a contender" : "no-trade list, which limits where the " + name(chip.p.team) + " can send him"}.` });
    } else if (kind < 0.9 && you && yours.length) {
      const y = yours[rng.int(0, Math.min(2, yours.length - 1))];
      out.push({ id, day, who, playerId: y.p.id, tri: [you], text: `Contenders have been calling the ${name(you)} about ${y.p.name}${y.expiring ? ", who's in the last year of his deal" : ""}.` });
    } else if (chip) {
      const b = buyers.filter((s) => s.need === groupOf(chip.p.pos))[0] ?? buyers[0];
      if (b) out.push({ id, day, who, playerId: chip.p.id, tri: [b.tri, chip.p.team], text: `The ${name(b.tri)} are among the teams with interest in ${chip.p.name}.` });
    }
  }
  return out;
}
