/**
 * A club's rafters: its retired numbers (the real ones, then those it has
 * raised in this league), and the Hall of Famers inducted here who starred for it.
 */
import { useGm } from "./store.ts";
import { realRetired, isRealRetiree } from "./legacyOffice.ts";
import { teamColor } from "./teamColors.ts";
import { seasonLabel } from "./kit.tsx";
import PlayerLink from "./PlayerLink.tsx";

export default function Rafters({ tri }: { tri: string }) {
  const allNumbers = useGm((s) => s.numbers);
  const allHall = useGm((s) => s.hall);
  const numbers = (allNumbers ?? []).filter((n) => n.tri === tri);
  const hall = (allHall ?? []).filter((h) => h.clubs.includes(tri));
  const seasonYear = useGm((s) => s.seasonYear);
  const real = realRetired(tri);
  const color = teamColor(tri);
  // dark lettering on light team colours (Pittsburgh gold, Vegas gold, Seattle blue...)
  const hex = color.primary.replace("#", "");
  const lum = (0.299 * parseInt(hex.slice(0, 2), 16) + 0.587 * parseInt(hex.slice(2, 4), 16) + 0.114 * parseInt(hex.slice(4, 6), 16)) / 255;
  const ink = lum > 0.6 ? "#1b2027" : "#ffffff";
  const banners = [
    ...numbers.map((n) => ({ key: `g${n.playerId}`, number: n.number, name: n.name, when: n.season > seasonYear ? `to be raised ${seasonLabel(n.season)}` : seasonLabel(n.season), id: n.playerId as number | null, mine: true, hof: hall.some((h) => h.id === n.playerId), honour: false })),
    ...real.map((r) => ({ key: `r${r.number}${r.name}`, number: r.number, name: r.name, when: r.upcoming && seasonYear <= r.year - 1 ? `to be raised ${seasonLabel(r.year - 1)}` : `${r.year}`, id: null, mine: false, hof: r.hof, honour: !!r.neverPlayed })),
  ];
  if (!banners.length && !hall.length) return null;
  return (
    <section className="sheet">
      <div className="sheet-head"><h3>In the rafters</h3><span className="note">{banners.length ? `${banners.length} retired number${banners.length === 1 ? "" : "s"}` : "no retired numbers yet"}</span></div>
      {banners.length > 0 && (
        <div className="rafters" style={{ padding: "var(--sp-3) var(--edge)" }}>
          {banners.map((b) => (
            <div key={b.key} className="banner" style={{ background: color.primary, color: ink, borderColor: color.secondary }} title={`${b.name}${b.hof ? ", Hall of Fame" : ""}${b.mine ? ", retired in this league" : ""}${b.honour ? " (an honour, not a player)" : ""}`}>
              <div className="banner-num">{b.number}</div>
              <div className="banner-name">{b.name.split(" ").length > 3 ? b.name : b.name.split(" ").slice(-1)[0]}</div>
              <div className="banner-when">{b.when}{b.hof ? " ★" : ""}{b.mine ? " ·" : ""}</div>
            </div>
          ))}
        </div>
      )}
      <div className="small faint sheet-pad" style={{ paddingTop: 0 }}>★ Hall of Fame; a dot marks numbers retired in this league. Real retired numbers from the NHL’s record, as of November 2026.</div>
      {hall.length > 0 && (
        <div className="small sheet-pad" style={{ paddingTop: 0 }}>
          <span className="muted">Hall of Famers inducted in this league:</span> {hall.map((h, i) => <span key={h.id}>{i ? ", " : ""}{isRealRetiree(h.id) ? h.name : <PlayerLink id={h.id} name={h.name} />} ({h.year})</span>)}
        </div>
      )}
    </section>
  );
}
