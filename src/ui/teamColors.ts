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

const contrast = (a: number, b: number) => (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
/** The record book's surfaces (index.css): the slate page and the printed sheet, by day and by night. A club's colour is measured against them. */
const SLATE = "#c3cad1", SHEET = "#e6eaee", NIGHT = "#1b2126";
let night = false;
/** Dark mode's on (theme.ts): clubs' colours are lifted for the dark sheet instead of darkened for the pale one. */
export function setDarkPaper(on: boolean) { night = on; }

/** A colour brought up out of the dark until it stands out from `bg` by `min`: its hue kept, and a navy made a proper blue rather than a grey one. */
function lift(hex: string, bg: string, min: number): string {
  const b = luminance(bg);
  if (contrast(luminance(hex), b) >= min) return hex;
  const [L, x, y] = lab(hex), c = Math.hypot(x, y), h = Math.atan2(y, x), rich = c < 0.03 ? c : Math.max(c, 0.12);
  for (let l = L; l <= 1; l += 0.01) {
    const v = shade(l, rich, h);
    if (contrast(luminance(v), b) >= min) return v;
  }
  return "#ffffff";
}
/** OKLCH to hex, with as much of the chroma as a screen can show. */
function shade(l: number, c: number, h: number): string {
  for (; ; c -= 0.005) {
    const a = c * Math.cos(h), b = c * Math.sin(h);
    const L = (l + 0.3963 * a + 0.2158 * b) ** 3, M = (l - 0.1056 * a - 0.0639 * b) ** 3, S = (l - 0.0895 * a - 1.2915 * b) ** 3;
    const v = [4.0767 * L - 3.3077 * M + 0.231 * S, -1.2685 * L + 2.6098 * M - 0.3413 * S, -0.0042 * L - 0.7034 * M + 1.7076 * S];
    if (c > 0.005 && v.some((x) => x < -0.002 || x > 1.002)) continue;
    return "#" + v.map((x) => { const u = Math.max(0, Math.min(1, x)); return Math.round(255 * (u <= 0.0031308 ? u * 12.92 : 1.055 * u ** (1 / 2.4) - 0.055)).toString(16).padStart(2, "0"); }).join("");
  }
}

/**
 * Your club's primary colour as the app's accent, on the record book's paper (in dark mode a colour too dark to see is lifted instead):
 * - fill: the colour itself, for the main button, your row's tint and the marks that are yours;
 * - on: the ink that reads on that fill (white on a navy or a red, ink on a gold);
 * - text: the same hue darkened until it reads as text on the slate page (4.5:1), for links, your row's name and selected tabs.
 */
export function clubAccent(tri: string): { fill: string; on: string; text: string } {
  const fill = night ? lift(teamColor(tri).primary, NIGHT, 2.4) : teamColor(tri).primary;
  let text = night ? lift(fill, NIGHT, 5) : fill;
  for (let i = 0; i < 16 && !night && contrast(luminance(text), luminance(SLATE)) < 4.5; i++) text = darken(text, 0.1);
  return { fill, on: inkOn(fill), text };
}
/** The ink that reads on a colour: black on a gold, white on a navy or a red. */
const inkOn = (fill: string) => { const l = luminance(fill); return contrast(l, luminance("#101820")) >= contrast(l, 1) ? "#101820" : "#ffffff"; };

/** Another club's colour for a stripe, a bar, a dot on a shot map or its name in colour: whichever of its two colours is more its own, darkened (in dark mode, lifted) until it reads on the sheet. */
export function barColor(tri: string): string {
  const { primary, secondary } = teamColor(tri);
  const bg = luminance(SHEET);
  // white, near-white and near-black are too plain to tell clubs apart
  let c = [primary, secondary].find((x) => luminance(x) > 0.01 && luminance(x) < 0.7) ?? primary;
  if (night) return lift(c, NIGHT, 4.5);
  for (let i = 0; i < 16 && contrast(luminance(c), bg) < 4.5; i++) c = darken(c, 0.1);
  return c;
}

/** The broadcast's background (index.css --tv-bg), for a club's colour on the dark main menu. */
const TV_BG = "#0b0c0f";
function lighten(hex: string, amt: number): string {
  const h = hex.replace("#", "");
  const v = [0, 2, 4].map((i) => { const c = parseInt(h.slice(i, i + 2), 16); return Math.round(c + (255 - c) * amt); });
  return "#" + v.map((x) => x.toString(16).padStart(2, "0")).join("");
}
/** A club's primary colour made to show on the dark broadcast surfaces: navies and blacks are lifted toward white until they reach 3:1 against the background. */
export function darkAccent(tri: string): string {
  let c = teamColor(tri).primary;
  const bg = luminance(TV_BG);
  for (let i = 0; i < 16 && contrast(luminance(c), bg) < 3; i++) c = lighten(c, 0.08);
  return c;
}

const tvClubs = new Map<string, { fill: string; on: string; line: string }>();
/** A club on the broadcast's graphics: its colour as it is, the ink that reads on it, and the thin line beside it (its second colour, or white when that's too dark or too close to the first: the replay wipe's rule). */
export function tvClub(tri: string): { fill: string; on: string; line: string } {
  let c = tvClubs.get(tri);
  if (!c) {
    const { primary, secondary } = teamColor(tri), rgb = (h: string) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16) / 255);
    const a = rgb(primary), b = rgb(secondary), grey = b[0] * 0.299 + b[1] * 0.587 + b[2] * 0.114;
    c = { fill: primary, on: inkOn(primary), line: grey < 0.12 || a.reduce((t, v, i) => t + Math.abs(v - b[i]), 0) < 0.35 ? "#ffffff" : secondary };
    tvClubs.set(tri, c);
  }
  return c;
}

/** How far apart two colours look (OKLab distance: about 0.1 is plainly different). */
const lab = (hex: string) => {
  const [r, g, b] = [1, 3, 5].map((i) => { const v = parseInt(hex.slice(i, i + 2), 16) / 255; return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; });
  const l = Math.cbrt(0.4122 * r + 0.5363 * g + 0.0514 * b), m = Math.cbrt(0.2119 * r + 0.6807 * g + 0.1074 * b), s = Math.cbrt(0.0883 * r + 0.2817 * g + 0.63 * b);
  return [0.2105 * l + 0.7936 * m - 0.0041 * s, 1.978 * l - 2.4286 * m + 0.4506 * s, 0.0259 * l + 0.7828 * m - 0.8087 * s];
};
const apart = (a: string, b: string) => { const x = lab(a), y = lab(b); return Math.hypot(...x.map((v, i) => v - y[i])); };

/** The visitors' colour beside the home club's: their own, or when the two look alike (Vegas and Boston both come out brown) ink, or grey against a dark club. (In dark mode ink is pale.) */
export function visitorColor(home: string, away: string): string {
  const h = barColor(home);
  return [barColor(away), ...(night ? ["#e8edf2", "#87919b"] : ["#11161c", "#7b858f"])].find((c) => apart(h, c) >= 0.12) ?? barColor(away);
}
