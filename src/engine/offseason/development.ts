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

/**
 * Whether a player retires this offseason. Age ends every career eventually;
 * fringe talent washes out sooner, and an unsigned free agent who can't catch
 * on hangs them up rather than linger in the pool forever. Keeps the league's
 * player count in steady state as each draft class arrives.
 */
export function retires(age: number, overall: number, isFreeAgent: boolean): boolean {
  if (age >= 42) return true;
  if (age >= 39 && overall < 82) return true;
  if (age >= 37 && overall < 72) return true;
  if (age >= 35 && overall < 64) return true;
  if (isFreeAgent && age >= 33 && overall < 66) return true; // can't land a deal
  if (isFreeAgent && overall < 58) return true; // career depth, out of the league
  return false;
}
