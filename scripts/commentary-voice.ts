/**
 * Makes the 3D commentary's voice clips with ElevenLabs, ahead of time: the game only ever plays the files, and never
 * talks to ElevenLabs. Run on its own, a command shows what it would cost and what's left, and makes nothing.
 *
 *   node --import tsx scripts/commentary-voice.ts voices                     the built-in voices
 *   node --import tsx scripts/commentary-voice.ts samples Brian,Liam,Will    one line in each voice (docs/commentary-samples)
 *   node --import tsx scripts/commentary-voice.ts pick Brian                 the voice for the game (its sample becomes a clip)
 *   node --import tsx scripts/commentary-voice.ts clips [goal,save]          every line without a clip, or only these moments'
 *
 * The second commentator (commentaryTalk.ts), once the first has his voice. A chat is one clip with both of them in it:
 *
 *   node --import tsx scripts/commentary-voice.ts partners Bill,Chris        one chat with each of these as the partner
 *   node --import tsx scripts/commentary-voice.ts partner Bill               the partner for the game (the sample becomes a clip)
 *   node --import tsx scripts/commentary-voice.ts talk [reactions,even]      his lines without a clip, or only the reactions, or these subjects'
 *
 * To make them, run it again with --spend=<the credits it showed>. It stops, having spent nothing, if that isn't the cost
 * to the credit any more, or if it's more than the plan has left. A clip that exists is never made again, a failed request is never
 * tried again by itself, and each clip is saved the moment it arrives. The key is read from .env (ELEVENLABS_API_KEY),
 * only if git ignores that file, and is never shown.
 */
import { execFileSync } from "node:child_process";
import { copyFileSync, existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { MOMENTS, SCRIPT, lineId, type Moment } from "../src/ui/commentaryLines.ts";
import { CHATS, REACTED, REACTIONS, SUBJECTS, chatId, reactId, type Subject, type Turn } from "../src/ui/commentaryTalk.ts";
import { readClips, type Clips } from "./commentary-lines.ts";

const API = "https://api.elevenlabs.io", MODEL = "eleven_v4", FORMAT = "mp3_44100_64";
/** The line every voice reads for a sample: the voice that's picked keeps it as its first clip. */
export const SAMPLE = "goal.ot-2";
/** And the chat a partner's tried out in. */
export const PARTNER_SAMPLE = "chat.hits-1";

export interface Job { id: string; turns: { text: string; voice: string }[]; voiceName: string; file: string }
export interface Env { root: string; fetch: typeof fetch; key: string; say: (s: string) => void }
interface Voice { voice_id: string; name: string; category?: string; description?: string | null; labels?: Record<string, string> }

/** The key, from .env: only if git ignores the file. */
export function readKey(root: string): string {
  try { execFileSync("git", ["check-ignore", "-q", ".env"], { cwd: root, stdio: "ignore" }); } catch { throw new Error(".env isn't in .gitignore. Add it before anything else."); }
  const at = join(root, ".env"); if (!existsSync(at)) throw new Error("There's no .env file with ELEVENLABS_API_KEY in it.");
  const key = /^\s*ELEVENLABS_API_KEY\s*=\s*["']?([^"'\r\n#]*?)["']?\s*$/m.exec(readFileSync(at, "utf8"))?.[1].trim() ?? "";
  if (!key || key === "paste_your_key_here") throw new Error("ELEVENLABS_API_KEY in .env is empty.");
  return key;
}

async function ask(env: Env, path: string, body?: unknown): Promise<Response> {
  const res = await env.fetch(API + path, { method: body ? "POST" : "GET", headers: { "xi-api-key": env.key, ...(body ? { "content-type": "application/json" } : {}) }, ...(body ? { body: JSON.stringify(body) } : {}) });
  if (res.ok) return res;
  const why = (await res.text().catch(() => "")).split(env.key).join("(key)").slice(0, 400);
  throw new Error(`ElevenLabs said no (${res.status}) to ${path.split("?")[0]}: ${why}`);
}
export async function balance(env: Env): Promise<{ tier: string; left: number; limit: number; resets: Date | null }> {
  const s = await (await ask(env, "/v1/user/subscription")).json() as { tier: string; character_count: number; character_limit: number; next_character_count_reset_unix?: number };
  if (!Number.isFinite(s.character_count) || !Number.isFinite(s.character_limit)) throw new Error("ElevenLabs didn't say what's left, so nothing can be made.");
  return { tier: s.tier, left: s.character_limit - s.character_count, limit: s.character_limit, resets: s.next_character_count_reset_unix ? new Date(s.next_character_count_reset_unix * 1000) : null };
}
/** Credits a character, for the model used. Never taken to be less than one, so a discount only ever leaves more. */
export async function rate(env: Env): Promise<number> {
  const ms = await (await ask(env, "/v1/models")).json() as { model_id: string; model_rates?: { character_cost_multiplier?: number } }[];
  const m = ms.find((x) => x.model_id === MODEL); if (!m) throw new Error(`This account can't use ${MODEL}.`);
  return Math.max(1, m.model_rates?.character_cost_multiplier ?? 1);
}
export async function voices(env: Env): Promise<Voice[]> {
  return ((await (await ask(env, "/v2/voices?page_size=100&voice_type=default")).json()) as { voices: Voice[] }).voices;
}
export function voiceNamed(all: Voice[], name: string): Voice {
  const got = all.filter((v) => v.voice_id === name || v.name.toLowerCase() === name.toLowerCase() || v.name.toLowerCase().split(/\s+[-–]\s+/)[0] === name.toLowerCase());
  if (got.length !== 1) throw new Error(got.length ? `More than one voice is called ${name}.` : `No built-in voice is called ${name}.`);
  return got[0];
}
const shortName = (v: Voice) => v.name.split(/\s+[-–]\s+/)[0];

/** What's sent for a clip, and who says it: a line with its delivery tag, or a chat's turns. */
export function turnsOf(id: string): { by: Turn["by"]; text: string }[] {
  for (const m of MOMENTS) for (let i = 0; i < SCRIPT[m].lines.length; i++) if (lineId(m, i) === id) return [{ by: "call", text: `${SCRIPT[m].tone ? `[${SCRIPT[m].tone}] ` : ""}${SCRIPT[m].lines[i].say}` }];
  for (const m of REACTED) for (const [i, x] of REACTIONS[m]!.lines.entries()) if (reactId(lineId(m, i)) === id) return [{ by: "talk", text: x.say }];
  for (const s of SUBJECTS) for (const [i, x] of CHATS[s].chats.entries()) if (chatId(s, i) === id) return x.map((t) => ({ by: t.by, text: t.say }));
  throw new Error(`There's no line ${id}.`);
}
/** The words of a clip, as its record has them. */
export const textOf = (id: string) => turnsOf(id).map((t) => t.text).join(" / ");
const cost1 = (j: Job, perChar: number) => j.turns.reduce((n, t) => n + Math.ceil(t.text.length * perChar), 0);
export const costOf = (jobs: readonly Job[], perChar: number) => jobs.reduce((n, j) => n + cost1(j, perChar), 0);

const SAMPLES = ["docs", "commentary-samples"], CLIPS = ["public", "commentary"];
export const sampleFile = (root: string, name: string) => join(root, ...SAMPLES, `${name.toLowerCase().replace(/[^a-z0-9]+/g, "-")}.mp3`);
export const clipFile = (root: string, id: string) => join(root, ...CLIPS, `${id}.mp3`);
function saveClips(root: string, c: Clips) { mkdirSync(join(root, ...CLIPS), { recursive: true }); const at = join(root, ...CLIPS, "clips.json"); writeFileSync(`${at}.new`, `${JSON.stringify(c, null, 1)}\n`); renameSync(`${at}.new`, at); }

interface Cast { id: string; name: string }
/** The job of making a clip, with these two in the booth. */
export function jobOf(id: string, first: Cast, partner: Cast | undefined, file: string): Job {
  const turns = turnsOf(id), talks = turns.some((t) => t.by === "talk"), calls = turns.some((t) => t.by === "call");
  if (talks && !partner) throw new Error("No partner has been picked yet.");
  return { id, turns: turns.map((t) => ({ text: t.text, voice: t.by === "call" ? first.id : partner!.id })), voiceName: [calls ? first.name : "", talks ? partner!.name : ""].filter(Boolean).join("+"), file };
}

/** The first commentator's clips still to make, in the script's order. */
export function missing(root: string, only: string[] = []): Job[] {
  const c = readClips(root); if (!c.voice) throw new Error("No voice has been picked yet.");
  for (const o of only) if (!MOMENTS.includes(o as Moment)) throw new Error(`There's no moment called ${o}.`);
  return MOMENTS.filter((m) => !only.length || only.includes(m)).flatMap((m) => SCRIPT[m].lines.map((_, i) => lineId(m, i))).filter((id) => !c.clips[id] && !existsSync(clipFile(root, id)))
    .map((id) => jobOf(id, c.voice!, undefined, clipFile(root, id)));
}
/** The second one's, and their chats: all of them, or `reactions`, or some subjects'. */
export function missingTalk(root: string, only: string[] = []): Job[] {
  const c = readClips(root); if (!c.voice || !c.partner) throw new Error("No partner has been picked yet.");
  for (const o of only) if (o !== "reactions" && !SUBJECTS.includes(o as Subject)) throw new Error(`There's no subject called ${o}.`);
  const ids = [...(!only.length || only.includes("reactions") ? REACTED.flatMap((m) => REACTIONS[m]!.lines.map((_, i) => reactId(lineId(m, i)))) : []), ...SUBJECTS.filter((x) => !only.length || only.includes(x)).flatMap((x) => CHATS[x].chats.map((_, i) => chatId(x, i)))];
  return ids.filter((id) => !c.clips[id] && !existsSync(clipFile(root, id))).map((id) => jobOf(id, c.voice!, c.partner, clipFile(root, id)));
}

/** Show what these cost; make them only if `spend` is exactly that, and the plan has it left. */
export async function run(env: Env, jobs: Job[], spend: number | null, saved: (j: Job, seconds: number) => void = () => {}): Promise<number> {
  jobs = jobs.filter((j) => !existsSync(j.file));
  if (!jobs.length) { env.say("Nothing to make: every one of these exists already."); return 0; }
  const per = await rate(env), cost = costOf(jobs, per), b = await balance(env);
  for (const j of jobs) env.say(`  ${String(cost1(j, per)).padStart(4)}  ${j.voiceName.padEnd(10)} ${j.id.padEnd(16)} ${j.turns.map((t) => t.text).join(" / ")}`);
  env.say(`${jobs.length} clip${jobs.length > 1 ? "s" : ""}: ${cost} credits. Left now: ${b.left} of ${b.limit} (${b.tier} plan). Left after: ${b.left - cost}.${b.resets ? ` Resets ${b.resets.toDateString()}.` : ""}`);
  if (cost > b.left) throw new Error("That's more than is left this month. Nothing was made.");
  if (spend == null) { env.say(`Nothing was made. To make them: add --spend=${cost}`); return 0; }
  if (spend !== cost) throw new Error(`The cost is ${cost} credits, not the ${spend} that was agreed. Nothing was made.`);
  let made = 0;
  for (const j of jobs) {
    if (existsSync(j.file)) continue;
    try {
      const res = await ask(env, `/v1/text-to-dialogue?output_format=${FORMAT}`, { model_id: MODEL, inputs: j.turns.map((t) => ({ text: t.text, voice_id: t.voice })), language_code: "en" });
      const buf = Buffer.from(await res.arrayBuffer());
      if (buf.length < 1000 || !/audio|octet-stream/.test(res.headers.get("content-type") ?? "")) throw new Error(`What came back for ${j.id} isn't a clip.`);
      mkdirSync(join(j.file, ".."), { recursive: true }); writeFileSync(`${j.file}.new`, buf); renameSync(`${j.file}.new`, j.file);
      made++; saved(j, Math.round((buf.length * 8) / 640) / 100); env.say(`  made ${j.voiceName}, ${j.id} (${Math.round(buf.length / 1024)} KB)`);
    } catch (e) { env.say(`Stopped after ${made} of ${jobs.length}. Nothing is tried again by itself.`); throw e; } // (it may have been charged for: look before running it again)
  }
  const now = await balance(env).catch(() => null);
  if (now) env.say(`Made ${made}. Used ${b.left - now.left} credits (${cost} expected). Left: ${now.left}.`);
  return made;
}

/** Settle on a voice: its sample is the first clip. */
export function pick(root: string, voice: Voice): void {
  const c = readClips(root); if (c.voice && c.voice.id !== voice.voice_id && Object.keys(c.clips).length) throw new Error(`There are clips in ${c.voice.name}'s voice already.`);
  c.voice = { id: voice.voice_id, name: shortName(voice) }; c.model = MODEL;
  const from = sampleFile(root, shortName(voice)), to = clipFile(root, SAMPLE);
  if (existsSync(from) && !existsSync(to)) { mkdirSync(join(root, ...CLIPS), { recursive: true }); copyFileSync(from, to); }
  if (existsSync(to)) c.clips[SAMPLE] ??= { said: textOf(SAMPLE), seconds: Math.round((readFileSync(to).length * 8) / 640) / 100 };
  saveClips(root, c);
}

export const partnerFile = (root: string, name: string) => sampleFile(root, `with ${name}`);
/** The chat each of these would be tried out in, opposite the first commentator. */
export function partnerJobs(root: string, all: Voice[]): Job[] {
  const c = readClips(root); if (!c.voice) throw new Error("No voice has been picked yet.");
  return all.map((v) => { if (v.voice_id === c.voice!.id) throw new Error(`${c.voice!.name} can't be his own partner.`); return jobOf(PARTNER_SAMPLE, c.voice!, { id: v.voice_id, name: shortName(v) }, partnerFile(root, shortName(v))); });
}
/** Settle on the partner: the sample is their first clip. */
export function pickPartner(root: string, v: Voice): void {
  const c = readClips(root), [job] = partnerJobs(root, [v]);
  if (c.partner && c.partner.id !== v.voice_id && Object.keys(c.clips).some((id) => /^(re|chat)\./.test(id))) throw new Error(`There are clips in ${c.partner.name}'s voice already.`);
  c.partner = { id: v.voice_id, name: shortName(v) };
  const to = clipFile(root, PARTNER_SAMPLE); if (existsSync(job.file) && !existsSync(to)) copyFileSync(job.file, to);
  if (existsSync(to)) c.clips[PARTNER_SAMPLE] ??= { said: textOf(PARTNER_SAMPLE), seconds: Math.round((readFileSync(to).length * 8) / 640) / 100 };
  saveClips(root, c);
}

async function main() {
  const [what, arg = ""] = process.argv.slice(2).filter((a) => !a.startsWith("--")), s = process.argv.find((a) => a.startsWith("--spend="));
  const spend = s ? Number(s.slice(8)) : null; if (spend != null && !(Number.isInteger(spend) && spend > 0)) throw new Error("--spend needs a whole number of credits.");
  const root = process.cwd(), env: Env = { root, fetch, key: readKey(root), say: (x) => console.log(x) }, list = arg.split(",").filter(Boolean);
  if (what === "voices") {
    for (const v of (await voices(env)).sort((a, b) => a.name.localeCompare(b.name))) console.log(`${v.name}  [${Object.values(v.labels ?? {}).join(", ")}]${v.description ? `  ${v.description.slice(0, 160)}` : ""}`);
    const b = await balance(env); console.log(`Left: ${b.left} of ${b.limit} credits (${b.tier} plan)`);
  } else if (what === "samples" && list.length) {
    const all = await voices(env);
    await run(env, list.map((n) => voiceNamed(all, n)).map((v) => jobOf(SAMPLE, { id: v.voice_id, name: shortName(v) }, undefined, sampleFile(root, shortName(v)))), spend);
  } else if (what === "partners" && list.length) {
    const all = await voices(env); await run(env, partnerJobs(root, list.map((n) => voiceNamed(all, n))), spend);
  } else if (what === "partner" && list.length === 1) {
    const v = voiceNamed(await voices(env), list[0]); pickPartner(root, v); console.log(`The partner is ${shortName(v)}.`);
  } else if (what === "pick" && list.length === 1) {
    const v = voiceNamed(await voices(env), list[0]); pick(root, v); console.log(`The voice is ${shortName(v)}.`);
  } else if (what === "clips" || what === "talk") {
    await run(env, (what === "clips" ? missing : missingTalk)(root, list), spend, (j, seconds) => { const c = readClips(root); c.clips[j.id] = { said: textOf(j.id), seconds }; saveClips(root, c); });
  } else { console.log("voices | samples A,B,C | pick A | clips [moments] | partners A,B | partner A | talk [reactions,subjects]   (add --spend=<credits> to make them)"); return; }
}
if (process.argv[1]?.replace(/\\/g, "/").endsWith("scripts/commentary-voice.ts")) main().catch((e: Error) => { console.error(e.message); process.exitCode = 1; });
