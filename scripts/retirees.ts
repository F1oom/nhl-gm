/**
 * Real players who have retired recently enough to be on the Hall of Fame ballot when a career starts (2026-27):
 * [NHL id, the year his last NHL season ended]. Checked against NHL.com: no longer active, last season as given.
 * Left out: inactive players who may simply be unsigned, and anyone whose ballot came before the game's first
 * summer (2027) in real life. Careers come from their NHL.com pages (scripts/fetchRetirees.ts, then buildLegacy.ts).
 */
export const RETIREES: [number, number, string][] = [
  [8470794, 2024, "Joe Pavelski"],
  [8470966, 2024, "Mark Giordano"],
  [8470610, 2024, "Zach Parise"],
  [8470604, 2024, "Jeff Carter"],
  [8471686, 2024, "Marc Staal"],
  [8470594, 2025, "Marc-André Fleury"],
  [8470600, 2025, "Ryan Suter"],
  [8471709, 2025, "Marc-Édouard Vlasic"],
  [8471698, 2025, "T.J. Oshie"],
  [8471685, 2026, "Anže Kopitar"],
  [8471734, 2026, "Jonathan Quick"],
];
