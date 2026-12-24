/**
 * The commentary's script: one set of lines for both views. `say` is what the 3D view's voice says, and names nobody, so
 * a clip can be used in any game. `cap` is the same line as the 2D rink's caption has it, where names cost nothing.
 *
 * In a caption: {scorer} {shooter} {goalie} {offender} are players, {club} is the club the line is about and {opp} the
 * other one ("the Oilers", or "Canada" at a tournament, so no verb may follow them directly), {score} is "3 to 2", the
 * club's own goals first. A line's id is its moment and its place in the list, and names its clip: add new lines at the
 * end, and never move or reword one that has a clip. docs/commentary-lines.md is written from this file
 * (scripts/commentary-lines.ts).
 */
export type Moment =
  | "goal" | "goal.open" | "goal.tie" | "goal.lead" | "goal.late" | "goal.pp" | "goal.sh" | "goal.empty" | "goal.rebound" | "goal.rush" | "goal.slap" | "goal.tip" | "goal.ot" | "hat"
  | "save" | "save.rebound" | "save.rush" | "save.late" | "penalty" | "penalty.big" | "fight" | "ps"
  | "p1" | "p2" | "p3" | "end1" | "end2" | "end3.tied" | "ot" | "so" | "so.win" | "final" | "final.close" | "cup";

/**
 * What has to be so for a line to be said: `clean`: off a stick, not a tip or a wraparound; `close`: from right in front;
 * `tight`: a one-goal game or a tie; `again`: the shot before it was saved too; `minor`: it's two minutes; `short`: the
 * club goes a man down; `one`: a man on his own (a penalty shot or a shootout) could have it too. The second commentator
 * (commentaryTalk.ts) has more of his own: `soft` and `prime`: from a poor spot, and from a great one; `set` and `solo`:
 * somebody passed it to him, and nobody did; `far`: it's a lead of three or more; `better`: the winners had more shots too.
 */
export type Needs = "clean" | "close" | "tight" | "again" | "minor" | "short" | "one" | "soft" | "prime" | "set" | "solo" | "far" | "better";
export interface Line { say: string; cap: string; needs?: Needs[] }
export interface Script { when: string; tone: "" | "excited" | "shouting"; lines: Line[] }

const l = (say: string, cap: string, ...needs: Needs[]): Line => (needs.length ? { say, cap, needs } : { say, cap });

export const SCRIPT: Record<Moment, Script> = {
  goal: { when: "Any goal", tone: "excited", lines: [
    l("He scores!", "{scorer} scores!", "one"),
    l("It's in! What a finish!", "It's in! What a finish by {scorer}!", "one"),
    l("Scores! Right past the goaltender!", "{scorer} scores! Right past {goalie}!", "one"),
    l("And that one finds the back of the net!", "{scorer} finds the back of the net!", "one"),
    l("Goal! No chance for the goalie on that one!", "Goal! No chance for {goalie} on that one!"),
    l("He shoots, and it's in the net!", "{scorer} shoots, and it's in the net!", "clean"),
    l("Buried! What a shot!", "Buried! What a shot by {scorer}!", "clean"),
    l("They've scored! The red light is on!", "The red light is on! A goal for {club}!"),
    l("He makes no mistake! That's a goal!", "{scorer} makes no mistake! That's a goal!", "one"),
    l("In it goes! A big-time finish!", "In it goes! A big-time finish by {scorer}!"),
  ] },
  "goal.open": { when: "The first goal of the game", tone: "excited", lines: [
    l("Scores! And we have our first goal of the night!", "{scorer} scores! We have our first goal of the night!"),
    l("They strike first! The scoreless tie is broken!", "{scorer} strikes first! The scoreless tie is broken!"),
    l("The ice is broken! One to nothing!", "{scorer} breaks the ice! One to nothing for {club}!"),
  ] },
  "goal.tie": { when: "It ties the game", tone: "excited", lines: [
    l("Scores! We are all tied up!", "{scorer} scores! We are all tied up, {score}!"),
    l("Tie game! They've pulled even!", "Tie game! {scorer} pulls {club} even!"),
    l("It's in! And we're back on level terms!", "It's in! {scorer} gets {club} back on level terms!"),
    l("They've done it! This game is tied!", "{scorer} has done it! This game is tied!"),
  ] },
  "goal.lead": { when: "It breaks a tie, after the first goal", tone: "excited", lines: [
    l("Scores! And they take the lead!", "{scorer} scores! The lead goes to {club}!"),
    l("They're in front! What a goal!", "{scorer} puts {club} in front! What a goal!"),
    l("He puts them ahead! What a time to score!", "{scorer} puts {club} ahead, {score}!"),
  ] },
  "goal.late": { when: "It ties the game or takes the lead in the last two minutes of the third", tone: "shouting", lines: [
    l("Oh my! In the dying minutes, they score!", "Oh my! In the dying minutes, {scorer} scores!"),
    l("Unbelievable! A huge goal, this late in the game!", "Unbelievable! A huge goal by {scorer}, this late in the game!"),
    l("Can you believe it? With the clock winding down, he scores!", "Can you believe it? With the clock winding down, {scorer} scores!"),
  ] },
  "goal.pp": { when: "A power-play goal", tone: "excited", lines: [
    l("Scores! The power play comes through!", "{scorer} scores! The power play comes through!"),
    l("A power-play goal! They made them pay!", "A power-play goal! {scorer} makes them pay!"),
  ] },
  "goal.sh": { when: "A short-handed goal", tone: "excited", lines: [
    l("Short-handed! They score while down a man!", "Short-handed! {scorer} scores with {club} down a man!"),
    l("Would you believe it? A short-handed goal!", "Would you believe it? A short-handed goal by {scorer}!"),
  ] },
  "goal.empty": { when: "Into the empty net", tone: "excited", lines: [
    l("Into the empty net! That should do it!", "Into the empty net! That should do it for {club}!"),
    l("The net is empty, and he does not miss!", "The net is empty, and {scorer} does not miss!"),
  ] },
  "goal.rebound": { when: "Off a rebound", tone: "excited", lines: [
    l("The rebound, and he scores!", "The rebound, and {scorer} scores!"),
    l("Loose puck in front, and it's in!", "Loose puck in front, and {scorer} puts it in!", "close"),
  ] },
  "goal.rush": { when: "Off the rush", tone: "excited", lines: [
    l("In off the rush, he scores!", "In off the rush, {scorer} scores!"),
    l("What speed! He finishes off the rush!", "What speed! {scorer} finishes off the rush!"),
  ] },
  "goal.slap": { when: "A slap shot", tone: "excited", lines: [
    l("A blast, and it's in!", "A blast from {scorer}, and it's in!"),
    l("What a cannon! He scores!", "What a cannon! {scorer} scores!"),
  ] },
  "goal.tip": { when: "Tipped or deflected in", tone: "excited", lines: [
    l("Tipped in front, and it's in!", "Tipped in front by {scorer}, and it's in!"),
    l("A beautiful redirection! Scores!", "A beautiful redirection! {scorer} scores!"),
  ] },
  "goal.ot": { when: "An overtime winner", tone: "shouting", lines: [
    l("He scores! It's over! They win it in overtime!", "{scorer} scores! It's over! An overtime win for {club}!"),
    l("Overtime winner! What a finish to this hockey game!", "{scorer} with the overtime winner! What a finish!"),
    l("It's in! And this one is over in overtime!", "It's in! {scorer} ends it in overtime!"),
  ] },
  hat: { when: "A player's third goal, after the goal's own line", tone: "excited", lines: [
    l("That's three! It's a hat trick!", "That's three! It's a hat trick for {scorer}!"),
    l("Hat trick! What a night he's having!", "Hat trick! What a night {scorer} is having!"),
    l("Here come the hats! Three goals for him tonight!", "Here come the hats! Three goals for {scorer} tonight!"),
  ] },
  save: { when: "A big save, off a high-danger chance", tone: "excited", lines: [
    l("What a save!", "What a save by {goalie}!", "one"),
    l("Oh, he got a piece of it! Big stop!", "Oh, {goalie} got a piece of it! Big stop!", "one"),
    l("Denied! What a stop by the goaltender!", "Denied! What a stop by {goalie}!", "one"),
    l("How did he keep that out?", "How did {goalie} keep that out?"),
    l("Great save! He was all over that one!", "Great save! {goalie} was all over that one!"),
    l("Robbed! That looked like a sure goal!", "Robbed! That looked like a sure goal for {shooter}!"),
    l("The goaltender says no!", "{goalie} says no to {shooter}!", "one"),
    l("Stopped! He stood tall on that chance!", "Stopped! {goalie} stood tall on that chance!", "one"),
    l("A huge save, right when they needed it!", "A huge save by {goalie}, right when {club} needed it!", "tight"),
    l("Point-blank, and he turns it away!", "{shooter}, point-blank, and {goalie} turns it away!", "close"),
    l("He had him beat, and the goalie got there!", "{shooter} had him beat, and {goalie} got there!"),
    l("Terrific save! He tracked that all the way!", "Terrific save! {goalie} tracked that all the way!"),
  ] },
  "save.rebound": { when: "A big save on a rebound", tone: "excited", lines: [
    l("The rebound, and another save! Incredible!", "The rebound, and another save by {goalie}! Incredible!", "again"),
    l("He stops the second chance too!", "{goalie} stops the second chance too!", "again"),
    l("Save, and a save on the rebound!", "Save, and a save on the rebound! {goalie} again!", "again"),
  ] },
  "save.rush": { when: "A big save off the rush", tone: "excited", lines: [
    l("In on goal, and he's stopped!", "{shooter} in on goal, and he's stopped!"),
    l("He read that rush all the way! Big save!", "{goalie} read that rush all the way! Big save!"),
  ] },
  "save.late": { when: "A big save in the last five minutes, or overtime, with a goal or less in it", tone: "excited", lines: [
    l("What a time to make a save like that!", "What a time for {goalie} to make a save like that!"),
    l("He's keeping them in this one! What a stop!", "{goalie} is keeping {club} in this one! What a stop!"),
    l("Late in a tight game, and he comes up huge!", "Late in a tight game, and {goalie} comes up huge!"),
  ] },
  penalty: { when: "A minor penalty", tone: "", lines: [
    l("Up goes the arm, and that's a penalty.", "Up goes the arm, and that's a penalty to {offender}."),
    l("And that's going to be a penalty.", "And that's going to be a penalty on {offender}."),
    l("The whistle goes, and he's off to the box.", "The whistle goes, and {offender} is off to the box."),
    l("Two minutes. They'll have to kill this one off.", "Two minutes for {offender}. A penalty to kill for {club}.", "minor", "short"),
    l("The referee saw that one. A power play is coming.", "The referee saw that one. A power play is coming for {opp}.", "short"),
    l("That will send them to the penalty kill.", "{offender} sends {club} to the penalty kill.", "short"),
  ] },
  "penalty.big": { when: "A major or a double minor", tone: "", lines: [
    l("That's a big one. They'll be short-handed for a while.", "That's a big one on {offender}. A long time short-handed for {club}."),
    l("The officials are not going to let that go. A long penalty kill ahead.", "The officials won't let that go. A long penalty kill ahead for {club}."),
  ] },
  fight: { when: "A fight", tone: "excited", lines: [
    l("The gloves are off! We've got a fight!", "The gloves are off! {offender} and {other} are going at it!"),
    l("They've dropped the gloves! Here we go!", "{offender} and {other} have dropped the gloves! Here we go!"),
  ] },
  ps: { when: "A penalty shot is awarded", tone: "excited", lines: [
    l("He's pointing to centre ice! It's a penalty shot!", "He's pointing to centre ice! It's a penalty shot for {opp}!"),
  ] },
  p1: { when: "The opening faceoff", tone: "", lines: [
    l("Welcome to tonight's game! The puck is down, and we're off.", "Welcome to tonight's game! {away} at {home}, and we're off."),
    l("And we are under way! Settle in, everybody.", "{away} at {home}, and we are under way! Settle in, everybody."),
    l("Good evening, hockey fans! It's time to play.", "Good evening, hockey fans! {away} at {home}. It's time to play."),
  ] },
  p2: { when: "The second period starts", tone: "", lines: [
    l("The second period is under way. Here we go again.", "The second period is under way. Here we go again."),
    l("Welcome back. The second period has begun.", "Welcome back. The second period has begun."),
  ] },
  p3: { when: "The third period starts", tone: "", lines: [
    l("The third period is under way. Twenty minutes to decide it.", "The third period is under way. Twenty minutes to decide it."),
    l("Here comes the third. This is where games are won.", "Here comes the third. This is where games are won."),
  ] },
  end1: { when: "The first period ends", tone: "", lines: [
    l("And that's the end of the first period.", "And that's the end of the first period. {standing}."),
    l("There's the horn. One period in the books.", "There's the horn. One period in the books. {standing}."),
  ] },
  end2: { when: "The second period ends", tone: "", lines: [
    l("That's the horn to end the second. One period to go.", "That's the horn to end the second. {standing}, one period to go."),
    l("Forty minutes gone. We head to the second intermission.", "Forty minutes gone. {standing} at the second intermission."),
  ] },
  "end3.tied": { when: "The third period ends with the score tied", tone: "excited", lines: [
    l("Sixty minutes were not enough! We're going to overtime!", "Sixty minutes were not enough! We're going to overtime!"),
    l("The horn sounds, and we're still tied! Overtime is next!", "The horn sounds, and we're still tied! Overtime is next!"),
  ] },
  ot: { when: "Overtime starts", tone: "", lines: [
    l("Overtime. The next goal wins it.", "Overtime. The next goal wins it."),
    l("Sudden death. One shot could end this.", "Sudden death. One shot could end this."),
  ] },
  so: { when: "The shootout is next", tone: "", lines: [
    l("Overtime settles nothing. We're going to a shootout!", "Overtime settles nothing. We're going to a shootout!"),
  ] },
  "so.win": { when: "The shootout is won", tone: "excited", lines: [
    l("That's the winner! They take it in the shootout!", "That's it! The shootout goes to {club}!"),
  ] },
  final: { when: "The final horn", tone: "", lines: [
    l("There's the final horn! This one is over.", "There's the final horn! {score}, a win for {club}."),
    l("And that's the game! What a night of hockey.", "And that's the game! {score} for {club}. What a night of hockey."),
    l("The horn sounds, and that is your final.", "The horn sounds, and that is your final: {score} for {club}."),
  ] },
  "final.close": { when: "The final horn, a one-goal lead held for the last two minutes or more", tone: "excited", lines: [
    l("They hang on! What a finish! They win by a single goal!", "What a finish! A one-goal win for {club}, {score}!"),
    l("There's the horn! They held on to win it!", "There's the horn! {score}, and it's enough for {club}!"),
  ] },
  cup: { when: "A championship is won", tone: "shouting", lines: [
    l("They've done it! They are the champions!", "They've done it! The championship belongs to {club}!"),
    l("It's over! They have won the Stanley Cup!", "It's over! The Stanley Cup goes to {club}!"),
    l("Lift it high! The Cup is theirs!", "Lift it high! The Cup is won by {club}!"),
    l("All that work, all those miles, and tonight they are champions!", "All that work, all those miles, and tonight the Cup goes to {club}!"),
  ] },
};

export const MOMENTS = Object.keys(SCRIPT) as Moment[];
export const lineId = (m: Moment, i: number) => `${m}-${i + 1}`;
