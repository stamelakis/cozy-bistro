/**
 * The rules for the page's staff list against the server's while the game
 * opens (Engine: the 1 Hz retry loop's "ghost staff" clean-up, the saved game
 * arriving after a login, and Engine.revealWhenHydrated).
 *
 * Pure functions on purpose: no DOM, no game objects, no imports, so they can
 * be tested with plain node (`npm run test:page` in v2/).
 *
 * The bug they are here for (measured 2 Dec 2026, older than that): a player
 * logs in from another browser or PC. That page holds an EMPTY game until the
 * account's saved game arrives, up to 5 s after the login. 0.4 s after the
 * login the clean-up compared the server's staff with the page's empty list,
 * took every one of them for a leftover and removed them from the server.
 * The saved game then filled the list, but nobody built the figures: a full
 * Staff list, nobody in the room and nobody on the server.
 *
 * The one idea everything here hangs on: THE SERVER HOLDS STAFF AND THE
 * PAGE'S LIST IS EMPTY means the page does not hold this account's game
 * (yet). An empty list proves nothing about the server's staff. It is not how
 * a restaurant without staff looks either: firing someone removes them from
 * the server in the same step (StaffRouter / ErrandRouter unregister), so a
 * player who fired everybody has no staff on the server.
 *
 * The same holds for a page built from ANOTHER account's game (two accounts,
 * one browser, measured 3 Dec 2026): its list is full, but of the other
 * player's staff. The clean-up took the account's own chef for a leftover and
 * removed him from the server. Such a list proves nothing either
 * (savedGameRules.ts, rule 4; the page starts again without that game).
 */

export interface StaffListFacts {
  /** Member ids on the page's staff list (hired, in any role). */
  pageStaff: readonly string[];
  /** Member ids the server holds for this restaurant (staff_actor rows). */
  serverStaff: readonly string[];
  /** The page's list comes from ANOTHER account's game
   * (savedGameRules.isAnotherAccountsGame). Left out = no. */
  listIsAnotherAccounts?: boolean;
}

/** The page does not hold this account's staff (yet): its list is empty
 * while the server has staff, or the list is another account's. */
export function pageLacksAccountsStaff(f: StaffListFacts): boolean {
  if (f.listIsAnotherAccounts) return true;
  return f.pageStaff.length === 0 && f.serverStaff.length > 0;
}

/** The clean-up of leftover staff on the server (rows of members that are
 * not on the page's list; they kept working with no figure to show it).
 *
 * "wait": the page's list proves nothing yet, remove NOBODY and ask again
 * later. Otherwise the ids to remove; the caller does this once per visit. */
export function ghostStaffStep(f: StaffListFacts): "wait" | { remove: string[] } {
  if (pageLacksAccountsStaff(f)) return "wait";
  const known = new Set(f.pageStaff);
  return { remove: f.serverStaff.filter((id) => !known.has(id)) };
}

export interface StaffFiguresFacts extends StaffListFacts {
  /** The page has finished building a figure for everyone on its list
   * (false again while it builds the ones a saved game just brought). */
  figuresBuiltForList: boolean;
}

/** Does the page have its own staff figures standing, ready to be put at the
 * server's places? This is the `localStaffBuilt` that
 * openingRules.staffReadyToReveal asks for. Figures "built" for an empty
 * list are not an answer while the server has staff: the saved game is still
 * on its way, and the server's places would land on nobody. */
export function staffFiguresReady(f: StaffFiguresFacts): boolean {
  return f.figuresBuiltForList && !pageLacksAccountsStaff(f);
}

/** The longest the "Setting up your restaurant…" screen waits for the staff
 * figures while the account's saved game is on its way after a login. The
 * page gives up on a saved game after 12 s (SpacetimeClient
 * .loadCloudSaveAfterLogin); the rest is for building the figures. Measured
 * 2 Dec 2026: an account that only ever signed up gets its saved game 5.3 s
 * after the login, so the usual 6 s lifted the screen 0.25 s before the
 * first figure stood. */
export const SAVED_GAME_REVEAL_LIMIT_MS = 14000;

export interface StaffRevealLimitFacts extends StaffListFacts {
  /** A login just happened and the page is waiting for the account's saved
   * game (false once it is applied or given up on). */
  savedGameOnItsWay: boolean;
  /** The limit for every other visit (openingRules.STAFF_REVEAL_FALLBACK_MS). */
  usualLimitMs: number;
}

/** How long may the screen wait for the staff figures before it lifts
 * anyway? Longer only while the saved game that brings the staff list is
 * really on its way; a page whose list simply stays empty gets the usual
 * limit. The caller keeps the largest answer it was given during one wait:
 * once the saved game is in, its figures still have to be built. */
export function staffRevealLimitMs(f: StaffRevealLimitFacts): number {
  return f.savedGameOnItsWay && pageLacksAccountsStaff(f)
    ? Math.max(f.usualLimitMs, SAVED_GAME_REVEAL_LIMIT_MS)
    : f.usualLimitMs;
}
