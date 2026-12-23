/** Small words for numbers. */

/** "1 game", "12 games" (or "1 loss", "3 losses", with the plural given). */
export const count = (n: number, word: string, many = `${word}s`) => `${n} ${n === 1 ? word : many}`;
/** "an 81%", "a 24%": the article a number takes when it's read out. */
export const an = (n: number) => (/^(8|11(?!\d)|18(?!\d))/.test(String(Math.floor(Math.abs(n)))) ? "an" : "a");

/** "a 2027 3rd", "a 2027 3rd and a 2027 4th", "a 2027 3rd, a 2027 4th and a 2027 2nd". */
export const andJoin = (xs: string[]) => (xs.length <= 1 ? xs.join("") : `${xs.slice(0, -1).join(", ")} and ${xs[xs.length - 1]}`);

/** "a 2028 1st-round pick (from NYR)": what's in the brackets comes after the pick, not in the middle of it. */
export const roundPick = (label: string) => `a ${label.replace(/^([^(]*?)(\s*\(.*)?$/, "$1-round pick$2")}`;

/** A score stays on one line ("3-2" never splits at the hyphen). */
export const keepScores = (text: string) => text.replace(/(\d)-(?=\d)/g, "$1\u2060-\u2060");

/** The article a word takes when it's read out, an abbreviation by its first letter's name ("an MCL sprain"). */
export const anWord = (w: string) => (/^[aeiou]/i.test(w) || /^[AEFHILMNORSX](?=[A-Z])/.test(w) ? "an" : "a");

/** "+5", "−3", "0". */
export const plus = (n: number) => (n > 0 ? `+${n}` : n < 0 ? `−${-n}` : "0");
