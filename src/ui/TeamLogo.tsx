/**
 * A club's logo (from public/logos, one PNG per team). Decorative: the team's
 * name is always beside it, so the image itself has no alt text. Codes that
 * aren't NHL clubs (national teams, "FA") fall back to the team-color chip.
 */
import leagueData from "../data/generated/league.json";
import { teamColor } from "./teamColors.ts";

const CLUBS = new Set((leagueData as unknown as { teams: { tri: string }[] }).teams.map((t) => t.tri));
export const hasLogo = (tri: string) => CLUBS.has(tri);

export default function TeamLogo({ tri, size = 18, dim }: { tri: string; size?: number; dim?: boolean }) {
  if (!CLUBS.has(tri)) return <span className="chip-team" style={{ background: teamColor(tri).primary, opacity: dim ? 0.4 : 1 }} />;
  return <img className="team-logo" src={`${import.meta.env.BASE_URL}logos/${tri}.png`} width={size} height={size} alt="" decoding="async" style={dim ? { opacity: 0.4 } : undefined} />;
}
