/** Tonight's two clubs side by side, the visitors on the left, each with the jersey it'll wear: before a game you coach, and for an exhibition. */
import type { ReactNode } from "react";
import { teamByTri } from "./league.ts";
import JerseyChoice from "./JerseyPicker.tsx";
import type { Jerseys } from "./kitRoom.ts";
import { tvStyle } from "./Broadcast.tsx";
import TeamLogo from "./TeamLogo.tsx";

export default function Matchup({ home, away, you, value, onChange, note, foot }: {
  home: string; away: string; you?: "home" | "away"; value: Jerseys; onChange: (j: Jerseys) => void; note?: (tri: string) => string | undefined; foot?: ReactNode;
}) {
  return (
    <div className="matchup">
      {(["away", "home"] as const).map((s) => {
        const tri = s === "home" ? home : away, club = teamByTri(tri);
        return (
          <section key={s} className="matchup-side" aria-label={club?.name ?? tri}>
            <header className="matchup-club" style={tvStyle(tri)}>
              <span className="matchup-crest"><TeamLogo tri={tri} size={112} /></span>
              <div><h2>{club?.name ?? tri}</h2><p>{[s === "home" ? "At home" : "On the road", note?.(tri)].filter(Boolean).join(", ")}</p></div>
            </header>
            <JerseyChoice home={home} away={away} you={you} value={value} onChange={onChange} only={s} />
          </section>
        );
      })}
      {foot}
    </div>
  );
}
