/**
 * Player development: how a rating changes over one offseason. Young players
 * climb toward their potential, prime players hold, and veterans decline — the
 * classic hockey aging curve. Returns the change to apply to a player's overall
 * (and, via the store, to their attributes) for the year.
 */
export function devDelta(overall: number, age: number, potential: number): number {
  if (age <= 23) {
    const room = potential - overall;
    if (room <= 0) return 0;
    return Math.min(room, age <= 20 ? 3 : 2); // prospects rise fastest
  }
  if (age <= 27) {
    return potential > overall ? 1 : 0; // late bloomers edge up
  }
  if (age <= 30) return 0; // prime plateau
  if (age <= 33) return -1;
  if (age <= 35) return -2;
  return -3; // sharp late decline
}
