/**
 * Scouting: your scouts, where they are, where to send them next, what's out
 * there in each part of the hockey world, your scouting list, and the
 * reports they've brought back. Your scouting director can run it for you.
 */
import { useEffect, useMemo, useState } from "react";
import { fmtDay, whenLabel } from "../engine/season/calendar.ts";
import { useGm, draftClassYear, FRESH_SCOUT_DESK } from "./store.ts";
import { REGION, REGIONS, type RegionId, type Scout } from "../engine/scoutTrips.ts";
import { consensusValue, SCOUT_LEVEL_LABEL } from "../engine/offseason/scouting.ts";
import { KNOWLEDGE_LABEL } from "../engine/proScouting.ts";
import { deskOf, runScouting, sendScout, canSend, setAutoScouting, targetsIn, draftClass, prospectRegionOf, draftAge, knower } from "./scoutingOffice.ts";
import { allPlayers } from "./league.ts";
import PlayerLink from "./PlayerLink.tsx";
import { ProspectName } from "./ProspectCard.tsx";
import { PageHead } from "./kit.tsx";

const stars = (r: number) => "★".repeat(Math.max(1, Math.round((r - 40) / 10))).padEnd(5, "☆");

export default function ScoutingPage() {
  const desk = useGm((s) => s.scoutDesk ?? FRESH_SCOUT_DESK);
  const scouting = useGm((s) => s.scouting);
  const proScout = useGm((s) => s.proScout);
  const draft = useGm((s) => s.draft);
  const toggleWatch = useGm((s) => s.toggleWatch);
  const [note, setNote] = useState<string | null>(null);
  useEffect(() => { runScouting(); }, []);
  const gm = useGm.getState();
  const d = deskOf(gm);
  const classYear = draftClassYear(gm);

  // what's out there, region by region
  const regions = useMemo(() => REGIONS.map((r) => {
    const { targets, byId } = targetsIn(useGm.getState(), r.id);
    return { r, n: targets.length, started: targets.filter((t) => t.level > 0).length, listed: targets.filter((t) => t.listed).length, top: [...targets].sort((a, b) => b.draw - a.draw).slice(0, 3).map((t) => byId.get(t.id)!) };
  }), [desk, scouting, proScout, draft]); // eslint-disable-line react-hooks/exhaustive-deps

  // the draft class as you see it
  const cls = draftClass(gm);
  const levels = scouting.year === classYear ? scouting.levels : {};
  const fullN = cls.filter((p) => (levels[p.id] ?? 0) >= 3 - 1e-9).length, startedN = cls.filter((p) => (levels[p.id] ?? 0) > 0).length;
  const consRank = useMemo(() => new Map([...cls].sort((a, b) => consensusValue(b) - consensusValue(a)).map((p, i) => [p.id, i + 1])), [cls]);

  // your scouting list: prospects and pros
  const pool = useMemo(() => allPlayers({ rosters: gm.rosters, playerMods: gm.playerMods, prospects: gm.prospects, contracts: gm.contracts, retired: gm.retired, ltir: gm.ltir }), [gm.rosters, gm.playerMods, gm.prospects, gm.contracts, gm.retired, gm.ltir]);
  const know = knower(gm, pool);
  const listRows = desk.watch.map((id) => {
    const pr = cls.find((p) => p.id === id);
    if (pr) { const lv = Math.floor((levels[id] ?? 0) + 1e-9); return { id, name: pr.name, prospect: pr, what: `${pr.pos}, ${draftAge(pr, classYear)}, draft prospect (consensus #${consRank.get(id)})`, region: REGION[prospectRegionOf(pr)].name, report: SCOUT_LEVEL_LABEL[lv], progress: levels[id] ?? 0 }; }
    const p = pool.find((x) => x.id === id);
    if (!p) return null;
    const k = know(p).known;
    return { id, name: p.name, prospect: null, what: `${p.pos}, ${p.age}, ${p.team && p.team !== "FA" ? p.team : "free agent"}`, region: "", report: KNOWLEDGE_LABEL[k.level], progress: Math.max(k.level, proScout?.known[id] ?? 0) };
  }).filter((x): x is NonNullable<typeof x> => !!x);

  const send = (s: Scout, region: RegionId) => setNote(sendScout(s.id, region) ?? `${s.name} is on his way to ${REGION[region].name}.`);

  return (
    <div className="stack">
      <PageHead title="Scouting" sub="Send your scouts around the hockey world. In season a trip is a week of games; in the offseason each scout makes one trip per stretch (the playoffs, the draft, free agency). Every game they watch sharpens your report on a player, from rumours to a full report, and they file what they found when they’re back." />
      <section className="sheet sheet-pad">
        <label className="row" style={{ gap: "var(--sp-2)", alignItems: "center" }}>
          <input type="checkbox" checked={desk.auto} onChange={(e) => setAutoScouting(e.target.checked)} />
          <strong>Let your scouting director run it</strong>
        </label>
        <p className="small muted" style={{ margin: "4px 0 0" }}>{desk.auto ? "He sends each scout back out as soon as he’s home, wherever there’s the most left to learn (your scouting list first). You can still send a scout yourself when one is free." : "You choose where each scout goes. Turn this on (here or in Settings) and your scouting director will do it."}</p>
      </section>
      {note && <div className="callout">{note}</div>}

      <section className="sheet">
        <div className="sheet-head"><h2>Your scouts</h2><span className="note">three amateur scouts for the draft, two pro scouts for the NHL and the minors</span></div>
        <div className="tbl-wrap">
          <table className="tbl">
            <thead><tr><th className="l">Scout</th><th className="l">Covers</th><th className="l" title="How much he learns from each game">Eye</th><th className="l" title="Where he learns most">Home</th><th className="l">Now</th><th className="l">Send him to</th></tr></thead>
            <tbody>
              {d.scouts.map((s) => <ScoutRow key={s.id} s={s} onSend={send} />)}
            </tbody>
          </table>
        </div>
      </section>

      <section className="sheet">
        <div className="sheet-head"><h2>{gm.draft && gm.draft.onClock >= gm.draft.order.length ? `Undrafted from the ${classYear} class` : `${classYear} draft class`}</h2><span className="note">{fullN} full reports, {startedN} seen by your scouts, of {cls.length} prospects</span></div>
        <div className="tbl-wrap">
          <table className="tbl compact">
            <thead><tr><th className="l">Region</th><th className="l">Leagues</th><th>Prospects</th><th title="Seen by your scouts at least once">Seen</th><th>On your list</th><th className="l">Names to know</th></tr></thead>
            <tbody>
              {regions.filter((x) => x.r.kind === "amateur").map(({ r, n, started, listed, top }) => (
                <tr key={r.id}>
                  <td className="l strong">{r.name}</td><td className="l small muted">{r.where}</td><td>{n}</td><td>{started}</td><td>{listed || <span className="faint">0</span>}</td>
                  <td className="l small">{top.map((p, i) => <span key={p.id}>{i > 0 && ", "}<ProspectName p={p} /> (#{consRank.get(p.id)})</span>)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      <section className="sheet">
        <div className="sheet-head"><h2>The pros</h2><span className="note">NHL regulars’ ratings are public; it’s young players’ potential, and the minors, your pro scouts find out about</span></div>
        <div className="tbl-wrap">
          <table className="tbl compact">
            <thead><tr><th className="l">Region</th><th className="l">Covers</th><th>Still to learn about</th><th title="Seen by your scouts at least once">Seen</th><th>On your list</th><th className="l">Most interesting</th></tr></thead>
            <tbody>
              {regions.filter((x) => x.r.kind === "pro").map(({ r, n, started, listed, top }) => (
                <tr key={r.id}>
                  <td className="l strong">{r.name}</td><td className="l small muted">{r.where}</td><td>{n}</td><td>{started}</td><td>{listed || <span className="faint">0</span>}</td>
                  <td className="l small">{top.map((p) => `${p.name} (${p.age})`).join(", ")}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      <section className="sheet">
        <div className="sheet-head"><h2>Your scouting list</h2><span className="note">players your scouts watch first whenever they’re in his region; add them from a player’s card, the player database or the draft board</span></div>
        {listRows.length === 0 ? <div className="empty">No one on it yet.</div> : (
          <table className="tbl compact">
            <thead><tr><th className="l">Player</th><th className="l" /><th className="l">Region</th><th className="l">Report</th><th /></tr></thead>
            <tbody>
              {listRows.map((x) => (
                <tr key={x.id}>
                  <td className="l">{x.prospect ? <ProspectName p={x.prospect} /> : <PlayerLink id={x.id} name={x.name} />}</td><td className="l small muted">{x.what}</td><td className="l small">{x.region}</td>
                  <td className="l"><span className="meter" style={{ display: "inline-block", width: 60, marginRight: 6, verticalAlign: "middle" }}><span style={{ width: `${Math.min(100, (x.progress / 3) * 100)}%` }} /></span><span className="small">{x.report}</span></td>
                  <td><button className="btn btn-sm btn-quiet" onClick={() => toggleWatch(x.id)}>Remove</button></td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </section>

      <section className="sheet">
        <div className="sheet-head"><h2>Recent reports</h2></div>
        {desk.log.length === 0 ? <div className="empty">No reports yet: send a scout out.</div> : (
          <div className="sheet-body stack" style={{ gap: "var(--sp-3)" }}>
            {desk.log.slice(0, 12).map((l, i) => (
              <div key={i}>
                <div className="small"><strong>{l.title}</strong> <span className="faint">{whenLabel(l.when, l.year)}</span></div>
                <p className="small muted" style={{ margin: "2px 0 0" }}>{l.body}</p>
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}

function ScoutRow({ s, onSend }: { s: Scout; onSend: (s: Scout, r: RegionId) => void }) {
  const mine = REGIONS.filter((r) => r.kind === s.kind);
  const [to, setTo] = useState<RegionId>(s.home);
  const why = canSend(s);
  return (
    <tr>
      <td className="l strong">{s.name}</td>
      <td className="l">{s.kind === "amateur" ? "Amateur" : "Pro"}</td>
      <td className="l" title={`Rated ${s.rating}`}><span className="accent-t">{stars(s.rating)}</span></td>
      <td className="l small">{REGION[s.home].name}</td>
      <td className="l small">{s.trip ? <>In <strong>{REGION[s.trip.region].name}</strong>{!s.trip.instant && <span className="muted">, back {fmtDay(s.trip.year, s.trip.until)}</span>}</> : why ? <span className="muted">{why}</span> : <span className="good-t">Available</span>}</td>
      <td className="l">
        <span className="row" style={{ gap: 4 }}>
          <select className="field" value={to} onChange={(e) => setTo(e.target.value as RegionId)} disabled={!!why} aria-label={`Where to send ${s.name}`}>
            {mine.map((r) => <option key={r.id} value={r.id}>{r.name}{r.id === s.home ? " (home)" : ""}</option>)}
          </select>
          <button className="btn btn-sm" disabled={!!why} onClick={() => onSend(s, to)}>Send</button>
        </span>
      </td>
    </tr>
  );
}
