/**
 * A player's underlying numbers this season, for his card: 5-on-5 shot and
 * expected-goal shares (and against his club without him), his own expected
 * goals, or for a goalie, goals saved above expected, each with where it ranks
 * among the league's regulars at his position.
 */
import type { Season } from "../engine/season/season.ts";
import type { SeasonPlayerStat } from "../engine/season/types.ts";
import { cfPct, xgfPct, gfPct, rel, goalsAboveExpected, gsax, percentile, toiPerGame, ADV_MIN_TOI } from "../engine/advstats.ts";
import { ZoneMap, NetMap, sumZones } from "./ShotMap.tsx";
import { goalieStyle } from "../engine/sim/net.ts";
import { goalieQuality } from "../engine/playerPower.ts";
import type { GoalieAttributes } from "../engine/types.ts";
import { SHOT_ZONES, ZONE_LABEL, SHOT_TYPES, SHOT_TYPE_LABEL, shooterStyle, styleName, type StyleInput } from "../engine/sim/shotLoc.ts";
import type { SkaterAttributes } from "../engine/types.ts";

/** What the card knows about the player, to describe how he shoots. */
interface ShooterInfo { pos: string; shoots?: "L" | "R"; skater?: SkaterAttributes | null; goalie?: GoalieAttributes | null }
function styleInput(p: ShooterInfo): StyleInput | null {
  const s = p.skater;
  return s ? { pos: p.pos, shoots: p.shoots, shooting: s.shooting, finishing: s.finishing, passing: s.passing, puckHandling: s.puckHandling, skating: (s.speed + s.acceleration + s.agility) / 3, strength: s.strength, checking: s.checking } : null;
}
import { accentOnDark } from "./teamColors.ts";

const pct = (v: number) => (Number.isFinite(v) ? `${v.toFixed(1)}%` : "—");
const signed = (v: number) => (Number.isFinite(v) ? `${v > 0 ? "+" : v < 0 ? "−" : ""}${Math.abs(v).toFixed(1)}` : "—");
const ord = (n: number) => `${n}${n % 100 >= 11 && n % 100 <= 13 ? "th" : n % 10 === 1 ? "st" : n % 10 === 2 ? "nd" : n % 10 === 3 ? "rd" : "th"}`;
const tone = (p: number) => (!Number.isFinite(p) ? "" : p >= 75 ? "good-t" : p < 25 ? "bad-t" : "");

export default function UnderlyingNumbers({ id, season, player }: { id: number; season: Season | null; player?: ShooterInfo }) {
  const s = season?.playerStats[id];
  if (!season || !s || s.gp === 0) return null;

  if (s.pos === "G") {
    const v = gsax(s);
    if (!Number.isFinite(v) || s.shotsAgainst < 100) return null;
    const goalies = Object.values(season.playerStats).filter((g) => g.pos === "G" && g.shotsAgainst >= 300 && Number.isFinite(gsax(g)));
    const rank = goalies.filter((g) => gsax(g) > v).length + 1;
    return (
      <section className="sheet sheet-pad">
        <h3 style={{ marginBottom: "var(--sp-2)" }}>Underlying numbers</h3>
        <dl className="kv" style={{ margin: 0 }}>
          <dt title="Goals saved above expected: the expected goals of the shots he faced, minus the goals he let in">Goals saved above expected</dt>
          <dd className={v >= 3 ? "good-t" : v <= -3 ? "bad-t" : ""}><strong>{signed(v)}</strong>{s.shotsAgainst >= 300 && <span className="faint small"> {ord(rank)} of {goalies.length}</span>}</dd>
          <dt>Expected goals against</dt><dd>{s.xga!.toFixed(1)} <span className="faint small">(allowed {s.ga})</span></dd>
        </dl>
        <GoalieNet s={s} season={season} player={player} />
      </section>
    );
  }

  const a = s.adv;
  if (!a || a.toi < 30 * 60) return null;
  const all = Object.values(season.playerStats);
  const team = season.teamAdv?.[s.team];
  const group = s.pos === "D" ? "defencemen" : "forwards";
  const enough = a.toi >= ADV_MIN_TOI;
  const row = (label: string, title: string, value: string, metric: (x: SeasonPlayerStat) => number) => {
    const p = enough ? percentile(all, s, metric) : NaN;
    return <><dt title={title}>{label}</dt><dd><strong className={tone(p)}>{value}</strong>{Number.isFinite(p) && <span className="faint small"> {ord(p)} percentile</span>}</dd></>;
  };
  return (
    <section className="sheet sheet-pad">
      <h3 style={{ marginBottom: 2 }}>Underlying numbers</h3>
      <p className="small muted" style={{ margin: "0 0 var(--sp-2)" }}>At 5-on-5, {toiPerGame(s).toFixed(1)} minutes a game; percentiles among the league's {group}{enough ? "" : " once he's played 100 minutes"}.</p>
      <dl className="kv" style={{ margin: 0 }}>
        {row("Shot share (CF%)", "Shot attempts for his club as a share of both clubs' while he's on the ice", pct(cfPct(a)), (x) => (x.adv ? cfPct(x.adv) : NaN))}
        {row("Expected-goal share", "The same, with each attempt weighted by how often a chance like it goes in", pct(xgfPct(a)), (x) => (x.adv ? xgfPct(x.adv) : NaN))}
        {team && row("Versus club without him", "His expected-goal share minus his club's when he's on the bench", signed(rel(xgfPct, team, a)), (x) => (x.adv ? rel(xgfPct, season.teamAdv?.[x.team], x.adv) : NaN))}
        <dt title="Goals for his club as a share of both clubs' while he's on the ice">Goal share</dt><dd>{pct(gfPct(a))} <span className="faint small">({a.gf}–{a.ga})</span></dd>
        {row("Goals vs. expected", "Goals scored minus the expected goals of his own shots, every strength (empty-net goals left out)", `${a.ig ?? s.g} on ${a.ixg.toFixed(1)} xG (${signed(goalsAboveExpected(s))})`, goalsAboveExpected)}
      </dl>
      <ShotSpots s={s} all={all} player={player} />
    </section>
  );
}

/** Where he shoots from: his unblocked attempts by zone, every strength, with how often they go in against the league. */
function ShotSpots({ s, all, player }: { s: SeasonPlayerStat; all: SeasonPlayerStat[]; player?: ShooterInfo }) {
  const z = s.adv?.z;
  const n = z ? z.slice(0, 8).reduce((t, v) => t + v, 0) : 0;
  const inp = player ? styleInput(player) : null;
  const style = inp ? styleName(shooterStyle(inp), inp) : null;
  if (!z || n < 10) return style ? <StyleLine style={style} /> : null;
  const types = s.adv?.t;
  const tn = types ? types.reduce((a, b) => a + b, 0) : 0;
  const mix = types && tn >= 10 ? SHOT_TYPES.map((t, i) => ({ t, k: types[i] ?? 0 })).filter((x) => x.k / tn >= 0.04).sort((a, b) => b.k - a.k) : [];
  const dman = s.pos === "D";
  const league = sumZones(all.filter((x) => x.pos !== "G" && (x.pos === "D") === dman).map((x) => x.adv?.z)); // against his own position
  const top = SHOT_ZONES.map((zone, i) => ({ zone, i })).sort((a, b) => z[b.i] - z[a.i])[0];
  const inside = (100 * (z[0] + z[1])) / n;
  const lgN = league.slice(0, 8).reduce((t, v) => t + v, 0), lgInside = lgN ? (100 * (league[0] + league[1])) / lgN : 0;
  return (
    <div style={{ marginTop: "var(--sp-3)" }}>
      {style && <StyleLine style={style} />}
      <h4 className="small strong" style={{ margin: "0 0 2px" }}>Where he shoots from</h4>
      <p className="small muted" style={{ margin: "0 0 var(--sp-2)" }}>
        {n} unblocked attempts, most from {ZONE_LABEL[top.zone]}; {inside.toFixed(0)}% from the slot or in front (the league's {dman ? "defencemen" : "forwards"} {lgInside.toFixed(0)}%). Each zone shows its share, then goals over attempts; green or red where he scores more or less often than the league's {dman ? "defencemen" : "forwards"} by more than chance.
      </p>
      <ZoneMap z={z} league={league} color={accentOnDark(s.team).accent} label={`${s.name}: attempts by zone`} id={`pz-${s.id}`} />
      {mix.length > 0 && (
        <p className="small" style={{ margin: "var(--sp-2) 0 0" }}>
          <span className="muted">Shot mix: </span>
          {mix.map((x) => `${SHOT_TYPE_LABEL[x.t].replace(/^\w/, (c) => c.toUpperCase())} ${Math.round((100 * x.k) / tn)}%`).join(", ")}
        </p>
      )}
    </div>
  );
}

/** The kind of shooter he is, from his ratings and handedness. */
function StyleLine({ style }: { style: { name: string; blurb: string } }) {
  return (
    <p className="small" style={{ margin: "var(--sp-3) 0 var(--sp-2)" }}>
      <strong>{style.name}.</strong> <span className="muted">{style.blurb}</span>
    </p>
  );
}

/** A goalie's style (from his ratings) and where he's been beaten this season. */
function GoalieNet({ s, season, player }: { s: SeasonPlayerStat; season: Season; player?: ShooterInfo }) {
  const g = player?.goalie;
  const style = g ? goalieStyle({ q: goalieQuality(g), ...g }) : null;
  const league = sumZones(Object.values(season.playerStats).filter((x) => x.pos === "G").map((x) => x.net)).slice(0, 10);
  const shots = s.net ? s.net.slice(0, 5).reduce((a, b) => a + b, 0) : 0;
  if (!style && shots < 30) return null;
  return (
    <div style={{ marginTop: "var(--sp-3)" }}>
      {style && <StyleLine style={style} />}
      {s.net && shots >= 30 && (
        <>
          <h4 className="small strong" style={{ margin: "0 0 2px" }}>Where he's beaten</h4>
          <p className="small muted" style={{ margin: "0 0 var(--sp-2)" }}>His save percentage on shots to each part of the net, from the shooter's view; green or red where it's better or worse than the league's by more than chance.</p>
          <NetMap net={s.net} league={league} catches={player?.shoots} label={`${s.name}: saves by spot on the net`} />
        </>
      )}
    </div>
  );
}
