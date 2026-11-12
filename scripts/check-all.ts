/**
 * The whole check suite: runs every scripts/*-check.ts (a few at a time) and
 * reports each one. A script fails if it crashes, prints a FAIL line, or ends
 * by reporting failed checks. Report-style scripts with no checks pass if
 * they run to the end.
 *
 * Run:  npm run check            (everything)
 *       npm run check -- arcs live   (only the scripts whose names contain these)
 */
import { spawn } from "node:child_process";
import { readdirSync, writeFileSync, mkdirSync } from "node:fs";
import { cpus, tmpdir } from "node:os";
import { join, resolve, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const DIR = dirname(fileURLToPath(import.meta.url));
const ROOT = resolve(DIR, "..");
const only = process.argv.slice(2);
const scripts = readdirSync(DIR).filter((f) => f.endsWith("-check.ts")).filter((f) => !only.length || only.some((o) => f.includes(o))).sort();
const PARALLEL = Math.max(2, Math.min(6, cpus().length - 1));
const TIMEOUT = 10 * 60_000;
const logDir = join(tmpdir(), "nhl-checks");
mkdirSync(logDir, { recursive: true });

interface Outcome { name: string; ok: boolean; why: string; secs: number; checks: number; log: string }

function run(file: string): Promise<Outcome> {
  const name = file.replace(/-check\.ts$/, "");
  const t0 = Date.now();
  return new Promise((done) => {
    const child = spawn(process.execPath, ["--import", "tsx", join(DIR, file)], { cwd: ROOT, stdio: ["ignore", "pipe", "pipe"] });
    let out = "";
    child.stdout.on("data", (d) => (out += d));
    child.stderr.on("data", (d) => (out += d));
    const timer = setTimeout(() => child.kill(), TIMEOUT);
    child.on("close", (code) => {
      clearTimeout(timer);
      const log = join(logDir, `${name}.txt`);
      writeFileSync(log, out);
      const fails = out.split("\n").filter((l) => /^\s*FAIL\b/.test(l));
      const checks = out.split("\n").filter((l) => /^\s*(ok|FAIL)\b/.test(l)).length;
      const secs = (Date.now() - t0) / 1000;
      const why = code === null ? "timed out" : code !== 0 ? `crashed (exit ${code}): ${out.trim().split("\n").find((l) => /Error/.test(l))?.trim() ?? ""}`
        : fails.length ? `${fails.length} failed: ${fails[0].trim().replace(/^FAIL\s*/, "")}` : /check\(s\) failed|FAILED/.test(out) ? "reported failures" : "";
      done({ name, ok: !why, why, secs, checks, log });
    });
  });
}

const t0 = Date.now();
console.log(`Running ${scripts.length} check scripts, ${PARALLEL} at a time...\n`);
const queue = [...scripts];
const results: Outcome[] = [];
await Promise.all(Array.from({ length: PARALLEL }, async () => {
  for (let f = queue.shift(); f; f = queue.shift()) {
    const r = await run(f);
    results.push(r);
    console.log(`  ${r.ok ? "pass" : "FAIL"}  ${r.name.padEnd(14)} ${r.checks ? `${r.checks} checks`.padEnd(11) : "report".padEnd(11)} ${r.secs.toFixed(0).padStart(4)}s${r.ok ? "" : `  ${r.why}`}`);
  }
}));
const bad = results.filter((r) => !r.ok);
const total = results.reduce((s, r) => s + r.checks, 0);
console.log(`\n${results.length - bad.length} of ${results.length} scripts passed (${total} checks) in ${((Date.now() - t0) / 1000).toFixed(0)}s.`);
if (bad.length) console.log(`Logs for the failures:\n${bad.map((r) => `  ${r.log}`).join("\n")}`);
process.exit(bad.length ? 1 : 0);
