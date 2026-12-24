/**
 * The second commentator's script: a retired player, calmer than the one calling the play. Two kinds of line:
 *
 *  - REACTIONS: a word after a call (commentaryLines.ts), by the same moments;
 *  - CHATS: the two of them talking while play is stopped, about the game or, in a career, the league. Each has a
 *    subject, and is only brought up while that's true (commentary.ts, `subjects`; leagueTalk.ts).
 *
 * `say` names nobody, so one clip will do for any game; `cap` is the 2D rink's caption, with names. The words in braces
 * and how a line gets its id are as in commentaryLines.ts, with {passer}, who set the goal up, and {n}, a number that
 * goes with the subject. A chat is to be one clip with both voices in it. None of these is made by the first
 * commentator's `clips` command. The same rule: add at the end, and never reword what has a clip.
 */
import type { Line, Moment, Needs } from "./commentaryLines.ts";

const l = (say: string, cap: string, ...needs: Needs[]): Line => (needs.length ? { say, cap, needs } : { say, cap });
const same = (say: string, ...needs: Needs[]) => l(say, say, ...needs);

export const REACTIONS: Partial<Record<Moment, { lines: Line[] }>> = {
  goal: { lines: [
    l("He knew exactly where that was going.", "{scorer} knew exactly where that was going.", "clean"),
    l("The goalie would like that one back.", "{goalie} would like that one back.", "soft"),
    l("Not much a goalie can do about that one.", "Not much {goalie} can do about that one.", "prime"),
    l("Look at the pass, though. That's what makes the goal.", "Look at the pass from {passer}. That's what makes the goal.", "set"),
    l("He did that all on his own. Nobody helped him.", "{scorer} did that all on his own.", "solo"),
    l("That might be the one that breaks it open.", "That might be the one that breaks it open for {club}.", "far"),
  ] },
  "goal.open": { lines: [same("You play a different game with the lead. That first one matters.")] },
  "goal.tie": { lines: [same("Now we've got ourselves a hockey game.")] },
  "goal.lead": { lines: [l("And now the other bench has to chase it.", "And now it's up to {opp} to chase it.")] },
  "goal.late": { lines: [same("My heart can't take much more of this.")] },
  "goal.pp": { lines: [same("That's the price you pay for taking penalties.")] },
  "goal.sh": { lines: [same("You can't give that up with the extra man. That one stings.")] },
  "goal.empty": { lines: [same("And you can finally breathe on that bench.")] },
  "goal.rebound": { lines: [same("You have to clear that rebound. You just have to.")] },
  "goal.rush": { lines: [same("Speed. You can't teach it, and it's no fun to defend.")] },
  "goal.slap": { lines: [l("He got all of that. Goalies hear those coming.", "{scorer} got all of that. Goalies hear those coming.")] },
  "goal.tip": { lines: [l("Great hands. The goalie had it, until he didn't.", "Great hands. {goalie} had it, until he didn't.")] },
  "goal.ot": { lines: [same("What a way to end it. I need to sit down.")] },
  hat: { lines: [l("Some nights the net looks ten feet wide.", "Some nights the net looks ten feet wide. {scorer} is having one.")] },
  save: { lines: [
    l("The shooter did everything right there, except score.", "{shooter} did everything right there, except score."),
    l("Look how calm he is. He makes that look easy.", "Look how calm {goalie} is. He makes that look easy."),
    l("That's all compete. He never gave up on it.", "That's all compete. {goalie} never gave up on it."),
  ] },
  "save.rebound": { lines: [same("Good goalies make the first stop. That was the second.", "again")] },
  "save.late": { lines: [same("Remember that save. It could be the difference.")] },
  penalty: { lines: [
    l("He won't like it, but you'll get called for that.", "{offender} won't like it, but you'll get called for that."),
    same("You can't help the other team like that."),
    same("That's a big kill coming up.", "short", "tight"),
  ] },
  "penalty.big": { lines: [same("That's a long time to kill. Your goalie has to be your best man.")] },
  fight: { lines: [same("Well, that woke up the building.")] },
  final: { lines: [
    l("They were the better team tonight. Simple as that.", "The better team won tonight. Simple as that.", "better"),
    l("You have to like how they played this one.", "You have to like the way that went for {club}."),
  ] },
  "final.close": { lines: [same("They'll sleep well tonight. That was hard work.")] },
  "so.win": { lines: [same("It's a tough way to lose, but somebody has to.")] },
  cup: { lines: [same("You dream about this your whole life. Look at those faces.")] },
};

/** What the two of them can talk about: how this game's going, and (from `streak` on) the season it's part of. */
export type Subject =
  | "start" | "break1" | "break2" | "breakOt" | "scoreless" | "even" | "close" | "late" | "two" | "far" | "back" | "shots" | "goalie" | "quiet" | "goals" | "box" | "hits" | "pair"
  | "streak" | "skid" | "rivals" | "best" | "bottom" | "race" | "early" | "contenders" | "leader" | "playoffs" | "elimination" | "seven" | "level" | "cupFinal";
/** One turn of a chat: "call" is the one who calls the play, "talk" the retired player. */
export interface Turn { by: "call" | "talk"; say: string; cap: string }
const call = (say: string, cap = say): Turn => ({ by: "call", say, cap }), talk = (say: string, cap = say): Turn => ({ by: "talk", say, cap });

export const CHATS: Record<Subject, { when: string; league?: true; chats: Turn[][] }> = {
  start: { when: "Early in the first, no score yet", chats: [
    [call("What are you watching for tonight?"), talk("The five feet in front of each net. It's always decided there.")],
    [call("How much can you tell from the first few shifts?"), talk("More than you'd think. Watch who's winning the races to the puck.")],
  ] },
  break1: { when: "The first intermission", chats: [
    [call("One period down. What did you make of it?"), talk("Good pace. Now I want to see more traffic in front.")],
    [call("What's being said in those rooms right now?"), talk("Not much. Drink some water, fix one thing, go again.")],
  ] },
  break2: { when: "The second intermission", chats: [
    [call("Twenty minutes left. Who has more in the tank?"), talk("Whoever kept their shifts short. You'll see it soon.")],
    [call("What would you be telling them for the third?"), talk("Same as always. No hero plays, and finish your checks.")],
  ] },
  breakOt: { when: "Before overtime", chats: [
    [call("Overtime is next. How do you win it?"), talk("Hang on to the puck. Don't give it away for free.")],
  ] },
  scoreless: { when: "Still no score, twelve minutes in or later", chats: [
    [call("Still no score. What are you seeing?"), talk("Two goalies who are locked in. Somebody has to earn it.")],
  ] },
  even: { when: "Tied, with goals, from the second period on", chats: [
    [call("All even. Who does that favour?"), talk("Whoever gets the next one. It's that simple.")],
  ] },
  close: { when: "A one-goal game in the third", chats: [
    [call("One-goal game. What do you change?"), talk("Nothing. Keep it simple and get pucks deep.")],
  ] },
  late: { when: "A one-goal game with five minutes to three minutes left", chats: [
    [call("When do you pull the goalie?", "When do you pull the goalie, if you're {opp}?"), talk("Not yet. Give your five skaters a chance first.")],
  ] },
  two: { when: "A two-goal lead, from the second period on", chats: [
    [call("They call it the most dangerous lead in hockey.", "Up two. They call it the most dangerous lead in hockey."), talk("Only if you stop skating. Keep your foot down.")],
  ] },
  far: { when: "A lead of three or more, from the second period on", chats: [
    [call("This one's getting away. What do you say on that bench?", "It's getting away from {opp}. What do you say on that bench?"), talk("Win your next shift. Then win the one after that.")],
  ] },
  back: { when: "Level or ahead after being two or more down", chats: [
    [call("They were down in this one, and look at them now.", "It looked bad for {club} earlier. Look at it now."), talk("Nobody on that bench panicked. That's leadership.")],
  ] },
  shots: { when: "Twelve or more shots to the good, and not ahead", chats: [
    [call("All those shots, and no lead to show for it.", "All those shots for {club}, and no lead to show for it."), talk("That's the other goalie. He's stealing one right now.", "That's {goalie}. He's stealing one right now.")],
  ] },
  goalie: { when: "A goalie with 24 saves or more", chats: [
    [call("He's been busy in that net tonight.", "{goalie} has been busy tonight. That's {n} saves."), talk("Believe me, he loves it. Goalies hate a quiet night.")],
  ] },
  quiet: { when: "15 shots or fewer between them after a period", chats: [
    [call("Not many shots so far tonight."), talk("Nobody's giving up the middle. There's no room out there.")],
  ] },
  goals: { when: "Seven goals or more between them", chats: [
    [call("Goals everywhere tonight. Are you enjoying this?"), talk("I am. I promise you, the coaches are not.")],
  ] },
  box: { when: "Seven minor penalties or more", chats: [
    [call("It's been a parade to the penalty box."), talk("You can't find a rhythm like that. Stay out of there.")],
  ] },
  hits: { when: "Far more hits than usual", chats: [
    [call("There's some real weight behind these hits."), talk("They'll feel that in the morning. I still do.")],
  ] },
  pair: { when: "A player with two goals", chats: [
    [call("He's got two already. Does he get the third?", "Two goals already for {scorer}. Does he get the third?"), talk("If I'm on his line, he's getting every puck I touch.")],
  ] },

  streak: { when: "A club on a run of four wins or more", league: true, chats: [
    [call("They came in on a winning streak. What's working?", "That's {n} wins in a row coming in for {club}. What's working?"), talk("Everybody's pulling the same way. It's fun to be in that room.")],
  ] },
  skid: { when: "A club that's lost four in a row or more", league: true, chats: [
    [call("It's been a tough stretch for them lately.", "It's been {n} straight losses for {club}."), talk("You don't fix that in one night. You fix it one shift at a time.")],
  ] },
  rivals: { when: "A rivalry that's running hot", league: true, chats: [
    [call("These two teams do not like each other.", "There's no love lost between {club} and {opp}."), talk("Never have. You can feel it on every hit.")],
    [call("You played in games like this. What's it like?", "You played in rivalries like this one. What's it like?"), talk("You circle it on the calendar. Nobody needs a speech.")],
  ] },
  best: { when: "The club with the best record in the league, 20 games in or later", league: true, chats: [
    [call("The best record in the league. Do you see it?", "The best record in the league belongs to {club}. Do you see it?"), talk("I do. They make you earn every inch.")],
  ] },
  bottom: { when: "The club with the worst record in the league, 20 games in or later", league: true, chats: [
    [call("It's been a long year in the standings for them.", "It's been a long year in the standings for {club}."), talk("They're still working, though. That's how you turn it around.")],
  ] },
  race: { when: "A club within four points of the playoff line, 60 games in or later", league: true, chats: [
    [call("The playoff race is as tight as it gets.", "The playoff race is as tight as it gets for {club}."), talk("Players say they don't look at the standings. They look.")],
  ] },
  early: { when: "The first ten games of the season", league: true, chats: [
    [call("It's still early in the season."), talk("Points now count the same as points in the spring. Don't wait.")],
  ] },
  contenders: { when: "Two clubs in playoff spots, 30 games in or later", league: true, chats: [
    [call("Two good teams here. Could we see this in the playoffs?"), talk("I'd sign up for seven games of this right now.")],
  ] },
  leader: { when: "The league's leading scorer is playing, 15 games in or later", league: true, chats: [
    [call("The league's leading scorer is out there tonight.", "The league's leading scorer is here: {scorer}, with {n} points."), talk("Watch him without the puck. That's where he beats you.")],
  ] },
  playoffs: { when: "Any playoff game", league: true, chats: [
    [call("You can tell it's the playoffs."), talk("Everything's faster, and nobody gives you an inch.")],
  ] },
  elimination: { when: "A club that's out with a loss tonight (short of a game seven)", league: true, chats: [
    [call("Their season is on the line tonight.", "The season is on the line tonight for {club}."), talk("Then you leave it all out there. There's nothing to save it for.")],
  ] },
  seven: { when: "A game seven", league: true, chats: [
    [call("Game seven. Does it get any better?"), talk("It does not. You remember these for the rest of your life.")],
  ] },
  level: { when: "A series that's tied, two games in or later", league: true, chats: [
    [call("There's nothing between them in this series."), talk("And both rooms are sure they're winning it. I love it.")],
  ] },
  cupFinal: { when: "The Stanley Cup Final", league: true, chats: [
    [call("This is the one they all dream about."), talk("I'd give anything to lace them up for this.")],
  ] },
};

export const SUBJECTS = Object.keys(CHATS) as Subject[];
export const REACTED = Object.keys(REACTIONS) as Moment[];
export const reactId = (id: string) => `re.${id}`;
export const chatId = (s: Subject, i: number) => `chat.${s}-${i + 1}`;
