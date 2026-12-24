/**
 * The stadiums outdoor games are played in (src/engine/stadiums.ts), headlessly: every club has one that can be built
 * (its stands, its outfield, its colours), and what the 3D view is sent for a game matches the game and its weather: the
 * place, the event and its year, day or night, how cold the crowd is and how much snow is lying about. Under a roof
 * there's no weather. An ordinary game's arena is sent just as it always was.
 *
 * Run:  node --import tsx scripts/stadiums-check.ts
 */
import fs from "node:fs";
const { LEAGUE } = await import("../src/ui/league.ts");
const { STADIUMS, stadiumForUnity } = await import("../src/engine/stadiums.ts");
const { marqueeGames, weatherFor, venueOf } = await import("../src/engine/marquee.ts");
const { arenaForUnity } = await import("../src/engine/arenas.ts");

let failed = 0, n = 0;
const check = (name: string, ok: boolean, note = "") => { n++; if (!ok) failed++; console.log(`${ok ? "  ok  " : "FAILED"} ${name}${note ? ` (${note})` : ""}`); };
const none = (name: string, bad: string[]) => check(name, !bad.length, bad.slice(0, 5).join("; "));

const clubs = LEAGUE.teams.map((t) => t.tri), all = clubs.map((t) => [t, STADIUMS[t]] as const);
none("every club has a stadium", all.filter(([, p]) => !p).map(([t]) => t));
none("football stadiums have four sides, built of levels there are", all.filter(([, p]) => p.kind === "football" && !(p.sides?.length === 4 && p.sides.every((s) => /^[LSCUR]*$/.test(s)))).map(([t]) => t));
none("and stands along both sides of the field", all.filter(([, p]) => p.kind === "football" && !(p.sides![0] && p.sides![1])).map(([t]) => t));
none("ballparks have stands behind the plate, and an outfield inside the fence", all.filter(([, p]) => p.kind === "baseball" && !(/^[LSCUR]+$/.test(p.main ?? "") && (p.outfield ?? []).every((o) => o.length === 4 && o[0] >= 0 && o[0] < o[1] && o[1] <= 1 && o[2] > 0))).map(([t]) => t));
none("colours are colours", all.filter(([, p]) => ![p.seat, p.wall, p.steel].every((c) => /^#[0-9a-f]{6}$/i.test(c))).map(([t]) => t));
none("something's on every horizon", all.filter(([, p]) => !p.back.length).map(([t]) => t));
none("a game's venue is the kind of place its stadium is", clubs.filter((t) => / (Field|Park|Yard|Centre)$/.test(venueOf(t).venue) && STADIUMS[t].kind === "baseball" ? false : /Fenway|Wrigley|Citi Field|Coors|Busch|T-Mobile Park|Yankee/.test(venueOf(t).venue) && STADIUMS[t].kind !== "baseball").map((t) => `${t} ${venueOf(t).venue}`));

// where there are palm trees it's never cold enough to snow, whatever the season and however unlucky the night
const mild = clubs.filter((t) => STADIUMS[t].back.includes("palms")), snowy: string[] = [];
for (const home of mild) for (const kind of ["heritage", "winter", "stadium"] as const) for (let seed = 1; seed <= 400; seed++) { const v = venueOf(home), g = { id: `${kind}-${home}`, kind, name: "", venue: v.venue, city: v.city, home, away: "BOS", day: 0, outdoor: true, capacity: v.capacity } as Parameters<typeof weatherFor>[0], w = weatherFor(g, seed), s = stadiumForUnity(g, w, 2026); if (w.sky === "snow" || s.snow > 0 || w.temp <= 1) snowy.push(`${home} ${w.temp} ${w.sky}`); }
none(`it never snows among palm trees (${mild.join(", ")})`, snowy);

// ten seasons' outdoor games, each in a few kinds of weather
const seen = new Set<string>(), bad: string[] = []; let games = 0;
for (let year = 2026; year < 2036; year++) for (const g of marqueeGames(year, LEAGUE.teams).filter((x) => x.outdoor)) for (let seed = 1; seed <= 6; seed++) {
  const w = weatherFor(g, seed), s = stadiumForUnity(g, w, year), at = `${g.id} seed ${seed}`; games++; seen.add(s.sky);
  if (s.name !== g.venue || s.city !== g.city || s.title !== g.name.toUpperCase() || s.capacity !== g.capacity) bad.push(`${at}: the wrong place or event`);
  if (s.year !== String(g.kind === "heritage" ? year : year + 1)) bad.push(`${at}: ${s.year}`);
  if (s.roof === "closed" ? s.sky !== "clear" || s.day || s.snow : s.sky !== w.sky || s.day !== w.afternoon) bad.push(`${at}: the sky`);
  if (s.sky === "snow" && s.snow < 0.5 || s.snow > 0 && w.temp > 2 && s.sky !== "snow") bad.push(`${at}: snow lying at ${w.temp}`);
  if (!(s.cold >= 0 && s.cold <= 1) || w.temp <= 0 && s.cold < 0.9) bad.push(`${at}: ${w.temp} degrees, cold ${s.cold}`);
  if (s.back.includes("palms") && (s.sky === "snow" || s.snow > 0 || w.temp < 3)) bad.push(`${at}: ${w.temp} degrees and ${s.sky} among the palm trees`);
  if (s.outfield.length % 4 || s.upper.length !== 2) bad.push(`${at}: its shape`);
}
none(`what's sent matches the game and its weather`, bad); console.log(`        ${games} looked at, skies ${[...seen].join(", ")}`);
check("some of them are in the snow, and some in the sun", seen.has("snow") && (seen.has("sun") || seen.has("clear")));

// what the 3D view knows how to read
const cs = fs.readFileSync("unity/Assets/Scripts/MatchData.cs", "utf8"), part = cs.slice(cs.indexOf("class StadiumData"), cs.indexOf("class", cs.indexOf("class StadiumData") + 20));
const g = marqueeGames(2026, LEAGUE.teams).find((x) => x.outdoor)!, sent = stadiumForUnity(g, weatherFor(g, 1), 2026);
none("Unity has a field for everything that's sent", Object.keys(sent).filter((k) => !new RegExp(`\\b${k}\\b`).test(part)));
const usual = arenaForUnity("TOR", []) as Record<string, unknown>, out = arenaForUnity(g.home, [], sent) as Record<string, unknown>;
check("an ordinary game has no stadium", !usual.stadium); check("an outdoor one has, and no banners hang in it", out.stadium === sent && (out.banners as unknown[]).length === 0);
console.log(`\n${n - failed} of ${n} checks passed`);
process.exit(failed ? 1 : 0);
