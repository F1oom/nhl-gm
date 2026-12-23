# Animation checklist

What the 3D view's players, goalies and officials can do, how it looks, and what to fix first. Written Dec 21, 2026, before any animation was changed; the ranking below is from then, and what's been done since is under Progress.

**How it was judged:** 69 contact sheets of 12 frames, each from the side and the front: 43 staged and 26 cut from real simulated games. The tool also measures what's hard to see: skates sliding sideways, the stick changing length, and joints snapping. How often each thing is on screen comes from six simulated games.

**To see the sheets:** open `unity/Logs/sheets/before/index.html` in a browser (they aren't in git). The commands to make them again are at the bottom.

## Progress

**Round 1 (Dec 21, 2026): done and approved.** Measured over the same 26 clips of real play, 69 men:

| | Before | After |
|---|---|---|
| Men with a joint that snaps (over 3,000° a second) | 42 | 0 |
| Fastest a head turns | 7,800° a second | 254° a second |
| A skater's stick | 1.5 to 4.6 ft, changing as he moves | one length for each man, 4.3 to 5.6 ft by his height |
| Puck from the middle of the blade while he carries it | 2.1 ft | 0.15 ft (touching); 0.7 ft counting shots, catches and goalies |
| Skates sliding sideways | 5.1 ft a second | 2.3 ft a second (hockey stops, where they should skid, are still in that) |

1. **Shared base.** Every action eases in from what he was doing. The stick is rigid, with its blade in line with the shaft and both gloves on it, and it swings along the boards instead of through them. Heads turn at a head's speed, and a man bent forward looks up at the play.
2. **The puck on the blade.** The blade works it from side to side and hops over it to bring it back, quicker standing still, longer at speed. It leaves from the blade on a pass or a shot, and a loose puck within reach gets a stick put to it. Only the picture moves; the game's own puck is where it was.
3. **Backward skating.** A low seat, C-cuts with both skates on the ice, the stick out in one hand and the other arm out for balance. Turning from forward to backward no longer snaps the skates round.

Shots, poke checks, celebrations and the fall got new arm paths to suit the rigid stick, but they keep their own places in the list. Sticks still pass through other players in a crowd, about as often as before: that's item 13.

**Round 2 (Dec 21, 2026): done and approved.** The same clips of real play, 69 men. The skate measure was corrected this round (it misread a skate tilted on its edge), so round 1 was measured again the same way:

| | After round 1 | After round 2 |
|---|---|---|
| Skates sliding sideways | 2.75 ft a second | 2.69 ft a second |
| Fastest any joint moves | 2,800° a second | 2,400° a second |
| Fastest a goalie's joint moves | 1,600° a second | 640° a second |
| Stick through a body | 3.2% of the time | 3.4% of the time |

4. **Turns and crossovers.** He leans as far as the turn asks for (up to 33°), hips inside and skates outside, eyes level. In a tight turn the outside skate crosses over the inside one.
5. **Hits.** The hitter comes in low behind a shoulder and drives up through his man. The man hit is thrown the way he's sent, puts a foot out to catch himself, and the boards stop him. Two new labels in `choreo.ts`, `Lineup` and `Hit`, say who's who; results are unchanged. About 33 of a game's 38 hits show it. Nobody is knocked down yet: that's item 27.
6. **Goalie.** A deep crouch with the glove open and the blocker to the shooter; both knees down together with the pads flat along the ice; up again a leg at a time. Beaten, he no longer spins round to face his own net.

**Round 3 (Dec 21, 2026): done and approved.** Measured over 78 men in clips of real play, before and after. This round was about how things look, so the numbers mostly had to hold still:

| | After round 2 | After round 3 |
|---|---|---|
| Skates sliding sideways | 2.39 ft a second | 2.40 ft a second |
| Men with a joint that snaps (over 3,000° a second) | 0 | 0 |
| Fastest a goalie's joint moves | 640° a second | 820° a second |
| Stick through a body | 4.0% of the time | 4.1% of the time |

7. **Goalie saves.** He reads where the shot is going and meets it there: the glove out to the side and the puck kept in it, the blocker, a leg kicked out along the ice, or the chest. A goal goes past him, and he reaches and misses. The spot is the one the play by play names (“saved, low glove”): the right side of him 91% of the time, the rest being mostly sharp angles and quick rebounds. `choreo.ts` has one new label, `Beaten`; results are unchanged.
8. **Stride and starts.** From a standstill he drops low and runs his first few strides on turned-out skates. At speed the free arm swings, the shoulders turn with each push and he sinks into it.
9. **Gliding and standing.** Everyone breathes, shifts his weight and moves his hands a little. With the puck far away, a man standing still eases up: some stand tall with a hand off the stick, some bend over with it across their knees, and a goalie comes up out of his crouch.

**Round 4 (Dec 21, 2026): done and approved.** Measured over 102 men in clips of real play, before and after:

| | After round 3 | After round 4 |
|---|---|---|
| Skates sliding sideways | 2.27 ft a second | 1.88 ft a second |
| Puck from the middle of the blade while he has it | 0.7 ft | 0.5 ft |
| Hockey stops, a game | about 3,200 | about 600 |
| Men with a joint that snaps (over 3,000° a second) | 0 | 0 |
| Stick through a body | 4.6% of the time | 4.7% of the time |

This round the 3D view started reading a second or so ahead in the frames it already has, so a man can get ready for what's about to happen. The game itself didn't change.

10. **Passing and receiving.** The passer draws the puck back and sweeps it toward the man it's going to, off his forehand or his backhand, and the blade follows it. The man getting it turns, has his blade out where the puck will arrive, and gives with it as it lands.
11. **Hockey stop.** Only a man who comes to a dead stop from speed does one: skates thrown across, leaning back hard against it, knees deep, snow off the front of the blades. A man who's only easing off sits back on his skates.
12. **Wrist and snap shots.** The puck goes back with the blade, his weight comes through onto the front foot, the back skate lifts and the blade finishes pointing at the net. A man in stride, or in a hurry, takes a shorter snap shot. On a rebound he no longer winds up after the puck has gone.

**Round 5 (Dec 21, 2026): done and approved.** Measured in clips of real play, before and after:

| | After round 4 | After round 5 |
|---|---|---|
| Two men standing inside each other (moments, over 35 clips) | 557 | 70 |
| Blocked shots with a man seen blocking them, a game | none of about 31 | about 31 |
| Shots and wind-ups on screen, a game (wrist, snap and slap) | 52 s | 109 s |
| Stick through a body | 4.7% of the time | 4.6% of the time |
| Skates sliding sideways | 1.88 ft a second | 1.91 ft a second |
| Men with a joint that snaps (over 3,000° a second) | 0 | 0 |

13. **Battles on the boards and at the net.** Men are kept shoulder to shoulder instead of inside each other. Each leans his weight into the other, feet wide, the far leg driving, and they take turns shoving. With the puck elsewhere he puts a hand on his man. Sticks swing round other men where there's room; in a crowd they still go through.
14. **Shot block.** Down on a knee, or sliding on both if he's moving fast, or now and then on his feet; the stick along the ice, a flinch as it hits him, and up a leg at a time.
15. **Poke check.** A one-handed lunge at the puck itself, the blade sweeping through it, then drawn back.

**A fix to round 4 too:** `choreo.ts` only started a shooter's wind-up, and sent the blocker into the lane, once the shot had already gone, so neither was ever seen. It looks a moment ahead now. Results are unchanged.

**Round 6 (Dec 21, 2026): done and approved.** Measured over four games (245 faceoffs) and in clips, before and after:

| | After round 5 | After round 6 |
|---|---|---|
| Faceoffs with a linesman at the dot | 182 of 245 | all 248 |
| How far apart the centres stand | 3 ft | 5.8 ft |
| How long the puck lies there before it's drawn away | 0 s | 0.2 s |
| Slap shots and wind-ups on screen, a game | 25 s | 28 s |

16. **Faceoff.** The centres get down low and wide, face to face, a hand well down the stick. As the puck lands both go at it: the winner gets his blade round it and hauls it back, the loser comes through late and goes in with his shoulder.
17. **Linesman's puck drop.** He carries the puck in his hand, bends over the dot and holds it out, lets it go and backs away. If the puck is a long way off, his partner fetches it and throws it to him.
18. **Slap shot and one-timer.** Up behind him with the weight on his back leg, a step into it, the bottom hand sliding down the stick, and a finish off the front leg that settles instead of freezing. The point man who fires it in for a tip winds up for it now.

**Round 7 (Dec 21, 2026): done and approved.** Measured in the contact sheets and in the same clips of real play, before and after:

| | After round 6 | After round 7 |
|---|---|---|
| A goalie's skates sliding as he pushes across (staged) | 4.4 ft a second | 2.4 ft a second |
| Goalies' skates sliding, in real play | 1.17 ft a second | 0.92 ft a second |
| Everyone's skates sliding, in real play | 1.79 ft a second | 1.70 ft a second |
| Stick through a body | 3.8% of the time | 3.7% of the time |

19. **Goalie pushing side to side.** Short shuffles for a small move, a full push for a long one: the back leg drives and stretches out behind him, the front skate turns to glide, then he closes up square again.
20. **Goalie covering the puck.** When it's lying in front of him he drops over it, glove flat on top, with the paddle down along the ice in front. If somebody's right on top of him he keeps the paddle in tight.
21. **Line changes and the bench.** A man coming off puts a hand on the boards and swings his legs over, walks along the bench and sits down. The next man stands up, comes to the boards and hops over as he's due. Everyone who's dressed to skate is on the bench from the start; at a whistle the next line stays sat down till it's time to go. There's no glass in front of the benches now. `choreo.ts` spreads the men along the boards instead of all using one spot; results are unchanged.

**Round 8 (Dec 21, 2026): done and approved.** Before and after:

| | After round 7 | After round 8 |
|---|---|---|
| Men who come back on from the penalty box (the test games) | 0 of 160: over the boards from the bench | 160 of 160 |
| Goals, icings, offsides and minor penalties an official signals (the test games) | 0 of 708 | 708 of 708 |
| The four officials' time spent skating, a game | 11,440 s between them | 8,894 s between them |
| Officials' arms and legs, fastest joint | | 2,318° a second (over 3,000 looks like a snap) |

22. **Penalty box.** He skates to the door, which opens for him, steps up, finds a seat and sits down facing the ice, his stick between his knees. As his time runs out he gets up and comes out of the same door. A power-play goal lets out the man it should. The boxes have a seat and a door each. In `choreo.ts` he now comes back on from the box rather than the bench; `choreo-check` checks it.
23. **Officials: skating and standing.** Knees bent, elbows up, arms swinging with the stride. They skate backward to keep facing the play and stop hard, as the players do. Waiting, they stand with hands on hips, hands behind them, or bent over with hands on knees. Each keeps to his own end or blue line, where all four used to race up and down each time the puck changed hands. They had no hands at all: they do now.
24. **Referee and linesman signals.** A referee points at the net for a goal. For a penalty his arm goes up about two seconds before the whistle, then he shows what it's for (ten signs; for anything else he points to the box). A linesman puts his arm up for icing and folds his arms, or points along the blue line for offside. A goal called back gets both arms swept out. New act tags in `choreo.ts`, labels only; results are unchanged.

The boxes are on the near side, under the broadcast camera, and all four live cameras look away from them, so the men in them are hardly ever in the picture. Seen working in a game with a camera turned on them for the test.

**The players' models aren't in git, so a copy of the project makes its own.** `scripts/blender/models.json` has the version each one should be. Every Unity build runs `scripts/make-models.ps1` first, which makes any that are missing or old in Blender (10 to 40 seconds each). Raise a model's number there after changing how it looks.

**Gaps closed after round 8:** a man given a game misconduct goes to his bench, along it and down the steps to the dressing room, and isn't seen again (`choreo-check` checks it; nobody is shown serving his five minutes for him). The timeline now says who's in the box and who has been thrown out, so a game joined partway shows them where they should be.

**Round 9 (Dec 22, 2026): done and approved.** Before and after:

| | After round 8 | After round 9 |
|---|---|---|
| Celebrations | one pose, all five men the same, starting before the shot was finished | three of a man's own, then a hug; the shot finishes first |
| Backhands shown as backhands (about 7 a game) | none: a wrist shot | all of them |
| Men who go down, a game | only on a breakaway foul or a lost fight | 2.7 |
| Sticks passing through a body, same kinds of clip | 4.4% of the time | 3.0% |

25. **Celebrations.** The scorer finishes his shot, then pumps his fist with a knee up, throws both arms up, or raises his stick and waves the others over. He glides toward the boards; the other four come to him from where they are, a moment late, and they hug, bouncing, with a glove round his back or patting his helmet. Nobody changes until it's over (the line change used to take them off after two and a half seconds), and the other team leaves them to it. A goalie who wins a shootout has his arms up too.
26. **Backhand.** The puck's pulled across to his other side, swept off the back of the blade, and he unwinds up onto his front skate. A deke in a shootout finishes with one. It has its own act tag in `choreo.ts`.
27. **Falling and getting up.** A man who's tripped goes down on his front with his hands out, slides, and gets up by his hands and knees, then one knee. One who's run into, or put down in a fight, lands on his seat and back and sits up first. Trips, shoves from behind, some hooks and the biggest hits put men down now (in 16 test games: all 30 trips, cross-checks and boardings, and 21 of 33 big hits). `choreo-check` checks that a man who's down doesn't have the puck, and gets up.

Still to be seen: in the middle of a five-man hug an elbow sometimes flicks round in a single frame, and the men near one who's down don't step round him.

**Round 10 (Dec 22, 2026): done and approved.** Before and after:

| | After round 9 | After round 10 |
|---|---|---|
| Tips | a small dip of the stick, wherever the puck was | the blade meets the puck, low or waist high |
| Dekes | none shown | about 34 a game, and in shootouts |
| Fights | one arm bobbing, gloves and stick on, bodies still | square off, grab, trade punches, one goes down |

28. **Tips and deflections.** The man in front turns to face the shot, gets his blade out where it's going to pass, and turns it as the puck comes through. About a third are waist high. The point man now shoots at his blade, and the puck goes on from there. If the shot is stopped before it gets to him he doesn't tip at air.
29. **Dekes.** Three kinds: he shows it on one side with his head and shoulders and pulls it across to his backhand, the same to his forehand, or he fakes a shot first. They're in shootouts, on penalty shots, and when a man with the puck goes round someone in open ice. Two new act tags in `choreo.ts`.
30. **Fights.** The gloves and sticks drop and stay on the ice, and their hands are bare. They circle with their fists up for a second or two, then grab a sweater and trade overhands, hooks and uppercuts. Each one lands and snaps the other man's head, or he ducks it. One goes down at the end, the linesmen step in, and they skate to the box with empty hands.

Still to be seen: when a deke goes across his body, or two men are right up against each other in a fight, an arm sometimes moves too fast for a frame or two. In open play a deke can take the stick through his own legs for a moment.

**Round 11 (Dec 22, 2026): done and approved.** That's every item on the list.

31. **Scrums.** They used to stand side by side facing the same way, twitching. Now everybody finds a man: two or three pairs, nose to nose in front of the net, gloves and sticks still in hand, a fistful of sweater each. Every second or so one gives the other a two-handed shove and he reels back and comes in again, and now and then it's a glove in the face. The rest drift in to watch. A linesman goes to each of the first and last pairs, gets in between with a hand on each man, and holds them apart. Three new act tags in `choreo.ts`: a hold, a shove, and a linesman getting in between (he does it in a fight as well).

**Also closed:** in Close-up the camera goes round to the side of two men squared up, so neither has his back to it (after round 10 it could end up behind one of them and hide the punches). It stands off at an angle and a little higher, so the linesman coming in doesn't block the view.

Still to be seen: an arm sometimes moves too fast for a frame or two as he lets go or shoves, and where the sticks cross between two men they can touch a leg.

**Round 12 (Dec 22, 2026): slap shots and one-timers, worked over again.** Asked for after the merge. A one-timer had only ever been the slap shot over again, and hardly any were hit straight off a pass.

| | Before | After |
|---|---|---|
| One-timers (hit as the pass gets there, never stopped), a game | under 1 | 5 |
| How far his hips open from the net on a slap shot | 0 degrees | about 65 |
| How far the blade is from a one-timer's puck when he hits it | about 1.5 ft | on it |
| How far the shaft bends | never | up to 5 inches, for a twentieth of a second |
| Fastest joint, slap shot | 2,911 degrees a second | 1,944 |

- **Slap shot.** The puck's set out beside his front foot and he turns side on to the net. His chest winds round over his back leg and the blade goes up over his head (lower from in close, or in stride). He steps at the net and it unwinds from the middle out: shoulders, hips, arms, stick. The blade digs into the ice just behind the puck, the shaft bends and lets go, a little snow flies, and he finishes up on his front leg with the back skate off the ice.
- **One-timer.** His own now. He opens up to the man passing it with his blade on the ice, takes it back only to his waist or shoulder as the pass comes, and meets the puck beside his front foot. He finishes low, pointing at the net. Sometimes he goes right down on his back knee. From the slot it's a short, quick one.
- **The pass for it.** The man with the puck waits, then feeds him so it gets there as the stick comes down. Only when he's at a sensible angle and distance: not from behind the shooter's back, nor through the net. `choreo.ts` does the timing (the picture only: results are the same).
- **Wrist and snap shots** bend the shaft a little too.
- **The Close-up camera** used to stay on the passer, so a one-timer happened out of the picture. It now starts across to the shooter before the pass is made and stays with him till he has followed through. On a pass right across the ice it no longer ends up looking down at bare ice, which it could do on any fast one.

How the real ones work, and where that comes from: [Woo and others, 2004](https://ojs.ub.uni-konstanz.de/cpa/article/download/1368/1387) (good players unwind trunk first, then hips, shoulders and elbows), [The Sport Journal's review](https://thesportjournal.org/article/biomechanics-of-ice-hockey-slap-shots-which-stick-is-best/) (the blade hits the ice about a foot behind the puck; it's on the puck for about 38 thousandths of a second; the bottom hand is low on the shaft), [The Physics of Hockey](https://www.thephysicsofhockey.com/slap-shot) (stance and loading), and for one-timers [Ice Hockey Playbook](https://icehockeyplaybook.com/hockey-one-timer-technique/), [Sniper's Edge](https://www.snipersedgehockey.com/blogs/the-inside-post/breaking-down-the-one-timer) and [Learn Ice Hockey](https://learn-ice-hockey.com/technique/shooting/) (open to the passer, a shorter swing, the puck just ahead of the front foot, a low finish, the knee). None of them gives joint angles or how long each part takes, so those were set by eye.

## What's wrong everywhere

These show in almost every sheet, so they come first.

- **Actions switch on in a single frame.** A man goes from skating to kneeling, or from a crouch to standing, with nothing in between. In the real clips, 42 of 69 men have a joint that snaps.
- **Heads whip round.** When the puck passes behind a man, his head jumps 130° from one shoulder to the other in one frame. It happens to 17 of 69 men in the real clips.
- **The stick is too short and stretches.** Skaters' sticks run from 1.5 to 4.6 feet and average 3.5. From the top hand to the ice should be close to 5 and never change. The short stick is also why everyone's hands are bunched at the waist.
- **The puck isn't on the blade.** It sits 1.6 feet in front of the man while his blade is somewhere else: about a foot away in the staged sheets, 2.3 feet in real play.
- **Skates slide sideways.** A blade on the ice should only travel along its own length. Here it drifts sideways at about 5 feet a second.

## Ranked: worst and most seen first

**Looks:** 5 is the worst. **On screen:** a game's player-seconds within 25 feet of the puck, or how many times it happens.

| # | Animation | Looks | On screen, a game | What's wrong |
|---|---|---|---|---|
| 1 | Shared base: blending, head, stick, hands | 5 | always | The first three problems above |
| 2 | Carrying the puck and stickhandling | 5 | 2,200 s | The puck never touches the blade. The stick waves slowly beside it, the same way every time |
| 3 | Backward skating | 4 | 2,900 s | Standing almost upright with small shuffles. No C-cuts, no low seat, no crossovers |
| 4 | Turns and crossovers | 4 | 4,200 s | The feet never cross. A 20 ft/s crossover turn needs about 44° of lean and gets 8° |
| 5 | Taking a hit, and giving one | 5 | 38 hits | The man hit doesn't react at all. The hitter ducks, then turns away as if stopping |
| 6 | Goalie: stance, butterfly, getting up | 5 | about 120 saves | Stands too tall. Drops and rises in one frame. The butterfly is a wide split with the pads in the air |
| 7 | Goalie: glove, blocker and pad saves | 5 | about 120 saves | Every save is the same pose wherever the shot goes. Beaten, he spins round on his knees to face his own net |
| 8 | Forward stride and starts | 3 | 3,400 s | The best of the skating, but the skates slide, the arms hardly swing and a start is too upright |
| 9 | Gliding and standing | 3 | 3,900 s | A statue: not one thing moves |
| 10 | Passing and receiving | 4 | 750 passes | The puck leaves before the stick moves. The man receiving never reaches for it |
| 11 | Hockey stop | 4 | 3,200 times | Happens far too often, for any hard braking. Little lean, and the knees barely bend |
| 12 | Wrist and snap shots | 4 | 86 shots | The stick goes back without the puck. The arms finish across his face, then snap down |
| 13 | Battles on the boards and at the net | 4 | 470 s | Two men bobbing up and down. They pass through each other, and sticks go through bodies and boards |
| 14 | Shot block | 5 | 31 | Missing: the blocker just stands there |
| 15 | Poke check | 3 | 570 | Reads well, but the stick stretches to reach and it starts and ends with a jolt |
| 16 | Faceoff | 3 | 63 | The crouch is good. Nobody plays the puck: both men stand straight up |
| 17 | Linesman's puck drop | 5 | 63 | Missing: his arms hang and the puck falls out of the air |
| 18 | Slap shot and one-timer | 4 | 20 | A good wind-up, but the stick shrinks to 1.4 feet on the way and the finish is stiff |
| 19 | Goalie: pushing side to side | 4 | 150 s | He slides across with both feet still |
| 20 | Goalie: covering the puck | 5 | 23 | Missing: the save pose, glove in the air, with the puck lying in front of him |
| 21 | Line changes and the bench | 4 | 210 changes | Men vanish at the boards and appear on the bench, standing. Nobody climbs over or sits |
| 22 | Penalty box | 5 | 8 | Missing: he skates to the box, then appears on his team's bench. The box stays empty |
| 23 | Officials: skating and standing | 3 | 2,700 s, off to the side | Stiff and tall. Arms hang straight, no backward skating |
| 24 | Referee and linesman signals | 5 | at least 33 | Missing: no penalty, goal, icing, offside or washout signal |
| 25 | Celebrations | 4 | 7 goals | Both arms up, frozen for six seconds, all five men the same. It also cuts off the shot |
| 26 | Backhand | 4 | 8 | Missing: shown as a wrist shot |
| 27 | Falling and getting up | 5 | rare | Drops to his knees in one frame and rises in one. The stick vanishes for 18 seconds, so by the code a man fouled on a breakaway takes his penalty shot without one |
| 28 | Tips and deflections | 3 | 7 | Fine in outline, little movement |
| 29 | Dekes | 4 | shootouts | Missing: he skates the path but the stick and body don't sell it |
| 30 | Fights | 3 | rare | Good idea. One arm punches while the bodies stay still, and the gloves stay on |
| 31 | Scrums | 4 | under 1 | The same bobbing as the battles |

## The checklist

**Have** works and needs polish. **Rough** is there but wrong. **Missing** has no animation of its own. A tick means it has been redone and approved. Everything was redone and approved by Dec 22, 2026.

**Skating**
- [x] Forward stride: have (8)
- [x] Backward: have (3)
- [x] Starts: have (8)
- [x] Stops: have (11)
- [x] Turns: have (4)
- [x] Crossovers: have (4)
- [x] Gliding and standing: have (9)
- [x] Forward to backward and back again: have (3)

**Puck**
- [x] Stickhandling: have (2)
- [x] Passing: have (10)
- [x] Receiving: have (10)
- [x] Wrist shot: have (12)
- [x] Snap shot: have (12)
- [ ] Slap shot: redone, to be watched (18, round 12)
- [ ] One-timer: its own now, to be watched (round 12)
- [x] Backhand: have (26)
- [x] Tip: have (28)
- [x] Dekes: have (29)

**Contact**
- [x] Giving a check: have (5)
- [x] Taking a hit: have (5)
- [x] Hits into the boards: have (5)
- [x] Falling and getting up: have (27)
- [x] Poke check: have (15)
- [x] Shot block: have (14)
- [x] Battles on the boards and at the net: have (13)

**Goalie**
- [x] Stance: have (6)
- [x] Butterfly: have (6)
- [x] Glove save: have (7)
- [x] Blocker save: have (7)
- [x] Pad save: have (7)
- [x] Side-to-side push: have (19)
- [x] Covering the puck: have (20)
- [x] Recovery: have (6)

**Other**
- [x] Faceoffs: have (16)
- [x] Linesman's puck drop: have (17)
- [x] Celebrations: have (25)
- [x] Fights: have (30)
- [x] Scrums: have (31)
- [x] Line changes: have (21)
- [x] Sitting on the bench: have (21)
- [x] Penalty box: have (22)
- [x] Officials skating: have (23)
- [x] Referee signals: have (24)
- [x] Linesman signals: have (24)

## Order of work

Three at a time, with a new build to watch after each round. The first four rounds:

1. **Round 1:** the shared base (1), the puck on the blade (2), backward skating (3).
2. **Round 2:** turns and crossovers (4), hits (5), the goalie's stance and butterfly (6).
3. **Round 3:** the goalie's saves (7), the stride and starts (8), gliding and standing (9).
4. **Round 4:** passing and receiving (10), the hockey stop (11), wrist and snap shots (12).

The rest follow the table.

**New action tags:** some things can't be shown until `choreo.ts` says they're happening: who took a hit, a shot block, a backhand or snap shot, covering the puck, an official's signal, and sitting in the box. Tags only label what's already there, so results don't change.

**Reference frames:** there's no `/reference/` folder, so these were judged against how the game is played, not matched to footage. Frames put in `reference/` will be matched.

## Making the sheets

From the project's folder, with the Unity editor closed:

```
node --import tsx scripts/anim-usage.ts
Unity.exe -batchmode -quit -projectPath unity -executeMethod Nhl3D.PoseRender.Sheets -logFile unity/Logs/sheets.log -tag before
```

The first counts what's on screen and cuts the clips from real games. The second draws the sheets; add `-sheets backward,crossover` for only some of them.

## Arms

- [x] **Arms stay outside the body and don’t twist** (every skater, in everything he does). A hand on the stick is where the stick needs it; the elbow then goes where a man’s would: clear of his chest, wrist nearly straight, forearm not wrung. A shoulder comes forward with a hand that reaches across him, and a hand is only ever moved out in front of him, never round the side. `PoseRender` now measures how deep an arm goes into the body and how far each wrist bends: over all the sheets the deepest point averages 0.2 in (was 1.4), and wrists are bent past 65° 7% of the time (was 34%). In the slap shots and one-timers no arm goes in at all (was up to 8 in).
- [x] **Goalies’ arms the same way.** The catching glove used to be turned to the puck whatever his forearm was doing, so his wrist was bent about 130°. Now his elbow helps, the hand goes as far as a wrist does (about 60°), and the glove is a little higher and open to the puck. The blocker stands along his forearm with its face to the shooter (about 25° at the wrist, was 100°). Fastest turn of a hand 2,400°/s (was 5,200).
- [x] **Officials’ arms the same way.** Hands go round the outside of him, and an arm that changes from one signal straight to another, or comes down from one, swings by way of the front of him, not through his neck. Deepest an arm goes into him: 0.4 in (was 4.9). The signals themselves are the same.
