/**
 * The prospect report on a card: for a player in your system, your
 * development staff on where he's playing and how, where he projects in the
 * NHL and how far away he is, and their dated updates on him.
 */
import { count } from "../engine/words.ts";
import { useGm, staffFor, FRESH_FARM } from "./store.ts";
import { whenLabel } from "../engine/season/calendar.ts";
import { farmPlayers, paceOf } from "./farmOffice.ts";
import { projection, eta } from "../engine/farmReport.ts";
import { curveDelta, arcOf } from "../engine/arcs.ts";
import { leagueName, leagueOf } from "../engine/pipeline.ts";
import { peekSeason } from "./season/seasonSession.ts";

export default function ProspectReport({ id }: { id: number }) {
  const notes = useGm((s) => (s.farm ?? FRESH_FARM).notes[id] ?? []);
  useGm((s) => s.pipeline); // redraw when the pipeline changes
  const gm = useGm.getState();
  const f = farmPlayers(gm, peekSeason()).find((x) => x.id === id);
  if (!f) return null;
  const coach = gm.teamTri ? staffFor(gm, gm.teamTri).development : undefined;
  const pace = paceOf(f);
  const arc = arcOf(id);
  const when = eta(f.ovr, f.pot, f.age, f.pos, (o, a) => curveDelta(Math.round(o), a, f.pot, f.pos, arc));
  const sv = f.pos === "G" && f.line.sa ? (f.line.sv ?? 0) / f.line.sa : null;
  const pr = f.prospect;
  return (
    <section className="sheet sheet-pad">
      <h3 style={{ marginBottom: 2 }}>Prospect report</h3>
      <p className="small muted" style={{ margin: "0 0 var(--sp-2)" }}>{coach ? `From ${coach.name}, your development coach.` : "Your development coach’s chair is empty: these notes come from the rest of the staff."}</p>
      <p style={{ margin: "0 0 var(--sp-2)" }}>
        {f.line.gp > 0
          ? <>Playing for <strong>{f.club}</strong> ({leagueName(f.league)}): {f.pos === "G" ? <>{count(f.line.gp, "game")}, a {sv != null ? sv.toFixed(3).replace(/^0/, "") : "-"} save percentage</> : <>{f.line.g}-{f.line.a}-{f.line.g + f.line.a} in {count(f.line.gp, "game")}</>}.
            {pace && <span className="muted"> On pace for about {pace.season} points over {leagueOf(f.league).games} games, worth about {pace.nhl} over an NHL season.</span>}</>
          : <>With <strong>{f.club}</strong> ({leagueName(f.league)}); his season hasn’t started.</>}
      </p>
      <dl className="kv" style={{ margin: "0 0 var(--sp-2)" }}>
        <dt>Projects as</dt><dd>{projection(f.pos, f.pot)} <span className="faint small">(potential {f.pot})</span></dd>
        <dt>NHL timeline</dt><dd>{when.text}</dd>
        {pr && <><dt>Status</dt><dd>{pr.status === "signed" ? "On his entry-level deal (it slides while he’s in junior)" : pr.mustSignBy ? `Unsigned; sign him by ${pr.mustSignBy}` : "Unsigned; you hold his rights"}</dd></>}
      </dl>
      <h4 className="small strong" style={{ margin: "var(--sp-3) 0 4px" }}>Updates</h4>
      {notes.length === 0 ? <p className="small muted" style={{ margin: 0 }}>No updates yet: the staff writes about him each month of the season.</p> : (
        <ul className="small" style={{ margin: 0, paddingLeft: "1.1em", display: "grid", gap: 4 }}>
          {[...notes].reverse().slice(0, 12).map((n, i) => (
            <li key={i}><span className="faint">{whenLabel(n.when, n.year)}{n.year !== gm.seasonYear ? ` ${n.year}` : ""}:</span> <span className={n.tone === "good" ? "good-t" : n.tone === "bad" ? "warn-t" : ""}>{n.text}</span></li>
          ))}
        </ul>
      )}
    </section>
  );
}
