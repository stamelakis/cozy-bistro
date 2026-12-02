/**
 * The rules for the three waits while the game opens (Engine.installAuthGate,
 * its afterAuth step, and Engine.revealWhenHydrated).
 *
 * Pure functions on purpose: no DOM, no game objects, no imports, so they can
 * be tested with plain node (`npm run test:page` in v2/).
 *
 * Until 2 Dec 2026 each of these was a fixed clock (8 s, 6 s, 6 s) that every
 * player paid in full (docs/decisions/loading-speed.md, option A). The clocks
 * were there for real bugs, so each is now "wait until the server has
 * answered" and the old clock stays only as the way out when the server
 * never answers:
 *
 *  - login form: a player who IS logged in must not see the form flash by;
 *  - new account's plot: a RETURNING player must never be taken for a new one
 *    (that path empties the staff roster and overwrites the account's save);
 *  - "Setting up your restaurant…": staff must be put at their real places
 *    under the screen, not seen walking in from the door.
 *
 * "The server has answered" means the first full copy of the database has
 * arrived (SpacetimeClient.isReady). From then on what the page holds about
 * this account IS the server's answer: the login and sign-up requests bring
 * their own changes with them before they report back (SDK 2.3,
 * db_connection_impl.ts "ReducerResult").
 *
 * `waitedMs` is time the page was actually running, counted in short ticks,
 * so a page frozen for 20 s by the graphics card has waited one tick, not
 * 20 s. A wall clock here showed the login form to logged-in players.
 */

/** Ways out for a server that never answers. The numbers are the old fixed
 * waits. */
export const LOGIN_FORM_FALLBACK_MS = 8000;
export const NEW_ACCOUNT_FALLBACK_MS = 6000;
export const STAFF_REVEAL_FALLBACK_MS = 6000;

export interface AuthGateFacts {
  /** The server knows this browser as a logged-in account. */
  loggedIn: boolean;
  /** The first full copy of the database has arrived. */
  serverAnswered: boolean;
  /** Running time since the page started asking, in ms. */
  waitedMs: number;
}

/** "enter": go on as the logged-in player, never show the form.
 * "show-login": show the login form. "wait": keep the loading screen. */
export type AuthGateStep = "enter" | "show-login" | "wait";

export function authGateStep(f: AuthGateFacts): AuthGateStep {
  if (f.loggedIn) return "enter";
  if (f.serverAnswered) return "show-login";
  return f.waitedMs >= LOGIN_FORM_FALLBACK_MS ? "show-login" : "wait";
}

export interface PlotFacts {
  /** The page holds this account's restaurant AND its home plot. */
  hasRestaurant: boolean;
  /** The first full copy of the database has arrived. */
  serverAnswered: boolean;
  /** Running time since login, in ms. */
  waitedMs: number;
}

/** "enter": a returning player, go into their restaurant.
 * "claim": a new account, give it a plot. "wait": not known yet. */
export type PlotStep = "enter" | "claim" | "wait";

export function plotStep(f: PlotFacts): PlotStep {
  if (f.hasRestaurant) return "enter";
  if (f.serverAnswered) return "claim";
  return f.waitedMs >= NEW_ACCOUNT_FALLBACK_MS ? "claim" : "wait";
}

export interface StaffRevealFacts {
  /** The first full copy of the database has arrived. */
  serverAnswered: boolean;
  /** Staff the server holds for this restaurant (staff_actor rows). */
  serverStaff: number;
  /** The page has built its own staff figures, so there is something to
   * move to the server's positions. */
  localStaffBuilt: boolean;
}

/** May the "Setting up your restaurant…" screen put the staff in place and
 * lift? (The caller also waits for the furniture, and gives up after
 * STAFF_REVEAL_FALLBACK_MS.) */
export function staffReadyToReveal(f: StaffRevealFacts): boolean {
  // The server has staff here: wait for the page's own figures, or the
  // positions land on nobody and the staff walk in from the door.
  if (f.serverStaff > 0) return f.localStaffBuilt;
  // No staff rows: that is only an answer once the server has spoken.
  // A restaurant without staff (every new one) has nothing to wait for.
  return f.serverAnswered;
}
