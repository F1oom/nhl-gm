# 3D match view: test report

Tested 22 December 2026 on commit `3d5f13d`, with a fresh 3D build from `scripts/build-unity.ps1`. No game code or assets were changed.

**Status: complete. The top 5 fixes passed the retest, and so did the fix for a problem they caused.** The version that passed is commit `70c8050` on the `fix-3d-top5` branch, now merged into `master` (`bdac318`). Everything outside the retest section describes `3d5f13d`, before the fixes.

## Retest of the fixes

I tested two rounds on the same games and seeds, using my own counts: round 1 is `1cd504e` and round 2 is `70c8050`. Both use the 3D build from that branch.

| | Problem | Before | Round 1 | Round 2 |
|---|---|---|---|---|
| 1 | Scrums that leave skaters behind, 60 games | 16 of 16 | 0 of 16 | 0 of 16 |
| 2 | Goal light with no goal, 4 games | 28 to 44 a game | 0 | 0 |
| 3 | Uncalled offsides, 40 games | 415 | 12 | 8 |
| 4 | Scorer over 8 ft from the puck, 40 games | 19 of 229 goals | 0 | 0 |
| 4 | Same, on rebound shots and goals | 64 of 104 | 5 of 104 | 3 of 104 |
| 5 | Bodies overlapping a goalie, 4 games | 187 to 212 a game | 1 or 2 a game | 1 or 2 a game |

**The problem round 1 caused:** some shots went off far from where the play-by-play says. In Golden Knights at Kraken #1555, 3rd 3:32, Jack Eichel's shot is recorded from 8 ft but was taken from about 51 ft. Round 2 fixes it: he now shoots from the net. Shots more than 20 ft off, over 40 games:

| | Before | Round 1 | Round 2 |
|---|---|---|---|
| Goals, not rebounds | 0 of 186 | 7 of 189 | 1 of 185 |
| Other shots, not rebounds | 25 of 3,577 | 101 of 3,596 | 10 of 3,572 |
| Rebound shots and goals | 9 of 24 | 9 of 71 | 2 of 63 |

These are only the shots where the script could find the moment of release, about 8 in 10.

- **Goal light:** it still comes on for all 23 goals and all 8 shootout goals in the four games (counted).
- **Net frame:** misses sliding through it went from 168 to 4 over 40 games.
- **Nothing else changed in the four games:** scores, goal times, shot counts and offside calls are the same. Nobody jumps across the ice, and players don't stand still more than before.
- **Watched in the app, round 2:** the Eichel shot, the Geekie and Eyssimont rebounds, and the scrum. I redrew the Cotter rebound (Canucks at Islanders #5017) and the Fantilli offside (Lightning at Blue Jackets #4219). All look right.
- **Watched in round 1 only:** the penalty shot and the linesman (app), and the Lowry, Point, Samberg and Zibanejad moments (redrawn).
- **Frame rate and load time:** the same as before in round 1. Not measured again in round 2, which uses the same 3D build.

**What's left (low):**
- About one uncalled offside every five games.
- A rare shot from the wrong distance.
- On a rebound, the first shot now goes off up to about 2 seconds early, so the shot count on the score bar only catches up when the second shot is taken.

![Eichel shoots from the net, round 2](3d-test-report/fixed-eichel.jpg)
![Eichel's shot before the fixes on the left, round 1 on the right](3d-test-report/new-long-shot.jpg)
![Eyssimont is at the net for his rebound goal, round 2](3d-test-report/fixed-rebound-goal.jpg)
![Columbus waits at the line for Fantilli, round 2](3d-test-report/fixed-offside.jpg)
![The scrum breaks up and everyone leaves, round 2](3d-test-report/fixed-scrum.jpg)
![The penalty shot, with a clear ice and no goal light, round 1](3d-test-report/fixed-penalty-shot.jpg)
![Lowry goes round the goalie, round 1](3d-test-report/fixed-goalie.jpg)

## How to read this

- **Game** is `away at home #seed`. Exhibition games pick a random seed, `Math.floor(Math.random() * 1e6)`. To replay one exactly, force that seed.
- **Show time** is seconds into the 3D timeline (game time plus stoppages). The game clock is given too, as time left.
- **App** means it is in my recording or screenshots of the real app. **Redrawn** means I replayed the app's own timeline in the same 3D build, usually with a closer camera. I compared 948 frames of my timeline with the app's and found no differences.
- **Counted** means a script counted it in the timeline. I looked at only some of the cases, so treat counts as approximate.
- **Likely cause** comes from reading the code. I have not tested any fix.

## Top 5 to fix first

| | Problem | Severity |
|---|---|---|
| 1 | Skaters are left frozen on the ice after every scrum | High |
| 2 | The goal light goes off with no goal, 28 to 44 times a game | High |
| 3 | Clear offsides are not called, about 10 a game | High |
| 4 | The scorer or shooter is often nowhere near the puck, mostly on rebounds | High |
| 5 | Skaters and officials pass through the goalies | High |

### 1. Skaters are left frozen on the ice after every scrum

- **Game:** Avalanche at Jets #2073. The scrum is at 1:24 left in the 3rd (show 4333.6).
- **Saw (redrawn):** Brock Nelson stood in one spot for 210 s. Logan O'Connor stood at the same spot in front of his own net from the scrum to the end of overtime, about 540 s. During 3-on-3 he was an extra man on the ice, and he was still there during the Jets' penalty shot, when the ice should be clear.
- **Expected:** everyone in the scrum goes to the bench, the box or back into play.
- **How often (counted):** 60 simulated games had 16 scrums. All 16 left two to four skaters standing still for about 150 s or more (the longest 446 s), some until the end of the game. More seeds to try: LAK at BOS #9001, FLA at EDM #9010, NYR at FLA #9011 (these come from a script calling `simulateGame` directly, not from the exhibition page).
- **Reproduce:** that game, any camera, from show 4342. Or run any game with matching minors after a whistle and look for skaters who don't move.
- **Likely cause:** in `src/engine/choreo/choreo.ts`, `shift()` (line 853) skips men who are in the scrum (`busy`), so they aren't sent to the bench. When the scrum ends, line 2038 sends off only the two penalized men (`b.pen`). The others are already out of `onIce`, so nothing moves them again.

![O'Connor alone in front of the net for 40 seconds](3d-test-report/stranded-player.jpg)
![The same skater on the ice during a penalty shot; the goal light also turns on for the save](3d-test-report/stranded-penalty-shot.jpg)

### 2. The goal light goes off with no goal

- **Saw:**
  - Bruins at Rangers #1740, 1st 11:13 (show 642): a save. The light runs for about 3 s and the score stays 0-1 (app).
  - Same game, 1st 19:32 (show 43): the goalie has covered the puck and a linesman carries it away (app).
  - Same game, 3rd 14:01 (show 3399): a missed shot slides out through the back of the net (redrawn).
  - Avalanche at Jets #2073, overtime 2:55 (show 4664): after a saved penalty shot (redrawn).
- **Expected:** the light only for a goal.
- **How often (counted):** 44, 28, 32 and 40 times in the four games I checked. Some are in shootouts.
- **Likely cause:** `GoalMoment.cs` line 93 lights the lamp whenever `Twine.Inside(puck)` becomes true. It never checks for a goal. Two things put the puck in there without one:
  - Linesmen carry it through the net after a whistle.
  - Loose pucks and misses slide through the net frame, about 4 a game over 40 games. That is a fault of its own: they should hit the net.

![The light on during a save, score unchanged](3d-test-report/goal-light-on-a-save.jpg)
![The light on while the goalie covers the puck](3d-test-report/goal-light-goalie-covers.jpg)
![A missed shot passing through the net](3d-test-report/puck-through-net.jpg)

### 3. Clear offsides are not called

- **Saw:**
  - Avalanche at Jets #2073, 1st 8:19 (show 886): Dylan Samberg waits about 15 ft inside the zone while the puck is still outside, takes the pass and shoots (redrawn).
  - Bruins at Rangers #1740, 1st 12:58 (show 501): Mika Zibanejad is about 10 ft inside when the pass crosses the line, and goes in to shoot (app).
  - Same game, 2nd 4:32 (show 2597.5): Braden Schneider carries the puck back in with four Rangers already deep (redrawn).
  - Lightning at Blue Jackets #4219, 1st 10:17 (show 688): Adam Fantilli carries it back in with Conor Garland and another teammate deep (redrawn).
- **Expected:** attackers hold up at the line or clear the zone, or the play is whistled.
- **How often (counted):** about 10 a game over 40 games, against about 6 a game that are called. I counted only cases where the puck was at least 3 ft outside the zone, came back in, and was next played by the club with a man at least 4 ft ahead of it.
- **Likely cause:** unknown. `legal()` at `choreo.ts` line 1596 only checks passes once the puck is in the zone (`!inZone || ...`), so a pass from outside to a man already inside is allowed.

![Samberg waits well inside the blue line, gets the pass and shoots](3d-test-report/offside-samberg.jpg)
![Zibanejad is over the line before the puck](3d-test-report/offside-zibanejad.jpg)

### 4. The scorer or shooter is nowhere near the puck

- **Saw:**
  - Bruins at Rangers #1740, 2nd 14:26 (show 1815): the goal is Michael Eyssimont's, "backhand from in front of the net, 6 ft", on a rebound. On screen Mason Lohrei's slap shot goes straight in, and Eyssimont is by the far boards about 37 ft away (redrawn).
  - Same game, 1st 11:13 (show 642): Morgan Geekie is credited with a rebound shot from about 6 ft. He is about 57 ft away and nobody takes a second shot (app).
- **Expected:** the credited man plays the puck, from about the credited spot.
- **How often (counted, 40 games):** the scorer was more than 8 ft from the puck on 19 of 229 goals (8%). On rebounds, goals included, it was 64 of 104 (62%). On other shots it was about 2%.
- **Likely cause:** the sim's rebound shot has the same clock time as the shot before it. `choreo.ts` line 612 gives a rebound _shot_ an extra 0.45 s, but not a rebound _goal_ (`e.type === "shot" && e.rebound`), and 0.45 s isn't long enough for a man who is far away.

![Lohrei's shot goes in; the credited scorer is at the far boards](3d-test-report/wrong-scorer.jpg)

### 5. Skaters and officials pass through the goalies

- **Saw (redrawn):**
  - Avalanche at Jets #2073, 1st 19:54 (show 15.3): Adam Lowry skates straight through Mackenzie Blackwood, then Cale Makar does too.
  - Lightning at Blue Jackets #4219, 1st 12:15 (show 550): Brayden Point carries the puck through his own goalie.
  - Bruins at Rangers #1740, 1st 19:32 (show 41.4 to 43.5): a linesman goes through the goalie and the net to fetch the puck.
- **Expected:** they go around, or bump and stop.
- **How often (counted):** 187 to 212 times a game a skater or official comes within 1.3 ft of a goalie, centre to centre, which is bodies overlapping. Skaters and officials also overlap each other often. Some of those are ordinary battles or hits.

![Lowry, then Makar, passing through the goalie](3d-test-report/through-goalie-lowry.jpg)
![Point carrying the puck through his own goalie](3d-test-report/through-goalie-point.jpg)
![A linesman passing through the goalie and the net](3d-test-report/linesman-through-goalie.jpg)

## Other problems

### 6. Memory grows every time 3D is reopened (high)
- **Saw (app):** switching 2D to 3D and back added about 50 MB each time, and it was never released. After 8 reopenings it went from 64 to 460 MB.
- **Expected:** memory returns to about where it was.
- **Reproduce:** any game, switch Rink 2D and 3D repeatedly, and watch the browser's memory after garbage collection.
- It doesn't grow during a game that stays in 3D.

### 7. The Close-up camera stares at empty ice (medium)
- **Game:** Oilers at Flames #3590, 1st 19:44 and 19:35 (show 25.4 and 34.0) (app).
- **Saw:** the picture shows only bare ice for 1 to 2 seconds while the play is elsewhere. It happened in about 5 of 40 pictures over 30 seconds.
- **Expected:** the puck carrier stays in the picture.

![Close-up with nobody in the picture](3d-test-report/closeup-empty-ice.jpg)
![Close-up over 30 seconds](3d-test-report/closeup-30-seconds.jpg)

### 8. The Box score tab gives away the result (medium)
- **Game:** Oilers at Flames #4404, 1st 18:56 (app).
- **Saw:** in an exhibition game you can open Box score in the first period and see the final totals, the winning goalie and the full shot map.
- **Expected:** it stays locked until the game ends, as it does in live coaching.
- **Likely cause:** the exhibition page doesn't pass `hideBoxUntilDone` to `GamePlayback.tsx`.

![Final totals shown during the first period](3d-test-report/box-score-spoiler.jpg)

### 9. The camera can't follow the play at high speed (medium)
- **Saw (app):** at Normal and Fast the Broadcast camera stays near centre ice and often doesn't show the puck. It sometimes happens at Slow.
- These were the old speed buttons. They are being replaced, so check this again with the new ones.

![Camera at each speed](3d-test-report/camera-at-speed.jpg)

### 10. Play along the near boards is hidden (medium)
- **Game:** Lightning at Blue Jackets #4219, show 1970 to 1981 (redrawn, Broadcast camera).
- **Saw:** the puck carrier is cut off by the boards, glass and seats at the bottom of the picture. The puck is near those boards for 8 to 11% of play (counted).

![Carrier hidden at the bottom of the picture](3d-test-report/near-boards.jpg)

### 11. Players in front of the net pass the puck away (medium)
- **Game:** Lightning at Blue Jackets #4219, 1st 19:39: Valeri Nichushkin has it alone in front and passes it back out (redrawn).
- **How often (counted):** 11 to 19 times a game.

![Nichushkin passes from in front of the net](3d-test-report/front-of-net.jpg)

### 12. Graphics cover the play (low)
- **Saw (app):** the shooter's graphic stays up for the whole shootout attempt and covers part of the ice. In Golden Knights at Kraken #1555 there is also about 16 seconds of empty ice before the first shooter.
- **Saw (app):** at Watch speed in Lightning at Blue Jackets #4219, 1st 19:34, the big matchup graphic was up during a power play.

![Shootout graphic over the shooter](3d-test-report/graphic-over-shooter.jpg)
![Matchup graphic over a power play](3d-test-report/graphic-over-play.jpg)

### 13. Small things (low)
- **Failed challenge not explained:** Lightning at Blue Jackets #4219, 3rd 11:29. Tampa Bay challenges a goal, loses and gets a bench minor. The 3D view shows the goal and then a Columbus power play, with no mention of the challenge or the penalty.
- **After the final horn** the page still says "TBL extra attacker, 6 on 5", or "3 on 3" after overtime.
- **Clocks differ:** the page clock is one second behind the TV score bar, also when paused.
- **Live coaching:** a timeout was in the play-by-play but nothing in 3D showed it (it does now: both clubs go to their benches). Picking a game back up starts paused at Live, not at the speed you had.
- **First 3D game:** exhibitions start in 2D at Normal speed, so the opening faceoff is over by the time you press 3D.
- **Chicago and Detroit** both get red score tags, which are hard to tell apart.
- **One-timer with no wind-up:** Ivan Provorov, Lightning at Blue Jackets #4219, show 2441.9 (redrawn).

## Does it match the sim?

Yes. I ran three full games at Live speed in the app and compared the whole of each with the sim's events, play-by-play and box score.

| Game | Final | Score bar | Goals | Penalties |
|---|---|---|---|---|
| Bruins at Rangers #1740 | 2-3, shootout | right all game | 4 of 4 | 5 of 5 |
| Avalanche at Jets #2073 | 5-4, overtime | right all game | 9 of 9 | 8 of 8 |
| Lightning at Blue Jackets #4219 | 3-5 | right all game | 8 of 8 | 12 of 13 (the failed challenge) |

The numbers and graphics were right. What the skaters did on the ice did not always match them: see problem 4.

## Performance

| | Result |
|---|---|
| Load time, one game, 1920x1080 | about 5 s in the browser, 3.7 s in the desktop app |
| Frame rate, RTX 4070, one game | 167 to 200 a second in the browser, about 100 in the desktop app with other games running |
| Frame rate, built-in Radeon graphics | 28 to 29 a second, with other games running |
| Over a full game | no slowdown: 95 to 129 a second with three games at once |
| Freezes over 0.2 s after loading | 1 to 4 per full game |
| Build size | 37 MB in all, 24 MB of it Unity |
| Reopening 3D | 3 to 5 s, and see problem 6 |

No errors appeared in the console in any game.

## What improved and should be left alone

- **Animation:** slap shots, falls, dekes, faceoffs, fights and celebrations look good. So do line changes over the boards.
- **Goals:** the house lights, horn show, replay and scorer graphics work well together.
- **Broadcast graphics:** the score bar, power-play clock, penalty graphics, intermission summary and shootout dots.
- **Arenas and jerseys:** the ones I saw had the right logos, colours, jerseys and crowds.
- **Controls:** pause holds exactly, and cameras switch while paused. 2D and 3D keep the time and score. Skip to the end, Replay and full screen work, and so does leaving a live-coached game and coming back.

![Slap shot](3d-test-report/good-slap-shot.jpg)
![Fight](3d-test-report/good-fight.jpg)
![Line change](3d-test-report/good-line-change.jpg)
![Arenas](3d-test-report/good-arenas.jpg)
![Desktop app](3d-test-report/good-desktop.jpg)

## What I couldn't test

- **Sound:** I can't hear it.
- **Smoothness:** I worked from still pictures and recordings at 15 frames a second.
- **Other devices:** only one computer, Edge and the desktop app. No phone, tablet, Mac, Firefox or Safari.
- **New speed buttons:** they were not finished.
- **Outdoor games, and the arenas I didn't open.**
- **The fixes over a whole game in the app:** I watched single moments there. The rest of the retest is counts and redrawn moments.

## What to watch yourself

- **Skating:** stops, turns and changes of direction at Live speed, for sliding feet or jerks.
- **The puck on the stick** during dekes and one-timers.
- **Goalies** getting up after a save, and sliding from side to side.
- **A line change** during play, and the ice right after a scrum.
- **A goal** from shot to replay, with sound on, for the timing of the horn and the light.
- **After the fixes:** rebounds, players waiting at the blue line, and shots from far out.
