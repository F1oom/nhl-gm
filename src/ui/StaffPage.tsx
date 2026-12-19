/**
 * Coaching staff: who's behind your bench, what each coach is worth on the ice,
 * and the market of coaches you could hire within the owner's staff budget.
 */
import { Fragment, useState } from "react";
import { useGm, staffFor, marketFor, staffBudget, severanceFor, SEVERANCE_SHARE, type PoolCoach } from "./store.ts";
import { teamByTri } from "./league.ts";
import { useNav } from "./nav.ts";
import { ROLES, ROLE_LABEL, ROLE_EFFECT, describeEffect, extensionSalary, grade, staffPayroll, systemFit, type Coach, type StaffRole } from "../engine/coaches.ts";
import { formatCap } from "../engine/contracts.ts";
import { DEFAULT_TACTICS } from "../engine/tactics.ts";
import { PageHead, Sheet, Seg } from "./kit.tsx";

const money = (n: number) => formatCap(n);
const STYLE_LABEL = { offensive: "Offensive", balanced: "Balanced", defensive: "Defensive" } as const;

export default function StaffPage() {
  const tri = useGm((s) => s.teamTri);
  const gm = useGm();
  const go = useNav((s) => s.go);
  const [role, setRole] = useState<StaffRole | "all">("all");
  const [note, setNote] = useState<{ tone: "good" | "bad"; text: string } | null>(null);
  if (!tri) return <PageHead title="Coaching staff" sub="Pick a team on Roster & Lines first." />;

  const staff = staffFor(gm, tri);
  const style = (gm.tactics[tri] ?? DEFAULT_TACTICS).style;
  const budget = staffBudget(gm);
  const severance = severanceFor(gm);
  const payroll = staffPayroll(staff);
  const room = budget - payroll - severance;
  const market = marketFor(gm).filter((c) => role === "all" || c.role === role).sort((a, b) => (a.role === b.role ? b.rating - a.rating : ROLES.indexOf(a.role) - ROLES.indexOf(b.role)));
  const fit = systemFit(staff, style);

  const act = (err: string | null, ok: string) => setNote(err ? { tone: "bad", text: err } : { tone: "good", text: ok });

  return (
    <>
      <PageHead title="Coaching staff" sub={`Coaches are paid from the owner’s staff budget, not the salary cap. ${room >= 0 ? `${money(room)} left to spend.` : `${money(-room)} over budget.`}`} />

      <section className="sheet sheet-pad" style={{ marginBottom: "var(--sp-4)" }}>
        <div className="stats">
          <div className="stat"><div className="v">{money(budget)}</div><div className="k">staff budget from the owner</div></div>
          <div className="stat"><div className="v">{money(payroll)}</div><div className="k">staff salaries this season</div></div>
          {severance > 0 && <div className="stat"><div className="v warn-t">{money(severance)}</div><div className="k">still owed to coaches let go</div></div>}
          <div className="stat"><div className={`v ${room < 0 ? "bad-t" : ""}`}>{money(Math.abs(room))}</div><div className="k">{room >= 0 ? "room to spend" : "over budget"}</div></div>
        </div>
      </section>

      {note && <div className={`callout ${note.tone}`} style={{ marginBottom: "var(--sp-4)" }}><span>{note.text}</span><span className="actions"><button className="btn btn-sm" onClick={() => setNote(null)}>OK</button></span></div>}
      {staff.head?.system && fit !== 1 && (
        <div className={`callout ${fit < 0 ? "warn" : ""}`} style={{ marginBottom: "var(--sp-4)" }}>
          <span>{staff.head.name} coaches a <strong>{STYLE_LABEL[staff.head.system].toLowerCase()}</strong> system and your team plays a {STYLE_LABEL[style].toLowerCase()} style. {fit < 0 ? "That clash costs you on the ice." : "Matching his system would get more out of him."}</span>
          <span className="actions"><button className="btn btn-sm" onClick={() => go("team")}>Change tactics</button></span>
        </div>
      )}

      <Sheet title="Your staff" pad={false}>
        <table className="tbl">
          <thead><tr><th className="l">Coach</th><th>Rating</th><th>Salary</th><th>Years</th><th /></tr></thead>
          <tbody>
            {ROLES.map((r) => {
              const c = staff[r];
              return (
                <tr key={r}>
                  <td className="l" style={{ whiteSpace: "normal" }}>
                    <div className="small muted">{ROLE_LABEL[r]}</div>
                    {c ? <><strong>{c.name}</strong> <span className="faint small">{c.system ? `${STYLE_LABEL[c.system]} system, ` : ""}age {c.age}</span></> : <strong className="bad-t">Vacant</strong>}
                    <div className="small">{describeEffect(staff, r, style)}</div>
                  </td>
                  <td>{c ? <RatingCell r={c.rating} /> : "-"}</td>
                  <td className="dim">{c ? money(c.salary) : ""}</td>
                  <td className="dim">{c?.years ?? ""}</td>
                  <td>
                    {c ? (
                      <span className="row" style={{ justifyContent: "flex-end", gap: 4 }}>
                        <button className="btn btn-sm" title={`Two more years at ${money(extensionSalary(c))} a season`} onClick={() => act(gm.extendCoach(r, 2), `${c.name} signed for two more years at ${money(extensionSalary(c))}.`)}>Extend</button>
                        <button className="btn btn-sm btn-quiet" title={`You’d owe him ${money(c.salary * SEVERANCE_SHARE)}, half this season’s salary`} onClick={() => { if (confirm(`Fire ${c.name}? You’d still owe him ${money(c.salary * SEVERANCE_SHARE)}, half this season’s salary.`)) { gm.fireCoach(r); setNote({ tone: "good", text: `${c.name} has been let go.` }); } }}>Fire</button>
                      </span>
                    ) : <button className="btn btn-sm btn-primary" onClick={() => setRole(r)}>Find a coach</button>}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </Sheet>

      <div style={{ height: "var(--sp-4)" }} />
      <Sheet title="Coaches available" note="Hiring replaces the coach in that job; you owe the old one half his salary."
        tools={<Seg label="Role" value={role} onChange={setRole} options={[{ v: "all", label: "All" }, ...ROLES.map((r) => ({ v: r, label: ROLE_LABEL[r].replace("Special-teams assistant", "Special teams").replace(" coach", "") }))]} />} pad={false}>
        {market.length === 0 ? <div className="empty">Nobody looking for work in this role right now.</div> : (
          <table className="tbl">
            <thead><tr><th className="l">Coach</th><th>Rating</th><th>Age</th><th>Asking</th><th title="Rating compared with the coach you have in that job">vs. yours</th><th /></tr></thead>
            <tbody>
              {market.map((c, i) => (
                <Fragment key={c.id}>
                  {role === "all" && (i === 0 || market[i - 1].role !== c.role) && <tr className="group"><td colSpan={6}>{ROLE_LABEL[c.role]}</td></tr>}
                  <MarketRow c={c} current={staff[c.role]} room={room} onHire={() => act(gm.hireCoach(c.id), `${c.name} is your new ${ROLE_LABEL[c.role].toLowerCase()}. You owe the coach he replaces half this season’s salary.`)} />
                </Fragment>
              ))}
            </tbody>
          </table>
        )}
      </Sheet>
      <p className="small faint" style={{ marginTop: "var(--sp-2)" }}>{ROLES.map((r) => `${ROLE_LABEL[r]}: ${ROLE_EFFECT[r].toLowerCase()}`).join(" ")}</p>
    </>
  );
}

function RatingCell({ r }: { r: number }) {
  const tone = r >= 72 ? "good-t" : r < 50 ? "bad-t" : "";
  return <span title={grade(r)}><strong className={tone}>{r}</strong><div className="faint small">{grade(r)}</div></span>;
}

function MarketRow({ c, current, room, onHire }: { c: Coach; current?: Coach; room: number; onHire: () => void }) {
  const diff = c.rating - (current?.rating ?? 30);
  // the old coach comes off the books but is owed half his salary
  const affordable = room - c.salary + (current ? current.salary * (1 - SEVERANCE_SHARE) : 0) >= 0;
  const [asking, setAsking] = useState(false); // replacing someone costs money: say so before it happens
  return (
    <tr>
      <td className="l"><strong>{c.name}</strong>{c.system && <span className="faint small"> {STYLE_LABEL[c.system]} system</span>}
        {(c as PoolCoach).firedBy && <div className="xs warn-t">Let go by the {teamByTri((c as PoolCoach).firedBy!)?.short ?? (c as PoolCoach).firedBy} in {(c as PoolCoach).firedYear}{(c as PoolCoach).note ? ` (${(c as PoolCoach).note})` : ""}</div>}</td>
      <td><RatingCell r={c.rating} /></td>
      <td className="dim">{c.age}</td>
      <td className="dim">{formatCap(c.salary)}</td>
      <td className={diff > 0 ? "good-t" : diff < 0 ? "bad-t" : "dim"}>{diff > 0 ? "+" : diff < 0 ? "−" : "±"}{Math.abs(diff)}</td>
      <td>{asking && current
        ? <span className="row" style={{ gap: 4, justifyContent: "flex-end", alignItems: "center" }}><span className="xs">Replace {current.name}? He’s owed {formatCap(current.salary * SEVERANCE_SHARE)}.</span>
            <button className="btn btn-sm btn-danger" onClick={() => { setAsking(false); onHire(); }}>Replace</button><button className="btn btn-sm btn-quiet" onClick={() => setAsking(false)}>Keep</button></span>
        : <button className="btn btn-sm" disabled={!affordable} title={affordable ? undefined : "Not enough room in the staff budget"} onClick={() => (current ? setAsking(true) : onHire())}>Hire</button>}</td>
    </tr>
  );
}
