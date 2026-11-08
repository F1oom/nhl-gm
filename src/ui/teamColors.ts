/** Primary/secondary colors per NHL team, for scoreboard and rink visuals. */
export const TEAM_COLORS: Record<string, { primary: string; secondary: string }> = {
  ANA: { primary: "#F47A38", secondary: "#B9975B" },
  BOS: { primary: "#FFB81C", secondary: "#000000" },
  BUF: { primary: "#002654", secondary: "#FCB514" },
  CGY: { primary: "#D2001C", secondary: "#FAAF19" },
  CAR: { primary: "#CC0000", secondary: "#A2AAAD" },
  CHI: { primary: "#CF0A2C", secondary: "#FF671B" },
  COL: { primary: "#6F263D", secondary: "#236192" },
  CBJ: { primary: "#002654", secondary: "#CE1126" },
  DAL: { primary: "#006847", secondary: "#8F8F8C" },
  DET: { primary: "#CE1126", secondary: "#FFFFFF" },
  EDM: { primary: "#FF4C00", secondary: "#041E42" },
  FLA: { primary: "#C8102E", secondary: "#041E42" },
  LAK: { primary: "#A2AAAD", secondary: "#111111" },
  MIN: { primary: "#154734", secondary: "#A6192E" },
  MTL: { primary: "#AF1E2D", secondary: "#192168" },
  NSH: { primary: "#FFB81C", secondary: "#041E42" },
  NJD: { primary: "#CE1126", secondary: "#000000" },
  NYI: { primary: "#00539B", secondary: "#F47D30" },
  NYR: { primary: "#0038A8", secondary: "#CE1126" },
  OTT: { primary: "#C52032", secondary: "#C2912C" },
  PHI: { primary: "#F74902", secondary: "#000000" },
  PIT: { primary: "#FCB514", secondary: "#000000" },
  SJS: { primary: "#006D75", secondary: "#EA7200" },
  SEA: { primary: "#99D9D9", secondary: "#001628" },
  STL: { primary: "#002F87", secondary: "#FCB514" },
  TBL: { primary: "#002868", secondary: "#FFFFFF" },
  TOR: { primary: "#00205B", secondary: "#FFFFFF" },
  UTA: { primary: "#6CACE4", secondary: "#010101" },
  VAN: { primary: "#00205B", secondary: "#00843D" },
  VGK: { primary: "#B4975A", secondary: "#333F42" },
  WSH: { primary: "#C8102E", secondary: "#041E42" },
  WPG: { primary: "#041E42", secondary: "#AC162C" },
};

export function teamColor(tri: string) {
  return TEAM_COLORS[tri] ?? { primary: "#2f81f7", secondary: "#8b97a6" };
}

/**
 * A version of a team's primary color that stays legible as text on the dark
 * UI — dark navies/blacks get lightened toward a readable floor.
 */
export function readableColor(tri: string): string {
  const hex = teamColor(tri).primary.replace("#", "");
  let r = parseInt(hex.slice(0, 2), 16);
  let g = parseInt(hex.slice(2, 4), 16);
  let b = parseInt(hex.slice(4, 6), 16);
  const lum = (0.299 * r + 0.587 * g + 0.114 * b) / 255;
  if (lum < 0.5) {
    const mix = (0.5 - lum) * 1.4; // blend toward white
    r = Math.round(r + (255 - r) * mix);
    g = Math.round(g + (255 - g) * mix);
    b = Math.round(b + (255 - b) * mix);
  }
  return `rgb(${r}, ${g}, ${b})`;
}
