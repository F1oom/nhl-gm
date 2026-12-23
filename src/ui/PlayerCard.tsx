/**
 * Player profile: opens over any page when a player's name is clicked.
 * Ratings, contract, status (NHL / minors, injury, mood for your own players),
 * development outlook, trophies, and season-by-season career stats.
 */
import { signed } from "./format.ts";
import { usePlayerModal } from "./playerModal.ts";
import TeamLink from "./TeamLink.tsx";
import { useNav } from "./nav.ts";
import Modal from "./Modal.tsx";
import { useGm, usePlayerPool, FRESH_ARCS, ARC_BASE, type CareerRow, type AhlRow } from "./store.ts";
import { peekAhl } from "./ahlSession.ts";
import { estimateFromToday } from "./medicalOffice.ts";
import { allPlayers, playerById, teamByTri } from "./league.ts";
import { darkAccent } from "./teamColors.ts";
import TeamLogo from "./TeamLogo.tsx";
import { formatCap } from "../engine/contracts.ts";
import { valueOfPlayer } from "../engine/trades.ts";
import { arcOf, curveDelta, ARC_LABEL, ARC_NOTE, KIND_LABEL, GOOD_KINDS } from "../engine/arcs.ts";
import { splitRoster, aiAssignments } from "../engine/minors.ts";
import { skaterOffense, skaterDefense, goalieQuality } from "../engine/playerPower.ts";
import { wantsTrade } from "../engine/morale.ts";
import PlayerCareer, { DraftAndAwards } from "./PlayerCareer.tsx";
import { traitsOf, TRAIT_LABEL, TRAIT_TIP, TRAIT_TONE } from "../engine/personality.ts";
import { peekSeason, myTeamMorale } from "./season/seasonSession.ts";
import { currentDay } from "../engine/season/season.ts";
import UnderlyingNumbers from "./UnderlyingNumbers.tsx";
import DisciplineCard from "./DisciplineCard.tsx";
import ProspectReport from "./ProspectReport.tsx";
import { pipelinePlayer } from "./farmOffice.ts";
import { breakHonours } from "./breakOffice.ts";
import { wjcHonours } from "./prospectOffice.ts";
import { agentFor, STYLE_LABEL, STYLE_TIP } from "../engine/agents.ts";
import { knower, proRegionName, rangeText } from "./scoutingOffice.ts";
import { KNOWLEDGE_LABEL } from "../engine/proScouting.ts";
import type { LeaguePlayer } from "../engine/roster.ts";
import type { SkaterAttributes, GoalieAttributes } from "../engine/types.ts";

const SKATER_GROUPS: [string, [keyof SkaterAttributes, string][]][] = [
  ["Skating", [["speed", "Speed"], ["acceleration", "Acceleration"], ["agility", "Agility"]]],
  ["Offense", [["shooting", "Shooting"], ["finishing", "Finishing"], ["passing", "Passing"], ["puckHandling", "Puck handling"], ["offensiveIQ", "Offensive IQ"]]],
  ["Defense", [["defensiveIQ", "Defensive IQ"], ["checking", "Checking"], ["shotBlocking", "Shot blocking"], ["faceoffs", "Faceoffs"]]],
  ["Physical & mental", [["strength", "Strength"], ["stamina", "Stamina"], ["discipline", "Discipline"], ["hockeyIQ", "Hockey IQ"]]],
];
const POS_LABEL: Record<string, string> = { C: "Centre", LW: "Left wing", RW: "Right wing", D: "Defence", G: "Goalie" };
const GOALIE_ATTRS: [keyof GoalieAttributes, string][] = [
  ["reflexes", "Reflexes"], ["positioning", "Positioning"], ["glove", "Glove"], ["blocker", "Blocker"], ["lowShots", "Low shots"],
  ["reboundControl", "Rebound control"], ["puckHandling", "Puck handling"], ["composure", "Composure"], ["stamina", "Stamina"],
];

function Bar({ label, value }: { label: string; value: number }) {
  return (
    <div className="bar">
      <span className="muted">{label}</span>
      <span className="track"><span className="fill" style={{ width: `${value}%` }} /></span>
      <span className="num" style={{ textAlign: "right", fontWeight: 600 }}>{value}</span>
    </div>
  );
}

export default function PlayerCard() {
  const id = usePlayerModal((s) => s.id);
  const close = usePlayerModal((s) => s.close);
  const tradeWith = useNav((s) => s.tradeWith);
  const pool = usePlayerPool();
  const myTeam = useGm((s) => s.teamTri);
  const assignments = useGm((s) => s.assignments);
  const careers = useGm((s) => s.careers);
  const history = useGm((s) => s.history);
  const breaks = useGm((s) => s.breaks);
  const wjc = useGm((s) => s.wjc);
  const hold = useGm((s) => (id != null ? s.holdouts?.[id] : undefined));
  const demand = useGm((s) => (id != null ? s.demands?.[id] : undefined));
  const hall = useGm((s) => s.hall ?? []);
  const numbers = useGm((s) => s.numbers ?? []);
  const retired = useGm((s) => s.retired);
  const gmAll = useGm();
  const arcsRaw = useGm((s) => s.arcs);
  const ahlRaw = useGm((s) => (id != null ? s.ahlCareers?.[id] : undefined));

  if (id == null) return null;
  const everyone = allPlayers(pool);
  const p: LeaguePlayer | undefined = everyone.find((x) => x.id === id) ?? pool.prospects.find((x) => x.id === id) ?? pipelinePlayer(gmAll, id) ?? playerById(id);
  if (!p) return null;
  const isRetired = retired.includes(id);
  const team = isRetired ? null : p.team && p.team !== "FA" ? p.team : null;
  const age = p.age ?? 27;
  const pot = p.potential ?? p.overall;
  // what your club knows about him (everything, if he's yours or you've scouted him)
  const seen = knower(gmAll, everyone)(p);
  const full = seen.known.level >= 3;
  const watched = (gmAll.scoutDesk?.watch ?? []).includes(p.id);
  const listed = (gmAll.proScout?.shortlist ?? []).includes(p.id);

  // status
  const season = peekSeason();
  const inj = season && season.phase !== "complete" ? season.injuries[id] : undefined;
  const injured = inj && inj.returnDay > currentDay(season!) ? inj : undefined;
  const mine = !!myTeam && team === myTeam;
  const inMinors = mine
    ? splitRoster(everyone.filter((x) => x.team === myTeam), assignments).minors.some((x) => x.id === id)
    : !!team && (() => { const r = everyone.filter((x) => x.team === team); return splitRoster(r, aiAssignments(r)).minors.some((x) => x.id === id); })();
  const mood = mine ? myTeamMorale(season)?.get(id) : undefined;

  // development outlook
  const arc = arcOf(id);
  const d = curveDelta(p.overall, age, pot, p.pos, arc);
  const outlook = d > 0 ? `Still improving: about +${d} next summer (ceiling ${pot})`
    : d === 0 ? (age <= 27 && pot <= p.overall ? "At his ceiling" : "In his prime: holding steady") : `Past his peak: about ${signed(d)} a year from here`;
  const arcState = arcsRaw ?? FRESH_ARCS;
  const seasonYear = gmAll.seasonYear;
  const ratingHistory = (arcState.history[id] ?? []).map((v, i) => ({ year: ARC_BASE + i, v })).filter((x) => x.v != null && x.year < seasonYear);
  if (!isRetired) ratingHistory.push({ year: seasonYear, v: p.overall });
  const turns = arcState.log.filter((e) => e.id === id);
  // AHL seasons, plus this one while it's being played
  const liveAhl = peekAhl();
  const al = liveAhl && !liveAhl.closed ? liveAhl.stats[id] : undefined;
  const ahlCareerRows: (AhlRow & { live?: boolean })[] = [...(ahlRaw ?? []), ...(al ? [Object.assign([liveAhl!.year, al.club, al.gp, al.g, al.a, al.pm, al.pim, al.w, al.l, al.otl, al.sv, al.sa, al.so] as AhlRow, { live: true })] : [])];

  // trophies
  const trophies = history.flatMap((h) => Object.values(h.awards).filter((a): a is { trophy: string; playerId: number } & Record<string, unknown> =>
    !!a && typeof a === "object" && (a as { playerId?: number }).playerId === id).map((a) => `${a.trophy} ${h.year}–${String((h.year + 1) % 100).padStart(2, "0")}`)
    .concat(h.awards.allStars?.first.some((x) => x.playerId === id) ? [`First-team All-Star ${h.year}–${String((h.year + 1) % 100).padStart(2, "0")}`]
      : h.awards.allStars?.second.some((x) => x.playerId === id) ? [`Second-team All-Star ${h.year}–${String((h.year + 1) % 100).padStart(2, "0")}`] : [])
    .concat(h.awards.allStars?.rookies.some((x) => x.playerId === id) ? [`All-Rookie ${h.year}–${String((h.year + 1) % 100).padStart(2, "0")}`] : []))
    .concat(breakHonours(breaks, id))
    .concat(wjcHonours(wjc, id))
    .concat(hall.filter((h) => h.id === id).map((h) => `Hockey Hall of Fame, class of ${h.year}${h.firstBallot ? " (first ballot)" : ""}`))
    .concat(numbers.filter((n) => n.playerId === id).map((n) => `#${n.number} retired by the ${teamByTri(n.tri)?.name ?? n.tri}`));

  // career: completed seasons + the one in progress
  const rows: (CareerRow & { live?: boolean })[] = [...(careers[id] ?? [])].sort((a, b) => a[0] - b[0]);
  const live = season?.playerStats[id];
  if (live && live.gp > 0 && !rows.some((r) => r[0] === season!.year)) {
    const r = [season!.year, live.team, live.gp, live.g, live.a, live.pm, live.pim, live.sh, live.gWins, live.gLosses, live.gOtl, live.saves, live.shotsAgainst, live.shutouts] as CareerRow & { live?: boolean };
    r.live = true;
    rows.push(r);
  }
  const isG = p.pos === "G";
  const space = p.name.indexOf(" "); // "James van Riemsdyk": the first name, then everything after it
  const first = space > 0 ? p.name.slice(0, space) : "", last = space > 0 ? p.name.slice(space + 1) : p.name;
  const sk = p.skater, gk = p.goalie;
  const c = p.contract;

  return (
    <Modal open onClose={close} title={`${p.name}, player profile`}>
        {/* the front of a hockey card: the club's crest and colour, the sweater number set huge, the name */}
        <header className="hcard" style={{ "--club": team ? darkAccent(team) : "var(--tv-ink-4)" } as React.CSSProperties}>
          {p.jersey != null && !isRetired && <span className="hcard-no" aria-hidden>{p.jersey}</span>}
          {team && <TeamLogo tri={team} size={46} />}
          <h2 className={p.jersey != null && !isRetired ? "beside" : undefined}><span className="hcard-first">{first}</span> <span className="hcard-last">{last}</span>{p.jersey != null && !isRetired && <span className="sr-only">, number {p.jersey}</span>}</h2>
          <p className="hcard-facts">
            {POS_LABEL[p.pos] ?? p.pos}, {age}{p.shoots === "L" || p.shoots === "R" ? `, ${p.pos === "G" ? "catches" : "shoots"} ${p.shoots === "L" ? "left" : "right"}` : ""}, <b>{seen.known.ovrExact ? p.overall : rangeText(seen.report.ovrLo, seen.report.ovrHi)} overall</b>
            {full ? (pot > p.overall && !isRetired ? `, ${pot} potential` : "") : `, ${rangeText(seen.report.potLo, seen.report.potHi)} potential by your scouts’ estimate`}.{" "}
            {isRetired ? "Retired." : team ? <><span onClickCapture={close}><TeamLink tri={team} label={teamByTri(team)?.name} bare /></span>{inMinors ? ", in the minors" : ""}.</> : "Free agent."}
          </p>
          <DraftAndAwards id={id} />
        </header>
        <div className="hcard-row">
          {!mine && !isRetired && <>
            {myTeam && team && everyone.some((x) => x.id === id) && <button className="btn btn-sm btn-primary" disabled={gmAll.tradeDeadline.passed} title={gmAll.tradeDeadline.passed ? "The trade deadline has passed" : undefined} onClick={() => { close(); tradeWith(team, id); }}>Trade for him</button>}
            <button className="btn btn-sm" aria-pressed={listed} onClick={() => gmAll.toggleShortlist(p.id)}>{listed ? "★ Shortlisted" : "☆ Shortlist"}</button>
            {!full && <button className="btn btn-sm" aria-pressed={watched} onClick={() => gmAll.toggleWatch(p.id)} title="Your pro scouts watch the players on your scouting list first whenever they’re in his region">{watched ? "✓ On scouting list" : "+ Scouting list"}</button>}
          </>}
          <button className="btn btn-quiet" onClick={close} aria-label="Close profile" style={{ marginLeft: "auto" }}>Close</button>
        </div>

        <div className="dialog-body">
          {hold && <div className="callout bad"><span><strong>{hold.kind === "suspended" ? "Suspended without pay" : hold.kind === "refuses" ? "Refusing to play" : hold.kind === "rfa" ? "Unsigned: holding out" : "Out for the season"}</strong>{hold.kind === "refuses" || hold.kind === "suspended" ? `: he wants a trade${hold.approved.length < 31 ? ` to ${hold.approved.join(", ")}` : ""}.` : hold.kind === "rfa" ? ": he must sign by December 1 to play this season." : ": he missed the December 1 deadline."}</span></div>}
          {demand && <div className="callout warn"><span><strong>Won’t re-sign:</strong> he’s told his club he’ll test free agency.</span></div>}
          {injured && <div className="callout bad"><span><strong>Injured:</strong> {injured.type} ({injured.severity}). Out: {estimateFromToday(injured, currentDay(season!)).toLowerCase()}{gmAll.ltir?.[id] ? ", on LTIR" : ""}.</span></div>}
          <div className="hcard-ratings">
            {!full && <p className="small muted" style={{ marginBottom: "var(--sp-3)" }}>{KNOWLEDGE_LABEL[seen.known.level]}: you don’t have a full scouting report on him, so his detailed ratings and true ceiling are unknown.{watched ? ` He’s on your scouting list: your pro scouts watch him first whenever they’re in ${proRegionName(gmAll, p)}.` : ` Put him on your scouting list, and send a pro scout to ${proRegionName(gmAll, p)}, to find out.`}</p>}
            {full && sk && SKATER_GROUPS.map(([g, attrs]) => (
              <div key={g} style={{ marginBottom: "var(--sp-3)" }}>
                <h3 style={{ fontSize: "var(--fs-sm)", color: "var(--ink-2)", marginBottom: 4 }}>{g}</h3>
                {attrs.map(([k, label]) => <Bar key={k} label={label} value={sk[k]} />)}
              </div>
            ))}
            {full && gk && (
              <div>
                <h3 style={{ fontSize: "var(--fs-sm)", color: "var(--ink-2)", marginBottom: 4 }}>Goaltending</h3>
                {GOALIE_ATTRS.map(([k, label]) => <Bar key={k} label={label} value={gk[k]} />)}
              </div>
            )}
            {full && <p className="small muted" style={{ marginTop: "var(--sp-2)" }}>
              {sk && <>The sim rates him {Math.round(skaterOffense(sk))} on offense and {Math.round(skaterDefense(sk))} on defense.</>}
              {gk && <>The sim rates his goaltending {Math.round(goalieQuality(gk))}.</>}
            </p>}
          </div>
          <PlayerCareer id={id} isG={isG} league={rows} ahl={ahlCareerRows} />
          <div className="cols cols-2 hcard-rest">
            <div className="stack">
              <section className="sheet sheet-pad">
                <h3 style={{ marginBottom: "var(--sp-2)" }}>Contract</h3>
                {(() => { const ag = agentFor(p.id, p.overall); return <p className="small muted" style={{ margin: "0 0 var(--sp-2)" }} title={STYLE_TIP[ag.style]}>Agent: {ag.name}, {ag.agency} ({STYLE_LABEL[ag.style].toLowerCase()})</p>; })()}
                {c && c.yearsRemaining > 0 ? (
                  <dl className="kv" style={{ margin: 0 }}>
                    <dt>Cap hit</dt><dd className="strong">{formatCap(c.capHit)}</dd>
                    <dt>Years left</dt><dd>{c.yearsRemaining}</dd>{/* (no "of N": real deals come with only the years left, not their original length) */}
                    {c.extension ? <>{/* a signed extension takes over when this deal ends (beta review B-61) */}
                      <dt>Then</dt><dd>Extension signed: {formatCap(c.extension.capHit)} for {c.extension.years} year{c.extension.years === 1 ? "" : "s"}{c.extension.clause !== "none" ? `, with a ${c.extension.clause === "NMC" ? "no-movement" : "no-trade"} clause` : ""}</dd>
                      <dt>When it ends</dt><dd>{c.extension.expiryStatus === "UFA" ? "Unrestricted free agent" : "Restricted free agent"}, in {c.yearsRemaining + c.extension.years} years</dd>
                    </> : <><dt>When it ends</dt><dd>{c.expiryStatus === "UFA" ? "Unrestricted free agent" : "Restricted free agent"}</dd></>}
                    {c.clause !== "none" && <><dt>Clause</dt><dd>{c.clause === "NMC" ? "No-movement" : "No-trade"}</dd></>}
                    {c.entryLevel && <><dt>Type</dt><dd>Entry-level</dd></>}
                    {!isRetired && <><dt>Trade value</dt><dd>{full ? valueOfPlayer(p).toFixed(0) : <span className="faint" title="Scout him for a value">unknown</span>}</dd></>}
                  </dl>
                ) : <p className="muted">{isRetired ? "Retired." : "Not under contract."}</p>}
              </section>
              {mood && !(hold && (hold.kind === "refuses" || hold.kind === "suspended")) && ( /* a standoff says it all: "content" beside it wouldn't */
                <div className={`callout ${mood.score >= 70 ? "good" : mood.score < 32 ? "bad" : mood.score < 50 ? "warn" : ""}`}>
                  <div>
                    <strong>{mood.mood}</strong> <span className="muted">(morale {mood.score}){wantsTrade(mood.score) ? ", has asked to be traded" : ""}</span>
                    <div className="small muted" style={{ marginTop: 2 }}>{mood.factors.length ? mood.factors.map((f) => `${signed(f.delta)} ${f.label}`).join("; ") : "No complaints."}</div>
                  </div>
                </div>
              )}
              {traitsOf(p).length > 0 && (
                <section className="sheet sheet-pad">
                  <h3 style={{ marginBottom: "var(--sp-2)" }}>Personality</h3>
                  {traitsOf(p).map((t) => (
                    <div key={t} className="small" style={{ marginBottom: 4 }}>
                      <span className={`badge ${TRAIT_TONE[t]}`}>{TRAIT_LABEL[t]}</span> <span className="muted">{TRAIT_TIP[t]}</span>
                    </div>
                  ))}
                </section>
              )}
              {trophies.length > 0 && (
                <section className="sheet sheet-pad">
                  <h3 style={{ marginBottom: "var(--sp-2)" }}>Trophies</h3>
                  {trophies.map((t) => <div key={t}>{t}</div>)}
                </section>
              )}
            </div>
            <div className="stack">
              <section className="sheet sheet-pad">
                <h3 style={{ marginBottom: "var(--sp-2)" }}>Outlook</h3>
                <p>{full ? outlook : (p.age ?? 27) <= 23 ? "Young and still developing, but how far he’ll go is a guess until your scouts see him" : "Your scouts haven’t seen enough of him to say"}.</p>
                {full && !isRetired && <p className="small" style={{ marginTop: 6 }}><strong>{ARC_LABEL[arc]}.</strong> <span className="muted">{ARC_NOTE[arc]}</span></p>}
                {ratingHistory.length > 1 && <RatingHistory points={ratingHistory} />}
                {turns.length > 0 && (
                  <ul className="dev-turns">{turns.map((e, i) => (
                    <li key={i}><span className={GOOD_KINDS.includes(e.kind) ? "good-t" : "warn-t"}>{KIND_LABEL[e.kind]}</span> <span className="faint small">{e.when === "Offseason" ? `summer ${e.year}` : `${e.year}–${String((e.year + 1) % 100).padStart(2, "0")}`}</span> <span className="small">{signed(e.d)}{e.pot ? `, ceiling ${signed(e.pot)}` : ""}</span></li>
                  ))}</ul>
                )}
                {mine && inMinors && age <= 21 && pot > p.overall && <p className="small good-t" style={{ marginTop: 4 }}>Big minutes in the minors add +1 this year.</p>}
              </section>
              {mine && <ProspectReport id={id} />}
              <UnderlyingNumbers id={id} season={season} player={full || mine ? p : undefined} />
              {p.skater && !isRetired && <DisciplineCard id={id} pos={p.pos} skater={p.skater} season={season} salary={c?.capHit} />}
            </div>
          </div>
        </div>
    </Modal>
  );
}

/** Overall by season: a small line, with the numbers. */
function RatingHistory({ points }: { points: { year: number; v: number }[] }) {
  const W = 220, H = 44, pad = 6;
  const lo = Math.min(...points.map((p) => p.v)) - 2, hi = Math.max(...points.map((p) => p.v)) + 2;
  const x = (i: number) => pad + (i * (W - pad * 2)) / Math.max(1, points.length - 1);
  const y = (v: number) => H - pad - ((v - lo) / Math.max(1, hi - lo)) * (H - pad * 2);
  return (
    <figure className="dev-history" aria-label={`Overall by season: ${points.map((p) => `${p.year} ${p.v}`).join(", ")}`}>
      <svg viewBox={`0 0 ${W} ${H}`} width={W} height={H} role="img">
        <polyline points={points.map((p, i) => `${x(i)},${y(p.v)}`).join(" ")} fill="none" stroke="var(--accent)" strokeWidth="2" />
        {points.map((p, i) => <circle key={p.year} cx={x(i)} cy={y(p.v)} r="2.5" fill="var(--accent)" />)}
      </svg>
      <figcaption className="small faint">{points.map((p) => `${String(p.year).slice(2)}: ${p.v}`).join("  ")}</figcaption>
    </figure>
  );
}
