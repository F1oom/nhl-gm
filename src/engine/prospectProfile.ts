/**
 * What a draft prospect's profile says about him that isn't a rating: his size (goalies and
 * defencemen run bigger, and strength fills a frame out), his best and worst attributes as a scout
 * would put them, and the NHL player whose game has the same shape.
 */
import type { LeaguePlayer } from "./roster.ts";
import type { SkaterAttributes, GoalieAttributes } from "./types.ts";
import { CLUBS } from "./pipeline.ts";

/** Deterministic value in [-1, 1] from an id and a salt (his size never changes between looks). */
function unit(id: number, salt: number): number {
  let h = (id ^ Math.imul(salt, 0x9e3779b1)) >>> 0;
  h = Math.imul(h ^ (h >>> 16), 0x85ebca6b) >>> 0;
  h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35) >>> 0;
  return (((h ^ (h >>> 16)) >>> 0) / 0xffffffff) * 2 - 1;
}

/** Height and weight: goalies and defencemen run bigger, and strength fills a frame out. */
export function sizeOf(p: LeaguePlayer): { inches: number; pounds: number } {
  const str = p.skater?.strength ?? 60;
  const base = p.pos === "G" ? 74 : p.pos === "D" ? 73 : 71;
  const inches = Math.max(67, Math.min(79, Math.round(base + (str - 50) / 15 + unit(p.id, 41) * 2.2)));
  const pounds = Math.max(155, Math.min(235, Math.round(178 + (inches - 71) * 6 + (str - 50) * 0.5 + unit(p.id, 43) * 9)));
  return { inches, pounds };
}

const SKATER_WORDS: Record<keyof SkaterAttributes, [string, string]> = {
  speed: ["a burst of speed that backs defenders off", "foot speed that needs work"],
  acceleration: ["quick first steps", "a slow start from a standstill"],
  agility: ["edges that let him turn on a dime", "heavy feet in tight"],
  shooting: ["a heavy, accurate shot", "a shot that doesn't scare goalies yet"],
  finishing: ["a scorer's touch around the net", "trouble finishing his chances"],
  passing: ["vision and a soft pass", "passes that go astray under pressure"],
  puckHandling: ["soft hands in traffic", "a loose handle on the puck"],
  offensiveIQ: ["a feel for open ice in the offensive zone", "not much of an offensive instinct"],
  defensiveIQ: ["sound positioning in his own end", "lapses in his own zone"],
  checking: ["a physical edge along the boards", "little appetite for contact"],
  shotBlocking: ["a willingness to block shots", "a habit of getting out of shooting lanes"],
  faceoffs: ["a strong faceoff record", "a losing record on the dot"],
  strength: ["a frame that already wins battles", "a slight frame that has to fill out"],
  stamina: ["a motor that runs all night", "a tendency to fade late in shifts"],
  discipline: ["discipline: he stays out of the box", "too many trips to the penalty box"],
  hockeyIQ: ["a hockey sense beyond his years", "decisions that come a beat late"],
};
const GOALIE_WORDS: Record<keyof GoalieAttributes, [string, string]> = {
  reflexes: ["lightning reflexes", "reflexes a step behind the shooters"],
  positioning: ["positioning that makes saves look easy", "a habit of getting caught out of position"],
  glove: ["a quick glove", "a glove hand shooters pick on"],
  blocker: ["a sure blocker side", "a weak blocker side"],
  lowShots: ["a seal on the ice against low shots", "pucks squeezing through low"],
  reboundControl: ["rebounds he swallows or steers away", "juicy rebounds"],
  puckHandling: ["a puck-moving game that helps his defence", "shaky puck-handling"],
  composure: ["calm in the big moments", "nerves when the game tightens up"],
  stamina: ["an engine for a heavy workload", "a dip when he plays a lot"],
};

/** His best and worst attributes, as your scouts would put them. */
export function readOf(p: LeaguePlayer): { best: string[]; worst: string[] } {
  const entries: [string, number, [string, string]][] = p.goalie
    ? (Object.keys(GOALIE_WORDS) as (keyof GoalieAttributes)[]).map((k) => [k, p.goalie![k], GOALIE_WORDS[k]])
    : p.skater ? (Object.keys(SKATER_WORDS) as (keyof SkaterAttributes)[]).filter((k) => k !== "faceoffs" || p.pos === "C").map((k) => [k, p.skater![k], SKATER_WORDS[k]]) : [];
  const sorted = [...entries].sort((a, b) => b[1] - a[1]);
  return { best: sorted.slice(0, 3).map((e) => e[2][0]), worst: sorted.slice(-2).reverse().map((e) => e[2][1]) };
}

/** The NHL player whose game his most resembles: the same shape of strengths, at the same position. */
export function resembles(p: LeaguePlayer, league: LeaguePlayer[]): LeaguePlayer | null {
  const vec = (x: LeaguePlayer) => {
    const v = x.goalie ? Object.values(x.goalie) as number[] : x.skater ? (Object.entries(x.skater).filter(([k]) => k !== "faceoffs").map(([, n]) => n) as number[]) : [];
    const m = v.reduce((a, b) => a + b, 0) / (v.length || 1);
    return v.map((n) => n - m);
  };
  const mine = vec(p);
  if (!mine.length) return null;
  const group = (x: LeaguePlayer) => (x.pos === "G" ? "G" : x.pos === "D" ? "D" : x.pos === "C" ? "C" : "W");
  let best: LeaguePlayer | null = null, bestScore = -Infinity;
  for (const x of league) {
    if (group(x) !== group(p) || x.overall < 80 || (!x.skater && !x.goalie)) continue;
    const v = vec(x);
    let dot = 0, a = 0, b = 0;
    for (let i = 0; i < Math.min(v.length, mine.length); i++) { dot += v[i] * mine[i]; a += v[i] * v[i]; b += mine[i] * mine[i]; }
    const score = dot / Math.sqrt((a || 1) * (b || 1));
    if (score > bestScore) { bestScore = score; best = x; }
  }
  return best;
}

export const feet = (inches: number) => `${Math.floor(inches / 12)}′${inches % 12}″`;

/** A senior European league's junior feeder, where a draft-year pro usually played the year before. */
const FEEDER: Record<string, string> = { SHL: "J20", Liiga: "U20", KHL: "MHL", Czechia: "U20EURO", Slovakia: "U20EURO", NL: "U20EURO", DEL: "U20EURO", Allsvenskan: "J20", NCAA: "USHL" };

export interface PastSeason { seasonYear: number; league: string; club: string; ovr: number; draftYear: boolean }

/**
 * The seasons on a draft prospect's record: his draft year (the season that ends at the draft, in the
 * league and club he'll carry once drafted) and, for most, the year before, a step down the ladder
 * (junior in Europe, the USHL before college) or the same club a year younger. Ratings are his then.
 */
export function amateurPast(p: LeaguePlayer, draftYear: number, home: { league: string; club: string }): PastSeason[] {
  const out: PastSeason[] = [{ seasonYear: draftYear - 1, league: home.league, club: home.club, ovr: p.overall, draftYear: true }];
  const age = p.age ?? 18;
  // an older prospect always has a year on record; most 18-year-olds played a full season in a tracked league at 17
  if (age >= 19 || unit(p.id, 61) < 0.4) {
    const feeder = FEEDER[home.league];
    let league = home.league, club = home.club;
    if (feeder) {
      league = feeder;
      const list = CLUBS[feeder] ?? [];
      const own = list.find((c) => c.startsWith(home.club.replace(/ HC$| IF$/, "")));
      club = own ?? list[Math.floor(((unit(p.id, 67) + 1) / 2) * list.length) % Math.max(1, list.length)] ?? home.club;
    }
    out.unshift({ seasonYear: draftYear - 2, league, club, ovr: Math.max(40, p.overall - 2 - Math.round(unit(p.id, 71) + 1)), draftYear: false });
  }
  return out;
}
