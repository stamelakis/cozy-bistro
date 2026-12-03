// Tests of the rules for which saved game wins: the browser's, the page's or
// the account's on the server (a login on a browser that has shown the login
// page before). Run: `npm run test:page` in v2/.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  isUntouchedEmptyGame, holdsOnlyEmptyStart, takeAccountsSavedGame,
  sendToServerStep, mayWriteBrowserSave, accountNameForSavedGame,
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
