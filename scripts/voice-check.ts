/**
 * The commentary's clip maker spends nothing it wasn't told to: tried out against a stand-in for ElevenLabs, never the
 * real one. It makes nothing without the exact cost agreed, nor past what's left; a clip that exists is never made again; it
 * stops at the first failure and keeps what it made; and the key never shows. Clips in the game say what the script says.
 */
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { SAMPLE, clipFile, costOf, missing, pick, readKey, run, sampleFile, textOf, type Env, type Job } from "./commentary-voice.ts";
import { readClips } from "./commentary-lines.ts";
let failed = 0;
const check = (ok: boolean, what: string) => { console.log(`  ${ok ? "ok  " : "FAIL"} ${what}`); if (!ok) failed++; };
const KEY = "sk_not_a_real_key", root = mkdtempSync(join(tmpdir(), "nhl-voice-"));
let used = 0, limit = 10_000, asked: string[] = [], breakAt = -1; const said: string[] = [];
const fake = (async (url: string, init?: { method?: string; body?: string }) => {
  const path = new URL(url).pathname;
  if (path === "/v1/user/subscription") return Response.json({ tier: "free", character_count: used, character_limit: limit });
  if (path === "/v1/models") return Response.json([{ model_id: "eleven_v4", model_rates: { character_cost_multiplier: 1 } }]);
  if (path === "/v1/text-to-dialogue") {
    const text = (JSON.parse(init!.body!) as { inputs: { text: string }[] }).inputs[0].text; asked.push(text);
    if (asked.length === breakAt) return new Response(`{"detail":"bad key ${KEY}"}`, { status: 401 });
    used += text.length; return new Response(new Uint8Array(24_000), { headers: { "content-type": "audio/mpeg" } });
  }
  return new Response("no", { status: 404 });
}) as unknown as typeof fetch;
const env: Env = { root, fetch: fake, key: KEY, say: (s) => said.push(s) };
const fails = async (f: () => unknown) => { try { await f(); return ""; } catch (e) { said.push((e as Error).message); return (e as Error).message; } };
try {
  const samples: Job[] = ["A", "B", "C"].map((v) => ({ id: SAMPLE, text: textOf(SAMPLE), voice: v, voiceName: v, file: sampleFile(root, v) })), cost = costOf(samples, 1);
  await run(env, samples, null);
  check(asked.length === 0 && said.some((s) => s.includes(`${cost} credits`) && s.includes("Left now: 10000")), `on its own it shows the cost (${cost}) and what's left, and makes nothing`);
  check(!!(await fails(() => run(env, samples, cost - 1))) && !!(await fails(() => run(env, samples, cost + 1))) && asked.length === 0, "a different figure from the one agreed makes nothing");
  limit = cost - 1; check(/more than is left/.test(await fails(() => run(env, samples, cost))) && asked.length === 0, "nor does one that's more than is left"); limit = 10_000;
  await run(env, samples, cost);
  check(asked.length === 3 && samples.every((j) => existsSync(j.file)) && used === cost, "agreed, it makes them, for just that");
  await run(env, samples, cost); check(asked.length === 3, "and never makes them again");
  check(!!(await fails(() => missing(root))), "no clips before a voice is picked");
  pick(root, { voice_id: "B", name: "B - Deep" });
  check(readClips(root).voice?.name === "B" && existsSync(clipFile(root, SAMPLE)) && !missing(root).some((j) => j.id === SAMPLE), "the voice picked keeps its sample as a clip");
  const goals = missing(root, ["goal"]); breakAt = asked.length + 3;
  const why = await fails(() => run(env, goals, costOf(goals, 1)));
  check(/401/.test(why) && goals.filter((j) => existsSync(j.file)).length === 2 && asked.length === breakAt, "a failure stops it there, with what it made kept, and isn't tried again");
  breakAt = -1; const rest = missing(root, ["goal"]); check(rest.length === goals.length - 2, "the next run has only the rest to make");
  check(!said.some((s) => s.includes(KEY)), "the key is never shown, even if it's in the answer");
  check(/There's no moment/.test(await fails(() => missing(root, ["goals"]))), "a moment that isn't in the script is refused");
  execFileSync("git", ["init", "-q"], { cwd: root }); writeFileSync(join(root, ".env"), `ELEVENLABS_API_KEY=${KEY}\n`);
  check(/gitignore/.test(await fails(() => readKey(root))), "the key isn't read while git doesn't ignore .env");
  writeFileSync(join(root, ".gitignore"), ".env\n"); check(readKey(root) === KEY, "and is once it does");
} finally { rmSync(root, { recursive: true, force: true }); }

const c = readClips();
check(Object.entries(c.clips).every(([id, x]) => x.said === textOf(id) && existsSync(clipFile(".", id))), `every clip in the game says what the script says (${Object.keys(c.clips).length} so far)`);
check(!/elevenlabs\.io\/v|api\.elevenlabs|xi-api-key/.test(["commentary.ts", "useCommentary.ts", "commentaryLines.ts", "Captions.tsx"].map((f) => readFileSync(join("src", "ui", f), "utf8")).join()), "the game never calls ElevenLabs");
if (failed) { console.log(`${failed} check(s) failed`); process.exit(1); }
console.log("all checks passed");
