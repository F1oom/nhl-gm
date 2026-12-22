/**
 * The 3D view's skin tones (skin.ts): every entry is a real player in the game's data, every other real player is fair,
 * and invented ones keep to the league's mix.
 */
import fs from "node:fs";
import { SKIN, skinOf } from "../src/engine/choreo/skin.ts";
let failed = 0;
const check = (ok: boolean, what: string) => { console.log(`  ${ok ? "ok  " : "FAIL"} ${what}`); if (!ok) failed++; };
const read = (f: string) => (JSON.parse(fs.readFileSync(`src/data/generated/${f}.json`, "utf8")) as { players: { id: number; name: string }[] }).players;
const league = read("league"), all = new Map([...read("prospects"), ...league].map((p) => [p.id, p.name]));
const src = fs.readFileSync("src/engine/choreo/skin.ts", "utf8");
const rows = [...src.matchAll(/^ {2}(\d+): \{.*\/\/ (.+?)\r?$/gm)];
check(rows.length === Object.keys(SKIN).length, `${rows.length} players listed, each with his name`);
check(rows.every(([, id, name]) => all.get(Number(id)) === name), "every listed id is the player named beside it");
check(Object.values(SKIN).every((s) => s.tone >= 0 && s.tone <= 4 && (!s.body || /^[a-h]$/.test(s.body))), "tones are 0 to 4, bodies a to h");
const tone = (name: string) => skinOf([...all].find(([, n]) => n === name)![0]).tone;
check(["Lane Hutson", "Michael Bunting", "Connor McDavid", "Sidney Crosby"].every((n) => tone(n) === 0), "Hutson, Bunting, McDavid and Crosby are fair");
check(tone("Quinton Byfield") === 3 && tone("Seth Jones") === 3 && tone("Darnell Nurse") === 2, "Byfield, Jones and Nurse aren't");
const share = (ids: number[]) => ids.filter((i) => skinOf(i).tone > 0).length / ids.length;
const real = share(league.map((p) => p.id)), made = share(Array.from({ length: 5000 }, (_, i) => 9_026_000 + i));
check(real > 0.03 && real < 0.07, `${(real * 100).toFixed(1)}% of the league's players aren't fair`);
check(made > 0.03 && made < 0.07, `and ${(made * 100).toFixed(1)}% of invented players`);
console.log(failed ? `${failed} checks failed` : "all checks passed"); if (failed) process.exit(1);
