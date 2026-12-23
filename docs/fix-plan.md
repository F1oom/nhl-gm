# Fix plan

Written December 22, 2026, on the branch `polish-fixes`. It combines the [polish report](polish-report.md) and the [UI critique](ui-critique.md).

**Status: approved December 22, 2026, with the bold picks for choices A to L. Groups 1 to 4 are done, and Group 4 is waiting for you to try it.**

## How to read this

- **From** gives the item's number in each report. "Polish" is the polish report and "UI" is the UI critique.
- **Checked** says what I did to confirm it:
  - **Happened**: I made it happen in the running game or in a test script.
  - **In the code**: I found the cause, but didn't play it through.
  - **Report's picture**: I'm relying on the report's screenshot.
- **Size** is how big the change is: S, M or L.

After you say yes, I fix one item at a time, run `npm run check` and `npm run typecheck`, commit it on its own and tick it here. I stop after each group so you can try the game.

| Group | Items |
|---|---|
| 1. Release blockers | 5 |
| 2. Major bugs | 16 |
| 3. UI changes | 28 |
| 4. Small polish | 27 |
| Your choices | 12 |

---

## Group 1: Release blockers

| Done | # | Problem | Checked | Planned fix | Size | From |
|---|---|---|---|---|---|---|
| ✅ | 1.1 | **"Change team" loses your career.** One click, no warning, no way back. The career leaves the list, and "New career" then drops you into the old season. | Happened. I went from Detroit to Boston on day 16 of the same season, and Detroit was gone from the list. | Ask first. "Change team" puts the current career away safely under Load career and starts a new one. The picker gets a Cancel button. "New career" always makes a new league. | M | Polish B1 |
| ✅ | 1.2 | **The Draft button is cut off** when you're on the clock. | Happened. 33 of its 50 pixels were hidden at 1440 wide. | Pin the Draft column to the right edge so it shows at every width. Put trait badges under the name and drop the word "Scouted". | S | Polish B2, UI L1 |
| ✅ | 1.3 | **Accept takes one click, and a double-click makes two trades.** | Happened. Two clicks on the same spot made two trades. | Show a confirmation with who goes each way, then a message with the result. The next offer can't be hit by the same click. | S | Polish B3 |
| ✅ | 1.4 | **An extension replaces this season's salary.** | Happened. Copp went from $5.63M to $2.52M and Faulk from $6.50M to $11.38M, at once. | Store the new deal as an extension that starts next season. The cap check uses next season's cap. Applies to every way of extending. | M | Polish B4 |
| ✅ | 1.5 | **3D takes about 1.8 GB each time it opens and never gives it back.** | Happened twice in the packaged desktop app. Memory went 87 MB, 1.9 GB, 3.7 GB, 5.4 GB over three openings, and it was still held 13 seconds after each closing. | Keep one 3D engine and reuse it, instead of starting a new one each time. If that can't be made safe, release everything the old one holds. I'll also look at why one opening needs so much. | L | Polish, old bug 6 |

**1.5 is my addition to this group.** The polish report measured about 50 MB per opening and listed it with the old bugs. I measured the whole program's memory, which is what fills up a computer. Watching several games in 3D in one sitting could use all of it.

**Already saved careers:** extensions signed before 1.4 have already replaced the old salary. The old figure isn't stored, so I can't restore those.

---

## Group 2: Major bugs

| Done | # | Problem | Checked | Planned fix | Size | From |
|---|---|---|---|---|---|---|
| ✅ | 2.1 | **"Trade talks" and "Shop him" don't reach the trade.** The builder is below the screen and the player isn't picked. | Happened for Trade talks. In the code for Shop him. | Go to the builder with the player already picked. If you'd get nothing back, ask before proposing. | S | Polish H1 |
| ✅ | 2.2 | **"Extend" looks like it does nothing.** The talks open far above where you are. | Happened. The panel opened about 1,500 px above the screen. In free agency it depends how far down the list you are. | Scroll to the talks when they open. | S | Polish H2, UI E2 |
| ✅ | 2.3 | **Starting the season silently drops unsigned players.** | Happened. Zacha (85), DiPietro (79) and Mittelstadt (77) left with no question asked. | If anyone rated 70 or more is unsigned, name them and ask: "Go back" or "Start the season". | S | UI E1 |
| ✅ | 2.4 | **A holdout doesn't stop the game or show on the player's card.** | Happened. Larkin was suspended, there was no task, the assistant didn't mention him, and his mood read "Content". | Make it a task that stops the sim, add it to the assistant's list, and show the holdout on his card in place of his mood. | M | Polish H3 |
| ✅ | 2.5 | **Injured reserve doesn't free a roster spot.** | Happened. With four Red Wings placed on LTIR, the list still counted 23 of 23. | Players on IR or LTIR stop counting toward the 23. They count again when they return. | M | Polish H4 |
| ✅ | 2.6 | **Healthy players still count $0 against the cap.** | Happened, and it's wider than reported. 20 players across the league keep their LTIR tag all season, including Shesterkin ($11.57M) after 22 games. | End the relief when he returns. See [the note on clubs over the cap](#notes-on-the-bigger-fixes). | M | Polish M3 |
| ✅ | 2.7 | **"Won't re-sign" about a player who has signed.** | Happened. Gibson signed, and the assistant still said to trade him. | Clear the demand when he signs. Do this after 1.4, which is part of the cause. | S | Polish M4 |
| ✅ | 2.8 | **Trade offers hide injuries.** | In the code. The offer knows how long he's out but doesn't show it. | Show "out 8 to 9 weeks" beside his name, on the offer and in the inbox. | S | Polish M2 |
| ✅ | 2.9 | **"Go to the draft" does nothing at the draft.** | Happened. | Make it the real next step: "On to the draft", "Skip to my pick", or "You're on the clock". | S | Polish M1, UI E2 |
| ✅ | 2.10 | **"Reveal the next pick" changes nothing you can see.** The pick appears below the screen. | Happened. It was at 1,091 px on a 900 px screen. | Show the pick large at the top, as well as in the table. | S | UI E2 |
| ✅ | 2.11 | **The owner's points goal is all or nothing.** | Happened. 69 of 70 points and 40 of 78 both cost 20 trust. | Scale the penalty by how far you missed. A miss by a point or two costs a little, and a big miss still costs 20. | S | Polish M5 |
| ✅ | 2.12 | **Media-day promises cost more than the Owner page says.** | Happened. It says −6 for a missed playoff promise, but it costs 12. The Cup promise says −8 and costs up to 16. | Show the real figures on the Owner page, and show the promise and its cost on the answer before you pick it. | S | Polish M6 |
| ✅ | 2.13 | **A new club's season review credits your old club's players.** | Happened. Pittsburgh's review listed DeBrincat, Raymond, Larkin and Arvidsson. | Count only milestones from your time at that club. | S | Polish M7 |
| ✅ | 2.14 | **A draft pick is worth the same whoever owns it.** | In the code. Only the round counts. | Value it by where the club is likely to finish. Trading later years' picks is a new feature, so it's in [Your choices](#your-choices). | M | Polish M9 |
| ✅ | 2.15 | **The exhibition box score gives away the result.** | Happened. It showed the final 33 to 22 shots in the first minute. | Lock it until the game ends, as live games already do. | S | Polish, old bug 8 |
| ✅ | 2.16 | **Home and the main menu say "The draft is under way" during free agency.** | Happened. | Add a free agency stage: "Free agency is open. 3 of your regulars are unsigned." | S | UI E3 |

---

## Group 3: UI changes

You already chose the serif numbers, the club stripe and the hockey card (D1 to D3 in the UI critique), so they're planned here and not reopened. The order follows the critique: line up the tables first, then those three.

| Done | # | Change | Checked | Planned fix | Size | From |
|---|---|---|---|---|---|---|
| ✅ | 3.1 | **Tables don't line up with their headings.** | Happened, 18 px off. | One 24 px edge for all tables, 16 px on phones. | S | UI T1 |
| ✅ | 3.2 | **Serif numbers** (your choice). | Not a bug | As specified in D1, with true minus signs. | M | UI D1, F1, F2 |
| ✅ | 3.3 | **Club-color stripe** (your choice). | Not a bug | As specified in D2, with "selected" and "current" rows given their own look. | M | UI D2, C1 |
| ✅ | 3.4 | **Hockey-card player card** (your choice). | Not a bug | As specified in D3, except commas in the facts line. See [Where the reports disagree](#where-the-reports-disagree). | M | UI D3, S2, part of C3 |
| ✅ | 3.5 | **Phone: three dialogs break.** | Happened for the box score and roster move, where text prints over text. Report's picture for the prospect card. | Let the heading wrap, pin Close to the corner and stack the content. | S | UI P1 |
| ✅ | 3.6 | **Phone: tables hide the key columns.** | Happened. Home standings hide points, and League stats hides games, goals and points. | Keep the name in place, put the key columns first and fade the edge when there's more. | M | UI P2 |
| ✅ | 3.7 | **Lines can't be set on a phone.** | Happened. 63 menus, some only 45 px wide. | Phone: one line at a time with full-width rows. Desktop: a line chart with name, number and rating, where you click a slot to choose. | L | UI P3 |
| ✅ | 3.8 | **Phone: the trade bar covers the screen.** | Happened, and worse than reported: 789 of 844 px in my trade. | Shrink it to one row with the verdict and Propose trade. Tap to open. | M | UI P4 |
| ✅ | 3.9 | **Phone: the current tab is off screen.** | Happened. | Scroll to the current tab when the page changes. | S | UI P5 |
| ✅ | 3.10 | **Phone: very tall rows** in power rankings, waivers and the Hall of Fame. | Happened for power rankings (103 px). Report's pictures for the others. | Put the comment under the name, full width. | S | UI P6 |
| ✅ | 3.11 | **Phone: the live game's score bar** loses its clock, and club names shrink to one letter. | Report's pictures | Use short club names and keep the clock. | S | UI Details |
| ✅ | 3.12 | **Desktop: other things cut off.** "Let go", deadline deals, prospect stats and the record book's awards. | Happened for "Let go" (24 to 47 px hidden). Report's pictures for the others. | Stack the free agency tables on narrower screens and let the long text wrap. | S | UI L1 |
| ✅ | 3.13 | **A real playoff bracket, and a champion.** Home never says who won the Cup, and "Last game" stays at April 8. | Happened | All four rounds from the first day, East and West meeting at the Final, and the champion's crest in the middle. The Cup winner leads Home, and playoff games count as the last game. Coach a playoff game from Home. | L | UI S1, Polish low |
| ✅ | 3.14 | **Home doesn't show the score after a sim.** A 5–1 home loss reads "L vs NYI, 5-1". | Happened | Show the last result on Home, with your club's score first. Start "Coming up" with the game after next. | S | Polish M8, UI L5 |
| ✅ | 3.15 | **Trades page order.** An empty trade block and waivers come before the builder. | Happened | Offers, builder, trade block, then five recent waiver results with "More". | S | UI L3 |
| ✅ | 3.16 | **Table headings scroll away.** | Happened. No table has a fixed heading. | Keep headings under the top bar on long tables. | M | UI T3 |
| ✅ | 3.17 | **Rows with logos sit unevenly**, and some columns touch. | Report's pictures | Line up the logo with the text and add space between columns. | S | UI T2, T4 |
| ✅ | 3.18 | **The selected tab's line is invisible for pale clubs.** | Happened. 10 clubs fall below the 3:1 guideline, and Seattle is at 1.03. | Use the darker version of the club's color. | S | UI C2 |
| ✅ | 3.19 | **Fonts come from the internet.** | In the code | Ship the font files with the game. This needs a download, so see [Things I need from you](#things-i-need-from-you). | S | UI F3 |
| ✅ | 3.20 | **Menus don't work with arrow keys**, and Escape loses your place. | Happened | Arrow, Home and End keys, focus returned on Escape, and a "Skip to content" link. | S | UI E4 |
| ✅ | 3.21 | **Other clubs' pages wear your colors.** | Report's picture | Add that club's crest, its color line and its own cap bar. | S | UI S3 |
| ✅ | 3.22 | **Awards night is a block of text.** | Report's picture | Larger winner with crest, "1,045 votes", and fewer runners-up. | S | UI S4 |
| ✅ | 3.23 | **Large empty areas** in the locker room, game plan, deadline desk, fired screen and season review. | Report's pictures | Put short panels above long ones, across the full width. | M | UI L2 |
| ✅ | 3.24 | **Choosing a club gives you nothing to go on.** | In the code | Add roster rank, cap space and what the owner expects. | S | UI E6 |
| ✅ | 3.25 | **Selected filters look like main buttons** (choice F). | Report's pictures | Bold text over a line in your club's color. | S | UI C4 |
| ✅ | 3.26 | **Mood and trait colors** (choice H). | Report's pictures | Color only for moods below 60, and plain outlines for traits. | S | UI C3 |
| ✅ | 3.27 | **2D rink** (choice G). | Report's picture | The shot map's rink, and the puck carrier's name. | M | UI S5, Polish "Feel" |
| ✅ | 3.28 | **Main menu** (choice A). | Report's picture | Dark, as a cover, with a large crest. | S | UI S6 |

---

## Group 4: Small polish

All of these are size S except 4.17, 4.18 and 4.20, which are M.

| Done | # | Problem | Checked | Planned fix | From |
|---|---|---|---|---|---|
| ✅ | 4.1 | After the final horn the screen still says "Live" and "extra attacker, 6 on 5". | In the code | Hide the live label and the bench once it's over, and open the box score. | Polish low, old bug 13, UI Details |
| ✅ | 4.2 | The page clock is one second behind the TV clock. | Happened, in all nine pictures I took | Round both the same way. | Polish, old bug 13 |
| ✅ | 4.3 | A failed coach's challenge isn't explained in 3D. | In the code | Add a graphic with the result. | Polish, old bug 13 |
| ✅ | 4.4 | Captain picks are lost if you leave before saving. | Happened | Ask before leaving. | Polish low |
| ✅ | 4.5 | Backup goalie and power-play men tagged "Scratch". | In the code. The tag ignores the lines you set. | Use your real lineup. | Polish low |
| ✅ | 4.6 | No prompt when your only backup goalie is hurt. | Partly. The assistant does warn about "Only 1 healthy goalie", but the lineup only says "Empty". | Add a "Call one up" button at the empty spot. | Polish low |
| ✅ | 4.7 | Ratings differ between pages (Tarasov 75 and 76). | Happened. Roster said 75 and Game plan said 76 in my game too. | Find out why, then show one number or label the second one. | Polish low |
| ✅ | 4.8 | Two copies of a career look the same in the list. | In the code | Add the record and the time it was saved. | Polish low |
| ✅ | 4.9 | "Teams are cut down to 30 contracts." The game's limit is 50. | Happened | Correct the sentence to match the rule. | Polish low |
| ✅ | 4.10 | A prospect's age and birthday don't match, and an Ontario player is "scouted in Czechia". | In the code. His region comes from his nationality, not where he plays. | Work out age from the birthday on draft day, and region from his league. | Polish low |
| ✅ | 4.11 | "Wants security" beside a one-year ask. | In the code. Everyone 30 or older gets it. | Show it only when he wants a long deal. | Polish low |
| ✅ | 4.12 | Wording: "1 games", "1 days", "a aggressive", "A 81% chance", "−2% sooner", "Continue in Draft & scouting", "waive his clause to go there" for your own club, an injured player who "leads the way", two different paces in Power rankings, and the quote marks in the Press room. | "1 games" happened. The others are in the code or the report's pictures. | Fix each one. | Polish low, UI Words |
| ✅ | 4.13 | "Day 44" where other places use dates. | In the code | Use dates everywhere. | Polish low |
| ✅ | 4.14 | Mixed formats: "2026-27" and "2026–27", "-13" and "−13", "1518" and "1,518", PTS and Pts, OT and OTL. | Happened for the minus signs. In the code for seasons. | "2026–27", "−13", "1,518", Pts and OTL everywhere. | UI Words |
| ✅ | 4.15 | The same goal reads "1st 17:42" in the play-by-play and "1st 2:18" in the box score. | In the code | Time elapsed in both lists. The live clock still counts down. | UI Words |
| ✅ | 4.16 | Unclear columns: "Then", "ext", and clauses inside Value. | Happened for "Then" and "ext" | "Expires as", "Extended", a Clause column and a key. | UI T5 |
| ✅ | 4.17 | "New" on every story, "99+" on the menus, and repeated news and press questions. | Partly. 20 of 20 stories said "New". The noise was milder in my runs: 8 offers in 100 days, and 45 to 51 unread. | Count only what needs you. Limit repeats of the same story and the same question. | Polish M10 and "Feel", UI Details |
| ✅ | 4.18 | Long sims freeze the page. | Happened. Nearly a full season took 4.4 seconds. | Show the date moving while it works. | Polish "Feel" |
| ✅ | 4.19 | Standings has its own Sim buttons that ignore waiting tasks. | Happened | Keep only the top bar's. | UI E5 |
| ✅ | 4.20 | Too few overtime games. | Happened: 17.9% in my season, 15.5% to 16.5% in the report. In the 50 real games I have saved, it was 22%, but that's a small sample. | The real figure is about 21% (20.7% to 20.9% in 2023–24 and 2024–25). Tied games now tighten up late: 21% go to overtime, with goals per game unchanged. | Polish "Feel" |
| ✅ | 4.21 | Play along the near boards is cut off in Broadcast. | Not checked by me | Tilt the camera down when the puck is there. | Polish, old bug 10 |
| ✅ | 4.22 | Small text, plain dropdowns, a tiny search icon, a see-through goal graphic, low-contrast amber, similar shot-map colors, and "Home" lit on the Help page. | Happened for amber (4.29), one of the dropdowns and Help. The others are in the code or the report's pictures. | As the UI critique describes. | UI F4, C5, C6, Details, checklist |
| ✅ | 4.23 | First-visit tips crowd phone screens, stat labels sit above in some places and below in others, long inbox titles are cut, and the difficulty choices are cut off on phones. | Report's pictures | Tip under the title, labels above, and titles that wrap. | UI P7, L4, Tables, checklist |
| ✅ | 4.24 | A past game's box score takes four clicks, and a tied All-Star game shows one side in bold as if it won. | Report's pictures | Open the box score straight from the date. Bold only a winner. | UI checklist, clicks |
| ✅ | 4.25 | The README has the wrong deadline rule and old design notes. | Mostly out of date. The table already gives Monday, March 1 for 2026–27. | Check the wording, and describe the club stripe. | Polish low, UI "After the three" |
| ✅ | 4.26 | Your wording choices: Canadian spelling (B), OVR and POT (C), "Club" (D) and "Trap" (E). | In the code | Use them everywhere. | UI Words |
| ✅ | 4.27 | A club that fired you can hire you again right away (choice J). | In the code | It won't for five years. | Polish low |

---

## Found while fixing

Not in either report. All are fixed.

- ✅ **A player whose contract has run out could still be traded.** In the summer, one of your own expiring players could go in a trade at a $0.00M cap hit. He stayed on your list of players to re-sign, then left his new club for free agency when the season started. Now the trade is refused until you re-sign him.
- ✅ **Calling up a backup goalie could send your only goalie down.** The call-up window no longer offers him.
- ✅ **A pick traded once the summer's draft board was set still went to its old club.** The new owner now makes the selection, and picks already used are off the market.
- ✅ **Clubs gave late-round picks away for nothing.** Now you have to give something close to their worth.

## Couldn't confirm

I won't fix these unless they turn up again.

| Report | Problem | What I saw |
|---|---|---|
| Polish, old bug 7 | Close-up shows empty ice | The camera kept players in view in all eight of my pictures. The tester saw empty ice in about 5 of 24, so it's probably occasional. **Later, with 1.5:** it does happen, when play turns back under the camera or goes into the corner nearest it. It now happens about half as often (1.8% of the time, down from 4%). |
| UI Details | React warning on the Scouting page | It didn't appear when I opened the page. |
| Polish, old bugs 11, 12 and part of 13 | Passing from in front, graphics over the play, timeouts, and one-timers | The tester didn't retest these, and neither did I. |
| Polish | The 3D timing check fails its speed limit (1.75 s against 1.5 s) | It may only be a slow moment on this computer. I'll see it each time I run the checks, and tell you if it fails. |

---

## Where the reports disagree

| Topic | Polish report | UI critique | What I plan |
|---|---|---|---|
| Sim button | "Go to the draft" does nothing | "Always offers the next step", though E2 also reports the dead button | It's a bug. Fix it (2.9). |
| Assistant GM list | Gives wrong warnings and misses a holdout | One of the best parts, keep it | Both are right. Keep the design and fix the advice (2.4, 2.7). |
| Draft button | Fully hidden at 1440 | Partly hidden ("Dra") | I saw it partly hidden. It depends on the names in the list, so I'll pin the column instead of only changing the widths. |
| Contract talks | Scroll to them | Open as a dialog, or scroll | Scroll. It's the smaller change, and you can still see the roster. |
| Next game on Home | Missing in the playoffs | Shown three times | Both are right, at different times of year (3.13, 3.14). |
| Speed | Long sims freeze | Pages open quickly | Both are right. Only long sims need work (4.18). |
| 2D rink | An opinion, left to you | Medium problem | It's in Your choices. |
| Game clock | The two live clocks must match | Lists should show time elapsed | Both. The live clock counts down and the lists count up. |
| 3D memory | About 50 MB per opening | Not tested | I measured about 1.8 GB per opening, so it's now a release blocker (1.5). |

**The UI critique also disagrees with your own rules in one place.** The hockey card's facts line uses middle dots: "Right wing · 30 · shoots right". You asked for no middle dots in the game, so I'd write "Right wing, 30, shoots right, 98 overall".

---

## Your choices

These are matters of taste or how you want the game to play. My pick is in bold, and I'll use it if you say "use your picks".

| # | Question | Options |
|---|---|---|
| A | Main menu style (UI S6) | **1. Keep it dark, as a cover, with a large crest.** 2. Use the light page like the rest of the game. 3. Leave it. |
| B | Spelling (UI Words) | **1. Canadian: defence, honours, favour.** 2. American: defense, honors, favor. |
| C | Names for ratings (UI Words) | **1. OVR and POT in tables, "overall" and "potential" in sentences.** 2. "Overall" and "ceiling". 3. "Ability" and "ceiling". |
| D | Heading for clubs in tables (UI Words) | **1. Club.** 2. Team. |
| E | Name of the defensive system (UI Words) | **1. Trap.** 2. Defensive. |
| F | Selected filters (UI C4) | **1. Bold text with a line in your club's color, so solid color means "main button".** 2. Keep solid blocks. |
| G | 2D rink (Polish "Feel", UI S5) | **1. The better rink from the shot map, plus the puck carrier's name.** 2. Also show all the players as numbered dots, which is a larger job. 3. Leave it. |
| H | Mood and trait colors (UI C3) | **1. Color only for moods below 60, and plain outlines for traits.** 2. Keep the colors. |
| I | Media-day promises (Polish M6) | **1. Keep the costs, but show them before you answer.** 2. Halve the costs too. |
| J | A club that fired you (Polish low) | **1. Won't hire you again for five years.** 2. Never. 3. As now, any time. |
| K | Trading later years' draft picks (Polish M9) | 1. Add next year's and the year after's, a larger job that changes trade balance. **2. Not in this release.** Changed December 23: ✅ added, for the next draft and the three after it. |
| L | "Trade for him" on other clubs' player cards (UI, clicks) | **1. Add it, with 2.1.** 2. Leave it out. |

---

## Notes on the bigger fixes

- **2.6, clubs over the cap.** Ending LTIR relief will put some clubs over the cap when a star returns. For your club, I'd warn you a week ahead and make it a task that stops the sim until you're under. Computer clubs would send players down or trade to fit. If a saved career is already over because of this bug, you'd get the same task and not a penalty.
- **2.5 and 2.6 go together**, since both depend on knowing exactly when a player is on LTIR.
- **3.7, lines on a phone,** and **3.13, the bracket,** are the largest UI jobs. Either could wait until after release.
- **1.5, 3D memory,** needed a new Unity build. Ten different games in a row now level off at about 0.9 GB.

## Things I need from you

1. **Your OK on this plan**, or what to change, skip or move.
2. **Your choices, A to L.**
3. **For 3.19 only (you said yes, and it's done):** permission to download the three fonts the game already uses (Hanken Grotesk, Newsreader and IBM Plex Mono) from Google Fonts, so they ship with the game. It's 12 files, 461 KB in all: Newsreader 321 KB (4 files), IBM Plex Mono 86 KB (6 files) and Hanken Grotesk 54 KB (2 files).
