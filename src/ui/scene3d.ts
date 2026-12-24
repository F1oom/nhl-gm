/** What the 3D view is told about a game's building, clubs and players (Match3D.tsx and HighlightReel.tsx both set one up). */
import type { Role } from "../engine/choreo/choreo.ts";
import { skinOf } from "../engine/choreo/skin.ts";
import historyData from "../data/generated/history.json";
import type { KitJson } from "./kitArt.ts";
import { realRetired } from "./legacyOffice.ts";
import { teamByTri } from "./league.ts";
import { useGm } from "./store.ts";
import { teamColor } from "./teamColors.ts";

/** A club's banners: its Stanley Cups (the real ones, then any won in this league) and its retired numbers. */
export function bannersFor(tri: string) {
  const gm = useGm.getState();
  const real = (historyData as unknown as { champions: Record<string, string>; throughSeason: number });
  const cups = Object.entries(real.champions).filter(([, t]) => t === tri).map(([y]) => Number(y));
  for (const h of gm.history ?? []) if (h.champion === tri && h.year + 1 > real.throughSeason) cups.push(h.year + 1);
  const numbers = [...realRetired(tri).filter((r) => !r.upcoming).map((r) => ({ number: r.number, name: r.name })), ...(gm.numbers ?? []).filter((n) => n.tri === tri).map((n) => ({ number: n.number, name: n.name }))];
  const seen = new Set<number>();
  return [
    ...[...new Set(cups)].sort((a, b) => a - b).map((y) => ({ kind: "cup", top: "STANLEY CUP CHAMPIONS", big: String(y) })),
    ...numbers.filter((n) => !seen.has(n.number) && seen.add(n.number)).map((n) => ({ kind: "number", top: n.name.split(" ").slice(-1)[0], big: String(n.number) })),
  ].slice(0, 48);
}

const BASE = import.meta.env.BASE_URL;
/**
 * The clubs' logos for the 3D view. Unity won't fetch over plain http ("Insecure connection not allowed": the dev
 * server, a local copy), so on an http page each logo is fetched here and handed over as a blob URL (beta review
 * B-60). The desktop app and an https site pass the address as it is.
 */
const logoBlobs = new Map<string, string>();
const logoUrl = (tri: string) => logoBlobs.get(tri) ?? `${location.origin}${BASE}logos/hd/${tri}.png`; // (1024 px, made by scripts/visual/logos.mjs)
export async function prepLogos(tris: string[]) {
  if (location.protocol !== "http:") return;
  await Promise.all(tris.filter((t) => !logoBlobs.has(t)).map(async (t) => {
    try { const r = await fetch(`${BASE}logos/hd/${t}.png`); if (r.ok) logoBlobs.set(t, URL.createObjectURL(await r.blob())); } catch { /* no crest: fine */ }
  }));
}

/** A club as the 3D view wants it. */
export const clubFor3D = (tri: string, kit?: KitJson) => ({ tri, name: teamByTri(tri)?.name ?? tri, shortName: teamByTri(tri)?.short ?? tri, primary: teamColor(tri).primary, secondary: teamColor(tri).secondary, logo: logoUrl(tri), ...(kit ? { kit } : {}) });
/** A player or an official. */
export const roleFor3D = (r: Role, home: string) => { const s = skinOf(r.id, home); return { id: r.id, team: r.team === "REF" ? "ref" : r.team === home ? "home" : "away", kind: r.kind, number: r.number ?? -1, name: r.name, skin: s.tone, body: s.body ?? "" }; };
