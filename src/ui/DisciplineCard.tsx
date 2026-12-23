/**
 * A skater's discipline, for his card: what he's known for (from his real
 * penalty minutes and his ratings), his penalty minutes, the penalties he's
 * drawn and his fights this season, and any ruling from the Department of
 * Player Safety.
 */
import { count } from "../engine/words.ts";
import type { Season } from "../engine/season/season.ts";
import type { SkaterAttributes } from "../engine/types.ts";
import { fmtDay } from "../engine/season/calendar.ts";
import { seasonLabel } from "./kit.tsx";
import { disciplineOf, disciplineLabel, pimPerGame } from "../engine/sim/discipline.ts";
import { forfeited, FINE } from "../engine/season/safety.ts";
import { physicalOf, physicalLabel } from "../engine/sim/physical.ts";

const money = (d: number) => `$${Math.round(d).toLocaleString("en-US")}`;

export default function DisciplineCard({ id, pos, skater, season, salary }: { id: number; pos: string; skater: SkaterAttributes; season: Season | null; salary?: number }) {
  const input = { id, pos, skater };
  const label = disciplineLabel(disciplineOf(input));
  const phys = physicalOf(input), body = physicalLabel(input, phys);
  const s = season?.playerStats[id];
  const rulings = (season?.suspensions ?? []).filter((x) => x.playerId === id);
  const out = rulings.find((x) => x.left > 0);
  if (!label && !body && !s?.gp && !rulings.length) return null;
  return (
    <section className="sheet sheet-pad">
      <h3 style={{ marginBottom: "var(--sp-2)" }}>Physical play and discipline</h3>
      {out && <div className="callout bad" style={{ marginBottom: "var(--sp-2)" }}><strong>Suspended</strong> <span className="muted">for {out.left} more game{out.left === 1 ? "" : "s"} ({out.infraction.toLowerCase()})</span></div>}
      {label ? <p className="small" style={{ margin: "0 0 var(--sp-2)" }}><strong>{label.name}.</strong> <span className="muted">{label.blurb}</span></p>
        : <p className="small muted" style={{ margin: "0 0 var(--sp-2)" }}>Takes about {pimPerGame(input).toFixed(1)} penalty minutes a game, near the league’s usual.</p>}
      {body && <p className="small" style={{ margin: "0 0 var(--sp-2)" }}><strong>{body.name}.</strong> <span className="muted">{body.blurb}</span></p>}
      <p className="small muted" style={{ margin: "0 0 var(--sp-2)" }}>About {phys.hits60.toFixed(1)} hits and {phys.blocks60.toFixed(1)} blocked shots per 60 minutes.</p>
      {s && s.gp > 0 && (
        <dl className="kv" style={{ margin: 0 }}>
          <dt title="Penalty minutes (a major and a game misconduct is 15)">Penalty minutes</dt><dd><strong>{s.pim}</strong> <span className="faint small">in {count(s.gp, "game")}</span></dd>
          <dt title="Penalties he drew: fouled by an opponent who went to the box">Penalties drawn</dt><dd>{s.pd ?? 0}</dd>
          {(s.fights ?? 0) > 0 && <><dt>Fights</dt><dd>{s.fights}</dd></>}
          <dt>Hits</dt><dd>{s.hits ?? 0}</dd>
          <dt>Blocked shots</dt><dd>{s.blocks ?? 0}</dd>
        </dl>
      )}
      {rulings.length > 0 && (
        <ul className="small" style={{ margin: "var(--sp-2) 0 0", paddingLeft: "1.1em" }}>
          {rulings.map((r, i) => (
            <li key={i}>
              {r.year != null && season && r.year !== season.year ? `${fmtDay(r.year, r.day)}, ${seasonLabel(r.year)}` : fmtDay(r.year ?? season?.year ?? 0, r.day)}: {r.games ? `suspended ${r.games} game${r.games === 1 ? "" : "s"}` : `fined ${money(FINE)}`} for {r.infraction.toLowerCase()}
              {r.auto ? " (automatic)" : r.repeat ? " (a repeat offender)" : ""}
              {r.games > 0 && salary ? <span className="faint">, forfeiting {money(forfeited(r, salary))}</span> : null}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
