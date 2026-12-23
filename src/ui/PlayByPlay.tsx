import { useState } from "react";
import type { GameEvent } from "../engine/sim/events.ts";
import { periodClock, periodLabel } from "./format.ts";
import { SHOT_TYPE_LABEL, ZONE_LABEL, zoneOf, shotDistance } from "../engine/sim/shotLoc.ts";
import { NET_LABEL } from "../engine/sim/net.ts";
import { penaltyText } from "./penaltyText.ts";
import { REVIEW_LABEL } from "../engine/sim/review.ts";
import { saveStorage } from "./saveStore.ts";

interface Props {
  revealed: GameEvent[];
  periodStartClocks: Map<number, number>;
  nameOf: (id: number) => string;
  homeTri: string;
  homeColor: string;
  awayColor: string;
  otLength?: number;
}

/** Clock label for an event using its period's start time. */
function stamp(e: GameEvent, periodStartClocks: Map<number, number>, otLength = 300): string {
  if (e.type === "shootout") return "SO"; // after overtime, off the clock
  const start = periodStartClocks.get(e.period) ?? (e.period >= 4 ? 3600 + (e.period - 4) * otLength : (e.period - 1) * 1200);
  return `${periodLabel(e.period)} ${periodClock(e.clock - start, e.period, otLength)}`;
}

const SHOTS_KEY = "nhl-gm-pbp-shots";
const savedShots = () => { try { return saveStorage.getItem(SHOTS_KEY) === "1"; } catch { return false; } };

export default function PlayByPlay({ revealed, periodStartClocks, nameOf, homeTri, homeColor, awayColor, otLength }: Props) {
  // every shot too, or just the goals, penalties and bench calls (remembered in this browser)
  const [shots, setShotsState] = useState(savedShots);
  const setShots = (v: boolean) => { setShotsState(v); try { saveStorage.setItem(SHOTS_KEY, v ? "1" : "0"); } catch { /* not saved: fine */ } };
  const rows = revealed
    .filter((e) => !(e.type === "penalty" && e.kind === "fight" && !e.won)) // a fight is one line (the winner's)
    .filter((e) => e.type === "goal" || e.type === "penalty" || (e.type === "hit" && e.big) || e.type === "review" || e.type === "periodStart" || e.type === "gameEnd" || e.type === "coach" || e.type === "shootout" || e.type === "note" || (shots && (e.type === "shot" || e.type === "whistle")))
    .slice(-80)
    .reverse();

  return (
    <section className="sheet" style={{ display: "flex", flexDirection: "column", maxHeight: 420 }}>
      <div className="sheet-head">
        <h3>Play by play</h3>
        <label className="small row" style={{ gap: 4, marginLeft: "auto" }}><input type="checkbox" checked={shots} onChange={(e) => setShots(e.target.checked)} /> Every shot</label>
      </div>
      <div style={{ overflowY: "auto", padding: "0 var(--edge)" }}>
        {rows.length === 0 && <div className="empty" style={{ padding: "var(--sp-3) 0" }}>Press play to start the game.</div>}
        <div className="list">
          {rows.map((e, i) => {
            const teamColor = "team" in e ? (e.team === homeTri ? homeColor : awayColor) : undefined;
            let kind = "", text = "";
            if (e.type === "goal") {
              kind = "Goal";
              const assists = e.assists.map(nameOf).join(", ");
              const tags = [e.awarded ? "awarded" : e.penaltyShot ? "penalty shot" : e.rebound ? "rebound" : e.rush ? "off the rush" : "", e.strength === "PP" ? "power play" : e.strength === "PK" ? "short-handed" : "", e.emptyNet && !e.awarded ? "empty net" : ""].filter(Boolean).join(", ");
              const how = e.x != null && e.shotType && !e.emptyNet ? `, ${SHOT_TYPE_LABEL[e.shotType]} from ${ZONE_LABEL[zoneOf({ x: e.x, y: e.y ?? 0 })]} (${Math.round(shotDistance({ x: e.x, y: e.y ?? 0 }))} ft)${e.net ? `, ${NET_LABEL[e.net]}` : ""}` : "";
              text = `${nameOf(e.scorer)}${how}${assists ? `; assisted by ${assists}` : "; unassisted"}${tags ? ` (${tags})` : ""}`;
            } else if (e.type === "shot") {
              kind = "Shot";
              const where = e.x != null && e.shotType ? `${SHOT_TYPE_LABEL[e.shotType]} from ${ZONE_LABEL[zoneOf({ x: e.x, y: e.y ?? 0 })]} (${Math.round(shotDistance({ x: e.x, y: e.y ?? 0 }))} ft)` : "shot";
              text = `${nameOf(e.shooter)}, ${e.penaltyShot ? "penalty shot, " : e.rebound ? "rebound, " : e.rush ? "off the rush, " : ""}${where}: ${e.result === "save" ? `saved by ${nameOf(e.goalie)}${e.net ? `, ${NET_LABEL[e.net]}` : ""}` : e.result === "miss" ? "wide of the net" : "blocked"}`;
            } else if (e.type === "penalty") {
              ({ kind, text } = penaltyText(e, nameOf));
            } else if (e.type === "review") {
              kind = "Review";
              text = e.by === "league"
                ? `The league reviews ${nameOf(e.scorer)}'s goal for ${REVIEW_LABEL[e.kind]}: no goal`
                : `${e.team} challenges ${nameOf(e.scorer)}'s goal for ${REVIEW_LABEL[e.kind]}: ${e.overturned ? "overturned, no goal" : "the goal stands"}`;
            } else if (e.type === "hit") {
              kind = "Hit"; text = `${nameOf(e.byPlayer)} lays a big hit on ${nameOf(e.onPlayer)}`;
            } else if (e.type === "periodStart") {
              kind = ""; text = `Start of ${e.label.toLowerCase().startsWith("period") ? e.label.toLowerCase() : e.label}`;
            } else if (e.type === "gameEnd") {
              kind = ""; text = "Final horn";
            } else if (e.type === "shootout") {
              kind = "Shootout"; text = `${nameOf(e.shooter)} ${e.scored ? "scores" : "is stopped by " + nameOf(e.goalie)}`;
            } else if (e.type === "coach") {
              kind = "Bench"; text = `${e.team} ${e.text}`;
            } else if (e.type === "whistle") {
              kind = "Whistle";
              text = e.reason === "frozen" ? `${e.team}'s goalie covers the puck` : e.reason === "icing" ? `icing, ${e.team}` : e.reason === "offside" ? `offside, ${e.team}` : e.reason === "out" ? "the puck is out of play" : `play stops for the penalty on ${e.team}`;
            } else if (e.type === "note") {
              kind = ""; text = e.text;
            }
            return (
              <div key={i} className="row" style={{ alignItems: "baseline", gap: "var(--sp-3)" }}>
                <span className="faint small num" style={{ minWidth: 60 }}>{stamp(e, periodStartClocks, otLength)}</span>
                {teamColor && <span className="chip-team" style={{ background: teamColor, marginRight: 0 }} />}
                <span className="small">
                  {kind && <strong className={kind === "Goal" ? "" : kind === "Bench" ? "accent-t" : kind === "Shot" || kind === "Whistle" ? "muted" : "warn-t"} style={{ marginRight: 6, fontWeight: kind === "Shot" || kind === "Whistle" ? 500 : undefined }}>{kind}</strong>}
                  <span className={kind ? "" : "muted"}>{text}</span>
                </span>
              </div>
            );
          })}
        </div>
      </div>
    </section>
  );
}
