import { useGm } from "./store.ts";
import { teamByTri } from "./league.ts";
import { teamColor } from "./teamColors.ts";
import PlayerLink from "./PlayerLink.tsx";

const shortName = (tri: string) => teamByTri(tri)?.short ?? tri;

export default function History() {
  const history = useGm((s) => s.history);
  const myTeam = useGm((s) => s.teamTri);

  const seasons = [...history].sort((a, b) => b.year - a.year);
  const myCups = myTeam ? seasons.filter((s) => s.champion === myTeam).length : 0;

  return (
    <div style={{ maxWidth: 1000, margin: "0 auto", padding: "20px 20px 60px" }}>
      <header style={{ display: "flex", alignItems: "baseline", gap: 12, marginBottom: 16, flexWrap: "wrap" }}>
        <h1 style={{ fontSize: 24, margin: 0 }}>Record Book</h1>
        <span style={{ color: "var(--muted)", fontSize: 13 }}>
          {seasons.length === 0 ? "Finish a season to start your franchise history." : `${seasons.length} season${seasons.length === 1 ? "" : "s"} on the books`}
          {myTeam && myCups > 0 && <span style={{ color: "#e8c766" }}> · {shortName(myTeam)} {myCups}× champion 🏆</span>}
        </span>
      </header>

      {seasons.length === 0 && (
        <div style={{ color: "var(--muted)", background: "var(--panel)", borderRadius: 12, border: "1px solid #223", padding: "40px 20px", textAlign: "center" }}>
          No seasons recorded yet. Play through a season to the Stanley Cup on the <strong>Season</strong> tab and it will be enshrined here.
        </div>
      )}

      <div style={{ display: "grid", gap: 12 }}>
        {seasons.map((s) => {
          const a = s.awards;
          const chip = (label: string, name: string, team: string, detail: string, id?: number) => (
            <div style={{ display: "flex", gap: 7, alignItems: "flex-start" }}>
              <span style={{ width: 3, alignSelf: "stretch", borderRadius: 2, background: teamColor(team).primary, flexShrink: 0 }} />
              <div style={{ minWidth: 0 }}>
                <div style={{ fontSize: 10, letterSpacing: 0.5, color: "var(--muted)", textTransform: "uppercase" }}>{label}</div>
                <div style={{ fontSize: 12.5, fontWeight: 600 }}>{id != null ? <PlayerLink id={id} name={name} /> : name}</div>
                <div style={{ fontSize: 10.5, color: "var(--muted)" }}>{detail}</div>
              </div>
            </div>
          );
          const champColor = teamColor(s.champion).primary;
          return (
            <div key={s.year} style={{ background: "var(--panel)", borderRadius: 12, border: "1px solid #223", padding: "12px 16px" }}>
              <div style={{ display: "flex", alignItems: "center", gap: 12, marginBottom: 10, flexWrap: "wrap" }}>
                <strong style={{ fontSize: 16 }}>{s.year}–{(s.year + 1) % 100}</strong>
                <span style={{ display: "inline-flex", alignItems: "center", gap: 7, padding: "3px 10px", borderRadius: 999, background: champColor + "22", border: `1px solid ${champColor}` }}>
                  <span style={{ fontSize: 13 }}>🏆</span>
                  <strong style={{ fontSize: 13 }}>{shortName(s.champion)}</strong>
                  <span style={{ fontSize: 11, color: "var(--muted)" }}>Stanley Cup</span>
                </span>
                <span style={{ fontSize: 12, color: "var(--muted)" }}>Presidents': <span style={{ color: "var(--ink)" }}>{shortName(a.presidentsTeam)}</span> ({a.presidentsDetail})</span>
                {s.userResult && <span style={{ marginLeft: "auto", fontSize: 12, color: s.champion === s.userTeam ? "#e8c766" : "var(--muted)" }}>{s.userTeam && shortName(s.userTeam)}: {s.userResult}</span>}
              </div>
              <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(150px, 1fr))", gap: 10 }}>
                {a.hart && chip("Hart (MVP)", a.hart.name, a.hart.team, `${a.hart.team} · ${a.hart.detail}`, a.hart.playerId)}
                {a.artRoss && chip("Art Ross", a.artRoss.name, a.artRoss.team, `${a.artRoss.team} · ${a.artRoss.detail}`, a.artRoss.playerId)}
                {a.rocket && chip("Rocket Richard", a.rocket.name, a.rocket.team, `${a.rocket.team} · ${a.rocket.detail}`, a.rocket.playerId)}
                {a.norris && chip("Norris", a.norris.name, a.norris.team, `${a.norris.team} · ${a.norris.detail}`, a.norris.playerId)}
                {a.vezina && chip("Vezina", a.vezina.name, a.vezina.team, `${a.vezina.team} · ${a.vezina.detail}`, a.vezina.playerId)}
                {a.connSmythe && chip("Conn Smythe", a.connSmythe.name, a.connSmythe.team, `${a.connSmythe.team} · ${a.connSmythe.detail}`, a.connSmythe.playerId)}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
