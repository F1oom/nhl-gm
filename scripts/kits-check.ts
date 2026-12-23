/**
 * The uniforms (src/ui/kits.ts): every NHL club has a home and a road one and its Hometown Remix, every colour a kit
 * uses is one of its club's, every stripe fits on the cloth it's drawn on, the numbers can be read against the sweater,
 * each crest has its picture, and what the 3D view is told, for the players and for the fans, has no blanks. Also plain uniforms for a national
 * team, what counts as two jerseys too alike, and the pair picked for a live game: kept for that game, and only that one.
 *
 * Run:  node --import tsx scripts/kits-check.ts
 */
import fs from "node:fs";
import path from "node:path";

const mem = new Map<string, string>();
(globalThis as { localStorage?: unknown }).localStorage = {
  getItem: (k: string) => mem.get(k) ?? null, setItem: (k: string, v: string) => void mem.set(k, v), removeItem: (k: string) => void mem.delete(k),
  clear: () => mem.clear(), key: () => null, length: 0,
};
const { LEAGUE } = await import("../src/ui/league.ts");
const { kitsOf, inkOf, lookAlike, pictureFile, pictureOf, KIT_NAMES } = await import("../src/ui/kits.ts");
const { kitJson } = await import("../src/ui/kitArt.ts");
const { kitFor, pickedJerseys, keepJerseys, standsFor, USUAL } = await import("../src/ui/kitRoom.ts");

let fails = 0;
const check = (ok: boolean, what: string) => { if (!ok) fails++; console.log(`  ${ok ? "ok  " : "FAIL"} ${what}`); };
/** A check over every uniform: the ones that fail are named. */
const all = (bad: string[], what: string) => check(!bad.length, bad.length ? `${what}: not ${bad.slice(0, 8).join(", ")}` : what);

const clubs = LEAGUE.teams.map((t) => t.tri);
const kits = clubs.flatMap((tri) => kitsOf(tri).map((id) => kitFor(tri, id)));
const name = (k: (typeof kits)[number]) => `${k.tri} ${k.id}`;
const lists = (k: (typeof kits)[number]) => { const s = k.spec; return { hem: s.hem, cuff: s.cuff, sock: s.sock, side: s.side, knee: s.knee, yoke: s.yoke?.[2] }; };
const light = (hex: string) => { const [r, g, b] = [1, 3, 5].map((i) => { const c = parseInt(hex.slice(i, i + 2), 16) / 255; return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; }); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
const contrast = (a: string, b: string) => { const [x, y] = [light(a), light(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05); };

console.log(`The clubs' uniforms (${kits.length})`);
check(clubs.length === 32, `32 clubs (${clubs.length})`);
all(clubs.filter((t) => !(["home", "road", "remix"] as const).every((id) => kitsOf(t).includes(id))), "each has a home and a road uniform and its Hometown Remix");
all(clubs.filter((t) => kitsOf(t)[0] !== "home" || kitsOf(t).some((id) => !KIT_NAMES[id])), "the home one is first, and each has a name");
all(clubs.filter((t) => kitFor(t, "road").spec.body !== "w"), "the road ones are white");
all(clubs.filter((t) => lookAlike(kitFor(t, "home"), kitFor(t, "road"))), "no club's home and road uniforms look alike");

console.log("Colours and stripes");
all(kits.filter((k) => Object.values(k.colors).some((c) => !/^[0-9a-f]{6}$/i.test(c))).map(name), "each colour is a colour");
all(kits.filter((k) => {
  const s = k.spec, used = [s.body, s.arm, s.leg, s.pants, s.helmet, s.gloves, s.collar[0], s.collar[1], s.num[0], s.num[1], s.arms?.[0], s.arms?.[1], s.name, s.plate, s.yoke?.[0], s.crest?.edge,
    ...Object.values(lists(k)).flatMap((l) => (l ?? "").split(" ").map((b) => b[0]))];
  return used.some((l) => l && l !== "w" && !k.colors[l]);
}).map(name), "each colour a uniform uses is one of its club's");
all(kits.filter((k) => Object.values(lists(k)).some((l) => l !== undefined && !/^[a-z]\d+(\.\d+)?( [a-z]\d+(\.\d+)?)*$/.test(l))).map(name), "the stripes are written properly");
const wide = (l?: string) => (l ?? "").split(" ").filter(Boolean).reduce((n, b) => n + Number(b.slice(1)), 0);
all(kits.filter((k) => wide(k.spec.hem) > 80 || wide(k.spec.cuff) > 90 || wide(k.spec.sock) > 80).map(name), "the stripes fit on the body, the sleeve and the sock");
all(kits.filter((k) => (k.spec.chest ?? 0) >= (k.spec.hem ?? "").split(" ").length && k.spec.chest).map(name), "a band across the chest leaves the hem its own stripes");

console.log("Numbers and crests");
all(kits.filter((k) => { const n = k.spec.num, cloth = inkOf(k, k.spec.body); return Math.max(contrast(inkOf(k, n[0]), cloth), contrast(inkOf(k, n[1]), cloth)) < 2; }).map(name), "the numbers, or their outlines, stand out from the sweater");
const PUBLIC = path.resolve(import.meta.dirname, "../public");
all(kits.filter((k) => !fs.existsSync(path.join(PUBLIC, pictureFile(pictureOf(k))))).map(name), "the picture of each crest is there");
const used = new Set(kits.map((k) => path.basename(pictureFile(pictureOf(k)))));
all(fs.readdirSync(path.join(PUBLIC, "logos/kits")).filter((f) => !used.has(f)), "and there's none that nobody wears");
all(kits.filter((k) => { const m = k.spec.crest?.map; return m !== undefined && !m.split(" ").every((p) => /^[0-9a-f]{6}>[a-z-]$/i.test(p) && ("w-".includes(p[7]) || k.colors[p[7]])); }).map(name), "each logo that changes colour changes to the club's");

console.log("What the 3D view is told");
const told = kits.map((k) => ({ k, j: kitJson(k, kitFor(k.tri, "home"), "blob:sheet", "blob:crest", { width: 768, height: 500 }) }));
all(told.filter(({ j }) => Object.values(j).some((v) => v === undefined || (typeof v === "number" && !Number.isFinite(v)))).map(({ k }) => name(k)), "every field has a value");
all(told.filter(({ j }) => [j.body, j.sleeve, j.sock, j.pants, j.helmet, j.gloves, j.trim, j.collar, j.collarTrim, j.number, j.outline, j.name, j.armNumber, j.armOutline, j.fans, j.fans2].some((c) => !/^#[0-9a-f]{6}$/i.test(c))).map(({ k }) => name(k)), "every colour is one it can read");
all(told.filter(({ j }) => j.crestW < 0.1 || j.crestW > 0.6 || j.crestY < 0.25 || j.crestY > 0.65).map(({ k }) => name(k)), "each crest is on the chest and a sensible size");

console.log("What the fans wear");
const games = clubs.flatMap((h, i) => [clubs[(i + 1) % 32], clubs[(i + 15) % 32]].map((a) => ({ h, a, w: standsFor(h, a, USUAL).wear })));
all(games.filter(({ h, a, w }) => w.home !== kitsOf(h).length || w.away !== kitsOf(a).length || [w.body, w.ink, w.edge].some((l) => l.length !== w.home + w.away || l.some((c) => !/^#[0-9a-f]{6}$/i.test(c)))).map(({ h, a }) => `${a} at ${h}`), "every jersey both clubs have is in the stands");
check(Math.max(...clubs.map((t) => kitsOf(t).length)) <= 6, "no club has more than the crowd's shader has room for (6)");
all(clubs.filter((h) => kitsOf(h).some((id, i) => { const w = standsFor(h, "ZZZ", { home: id, away: "road" }).wear; return w.homeNow !== i || w.awayNow !== 1; })), "tonight's jerseys, whichever you pick, are the ones most of them wear");

console.log("Other teams, and the pair picked for a game");
const plain = kitsOf("ZZZ");
check(plain.join() === "home,road" && kitFor("ZZZ", "home").spec.body !== kitFor("ZZZ", "road").spec.body, "a team with none of its own gets a plain home and road uniform");
check(lookAlike(kitFor("TOR", "road"), kitFor("MTL", "road")) && !lookAlike(kitFor("TOR", "home"), kitFor("MTL", "road")), "two white jerseys are too alike; blue against white isn't");
check(pickedJerseys("g1", "NSH", "EDM") === null, "nothing is picked until you pick");
keepJerseys("g1", { home: "remix", away: "alt" });
const got = pickedJerseys("g1", "NSH", "EDM");
check(got?.home === "remix" && got.away === "alt", "the pair you pick is kept for the game");
check(pickedJerseys("g2", "NSH", "EDM") === null, "and isn't worn in the next one");
keepJerseys("g3", { home: "alt", away: "road" });
check(pickedJerseys("g3", "NSH", "EDM") === null, "a jersey the club doesn't have is never worn");
check(USUAL.home === "home" && USUAL.away === "road", "without a pick, the home side wears its home jersey and the visitors their road one");

console.log(fails ? `\n${fails} checks FAILED` : "\nAll uniform checks passed");
process.exit(fails ? 1 : 0);
