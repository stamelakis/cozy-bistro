// Tests of the rules for which saved game wins: the browser's, the page's or
// the account's on the server (a login on a browser that has shown the login
// page before). Run: `npm run test:page` in v2/.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  isUntouchedEmptyGame, holdsOnlyEmptyStart, takeAccountsSavedGame,
  sendToServerStep, mayWriteBrowserSave, accountNameForSavedGame,
  ownerOfBrowserGame, isAnotherAccountsGame, browserGameAtLogin,
  ownerNameToWrite, withOwnerName,
} from "../src/game/savedGameRules.ts";

const both = [true, false];

// What a logged-out page wrote into the browser when it was left (the parts
// the rule reads; measured 2 Dec 2026: 4,237 characters, no staff).
const LOGGED_OUT_PAGE = {
  money: 0, dayNumber: 1, expansionLevel: 0, totalPlaySeconds: 0,
  staffMembers: [], tutorialStepId: null, tutorialDone: false,
  ratingCount: 0, dayHistory: [], achievements: [], transactionLog: [],
};
// A new account, a minute into the tutorial.
const YOUNG_GAME = {
  ...LOGGED_OUT_PAGE, money: 9400, totalPlaySeconds: 61.3,
  staffMembers: [{ id: "chef-1" }], tutorialStepId: "hire-waiter",
  transactionLog: [{ amount: -600 }],
};

// ---- Is the browser's saved game an empty one nobody played? ---------------

test("no saved game in the browser: an empty start", () => {
  assert.equal(isUntouchedEmptyGame(undefined), true);
  assert.equal(isUntouchedEmptyGame(null), true);
});

test("what a logged-out page left behind: an empty start, not a saved game", () => {
  assert.equal(isUntouchedEmptyGame(LOGGED_OUT_PAGE), true);
  // Older pages left some fields out altogether.
  assert.equal(isUntouchedEmptyGame({ dayNumber: 1, staffMembers: [] }), true);
  assert.equal(isUntouchedEmptyGame({}), true);
});

test("the real thing: the file a logged-out page wrote on 3 Dec 2026 counts as empty", () => {
  const real = JSON.parse(readFileSync(new URL("./fixtures/logged-out-page-save.json", import.meta.url), "utf8"));
  assert.equal(isUntouchedEmptyGame(real), true);
  // The same file after 65 s of play on it (what the fault left in the
  // browser): a game with a running clock, no longer "nobody played".
  assert.equal(isUntouchedEmptyGame({ ...real, totalPlaySeconds: 65.34 }), false);
});

test("a young real game is NOT empty", () => {
  assert.equal(isUntouchedEmptyGame(YOUNG_GAME), false);
});

test("every single sign of play makes it a real game", () => {
  const signs = [
    { totalPlaySeconds: 0.02 },            // the clock ran for one frame
    { dayNumber: 2 },
    { expansionLevel: 1 },
    { staffMembers: [{ id: "chef-1" }] },
    { tutorialStepId: "welcome" },
    { tutorialDone: true },                // skipped the tutorial at once
    { ratingCount: 1 },
    { dayHistory: [{ day: 1 }] },
    { achievements: ["first-dish"] },
    { transactionLog: [{ amount: 1000 }] },
  ];
  for (const sign of signs) {
    assert.equal(isUntouchedEmptyGame({ ...LOGGED_OUT_PAGE, ...sign }), false, JSON.stringify(sign));
  }
});

test("a broken value does not make a game look played or unplayed by accident", () => {
  // Not numbers / not lists: read as "nothing there", the other signs decide.
  assert.equal(isUntouchedEmptyGame({ ...LOGGED_OUT_PAGE, totalPlaySeconds: "x", staffMembers: null }), true);
  assert.equal(isUntouchedEmptyGame({ ...YOUNG_GAME, totalPlaySeconds: NaN }), false);
});

// ---- Does the page still hold only its empty start? ------------------------

test("started empty and nothing happened since: only the empty start", () => {
  assert.equal(holdsOnlyEmptyStart({ startedEmpty: true, tookSavedGameOrNewPlot: false, ownGameSent: false }), true);
});

test("a page that started with a real game never counts as empty", () => {
  for (const a of both) for (const b of both) {
    assert.equal(holdsOnlyEmptyStart({ startedEmpty: false, tookSavedGameOrNewPlot: a, ownGameSent: b }), false);
  }
});

test("once the saved game is in, a new plot is claimed, or the game was sent as the account's: its own game", () => {
  assert.equal(holdsOnlyEmptyStart({ startedEmpty: true, tookSavedGameOrNewPlot: true, ownGameSent: false }), false);
  assert.equal(holdsOnlyEmptyStart({ startedEmpty: true, tookSavedGameOrNewPlot: false, ownGameSent: true }), false);
});

// ---- After a login or a reload: take the account's saved game? -------------

test("THE BUG: empty start, young account (day 1, tier 1): its saved game is taken", () => {
  // Before 3 Dec 2026 this needed day 10 or tier 2 on a browser that had
  // shown the login page before, so a young restaurant never got its staff.
  assert.equal(takeAccountsSavedGame({ holdsOnlyEmptyStart: true, pageDay: 1, pageTier: 1, savedDay: 1, savedTier: 1 }), true);
});

test("empty start: the saved game is taken whatever its size", () => {
  for (const [savedDay, savedTier] of [[1, 1], [3, 1], [9, 1], [10, 1], [1, 2], [1486, 5]]) {
    assert.equal(takeAccountsSavedGame({ holdsOnlyEmptyStart: true, pageDay: 1, pageTier: 1, savedDay, savedTier }), true, `day ${savedDay} tier ${savedTier}`);
  }
});

test("a browser with a real game of its own keeps it", () => {
  // Same account on both sides, the browser's copy is as far or further.
  assert.equal(takeAccountsSavedGame({ holdsOnlyEmptyStart: false, pageDay: 4, pageTier: 1, savedDay: 4, savedTier: 1 }), false);
  assert.equal(takeAccountsSavedGame({ holdsOnlyEmptyStart: false, pageDay: 12, pageTier: 2, savedDay: 11, savedTier: 2 }), false);
  // A young real game against a young saved game: the browser's stays.
  assert.equal(takeAccountsSavedGame({ holdsOnlyEmptyStart: false, pageDay: 1, pageTier: 1, savedDay: 1, savedTier: 1 }), false);
  assert.equal(takeAccountsSavedGame({ holdsOnlyEmptyStart: false, pageDay: 1, pageTier: 1, savedDay: 9, savedTier: 1 }), false);
  // Even against a much bigger one, once it is past day 1.
  assert.equal(takeAccountsSavedGame({ holdsOnlyEmptyStart: false, pageDay: 2, pageTier: 1, savedDay: 1486, savedTier: 5 }), false);
});

test("the old rule stays: a day-1 game against a big saved game gives way", () => {
  assert.equal(takeAccountsSavedGame({ holdsOnlyEmptyStart: false, pageDay: 1, pageTier: 1, savedDay: 10, savedTier: 1 }), true);
  assert.equal(takeAccountsSavedGame({ holdsOnlyEmptyStart: false, pageDay: 1, pageTier: 1, savedDay: 1, savedTier: 2 }), true);
  assert.equal(takeAccountsSavedGame({ holdsOnlyEmptyStart: false, pageDay: 1, pageTier: 2, savedDay: 1486, savedTier: 5 }), false);
});

// ---- Sending the page's game to the server ---------------------------------

const SEND = { loggedIn: true, holdsOnlyEmptyStart: false, serverAnswered: true, serverHasSavedGame: true, serverSavedGameUnreadable: false };

test("a logged-out page sends nothing, whatever else is true", () => {
  for (const holds of both) for (const answered of both) for (const has of both) for (const bad of both) {
    assert.equal(sendToServerStep({ loggedIn: false, holdsOnlyEmptyStart: holds, serverAnswered: answered, serverHasSavedGame: has, serverSavedGameUnreadable: bad }), "hold");
  }
});

test("a logged-in page with its own game sends it, as always", () => {
  assert.equal(sendToServerStep(SEND), "send");
  // Also while the server is quiet or holds nothing yet.
  assert.equal(sendToServerStep({ ...SEND, serverAnswered: false }), "send");
  assert.equal(sendToServerStep({ ...SEND, serverHasSavedGame: false }), "send");
});

test("THE BUG: only the empty start, the account has a saved game: never sent, taken instead", () => {
  // Measured 2 Dec 2026: within two minutes the empty game was on the server
  // in both copies, no staff in it any more.
  assert.equal(sendToServerStep({ ...SEND, holdsOnlyEmptyStart: true }), "take-saved-game");
});

test("only the empty start and the server has not answered yet: nothing is sent", () => {
  // "No saved game" is not known yet; sending now could bury one.
  assert.equal(sendToServerStep({ ...SEND, holdsOnlyEmptyStart: true, serverAnswered: false, serverHasSavedGame: false }), "hold");
  assert.equal(sendToServerStep({ ...SEND, holdsOnlyEmptyStart: true, serverAnswered: false, serverHasSavedGame: true }), "hold");
});

test("a new account (nothing on the server): its first game is sent", () => {
  assert.equal(sendToServerStep({ ...SEND, holdsOnlyEmptyStart: true, serverHasSavedGame: false }), "send");
});

test("failure: the server's saved game cannot be read: the player's saves are not blocked for ever", () => {
  assert.equal(sendToServerStep({ ...SEND, holdsOnlyEmptyStart: true, serverSavedGameUnreadable: true }), "send");
});

test("a session: empty start, the first send makes the game the account's, later sends go through", () => {
  const page = { startedEmpty: true, tookSavedGameOrNewPlot: false, ownGameSent: false };
  // Nothing on the server: send, and note it.
  assert.equal(sendToServerStep({ ...SEND, holdsOnlyEmptyStart: holdsOnlyEmptyStart(page), serverHasSavedGame: false }), "send");
  page.ownGameSent = true;
  // Now the server holds THIS page's game. It must not be "taken" back over
  // what the player did since.
  assert.equal(sendToServerStep({ ...SEND, holdsOnlyEmptyStart: holdsOnlyEmptyStart(page), serverHasSavedGame: true }), "send");
});

test("a session: login on a browser that showed the login page before", () => {
  const browser = { dayNumber: 1, expansionLevel: 0, totalPlaySeconds: 0, staffMembers: [] };
  const page = { startedEmpty: isUntouchedEmptyGame(browser), tookSavedGameOrNewPlot: false, ownGameSent: false };
  assert.equal(page.startedEmpty, true);
  // Before the login nothing leaves the page.
  assert.equal(sendToServerStep({ ...SEND, loggedIn: false, holdsOnlyEmptyStart: holdsOnlyEmptyStart(page) }), "hold");
  // After it: the young account's saved game is taken...
  assert.equal(takeAccountsSavedGame({ holdsOnlyEmptyStart: holdsOnlyEmptyStart(page), pageDay: 1, pageTier: 1, savedDay: 1, savedTier: 1 }), true);
  // ...and a send that comes first (the doors, a new tier) takes it too.
  assert.equal(sendToServerStep({ ...SEND, holdsOnlyEmptyStart: holdsOnlyEmptyStart(page) }), "take-saved-game");
  page.tookSavedGameOrNewPlot = true;
  // From then on the page holds the account's game and saves it normally.
  assert.equal(sendToServerStep({ ...SEND, holdsOnlyEmptyStart: holdsOnlyEmptyStart(page) }), "send");
});

test("a session: a reload after the account's game is in the browser", () => {
  // The browser now holds a real game (staff, a clock that has run).
  const page = { startedEmpty: isUntouchedEmptyGame(YOUNG_GAME), tookSavedGameOrNewPlot: false, ownGameSent: false };
  assert.equal(page.startedEmpty, false);
  // It is the page's own game: kept against the server's equally young copy,
  // written into the browser and sent as always.
  assert.equal(takeAccountsSavedGame({ holdsOnlyEmptyStart: holdsOnlyEmptyStart(page), pageDay: 1, pageTier: 1, savedDay: 1, savedTier: 1 }), false);
  assert.equal(mayWriteBrowserSave({ loggedInThisVisit: true, holdsOnlyEmptyStart: holdsOnlyEmptyStart(page), serverHasSavedGame: true }), true);
  assert.equal(sendToServerStep({ ...SEND, holdsOnlyEmptyStart: holdsOnlyEmptyStart(page) }), "send");
});

test("a session: a new account reloads before anything happened (its game still looks empty)", () => {
  const page = { startedEmpty: isUntouchedEmptyGame(LOGGED_OUT_PAGE), tookSavedGameOrNewPlot: false, ownGameSent: false };
  assert.equal(page.startedEmpty, true);
  // The server holds the game this account sent when it took its plot. The
  // page takes that one back (nothing is lost) and sends nothing empty over it.
  assert.equal(takeAccountsSavedGame({ holdsOnlyEmptyStart: holdsOnlyEmptyStart(page), pageDay: 1, pageTier: 1, savedDay: 1, savedTier: 1 }), true);
  assert.equal(sendToServerStep({ ...SEND, holdsOnlyEmptyStart: holdsOnlyEmptyStart(page) }), "take-saved-game");
});

// ---- Writing the page's game into the browser ------------------------------

const WRITE = { loggedInThisVisit: true, holdsOnlyEmptyStart: false, serverHasSavedGame: true };

test("a logged-out page writes nothing into the browser", () => {
  for (const holds of both) for (const has of both) {
    assert.equal(mayWriteBrowserSave({ loggedInThisVisit: false, holdsOnlyEmptyStart: holds, serverHasSavedGame: has }), false);
  }
});

test("a logged-in page with its own game writes it (also with no connection)", () => {
  assert.equal(mayWriteBrowserSave(WRITE), true);
  assert.equal(mayWriteBrowserSave({ ...WRITE, serverHasSavedGame: false }), true);
});

test("failure: logged in, the account's saved game never came in: the empty game is not written over the chance to get it", () => {
  assert.equal(mayWriteBrowserSave({ ...WRITE, holdsOnlyEmptyStart: true }), false);
});

test("a new account before its first save reaches the server: the browser's copy is written", () => {
  assert.equal(mayWriteBrowserSave({ ...WRITE, holdsOnlyEmptyStart: true, serverHasSavedGame: false }), true);
});

// ---- Under which account name is the saved game kept? ----------------------

test("right after a sign-up the browser holds no name: the server's link gives it", () => {
  assert.equal(accountNameForSavedGame({ linkedName: "Maria", storedName: null }), "maria");
  assert.equal(accountNameForSavedGame({ linkedName: "maria", storedName: undefined }), "maria");
});

test("the server's link wins over an older name left in the browser", () => {
  assert.equal(accountNameForSavedGame({ linkedName: "nikos", storedName: "maria" }), "nikos");
});

test("no link (the account is open elsewhere, or the answer has not come): the browser's name", () => {
  assert.equal(accountNameForSavedGame({ linkedName: null, storedName: " Maria " }), "maria");
  assert.equal(accountNameForSavedGame({ linkedName: "", storedName: "maria" }), "maria");
});

test("logged out and nothing kept: no account name, so nothing is looked up or sent under one", () => {
  assert.equal(accountNameForSavedGame({ linkedName: null, storedName: null }), null);
  assert.equal(accountNameForSavedGame({ linkedName: "  ", storedName: "" }), null);
});

// ---- Whose game is the one in the browser? (two accounts, one browser) -----

// What the browser holds after X played in it (3 Dec 2026: a chef and two
// waiters), as the page now writes it: with the account's name.
const X_GAME = {
  ...YOUNG_GAME, accountName: "xavier",
  staffMembers: [{ id: "chef-x" }, { id: "waiter-x1" }, { id: "waiter-x2" }],
};
// The same game as a page from before 3 Dec 2026 wrote it: no name in it.
const { accountName: _noName, ...OLD_GAME } = X_GAME;

test("the name in the browser's saved game says whose it is", () => {
  assert.equal(ownerOfBrowserGame(X_GAME), "xavier");
  assert.equal(ownerOfBrowserGame({ ...X_GAME, accountName: "  Xavier " }), "xavier");
});

test("nobody's: no saved game, a saved game from before the change, a name that is not a name", () => {
  assert.equal(ownerOfBrowserGame(undefined), null);
  assert.equal(ownerOfBrowserGame(null), null);
  assert.equal(ownerOfBrowserGame(OLD_GAME), null);
  for (const bad of ["", "   ", 7, null, {}, ["xavier"]]) {
    assert.equal(ownerOfBrowserGame({ ...X_GAME, accountName: bad }), null, JSON.stringify(bad));
  }
});

test("an empty game nobody played is nobody's, whatever name is on it", () => {
  assert.equal(ownerOfBrowserGame({ ...LOGGED_OUT_PAGE, accountName: "xavier" }), null);
});

test("THE BUG: another account's game in the browser counts as no game", () => {
  const facts = { gameOwner: ownerOfBrowserGame(X_GAME), accountName: "yanna" };
  assert.equal(isAnotherAccountsGame(facts), true);
  assert.equal(browserGameAtLogin(facts), "start-again-without-it");
});

test("the account's own game is kept, as before", () => {
  for (const me of ["xavier", "Xavier", " xavier "]) {
    const facts = { gameOwner: ownerOfBrowserGame(X_GAME), accountName: me };
    assert.equal(isAnotherAccountsGame(facts), false, me);
    assert.equal(browserGameAtLogin(facts), "keep", me);
  }
});

test("a saved game from before the change (no name in it) goes to whoever logs in first", () => {
  for (const me of ["xavier", "yanna", "zoe"]) {
    const facts = { gameOwner: ownerOfBrowserGame(OLD_GAME), accountName: me };
    assert.equal(isAnotherAccountsGame(facts), false, me);
    assert.equal(browserGameAtLogin(facts), "keep", me);
  }
});

test("nobody logged in yet: the game stays where it is, whoever's it is", () => {
  for (const me of [null, undefined, "", "  "]) {
    assert.equal(browserGameAtLogin({ gameOwner: "xavier", accountName: me }), "keep");
  }
});

test("no saved game in the browser: nothing to drop", () => {
  assert.equal(browserGameAtLogin({ gameOwner: ownerOfBrowserGame(undefined), accountName: "yanna" }), "keep");
  assert.equal(browserGameAtLogin({ gameOwner: ownerOfBrowserGame(LOGGED_OUT_PAGE), accountName: "yanna" }), "keep");
});

test("THE BUG: a page built from another account's game sends nothing as this account's", () => {
  for (const emptyStart of both) for (const answered of both) for (const has of both) {
    assert.equal(sendToServerStep({
      ...SEND, holdsOnlyEmptyStart: emptyStart, serverAnswered: answered, serverHasSavedGame: has,
      holdsAnotherAccountsGame: true,
    }), "hold");
  }
  // Without the fact (the account's own game) nothing changes.
  assert.equal(sendToServerStep({ ...SEND, holdsAnotherAccountsGame: false }), "send");
});

test("a page built from another account's game writes nothing into the browser", () => {
  for (const holds of both) for (const has of both) {
    assert.equal(mayWriteBrowserSave({
      loggedInThisVisit: true, holdsOnlyEmptyStart: holds, serverHasSavedGame: has,
      holdsAnotherAccountsGame: true,
    }), false);
  }
  assert.equal(mayWriteBrowserSave({ ...WRITE, holdsAnotherAccountsGame: false }), true);
});

test("the account's saved game is not put on top of another account's game", () => {
  // Not even the big one over a day-1 game (the old rule): the page starts again first.
  assert.equal(takeAccountsSavedGame({
    holdsOnlyEmptyStart: false, pageDay: 1, pageTier: 1, savedDay: 40, savedTier: 3,
    holdsAnotherAccountsGame: true,
  }), false);
  assert.equal(takeAccountsSavedGame({
    holdsOnlyEmptyStart: false, pageDay: 1, pageTier: 1, savedDay: 40, savedTier: 3,
    holdsAnotherAccountsGame: false,
  }), true);
});

test("a session: Y logs in on the browser X played in", () => {
  // The page opens on X's game; nobody is logged in.
  const gameOwner = ownerOfBrowserGame(X_GAME);
  assert.equal(browserGameAtLogin({ gameOwner, accountName: null }), "keep");
  // Y logs in. X's game is not Y's: nothing of it is sent, written or mixed.
  const mixed = isAnotherAccountsGame({ gameOwner, accountName: "yanna" });
  assert.equal(mixed, true);
  assert.equal(sendToServerStep({ ...SEND, holdsAnotherAccountsGame: mixed }), "hold");
  assert.equal(mayWriteBrowserSave({ ...WRITE, holdsAnotherAccountsGame: mixed }), false);
  assert.equal(browserGameAtLogin({ gameOwner, accountName: "yanna" }), "start-again-without-it");
  // The page starts again with X's game gone from the browser: an empty start.
  const page = { startedEmpty: isUntouchedEmptyGame(undefined), tookSavedGameOrNewPlot: false, ownGameSent: false };
  const again = isAnotherAccountsGame({ gameOwner: ownerOfBrowserGame(undefined), accountName: "yanna" });
  assert.equal(again, false);
  // It takes Y's saved game, young as it is, and never sends an empty one over it.
  assert.equal(takeAccountsSavedGame({
    holdsOnlyEmptyStart: holdsOnlyEmptyStart(page), pageDay: 1, pageTier: 1, savedDay: 1, savedTier: 1,
    holdsAnotherAccountsGame: again,
  }), true);
  assert.equal(sendToServerStep({ ...SEND, holdsOnlyEmptyStart: holdsOnlyEmptyStart(page), holdsAnotherAccountsGame: again }), "take-saved-game");
  // Kept in the browser, the game now carries Y's name: the next visit keeps it.
  const kept = JSON.parse(withOwnerName(JSON.stringify(YOUNG_GAME), "Yanna"));
  assert.equal(browserGameAtLogin({ gameOwner: ownerOfBrowserGame(kept), accountName: "yanna" }), "keep");
  // And X, back on this browser later, does not get Y's game either.
  assert.equal(browserGameAtLogin({ gameOwner: ownerOfBrowserGame(kept), accountName: "xavier" }), "start-again-without-it");
});

test("a session: a new account is made in the browser X played in", () => {
  const gameOwner = ownerOfBrowserGame(X_GAME);
  assert.equal(browserGameAtLogin({ gameOwner, accountName: "zoe" }), "start-again-without-it");
  // The page starts again empty; the server has nothing for the new account,
  // so its first game is its own (and its tutorial is not X's finished one).
  const page = { startedEmpty: true, tookSavedGameOrNewPlot: false, ownGameSent: false };
  assert.equal(sendToServerStep({ ...SEND, holdsOnlyEmptyStart: holdsOnlyEmptyStart(page), serverHasSavedGame: false }), "send");
});

// ---- The name the page writes into the browser's saved game ----------------

test("the name written is the account logged in now", () => {
  assert.equal(ownerNameToWrite({ accountName: "Yanna", knownEarlierThisVisit: "yanna", gameOwner: null }), "yanna");
  // A game with no name gets the name of whoever logged in first.
  assert.equal(ownerNameToWrite({ accountName: "yanna", knownEarlierThisVisit: null, gameOwner: null }), "yanna");
});

test("'Log out' writes on its way out, when the server links nobody: the name from earlier in the visit", () => {
  assert.equal(ownerNameToWrite({ accountName: null, knownEarlierThisVisit: "xavier", gameOwner: null }), "xavier");
});

test("failure: no name known at all: the name the game came with is kept, never dropped", () => {
  assert.equal(ownerNameToWrite({ accountName: null, knownEarlierThisVisit: null, gameOwner: "xavier" }), "xavier");
  assert.equal(ownerNameToWrite({ accountName: "", knownEarlierThisVisit: undefined, gameOwner: null }), null);
});

test("the server's copy gets the account's name when it is kept in the browser", () => {
  const kept = JSON.parse(withOwnerName(JSON.stringify(YOUNG_GAME), "Yanna"));
  assert.equal(kept.accountName, "yanna");
  assert.deepEqual({ ...kept, accountName: undefined }, { ...YOUNG_GAME, accountName: undefined });
});

test("a name the server's copy brings along is not trusted", () => {
  assert.equal(JSON.parse(withOwnerName(JSON.stringify(X_GAME), "yanna")).accountName, "yanna");
  // No account known: the copy is kept without anybody's name.
  assert.equal("accountName" in JSON.parse(withOwnerName(JSON.stringify(X_GAME), null)), false);
});

test("failure: a saved game that cannot be read comes back unchanged", () => {
  for (const text of ["", "not json", "[1,2]", "null", "7"]) assert.equal(withOwnerName(text, "yanna"), text);
});
