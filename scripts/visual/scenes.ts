/**
 * The scenes the 3D view's audit pictures are taken from: real games (the same seeds every time), worked out by the
 * position layer and written as the messages the app would send Unity.  shots.mjs plays them.
 *
 * Run:  node --import tsx scripts/visual/scenes.ts      (writes .cache/visual/scenes/<HOME>.json, not in git)
 */
import fs from "node:fs";
const { LEAGUE } = await import("../../src/ui/league.ts");
const { buildSimTeam } = await import("../../src/engine/roster.ts");
const { simulateGame } = await import("../../src/engine/sim/engine.ts");
const { Choreographer } = await import("../../src/engine/choreo/choreo.ts");
const { stopPlan } = await import("../../src/engine/choreo/broadcast.ts");
const { REPLAY, replayLength } = await import("../../src/engine/choreo/choreo.ts");
const { skinOf } = await import("../../src/engine/choreo/skin.ts");
const { ARENAS, arenaForUnity } = await import("../../src/engine/arenas.ts");
const { teamColor } = await import("../../src/ui/teamColors.ts");
const history = JSON.parse(fs.readFileSync("src/data/generated/history.json", "utf8")) as { champions: Record<string, string> };
type Frame = import("../../src/engine/choreo/choreo.ts").Frame;

/** Home, away, seed: a gondola arena, the Garden's bridges, the saddle roof, two end boards, the biggest board, the smallest rink. */
const GAMES: [string, string, number][] = [["TOR", "MTL", 11], ["NYR", "BOS", 33], ["CGY", "EDM", 22], ["SEA", "VGK", 55], ["DET", "CHI", 66], ["WPG", "COL", 77]];
const SPAN = 420; // show-seconds kept

const byId = new Map(LEAGUE.players.map((p) => [p.id, p]));
const info = (id: number) => { const p = byId.get(id); if (!p) return undefined; const s = p.skater; return { pos: p.pos, skating: s ? (s.speed + s.acceleration + s.agility) / 3 : 60, name: p.name, number: p.jersey ?? null }; };
const team = (tri: string) => LEAGUE.teams.find((t) => t.tri === tri)!;
const club = (tri: string) => ({ tri, name: team(tri).name, shortName: (team(tri) as { short?: string }).short ?? tri, primary: teamColor(tri).primary, secondary: teamColor(tri).secondary, logo: `/logos/${tri}.png` });
fs.mkdirSync(".cache/visual/scenes", { recursive: true });

const cups = (tri: string) => Object.entries(history.champions).filter(([, t]) => t === tri).map(([y]) => ({ kind: "cup", top: "STANLEY CUP CHAMPIONS", big: y }));
// every club's building, for pictures of the arenas alone (shots.mjs plays Toronto's game in the ones with no scene)
fs.writeFileSync(".cache/visual/scenes/arenas.json", JSON.stringify(Object.fromEntries(Object.keys(ARENAS).map((tri) => [tri, { arena: arenaForUnity(tri, cups(tri)), home: club(tri) }]))));

for (const [home, away, seed] of process.argv.includes("--arenas") ? [] : GAMES) {
  const res = simulateGame(buildSimTeam(LEAGUE.players, team(home)), buildSimTeam(LEAGUE.players, team(away)), seed);
  const c = new Choreographer({ home, away, events: res.events, info });
  const frames: Frame[] = [];
  // on until there's a goal in it (and its celebration), up to the whole game
  let goalAt = 0;
  for (let t = 0; t < c.length && (t < SPAN || !goalAt || t < goalAt + 20); ) {
    t += 10; frames.push(...c.advanceTo(t));
    if (!goalAt) for (const e of res.events) if (e.type === "goal") { const g = c.showTime(e); if (g != null && g < t) goalAt = g; break; }
  }
  const saves = res.events.flatMap((e) => { const t = e.type === "shot" && e.result === "save" && e.danger === "high" ? c.showTime(e) : null; return t != null && t < frames.at(-1)!.t ? [t] : []; });
  const setup = {
    arena: arenaForUnity(home, cups(home)),
    home: club(home), away: club(away),
    roles: c.roles.map((r) => ({ id: r.id, team: r.team === "REF" ? "ref" : r.team === home ? "home" : "away", kind: r.kind, number: r.number ?? -1, name: r.name, skin: skinOf(r.id, home).tone, body: skinOf(r.id, home).body ?? "" })),
  };
  // the stoppages and the goals' replays, as Match3D sends them
  const last = frames.at(-1)!.t, stops = res.events.flatMap((e, i) => { const drop = e.type === "faceoff" ? c.showTime(e) : null; return drop && drop < last ? [stopPlan(res.events, i, drop, home, (x) => c.showTime(x))] : []; });
  const clips = res.events.flatMap((e) => {
    const at = e.type === "goal" ? c.showTime(e) : null; if (e.type !== "goal" || at == null || at + 20 > last) return [];
    const near = frames.filter((f) => f.t >= at - REPLAY.before && f.t <= at + REPLAY.after), after = near.find((f) => f.t >= at) ?? near.at(-1)!, from = at + REPLAY.goalAt;
    return [{ from, to: from + replayLength(REPLAY.goalSpeed), at, cam: "goal", side: after.puck[0] < 0 ? -1 : 1, team: e.team === home ? "home" : "away", frames: near }];
  });
  fs.writeFileSync(`.cache/visual/scenes/${home}.json`, JSON.stringify({ setup, frames, goalAt, saves, stops, clips }));
  console.log(`${home}-${away}: ${frames.length} frames to ${frames.at(-1)!.t.toFixed(0)} s, stops ${stops.map((s) => `${s.cause}@${s.from.toFixed(0)}`).join(" ")}, first goal ${goalAt.toFixed(1)}, big saves ${saves.slice(0, 4).map((s) => s.toFixed(0)).join(" ")}`);
}
