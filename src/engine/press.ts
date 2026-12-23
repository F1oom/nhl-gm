/**
 * The media. After big moments (a streak, a series, a star hurt, a player
 * asking out, a goalie slumping, the deadline, media day) reporters want a
 * word. Each press conference is a few questions with three answers apiece,
 * and what you say lands in three places:
 *
 *  - the room: praise lifts players for a couple of weeks; calling them out
 *    fires up competitors, stings most players and sets off volatile ones;
 *  - the owner, who reads the papers (a few points of trust either way, capped
 *    per season);
 *  - the fans, whose mood also follows results and counts at your season review.
 *
 * Bold promises on media day ("Cup or bust") win the fans now and are judged
 * when the season ends. Every answer has a headline for the beat writers.
 */
import { count } from "./words.ts";
import { has, type Trait } from "./personality.ts";

export type PressKind = "mediaday" | "winstreak" | "losestreak" | "wantsout" | "injury" | "goalieslump" | "deadline" | "serieswin" | "eliminated" | "missed" | "cup";

/** How a team-wide mood effect lands on each player, by personality. */
export type MoodStyle = "praise" | "callout" | "pressure" | "steady";

export interface MoodEffect {
  target: "team" | number; // the whole room or one player
  style?: MoodStyle; // team effects: varies by personality
  delta?: number; // one player: a flat change
  label: string; // the morale factor he'll see
}

export interface Effects {
  fans?: number;
  owner?: number;
  mood?: MoodEffect[];
  promise?: "cup" | "playoffs";
}

export interface PressOption { label: string; tone: string; fx: Effects; headline: string }
export interface PressQuestion { text: string; options: PressOption[] }

export interface Presser {
  id: string;
  kind: PressKind;
  year: number;
  day: number; // season day it was called (0 preseason; playoffs keep the last regular-season day)
  when: string;
  title: string;
  setup: string; // the scene, one sentence
  questions: PressQuestion[];
  answers: (number | null)[];
}

/** What a press conference is about. */
export interface PressContext {
  team: string; // short name, "Rangers"
  coach?: string; // head coach's name
  player?: { id: number; name: string; last: string };
  other?: { id: number; name: string; last: string }; // a second player (the backup goalie, the top scorer)
  opp?: string; // opponent short name
  again?: number; // how many of this kind you've already faced: the reporters ask something else
  n?: number; // streak length, games out, series score...
  round?: string;
  contender?: boolean; // the owner expects a deep run
  inSpot?: boolean; // currently in a playoff spot
  record?: string; // "31-20-6"
}

/** How long (season days) a press conference's effect on the room lasts. */
export const MOOD_DAYS = 14;
/** The most the owner's trust can move from press conferences in a season, either way. */
export const PRESS_TRUST_CAP = 8;
/** Days a press conference waits for you before you're marked as ducking it. */
export const PRESS_EXPIRES = 7;

/** One player's reaction to a team-wide message. */
export function moodFor(style: MoodStyle, traits: readonly Trait[]): number {
  if (style === "praise") return has(traits, "mercenary") ? 1 : 3;
  if (style === "steady") return has(traits, "leader") || has(traits, "professional") ? 2 : 1;
  if (style === "pressure") return has(traits, "competitor") ? 2 : has(traits, "volatile") ? -4 : -1;
  // callout
  if (has(traits, "competitor")) return 4;
  if (has(traits, "volatile")) return -8;
  if (has(traits, "professional")) return 1;
  if (has(traits, "leader")) return 0;
  return -4;
}

const opt = (label: string, tone: string, fx: Effects, headline: string): PressOption => ({ label, tone, fx, headline });
const team = (style: MoodStyle, label: string): MoodEffect => ({ target: "team", style, label });
const one = (id: number, delta: number, label: string): MoodEffect => ({ target: id, delta, label });

/** Build a press conference. Returns null if the context lacks what the kind needs. */
export function buildPresser(kind: PressKind, c: PressContext, meta: { id: string; year: number; day: number; when: string }): Presser | null {
  const T = c.team;
  const coach = c.coach ?? "our coach";
  const P = c.player, O = c.other, again = c.again ?? 0;
  let title = "", setup = "";
  const qs: PressQuestion[] = [];

  switch (kind) {
    case "mediaday":
      title = "Media day";
      setup = `Training camp opens and the ${T} beat is out in force.`;
      qs.push({ text: "What's the expectation for this group?", options: [
        opt("Nothing less than the Stanley Cup.", "Bold", { fans: 7, owner: 2, promise: "cup", mood: [team("pressure", "The GM promised a Cup")] }, `GM on the ${T}: "Cup or bust"`),
        opt("We expect to be a playoff team. Anything less is a failure.", "Confident", { fans: 4, owner: 1, promise: "playoffs" }, `GM guarantees the ${T} will make the playoffs`),
        opt("We're building something. Judge us in a couple of years.", "Patient", { fans: -4, mood: [team("steady", "The GM is giving the group time")] }, `GM preaches patience as the ${T} open camp`),
      ] });
      qs.push({ text: again % 2 ? `What did you ask of ${coach} this summer?` : `How do you see ${coach}'s system fitting this roster?`, options: [
        opt("It's the best fit we've had. The players believe in it.", "Supportive", { mood: [team("praise", "The GM backs the system")] }, `GM: ${T} have bought in`),
        opt("We'll find out quickly. Everyone's on the clock, coaches too.", "Demanding", { owner: 1, mood: [team("pressure", "The GM put everyone on the clock")] }, `"Everyone's on the clock," GM warns`),
        opt("Ask me in November.", "Guarded", {}, `GM gives little away at media day`),
      ] });
      break;

    case "winstreak":
      title = `${c.n} straight wins`;
      setup = `The ${T} have won ${c.n} in a row and the room is buzzing.`;
      qs.push({ text: ["What's behind this run?", "How good can this team be?", "What's different from the start of the season?"][again % 3], options: [
        opt("The players. They're playing for each other.", "Generous", { fans: 2, mood: [team("praise", "Credited by the GM for the winning run")] }, `GM hands the credit to the room as the ${T} roll on`),
        opt(`${coach} has them dialled in. The system's clicking.`, "Measured", { fans: 1, mood: [team("steady", "The GM credited the coaching")] }, `System clicking for the surging ${T}`),
        opt("We haven't won anything yet. Nobody's satisfied.", "Hungry", { owner: 1, mood: [team("pressure", "The GM says nobody's satisfied")] }, `"We haven't won anything," GM says despite streak`),
      ] });
      if (c.inSpot != null && !again) qs.push({ text: "Does this change your plans for the trade deadline?", options: [
        opt("Absolutely. When you have a chance, you go for it.", "Aggressive", { fans: 4, owner: c.contender ? 1 : -1, mood: [team("praise", "The GM says he'll add to a winner")] }, `GM signals ${T} will buy at the deadline`),
        opt("We like this group. They've earned the chance.", "Loyal", { fans: -1, mood: [team("praise", "The GM says the group has earned its chance")] }, `GM sticking with the group that got the ${T} here`),
        opt("We'll be smart. One good week doesn't change the plan.", "Disciplined", { owner: 2 }, `GM won't chase a hot streak`),
      ] });
      break;

    case "losestreak":
      title = `${c.n} straight losses`;
      setup = `${c.n} losses in a row. The questions are getting sharper.`;
      qs.push({ text: again % 2 ? "How do you stop the slide?" : "What's going wrong?", options: [
        opt("That's on me. I built this team, and I'll fix it.", "Accountable", { fans: 3, owner: 1, mood: [team("steady", "The GM took the heat for the slump")] }, `GM takes the blame for the ${T}' slide`),
        opt("The effort hasn't been good enough. The players have to be better.", "Fiery", { fans: 2, owner: 1, mood: [team("callout", "Called out by the GM")] }, `GM rips ${T} after ${c.n}th straight loss`),
        opt("Nobody's panicking. It's a long season.", "Calm", { fans: (c.n ?? 0) >= 7 ? -3 : -1 }, `GM preaches calm amid the ${T}' skid`),
      ] });
      if (again % 3 === 1) qs.push({ text: "Are changes to the roster coming?", options: [
        opt("I'm on the phone every day. If there's a deal that helps, I'll make it.", "Restless", { fans: 2, mood: [team("pressure", "The GM is looking for a trade")] }, `GM working the phones as the ${T} slide`),
        opt("No. I believe in this group, and I'm not making a trade for the sake of it.", "Loyal", { fans: -1, mood: [team("praise", "The GM stood by the group")] }, `GM: no panic trades for the ${T}`),
        opt("We might see some new faces from the minors.", "Practical", { owner: 1, mood: [team("pressure", "The GM may call players up")] }, `Call-ups could be coming for the slumping ${T}`),
      ] });
      else if (again % 3 === 2) qs.push({ text: "What do you say to the fans?", options: [
        opt("They deserve better, and they'll get it.", "Contrite", { fans: 3, mood: [team("pressure", "The GM told the fans they deserve better")] }, `"They deserve better": GM speaks to ${T} fans`),
        opt("Stick with us. This team will come out of it.", "Hopeful", { fans: 1, mood: [team("steady", "The GM asked the fans for patience")] }, `GM asks ${T} fans to keep the faith`),
        opt("Boo us if you like. We've earned it.", "Blunt", { fans: 2, owner: -1 }, `GM doesn't mind the boos`),
      ] });
      else qs.push({ text: `Is ${coach}'s job safe?`, options: [
        opt(`${coach} has my full confidence.`, "Supportive", { owner: -1, mood: [team("steady", "The GM stood by the coach")] }, `GM backs ${coach} through the slump`),
        opt("Everybody is being evaluated. Everybody.", "Ominous", { owner: 1, fans: 1, mood: [team("pressure", "The GM says everyone is being evaluated")] }, `"Everybody is being evaluated": GM leaves door open to changes`),
        opt("I'm not going to talk about personnel.", "Deflecting", { fans: -1 }, `GM won't commit to ${coach}`),
      ] });
      break;

    case "wantsout":
      if (!P) return null;
      title = `${P.name} wants out`;
      setup = `Word has leaked that ${P.name} has asked for a trade.`;
      qs.push({ text: `Has ${P.last} asked to be traded?`, options: [
        opt(`${P.last} is part of our future. We're going to work through it.`, "Reassuring", { fans: 2, mood: [one(P.id, 7, "The GM backed him publicly")] }, `GM: ${P.name} "part of our future"`),
        opt("We'll do what's best for the organisation. No player is bigger than the team.", "Firm", { owner: 1, mood: [one(P.id, -5, "The GM said no player is bigger than the team"), team("steady", "The GM drew a line on trade demands")] }, `"No player is bigger than the team," GM says of ${P.last}`),
        opt("I don't discuss private conversations.", "Discreet", { fans: -1, mood: [one(P.id, 2, "The GM kept his request private")] }, `GM mum on ${P.name} trade request`),
      ] });
      break;

    case "injury":
      if (!P) return null;
      title = `${P.name} hurt`;
      setup = `${P.name} is out about ${count(c.n ?? 0, "day")}. Reporters want to know what's next.`;
      qs.push({ text: again % 2 ? `Who steps up with ${P.last} out?` : `How big a blow is losing ${P.last}?`, options: [
        opt("It's next man up. Someone gets an opportunity.", "Rallying", { mood: [team("praise", "The GM says it's next man up")] }, `"Next man up," GM says with ${P.last} sidelined`),
        opt("It's a big loss. We'll look at every option to replace him.", "Candid", { fans: 2, owner: c.contender ? 1 : 0, mood: [team("pressure", "The GM is shopping for help")] }, `${T} exploring options with ${P.last} out`),
        opt(`He'll be back, and he'll be better. That's ${P.last}.`, "Supportive", { mood: [one(P.id, 5, "The GM backed him through the injury")] }, `GM confident ${P.last} will return stronger`),
      ] });
      break;

    case "goalieslump":
      if (!P) return null;
      title = `Questions in goal`;
      setup = `${P.name}'s numbers have dipped${O ? `, and ${O.name} is waiting` : ""}.`;
      qs.push({ text: `Is ${P.last} still your starter?`, options: [
        opt(`${P.last} is our guy. Period.`, "Loyal", { mood: [one(P.id, 6, "The GM backed him as the starter"), ...(O ? [one(O.id, -3, "The GM said the net isn't his")] : [])] }, `GM sticks with ${P.last} in goal`),
        opt("We'll ride the hot hand. The net is open.", "Open", { fans: 1, mood: [one(P.id, -4, "The GM opened up the net"), ...(O ? [one(O.id, 4, "The GM opened up the net")] : [])] }, `Goalie battle: GM says the ${T} net is up for grabs`),
        opt("Every spot on this team is earned, every night.", "Demanding", { owner: 1, mood: [one(P.id, -2, "The GM said his spot must be earned"), team("pressure", "The GM says every spot is earned")] }, `"Every spot is earned," GM says amid goaltending questions`),
      ] });
      break;

    case "deadline":
      title = "Trade deadline";
      setup = `The deadline has passed. The ${T} are ${c.record}${c.inSpot ? ", in a playoff spot" : ", outside the playoff spots"}.`;
      qs.push({ text: "Are you happy with where the roster stands?", options: [
        opt("I believe in this room. These are the guys to get it done.", "Loyal", { fans: c.inSpot ? 1 : -2, mood: [team("praise", "The GM says he believes in this room")] }, `GM puts his faith in the ${T}' room`),
        opt("We did what we could. It's on the players now.", "Pointed", { owner: 1, mood: [team("pressure", "The GM put it on the players")] }, `GM: it's on the players now`),
        opt("We'll be judged in April, not today.", "Measured", { owner: 1 }, `GM: judge the ${T} in April`),
      ] });
      break;

    case "serieswin":
      title = `Through to the next round`;
      setup = `The ${T} have beaten the ${c.opp} in the ${c.round}.`;
      qs.push({ text: "What was the difference in the series?", options: [
        opt(P ? `${P.last}. He carried us when it mattered.` : "Our best players were our best players.", "Star praise", { fans: 2, mood: P ? [one(P.id, 5, "The GM singled him out after the series"), team("steady", "Advanced in the playoffs")] : [team("praise", "Advanced in the playoffs")] }, P ? `${P.last} the difference, GM says after ${T} advance` : `${T} advance past the ${c.opp}`),
        opt("Everybody bought in. Twenty guys, one goal.", "Team first", { fans: 1, mood: [team("praise", "The GM credited the whole room")] }, `"Twenty guys, one goal": ${T} roll on`),
        opt("We haven't done anything yet. The job's not finished.", "Hungry", { owner: 1, mood: [team("pressure", "The GM says the job's not finished")] }, `GM: "The job's not finished"`),
      ] });
      break;

    case "eliminated":
    case "missed":
      title = kind === "missed" ? "Season over" : `Eliminated by the ${c.opp}`;
      setup = kind === "missed" ? `The ${T} missed the playoffs (${c.record}).` : `The ${T} are out, beaten by the ${c.opp} in the ${c.round}.`;
      qs.push({ text: "Was this season a failure?", options: [
        opt("Yes. We expected more, and changes are coming.", "Honest", { fans: 3, owner: 2 }, `GM promises changes after ${T}' season ends`),
        opt("We took real steps. I'm proud of this group.", "Proud", { fans: c.contender ? -4 : 1, owner: c.contender ? -2 : 1 }, `GM proud of the ${T} despite the result`),
        opt(kind === "missed" ? "It wasn't good enough. There's no hiding from that." : `Credit to the ${c.opp}. They were the better team.`, "Gracious", { fans: -1 }, kind === "missed" ? `GM: "It wasn't good enough"` : `GM tips the cap to the ${c.opp}`),
      ] });
      break;

    case "cup":
      title = "Stanley Cup champions";
      setup = `The ${T} have won the Stanley Cup. The champagne is still flowing.`;
      qs.push({ text: "What does this mean to you?", options: [
        opt("This one's for the fans. They waited for this.", "For the fans", { fans: 8 }, `"This one's for the fans": ${T} lift the Cup`),
        opt("These players. Every one of them sacrificed something.", "For the players", { fans: 4, owner: 1 }, `GM salutes his players as the ${T} win it all`),
        opt("Enjoy tonight. Tomorrow we start on the next one.", "Hungry", { owner: 3, fans: 3 }, `Champion GM already eyeing a repeat`),
      ] });
      break;
  }
  if (!qs.length) return null;
  return { ...meta, kind, title, setup, questions: qs, answers: qs.map(() => null) };
}

/** Fan mood's resting point from results: 50 at .500 hockey, higher for winners. */
export function fanTarget(ptsPct: number | null, base: number): number {
  if (ptsPct == null) return base;
  return Math.max(12, Math.min(90, 50 + (ptsPct - 0.5) * 140));
}

/** Drift fan mood toward its target over some days (about a third of the way each week). */
export function driftFans(value: number, target: number, days: number): number {
  if (days <= 0) return value;
  const k = 1 - Math.pow(0.94, days);
  return value + (target - value) * k;
}

/** At the season review: the fans' mood is worth a few points of trust, either way. */
export function fanVerdict(value: number): { met: boolean; delta: number; detail: string } {
  const v = Math.round(value);
  return { met: v >= 50, delta: Math.max(-6, Math.min(6, Math.round((v - 50) / 6))), detail: `Fan mood ${v} of 100` };
}

/** A media-day promise, judged at season's end. */
export function promiseVerdict(kind: "cup" | "playoffs", r: { madePlayoffs: boolean; champion: boolean }): { met: boolean; trust: number; fans: number; text: string } {
  // a broken promise costs far more than a kept one earns: bold words are a real bet
  if (kind === "cup") return r.champion ? { met: true, trust: 6, fans: 6, text: "Deliver the Cup you promised" } : { met: false, trust: r.madePlayoffs ? -10 : -16, fans: r.madePlayoffs ? -8 : -14, text: "Deliver the Cup you promised" };
  return r.madePlayoffs ? { met: true, trust: 3, fans: 3, text: "Make the playoffs, as you guaranteed" } : { met: false, trust: -12, fans: -10, text: "Make the playoffs, as you guaranteed" };
}

/** What a promise is worth, for display: trust if kept, trust and fan mood if broken. A Cup promise costs more when you miss the playoffs too. */
export function promiseStakes(kind: "cup" | "playoffs", lossScale = 1): { win: number; loss: number; worst: number; fans: number; worstFans: number } {
  const lose = (madePlayoffs: boolean) => promiseVerdict(kind, { madePlayoffs, champion: false });
  const scaled = (n: number) => Math.round(n * lossScale), worst = lose(false), near = kind === "cup" ? lose(true) : worst;
  return { win: promiseVerdict(kind, { madePlayoffs: true, champion: true }).trust, loss: scaled(near.trust), worst: scaled(worst.trust), fans: near.fans, worstFans: worst.fans };
}
/** The same in words, for the answer that makes the promise. */
export function promiseText(kind: "cup" | "playoffs", lossScale = 1): string {
  const s = promiseStakes(kind, lossScale);
  return kind === "cup"
    ? `This is a promise. Win the Cup and you gain ${s.win} trust. Lose in the playoffs and it costs ${-s.loss} trust and ${-s.fans} fan mood; miss them and it costs ${-s.worst} and ${-s.worstFans}.`
    : `This is a promise. Make the playoffs and you gain ${s.win} trust. Miss them and it costs ${-s.loss} trust and ${-s.fans} fan mood.`;
}

export const FAN_LABELS: [number, string][] = [[80, "Electric"], [65, "Buzzing"], [50, "Hopeful"], [35, "Restless"], [20, "Angry"], [0, "Mutinous"]];
export const fanLabel = (v: number) => FAN_LABELS.find(([t]) => v >= t)![1];
