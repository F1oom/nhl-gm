/**
 * How each player's skin is drawn in the 3D view, so he looks like himself.
 *
 * Five tones, from 0 (fair) to 4 (darkest). Every real player not listed here is fair. The tones were read from the
 * players' official NHL headshots (Dec 2026: all 841 on a roster, and the prospects who have one): the cheeks and forehead
 * were measured, then checked by eye, since a beard or the photo's light can fool the number. Wikipedia's lists of the
 * league's Black, Asian, Indigenous, Latin American and Middle Eastern players were the cross-check. No photo is kept.
 *
 * To fix a player: change his tone here (his id is in his NHL.com address). `body` picks one of the eight skater models
 * (a to h, scripts/blender/make_players.py) for a man whose tone alone would give him the wrong face.
 */
export interface Skin { tone: number; body?: string }

export const SKIN: Readonly<Record<number, Skin>> = {
  8478147: { tone: 4 }, // Bokondji Imama
  8485622: { tone: 4 }, // Harry Nansi
  8485351: { tone: 4 }, // Bill Zonnon
  8482124: { tone: 3 }, // Quinton Byfield
  8477407: { tone: 3 }, // Anthony Duclair
  8477495: { tone: 3 }, // Seth Jones
  8478434: { tone: 3 }, // Keegan Kolesar
  8481732: { tone: 3 }, // Andre Lee
  8480817: { tone: 3 }, // K'Andre Miller
  8483521: { tone: 3 }, // Noah Warren
  8485605: { tone: 3 }, // Shamar Moses
  8484876: { tone: 3 }, // Javon Moore
  8486031: { tone: 3 }, // Jaxon Cover
  8482888: { tone: 3 }, // Bryce Montgomery
  8478970: { tone: 2 }, // Jalen Chatfield
  8483448: { tone: 2 }, // Isaiah George
  8478413: { tone: 2 }, // Jordan Greenway
  8478472: { tone: 2 }, // Mathieu Joseph
  8477498: { tone: 2 }, // Darnell Nurse
  8482088: { tone: 2 }, // Justin Sourdif
  8481593: { tone: 2 }, // Jayden Struble
  8480851: { tone: 2 }, // Akil Thomas
  8483395: { tone: 2, body: "c" }, // Arshdeep Bains
  8482731: { tone: 2 }, // Tyson Hinds
  8484136: { tone: 2 }, // Max Sasson
  8486327: { tone: 2, body: "c" }, // Rylan Singh
  8483756: { tone: 2 }, // Jared Wright
  8485359: { tone: 2 }, // Malcolm Spence
  8484848: { tone: 2 }, // EJ Emery
  8485056: { tone: 2 }, // Ty Henry
  8484780: { tone: 2 }, // Cayden Lindstrom
  8485611: { tone: 2, body: "c" }, // Max Westergård
  8485360: { tone: 2 }, // Carter Amico
  8484486: { tone: 2 }, // Zaccharya Wisdom
  8486102: { tone: 2 }, // Tyus Sparks
  8485016: { tone: 2 }, // Blake Montgomery
  8485352: { tone: 2 }, // Kashawn Aitcheson
  8485363: { tone: 2 }, // Cameron Schmidt
  8484849: { tone: 2 }, // Lucas Van Vliet
  8482982: { tone: 1 }, // Jet Greaves
  8478057: { tone: 1 }, // Dakota Joshua
  8480860: { tone: 1 }, // Kevin Bahl
  8476879: { tone: 1 }, // Cody Ceci
  8484768: { tone: 1, body: "d" }, // Zayne Parekh
  8480027: { tone: 1, body: "d" }, // Jason Robertson
  8481582: { tone: 1, body: "d" }, // Nick Robertson
  8478399: { tone: 1 }, // Jonas Siegenthaler
  8477986: { tone: 1 }, // Brandon Montour
  8483736: { tone: 1 }, // Tyler Muszelik
  8485067: { tone: 1 }, // Parker Alcos
  8485354: { tone: 1, body: "d" }, // Simon Wang
  8483687: { tone: 1 }, // Marek Alscher
  8484470: { tone: 1 }, // Luke Coughlin
  8486326: { tone: 1 }, // Alofa Tunoa Ta'amu
  8483750: { tone: 1 }, // Jackson Dorrington
  8483461: { tone: 1 }, // Devin Kaplan
  8485045: { tone: 1 }, // Noah Powell
  8484795: { tone: 1 }, // Tij Iginla
  8482518: { tone: 1 }, // Lucas Mercuri
  8483680: { tone: 1 }, // George Fegaras
  8484864: { tone: 0, body: "d" }, // Kevin He
};

/** Invented players (draft classes, journeymen, depth and national-team fill-ins) have ids outside the NHL's own. */
const invented = (id: number) => id < 8_000_000 || id >= 8_900_000;
const roll = (n: number) => ((Math.imul(n ^ 0x2545f491, 2654435761) >>> 0) % 1000) / 1000;

/**
 * A man's skin. Invented players keep to the league's own mix (about one in twenty isn't fair), and so do the officials,
 * who change with the building they're in.
 */
export function skinOf(id: number, home = ""): Skin {
  if (id > 0 && !invented(id)) return SKIN[id] ?? { tone: 0 };
  const r = roll(id > 0 ? id : [...home].reduce((h, c) => h * 31 + c.charCodeAt(0), -id * 977));
  return { tone: r < 0.005 ? 4 : r < 0.017 ? 3 : r < 0.035 ? 2 : r < 0.05 ? 1 : 0 };
}
