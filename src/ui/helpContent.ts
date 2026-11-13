/**
 * What every page is for, the first-week checklist, and a glossary of the
 * hockey business terms the game uses. Shown as page tips, on Home and on the
 * Help page.
 */
import type { View } from "./nav.ts";

export interface PageHelp { title: string; what: string; tips: string[] }

export const PAGE_HELP: Partial<Record<View, PageHelp>> = {
  home: { title: "Home", what: "Your club at a glance: the next game, cap space, the owner's trust, injuries, prospects, the latest messages and stories.", tips: ["The button at the top right plays the season forward: a day, to your next game, or further.", "Every tile opens the page behind it."] },
  team: { title: "Roster & lines", what: "Your players, your lines and how you play. The squad view shows each player's role, form and contract; the lines tab sets your forward lines, defence pairs, goalies, special teams and tactics.", tips: ["Players outside your top 23 play for your AHL affiliate; send players down or call them up here.", "Veterans have to clear waivers to go down.", "A player buried in a role below his talent gets unhappy: check the mood column."] },
  gameplan: { title: "Game plan", what: "A scouting report on your next opponent (or any club) and a plan just for them: a different style or forecheck, and line matching against their top line.", tips: ["An aggressive forecheck pays off against a defence that can't move the puck; a trap works against fast forwards.", "A system your players haven't run costs a little until they learn it."] },
  locker: { title: "Locker room", what: "How your room feels. Unhappy players get frustrated, then ask for a trade privately, then go public if you ignore them.", tips: ["Meet with a frustrated player: promise a bigger role, a trade or an extension, or tell him to earn it.", "Keep your promises. Breaking one costs you the whole room's trust."] },
  affiliate: { title: "AHL affiliate", what: "Your minor-league club, playing a real AHL season: roster with stats and form, standings, leaders and the Calder Cup.", tips: ["Call up a player who's tearing it up straight from his row.", "AHL production counts toward a young player's development."] },
  prospects: { title: "Prospects", what: "Players whose rights you hold who play elsewhere (junior, college, Europe), their seasons, and when you have to sign them.", tips: ["Watch the must-sign dates: unsigned rights lapse.", "One 19-year-old from major junior can play in the AHL each season."] },
  staff: { title: "Coaching staff", what: "Your head coach, assistants, development and goalie coaches, and your medical staff, hired from a market within the owner's staff budget.", tips: ["A head coach whose system matches your style lifts the team more.", "The trainer gets injured players back sooner; the strength coach means fewer injuries."] },
  medical: { title: "Medical room", what: "Your injured players with the trainer's estimates, and the calls you make: rush a player back, or put him on long-term injured reserve for cap relief.", tips: ["A player rushed back plays below his best and can aggravate the injury.", "LTIR needs him out at least 24 days and 10 games; to bring him back you have to fit him under the cap."] },
  training: { title: "Training", what: "Practice intensity and a development focus for each player, which shape how your players grow each summer.", tips: ["Hard practices help young players grow but wear veterans down and cause more injuries.", "The arc column is your staff's read on each player's career curve."] },
  owner: { title: "Owner", what: "What your owner expects this season, how you're doing against it, and his trust in you.", tips: ["Meet the goals and trust grows; miss them and you could be fired.", "The owner also sets your staff budget."] },
  career: { title: "Your career", what: "Your record as a GM across every club you've run, your reputation and your contract.", tips: ["A strong season brings interview requests from other clubs."] },
  inbox: { title: "Inbox", what: "Messages from your owner, other GMs, players' agents, your staff and the league.", tips: ["Most messages link straight to the page that deals with them.", "Trade offers expire: answer them on the Trades page."] },
  players: { title: "Player database", what: "Every player in the league and every free agent, searchable by position, club, age, ability and contract, with how much your scouts know about each.", tips: ["Ratings you haven't scouted are ranges. Send a scout for a full report.", "Shortlist players to keep an eye on."] },
  trades: { title: "Trades", what: "Build trades with any club, answer offers other GMs send you, put players on the trade block and claim players off waivers.", tips: ["The deal meter uses your scouts' estimates; the other GM decides on the true values.", "Other clubs call with their own plans: rebuilders shop veterans, clubs against the cap offer sweeteners."] },
  deadline: { title: "Deadline desk", what: "Trade deadline day, hour by hour: rumours in the weeks before, then the calls and deals on the day.", tips: ["Simming past deadline day plays it out for you."] },
  freeagency: { title: "Free agency", what: "The offseason market: re-sign your own players (qualify your restricted free agents or lose them), then bid for everyone else's.", tips: ["Free agents weigh more than money: contenders, role, the agent's style.", "When you're done, start the next season from here."] },
  draft: { title: "Draft & scouting", what: "Scout the coming draft class, then the lottery and the draft itself.", tips: ["Scouting narrows a prospect's ceiling from a guess to a read.", "The lottery decides the top picks among the 16 non-playoff clubs."] },
  press: { title: "Press room", what: "Reporters' questions after big moments, and the beat writers' headlines. Your answers move the room, the owner and the fans.", tips: ["Praise lifts players for a couple of weeks; calling them out fires up some and stings others."] },
  season: { title: "Standings", what: "The four divisions, the playoff race and the bracket, and awards night when the season ends.", tips: ["Longer sims pause at the trade deadline and the midseason break."] },
  review: { title: "Season review", what: "Your club's year in review when the season ends: the story of it, your leaders, honours, and the way through the offseason.", tips: ["The checklist at the bottom walks you through awards, the draft, re-signings and free agency."] },
  preview: { title: "Season preview", what: "The preseason magazine: Stanley Cup odds, award favourites, a write-up of every club, and how the picks are holding up.", tips: [] },
  schedule: { title: "Schedule", what: "Your games, results and box scores. Coach a game live from here.", tips: ["Coaching live, the game stops at each intermission for your adjustments."] },
  stats: { title: "League stats", what: "Leaders and every player's numbers, plus the advanced tab (each skater's 5-on-5 shot and expected-goal shares) and the clubs tab (every club's).", tips: ["Hover any column heading for what it measures.", "A club whose goal share runs far ahead of its expected-goal share is usually riding hot shooting or goaltending."] },
  rankings: { title: "Power rankings", what: "Where every club stands this week, and how it's moved.", tips: [] },
  news: { title: "Around the league", what: "Stories from every game and every club: streaks, milestones, injuries, trades, firings.", tips: [] },
  wjc: { title: "World Juniors", what: "The World Junior Championship each winter, with your prospects among the players.", tips: [] },
  break: { title: "Midseason break", what: "This season's February event: All-Star Weekend, the World Cup of Hockey or the Olympics.", tips: [] },
  hall: { title: "Hall of Fame", what: "Inductees, the ballot and every club's retired numbers.", tips: [] },
  history: { title: "Record book", what: "Every season played: champions, awards and records.", tips: [] },
  match: { title: "Exhibition game", what: "Pick any two clubs and watch them play on the rink. It doesn't count.", tips: [] },
  club: { title: "Club page", what: "Any club's roster, staff, rivals and history. Start a trade from here.", tips: [] },
};

/** The first week: things a new GM should do, ticked off as you do them. */
export interface OnboardStep { key: string; label: string; detail: string; view?: View }
export const FIRST_WEEK: OnboardStep[] = [
  { key: "visit:team", label: "Meet your roster", detail: "See who you have, their roles, contracts and moods, and how your lines are set.", view: "team" },
  { key: "visit:owner", label: "Read the owner's goals", detail: "What he expects this season, and what happens if you miss.", view: "owner" },
  { key: "visit:inbox", label: "Check your inbox", detail: "Your owner, agents and other GMs will be in touch here.", view: "inbox" },
  { key: "played", label: "Play your first game", detail: "Use the button at the top right: sim a day, or to your next game.", view: "schedule" },
  { key: "live", label: "Coach a game live", detail: "From the schedule: watch it on the rink and make the calls from the bench.", view: "schedule" },
  { key: "visit:trades", label: "Look at the trade market", detail: "Offers from other GMs land here, and you can call any club yourself.", view: "trades" },
];

export const GLOSSARY: [string, string][] = [
  ["Salary cap", "The most a club can spend on players' cap hits in a season ($104M in 2026-27). Every club has to be under it on opening night."],
  ["Cap hit", "A contract's average yearly value: what it counts against the cap."],
  ["Buried contract", "A player in the minors counts only for the part of his cap hit above $1.15M."],
  ["Waivers", "A veteran sent to the minors is put on waivers first: for a day, any club can claim him, contract and all."],
  ["LTIR", "Long-term injured reserve: a player out at least 24 days and 10 games. His cap hit is relieved (up to the previous season's average salary, or in full if he's out for the season)."],
  ["UFA / RFA", "When a contract ends, an unrestricted free agent can sign anywhere; a restricted one stays yours if you tender a qualifying offer."],
  ["Qualifying offer", "The minimum offer that keeps a restricted free agent's rights: 110%, 105% or 100% of his old cap hit."],
  ["Offer sheet", "Another club's contract offer to your restricted free agent. Match it, or take their draft picks as compensation."],
  ["Arbitration", "An eligible restricted free agent can file; an arbitrator then sets his salary from comparable contracts."],
  ["Entry-level contract", "A young player's first deal: capped salary, two or three years."],
  ["Trade deadline", "The last day for trades in the season (March 1 in 2026-27)."],
  ["No-trade / no-move clause", "A player with one can block a trade (or a move to the minors) to clubs not on his list."],
  ["50-contract limit", "No club can hold more than 50 contracts, signed juniors included."],
  ["Morale", "How happy a player is: his role, the team's results, his contract, the room. It changes how he plays and what he'll sign for."],
  ["Chemistry", "Two kinds. Team chemistry is the room: winning, a happy room and stable lines build it; reshuffling costs it. Line chemistry is each line and pair: how well the players fit (a centre, a playmaker and a finisher; a left and a right shot), time together, and how they've played together. A line that clicks plays above its parts."],
  ["System", "A style plus a forecheck. Players learn a system with games; a new one costs a little until they do."],
  ["Development arc", "A player's career curve: most are steady, some bloom late, peak early, age slowly or fade fast."],
  ["Corsi (CF%)", "Shot attempts (on goal, missed or blocked) for a club as a share of both clubs' at 5-on-5, with a player on the ice or for the whole club. Above 50% means you have the puck more."],
  ["Expected goals (xG)", "Each unblocked shot attempt weighed by how often a shot like it goes in: how far out it was taken, the angle, the kind of shot (a tip, a slap shot, a backhand) and the strength. A shot from in front goes in about 18% of the time, one from the point about 2%. xGF% is the share of expected goals at 5-on-5: the quality of the chances, not just the number."],
  ["Back-to-back", "Games on two nights running. On the second night every skater is a step slow (a little more after travelling between road games), so the tired club gets about 48% of the chances and wins about 45% of the time, as in the NHL. Most coaches start the backup that night; a goalie who starts both nights stops about .012 less of the shots. Each club gets 12 to 16 a season. Your goalie workload setting decides how your coach handles them, and you can pick the goalie yourself for your next game on the Game plan page."],
  ["Shooting style", "How a player shoots, from his ratings and handedness, shown on his card. Snipers shoot from the circles, one-timers from their off side (a right-handed shot from the left circle). Net-front players go to the crease for tips, rebounds and backhands. Danglers carry it into the slot. Defencemen are point cannons who wind up for slap shots, puck-movers who get quick wristers through, or ones who join the rush."],
  ["Goalie style", "How a goalie plays, from his ratings, shown on his card and in the scouting report: athletic (big saves in tight, can be caught from distance), positional (square to shooters, harder to beat from far out), butterfly (takes away the bottom of the net), quick hands (glove and blocker), calm controller (few rebounds), or a hybrid. Every shot on goal is aimed somewhere (high glove, high blocker, low glove, low blocker, five-hole) and the goalie's rating for that spot decides it; good shooters aim for a goalie's weak spot more often, the bigger it is. A glove save is caught; pads and the blocker kick out rebounds, more so with poor rebound control."],
  ["Rebound", "A second chance right after a save, from in tight with the goalie down or across. About 3% of shots, they go in about one time in five: roughly a tenth of all goals. The shot that made the rebound gets the first assist."],
  ["Rush chance", "A shot off the rush, after winning the puck in open play, before the defence is set. About a fifth of the attempts, and they go in more often than settled ones. Pinching, forechecking teams give up more of them; fast teams create more."],
  ["Shot map", "Where every attempt in a game came from, drawn on the rink: filled dots were saved, rings missed the net, crosses were blocked and the big dots went in. Box scores of your games have one, and player cards and club pages show attempts by zone (net front, slot, high slot, the circles, the point, the wall, behind the net), with each zone's share and goals over attempts. Green marks a zone that's going better than the league's by more than chance (scoring more often, or for shots against, giving up fewer goals), red worse."],
  ["PDO", "Shooting percentage plus save percentage at 5-on-5, on a 100 scale. Far above 100 is usually luck running hot; far below, cold. It tends to even out."],
  ["Goals saved above expected", "The expected goals of the shots a goalie faced, minus the goals he let in. Positive means he stopped more than an average goalie would have."],
];
