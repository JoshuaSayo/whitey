// When Whitey looks for updates by itself. A failed check (no internet yet, a busy
// server) is tried again soon, not hours later.

const MINUTE = 60 * 1000;
/** How long to wait before the next automatic update check, after this many failed ones in a row. */
export const nextUpdateCheck = (failures: number): number =>
  failures ? [1, 5, 15, 30, 60][Math.min(failures, 5) - 1] * MINUTE : 6 * 60 * MINUTE;
