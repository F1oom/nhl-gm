# Visual overhaul of the 3D match view

The audit and the plan, written Dec 21, 2026, and OK’d the same day. **Areas 1 (light and speed), 2 (the rink), 3 (players and sticks), 4 (the crowd), 5 (the arena), 6 (the cameras), 7 (the effects) and 8 (the on-screen graphics) are done.** That is the whole plan. The finished animations are [joined in](#joined-with-the-animations-done-dec-22-2026) too. The audit's numbers and pictures below are from before any changes.

**The goal:** it should look like a real TV hockey broadcast and still run smoothly in a browser, with no paid assets.

## The short version

- **What hurts most is the building, not the players.** Everything beyond the boards is black, the ice is flat grey-blue, and its lines are jagged. That fills most of the picture in the broadcast view.
- **Several things are bugs, not missing art.** The LED ribbon boards never show, the scoreboard's text shows through from behind, jersey sleeve stripes run down the arm instead of around it, and restarting a match adds a second set of lights.
- **There is room to add detail, if waste is cut first.** The players, the lights and the crowd are all drawn wastefully, and the view freezes for a few seconds after loading. Fixing that comes first and pays for the rest.
- **Moving to URP isn't worth it now.** The reasons are below.

## Area 1, light and speed: done (Dec 21, 2026)

![Before and after](visual-overhaul/area1/before-after.jpg)

**What changed**

- **One light calculation** (`Shaders/Rig.cginc`, numbers in `Rig.cs`) replaces six lights. The ice throws light back up at the players, so dark jerseys read as their real colour.
- **Whiter ice,** the same in every arena: 220 out of 255 in all six, up from 183.
- **Stands you can see.** Seats, ledges, walls and roof beams are dim but visible. The picture's contrast step was also cutting dark greys to pure black.
- **Clear shadows,** plus a soft dark patch under each skate.
- **Restarted matches** no longer stack up lights.
- **Players:** 17 materials became 3. In the far cameras each man is about 3,600 triangles instead of 31,000 (`scripts/blender/make_far.py`).
- **Crowd:** drawn in sections, and only the ones the camera sees. Shirts are now the clubs' true colours, where they used to be washed out.
- **The freeze after loading is gone.** The longest frame just after loading is under a tenth of a second.

**Speed** (typical frame, same method as below)

| Card and size | Camera | Before | After | Average frames a second, after |
|---|---|---|---|---|
| RTX 4070, 1920x1080 | Toronto, broadcast | 12.5 and 15.9 ms | 1.4 and 1.5 ms | 685 and 651 |
| RTX 4070, 1920x1080 | Toronto, close-up | 9.4 and 9.4 ms | 2.0 and 2.0 ms | 483 and 475 |
| RTX 4070, 1920x1080 | Winnipeg, broadcast | 11.6 and 9.8 ms | 1.5 and 2.0 ms | 663 and 508 |
| Built-in Radeon, 1280x720 | Toronto, broadcast | 46 and 44 ms | 5.1 and 5.1 ms | 196 and 197 |
| Built-in Radeon, 1920x1080 | Toronto, broadcast | 49 ms | 9.6 ms | 104 |

The game still caps at 60. Broadcast draws 134 things a frame instead of about 2,100. **Size:** 22.2 MB, up from 20.6, for the far-off players.

**Still there:** switching to the close-up camera can take one frame of about a tenth of a second the first time. Better light also shows up faults that the dark used to hide, such as the officials' jagged beards and the lengthwise sleeve stripes. Those are in area 3.

## Area 2, the rink: done (Dec 21, 2026)

![Before and after](visual-overhaul/area2/before-after.jpg)

**What changed**

- **Ice:** lines and circles are worked out by the graphics card instead of read from a picture, so they stay smooth at any distance. The full NHL markings are there. Fine scratches show, and snow builds up through each period, most where play is heaviest. Skaters leave tracks. The ice mirrors the boards, players and nets.
- **Centre logo:** painted under the scratches, and the red line now stops at it. It’s cleaner, but **still soft**, because the files are 42 to 63 pixels across. Crests get a thin white edge so Toronto’s blue leaf shows on blue.
- **Boards:** 14 made-up sponsors with real wordmarks, two strips in the home club’s colour, a cap rail, seams and doors. The order differs by arena. Four sponsors are painted on the ice.
- **Glass:** separate panes with edges, faint reflections and scuffs. It no longer bleaches the front rows.
- **Nets:** a curved frame, real mesh, padding and a white skirt.
- **Benches and penalty boxes:** benches, doors, bottles, towels, stick racks and a scorer’s table, sunk into the stands where rows used to run through them.
- **Safety netting:** fine dark mesh from the glass to the roof at both ends.

**Speed** (same method as below)

| Card and size | Camera | Area 1 | Area 2 | Average frames a second now |
|---|---|---|---|---|
| RTX 4070, 1920x1080 | Toronto, broadcast | 1.4 and 1.5 ms | 1.6 and 1.6 ms | 619 and 597 |
| RTX 4070, 1920x1080 | Toronto, close-up | 2.0 and 2.0 ms | 2.1 ms | 467 |
| RTX 4070, 1920x1080 | Winnipeg, broadcast | 1.5 and 2.0 ms | 1.6 and 1.6 ms | 617 and 622 |
| Built-in Radeon, 1280x720 | Toronto, broadcast | 5.1 and 5.1 ms | 6.4 and 6.4 ms | 157 and 157 |
| Built-in Radeon, 1280x720 | Toronto, close-up | 6.6 and 6.4 ms | 7.1 and 7.2 ms | 141 and 140 |
| Built-in Radeon, 1920x1080 | Toronto, broadcast | 9.6 ms | 12.2 ms | 83 |

The ice’s mirror costs about 0.4 ms of that on the Radeon at 720p. **Size:** 22.6 MB, up from 22.2. The sharper logos add 2.6 MB to the app itself, loaded two at a time.

**Still there**

- The penalty boxes stay empty: the game takes a penalized player off the ice as he reaches the door. Coaches and scorers come with the crowd, in area 4.
- Skaters sometimes swing up to 3 feet through the boards for a second. That’s movement, not looks, so I left it.

## Area 3, players and sticks: done (Dec 21, 2026)

![Before and after](visual-overhaul/area3/before-after.jpg)
![The goalie's mask](visual-overhaul/area3/goalie-mask.jpg)

**What changed**

- **Bugs:** stripes go round the sleeves instead of down them, the number is clear of the pants, the crest is on the chest, and crests and sleeve numbers are no longer mirrored. Officials have striped sleeves, and referees have orange armbands.
- **Jerseys:** a looser cut with cloth folds and a collar, and a stripe pattern for each club. Montréal, Washington, Florida, New Jersey and Philadelphia now wear their real red or orange at home instead of navy or black.
- **Helmets:** a real shape with vents, white on the road, and a clear visor, so faces show. Beards are painted into the skin.
- **Gear:** gloves with cuffs and fingers, padded breezers with a side stripe, socks over shin pads, and boots with laces and blade holders.
- **Goalies:** shaped pads with rolls and straps, a blocker, a trapper with a pocket, and a mask modelled on your pictures: ridged shell, long chin, a cage that curves both ways, air holes, and webbing straps with clips. Brand names are left off.
- **Sticks:** a flat-sided shaft, a curved and taped blade, a knob, and a paddle on the goalie's.

**Speed** (old and new builds in turn on the same evening, two runs each. The PC was busier than when area 2 was timed, so compare across a row, not with the table above)

| Card and size | Camera, Toronto | Area 2 | Area 3 | Average frames a second now |
|---|---|---|---|---|
| RTX 4070, 1920x1080 | Broadcast | 2.7 and 2.5 ms | 2.6 and 2.6 ms | 387 and 387 |
| RTX 4070, 1920x1080 | Close-up | 3.7 and 3.3 ms | 3.5 and 3.5 ms | 289 and 282 |
| Built-in Radeon, 1280x720 | Broadcast | 7.0 and 6.5 ms | 7.0 and 7.2 ms | 140 and 139 |
| Built-in Radeon, 1280x720 | Close-up | 8.7 and 7.4 ms | 8.6 and 8.7 ms | 117 and 116 |

On the Radeon in the broadcast view, the slowest one frame in twenty went from about 8 ms to 13 ms, still inside the 16.7 ms that 60 frames a second allows. Draw calls went from 162 to 176. **Size:** 21.7 MB, down from 22.6.

**Still there**

- **Hands on the stick:** they don't always close round it, and the blade doesn't always lie flat. The animation job places both. **Fixed by [joining the animations](#joined-with-the-animations-done-dec-22-2026).**
- **Bulkier gear may poke through** in some poses. **Checked after the join:** see the same section.
- ~~When a goalie bows his head, the mask's long chin can dip into his collar.~~ Fixed Dec 22, 2026: the chin is shorter and the front of his collar is cut lower.

## Area 4, the crowd: done (Dec 21, 2026)

![Before and after](visual-overhaul/area4/before-after.jpg)
![Late in the game](visual-overhaul/area4/moods.jpg)

**What changed**

- **Real people:** four builds (`scripts/blender/make_fans.py`) with 12 faces, hair, beards, hands and shoes, where there used to be bald mannequins. Some have brought children.
- **Clothes:** club sweaters home and away with stripes, crest and number, plain shirts, open jackets, caps, toques and scarves.
- **Habits:** sitting, leaning in or back, talking, drinking, on the phone, standing. Each fan changes what they're doing every 7 to 17 seconds, never all at once. About three seats in a hundred are empty, even at a sellout.
- **Reactions** (`Scripts/CrowdMood.cs`):
  - A goal: one side is up with arms in the air, the other has hands on heads.
  - A hard save or a big hit: that side applauds. After a save, the other side groans.
  - The puck in tight: people lean in, then clap.
  - The last minutes of a one-goal or tied game: most of the building stands.
  - Down three or more late: that side's seats empty as the third period goes on.
- **People at work:** three coaches in suits behind each bench, and staff at the scorer's table and the penalty box doors.
- **The far rows** are flat pictures of the same people, taken as the arena loads.

**Speed** (this build and area 2's, timed in turn on a quiet PC, two runs each. I didn't keep a copy of area 3's build; its own numbers are above)

| Card and size | Camera, Toronto | Area 2 | Area 4 | Average frames a second now |
|---|---|---|---|---|
| RTX 4070, 1920x1080 | Broadcast | 2.4 and 2.4 ms | 1.8 and 1.8 ms | 553 and 559 |
| RTX 4070, 1920x1080 | Close-up | 3.0 and 3.0 ms | 2.3 and 2.3 ms | 431 and 436 |
| Built-in Radeon, 1280x720 | Broadcast | 6.4 and 6.5 ms | 7.6 and 7.8 ms | 130 and 130 |
| Built-in Radeon, 1280x720 | Close-up | 7.2 and 7.4 ms | 9.1 and 9.3 ms | 105 and 105 |

On the Radeon, the slowest one frame in twenty takes 13 to 14 ms, inside the 16.7 ms that 60 frames a second allows. One frame just after loading takes longer than before: about 0.13 seconds on the RTX 4070 and 0.18 on the Radeon, against 0.02. **Size:** 23.4 MB, up from 21.7.

**Still there**

- **People leaving early stand up and are then gone.** Fixed in area 5: they walk out.
- In the far rows, fans change pose in one step rather than moving smoothly. I couldn't see it at that distance in the pictures.
- Seen from right behind, the nearest heads are plain, smooth hair.

## Area 5, the arena: done (Dec 22, 2026)

![Before and after](visual-overhaul/area5/before-after.jpg)
![All 32 arenas](visual-overhaul/area5/arenas.jpg)
![What only one building has](visual-overhaul/area5/landmarks.jpg)

**What changed**

- **A real seating bowl** (`Scripts/Bowl.cs`): rows of folding seats in the club's colour, aisles with stairs and handrails, entrances with lit halls behind them, fronts and back walls on every tier. The number of rows is set so the seats come out within 5% of each building's capacity.
- **Suites** with rooms behind the glass: lamps, doors, televisions and people, each a little different.
- **The scoreboard** (`Hanging.cs`, `Screens.cs`): score, clock, period, shots and the power play, the same numbers as the score bar. The big faces show the game live, filmed by a camera of the arena's own. Most are four-sided. Dallas, Detroit, New Jersey and Tampa have one screen all the way round, St. Louis has a second row below, and Seattle has a pair over the ends.
- **Ribbon boards** that take turns with the club's name, sponsors and the score, and change for a power play or a goal.
- **The roof** (`Roof.cs`): steelwork, catwalks with the lamps on them, speakers and air ducts. The Garden, Seattle, Calgary, Detroit and the Islanders have roofs of their own.
- **What only one building has** (`Landmarks.cs`): Columbus's cannon, San Jose's shark head, Vegas's castle, Tampa's organ and Tesla coils, Minnesota's lighthouse, Nashville's band stage, Carolina's bar, the press gondolas in Montréal and Toronto, Detroit's gondolas, the Garden's bridges, and loge tables in Pittsburgh and Edmonton.
- **People leaving early walk out:** along the row, up or down the stairs and through a door. That was left over from area 4.

This answers rows 1, 13, 14, 23, 24 and 27 of the audit's table.

**Speed** (this build and area 4's in Toronto, on Dec 22; area 4's RTX 4070 numbers are from the day before)

| Card and size | View | Area 4, frames a second | Area 5, frames a second |
|---|---|---|---|
| RTX 4070, 1920x1080 | Broadcast | 553 and 559 | 560 |
| RTX 4070, 1920x1080 | Close-up | 431 and 436 | 447 |
| Built-in Radeon, 1280x720 | Broadcast | 130 | 119 |
| Built-in Radeon, 1280x720 | Close-up | 106 | 99 |
| Built-in Radeon, 1280x720 | The scoreboard and its video in sight | 155 | 127 |
| Built-in Radeon, 1280x720 | The same, with fans walking out | not in it | 126 |

One run each for area 5. On the Radeon the slowest one frame in twenty takes 15 to 16 ms in play, and 20 ms with fans walking out, so an odd frame there misses 60 a second. Loading takes about 5 seconds, as before. **Size:** 23.5 MB, up from 23.4.

**What's known and what's a guess**

- **Published:** the boards of Edmonton (46 x 46 ft), Detroit (5,100 sq ft) and New Jersey (9,585 sq ft), and the cannon's section. The other boards' sizes are estimates.
- **From the clubs' and arenas' own pages:** that the shark, castle, coils, organ, lighthouse and stage are there. What they look like is our own simple version, and which end or corner most of them are at is a guess.
- **Guesses:** which way most roofs' steel runs, and seat colours, which are the club's colour everywhere.

**Still there**

- Buildings we know nothing special about still look much alike apart from colour, tiers and suites: Anaheim, Boston, Florida, Ottawa and others.
- The arena's own video shows the ice, boards and players but no crowd, so it stays aimed below the seats.
- The scoreboards hang higher than some real ones, to stay out of the game camera's picture.

## Area 6, the cameras: done (Dec 22, 2026)

![Before and after](visual-overhaul/area6/before-after.jpg)
![The director and the replays](visual-overhaul/area6/director.jpg)

**What changed**

- **Broadcast** (`CameraRig.cs`): the game's moves are worked out ahead of time, so the camera now pans along a smooth curve to where the puck is going instead of chasing it. It zooms only when play settles in a zone. Fans whose heads would be in front of the ice aren't drawn, and the camera tips down when play is along the near boards.
- **Ice level:** the camera slides along the boards to see past anyone in the way. Anyone who still comes within about 8 feet of the lens fades out.
- **Director** (`Director.cs`): in a stoppage it cuts to the man it's about (the scorer, the beaten goalie, a penalized player), the bench, the crowd or the building. Fights are shot from beside the two men. The game camera is back at least 3.4 seconds before the puck drops.
- **Goal replays:** three cameras, one after another: the play from the side or from ice level, low behind the net, then over the crease. A period's highlights get two each. They fill the same pause as before, so the game's timing hasn't moved.
- **The wipe** (`Wipe.cs`): a slanted sweep in the club's colours with its crest, into and out of each replay. It's our own design.
- **Close-up** also got better: the puck leaves its picture less often.

Replays, the wipe and the fading work in every camera mode. This answers rows 11, 19 and 26 of the audit's table, and the replay half of 22.

**How the cameras move** (the same minute of play in Toronto, New York and Calgary, measured by `scripts/visual/camera.mjs`)

| Camera | What | Before | Now |
|---|---|---|---|
| Broadcast | How sharply it turns, degrees a second each second (95th percentile) | 31 to 36 | 7 to 10 |
| Broadcast | Times a minute the zoom changes direction | 20 to 27 | 8 to 12 |
| Broadcast | Puck out of the picture | 0 to 6% of the time | 0 to 0.8% |
| Ice level | Somebody in front of the puck | 13 to 16% | 5 to 6% |
| Ice level | One man filling over 15% of the picture | 6 to 13% | 0.3 to 4% |
| Close-up | Puck out of the picture | 26 to 32% | 2 to 12% |

**Speed** (Toronto, one run each, frames a second)

| Card and size | View | Area 5 | Area 6 |
|---|---|---|---|
| RTX 4070, 1920x1080 | Broadcast | 580 | 584 |
| RTX 4070, 1920x1080 | Ice level | 374 | 509 |
| RTX 4070, 1920x1080 | Close-up | 464 | 461 |
| Built-in Radeon, 1280x720 | Broadcast | 119 | 118 |
| Built-in Radeon, 1280x720 | Ice level | 101 | 120 |
| Built-in Radeon, 1280x720 | Close-up | 93 | 91 |

The ice-level camera's gain is mostly that it now stands somewhere else and sees less. **Size:** 23.6 MB, up from 23.5.

**Still there**

- **Ice level isn't clear every moment.** A man farther than 8 feet away can still cross in front of the puck.
- In the lowest buildings a sliver of empty near seats shows in the bottom corner when play is deep in that end.
- The ice-level and close-up cameras turn quickly when the puck goes past them.
- The director shows the crowd in place of a bench that hardly anyone has sat on yet, early in a game. **Fixed by joining the animations:** both benches are full from the start.

## Area 7, the effects: done (Dec 22, 2026)

![Before and after](visual-overhaul/area7/before-after.jpg)
![Moments](visual-overhaul/area7/moments.jpg)

**What changed**

- **The goal light** (`GoalMoment.cs`): a red dome on a stand behind the glass, with a beam that sweeps round and really lights the crowd, the glass and the net. In the app the old light almost never came on, because it waited for a message that a goal's stoppage cancelled. Now it comes on when the puck is in the net.
- **The home goal:** the house lights go down for about five seconds. Four spotlights in the club's colours sweep the ice and crowd, two white ones find the scorer, and small lights sparkle in the seats. A visitors' goal gets the red light only.
- **Columbus's cannon fires, San Jose's shark comes down** with smoke in its mouth, and Tampa Bay's coils spark.
- **The horn waits for the puck.** It used to sound as the shot left the stick. Now it comes with the red light, about half a second later.
- **The net** (`Twine.cs`): the mesh gives where the puck hits it, ripples and settles, and the puck drops inside. It shows best in slow-motion replays.
- **Ice spray** (`Snow.cs`): thousands of small flecks with a fine mist, thrown the way the skate pushes. They land and lie on the ice for a moment. A little comes off the puck and the sticks too.
- **Stray bright dots in the crowd are gone.** They had been there since area 4.

**Flashing.** No light in the show flashes quickly: the beams turn, and each sparkle comes at most once every second and a half. If the computer asks for reduced motion, the lights only dim halfway and stay still, with no sparkles, beams or smoke.

This answers rows 22 and 25 of the audit's table, and the last part of row 8.

**Speed** (Toronto in play; the RTX 4070 is the middle of three runs of each build, taken in turn, and the Radeon is one run each)

| Card and size | View | Area 6, frames a second | Area 7, frames a second |
|---|---|---|---|
| RTX 4070, 1920x1080 | Broadcast | 406 | 390 |
| Built-in Radeon, 1280x720 | Broadcast | 117 | 113 |
| Built-in Radeon, 1280x720 | Ice level | 117 | 111 |
| Built-in Radeon, 1280x720 | Close-up | 90 | 87 |
| Built-in Radeon, 1280x720 | The five seconds around a home goal (Winnipeg) | 80 | 65 |
| Built-in Radeon, 1280x720 | The house lights down, from the director's camera (Winnipeg) | 65 | 63 |

The computer was slower than on the day of area 6's own table (584 on the RTX 4070), so compare across a row here, not between tables. **Size:** 23.6 MB, the same.

**Still there**

- The full show plays only at the "Live" speed, the 3D view's usual one. At "Watch" and faster it would go by in a second, so there you get the red light only.
- The app's own Goal card covered the middle of the picture for the first two and a half seconds of the show. **Fixed in area 8.**

## Area 8, on-screen graphics: done (Dec 22, 2026)

![Before and after](visual-overhaul/area8/before-after.jpg)
![The graphics](visual-overhaul/area8/graphics.jpg)

One design of our own for everything drawn over the picture, sized from the picture's width, so it reads the same in the page and full screen. A club's crest sits on white and its colour ends on a slant, like the replay wipe. No real broadcaster's look is copied.

**What changed** (`src/ui/Broadcast.tsx`; what each graphic says and when is in `src/ui/tvGraphics.ts`)

- **The score bar:** logos, goals, shots, the period and its clock. A power play's clock drops down under the club that has it ("5 on 3" when it's more than one man), and so do an empty net and a shootout's attempts. A tab slides out of the end to say why play stopped. The scoring club's number flashes three times, slowly.
- **The start of the game:** the two clubs, who's in goal and the arena, as they line up. In a game that counts, each club's record and its goalie's too.
- **A goal:** the scorer, the time and how he scored, along the bottom while the crowd celebrates; then, after the replay, the assists. In a game that counts it has his goals this season, and each man's assists. The old card in the middle of the picture is gone from the 3D view (the 2D rink keeps it).
- **Penalties:** who, for what and how long. A fight's come up once it's been broken up.
- **Period breaks and the final:** goals by period, and shots.
- **Penalty shots and shootouts:** who's shooting on whom, then how it went.
- **The replay label and the puck carrier's name tag** (`NameTag.cs`) match. The tag's pixel-style letters are gone: names are in the app's own typeface.
- With reduced motion set on the computer, nothing slides or flashes.

This answers row 18 of the audit's table, and what area 7 left over.

**Faster speeds.** At 1× (real time) each graphic gets five to eight seconds. At 4× they pass quickly. Past that, only goals, shootouts, a coached game's intermissions and the final show, because the rest would be a flicker.

**Checked:** `scripts/broadcast-check.ts` plays 24 whole games through the timing rules: every one of the 138 goals, 142 penalties and 53 period breaks got its graphic, and none covered a replay.

**Speed:** about 3% on the RTX 4070 (345 frames a second with the graphics, 357 with them hidden, full screen at 1600x900, in turn). It wasn't measured on the built-in Radeon. **Size:** 23.7 MB, up 0.1.

**Still there**

- If the arena takes long to load, the game has already started, and the opening graphic comes up a few seconds into play.
- On a phone held upright the picture is so small that a big graphic covers about a third of it.
- An outdoor or Global Series game names its real venue, but the 3D view still draws the home club's own arena.

## Club logos: done (Dec 22, 2026)

![Four of them at centre ice](visual-overhaul/logos.jpg)

You supplied files of 1200 to 1500 pixels for all 32 clubs. `scripts/visual/logos.mjs` crops and centres each one, leaves out the ® and ™ marks, and writes two sizes: 1024 pixels for the 3D view and 256 for the app's own pages. They're used everywhere: centre ice, jerseys, the scoreboard, the ribbon boards, the replay wipe and the menus.

- Edmonton's and Tampa Bay's white was see-through in the files, so it's filled in. Otherwise the ice or a navy jersey would show through.
- Boston's is the newer logo, with the gold B.
- On the dark start screen each logo has a thin pale edge, so Washington's navy lettering shows.
- A match loads in the same 4.8 seconds as before. The app itself is about 5 MB bigger, and the 3D build is the same size.

## Skin tones: done (Dec 22, 2026)

![Fifteen players](visual-overhaul/skin-tones.jpg)

You spotted that Lane Hutson and Michael Bunting were drawn as Black. The body was picked from a player's id number, and three of the eight skaters aren't white, so more than a third of the league came out wrong.

- Each player now has one of five tones (`src/engine/choreo/skin.ts`). It lists the 60 rostered players and prospects who aren't fair, plus Kevin He, who is fair but gets a different face. Everyone else is fair.
- The tones come from the players' official NHL headshots: all 841 on a roster, and the prospects who have one. The skin was measured, then checked by eye. Wikipedia's [list of Black NHL players](https://en.wikipedia.org/wiki/List_of_black_NHL_players) and [race and ethnicity in the NHL](https://en.wikipedia.org/wiki/Race_and_ethnicity_in_the_NHL) were the cross-check. No photo is kept or shipped.
- In the game the five tones come out in nearly the same steps as in the photos.
- Invented players and officials follow the league's own mix: about one in twenty isn't fair.
- `scripts/skin-check.ts` checks the list against the game's players.

**What it isn't:** a likeness. Faces, hair and beards still come from the eight bodies. A prospect with no headshot is drawn fair.

## Joined with the animations: done (Dec 22, 2026)

![Before and after](visual-overhaul/joined/before-after.jpg)

All eleven rounds of the animation job are in this branch, by merging `master`. The motion is as you approved it.

**What the animations fix here**

- **Both gloves hold the stick, the blade lies flat,** and the puck stays on the blade.
- **The benches are full.** The men on them are the real line-up, and they hop over the boards to change.
- **A penalized player skates to the box,** goes in through its door, sits, and comes out when his time is up.
- **Fights and scrums:** gloves and sticks drop on the ice, bare hands come up, and the linesmen step in.

**What had to be rebuilt to fit the new look**

- **The penalty box doors** (`Rink.cs`): each carries its own piece of the sponsor's board and its own pane of glass, so the ad runs unbroken when it's shut. The box floor, its seat and the attendant are higher, so a man sitting there shows over the boards.
- **A way out at the end of each bench,** for a man who's thrown out of the game.
- **Dropped gloves and bare hands** (`ModelSkater.cs`): rebuilt for the new players, whose gear is all one material.
- **The cameras** look at a fight from the side, and at a scorer the way he's really facing.

**Checked:** the animation job's whole set of pose sheets was drawn again with the new gear. Every measurement (stick length, puck to blade, skates sliding, joints snapping) matches that job's own. I looked closely at 24 of the staged sheets and saw no gear poking through.

**Speed** (Toronto in play, against area 7's build on the same day)

| Card and size | View | Area 7, frames a second | Joined, frames a second |
|---|---|---|---|
| RTX 4070, 1920x1080 (two runs each, in turn) | Broadcast | 565 and 424 | 252 and 340 |
| RTX 4070, 1920x1080 (two runs each, in turn) | Close-up | 461 and 345 | 254 and 349 |
| Built-in Radeon, 1280x720 (one run each) | Broadcast | 102 | 96 |
| Built-in Radeon, 1280x720 (one run each) | Close-up | 72 | 71 |
| Built-in Radeon, 1280x720 (one run each) | Director | 114 | 100 |

The cost is about 40 more men, posed every frame. The RTX 4070's runs vary a lot, but all are at least four times the suggested floor of 60. The first cut to the close-up camera has one frame of about 0.05 seconds. **Size:** 23.8 MB, up 0.1.

**Cameras and checks:** on the same stretch of play the broadcast camera moves exactly as it did in area 7's build. All 60 check scripts pass (the one that times the choreographer only passes when nothing else is running).

**Still there**

- In a fight or a scrum an official can stand between the camera and the players for a moment.
- **Now and then a man leaving the ice skates behind the boards to his bench,** sometimes past the other club's (about 1 in 40 of the men who left in the test games). It was there before the join: the movement data puts him up to 10 feet outside the rink, and full benches make it easier to see. Movement is a separate job, so it isn't changed here.
- Right after a goal, the director's camera sometimes shows the scorer's back as he turns to his teammates.

## Decisions for you

1. **The plan and its order.** I'd start with area 1, light and speed.
2. **Club logos.** The files in `public/logos` are only 42 to 63 pixels across, so the logo at centre ice, 22 feet wide, is a blur. Sharper official logos aren't CC0, so I can't download them. **Done in area 2:** the ones we have are cleaned up in code (`scripts/visual/logos.mjs`, into `public/logos/hd`), but they’re still soft at centre ice. **Then on Dec 22** you supplied big files for all 32, and they're used now (see “Club logos” above).
3. **The speed floor.** I suggest 60 frames a second on your RTX 4070 at 1080p, 30 on built-in graphics at 720p (it managed 12 to 22 at the audit, and 87 to 113 in play after area 7), and a build of 25 MB at most. Anything that would break one of these comes to you with its numbers first.

## Where it stands: speed and size

Measured on your PC (Ryzen 7 7800X3D) in a visible Edge window with no frame cap, for 4 seconds of play each. The game itself caps at 60.

| Card and size | Arena | Camera | Typical frame (two runs) | Average frames a second |
|---|---|---|---|---|
| RTX 4070, 1920x1080 | Toronto | Broadcast | 12.5 and 15.9 ms | 48 and 29 |
| RTX 4070, 1920x1080 | Toronto | Close-up | 9.4 and 9.4 ms | 69 and 81 |
| RTX 4070, 1920x1080 | Winnipeg | Broadcast | 11.6 and 9.8 ms | 84 and 3 |
| RTX 4070, 1920x1080 | Winnipeg | Close-up | 11.1 and 5.7 ms | 41 and 170 |
| Built-in Radeon, 1280x720 | Toronto | Broadcast | 46 and 44 ms | 12 and 14 |
| Built-in Radeon, 1280x720 | Toronto | Close-up | 48 and 46 ms | 21 and 22 |
| Built-in Radeon, 1920x1080 | Toronto | Broadcast | 49 ms (one run) | 16 |

- **Freezes drag the averages down.** With everything drawn, the longest single frame just after loading was 2.4 to 5.5 seconds on the RTX 4070 and 6 to 10 seconds on the Radeon, in the broadcast view. The 3 a second above is a run with a 7.5-second freeze in it.
- **The freeze points to the crowd.** With the crowd left out, the longest frame was about a third of a second on both cards (one run each). I don't know yet what in the crowd causes it. I measured this in the audit page, not in the app.
- **The Radeon stands in for a cheap laptop.** It's the graphics chip built into your processor. I haven't tested a real laptop.
- **Repeat runs can differ by up to double**, so small gains need several runs to prove. Two earlier Toronto broadcast runs on the RTX 4070 were faster, at 7.6 and 11.7 ms.

**Size:** the build is 20.6 MB: 14.9 MB of models and textures and 5.6 MB of code. The 5.7 MB in `3d-match-view.md` was from November, before the Blender players.

**What costs the most,** in the broadcast view at Toronto (a normal frame is about 2,100 draw calls and 5.6 million triangles):

| Left out | RTX 4070 at 1080p, typical frame | Radeon at 720p, typical frame | Draw calls |
|---|---|---|---|
| Nothing (two runs) | 12.5 and 15.9 ms | 46 and 44 ms | 2,100 |
| The four spotlights and the fill light | 7.3 ms | 35 ms | 1,000 |
| The players | 3.8 ms | 37 ms | 270 |
| The crowd | 9.2 ms | 12 ms | 1,950 |

- **Players:** each skater has about 31,000 triangles in 17 separate materials. Each material is drawn again for the shadows and for extra lights, even when he's 20 pixels tall. Together they make about 1,800 of the 2,100 draw calls.
- **Crowd:** about 18,500 fans at 466 triangles each up close, 116 farther off. It's what holds built-in graphics back.
- **Pixels aren't the limit.** The Radeon runs about as fast at 1080p as at 720p, so better surfaces and lighting are affordable. More triangles aren't.

## What looks bad, worst first

**Hurts:** 5 is the worst, judged by how bad it looks and how often it's on screen. **Area** is where the plan fixes it.

| # | What | Hurts | What's wrong | Area |
|---|---|---|---|---|
| 1 | The stands and roof | 5 | Black. Fans float in the dark with no visible seats, aisles, stairs or walls | 1, 5 |
| 2 | The ice | 5 | Flat grey-blue, like plastic. No real scratches, snow or mirror-like reflections. The same dull grey in all six arenas | 1, 2 |
| 3 | Lines and circles | 5 | Jagged stair-steps in every camera. The centre line cuts through a blurry logo | 2 |
| 4 | Lighting on the players | 5 | Dark jerseys go nearly black. Shadows are faint, so men seem to hover | 1 |
| 5 | The boards' ads | 4 | A repeating bar and dot. No words, no brands, no dasher detail | 2 |
| 6 | Jerseys | 4 | Sleeve and shoulder stripes run lengthwise, so Toronto's home sleeves are half white. The bottom of the number has ragged edges. The crest sits on the belly | 3 |
| 7 | Faces and visors | 4 | The visor is a solid white band that hides the face. The helmet is a smooth ball with a bun over each ear | 3 |
| 8 | The nets | 4 | A milky box with a white floor. No mesh, no curved frame, no padding, and it can't ripple | 2 |
| 9 | The crowd | 4 | Mannequins: no faces, bald or with a painted cap, bare feet, all in the same seated pose | 4 |
| 10 | The glass | 4 | Bleaches the front rows. No panes, edges, reflections or scuffs | 2 |
| 11 | Ice-level camera | 4 | An official stands in front of the lens and fills the screen | 6 |
| 12 | Goalies | 4 | Pads are plain white blocks. The mask is a coarse grid on the same ball helmet. The trapper is an egg | 3 |
| 13 | Scoreboard | 4 | A dark box with the names and score. The far side's text shows through, mirrored. No clock, period or video. The underside is one glowing slab | 5 |
| 14 | LED ribbons and suites | 4 | The ribbon boards are built but never appear, probably drawn first and then painted over by the wall behind. The suites are black | 5 |
| 15 | Sticks | 4 | A black square rod with a flat bar for a blade. No curve or tape detail. The goalie's has no paddle | 3 |
| 16 | Benches and penalty boxes | 3 | Empty until a player has had a shift, then players stand in rows. No doors, bottles, staff or racks. The penalty boxes are floating panes that cross the broadcast picture | 2 |
| 17 | Officials | 3 | Sleeves are solid black instead of striped. No orange armbands | 3 |
| 18 | On-screen graphics | 3 | A small strip that reads like a web page. No logos, no intro, lineup or goal graphics, and the pixel-style name tag doesn't match it | 8 |
| 19 | The near seats in the broadcast view | 3 | In four of the six arenas checked, heads and sliced-off rows poke into the bottom or side of the frame | 6 |
| 20 | Restarted matches | 3 | Playing a match back from the start, or the same two clubs again, leaves the old lights on. Each restart is brighter, up to washed out, and slower | 1 |
| 21 | Safety netting | 3 | A patch of grid hanging in mid-air, cut off by the camera | 2 |
| 22 | Goal moment | 3 | A red blur for a lamp. No house lights, spotlights or strobes. The replay has one angle | 6, 7 |
| 23 | The arenas are alike | 3 | Only four differences are built: the Garden's bridges, Detroit's gondolas, Seattle's two boards and Calgary's roof | 5 |
| 24 | Roof and lamps | 3 | A grid of over-bloomed blobs on black, no steelwork | 5 |
| 25 | Ice spray | 2 | A few round dots | 7 |
| 26 | Director camera | 2 | The same as broadcast, apart from shots and goals | 6 |
| 27 | Upper decks from below or behind | 2 | See-through from behind. No game camera shows it yet, but wider shots would | 5 |

## The pictures

Every camera, in six arenas: Toronto (gondola, tall bowl), the Garden (bridges), Calgary (saddle roof), Seattle (two boards), Detroit (the biggest board) and Winnipeg (the smallest). The close-ups are all from Toronto.

**The game's cameras**
![Every camera](visual-overhaul/before/cameras.jpg)

**The six arenas in the broadcast view, and their scoreboards**
![Broadcast view and scoreboards](visual-overhaul/before/arenas-broadcast.jpg)

**Inside the six arenas**
![Inside the arenas](visual-overhaul/before/arenas-inside.jpg)

**Ice, boards, glass, benches**
![The rink](visual-overhaul/before/rink.jpg)

**Skaters, sticks, skates**
![Players](visual-overhaul/before/players.jpg)

**Goalies, nets, the puck, officials, the goal light**
![Goalies, nets and officials](visual-overhaul/before/goalie-net-official.jpg)

**Crowd, scoreboard, roof**
![Crowd and roof](visual-overhaul/before/crowd-roof.jpg)

**On-screen graphics in the app**
![On-screen graphics](visual-overhaul/before/on-screen-graphics.jpg)

## The plan

Eight areas, in this order. Each item in an area gets its own before and after from the same camera, a speed and size check, and its own commit. I stop after each area so you can check it in the game.

### 1. Light and speed

First because everything else is judged under it, and because it frees up the room for the rest.

- **One light calculation instead of six.** The bright, even light of an arena rig, worked out once for each surface instead of redrawing it for every lamp.
- **Bright white ice** in every arena, and the same after a restart: the leftover lights go.
- **Dim but visible stands,** so the bowl reads as a building.
- **Clear, soft shadows** under the players, with a darker patch where skates meet the ice.
- **Broadcast colour:** exposure, contrast and less glow.
- **Fewer draws a player:** his 17 materials merged into two or three, and lighter versions of him for the far cameras. The full model stays for close-ups.
- **A cheaper crowd in the far rows,** looking as it does now. Better-looking fans come in area 4.
- **The freeze after loading** found and fixed, if it can be.

### 2. The rink

- **Ice:** crisp lines at any distance, fine scratches, snow that builds up through a period, and reflections of the boards, players and lights.
- **Logo:** centre ice cleaned up, painted under the surface.
- **Boards:** made-up sponsors with real wordmarks, plus the dasher cap, seams and doors.
- **Glass:** panes with edges, faint reflections and scuffs.
- **Nets:** proper frame shape, real mesh, padding, white skirt.
- **Benches and penalty boxes:** doors, benches, bottles, stick racks, and the scorer's table.
- **Safety netting** that looks like fine mesh and reaches the roof.

### 3. Players and sticks

- **Bug fixes first:** stripes around the sleeves, numbers clear of the pants, the crest on the chest, officials' sleeves.
- **Helmets and visors:** a real helmet shape with vents, and a clear visor so faces show.
- **Gear:** shoulder width, gloves with cuffs and fingers, breezers, socks over shin pads, boots and blade holders.
- **Jerseys:** cloth folds, and each club's stripe pattern in place of one pattern for all.
- **Goalies:** shaped pads with rolls and straps, a blocker, a trapper with a pocket, a painted mask with a proper cage.
- **Sticks:** a flat-sided shaft, a curved blade with tape, a knob, and a goalie paddle. Both hands on it depends on the animation job (see below).

### 4. The crowd

- **Better figures** for the near rows: hair, faces, shoes, jerseys with stripes, caps and scarves.
- **Flat pictures of those same figures** for the far rows, so 18,500 people stay affordable.
- **Variety:** sitting, leaning, standing, drinking, holding phones, and some empty seats.
- **Reactions:** a goal, a big save, a hit, a near miss, and people going for the exits in a blowout.

### 5. The arena

- **Seats, aisles, stairs, railings and entrances,** with walls behind the top rows.
- **LED ribbons and lit suites** showing properly.
- **Scoreboard:** clock, period, shots, penalties, live-looking video, and a shape to suit each building.
- **Roof:** steelwork, lamps, speakers, catwalks and banners.
- **Each club's own features,** in groups of about eight arenas, from the notes in `arenas.ts`. Columbus's cannon and the gondolas in Montréal and Toronto are examples.

### 6. Cameras

- **Broadcast:** smoother pans that lead the play, less zoom hunting, and no heads in the frame.
- **Ice level:** never blocked by an official or a player.
- **Director:** close-ups in stoppages, bench and crowd shots.
- **Goal replays:** two or three angles, with a wipe in and out. They fit in the pause that's already there, so the game's timing doesn't move.

### 7. Effects

- **Ice spray** as fine snow that catches the light and settles.
- **The goal moment:** a proper spinning lamp, house lights down, spotlights and strobes in the club's colours, timed to the horn the app already plays. Flashing kept gentle, and off for anyone whose system asks for reduced motion.
- **The net ripples** when the puck hits it.

### 8. On-screen graphics

- **A TV-style score bar** of our own design, with club logos, shots and power-play clock.
- **Graphics** for the start of the game, goals (scorer, assists, season total), penalties and period breaks.
- **One style** for all of it, including the name tag. No real broadcaster's look is copied.

This part is in the app rather than in Unity, so it costs the 3D view almost nothing.

## Is URP worth it?

URP is Unity's newer drawing system. The project uses the older one, Built-in. **I recommend staying put for this job.**

- **The old one is deprecated but safe for years.** Unity marked it deprecated in 6.5 and says it stays through 6.7 LTS, supported until at least the end of 2028. This project is on 6.6. ([Unity's plan](https://unity.com/topics/render-pipelines-strategy-for-2026))
- **The move is a rewrite.** The main materials (players, crowd, everything lit) and the picture effects use features URP doesn't have. None of that work would show on screen.
- **It doesn't fix our problem.** The slowness comes from too many materials, lights and triangles. URP groups draws better, but merging materials gets that gain here too.
- **Its best lighting mode is risky in browsers.** A Unity forum thread reports builds using Forward+, URP's many-lights mode, [freezing in WebGL](https://discussions.unity.com/t/unity-6-urp-froward-freezes-in-webgl/1574122).
- **What we give up:** ready-made soft shading in corners (ambient occlusion) and decals. I'd bake the first into the models.

I haven't measured URP on this project. The lighting code will sit in one shared file, so a later move is easier.

## Working beside the animation job

**Over: that job is finished and joined into this branch (Dec 22, 2026).** This was the plan while both were running. The two overlapped in a few places:

| Where | Animation job | This job |
|---|---|---|
| `ModelSkater.cs` | All the motion | Only how he's dressed, and the stick's shape |
| The stick | Its length, the hands on it, the puck on the blade (its round 1) | What it looks like |
| The skeleton | Poses it | Won't change it, so their poses keep working |
| `gear.py` | No changes expected | New gear on the same skeleton |
| `Bridge.cs` | Puts the puck on the carrier's blade | Lights, crowd and scoreboard; the audit control |
| `PoseRender.cs` | Extends it | Won't touch it. The audit tools here are separate |

**Suggested order:**

1. I do areas 1 and 2 while animation does its next round. Area 1 needs one small change in `ModelSkater.cs`, where he's dressed.
2. Animation's branch is merged into `master` before I start area 3, and I bring it into this branch. The new stick then fits the corrected length and grip.
3. Bulkier gear can make arms or legs poke through in some poses, so animation's contact sheets get run again after area 3.

**Combining the builds:** the built 3D view (`public/unity`) and the generated player and crowd models aren't in git, so neither branch's build has the other's work.

1. When you approve a piece, its branch merges into `master`.
2. The other branch then merges `master` into itself.
3. The 3D view is built once more from `master`. If gear or crowd models changed, they're made again there first.

A build from either branch alone is only for checking that branch.

## How to check it in the game

Start the "visuals" entry in `.claude/launch.json`, or run this from the `.claude/worktrees/3d-visuals` folder:

```
node scripts/visual/serve.mjs
```

Open http://localhost:5175, choose Exhibition game, then 3D. It has its own save, so your career isn't touched.

## Making the pictures and timings again

```
node --import tsx scripts/visual/scenes.ts               the six games (once)
node scripts/visual/shots.mjs after --arenas TOR,WPG     pictures, into .cache/visual/after
sh scripts/visual/sheets.sh after .cache/visual/sheets   contact sheets (after a run of all six arenas)
node scripts/visual/fps.mjs                              frame times and build size
node scripts/visual/camera.mjs                           how smoothly the cameras move, and what gets in their way
node scripts/visual/logos.mjs <folder>                   the club logos, from a folder of big ones
node scripts/visual/sponsors.mjs                         the boards' sponsors
node scripts/visual/letters.mjs                          the lettering on the arena's screens
node scripts/visual/tag-letters.mjs                      the lettering on the name tag
blender -b -P scripts/blender/make_fans.py               the crowd's people (the models aren't in git)
```

The same seeds, moments and cameras are used every time, with a fresh browser for each arena. Unity has a small `Audit` control for this in `Bridge.cs`, which the app never calls.

## Downloaded assets

None so far, area 5 included. The sponsors' lettering and the arena screens' is Inter (SIL Open Font License), from the copy that comes with Blender, drawn into a picture; the font file itself isn't in the project. The name tag's is Hanken Grotesk and IBM Plex Mono (both SIL Open Font License), the typefaces the app already loads from Google Fonts, drawn into a picture the same way. No others are planned: textures and models are made in code or in Blender. If one is worth having, you'll get the file, source and size to approve before it's downloaded. Each will be listed here.
