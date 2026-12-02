// Tests of the rule for what a player sees on entering the restaurant:
// the first-visit guide, the tutorial chef, or neither.
// Run: `npm run test:page` in v2/.
import { test } from "node:test";
import assert from "node:assert/strict";
import { tutorialOnEntry } from "../src/game/tutorialEntryRules.ts";

const doors = [true, false];

test("unfinished tutorial, doors still closed: the chef comes back", () => {
  assert.equal(tutorialOnEntry({ guideSeen: true, tutorialDone: false, restaurantOpen: false }), "chef");
});

test("unfinished tutorial, doors already OPEN: the chef comes back too", () => {
  // The case of 2 Dec 2026: a reload after the "first guest" step used to
  // lose the chef for good.
  assert.equal(tutorialOnEntry({ guideSeen: true, tutorialDone: false, restaurantOpen: true }), "chef");
});

test("finished or skipped tutorial: no chef, whatever the doors", () => {
  for (const restaurantOpen of doors) {
    assert.equal(tutorialOnEntry({ guideSeen: true, tutorialDone: true, restaurantOpen }), "none");
  }
});

test("first visit in this browser: the guide comes first, not the chef", () => {
  for (const restaurantOpen of doors) {
    for (const tutorialDone of doors) {
      assert.equal(tutorialOnEntry({ guideSeen: false, tutorialDone, restaurantOpen }), "guide");
    }
  }
});

test("the doors never change the answer", () => {
  for (const guideSeen of doors) {
    for (const tutorialDone of doors) {
      assert.equal(
        tutorialOnEntry({ guideSeen, tutorialDone, restaurantOpen: true }),
        tutorialOnEntry({ guideSeen, tutorialDone, restaurantOpen: false }),
      );
    }
  }
});
