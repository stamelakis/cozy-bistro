// Tests of the rules for the waits while the game opens (login form, a new
// account's plot, the "Setting up your restaurant…" screen) and of the
// start quality. Run: `npm run test:page` in v2/.
import { test } from "node:test";
import assert from "node:assert/strict";
import {
  authGateStep, plotStep, staffReadyToReveal,
  LOGIN_FORM_FALLBACK_MS, NEW_ACCOUNT_FALLBACK_MS,
} from "../src/game/openingRules.ts";
import { qualityFromSaved } from "../src/game/GraphicsQuality.ts";

const both = [true, false];

// ---- Login form -----------------------------------------------------------

test("visitor, server has answered: the login form shows at once, no clock", () => {
  assert.equal(authGateStep({ loggedIn: false, serverAnswered: true, waitedMs: 0 }), "show-login");
});

test("logged-in player: never the login form, however long it took", () => {
  // The bug of 2 Dec 2026: after a long freeze the form showed for 3.4 s to
  // a player who was logged in.
  for (const serverAnswered of both) {
    for (const waitedMs of [0, 100, LOGIN_FORM_FALLBACK_MS, 60_000]) {
      assert.equal(authGateStep({ loggedIn: true, serverAnswered, waitedMs }), "enter");
    }
  }
});

test("server silent: the loading screen stays, then the form as the way out", () => {
  assert.equal(authGateStep({ loggedIn: false, serverAnswered: false, waitedMs: 0 }), "wait");
  assert.equal(authGateStep({ loggedIn: false, serverAnswered: false, waitedMs: LOGIN_FORM_FALLBACK_MS - 100 }), "wait");
  assert.equal(authGateStep({ loggedIn: false, serverAnswered: false, waitedMs: LOGIN_FORM_FALLBACK_MS }), "show-login");
});

// ---- A new account's plot -------------------------------------------------

test("new account, server has answered: gets its plot at once, no clock", () => {
  assert.equal(plotStep({ hasRestaurant: false, serverAnswered: true, waitedMs: 0 }), "claim");
});

test("returning player: goes into their restaurant, never gets a new plot", () => {
  for (const serverAnswered of both) {
    for (const waitedMs of [0, NEW_ACCOUNT_FALLBACK_MS, 60_000]) {
      assert.equal(plotStep({ hasRestaurant: true, serverAnswered, waitedMs }), "enter");
    }
  }
});

test("server silent: nobody is taken for a new player before the old 6 s", () => {
  // Taking a returning player for a new one empties their staff roster, so
  // without the server's answer the old clock still applies in full.
  assert.equal(plotStep({ hasRestaurant: false, serverAnswered: false, waitedMs: 0 }), "wait");
  assert.equal(plotStep({ hasRestaurant: false, serverAnswered: false, waitedMs: NEW_ACCOUNT_FALLBACK_MS - 100 }), "wait");
  assert.equal(plotStep({ hasRestaurant: false, serverAnswered: false, waitedMs: NEW_ACCOUNT_FALLBACK_MS }), "claim");
});

// ---- "Setting up your restaurant…" ---------------------------------------

test("restaurant without staff: nothing to wait for once the server answered", () => {
  for (const localStaffBuilt of both) {
    assert.equal(staffReadyToReveal({ serverAnswered: true, serverStaff: 0, localStaffBuilt }), true);
  }
});

test("no staff rows and no answer yet: keep waiting (it may be an empty cache)", () => {
  for (const localStaffBuilt of both) {
    assert.equal(staffReadyToReveal({ serverAnswered: false, serverStaff: 0, localStaffBuilt }), false);
  }
});

test("restaurant with staff: the screen stays until the page has its figures", () => {
  // Lifting earlier puts the server's positions on nobody: the staff are
  // then seen walking in from the door.
  for (const serverAnswered of both) {
    assert.equal(staffReadyToReveal({ serverAnswered, serverStaff: 3, localStaffBuilt: false }), false);
    assert.equal(staffReadyToReveal({ serverAnswered, serverStaff: 3, localStaffBuilt: true }), true);
  }
});

// ---- Start quality --------------------------------------------------------

test("a new player starts on Medium", () => {
  assert.equal(qualityFromSaved(null), "medium");
});

test("a player who chose a quality keeps it, High included", () => {
  for (const q of ["low", "medium", "high"]) assert.equal(qualityFromSaved(q), q);
});

test("a broken saved value counts as no choice", () => {
  for (const raw of ["", "ultra", "HIGH", "undefined"]) assert.equal(qualityFromSaved(raw), "medium");
});
