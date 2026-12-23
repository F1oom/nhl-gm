/** Small words for numbers. */

/** "1 game", "12 games" (or "1 loss", "3 losses", with the plural given). */
export const count = (n: number, word: string, many = `${word}s`) => `${n} ${n === 1 ? word : many}`;
/** "an 81%", "a 24%": the article a number takes when it's read out. */
export const an = (n: number) => (/^(8|11(?!\d)|18(?!\d))/.test(String(Math.floor(Math.abs(n)))) ? "an" : "a");

/** "+5", "−3", "0". */
export const plus = (n: number) => (n > 0 ? `+${n}` : n < 0 ? `−${-n}` : "0");
