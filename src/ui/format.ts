export function periodLabel(period: number): string {
  if (period >= 5) return "SO";
  if (period === 4) return "OT";
  return ["1st", "2nd", "3rd"][period - 1] ?? `P${period}`;
}

/** Count-down clock within the current period (20:00 → 0:00, OT 5:00 → 0:00). */
export function periodClock(periodElapsed: number, period: number): string {
  const len = period >= 4 ? 300 : 1200;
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
