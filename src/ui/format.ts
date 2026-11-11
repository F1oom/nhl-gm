export function periodLabel(period: number): string {
  if (period >= 5) return `${period - 3}OT`; // 2OT, 3OT... (playoff and gold-medal overtimes)
  if (period === 4) return "OT";
  return ["1st", "2nd", "3rd"][period - 1] ?? `P${period}`;
}

/** Count-down clock within the current period (20:00 → 0:00; overtime from its own length). */
export function periodClock(periodElapsed: number, period: number, otLength = 300): string {
  const len = period >= 4 ? otLength : 1200;
  const remain = Math.max(0, len - periodElapsed);
  const m = Math.floor(remain / 60);
  const s = Math.floor(remain % 60);
  return `${m}:${String(s).padStart(2, "0")}`;
}

export function toi(seconds: number): string {
  const m = Math.floor(seconds / 60);
  const s = Math.floor(seconds % 60);
  return `${m}:${String(s).padStart(2, "0")}`;
}
