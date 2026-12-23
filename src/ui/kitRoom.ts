/** The clubs' uniforms, ready to wear: their logos loaded, the cloth drawn (kitArt.ts), and what was picked for a live game. */
import { kitOf, kitsOf, type Kit, type KitId } from "./kits.ts";
import { drawCrest, drawJersey, drawSheet, dressed, wearJson, wornUrl, type Drawable, type KitJson } from "./kitArt.ts";
import { teamColor } from "./teamColors.ts";
import { saveStorage } from "./saveStore.ts";

export interface Jerseys { home: KitId; away: KitId }
/** What's worn when nobody has picked: the home side in its own, the visitors in white. */
export const USUAL: Jerseys = { home: "home", away: "road" };

export const kitFor = (tri: string, id: KitId): Kit => kitOf(tri, id, teamColor(tri));

const logos = new Map<string, Promise<Drawable | null>>();
/** A club's big logo (public/logos/hd), or nothing if it won't load. */
function logo(tri: string): Promise<Drawable | null> {
  let p = logos.get(tri);
  if (!p) logos.set(tri, (p = new Promise((res) => {
    const img = new Image();
    img.onload = () => res(img);
    img.onerror = () => { logos.delete(tri); res(null); }; // (looked for again next time)
    img.src = `${import.meta.env.BASE_URL}logos/hd/${tri}.png`;
  })));
  return p;
}

/** A uniform for the 3D view. */
export const kitFor3D = (tri: string, id: KitId): Promise<KitJson> => dressed(kitFor(tri, id), kitFor(tri, "home"), logo(tri));

/** What the fans in the building wear: every jersey both clubs have, more of them in tonight's; and the picture of them all, when it's drawn. */
export function standsFor(home: string, away: string, now: Jerseys) {
  const of = (tri: string) => kitsOf(tri).map((id) => kitFor(tri, id)), h = of(home), a = of(away);
  return { wear: wearJson(h, a, now), url: () => wornUrl([...h, ...a], logo) };
}

/** Draws a jersey's picture. */
export async function paintJersey(el: HTMLCanvasElement, tri: string, id: KitId) {
  const k = kitFor(tri, id), l = await logo(tri);
  drawJersey(el, k, drawSheet(k), drawCrest(k, l));
}

const KEY = "nhl-gm-jerseys";
/** The jerseys picked for a game (the last one picked for: a live game can be picked up after a reload). */
export function pickedJerseys(game: string, home: string, away: string): Jerseys | null {
  try {
    const p = JSON.parse(saveStorage.getItem(KEY) ?? "null") as { game: string } & Jerseys | null;
    return p?.game === game && kitsOf(home).includes(p.home) && kitsOf(away).includes(p.away) ? { home: p.home, away: p.away } : null;
  } catch { return null; }
}
export function keepJerseys(game: string, j: Jerseys) { try { saveStorage.setItem(KEY, JSON.stringify({ game, ...j })); } catch { /* not saved: fine */ } }
