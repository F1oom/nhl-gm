/**
 * The rating engine — the heart of how players are evaluated.
 *
 * Design borrows deliberately from two games:
 *
 *  • EA SPORTS NHL (FIFA/FC lineage): a legible position-weighted OVERALL on a
 *    ~0–99 scale, backed by a rich set of hand-scouted attributes. We use EA's
 *    attributes directly — they measure skating, physicality and defense that
 *    raw stats can't.
 *
 *  • Football Manager: a hidden development model. Each player carries a
 *    CURRENT ABILITY (CA) and a POTENTIAL ABILITY (PA, the ceiling), plus
 *    hidden mental attributes (consistency, durability, work ethic) that drive
 *    how they grow toward that ceiling. We surface a clean overall like EA, but
 *    the CA/PA + hidden layer underneath is pure FM.
 *
 *  • Live NHL stats are the third input: they nudge a player's EA baseline up or
 *    down for current-season form, regressed hard for small samples, so the
 *    league reflects *this* season instead of EA's preseason snapshot.
 *
 * Priority of inputs:  EA attributes (when matched)  ➜  live-stat form adjust
 *                      falling back to  stat-derived ratings (depth players EA
 *                      doesn't publish).
 */
import type { SkaterAttributes, GoalieAttributes, Position } from "./types.ts";

// ---------------------------------------------------------------------------
// Small helpers
// ---------------------------------------------------------------------------

const clamp = (x: number, lo = 30, hi = 99) => Math.max(lo, Math.min(hi, Math.round(x)));

/** Average of the defined, positive values (EA leaves N/A attributes at 0). */
function avg(...vals: Array<number | undefined>): number | undefined {
  const xs = vals.filter((v): v is number => typeof v === "number" && v > 0);
  if (!xs.length) return undefined;
  return xs.reduce((a, b) => a + b, 0) / xs.length;
}

/** Normalize a name for matching: lowercase, strip accents and punctuation. */
export function normalizeName(first: string, last: string): string {
  const clean = (s: string) =>
    s
      .normalize("NFD")
      .replace(/[̀-ͯ]/g, "") // drop diacritics (Montréal → Montreal)
      .toLowerCase()
      .replace(/[^a-z]/g, "");
  return `${clean(first)}|${clean(last)}`;
}

export function ageFrom(birthDate: string, asOf: Date): number {
  return (asOf.getTime() - new Date(birthDate).getTime()) / (365.25 * 864e5);
}

// ---------------------------------------------------------------------------
// EA attribute → our attribute mapping
// ---------------------------------------------------------------------------

export type EaStats = Record<string, number>;

/** Map EA's skater attributes onto our SkaterAttributes. */
export function eaToSkater(s: EaStats): SkaterAttributes {
  const g = (k: string) => s[k];
  return {
    speed: clamp(g("speed") ?? 60),
    acceleration: clamp(g("acceleration") ?? 60),
    agility: clamp(g("agility") ?? 60),
    shooting: clamp(avg(g("wristshotPower"), g("slapshotPower")) ?? 60),
    finishing: clamp(avg(g("wristshotAccuracy"), g("slapshotAccuracy"), g("handeye")) ?? 60),
    passing: clamp(g("passing") ?? 60),
    puckHandling: clamp(avg(g("puckControl"), g("deking")) ?? 60),
    offensiveIQ: clamp(avg(g("offensiveAwareness"), g("vision")) ?? 60),
    defensiveIQ: clamp(avg(g("defensiveAwareness"), g("stickChecking")) ?? 60),
    checking: clamp(avg(g("bodyChecking"), g("aggression")) ?? 60),
    shotBlocking: clamp(g("shotBlocking") ?? 60),
    faceoffs: clamp(g("faceoffs") ?? 45),
    strength: clamp(avg(g("strength"), g("balance")) ?? 60),
    stamina: clamp(avg(g("endurance"), g("durability")) ?? 70),
    discipline: clamp(g("discipline") ?? 70),
    hockeyIQ: clamp(avg(g("offensiveAwareness"), g("defensiveAwareness"), g("vision"), g("poise")) ?? 65),
  };
}

/** Map EA's goalie attributes onto our GoalieAttributes. */
export function eaToGoalie(s: EaStats): GoalieAttributes {
  const g = (k: string) => s[k];
  return {
    reflexes: clamp(avg(g("glovesideHigh"), g("sticksideHigh"), g("breakaway"), g("shotRecover")) ?? 70),
    positioning: clamp(g("angles") ?? 70),
    glove: clamp(avg(g("glovesideHigh"), g("glovesideLow")) ?? 70),
    blocker: clamp(avg(g("sticksideHigh"), g("sticksideLow")) ?? 70),
    reboundControl: clamp(g("reboundControl") ?? 70),
    puckHandling: clamp(avg(g("puckplayingFrequency"), g("passing")) ?? 70),
    lowShots: clamp(avg(g("fiveHole"), g("glovesideLow"), g("sticksideLow")) ?? 70),
    composure: clamp(g("poise") ?? 70),
    stamina: clamp(avg(g("endurance"), g("durability")) ?? 75),
  };
}

// ---------------------------------------------------------------------------
// Football Manager layer: Potential Ability + hidden attributes
// ---------------------------------------------------------------------------

/**
 * Potential Ability (ceiling). Young players with high current ratings have the
 * most headroom; by the late 20s PA converges to current ability, and veterans
 * have none left. The peak follows the position, as the development curve does
 * (arcs.ts curveWindows): forwards about 26, defencemen 27, goalies 28. A
 * ceiling that stopped at 25 for everyone left real players short of the
 * curve: they stalled in their mid-twenties, and the league ran short of stars
 * once today's aged out.
 */
export const PEAK_AGE: Record<string, number> = { G: 28, D: 27 };
export function potentialFor(overall: number, age: number, pos?: string): number {
  const peak = (pos && PEAK_AGE[pos]) || 26;
  if (age >= peak + 4) return overall; // well past peak: no projected growth
  const yearsToPeak = Math.max(0, peak - age);
  const talent = 0.55 + overall / 120; // better players realize more of their room
  return clamp(overall + yearsToPeak * talent, overall, 99);
}

export interface HiddenDev {
  consistency: number; // night-to-night steadiness
  durability: number; // injury resistance
  workEthic: number; // development speed / professionalism
}

function hiddenFrom(ea: EaStats | null, age: number): HiddenDev {
  return {
    consistency: clamp(ea?.poise ?? 68),
    durability: clamp(ea?.durability ?? 72),
    // EA doesn't publish work ethic; approximate from age (young ≈ hungrier) + noise-free baseline.
    workEthic: clamp(70 + (age < 24 ? 6 : 0)),
  };
}

// ---------------------------------------------------------------------------
// Live-stat context + form adjustment
// ---------------------------------------------------------------------------

export interface StatContext {
  fPoints60: number[]; // sorted asc
  dPoints60: number[];
  gRegSvp: number[]; // goalies: regressed save % over seasons (goalieRegSvp)
  gUsage?: number[]; // goalies: games a season lately (goalieRegSvp)
  gFormSvp?: number[]; // goalies: this season's save %, lightly regressed (current form)
  fRegPpg?: number[]; // skaters: points a game over seasons (skaterRegPpg)
  dRegPpg?: number[];
}

function pctile(sortedAsc: number[], v: number): number {
  if (!sortedAsc.length) return 0.5;
  let lo = 0, hi = sortedAsc.length;
  while (lo < hi) { const m = (lo + hi) >> 1; if (sortedAsc[m] < v) lo = m + 1; else hi = m; }
  return lo / sortedAsc.length;
}

/** Build league-wide distributions used to judge current-season form. */
/**
 * A goalie's save percentage, regressed to the league's: this season plus his last three NHL seasons
 * (p.goalieHistory, newest first, weighted 1, 0.8, 0.6), shrunk toward .900 by 1,000 shots. A handful of
 * starts this fall no longer outweighs years of work (beta review: starters rated 20 below backups).
 */
export function goalieRegSvp(p: any): { reg: number; shots: number; gp: number } {
  let sv = 0, sa = 0;
  const s = p.stats;
  if (s?.shotsAgainst) { sv += s.saves; sa += s.shotsAgainst; }
  (p.goalieHistory as { saves: number; shots: number }[] | undefined)?.slice(0, 3).forEach((h, i) => { const w = [1, 0.8, 0.6][i]; sv += h.saves * w; sa += h.shots * w; });
  // workload: games a season over those seasons (a coach's view of him); none on record counts as none
  const hist = (p.goalieHistory as { gp?: number }[] | undefined)?.slice(0, 3) ?? [];
  const wsum = hist.reduce((t, _, i) => t + [1, 0.8, 0.6][i], 0);
  const gp = wsum ? hist.reduce((t, h, i) => t + (h.gp ?? 0) * [1, 0.8, 0.6][i], 0) / wsum : 0;
  return { reg: (sv + 0.9 * 1000) / (sa + 1000), shots: sa, gp };
}

/**
 * A skater's scoring rate over seasons: points a game this season plus his last three NHL seasons
 * (p.skaterHistory, newest first, weighted 1, 0.8, 0.6; 0.6, 0.4, 0.25 for a player 23 or under, who is still
 * getting better), shrunk toward a depth player's rate by 10 games. A handful of games this fall no longer
 * rates a 19-goal scorer like a call-up or a hot start like a star (beta review: Marco Kasper 51).
 */
export function skaterRegPpg(p: any, age = 27): { ppg: number; gp: number } | null {
  const s = p.stats, d = p.positionCode === "D";
  const ws = age <= 23 ? [0.6, 0.4, 0.25] : [1, 0.8, 0.6];
  let pts = 0, gp = 0;
  if (s?.gamesPlayed) { pts += s.points ?? 0; gp += s.gamesPlayed; }
  (p.skaterHistory as { gp: number; pts: number }[] | undefined)?.slice(0, 3).forEach((h, i) => { pts += h.pts * ws[i]; gp += h.gp * ws[i]; });
  if (gp < 1) return null;
  return { ppg: (pts + 10 * (d ? 0.2 : 0.3)) / (gp + 10), gp };
}

export function buildStatContext(nhlPlayers: any[]): StatContext {
  const f: number[] = [], d: number[] = [], g: number[] = [], gu: number[] = [], gf: number[] = [], rf: number[] = [], rd: number[] = [];
  for (const p of nhlPlayers) {
    if (p.positionCode !== "G") { const r = skaterRegPpg(p); if (r && r.gp >= 10) (p.positionCode === "D" ? rd : rf).push(r.ppg); }
    const s = p.stats;
    if (!s) continue;
    if (p.positionCode === "G") {
      const gs = goalieRegSvp(p);
      if (gs.shots >= 60) { g.push(gs.reg); gu.push(gs.gp); }
      if (s.shotsAgainst >= 60) gf.push((s.saves + 0.9 * 350) / (s.shotsAgainst + 350));
    } else if (s.avgTimeOnIcePerGame && s.gamesPlayed) {
      const toiMin = (s.avgTimeOnIcePerGame * s.gamesPlayed) / 60;
      if (toiMin >= 20) {
        const p60 = (s.points * 60) / toiMin;
        (p.positionCode === "D" ? d : f).push(p60);
      }
    }
  }
  const asc = (a: number[]) => a.sort((x, y) => x - y);
  return { fPoints60: asc(f), dPoints60: asc(d), gRegSvp: asc(g), gUsage: asc(gu), gFormSvp: asc(gf), fRegPpg: asc(rf), dRegPpg: asc(rd) };
}

/**
 * Current-season form as a signed value in roughly [-1, 1], regressed for
 * sample size. Positive = outperforming, negative = underperforming.
 */
function formOf(nhl: any, ctx: StatContext): number {
  const s = nhl.stats;
  if (!s) return 0;
  if (nhl.positionCode === "G") {
    if (!s.shotsAgainst || s.shotsAgainst < 60) return 0;
    const reg = (s.saves + 0.9 * 350) / (s.shotsAgainst + 350);
    const w = s.shotsAgainst / (s.shotsAgainst + 250);
    return (pctile(ctx.gFormSvp ?? ctx.gRegSvp, reg) - 0.5) * 2 * w;
  }
  if (!s.avgTimeOnIcePerGame || !s.gamesPlayed) return 0;
  const toiMin = (s.avgTimeOnIcePerGame * s.gamesPlayed) / 60;
  if (toiMin < 20) return 0;
  const p60 = (s.points * 60) / toiMin;
  const dist = nhl.positionCode === "D" ? ctx.dPoints60 : ctx.fPoints60;
  const w = s.gamesPlayed / (s.gamesPlayed + 12); // sample-size trust
  return (pctile(dist, p60) - 0.5) * 2 * w;
}

// ---------------------------------------------------------------------------
// Top-level: produce a rated player
// ---------------------------------------------------------------------------

export interface RatedPlayer {
  position: Position;
  overall: number; // final, EA-anchored + form (0–99)
  eaOverall: number | null; // EA's published overall, if matched
  currentAbility: number; // FM CA (== overall here, 0–99 surface scale)
  potential: number; // FM PA (ceiling)
  formAdjustment: number; // how many points live stats moved the overall
  source: "ea+stats" | "stats-only";
  skater?: SkaterAttributes;
  goalie?: GoalieAttributes;
  hidden: HiddenDev;
}

/**
 * Fuse everything into a rated player.
 * @param nhl    raw NHL player record (bios + current stats)
 * @param ea     matched EA record (or null if unmatched / depth player)
 * @param ctx    league stat distributions
 * @param asOf   sim clock (for age)
 */
export function ratePlayer(nhl: any, ea: any | null, ctx: StatContext, asOf: Date): RatedPlayer {
  const isGoalie = nhl.positionCode === "G";
  const age = ageFrom(nhl.birthDate, asOf);
  const form = formOf(nhl, ctx);

  if (ea) {
    // EA-anchored path. EA is the authority; live form adds modest drift.
    const base = ea.overall as number;
    const formAdj = +(form * 5).toFixed(1); // ±5 at the extremes, regressed
    const overall = clamp(base + formAdj, 40, 99);
    const skater = isGoalie ? undefined : eaToSkater(ea.stats);
    const goalie = isGoalie ? eaToGoalie(ea.stats) : undefined;
    return {
      position: nhl.positionCode,
      overall,
      eaOverall: base,
      currentAbility: overall,
      potential: potentialFor(Math.max(overall, base), age, nhl.positionCode),
      formAdjustment: formAdj,
      source: "ea+stats",
      skater,
      goalie,
      hidden: hiddenFrom(ea.stats, age),
    };
  }

  // Fallback: stat-derived (depth players EA doesn't publish). Uses production
  // percentile + a size/age proxy for the attributes stats can't see.
  const overall = statOnlyOverall(nhl, ctx, age);
  const attrs = statOnlyAttributes(nhl, age, overall);
  return {
    position: nhl.positionCode,
    overall,
    eaOverall: null,
    currentAbility: overall,
    potential: potentialFor(overall, age, nhl.positionCode),
    formAdjustment: 0,
    source: "stats-only",
    skater: isGoalie ? undefined : (attrs as SkaterAttributes),
    goalie: isGoalie ? (attrs as GoalieAttributes) : undefined,
    hidden: hiddenFrom(null, age),
  };
}

// --- stat-only fallback (compact version of the prototype) ------------------

/**
 * A newcomer earns his number: from a call-up's rating up to what his stats say, all the way there after
 * this many games (or shots faced). A hot fortnight had a rookie goalie with 7 starts at 80.
 */
const PROVEN_GAMES = 25, PROVEN_SHOTS = 600;
const CALLUP = 55, CALLUP_GOALIE = 58;
const earned = (from: number, to: number, share: number) => from + (to - from) * Math.min(1, share);

function statOnlyOverall(nhl: any, ctx: StatContext, age = 27): number {
  const s = nhl.stats;
  if (nhl.positionCode === "G") {
    const { reg, shots, gp } = goalieRegSvp(nhl);
    if (shots < 60) return CALLUP_GOALIE; // unproven depth goalie
    // on the sim's goalie scale (80 = a league-average NHL goalie): a median one rates about 78, the league's worst
    // regular about 64 (46 + pctile × 46 put working NHL starters in the 40s, below any AHL backup)
    // 70% how he stops pucks, 30% how much his coaches have played him
    const score = 0.7 * pctile(ctx.gRegSvp, reg) + 0.3 * (ctx.gUsage?.length ? pctile(ctx.gUsage, gp) : 0.5);
    return clamp(Math.round(earned(CALLUP_GOALIE, 64 + score * 28, shots / PROVEN_SHOTS)), 40, 90);
  }
  const reg = skaterRegPpg(nhl, age);
  if (!reg || reg.gp < 3) return CALLUP; // callup / no sample
  const dist = (nhl.positionCode === "D" ? ctx.dRegPpg : ctx.fRegPpg) ?? [];
  const prod = pctile(dist, reg.ppg);
  // ~20 min = full trust; a few games this fall say little about his role, so lean on his scoring until they do
  const w = s?.gamesPlayed && s.avgTimeOnIcePerGame ? s.gamesPlayed / (s.gamesPlayed + 8) : 0;
  const role = w * Math.min(1, (s?.avgTimeOnIcePerGame ?? 0) / 1200) + (1 - w) * (0.45 + 0.4 * prod);
  const blend = nhl.positionCode === "D" ? 0.42 * prod + 0.58 * role : 0.7 * prod + 0.3 * role;
  return clamp(Math.round(earned(CALLUP, 46 + blend * 44, reg.gp / PROVEN_GAMES)), 40, 90); // depth guys cap lower than EA stars (46: points a game over seasons rank depth players lower than this season's rate per 60 did; this keeps their average where it was)
}

// built around his overall (beta review B-50: recomputing it here with an empty league context gave every such
// player a flat ~69, so a goalie rated 88 played like a 69, and one rated 49 did too)
function statOnlyAttributes(nhl: any, age: number, base: number): SkaterAttributes | GoalieAttributes {
  // crude proxy spread around the overall; skating from age/size (clearly weaker than EA)
  const speedProxy = clamp(74 - (age - 24) * 1.1 - (nhl.weightInPounds - 195) * 0.14, 42, 92);
  if (nhl.positionCode === "G") {
    return {
      reflexes: base, positioning: base, glove: base, blocker: base,
      reboundControl: base - 1, puckHandling: clamp(base - 4), lowShots: base,
      composure: base, stamina: clamp(base + 2),
    };
  }
  return {
    speed: speedProxy, acceleration: speedProxy, agility: clamp(speedProxy - 2),
    shooting: base, finishing: base, passing: base, puckHandling: base,
    offensiveIQ: base, defensiveIQ: clamp(base - 2), checking: clamp(55 + (nhl.weightInPounds - 195) * 0.2),
    shotBlocking: clamp(base - 4), faceoffs: nhl.positionCode === "C" ? clamp(base - 6) : 30,
    strength: clamp(50 + (nhl.weightInPounds - 180) * 0.25), stamina: base,
    discipline: 70, hockeyIQ: base,
  };
}
