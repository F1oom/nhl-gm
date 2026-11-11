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

/** National teams, for the 4 Nations, the Olympics and the All-Star tournament. */
export const NATION_COLORS: Record<string, { primary: string; secondary: string }> = {
  CAN: { primary: "#D80621", secondary: "#FFFFFF" }, USA: { primary: "#0A3161", secondary: "#B31942" }, SWE: { primary: "#005293", secondary: "#FECB00" },
  FIN: { primary: "#002F6C", secondary: "#FFFFFF" }, CZE: { primary: "#11457E", secondary: "#D7141A" }, SUI: { primary: "#DA291C", secondary: "#FFFFFF" },
  SVK: { primary: "#0B4EA2", secondary: "#EE1C25" }, GER: { primary: "#1A1A1A", secondary: "#FFCE00" }, LAT: { primary: "#9E3039", secondary: "#FFFFFF" },
  DEN: { primary: "#C8102E", secondary: "#FFFFFF" }, NOR: { primary: "#BA0C2F", secondary: "#00205B" }, AUT: { primary: "#C8102E", secondary: "#FFFFFF" },
  FRA: { primary: "#002395", secondary: "#ED2939" }, ITA: { primary: "#0066B3", secondary: "#FFFFFF" }, SLO: { primary: "#005DA4", secondary: "#ED1C24" },
  WLD: { primary: "#4B5563", secondary: "#D1D5DB" },
};

export function teamColor(tri: string) {
  return TEAM_COLORS[tri] ?? NATION_COLORS[tri] ?? { primary: "#2f81f7", secondary: "#8b97a6" };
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

/** Relative luminance (WCAG) of a hex color. */
function luminance(hex: string): number {
  const h = hex.replace("#", "");
  const ch = [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16) / 255).map((c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
  return 0.2126 * ch[0] + 0.7152 * ch[1] + 0.0722 * ch[2];
}

function darken(hex: string, amt: number): string {
  const h = hex.replace("#", "");
  const v = [0, 2, 4].map((i) => Math.round(parseInt(h.slice(i, i + 2), 16) * (1 - amt)));
  return "#" + v.map((x) => x.toString(16).padStart(2, "0")).join("");
}

/**
 * A team's color made usable as the UI accent on white: light colors (golds,
 * silvers, sky blues) are darkened until white text on them — and the color as
 * text on white — reaches ~4.5:1 contrast. Very dark colors pass as they are.
 */
export function accentColor(tri: string): string {
  let c = teamColor(tri).primary;
  for (let i = 0; i < 12 && (1.05 / (luminance(c) + 0.05)) < 4.5; i++) c = darken(c, 0.12);
  return c;
}

/** Lift a color's lightness (in HSL) while keeping its hue and saturation, so a navy becomes a bright blue rather than a grey. */
function lighten(hex: string, amt: number): string {
  const h = hex.replace("#", "");
  const [r, g, b] = [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16) / 255);
  const max = Math.max(r, g, b), min = Math.min(r, g, b);
  let hue = 0, sat = 0;
  const l = (max + min) / 2;
  if (max !== min) {
    const d = max - min;
    sat = l > 0.5 ? d / (2 - max - min) : d / (max + min);
    hue = max === r ? (g - b) / d + (g < b ? 6 : 0) : max === g ? (b - r) / d + 2 : (r - g) / d + 4;
    hue /= 6;
  }
  const L = Math.min(0.92, l + (1 - l) * amt);
  const S = Math.max(sat, sat > 0.15 ? 0.6 : sat); // keep colorful colors colorful
  const q = L < 0.5 ? L * (1 + S) : L + S - L * S, p = 2 * L - q;
  const f = (t: number) => { t = (t + 1) % 1; return t < 1 / 6 ? p + (q - p) * 6 * t : t < 1 / 2 ? q : t < 2 / 3 ? p + (q - p) * (2 / 3 - t) * 6 : p; };
  return "#" + [f(hue + 1 / 3), f(hue), f(hue - 1 / 3)].map((x) => Math.round(x * 255).toString(16).padStart(2, "0")).join("");
}
const contrast = (a: number, b: number) => (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
/** The panel color of the dark theme (boards): accents are measured against it. */
const BOARDS = "#16262e";

/**
 * A team's color as the accent on the dark theme: whichever of its two colors
 * stands out more on the panels, lightened until it reads as text there
 * (about 4.5:1). Returns the accent and the ink to put on it.
 */
export function accentOnDark(tri: string): { accent: string; on: string } {
  const { primary, secondary } = teamColor(tri);
  const bg = luminance(BOARDS);
  // white or near-black secondaries are too plain to be a club's accent
  const usable = (c: string) => { const l = luminance(c); return l > 0.02 && l < 0.85; };
  let c = [primary, secondary].filter(usable).sort((a, b) => contrast(luminance(b), bg) - contrast(luminance(a), bg))[0] ?? primary;
  for (let i = 0; i < 14 && contrast(luminance(c), bg) < 4.5; i++) c = lighten(c, 0.12);
  const lc = luminance(c);
  return { accent: c, on: contrast(lc, luminance("#0b161c")) >= contrast(lc, 1) ? "#0b161c" : "#ffffff" }; // whichever ink reads better on it
}

/** A team's color for a stripe or bar on the dark theme (dark navies and blacks lightened so they show). */
export function barColor(tri: string): string {
  const { primary, secondary } = teamColor(tri);
  const bg = luminance("#08121a");
  let c = [primary, secondary].filter((x) => luminance(x) > 0.02 && luminance(x) < 0.9).sort((a, b) => contrast(luminance(b), bg) - contrast(luminance(a), bg))[0] ?? primary;
  for (let i = 0; i < 10 && contrast(luminance(c), bg) < 3; i++) c = lighten(c, 0.12);
  return c;
}
