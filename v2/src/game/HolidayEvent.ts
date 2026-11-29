/**
 * Holiday event (Christmas 2026, small version) — the page's copy of the
 * rules it needs for DISPLAY. The server decides everything that counts
 * (spacetime/src/holiday_rules.rs); these numbers MUST match it:
 * START / END (UTC), GOAL_GUESTS, EVENT_ID. Plan:
 * docs/decisions/christmas-event.md.
 *
 * NOTE: "season" in this code base means the RESET cycle — this event is
 * "holiday" everywhere on purpose.
 */

export const HOLIDAY_EVENT_ID = "winter-2026";
/** 15 Dec 2026 00:00 UTC. */
export const HOLIDAY_START_MS = Date.UTC(2026, 11, 15);
/** 7 Jan 2027 00:00 UTC — runs through all of 6 January. */
export const HOLIDAY_END_MS = Date.UTC(2027, 0, 7);
export const HOLIDAY_GOAL_GUESTS = 200;
/** The keepsake decor theme (data/themes.ts). */
export const HOLIDAY_KEEPSAKE_THEME = "winter-lodge";

/** Is the event on? `testUntilMs` = the admin test switch (0 = off). */
export function isHolidayOn(nowMs: number, testUntilMs: number): boolean {
  return (nowMs >= HOLIDAY_START_MS && nowMs < HOLIDAY_END_MS) || nowMs < testUntilMs;
}

export interface HolidayState {
  /** The server knows about the event (bindings + tables present). */
  available: boolean;
  on: boolean;
  guests: number;
  keepsake: boolean;
  /** Admin test switch "on until" (ms since epoch, 0 = off). */
  testUntilMs: number;
}

export const HOLIDAY_UNAVAILABLE: HolidayState = {
  available: false, on: false, guests: 0, keepsake: false, testUntilMs: 0,
};

// The Engine wires this to SpacetimeClient.getHolidayState so screens that
// have no client handle (DecorModal) can read the event state.
let stateProvider: () => HolidayState = () => HOLIDAY_UNAVAILABLE;
export function setHolidayStateProvider(fn: () => HolidayState): void { stateProvider = fn; }
export function getHolidayState(): HolidayState { return stateProvider(); }
