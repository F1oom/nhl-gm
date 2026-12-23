/**
 * What every club wears: its home, road and alternate uniforms of 2026–27, stripe for stripe (kitArt.ts draws them,
 * for the 3D view and for the pictures you pick a jersey from).
 *
 * Colours are letters from the club's own list (`p`); "w" is always white. Stripes are written as you'd read them from the
 * top down, a letter and a width each, and end at the edge of the cloth: a hem of "y3 b3 y3 b4" is a gold stripe, a blue
 * one, a gold one, and four of blue down to the hem. Widths and heights are in the units of the drawings they were measured
 * from: about 94 from the hem to the shoulder, 90 from the cuff to the shoulder and 80 up a sock.
 */
export type KitId = "home" | "road" | "alt" | "remix" | "heritage" | "centennial";

export interface Crest {
  /** The club's logo (default), or a drawing of kitArt's. */
  draw?: string;
  /** Colours of the logo changed for others: "c8102e>w 041e42>r" ("-": cut out). */
  map?: string;
  /** Its size, in metres: the longer side. */
  size?: number;
  /** How far above the hem its middle is. */
  y?: number;
  /** The colour of the thin edge it's sewn on with. */
  edge?: string;
}

export interface KitSpec {
  body: string; hem?: string;
  /** How many of the hem's stripes, from the top, are a band across the chest that the back doesn't have (the number's there). */
  chest?: number;
  /** The sleeves, if they aren't the body's colour, and their stripes; `slant`: how much higher the stripes are on the inside of the arm. */
  arm?: string; cuff?: string; slant?: number;
  /** The socks, if they aren't the body's colour, and their stripes. */
  leg?: string; sock?: string;
  /** The shoulders: a colour, the height it comes down to, and the lines under it. */
  yoke?: [string, number, string?];
  /** The breezers, the stripes down their sides (from the outside in) and round the bottom. */
  pants: string; side?: string; knee?: string;
  helmet: string; gloves: string;
  /** The collar and its edge. */
  collar: string;
  /** The numbers and their outline; the same on the sleeves, unless they're different there; the name; the strip it's sewn on. */
  num: string; arms?: string; name?: string; plate?: string;
  /** How much lower than usual the numbers are on the sleeves. */
  drop?: number;
  crest?: Crest;
  /** Something only this one has (kitArt.ts). */
  art?: string;
}

type Club = { p: Record<string, string>; kits: Partial<Record<KitId, KitSpec>> };

const CLUBS: Record<string, Club> = {
  ANA: { p: { o: "cf4520", k: "1e1c1b", t: "b79357", g: "008447", p: "2f186d", y: "f3c75e" }, kits: {
    home: { body: "o", hem: "k4 w4 t4 k4", cuff: "k4 w4 t4 k36", slant: 9, sock: "k4 w4 t4 k22", pants: "o", side: "w2 k2", helmet: "o", gloves: "k", collar: "kk", num: "wt" },
    road: { body: "w", yoke: ["o", 83], hem: "k4 w4 t4 o4", cuff: "k4 w4 t4 o36", slant: 9, sock: "k4 w4 t4 o22", pants: "o", side: "w2 k2", helmet: "w", gloves: "k", collar: "ko", num: "ot", name: "k" },
    remix: { body: "g", hem: "k4 p4 y6 p2", cuff: "k3 p4 y4 p36", slant: 9, sock: "k2 p4 y7 p4 k2 g22", pants: "p", side: "y2", helmet: "p", gloves: "p", collar: "py", num: "yp", crest: { map: "000000>p fc4c02>y b09862>y ffffff>w" } },
  } },
  BOS: { p: { k: "191816", y: "ffb81c", b: "593228", c: "fff2d8" }, kits: {
    home: { body: "k", hem: "y6 k2 w5 k2 y5", cuff: "y6 k2 w5 k2 y6 k28", sock: "y6 k2 w5 k2 y6 k22", pants: "k", helmet: "k", gloves: "k", collar: "kk", num: "yw", name: "w" },
    road: { body: "w", hem: "y6 k2 w5 k2 y5", cuff: "y6 k2 w5 k2 y6 w5 k23", sock: "y6 k2 w5 k2 y6 w22", pants: "k", helmet: "w", gloves: "k", collar: "kw", num: "ky", name: "k", crest: { map: "ffb81c>k 000000>y ffffff>w" } },
    remix: { body: "b", hem: "c2 y8 b5", cuff: "c2 y6 b7 c2 y6 b28", sock: "c2 y6 b7 c2 y6 b22", pants: "b", helmet: "y", gloves: "b", collar: "bc", num: "yc", name: "c", crest: { draw: "bruins", size: 0.34, y: 58 } },
  } },
  BUF: { p: { b: "003087", y: "ffb81c", k: "191816", r: "c00000", s: "b1b6ba", t: "ebbc60" }, kits: {
    home: { body: "b", hem: "y3 w1 b3 y5 b3 w1 y3 b4", cuff: "y3 w1 b3 y5 b3 w1 y3 b28", sock: "y4 w1 b3 y5 b3 w1 y4 b22", pants: "b", side: "y1", helmet: "b", gloves: "b", collar: "bb", num: "wy" },
    road: { body: "w", yoke: ["b", 82, "y3"], hem: "y3 w3 b6 w3 y3 w5", cuff: "b3 w3 y6 w3 b3 w21 b8", sock: "b4 w4 y6 w4 b4 w21", pants: "b", side: "y1", helmet: "w", gloves: "b", collar: "bb", num: "by" },
    alt: { body: "k", cuff: "w10 r7 s10", slant: 15, sock: "w8 r8 s8 k21", pants: "k", helmet: "k", gloves: "k", collar: "kk", num: "wr", art: "swoosh", crest: { map: "003087>k ffb81c>r ffffff>w" } },
    remix: { body: "b", hem: "t3 b1 w7 b1 t3 b4", cuff: "t3 b1 w8 b1 t4 b30", sock: "t4 b1 w11 b1 t4 b22", pants: "b", side: "y1", helmet: "b", gloves: "b", collar: "bb", num: "wt", crest: { map: "003087>b ffb81c>t ffffff>w" } },
  } },
  CAR: { p: { r: "c8102e", k: "1e1d1a", g: "414e56", s: "a2aaad", n: "303d46" }, kits: {
    home: { body: "k", yoke: ["g", 84, "r3"], hem: "r8", cuff: "r10 k3 r5 k29", sock: "r10 k4 r6 k23", pants: "k", helmet: "k", gloves: "k", collar: "kr", num: "wr", crest: { draw: "flag", size: 0.36 } },
    road: { body: "w", yoke: ["w", 78], hem: "r7 k8 w5", arm: "r", cuff: "k18 w29", slant: -8, sock: "r18 k18 w13", pants: "r", helmet: "r", gloves: "r", collar: "rw", num: "kr", arms: "kk", crest: { map: "ffffff>k 000000>k c8102e>r a2aaad>r", size: 0.36 } },
    alt: { body: "r", hem: "k3 w4 r7 w4 k8", cuff: "k3 w4 r7 w4 k28", sock: "k3 w4 r7 w4 k24", pants: "r", helmet: "r", gloves: "r", collar: "kr", num: "wk", crest: { size: 0.36 } },
    remix: { body: "n", hem: "s3 k3 r9 n1", cuff: "r10 k2 s4 n29", sock: "r10 k4 s6 n23", pants: "k", helmet: "k", gloves: "k", collar: "rn", num: "ws", crest: { size: 0.36, edge: "w" } },
  } },
  CBJ: { p: { n: "041e42", r: "c8102e", s: "a4a9ad", c: "eee2c7", b: "246294", m: "8b9498", d: "07132e", g: "989c9f", e: "0d58a8" }, kits: {
    home: { body: "n", yoke: ["n", 86, "w1 r1"], hem: "w1 r2", cuff: "r2", sock: "r2 w2 n14 w2 r2 n26", pants: "r", helmet: "n", gloves: "n", collar: "rn", num: "wr", art: "cbj", crest: { size: 0.32 } },
    road: { body: "w", yoke: ["n", 86, "w1 r1"], arm: "n", hem: "n2 r1", cuff: "r2", sock: "r2 w2 n14 w2 r2 w26", pants: "n", helmet: "w", gloves: "n", collar: "rn", num: "nr", arms: "wr", art: "cbj", crest: { size: 0.32 } },
    alt: { body: "n", yoke: ["c", 79, "b2"], hem: "c4 m2 b5 m2 c4 n2", cuff: "c4 m2 b5 m2 c4 n26 c2", sock: "c6 m2 b6 m2 c6 n25", pants: "n", side: "c3", helmet: "n", gloves: "n", collar: "bb", num: "cm", crest: { draw: "cannon", size: 0.29 } },
    remix: { body: "g", hem: "w2 e4 d7 g1", arm: "d", cuff: "e4 w2 g31 e3 d8", sock: "w3 e4 d8 e4 w3 g25", pants: "d", helmet: "d", gloves: "d", collar: "de", num: "wd", yoke: ["g", 76], crest: { size: 0.32, map: "041e42>d c8102e>e a4a9ad>g ffffff>w" } },
  } },
  CGY: { p: { r: "c8102e", y: "f1be48", d: "aa0b00", t: "deb237", k: "1e1c1b" }, kits: {
    home: { body: "r", hem: "y5 d2 w5 d2 y5", cuff: "y3 r2 w6 r2 y3 r27", sock: "y5 r2 w8 r2 y5 r26", pants: "r", side: "y1 w1", helmet: "r", gloves: "r", collar: "yr", num: "wy", crest: { map: "ce1126>w c8102e>w f1be48>y ffffff>r" } },
    road: { body: "w", yoke: ["r", 80], hem: "r2 y3 r9 y3 r2", cuff: "r2 y3 r10 y3 r2 w25", sock: "r2 y5 r12 y5 r2 w24", pants: "r", side: "y1 w1", helmet: "w", gloves: "r", collar: "yr", num: "ry" },
    remix: { body: "r", hem: "w3 r2 t13", cuff: "w3 r2 t6 r2 w3 r27", sock: "w5 r2 t8 r2 w5 r26", pants: "r", side: "t1 w2", helmet: "r", gloves: "r", collar: "wt", num: "wt", art: "dip", crest: { map: "ce1126>t c8102e>t f1be48>w ffffff>r" } },
    heritage: { body: "r", hem: "k2 w2 y2 k16", cuff: "k4 w4 y4 k24", slant: 20, sock: "k3 y3 w3 k18 r21", pants: "k", helmet: "k", gloves: "k", collar: "kk", num: "ky", art: "vee", crest: { map: "ce1126>k c8102e>k f1be48>y ffffff>r", edge: "w" } },
  } },
  CHI: { p: { r: "cf0a2c", k: "121212", g: "006e38", c: "ece8dc" }, kits: {
    home: { body: "r", hem: "w3 k3 w3 k3 w4", cuff: "w3 k3 w3 r34", sock: "w4 k4 w4 k4 w4 r28", pants: "k", side: "r2 w1", helmet: "k", gloves: "k", collar: "kw", num: "wk", crest: { size: 0.33 } },
    road: { body: "w", hem: "k3 w3 r3 w3 k3 w4", cuff: "k3 w3 r3 w3 k3 w24 k7", sock: "k4 w4 r4 w4 k4 w28", pants: "k", side: "r2 w1", helmet: "w", gloves: "k", collar: "kr", num: "kr", crest: { size: 0.33 } },
    alt: { body: "k", hem: "r3 k3 w3 k3 r3 k4", cuff: "r3 k3 w3 k3 r3 k24 r7", sock: "r4 k4 w4 k4 r4 k28", pants: "k", side: "r2 w1", helmet: "k", gloves: "k", collar: "wr", num: "wr", crest: { size: 0.33 } },
    remix: { body: "g", hem: "c3 k3 c3 k3 c4", cuff: "c3 k3 c3 k3 c3 g31", sock: "c4 k4 c4 k4 c4 g28", pants: "k", side: "g2 c1", helmet: "k", gloves: "k", collar: "kk", num: "ck", crest: { size: 0.33 } },
  } },
  COL: { p: { m: "6f263d", b: "236192", s: "a2aaad", n: "041e42", l: "5c98c7", d: "1e4f7e", k: "000000" }, kits: {
    home: { body: "m", yoke: ["b", 87, "s3"], arm: "b", sock: "s14 b34", pants: "b", helmet: "b", gloves: "b", collar: "bs", num: "wb", arms: "wm", art: "peaks", crest: { size: 0.33 } },
    road: { body: "w", yoke: ["m", 87, "s3"], arm: "m", sock: "b10 s10 m28", pants: "b", helmet: "w", gloves: "b", collar: "bm", num: "mb", arms: "wb", art: "peaks", crest: { size: 0.33 } },
    alt: { body: "n", yoke: ["w", 76], hem: "w4", cuff: "w5 m36", sock: "w6 m37", pants: "n", side: "w2", knee: "w2", helmet: "n", gloves: "n", collar: "nw", num: "wn", crest: { draw: "peakC", size: 0.31 } },
    remix: { body: "w", hem: "s4", arm: "d", cuff: "l4 s4 l4 w30", sock: "l6 d6 l6 d31", pants: "d", helmet: "d", gloves: "d", collar: "lw", num: "dl", arms: "wl", yoke: ["w", 76], crest: { draw: "bigC", size: 0.28 } },
  } },
  DAL: { p: { g: "006847", k: "262423", s: "a7a8aa", l: "45f764" }, kits: {
    home: { body: "g", hem: "w5 k6 w8", cuff: "w5 k6 w5 g31", sock: "w6 k7 w6 g23", pants: "k", side: "w1", helmet: "k", gloves: "k", collar: "kw", num: "ww", crest: { size: 0.33 } },
    road: { body: "w", yoke: ["g", 77], hem: "k5 w5 g5 w5", cuff: "k5 w5 g5 w31", sock: "k6 w5 g6 w24", pants: "k", side: "w1", helmet: "w", gloves: "k", collar: "kw", num: "gg", crest: { size: 0.33 } },
    alt: { body: "k", cuff: "w3 s3 g39", slant: 16, sock: "w12 g13 k18", pants: "k", side: "k2 g1", helmet: "k", gloves: "k", collar: "gk", num: "wg", art: "star", crest: { draw: "stars", size: 0.34, y: 62 } },
    remix: { body: "w", hem: "l3 k7 l3", cuff: "l2 k7 l2 w3 l2 k7 l2 w27", sock: "l2 k7 l2 w4 l2 k7 l2 w22", pants: "k", side: "l1", helmet: "w", gloves: "k", collar: "kl", num: "kl", crest: { map: "000000>k ffffff>l a2aaad>k 006847>l 8f8f8c>k", size: 0.33 } },
  } },
  DET: { p: { r: "ce1126", c: "f4e0c3" }, kits: {
    home: { body: "r", hem: "w8", cuff: "w9 r34", sock: "w18 r23", pants: "r", side: "w1", helmet: "r", gloves: "r", collar: "rr", num: "ww", crest: { size: 0.36, edge: "w" } },
    road: { body: "w", yoke: ["w", 78], hem: "r9 w7", arm: "r", cuff: "w9 r34", sock: "r18 w23", pants: "r", side: "w1", helmet: "w", gloves: "r", collar: "rr", num: "rr", arms: "ww", crest: { size: 0.36 } },
    centennial: { body: "r", hem: "c3 r3 c2 r2 c1 r2 c2 r3 c3 r4", cuff: "c3 r3 c2 r2 c1 r2 c2 r3 c3 r29", sock: "c3 r3 c2 r2 c1 r2 c2 r3 c3 r22", pants: "r", helmet: "r", gloves: "b", collar: "rr", num: "cc", crest: { size: 0.36, map: "ce1126>r ffffff>c", edge: "c" } },
    remix: { body: "r", hem: "w8", cuff: "w11 r22 w12", sock: "w18 r23", pants: "r", side: "w1", helmet: "r", gloves: "r", collar: "wr", num: "ww", crest: { draw: "hockeytown", size: 0.38, y: 55 } },
  } },
  EDM: { p: { b: "00257a", o: "ff4c00", c: "f9ecd9", n: "032863", k: "1e1c1b", s: "6d6a6a", d: "ef5d02" }, kits: {
    home: { body: "b", yoke: ["o", 80, "w2"], hem: "w3 b3 o3 b3 w3 b4", cuff: "w3 b3 o3 b3 w3 o26", sock: "w3 b3 o3 b3 w3 b27", pants: "b", side: "o2 w2", helmet: "b", gloves: "b", collar: "wo", num: "ow", name: "w" },
    road: { body: "w", yoke: ["b", 80, "o2"], hem: "b3 w3 o3 w3 b3 w4", cuff: "b3 w3 o3 w3 b3 w26", sock: "b3 w3 o3 w3 b3 w27", pants: "b", side: "o2 w2", helmet: "w", gloves: "b", collar: "ob", num: "bo", name: "b" },
    alt: { body: "c", yoke: ["n", 87, "o3 n4"], hem: "o4 n10 o4 c6", cuff: "o4 n12 o4 c29", sock: "o4 n11 o4 c23", pants: "n", helmet: "n", gloves: "n", collar: "nn", num: "no", name: "n", crest: { draw: "oilers", size: 0.36 } },
    remix: { body: "k", hem: "d3 s2 k5 s2 d3 k4", cuff: "d3 s2 k8 s2 d3 k27", sock: "d3 s2 k10 s2 d3 k22", pants: "k", helmet: "k", gloves: "k", collar: "kd", num: "ds", name: "d", crest: { map: "041e42>d 00205b>d ff4c00>k ffffff>k" } },
  } },
  FLA: { p: { r: "c8102e", n: "041e42", t: "b9975b", p: "ff5e8e", o: "ffa669", y: "ffd428" }, kits: {
    home: { body: "r", hem: "t2 w22 t2 r27 n2", chest: 4, cuff: "t3 w21 t3 r22", sock: "t2 w19 t2 r25", pants: "n", helmet: "n", gloves: "n", collar: "nn", num: "wt", crest: { draw: "panthers", size: 0.33 } },
    road: { body: "w", hem: "t2 r22 t2 w27 n2", chest: 4, cuff: "t3 r21 t3 w22", sock: "t2 r19 t2 w25", pants: "n", helmet: "w", gloves: "n", collar: "nn", num: "nt", crest: { size: 0.33 } },
    remix: { body: "p", yoke: ["n", 86, "y2 o3"], hem: "o6 y5 n5", cuff: "o5 y4 n39", slant: 14, sock: "o6 y6 n21", pants: "n", side: "o1", helmet: "n", gloves: "n", collar: "nn", num: "ny", arms: "yn", art: "dip", crest: { draw: "palm", size: 0.31 } },
  } },
  LAK: { p: { k: "111111", s: "a2aaad", v: "53256a", y: "f9cf46" }, kits: {
    home: { body: "k", hem: "s3 w13 s3 k5", cuff: "s3 w13 s3 k27", sock: "s3 w13 s3 k22", pants: "k", helmet: "k", gloves: "k", collar: "wk", num: "sw", name: "w", crest: { size: 0.36 } },
    road: { body: "w", hem: "s3 k13 s3 w5", cuff: "s3 k13 s3 w27", sock: "s3 k13 s3 w22", pants: "k", helmet: "w", gloves: "k", collar: "kw", num: "ks", crest: { size: 0.36 } },
    alt: { body: "k", hem: "s12 k6", cuff: "s12 k32", sock: "s14 k24", pants: "k", helmet: "s", gloves: "k", collar: "kk", num: "ss", crest: { draw: "crown", size: 0.34 } },
    remix: { body: "v", hem: "y4 w2 k9 v7", cuff: "y3 w2 k10 w2 y3 v27", sock: "y4 w2 k9 w2 y4 v21", pants: "k", side: "v1 y1", helmet: "k", gloves: "k", collar: "yk", num: "ky", crest: { map: "111111>w 000000>w a2aaad>k ffffff>y", size: 0.36 } },
  } },
  MIN: { p: { g: "024731", c: "ddcba4", r: "a6192e", e: "008348", y: "f6ae2a", k: "141414", j: "037d3e", m: "2a2a2a" }, kits: {
    home: { body: "g", hem: "c21 g31 c2", chest: 2, cuff: "c3 r3 c10 g31", sock: "c3 r3 c15 g27", pants: "g", helmet: "g", gloves: "g", collar: "cg", num: "cc", crest: { size: 0.36, y: 52, edge: "c" } },
    road: { body: "w", yoke: ["g", 82], hem: "g3 w3 g9 w4", cuff: "g3 w3 g10 w24", sock: "g3 w3 g16 w26", pants: "g", helmet: "w", gloves: "g", collar: "rg", num: "rg", name: "g", crest: { size: 0.36 } },
    alt: { body: "e", yoke: ["w", 85, "y4"], hem: "y6 w4", cuff: "y8 w7 e31", sock: "y8 w7 e27", pants: "e", helmet: "e", gloves: "e", collar: "ye", num: "wy", crest: { size: 0.36, map: "154734>e 024731>e a6192e>y eaaa00>y ddcba4>w ffffff>w" } },
    remix: { body: "k", hem: "j4 w4 k4", cuff: "w2 m10 j4 w4 k27", sock: "j5 w5 k31", pants: "k", side: "w1", helmet: "k", gloves: "k", collar: "jk", num: "kw", name: "w", crest: { size: 0.36, map: "154734>k 024731>k a6192e>j eaaa00>j ddcba4>w ffffff>w" } },
  } },
  MTL: { p: { r: "af1e2d", b: "192168", s: "c9ccd2" }, kits: {
    home: { body: "r", hem: "w3 b17 w3 r29 w3 b3 r3", chest: 4, cuff: "w3 b10 w3 r29", sock: "w4 b10 w4 r23", pants: "b", side: "r3 w2", helmet: "b", gloves: "b", collar: "wb", num: "wb", crest: { size: 0.34, y: 49, edge: "w" } },
    road: { body: "w", yoke: ["r", 84], hem: "r3 w4 b3 w3", cuff: "r11", sock: "r5 w8 b5 w22", pants: "b", side: "r3 w2", helmet: "w", gloves: "b", collar: "wb", num: "br", crest: { size: 0.34 } },
    remix: { body: "w", yoke: ["w", 86, "r2"], hem: "r3 w5", cuff: "r3 w2 b3 w38", sock: "r3 w3 b3 w24", pants: "r", side: "w2", helmet: "r", gloves: "r", collar: "rw", num: "rr", crest: { size: 0.34, map: "af1e2d>w 192168>s ffffff>w", edge: "r" } },
  } },
  NJD: { p: { r: "ce1126", k: "191919" }, kits: {
    home: { body: "r", yoke: ["k", 81], hem: "k1", cuff: "w5 k6 w5 r26", sock: "w5 k7 w5 r26", pants: "k", helmet: "k", gloves: "k", collar: "kr", num: "wk", crest: { size: 0.32 } },
    road: { body: "w", yoke: ["k", 81], hem: "k1", cuff: "r5 k6 r5 w26", sock: "r5 k7 r5 w26", pants: "k", helmet: "w", gloves: "k", collar: "kr", num: "rk", crest: { size: 0.32 } },
    remix: { body: "k", hem: "r3", cuff: "r5 k6 r5 k26", sock: "r5 k7 r5 k26", pants: "k", helmet: "k", gloves: "k", collar: "kk", num: "rk", crest: { size: 0.32, map: "ce1126>r ffffff>- 000000>-" } },
  } },
  NSH: { p: { y: "ffb81c", n: "041e42", d: "001951" }, kits: {
    home: { body: "y", hem: "w3 n10", cuff: "w2 n33", slant: 13, sock: "w3 n40", pants: "n", side: "y5", helmet: "y", gloves: "n", collar: "ny", num: "nw", crest: { size: 0.4, edge: "w" } },
    road: { body: "w", yoke: ["y", 82, "n2"], hem: "n3 y10", cuff: "n2 y33", slant: 13, sock: "n3 y14 w26", pants: "n", side: "y5", helmet: "w", gloves: "n", collar: "yn", num: "ny", crest: { size: 0.4 } },
    remix: { body: "d", hem: "y4 d2 y4 d4", sock: "y6 d2 y6 d26", pants: "d", side: "d3 y2", helmet: "d", gloves: "d", collar: "dd", num: "yw", art: "filigree", crest: { size: 0.37, map: "041e42>d ffb81c>y ffffff>y", edge: "w" } },
  } },
  NYI: { p: { b: "00539b", o: "f47d30", n: "001b45", l: "7ca4bd" }, kits: {
    home: { body: "b", hem: "o9 b2 w7", cuff: "o14 b3 w25", sock: "o17 w5 b26", pants: "b", side: "o2 w1", helmet: "b", gloves: "b", collar: "oo", num: "wo", crest: { size: 0.31, edge: "w" } },
    road: { body: "w", hem: "b9 w2 o7", cuff: "b14 w3 o25", sock: "b6 w3 o14 w26", pants: "b", side: "o2 w1", helmet: "w", gloves: "b", collar: "bb", num: "bo", crest: { size: 0.31 } },
    remix: { body: "w", yoke: ["n", 78], cuff: "l7 o5 n29", slant: -5, sock: "l8 o6 n26", pants: "n", helmet: "n", gloves: "n", collar: "no", num: "no", art: "wave", crest: { size: 0.31, map: "00539b>n f47d30>o ffffff>w", edge: "l" } },
  } },
  NYR: { p: { b: "0038a8", r: "ce1126", n: "000040", s: "c7c7c7" }, kits: {
    home: { body: "b", hem: "w4 r5 w8", cuff: "w4 r5 w4 b31", sock: "w3 r10 w3 b25", pants: "r", side: "w1 b1 w1", knee: "b1 w1 b2 w1 b1", helmet: "b", gloves: "b", collar: "bb", num: "rw", name: "w", crest: { draw: "rangers:rw", size: 0.48, y: 52 } },
    road: { body: "w", yoke: ["w", 92, "b3 w1 r3 w1 b3"], hem: "b4 w1 r4 w1 b4 w4", cuff: "b4 w1 r4 w1 b4 w21 b9", sock: "b5 w1 r5 w1 b5 w24", pants: "r", side: "w1 b1 w1", knee: "b1 w1 b2 w1 b1", helmet: "w", gloves: "b", collar: "rr", num: "br", name: "b", crest: { draw: "rangers:br", size: 0.48, y: 52 } },
    remix: { body: "n", hem: "s3 r6 s3 n5", cuff: "s4 r10 s4 n34", sock: "s3 r10 s3 n25", pants: "r", side: "w1 b1 w1", knee: "b1 w1 b2 w1 b1", helmet: "n", gloves: "n", collar: "nn", num: "rs", name: "s", crest: { draw: "newyork:rs", size: 0.47, y: 50 } },
  } },
  OTT: { p: { r: "c8102e", k: "141414", t: "b9975b", y: "ba8f17" }, kits: {
    home: { body: "k", hem: "r10", cuff: "r4 k16 r4 k31", slant: -4, sock: "r3 k13 r3 k29", pants: "k", helmet: "k", gloves: "k", collar: "rr", num: "wr", drop: 13, crest: { size: 0.34, edge: "w" } },
    road: { body: "w", hem: "r10", cuff: "r4 k16 r4 w31", slant: -4, sock: "r3 k13 r3 w29", pants: "k", helmet: "w", gloves: "k", collar: "rr", num: "kr", arms: "wr", drop: 13, crest: { size: 0.34 } },
    alt: { body: "r", yoke: ["k", 75], hem: "y3 k7", cuff: "y3 k15 y3 r32", slant: -3, sock: "y3 k13 y3 r29", pants: "k", side: "k1 y2", helmet: "k", gloves: "k", collar: "kk", num: "ky", crest: { size: 0.34, map: "c8102e>r c52032>r b9975b>y c2912c>y 000000>k ffffff>w" } },
    remix: { body: "k", hem: "r1 t3 k5", cuff: "r1 t3 k15 t3 r1 k26 r1 t2", slant: -3, sock: "r1 t3 k13 t3 r1 k28", pants: "k", side: "k1 t2", helmet: "k", gloves: "k", collar: "rk", num: "tr", crest: { size: 0.34, map: "c8102e>k c52032>k b9975b>t c2912c>t 000000>k ffffff>t", edge: "t" } },
  } },
  PHI: { p: { o: "f74902", k: "191816", g: "5a5a5e", c: "efe3c9" }, kits: {
    home: { body: "o", yoke: ["w", 80], hem: "k7", arm: "w", cuff: "k17", slant: -2, sock: "w18 o23", pants: "k", helmet: "k", gloves: "k", collar: "kk", num: "wk", arms: "kk", name: "k", plate: "w", art: "phi", crest: { size: 0.36, edge: "w" } },
    road: { body: "w", yoke: ["o", 80], hem: "k7", arm: "o", cuff: "k17", slant: -2, sock: "o18 w23", pants: "k", helmet: "w", gloves: "k", collar: "kk", num: "ok", arms: "ww", name: "k", plate: "w", art: "phi", crest: { size: 0.36 } },
    remix: { body: "g", hem: "o1 k1 o1 k1 o1 k5 o1 k1 o1 g6", cuff: "o1 k1 o1 k5 o1 k5 o1 k1 o1 k1 o1 g28", sock: "o1 k1 o1 k5 o1 k5 o1 k1 o1 k1 o1 g22", pants: "k", helmet: "k", gloves: "k", collar: "ok", num: "oc", name: "c", crest: { size: 0.36, edge: "c" } },
  } },
  PIT: { p: { k: "0c0c0c", y: "ffb81c", n: "00043d", l: "7bb2e1" }, kits: {
    home: { body: "k", yoke: ["k", 78], hem: "w7 k5 y5", arm: "y", cuff: "k6 w6 y6 k24", sock: "y4 k4 w4 k4 y4 k26", pants: "k", side: "y2 w1", helmet: "k", gloves: "k", collar: "yk", num: "wy", arms: "kw", crest: { size: 0.34, edge: "w" } },
    road: { body: "w", yoke: ["w", 78], hem: "y5 w5 k5 y5", arm: "y", cuff: "k6 w6 y6 k24", sock: "k4 w4 y4 w4 k4 w26", pants: "k", side: "y2 w1", helmet: "w", gloves: "k", collar: "kw", num: "ky", arms: "kw", crest: { size: 0.34 } },
    alt: { body: "y", hem: "k7 y5", cuff: "k4 y6 k4 y6 k4 y21", sock: "k12 y26", pants: "k", side: "y2 w1", helmet: "y", gloves: "k", collar: "yk", num: "kw", name: "k", crest: { size: 0.32, map: "ffb81c>- fcb514>- 000000>k ffffff>w", edge: "w" } },
    remix: { body: "n", yoke: ["l", 81, "n2 y1"], hem: "y1 n2 l5", cuff: "y1 l5 n1 y1 n5 y1 l4 n1 y1 n21", sock: "y1 l5 n1 y1 n5 y1 l5 n1 y1 n27", pants: "n", side: "y1", helmet: "n", gloves: "n", collar: "yl", num: "ly", name: "l", crest: { size: 0.34, map: "ffb81c>y fcb514>y 000000>n ffffff>l", edge: "y" } },
  } },
  SEA: { p: { n: "001628", i: "99d9d9", b: "68a2b9", r: "c8102e", k: "1e1d1a", c: "efe3c9", d: "000e23", e: "688c9e" }, kits: {
    home: { body: "n", hem: "r1 n2 b1 i5", cuff: "i12 b6 n3 r1 n28", sock: "i12 b6 n3 r1 n20", pants: "n", helmet: "n", gloves: "n", collar: "nn", num: "ib", crest: { size: 0.33 } },
    road: { body: "w", hem: "n3 r1 n3 i5", cuff: "i12 b6 n3 r1 n28", sock: "i12 b6 n3 r1 n20", pants: "n", helmet: "w", gloves: "n", collar: "ww", num: "nb", crest: { size: 0.33 } },
    alt: { body: "k", hem: "r2", cuff: "e1 k2 e1 k2 e1 k2 e1 k2 b1 k2 b1 k2 i1 k2 i1 k3 r3 k26", sock: "e1 k2 e1 k2 e1 k2 e1 k2 b1 k2 b1 k2 i1 k2 i1 k3 r3 k18", pants: "k", helmet: "k", gloves: "k", collar: "rk", num: "ki", name: "i", crest: { size: 0.33, map: "001628>k 99d9d9>k 68a2b9>i c8102e>r e9072b>r", edge: "i" } },
    remix: { body: "d", hem: "i3 d5 c7", cuff: "i3 d5 c8 d34", sock: "i2 d5 c10 d24", pants: "n", helmet: "n", gloves: "n", collar: "dd", num: "cc", crest: { draw: "anchor", size: 0.36 } },
  } },
  SJS: { p: { t: "006d75", k: "1e1c1b", d: "2d2d2d", a: "01a6b7", s: "807f84", p: "d79ca8" }, kits: {
    home: { body: "t", hem: "k4 w3 t6 w3 k4 t1", cuff: "k4 w3 t6 w3 k4 t22", sock: "k5 w4 t5 w4 k5 t25", pants: "t", side: "w1 k1", helmet: "t", gloves: "t", collar: "kk", num: "wk", crest: { size: 0.38, edge: "w" } },
    road: { body: "w", hem: "t4 k3 w6 k3 t4 w1", cuff: "t4 k3 w6 k3 t4 w22", sock: "t5 k4 w5 k4 t5 w25", pants: "t", side: "w1 k1", helmet: "t", gloves: "t", collar: "kk", num: "kt", crest: { size: 0.38 } },
    alt: { body: "k", hem: "t2 k3 w6 k3 t2 d1 t1 d1 t1 d1", cuff: "w4 k3 t6 k3 w4 k1 t1 d1 t1 d1 t1 d1 t1 d1 t1 d1 t1 d10", sock: "w5 d4 t5 d4 w5 k2 t1 d2 t1 d2 t1 d2 t1 d2 t1 d7", pants: "k", side: "t1 w1", helmet: "k", gloves: "k", collar: "kt", num: "wt", crest: { draw: "fin", size: 0.31 } },
    remix: { body: "a", hem: "s3 w3 k5", cuff: "s5 p2 w3 k31", leg: "k", sock: "w3 p3 s6 a25", pants: "k", helmet: "k", gloves: "k", collar: "kw", num: "wk", crest: { size: 0.38, map: "006d75>a 000000>k ffffff>w ea7200>s e57200>s", edge: "w" } },
  } },
  STL: { p: { b: "0065bd", y: "f6ae2a", n: "011b3c", d: "0031ad", k: "191816", s: "c7c7c7", l: "0071b9" }, kits: {
    home: { body: "b", hem: "w3 b2 y6 b2 w2", cuff: "w3 b2 y6 b2 w3 b30", sock: "w3 b2 y6 b2 w3 b26", pants: "b", helmet: "b", gloves: "b", collar: "yb", num: "yy", name: "w", crest: { size: 0.34, map: "002f87>b 0072ce>b fcb514>y ffb81c>y ffffff>y" } },
    road: { body: "w", yoke: ["b", 88, "w2 b2 y3 b2"], hem: "b3 y7 b3 w7", cuff: "b3 y7 b3 w32", sock: "b3 y8 b3 w26", pants: "b", helmet: "w", gloves: "b", collar: "yb", num: "bb", crest: { size: 0.34 } },
    alt: { body: "d", yoke: ["n", 84, "y2 w2"], hem: "w5 d2 y5 n6", cuff: "w5 d2 y5 n33", sock: "w6 n3 y6 d25", pants: "n", helmet: "n", gloves: "n", collar: "yn", num: "wy", crest: { size: 0.34, map: "002f87>n 0072ce>n fcb514>y ffb81c>y ffffff>w" } },
    remix: { body: "k", hem: "s2 l6 k5", cuff: "l5 s2 k7 s2 l5 k26", sock: "l5 s2 k6 s2 l5 k25", pants: "k", helmet: "k", gloves: "k", collar: "ll", num: "wl", crest: { draw: "ring:STL:l:s:k:ST. LOUIS:BLUES", size: 0.29 } },
  } },
  TBL: { p: { b: "002868", k: "191919", l: "60b2e9", g: "303a47" }, kits: {
    home: { body: "b", hem: "w9 b3", cuff: "w11 b28", sock: "w12 b31", pants: "b", side: "w1", helmet: "b", gloves: "b", collar: "wb", num: "ww", crest: { size: 0.33, map: "002868>w ffffff>b" } },
    road: { body: "w", hem: "b9 w3", cuff: "b11 w28", sock: "b12 w31", pants: "b", side: "w1", helmet: "w", gloves: "b", collar: "bw", num: "bb", crest: { size: 0.33 } },
    remix: { body: "k", hem: "l4 g9", cuff: "l5 g20", slant: 8, sock: "l5 g33", pants: "k", side: "l1", helmet: "k", gloves: "k", collar: "kl", num: "kl", name: "l", art: "bolt", crest: { draw: "ring:TBL:k:l:k:TAMPA BAY:LIGHTNING", size: 0.3 } },
  } },
  TOR: { p: { b: "00205b", c: "efe3c9", n: "000040", m: "000076", g: "068439" }, kits: {
    home: { body: "b", hem: "w6 b4", cuff: "w4 b10 w4 b28", sock: "w4 b11 w4 b23", pants: "b", side: "w3", helmet: "b", gloves: "b", collar: "bw", num: "ww", crest: { size: 0.32, map: "00205b>w ffffff>b" } },
    road: { body: "w", hem: "b6 w4", cuff: "b4 w10 b4 w28", sock: "b4 w11 b4 w23", pants: "b", side: "w3", helmet: "w", gloves: "b", collar: "bw", num: "bb", crest: { size: 0.32 } },
    remix: { body: "c", hem: "n1", cuff: "n3 w2 n9 w2 n3 c28", sock: "n3 w2 n11 w2 n3 c22", pants: "n", helmet: "n", gloves: "n", collar: "nn", num: "mm", crest: { draw: "leaf", size: 0.36, y: 48 } },
    heritage: { body: "w", hem: "g26 w26 g8", chest: 2, cuff: "g21 w24 g2", sock: "g23 w19", pants: "g", side: "w3", helmet: "g", gloves: "g", collar: "ww", num: "gg", crest: { draw: "shamrock", size: 0.3, y: 47 } },
  } },
  UTA: { p: { k: "191816", i: "6cace4" }, kits: {
    home: { body: "k", hem: "w4 k2 i4 k6", cuff: "i4 k2 w4 k2 i4 k31", sock: "i4 k2 w4 k2 i4 k27", pants: "k", helmet: "k", gloves: "k", collar: "ik", num: "wi", crest: { size: 0.36 } },
    road: { body: "w", hem: "k10 i4 w4", cuff: "i4 k10 i4 w30", sock: "i4 k10 i4 w26", pants: "k", helmet: "w", gloves: "k", collar: "ii", num: "ki", crest: { draw: "utah", size: 0.42, y: 50 } },
    remix: { body: "i", yoke: ["i", 86, "w3"], cuff: "w5 k21", slant: -4, sock: "w5 k26", pants: "k", helmet: "k", gloves: "k", collar: "kw", num: "kw", art: "tusks", crest: { draw: "horn", size: 0.3 } },
  } },
  VAN: { p: { b: "00205b", g: "00843d", k: "141414", r: "be1b02", y: "ffc700", n: "041c2c", l: "0653ad", s: "97999b" }, kits: {
    home: { body: "b", hem: "w2 g7 w2 b3", cuff: "w2 g10 w2 b26", sock: "w2 g13 w2 b29", pants: "b", helmet: "b", gloves: "b", collar: "wg", num: "ww", crest: { size: 0.33, map: "00205b>w 041c2c>n 97999b>s ffffff>w" } },
    road: { body: "w", hem: "b2 w2 g8 w2 b2", cuff: "b2 w2 g10 w2 b26", sock: "b2 w2 g13 w2 b2 w27", pants: "b", helmet: "w", gloves: "b", collar: "bg", num: "bb", crest: { size: 0.33 } },
    alt: { body: "k", hem: "r7 k2 y7 k3", cuff: "r7 k3 y7 k25", sock: "r7 k2 y7 k32", pants: "k", helmet: "k", gloves: "k", collar: "kk", num: "yr", crest: { draw: "skate", size: 0.38 } },
    remix: { body: "n", hem: "l4 n4 l9 n2", cuff: "l4 n4 l7 n27", sock: "l4 n4 l9 n31", pants: "n", helmet: "n", gloves: "n", collar: "nn", num: "nw", name: "w", crest: { size: 0.33, map: "00205b>n 041c2c>n 00843d>n 97999b>l a2aaad>l ffffff>l", edge: "l" } },
  } },
  VGK: { p: { d: "b4975a", n: "333f42", r: "c8102e", k: "262423", t: "00615c", c: "ad8f55" }, kits: {
    home: { body: "d", yoke: ["d", 80], hem: "w3 n12", arm: "n", cuff: "w14 r3 d28", slant: -2, sock: "r3 w13 n26", pants: "n", helmet: "n", gloves: "w", collar: "nd", num: "wn", arms: "wd", crest: { size: 0.36, edge: "w" } },
    road: { body: "w", yoke: ["w", 80], hem: "d3 n12", arm: "n", cuff: "d15 r2 w31", slant: -2, sock: "r3 d16 n26", pants: "n", helmet: "w", gloves: "w", collar: "nw", num: "nd", arms: "wd", crest: { size: 0.36 } },
    remix: { body: "k", yoke: ["t", 81, "c2"], hem: "c2 t8 c2 k6", cuff: "c5 t11 c2 k29", sock: "c3 t14 c2 r2 k23", pants: "k", helmet: "k", gloves: "k", collar: "tk", num: "ck", crest: { size: 0.36, map: "b4975a>c 333f42>t 000000>k ffffff>c c8102e>r", edge: "t" } },
  } },
  WSH: { p: { r: "c8102e", n: "041e42", b: "0e5689", t: "99664b", k: "1e1d1a" }, kits: {
    home: { body: "r", hem: "n3 r5", cuff: "n2", leg: "r", sock: "w9 n27", pants: "n", helmet: "n", gloves: "n", collar: "nr", num: "wn", art: "wsh:w", crest: { size: 0.42, edge: "w" } },
    road: { body: "w", hem: "n3 r5", cuff: "n2", sock: "r8 w7 n23", pants: "n", helmet: "w", gloves: "n", collar: "nw", num: "rn", art: "wsh:r", crest: { size: 0.42 } },
    alt: { body: "r", yoke: ["w", 82, "n3"], hem: "n6 w6 r5", cuff: "n6 w6 r6 n27", sock: "n7 w6 r6 n24", pants: "n", helmet: "r", gloves: "n", collar: "nw", num: "wn", crest: { size: 0.42, map: "041e42>n c8102e>w", edge: "w" } },
    remix: { body: "b", yoke: ["w", 78], hem: "t4 k2 w4", cuff: "w4 k2 t3 k2 w4 b34", sock: "w7 k2 t2 k2 w7 b24", pants: "k", helmet: "b", gloves: "k", collar: "tw", num: "wt", crest: { draw: "dome", size: 0.34 } },
  } },
  WPG: { p: { n: "041e42", b: "004c97", s: "a3a6ac", r: "b91400", l: "9de9ff", a: "38d3f6", c: "02a9ee", d: "0087d4", e: "0866b3" }, kits: {
    home: { body: "n", hem: "b2 w4 b2", cuff: "b2 w4 b2 n7 b2 w4 b2 n18", sock: "b2 w4 b2 n8 b2 w4 b2 n25", pants: "n", helmet: "n", gloves: "n", collar: "bn", num: "wb", crest: { size: 0.31 } },
    road: { body: "w", yoke: ["n", 79], arm: "n", hem: "s2 n4 b2", cuff: "s2 b4 s2 n7 s2 b4 s2 n18", sock: "s2 b4 s2 w8 s2 b4 s2 w25", pants: "n", helmet: "w", gloves: "n", collar: "bn", num: "nb", arms: "wb", art: "inner", crest: { size: 0.31 } },
    alt: { body: "n", hem: "w4 n1 r4 n1 w4 n2", cuff: "w4 n1 r4 n1 w4 n26", sock: "w5 n2 r5 n2 w5 n29", pants: "r", side: "n2 w1", helmet: "n", gloves: "n", collar: "rr", num: "rw", crest: { draw: "jets", size: 0.31 } },
    remix: { body: "n", hem: "b3", cuff: "l5 a4 c4 d4 e4 n34", slant: 6, sock: "l8 a7 c6 d5 e5 n18", pants: "n", helmet: "n", gloves: "n", collar: "nl", num: "nl", name: "l", crest: { size: 0.31, map: "041e42>n ffffff>a ac162c>e a2aaad>l 55565a>n 7b868c>n" } },
  } },
};
CLUBS.DET.p.b = "4a2c1c"; // (the centennial's old leather gloves)
CLUBS.NYR.p.n = "00003c";

export const KIT_NAMES: Record<KitId, string> = { home: "Home", road: "Road", alt: "Alternate", heritage: "Heritage", centennial: "Centennial", remix: "Hometown Remix" };
const ORDER: KitId[] = ["home", "road", "alt", "heritage", "centennial", "remix"];

/** A uniform with its colours filled in. */
export interface Kit { tri: string; id: KitId; spec: KitSpec; colors: Record<string, string> }

/** The uniforms a club has to choose from, its home one first. */
export function kitsOf(tri: string): KitId[] {
  const c = CLUBS[tri];
  return c ? ORDER.filter((id) => c.kits[id]) : ["home", "road"];
}

/** One of a club's uniforms. A side with none of its own (a national team) gets plain ones in its colours. */
export function kitOf(tri: string, id: KitId, colours: { primary: string; secondary: string }): Kit {
  const c = CLUBS[tri];
  if (c) { const have = c.kits[id] ? id : "home"; return { tri, id: have, spec: c.kits[have]!, colors: c.p }; }
  const p = colours.primary.slice(1), q = colours.secondary.slice(1), plain = /^f{6}$/i.test(q) ? "a" : "b";
  const home: KitSpec = { body: "a", hem: "w4 b4 w4 a4", cuff: "w4 b4 w4 a26", sock: "w5 b5 w5 a24", pants: "a", helmet: "a", gloves: "a", collar: "ww", num: "ww", crest: { edge: "w" } };
  const road: KitSpec = { body: "w", yoke: ["a", 82], hem: `a4 ${plain}4 a4 w4`, cuff: `a4 ${plain}4 a4 w26`, sock: `a5 ${plain}5 a5 w24`, pants: "a", helmet: "w", gloves: "a", collar: "aa", num: "aa" };
  return { tri, id: id === "road" ? "road" : "home", spec: id === "road" ? road : home, colors: { a: p, b: q } };
}

/** The colour a letter stands for. White is the white of cloth, not of a lamp. */
export const inkOf = (k: Kit, letter: string) => "#" + (letter === "w" ? "e6e6e8" : k.colors[letter] ?? "808080");

/** Whether two uniforms would be hard to tell apart on the ice (the same sort of colour on the body). */
export function lookAlike(a: Kit, b: Kit) {
  const rgb = (k: Kit) => { const h = inkOf(k, k.spec.body); return [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16)); };
  const [x, y] = [rgb(a), rgb(b)];
  return Math.hypot(x[0] - y[0], (x[1] - y[1]) * 1.2, x[2] - y[2]) < 95;
}
