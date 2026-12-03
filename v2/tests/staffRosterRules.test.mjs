// Tests of the rules for the page's staff list against the server's while
// the game opens (the "ghost staff" clean-up and the staff figures after a
// login from another browser). Run: `npm run test:page` in v2/.
import { test } from "node:test";
import assert from "node:assert/strict";
import {
  pageLacksAccountsStaff, ghostStaffStep, staffFiguresReady,
  staffRevealLimitMs, SAVED_GAME_REVEAL_LIMIT_MS,
} from "../src/game/staffRosterRules.ts";
import { staffReadyToReveal, STAFF_REVEAL_FALLBACK_MS } from "../src/game/openingRules.ts";

const both = [true, false];
const STAFF = ["chef-1", "waiter-2", "waiter-3"];

// ---- Does the page hold the account's staff? -------------------------------

test("server has staff, page's list empty: the page does not hold the account's game yet", () => {
  assert.equal(pageLacksAccountsStaff({ pageStaff: [], serverStaff: STAFF }), true);
  assert.equal(pageLacksAccountsStaff({ pageStaff: [], serverStaff: ["chef-1"] }), true);
});

test("nobody on either side (a new restaurant): nothing is lacking", () => {
  assert.equal(pageLacksAccountsStaff({ pageStaff: [], serverStaff: [] }), false);
});

test("a list with anybody on it counts as the account's", () => {
  assert.equal(pageLacksAccountsStaff({ pageStaff: STAFF, serverStaff: STAFF }), false);
  assert.equal(pageLacksAccountsStaff({ pageStaff: ["chef-1"], serverStaff: STAFF }), false);
  assert.equal(pageLacksAccountsStaff({ pageStaff: STAFF, serverStaff: [] }), false);
});

// ---- The clean-up of leftover staff on the server --------------------------

test("login from another browser, saved game not in yet: NOBODY is removed", () => {
  // The bug measured on 2 Dec 2026: 0.4 s after the login the page's empty
  // list was compared with the server's three staff and all three were
  // removed; the saved game arrived 5 s later.
  assert.equal(ghostStaffStep({ pageStaff: [], serverStaff: STAFF }), "wait");
});

test("the saved game is in: the account's staff all stay", () => {
  assert.deepEqual(ghostStaffStep({ pageStaff: STAFF, serverStaff: STAFF }), { remove: [] });
  // Whatever order the two sides list them in.
  assert.deepEqual(ghostStaffStep({ pageStaff: [...STAFF].reverse(), serverStaff: STAFF }), { remove: [] });
});

test("real leftovers still go: on the server, not on the page's list", () => {
  assert.deepEqual(ghostStaffStep({
    pageStaff: ["chef-1", "waiter-3"],
    serverStaff: ["chef-1", "waiter-OLD", "waiter-3", "errand-OLD"],
  }), { remove: ["waiter-OLD", "errand-OLD"] });
});

test("a list of new ids against a server of old ones: the old ones all go", () => {
  // What the clean-up was written for: an old saved game that gave its staff
  // new ids on every visit.
  assert.deepEqual(ghostStaffStep({
    pageStaff: ["chef-NEW", "waiter-NEW"], serverStaff: STAFF,
  }), { remove: STAFF });
});

test("a new restaurant: nothing on either side, nothing to remove, no waiting", () => {
  assert.deepEqual(ghostStaffStep({ pageStaff: [], serverStaff: [] }), { remove: [] });
});

test("staff on the page that the server does not know are never 'removed'", () => {
  assert.deepEqual(ghostStaffStep({
    pageStaff: ["chef-1", "waiter-NEW"], serverStaff: ["chef-1"],
  }), { remove: [] });
  assert.deepEqual(ghostStaffStep({ pageStaff: STAFF, serverStaff: [] }), { remove: [] });
});

test("the rule never removes anybody who is on the page's list", () => {
  const lists = [[], ["chef-1"], STAFF, ["x", "waiter-2"]];
  for (const pageStaff of lists) for (const serverStaff of lists) {
    const step = ghostStaffStep({ pageStaff, serverStaff });
    if (step === "wait") { assert.equal(pageStaff.length, 0); continue; }
    for (const id of step.remove) {
      assert.equal(pageStaff.includes(id), false);
      assert.equal(serverStaff.includes(id), true);
    }
  }
});

// ---- The staff figures and the "Setting up your restaurant…" screen --------

test("figures 'built' for an empty list while the server has staff: not ready", () => {
  // Right after such a login the page HAS finished building figures: for
  // nobody. The server's places must not be put on nobody.
  assert.equal(staffFiguresReady({ pageStaff: [], serverStaff: STAFF, figuresBuiltForList: true }), false);
});

test("saved game in, its figures still being built: not ready; built: ready", () => {
  assert.equal(staffFiguresReady({ pageStaff: STAFF, serverStaff: STAFF, figuresBuiltForList: false }), false);
  assert.equal(staffFiguresReady({ pageStaff: STAFF, serverStaff: STAFF, figuresBuiltForList: true }), true);
});

test("a new restaurant goes by the figures alone, as before", () => {
  for (const figuresBuiltForList of both) {
    assert.equal(staffFiguresReady({ pageStaff: [], serverStaff: [], figuresBuiltForList }), figuresBuiltForList);
  }
});

test("staff the server does not know yet (first registration): ready once built", () => {
  assert.equal(staffFiguresReady({ pageStaff: STAFF, serverStaff: [], figuresBuiltForList: true }), true);
});

test("with the screen's rule: it waits for the saved game and then for its figures", () => {
  const reveal = (pageStaff, figuresBuiltForList) => staffReadyToReveal({
    serverAnswered: true, serverStaff: STAFF.length,
    localStaffBuilt: staffFiguresReady({ pageStaff, serverStaff: STAFF, figuresBuiltForList }),
  });
  // Login from another browser, in the order it happens:
  assert.equal(reveal([], true), false);     // empty game, "built" for nobody
  assert.equal(reveal(STAFF, false), false); // saved game in, figures on the way
  assert.equal(reveal(STAFF, true), true);   // figures standing
});

test("the screen waits longer only while the saved game is really on its way", () => {
  const usualLimitMs = STAFF_REVEAL_FALLBACK_MS;
  // Measured 2 Dec 2026: the saved game came 5.3 s after the login and the
  // usual 6 s lifted the screen 0.25 s before the first figure stood.
  assert.equal(staffRevealLimitMs({ pageStaff: [], serverStaff: STAFF, savedGameOnItsWay: true, usualLimitMs }), SAVED_GAME_REVEAL_LIMIT_MS);
  // The page gives up on a saved game after 12 s; the screen must outlast it.
  assert.ok(SAVED_GAME_REVEAL_LIMIT_MS > 12000);
  assert.ok(SAVED_GAME_REVEAL_LIMIT_MS > usualLimitMs);
});

test("every other visit keeps the usual limit", () => {
  const usualLimitMs = STAFF_REVEAL_FALLBACK_MS;
  for (const savedGameOnItsWay of both) {
    // A reload, a new restaurant, staff the server does not know yet.
    assert.equal(staffRevealLimitMs({ pageStaff: STAFF, serverStaff: STAFF, savedGameOnItsWay, usualLimitMs }), usualLimitMs);
    assert.equal(staffRevealLimitMs({ pageStaff: [], serverStaff: [], savedGameOnItsWay, usualLimitMs }), usualLimitMs);
    assert.equal(staffRevealLimitMs({ pageStaff: STAFF, serverStaff: [], savedGameOnItsWay, usualLimitMs }), usualLimitMs);
  }
  // An empty list with no saved game coming (it was not loaded, or given up
  // on): no reason to keep the player waiting.
  assert.equal(staffRevealLimitMs({ pageStaff: [], serverStaff: STAFF, savedGameOnItsWay: false, usualLimitMs }), usualLimitMs);
});

test("the longer limit never shortens a limit that is already longer", () => {
  assert.equal(staffRevealLimitMs({ pageStaff: [], serverStaff: STAFF, savedGameOnItsWay: true, usualLimitMs: 30000 }), 30000);
});

test("with the screen's rule: a new account is not held up", () => {
  assert.equal(staffReadyToReveal({
    serverAnswered: true, serverStaff: 0,
    localStaffBuilt: staffFiguresReady({ pageStaff: [], serverStaff: [], figuresBuiltForList: true }),
  }), true);
});

// ---- A page built from another account's game (two accounts, one browser) --

test("THE BUG: the page's list is another account's: the account's own chef is NOT removed", () => {
  // Measured 3 Dec 2026: Y logged in on the browser X played in. The page's
  // list was X's three; the server held Y's chef, and he was removed.
  const facts = { pageStaff: STAFF, serverStaff: ["chef-y"], listIsAnotherAccounts: true };
  assert.equal(pageLacksAccountsStaff(facts), true);
  assert.equal(ghostStaffStep(facts), "wait");
  // Without the fact this is how a real leftover looks, and he goes.
  assert.deepEqual(ghostStaffStep({ ...facts, listIsAnotherAccounts: false }), { remove: ["chef-y"] });
});

test("another account's list: nobody is removed whatever is on either side", () => {
  for (const pageStaff of [[], STAFF]) for (const serverStaff of [[], STAFF, ["chef-y"]]) {
    assert.equal(ghostStaffStep({ pageStaff, serverStaff, listIsAnotherAccounts: true }), "wait");
  }
});

test("another account's figures are not the account's staff standing ready", () => {
  assert.equal(staffFiguresReady({ pageStaff: STAFF, serverStaff: ["chef-y"], figuresBuiltForList: true, listIsAnotherAccounts: true }), false);
  assert.equal(staffFiguresReady({ pageStaff: STAFF, serverStaff: STAFF, figuresBuiltForList: true, listIsAnotherAccounts: false }), true);
});
