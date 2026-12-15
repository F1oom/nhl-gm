/**
 * A club's rivals: how hot each rivalry runs now, and the head-to-head in this
 * league (regular-season wins and playoff series won).
 */
import { useGm } from "./store.ts";
import { teamByTri, TEAMS } from "./league.ts";
import { FRESH_RIVALRY, heatOf, heatLabel, pairKey, rivalryName } from "../engine/rivalry.ts";
import TeamLink from "./TeamLink.tsx";
import { Sheet } from "./kit.tsx";

export default function Rivals({ tri }: { tri: string }) {
  const state = useGm((s) => s.rivalry) ?? FRESH_RIVALRY;
  const rows = TEAMS.filter((t) => t.tri !== tri)
    .map((t) => ({ t, heat: heatOf(state, tri, t.tri), k: pairKey(tri, t.tri) }))
    .filter((r) => r.heat >= 35).sort((a, b) => b.heat - a.heat).slice(0, 6);
  if (!rows.length) return null;
  return (
    <Sheet title="Rivals" note="heat rises with every meeting, more in the playoffs" pad={false}>
      <table className="tbl compact">
        <tbody>
          {rows.map(({ t, heat, k }) => {
            const rec = state.h2h[k] ?? {};
            const w = rec[tri] ?? 0, l = rec[t.tri] ?? 0, pw = rec[`po:${tri}`] ?? 0, pl = rec[`po:${t.tri}`] ?? 0;
            return (
              <tr key={t.tri}>
                <td className="l">
                  <TeamLink tri={t.tri} label={teamByTri(t.tri)?.short} />
                  <div className="xs faint">{rivalryName(tri, t.tri) ?? "Built in this league"}</div>
                </td>
                <td className="l" style={{ width: 120 }}>
                  <div className="meter" style={{ height: 6 }} aria-label={`Heat ${Math.round(heat)} of 100`}><span style={{ width: `${Math.min(100, heat)}%`, background: heat >= 70 ? "var(--bad)" : heat >= 50 ? "var(--warn)" : "var(--ink-3)" }} /></div>
                  <div className="xs muted">{heatLabel(heat)}</div>
                </td>
                <td className="small dim" title="This league: regular-season wins-losses, and playoff series">{w + l ? `${w}-${l}` : "-"}{pw + pl ? <div className="xs">series {pw}-{pl}</div> : null}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </Sheet>
  );
}
