/**
 * Publish an update: bump the version, build the installer and put it on GitHub releases,
 * where installed games pick it up (electron/update.cjs).
 *
 * Run on master, with everything committed:  node scripts/release.mjs
 * Needs GH_TOKEN: a GitHub token that can write this repository's contents.
 * If the upload fails after the version was pushed, run it again: it publishes that version.
 */
import { execSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { delimiter, dirname } from "node:path";

// a stray quote in the system PATH stops Windows finding node inside npm's scripts
process.env.PATH = [dirname(process.execPath), (process.env.PATH ?? "").replaceAll('"', "")].join(delimiter);

const run = (cmd) => execSync(cmd, { stdio: "inherit" });
const read = (cmd) => execSync(cmd, { encoding: "utf8" }).trim();
const stop = (why) => { console.error(`\nNot released: ${why}`); process.exit(1); };
const version = () => JSON.parse(readFileSync("package.json", "utf8")).version;

if (!process.env.GH_TOKEN) stop("set GH_TOKEN first (see README, Releasing an update).");
if (read("git branch --show-current") !== "master") stop("releases are made from master.");
if (read("git status --porcelain")) stop("commit your changes first.");
if (!existsSync("public/unity")) stop("public/unity is missing, so the update would have no 3D view (scripts/build-unity.ps1).");
run("git fetch origin master --tags");
if (read("git rev-list --count HEAD..origin/master") !== "0") stop("origin/master has commits you don't: pull first.");

if (!existsSync("node_modules/electron-updater")) run("npm install"); // added by a merge, say
run("npm run check");

if (read("git tag --points-at HEAD").split(/\r?\n/).includes(`v${version()}`)) {
  run("npm run build"); // the last try got as far as the tag
} else {
  run("npm version patch --no-git-tag-version");
  try { run("npm run build"); }
  catch { run("git checkout -- package.json package-lock.json"); stop("the build failed."); }
  run(`git commit -m "Release v${version()}" package.json package-lock.json`);
  run(`git tag v${version()}`);
  run(`git push --atomic origin master v${version()}`);
}

run("npx electron-builder --win --publish always");
console.log(`\nReleased v${version()}. Installed games will pick it up the next time they open.`);
