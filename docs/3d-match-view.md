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
     - `Oval.cs`: the path round the rink that everything else is placed along. `Bowl.cs`: seats, stairs, entrances, suites, walls, and each seat's way out.
     - `Hanging.cs` and `Screens.cs`: the scoreboard, the ribbon boards and what they show. The app sends the clock with `SetBoard("period|clock|home shots|away shots|power play club|time left")`.
     - `Roof.cs`: steelwork, lamps, speakers and banners. `Landmarks.cs`: what only one building has (`extras` in `arenas.ts`).
   - **Players:** procedural meshes in team colours with names and numbers.
   - **Crowd:** GPU-instanced fans dressed in home and away colours, reacting to goals, hits and saves (made by `scripts/blender/make_fans.py`, moods in `CrowdMood.cs`).
   - **Lighting:** arena lights, shadows and ice reflections.
   - **Outdoor games:** a stadium, sky and the game's weather (snow, rain, sun).
3. **Bridge:**
   - The React component `Match3D` loads the build from `public/unity/`.
   - It sends the match setup and the timeline in chunks.
   - It keeps Unity in step with the existing playback clock: speed, pause, the hold after a goal, intermissions.
   - Unity reports back when it's ready and which camera is in use.
   - The broadcast's graphics (the score bar, goals, penalties, period breaks) are drawn by the app over the canvas: `Broadcast.tsx`, with what they say and when in `tvGraphics.ts` (`scripts/broadcast-check.ts`). Only the puck carrier's name tag is Unity's (`NameTag.cs`).
4. **Build:** `scripts/build-unity.ps1` runs the Unity editor headless (`-batchmode -executeMethod BuildScript.WebGL`) and copies the output into `public/unity/`.

## Cameras

- **Broadcast (default):** high at centre ice, opposite the benches. The timeline runs ahead of the clock, so it pans in one smooth curve to where the puck is going (`Timeline.Lead`) and zooms only when play settles in a zone. Each arena's height and distance come from its profile.
- **Director:** cuts like a TV truck (`Director.cs`):
  - the broadcast camera in play, and low behind the net on chances;
  - in a stoppage, a close-up of whoever it's about, then the bench, the crowd or the building. The app sends each stoppage before it comes (`Stops`, from `src/engine/choreo/broadcast.ts`);
  - from beside the two men in a fight.
- **Ice level:** low at the near boards, sliding along them to see past anybody in the way.
- **Close-up:** at head height, trailing the play. It backs off for a puck with nobody near it, and cuts to the other end of the play when its picture has been empty for a third of a second.
- **A timeout** (a live game only): at the next whistle both clubs skate to their benches (`TIMEOUT`, `timeoutAt` in `choreo.ts`), and every camera that follows play goes to the bench that called it.
- **Replays, in every mode:** a goal from three cameras, a period's highlights from two each, with a wipe in and out (`Wipe.cs`).
- A man right up against a low camera fades out of the picture (`Fade.cs`).

## Effects

- **The goal moment** (`GoalMoment.cs`) runs on what Unity sees: the red light on the puck being in a net, the show on the home men celebrating. The show plays at speeds up to 4; faster than that, only the light. `Calm` (from the app, when the system asks for reduced motion) leaves a half dim and still lights.
- **House lights and spotlights** are part of the one light calculation (`Rig.cginc`: `_RigDown`, `_RigSpots`). Their loops run no times when nothing is lit.
- **Snow** (`Snow.cs`): anything may ask `ModelSkater.Spray` for particles; they're turned into flecks that the shader flies.
- **The net** (`Twine.cs`) moves the drawn puck once it's in, and tells the mesh where it was hit.

## Skin tones

`src/engine/choreo/skin.ts` has the tone (0 fair to 4 darkest) of every real player who isn't fair, read from the NHL's headshots. It goes to Unity with each role (`skin`, and `body` where a player needs one of the eight models in particular). `ModelSkater.TryMake` picks a body that goes with the tone, and `Kit.shader` tints the skin. To fix a player, change their line.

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
- **Scoreboard sizes, roof steel and where the landmarks stand:** mostly estimates; the comments in `arenas.ts` say which are published.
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

## How the play is decided (Dec 21, 2026)

The engine decides the possession, the shot, who takes it, from where, when, and whether it goes in. `choreo.ts` decides only how the players get there, and nothing it does changes a result.

- **The man with the puck** stays out of the prime scoring area unless the engine has a shot coming. He skates where there's room and help, and moves the puck after a second or two, always for a reason: he's pressed, a mate is free, or he's hounded and puts it off the boards. `Choreographer.reason` says which.
- **His mates** each have a job that follows the puck (in front of the net, near enough to help, high, the points), dealt again when it changes hands, and look for open ice near it.
- **The defenders** take a man each, goal-side. The nearest goes to the puck, the others sag toward the net the farther it is from their man, and they switch a beat after a pass.
- **Loose pucks** (chips, pokes, broken-up passes) are won by the club the engine says has the puck.

**Tools:**
- `scripts/play-map.ts` draws possessions from above and counts what the carrier does. `scripts/play-map-shot.mjs` turns them into pictures.
- `scripts/play-gap.ts` measures it against the NHL.
- `scripts/play-check.ts` is in the check suite, so the old habits can't come back unnoticed.

**A game, before and after, against the NHL:**

| | Before | After | NHL |
|---|---|---|---|
| Carries into the inner slot with no shot coming | 153 | 0.1 | no figure |
| Seconds a touch (5-on-5) | 4.1 | 1.8 | 1.3 |
| Feet carried, touches over a second (F, D) | 77, 79 | 33, 31 | 38, 33 |
| Completed passes | 387 | 405 | about 420 |
| Attackers standing still in the zone | 63% | 10% | no figure |
| Touches a man, per 20 minutes | 24 | 45 | 33 to 34 |
| Play with the puck on somebody's stick | 81% | 67% | 33 to 36% |

**Sources:** touches and carries from the league's tracking in 2023-24 (Iaboni et al. 2025), passes from 2021-22 (Radke et al. 2023), and shots, entries and stoppages from 50 public play-by-plays (`scripts/fetch-nhl-reference.mjs`, cached in `.cache/nhl-ref`). The league's goal tracking refuses automated requests, so it isn't used. There's no public figure for where players stand away from the puck: the jobs and the defending are judgement, not measurement.

## Players (Nov 13, 2026)

The players are made in Blender (Steam install) by `scripts/blender/make_players.py`, run headless:
- **Bodies:** MPFB, the MakeHuman add-on, builds realistic bodies with faces, skin, eyes and eyebrows on the game-engine skeleton. The bodies and the system assets are CC0.
- **Gear:** `scripts/blender/gear.py` builds the hockey gear from rings measured off each body and pushed out by the padding: jersey and sleeves, breezers, socks, gloves, helmet and clear visor, skates with holders and blades; goalie pads, blocker, trapper and caged mask; an official's long pants and bare hands. Cloth takes the nearest skin's weights, hard gear rides on one bone.
- **Variants:** eight skaters of different builds and skin tones, two goalies and two officials. Each is exported to `unity/Assets/Resources/Players` (generated, so not in git).
- **Far-off versions:** `scripts/blender/make_far.py` makes a lighter `_far` copy of each for the cameras in the stands; without the copies the full models are used everywhere.
- **Making them:** a Unity build runs `scripts/make-models.ps1`, which makes any model, far-off copy or crowd that's missing or out of date (`scripts/blender/models.json` has the versions).
- **In Unity:** `ModelSkater.cs` dresses each player in his club's kit with the `NHL/Kit` shader: home dark, road white, each club's own stripes (`Stripes`), cloth folds, his name and number on the back, and the crest on the chest. It poses the skeleton by IK with the same motion as the procedural figures, which remain as a fallback. `StickLook.cs` puts the stick's look on it: shaft, taped blade, knob, goalie paddle.
- **Checking the animations:** `Nhl3D.PoseRender.Sheets` draws any of them as a contact sheet. What there is, what's missing and what's next is in [animation-checklist.md](animation-checklist.md).

## Phases

1. Position layer and its checks (no Unity needed).
2. Unity project, bridge and build script; one arena, players as simple shapes, the broadcast camera, and the clock in step with the playback.
3. Procedural players and animation: stride, stick handling, shots, passes, checks, goalie saves, celebrations.
4. The arena builder for all 32, with the crowd, lighting and ice.
5. Director and ice-level cameras, goal replays, and outdoor games with weather.
6. Performance: level of detail and instancing, and a quality setting for slower machines.

## Needs from you

- Unity Hub installed and signed in, with the Unity 6 LTS editor and its Web Build Support module, and the free Personal license activated.
