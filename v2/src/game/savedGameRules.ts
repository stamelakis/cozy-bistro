/**
 * The rules for which saved game wins: the one in the browser, the one the
 * page is running, or the one the server holds for the account (Engine: the
 * start, and the browser's saved game; SpacetimeClient: the saved game after
 * a login or a reload, and what is sent to the server).
 *
 * Pure functions on purpose: no DOM, no game objects, no imports, so they can
 * be tested with plain node (`npm run test:page` in v2/).
 *
 * The bug they are here for (measured 2 Dec 2026): a browser shows the login
 * page and is left (closed, reloaded). The logged-out page wrote its EMPTY
 * game into the browser on the way out. At the next visit the page found "a
 * saved game", so it did not count as a new browser; after the login the
 * account's saved game was loaded only if it was big (day 10 or tier 2). A
 * young restaurant never got its saved game: no staff on the list, and within
 * two minutes the empty game was sent to the server over the account's.
 *
 * Three ideas, one rule each:
 *
 *  1. A LOGGED-OUT PAGE SAVES NOTHING, neither in the browser nor on the
 *     server. It holds nobody's game.
 *  2. AN EMPTY GAME NOBODY PLAYED IS NOT A SAVED GAME. A browser that holds
 *     only that counts as a new browser: it takes the account's saved game
 *     whatever its size.
 *  3. A PAGE THAT STILL HOLDS ONLY THE EMPTY GAME IT STARTED WITH NEVER PUTS
 *     IT IN THE PLACE OF THE ACCOUNT'S SAVED GAME. It takes that one instead.
 *
 * What must NOT change: a browser with a real game of its own keeps it (the
 * old test "a day-1 game against a big saved game" still decides there).
 *
 * A fourth idea, from the second bug (measured 3 Dec 2026,
 * docs/decisions/two-accounts-one-browser.md): two accounts use one browser.
 * The browser keeps ONE saved game and it did not say whose it is, so the
 * second account's page kept the first account's game as "a real game of its
 * own": the other player's staff on screen, its own staff removed from the
 * server, and its saved game on the server replaced.
 *
 *  4. THE BROWSER'S SAVED GAME CARRIES ITS ACCOUNT'S NAME. For any other
 *     account it is no game at all: the page drops it and starts again empty,
 *     as a new browser does (browserGameAtLogin). Until that has happened the
 *     page sends nothing, writes nothing and takes nothing in. A saved game
 *     with no name in it (written before this rule) goes to whoever logs in
 *     first, and gets that account's name at the next write.
 */

/** The parts of a saved game these rules read. Everything may be missing:
 * saved games from older pages lack some of them. */
export interface SavedGameLike {
  dayNumber?: number;
  /** Tier minus one (0 = the first tier). */
  expansionLevel?: number;
  /** Seconds the game clock has run. It stands still on a logged-out page
   * (Game.update returns at once while the login form is up). */
  totalPlaySeconds?: number;
  staffMembers?: readonly unknown[];
  tutorialStepId?: string | null;
  tutorialDone?: boolean;
  ratingCount?: number;
  dayHistory?: readonly unknown[];
  achievements?: readonly unknown[];
  transactionLog?: readonly unknown[];
  /** The account the game belongs to, as the page wrote it into the browser's
   * copy (SaveSystem). Missing in saved games written before 3 Dec 2026 and
   * in the server's copies, which are kept under the account's name anyway. */
  accountName?: unknown;
}

const num = (v: unknown): number => (typeof v === "number" && Number.isFinite(v) ? v : 0);
const len = (v: unknown): number => (Array.isArray(v) ? v.length : 0);
/** An account name in the form the server keys by; "" for no name. */
const cleanName = (v: unknown): string => (typeof v === "string" ? v.trim().toLowerCase() : "");

/** Is this "saved game" the empty game of a page nobody played on? True for
 * no saved game at all. Every sign of play counts against it, so a real
 * game, however young, is never taken for an empty one: the game clock has
 * run (it runs from the moment a logged-in player is in the restaurant), a
 * day has passed, a tier was bought, somebody was hired, the tutorial moved,
 * a guest rated, money moved, an award was won. */
export function isUntouchedEmptyGame(save: SavedGameLike | null | undefined): boolean {
  if (!save) return true;
  return num(save.totalPlaySeconds) === 0
    && num(save.dayNumber) <= 1
    && num(save.expansionLevel) === 0
    && len(save.staffMembers) === 0
    && !save.tutorialStepId
    && save.tutorialDone !== true
    && num(save.ratingCount) === 0
    && len(save.dayHistory) === 0
    && len(save.achievements) === 0
    && len(save.transactionLog) === 0;
}

export interface EmptyStartFacts {
  /** The page started with no saved game in the browser, or with an
   * untouched empty one (isUntouchedEmptyGame). */
  startedEmpty: boolean;
  /** Since then the account's saved game was put into the page, or the
   * player claimed a brand-new plot (that game is the account's first). */
  tookSavedGameOrNewPlot: boolean;
  /** Since then the page's game was sent to the server as the account's,
   * because the server held none. */
  ownGameSent: boolean;
}

/** Does the page still hold only the empty game it started with? Such a
 * game is nobody's: it may be replaced, and must not replace anything. */
export function holdsOnlyEmptyStart(f: EmptyStartFacts): boolean {
  return f.startedEmpty && !f.tookSavedGameOrNewPlot && !f.ownGameSent;
}

export interface TakeSavedGameFacts {
  /** holdsOnlyEmptyStart of the page. */
  holdsOnlyEmptyStart: boolean;
  /** Day and tier of the game the page is running. */
  pageDay: number;
  pageTier: number;
  /** Day and tier of the account's saved game on the server. */
  savedDay: number;
  savedTier: number;
  /** The page was built from ANOTHER account's game (isAnotherAccountsGame).
   * Left out = no. */
  holdsAnotherAccountsGame?: boolean;
}

/** Should the account's saved game be put into the page (after a login, or
 * when a logged-in browser opens the game)?
 *
 * A page that holds only its empty start: yes, whatever the saved game's
 * size. A page with a game of its own keeps it, except for the old case that
 * stays as it was: a day-1, tier-1 game against a big saved game (day 10 or
 * tier 2 and up) is a leftover of an earlier fault, and the big one wins.
 *
 * Never INTO a page built from another account's game: that page's figures,
 * furniture and tutorial are the other player's, and a saved game put on top
 * would mix the two. Such a page starts again empty (browserGameAtLogin), and
 * the empty page then takes the saved game by the first line here. */
export function takeAccountsSavedGame(f: TakeSavedGameFacts): boolean {
  if (f.holdsAnotherAccountsGame) return false;
  if (f.holdsOnlyEmptyStart) return true;
  const pageIsDayOne = f.pageDay <= 1 && f.pageTier <= 1;
  const savedIsBig = f.savedDay >= 10 || f.savedTier >= 2;
  return pageIsDayOne && savedIsBig;
}

export interface SendFacts {
  /** The server knows this browser as a logged-in account. */
  loggedIn: boolean;
  /** holdsOnlyEmptyStart of the page. */
  holdsOnlyEmptyStart: boolean;
  /** The first full copy of the database has arrived (before that, "no
   * saved game on the server" is not an answer). */
  serverAnswered: boolean;
  /** The server holds a saved game for this account, of any size. */
  serverHasSavedGame: boolean;
  /** That saved game cannot be read (not JSON). Nothing can be taken from
   * it, and it must not block the player's saves for ever. */
  serverSavedGameUnreadable: boolean;
  /** The page was built from ANOTHER account's game (isAnotherAccountsGame).
   * Left out = no. */
  holdsAnotherAccountsGame?: boolean;
}

/** "send": send the page's game to the server as the account's saved game.
 * "hold": send nothing now.
 * "take-saved-game": send nothing; put the server's saved game into the
 * page instead (the caller tries; if that fails it still sends nothing). */
export type SendStep = "send" | "hold" | "take-saved-game";

export function sendToServerStep(f: SendFacts): SendStep {
  // 1. A logged-out page holds nobody's game.
  if (!f.loggedIn) return "hold";
  // 4. Another account's game is never sent as this account's.
  if (f.holdsAnotherAccountsGame) return "hold";
  // A game of its own (loaded, claimed, or already sent once): business as usual.
  if (!f.holdsOnlyEmptyStart) return "send";
  // 3. Only the empty start. Until the server has answered nobody knows
  // whether the account has a saved game: send nothing.
  if (!f.serverAnswered) return "hold";
  if (f.serverHasSavedGame && !f.serverSavedGameUnreadable) return "take-saved-game";
  // The account has no saved game (or one nobody can read): this game
  // becomes the account's. The caller notes "own game sent".
  return "send";
}

export interface BrowserSaveFacts {
  /** A player was logged in on this page at some point since it opened.
   * Kept once true: a dropped connection must not stop the browser's copy,
   * which is there for exactly that case. */
  loggedInThisVisit: boolean;
  /** holdsOnlyEmptyStart of the page. */
  holdsOnlyEmptyStart: boolean;
  /** The server holds a readable saved game for this account. */
  serverHasSavedGame: boolean;
  /** The page was built from ANOTHER account's game (isAnotherAccountsGame).
   * Left out = no. */
  holdsAnotherAccountsGame?: boolean;
}

/** May the page write its game into the browser's storage?
 *
 * Not while logged out (rule 1: that write made every browser that had shown
 * the login page look like one with a game of its own). And not while the
 * page holds only its empty start and the account's real saved game waits on
 * the server: written now, the empty game would be found at the next visit
 * and, once its clock has run, taken for the player's own.
 *
 * And not while the page holds another account's game (rule 4): written now
 * it would get THIS account's name on it. */
export function mayWriteBrowserSave(f: BrowserSaveFacts): boolean {
  if (!f.loggedInThisVisit) return false;
  if (f.holdsAnotherAccountsGame) return false;
  if (f.holdsOnlyEmptyStart && f.serverHasSavedGame) return false;
  return true;
}

export interface AccountNameFacts {
  /** The account the SERVER links to this connection (auth_record), or null
   * when it links none (logged out, or the account is open elsewhere). */
  linkedName: string | null | undefined;
  /** The name the page kept in the browser at the last login or sign-up. */
  storedName: string | null | undefined;
}

/** Under which account name does this page look up and send the account's
 * saved game? The server's word first, the browser's note second, in the
 * form the server keys by (trimmed, lower case). Null: no account known.
 *
 * Until 3 Dec 2026 only the browser's note counted, and only "Log in" wrote
 * it. An account that signed up and never logged in by hand had no saved game
 * under its name on the server, so its first login elsewhere waited 5 s for
 * one that could not come (SpacetimeClient.pollForSavedGameAfterLogin). */
export function accountNameForSavedGame(f: AccountNameFacts): string | null {
  return cleanName(f.linkedName) || cleanName(f.storedName) || null;
}

// ---- Whose game is the one in the browser? (rule 4) ------------------------

/** The account whose game the browser's saved game is, or null for "nobody's":
 * no saved game, the untouched empty game of a page nobody played on, or a
 * saved game from before 3 Dec 2026, which carries no name. */
export function ownerOfBrowserGame(save: SavedGameLike | null | undefined): string | null {
  if (!save || isUntouchedEmptyGame(save)) return null;
  return cleanName(save.accountName) || null;
}

export interface WhoseGameFacts {
  /** ownerOfBrowserGame of the saved game the page STARTED with. */
  gameOwner: string | null | undefined;
  /** The account this page is logged in as (accountNameForSavedGame); null
   * while nobody is. */
  accountName: string | null | undefined;
}

/** Was the page built from a game that belongs to a DIFFERENT account than the
 * one logged in? Only two known names that differ say yes: a game with no
 * name, and a page nobody is logged in on, prove nothing. */
export function isAnotherAccountsGame(f: WhoseGameFacts): boolean {
  const owner = cleanName(f.gameOwner);
  const me = cleanName(f.accountName);
  return owner !== "" && me !== "" && owner !== me;
}

/** "keep": the game the page started with stays (the account's own, or one
 * with no name: whoever logs in first gets it, as before this rule).
 * "start-again-without-it": it is another account's. The caller removes it
 * from the browser and loads the page anew; the new page starts empty and
 * takes this account's saved game from the server, as a new browser does (or
 * a new plot and the tutorial, for a new account). The other account loses
 * nothing but the play that had not reached the server yet. */
export type BrowserGameStep = "keep" | "start-again-without-it";

export function browserGameAtLogin(f: WhoseGameFacts): BrowserGameStep {
  return isAnotherAccountsGame(f) ? "start-again-without-it" : "keep";
}

export interface OwnerNameFacts {
  /** The account this page is logged in as right now; null when the server
   * links none at this moment (a dropped connection, a log out under way). */
  accountName: string | null | undefined;
  /** The account this page was logged in as earlier in this visit. */
  knownEarlierThisVisit: string | null | undefined;
  /** ownerOfBrowserGame of the saved game the page started with. */
  gameOwner: string | null | undefined;
}

/** Which account name goes into the game the page writes into the browser?
 * The account logged in now; else the one from earlier in this visit ("Log
 * out" writes the game on its way out, when the server links nobody any
 * more); else the name the game came with. A name is never dropped. */
export function ownerNameToWrite(f: OwnerNameFacts): string | null {
  return cleanName(f.accountName) || cleanName(f.knownEarlierThisVisit) || cleanName(f.gameOwner) || null;
}

/** A saved game as text, with the account's name put into it: for the server's
 * copy of the account's saved game when the page keeps it in the browser. The
 * name the text may bring is NOT trusted: a server copy that named somebody
 * else would be dropped at the next visit, fetched again, and dropped again.
 * Text that cannot be read comes back unchanged. */
export function withOwnerName(savedGameJson: string, accountName: string | null | undefined): string {
  let game: unknown;
  try { game = JSON.parse(savedGameJson); } catch { return savedGameJson; }
  if (!game || typeof game !== "object" || Array.isArray(game)) return savedGameJson;
  const name = cleanName(accountName);
  const out = { ...(game as Record<string, unknown>) };
  if (name) out.accountName = name; else delete out.accountName;
  return JSON.stringify(out);
}
