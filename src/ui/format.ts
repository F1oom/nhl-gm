export function periodLabel(period: number): string {
  if (period >= 5) return `${period - 3}OT`; // 2OT, 3OT... (playoff and gold-medal overtimes)
  if (period === 4) return "OT";
  return ["1st", "2nd", "3rd"][period - 1] ?? `P${period}`;
}

/** Count-down clock within the current period (20:00 → 0:00; overtime from its own length). */
export function periodClock(periodElapsed: number, period: number, otLength = 300): string {
  const len = period >= 4 ? otLength : 1200;
  const remain = Math.max(0, Math.ceil(len - periodElapsed)); // up, as an arena's clock does: 0:00 is the horn (and the 3D view's clock agrees)
  const m = Math.floor(remain / 60);
  const s = remain % 60;
  return `${m}:${String(s).padStart(2, "0")}`;
}

export function toi(seconds: number): string {
  const m = Math.floor(seconds / 60);
  const s = Math.floor(seconds % 60);
  return `${m}:${String(s).padStart(2, "0")}`;
}

/** A difference with its sign: +7, −13, 0. Uses a true minus, which is as wide as the plus, so columns line up. */
export function signed(n: number, digits = 0): string {
  const v = Number(n.toFixed(digits));
  return v > 0 ? `+${v.toFixed(digits)}` : v < 0 ? `−${Math.abs(v).toFixed(digits)}` : (0).toFixed(digits);
}

/** "1,518": thousands with a comma. */
export const num = (n: number) => n.toLocaleString("en-US");
