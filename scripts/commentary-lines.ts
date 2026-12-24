/**
 * Writes docs/commentary-lines.md from the script (src/ui/commentaryLines.ts): every line, its caption, what its clip
 * would cost and whether it's been made. Run it after changing the script:  node --import tsx scripts/commentary-lines.ts
 */
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { MOMENTS, SCRIPT, lineId, type Line } from "../src/ui/commentaryLines.ts";

/** What a clip costs: a credit a character, its delivery tag ("[excited] ") counted too, in case it's charged for. */
export const credits = (tone: string, line: Line) => line.say.length + (tone ? tone.length + 3 : 0);

/** The clips made so far (scripts/commentary-voice.ts): whose voice, and what each one says. */
export interface Clips { voice?: { id: string; name: string }; model?: string; clips: Record<string, { said: string; seconds: number }> }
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
  return out.join("\n");
}

if (process.argv[1]?.replace(/\\/g, "/").endsWith("scripts/commentary-lines.ts")) {
  writeFileSync("docs/commentary-lines.md", page());
  console.log(readFileSync("docs/commentary-lines.md", "utf8").split("\n")[7]);
}
