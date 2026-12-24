/**
 * Writes docs/commentary-lines.md from the script (src/ui/commentaryLines.ts, and commentaryTalk.ts for the second commentator): every line, its caption, what its clip
 * would cost and whether it's been made. Run it after changing the script:  node --import tsx scripts/commentary-lines.ts
 */
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { MOMENTS, SCRIPT, lineId, type Line } from "../src/ui/commentaryLines.ts";
import { CHATS, REACTED, REACTIONS, SUBJECTS, chatId, reactId } from "../src/ui/commentaryTalk.ts";

/** What a clip costs: a credit a character, its delivery tag ("[excited] ") counted too, in case it's charged for. */
export const credits = (tone: string, line: Line) => line.say.length + (tone ? tone.length + 3 : 0);

/** The clips made so far (scripts/commentary-voice.ts): whose voice, and what each one says. */
export interface Clips { voice?: { id: string; name: string }; partner?: { id: string; name: string }; model?: string; clips: Record<string, { said: string; seconds: number }> }
export function readClips(root = "."): Clips {
  const at = join(root, "public", "commentary", "clips.json");
  return existsSync(at) ? (JSON.parse(readFileSync(at, "utf8")) as Clips) : { clips: {} };
}

export function page(clips: Record<string, unknown> = readClips().clips): string {
  const all = MOMENTS.flatMap((m) => SCRIPT[m].lines.map((line, i) => ({ id: lineId(m, i), cost: credits(SCRIPT[m].tone, line) })));
  const done = all.filter((x) => clips[x.id]), sum = (xs: typeof all) => xs.reduce((n, x) => n + x.cost, 0);
  const out = ["# Commentary lines", "",
    "One script for both views. The 2D rink shows the caption; the 3D view plays the clip, once there is one, and stays silent until then.",
    "Voice lines name nobody, so a clip can be used in any game. Credits count a line's characters and its delivery tag, such as `[excited]`: ElevenLabs doesn't say whether it charges for tags, so this is the high figure.", "",
    "This page is written by `scripts/commentary-lines.ts` from `src/ui/commentaryLines.ts`. Change the lines there, not here.", "",
    `**${all.length} lines, ${sum(all).toLocaleString("en-CA")} credits. Voiced so far: ${done.length} (${sum(done).toLocaleString("en-CA")} credits). Still to make: ${all.length - done.length} (${(sum(all) - sum(done)).toLocaleString("en-CA")} credits).**`, ""];
  for (const m of MOMENTS) {
    const s = SCRIPT[m];
    out.push(`## ${m}`, "", `${s.when}. Delivery: ${s.tone || "calm"}.`, "", "| Clip | Voice (3D) | Caption (2D) | Credits | Voiced |", "|---|---|---|---|---|");
    s.lines.forEach((line, i) => out.push(`| ${lineId(m, i)} | ${line.say} | ${line.cap} | ${credits(s.tone, line)} | ${clips[lineId(m, i)] ? "yes" : "no"} |`));
    out.push("");
  }
  // the second commentator
  const n = (x: number) => x.toLocaleString("en-CA");
  const words = REACTED.flatMap((m) => REACTIONS[m]!.lines.map((line, i) => ({ id: reactId(lineId(m, i)), m, line, cost: line.say.length })));
  const chats = SUBJECTS.flatMap((s) => CHATS[s].chats.map((turns, i) => ({ id: chatId(s, i), s, turns, cost: turns.reduce((t, x) => t + x.say.length, 0) })));
  const rest = [...words, ...chats], made = rest.filter((x) => clips[x.id]), cost = (xs: { cost: number }[]) => xs.reduce((t, x) => t + x.cost, 0);
  out.push("# The second commentator", "",
    "A retired player who adds a word after some calls, and chats with the first commentator while play is stopped. These come from `src/ui/commentaryTalk.ts`. They're captions only until a voice is picked.", "",
    `**${words.length} reactions (${n(cost(words))} credits) and ${chats.length} chats (${n(cost(chats))} credits): ${n(cost(rest))} credits. Voiced so far: ${made.length}.**`, "",
    "## Reactions", "", "| Clip | Voice (3D) | Caption (2D) | Credits | Voiced |", "|---|---|---|---|---|",
    ...words.map((x) => `| ${x.id} | ${x.line.say} | ${x.line.cap} | ${x.cost} | ${clips[x.id] ? "yes" : "no"} |`), "");
  for (const league of [false, true]) {
    out.push(league ? "## Chats about the league" : "## Chats about the game", "", ...(league ? ["Only in a career's games.", ""] : []), "| Clip | When | Voice (3D) | Caption (2D) | Credits | Voiced |", "|---|---|---|---|---|---|");
    for (const x of chats) if (!!CHATS[x.s].league === league) out.push(`| ${x.id} | ${CHATS[x.s].when} | ${x.turns.map((t) => t.say).join("<br>")} | ${x.turns.map((t) => t.cap).join("<br>")} | ${x.cost} | ${clips[x.id] ? "yes" : "no"} |`);
    out.push("");
  }
  return out.join("\n");
}

if (process.argv[1]?.replace(/\\/g, "/").endsWith("scripts/commentary-lines.ts")) {
  writeFileSync("docs/commentary-lines.md", page());
  console.log(readFileSync("docs/commentary-lines.md", "utf8").split("\n")[7]);
}
