# 3D match view: plan

A Football Manager-style 3D view of every game: 3D skaters, goalies and referees, each club's own arena and crowd, and broadcast, director and ice-level cameras. Built in Unity and embedded in the app as a WebGL build.

## How Football Manager does it, and what carries over

- **Positions first, picture second.** FM's match engine works out every player's position and action through the match. The 3D view only presents it. FM has had 3D since FM2009, rebuilt its animation engine for FM22, and moved to Unity for FM26 with motion capture, over 300 animations, new camera angles and cutscenes. Sports Interactive hasn't published how it turns positions into animation.
- **This game's engine is different.** It simulates possessions: faceoffs, carries, passes, shots, hits, penalties and goals, with shot locations, but not where all 12 skaters are second by second. So the first layer to build is a position layer that turns each play into movement for every skater. That is the equivalent of FM's 2D engine output.
- **Animation without motion capture.** Real hockey mocap is rare and paid, so the players are built in code and animated procedurally: a skating stride cycle with leg and arm swing, crossovers in turns, stick handling, wrist and slap shots, passes, body checks, the goalie's butterfly and post-to-post push, and goal celebrations. Each animation is blended by speed and action, as FM blends its mocap clips.

## Architecture

```
game engine (TS) ──events──▶ position layer (TS, tested) ──timeline JSON──▶ Unity WebGL (render only)
                                                                    ▲
React playback (clock, speed, pause) ───────── SendMessage ─────────┘
```

1. **Position layer** (`src/engine/choreo/`, TypeScript):
   - **Input:** a game's event stream, lineups and tactics.
   - **Output:** a timeline at 10 frames a second, holding positions and facing for the 12 skaters, two goalies, three officials and the puck, plus action tags (shoot, pass, check, save, celebrate, faceoff, line change).
   - **Deterministic:** the same game always moves the same way.
   - **Checks:** a new check script covers skating speeds within NHL limits, legal zone entries (no offside), changes at the right bench, the faceoff alignment, and that every goal's shot comes from the engine's spot.
2. **Unity project** (`unity/`, C#, Unity 6 LTS, Web build):
   - **Arena builder:** builds any arena from its profile in `src/engine/arenas.ts`: seating tiers, suite rings, gondolas or bridges, the scoreboard type and size, the roof, glass, boards with made-up sponsor ads (as FM uses its own "FMFC" boards), and the ice with the home club's centre logo from `public/logos`.
   - **Players:** procedural meshes in team colours with names and numbers.
   - **Crowd:** GPU-instanced fans dressed in home and away colours, reacting to goals, hits and saves.
   - **Lighting:** arena lights, shadows and ice reflections.
   - **Outdoor games:** a stadium, sky and the game's weather (snow, rain, sun).
3. **Bridge:**
   - The React component `Match3D` loads the build from `public/unity/`.
   - It sends the match setup and the timeline in chunks.
   - It keeps Unity in step with the existing playback clock: speed, pause, the hold after a goal, intermissions.
   - Unity reports back when it's ready and which camera is in use.
4. **Build:** `scripts/build-unity.ps1` runs the Unity editor headless (`-batchmode -executeMethod BuildScript.WebGL`) and copies the output into `public/unity/`.

## Cameras

- **Broadcast (default):** high at centre ice, opposite the benches, following the puck and zooming with play. Each arena's height and distance come from its profile.
- **Director:** cuts like FM's cinematic camera:
  - a wide shot at faceoffs;
  - low behind the net on chances;
  - a close-up of the scorer and the celebration after a goal;
  - a replay of each goal from another angle.
- **Ice level:** low along the boards behind the glass, as in broadcast rinkside shots.

## Arena research (32 of 32)

`src/engine/arenas.ts` has every 2026-27 arena with its opening year and hockey capacity. It also records each one's seating tiers, suite rings, scoreboard, roof, press location, main camera and distinctive features. Examples:

- MSG's Chase Bridges and circular roof
- Bell Centre's four levels and press gondola
- Scotiabank Arena's Foster Hewitt gondola
- Little Caesars Arena's gondolas and record board
- Climate Pledge Arena's 1962 roof and dual end boards
- Canada Life Centre's tight bowl
- Delta Center's hockey rebuild
- the Saddledome's saddle roof

**Gaps:**
- **Press boxes and cameras:** published for only a few arenas (marked "reported"). The rest are estimated from the press level, and can be tuned by eye once each arena renders.
- **Seat colours:** not researched; the home club's colour stands in.

## Status (Nov 13, 2026)

Phases 1 and 2 are in, with a first pass at phases 3 and 4.
- **Position layer:** passes its checks.
- **Unity:** builds headless (5.7 MB) and runs in the app. It draws each arena from its profile, the crowd and the procedural players, with all three cameras, in step with playback.
- **Still to do:**
  - Lighting and materials: URP, reflections on the ice, softer light.
  - Player models and animation: better proportions, real skating strides, the goalie's movement.
  - Crowd detail.
  - Each arena tuned by eye against broadcast footage.
  - Goal replays and outdoor weather.

## Players (Nov 13, 2026)

The players are made in Blender (Steam install) by `scripts/blender/make_players.py`, run headless:
- **Bodies:** MPFB, the MakeHuman add-on, builds realistic bodies with faces, skin, eyes and eyebrows on the game-engine skeleton. The bodies and the system assets are CC0.
- **Gear:** `scripts/blender/gear.py` models the hockey gear around each body (jersey and sleeves, breezers, socks, gloves, helmet and visor, skates with holders and blades; goalie pads, blocker, catching glove and caged mask; an official's long pants). The gear keeps the body's skin weights.
- **Variants:** four skaters of different builds and skin tones, a goalie and an official. Each is exported to `unity/Assets/Resources/Players` (generated, so not in git).
- **In Unity:** `ModelSkater.cs` dresses each player in his club's kit with the `NHL/Kit` shader: home dark, road white, hem, sleeve and sock stripes, his name and number on the back, and the crest on the chest. It poses the skeleton by IK with the same motion as the procedural figures, which remain as a fallback.

## Phases

1. Position layer and its checks (no Unity needed).
2. Unity project, bridge and build script; one arena, players as simple shapes, the broadcast camera, and the clock in step with the playback.
3. Procedural players and animation: stride, stick handling, shots, passes, checks, goalie saves, celebrations.
4. The arena builder for all 32, with the crowd, lighting and ice.
5. Director and ice-level cameras, goal replays, and outdoor games with weather.
6. Performance: level of detail and instancing, and a quality setting for slower machines.

## Needs from you

- Unity Hub installed and signed in, with the Unity 6 LTS editor and its Web Build Support module, and the free Personal license activated.
