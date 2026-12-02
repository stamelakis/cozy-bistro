// Tests of the rule that picks the warning banner's lines.
// Run: `npm run test:page` in v2/ (plain node, no extra packages: node 24
// reads the .ts file directly because it holds only types and functions).
import { test } from "node:test";
import assert from "node:assert/strict";
import { pickServiceAlerts, alertSignature } from "../src/ui/serviceAlertRules.ts";

/** A healthy, staffed, open restaurant with a menu: nothing to warn about. */
const ok = {
  signedIn: true,
  tutorialRunning: false,
  restaurantOpen: true,
  activeWaiters: 1,
  activeChefs: 1,
  activeBarmen: 0,
  activeErrands: 1,
  autoShopOn: true,
  tableSeats: 4,
  barSeats: 0,
  menuFood: 3,
  menuDrinks: 0,
  ownsPlates: true,
  cleanPlates: 8,
  ownsGlasses: false,
  cleanGlasses: 0,
  stuckIngredients: [],
};
const ids = (facts) => pickServiceAlerts({ ...ok, ...facts }).map((a) => a.id);
const one = (facts, id) => pickServiceAlerts({ ...ok, ...facts }).find((a) => a.id === id);

test("a staffed restaurant with a menu shows no banner", () => {
  assert.deepEqual(ids({}), []);
});

test("no waiter: one line, button opens Staff on the waiter", () => {
  assert.deepEqual(ids({ activeWaiters: 0 }), ["no-waiter"]);
  const a = one({ activeWaiters: 0 }, "no-waiter");
  assert.equal(a.target, "staff");
  assert.equal(a.staffRole, "waiter");
  assert.equal(a.text, "No waiter on shift — guests can't order.");
});

test("no chef: one line, button opens Staff on the chef", () => {
  assert.deepEqual(ids({ activeChefs: 0 }), ["no-chef"]);
  const a = one({ activeChefs: 0 }, "no-chef");
  assert.equal(a.target, "staff");
  assert.equal(a.staffRole, "chef");
  assert.equal(a.text, "No chef on shift — nothing gets cooked.");
});

test("empty menu: one line, button opens Recipes", () => {
  assert.deepEqual(ids({ menuFood: 0, menuDrinks: 0 }), ["empty-menu"]);
  const a = one({ menuFood: 0, menuDrinks: 0 }, "empty-menu");
  assert.equal(a.target, "recipes");
  assert.equal(a.button, "Open Recipes");
});

test("the player who skipped the tutorial (no staff, no menu) gets all three, in order", () => {
  assert.deepEqual(
    ids({ activeWaiters: 0, activeChefs: 0, menuFood: 0, tableSeats: 0, ownsPlates: false, cleanPlates: 0 }),
    ["no-waiter", "no-chef", "empty-menu"],
  );
});

test("nothing at all while the tutorial runs, even with every problem at once", () => {
  assert.deepEqual(
    ids({
      tutorialRunning: true, activeWaiters: 0, activeChefs: 0, menuFood: 0,
      cleanPlates: 0, stuckIngredients: ["Tomato"],
    }),
    [],
  );
});

test("nothing before login", () => {
  assert.deepEqual(ids({ signedIn: false, activeWaiters: 0, activeChefs: 0, menuFood: 0 }), []);
});

test("closed doors: no staffing or menu lines, shortages still show", () => {
  assert.deepEqual(
    ids({ restaurantOpen: false, activeWaiters: 0, activeChefs: 0, menuFood: 0, cleanPlates: 0 }),
    ["no-plates"],
  );
});

test("benched staff do not count: the caller passes ACTIVE counts, zero means the line shows", () => {
  // (Counting only non-benched members is the banner's job; here: 0 active = warned.)
  assert.deepEqual(ids({ activeWaiters: 0, activeChefs: 0 }), ["no-waiter", "no-chef"]);
});

// ── the barman halves of the server's staffing rules ──────────────────────

test("a bar-only room run by a barman is not told to hire a waiter", () => {
  assert.deepEqual(
    ids({ activeWaiters: 0, activeBarmen: 1, tableSeats: 0, barSeats: 4, menuFood: 0, menuDrinks: 2, activeChefs: 0 }),
    [],
  );
});

test("a bar-only room WITHOUT a barman still needs someone to take orders", () => {
  assert.deepEqual(ids({ activeWaiters: 0, activeBarmen: 0, tableSeats: 0, barSeats: 4 }), ["no-waiter"]);
});

test("tables and a bar with a barman but no waiter: the line names the tables", () => {
  const a = one({ activeWaiters: 0, activeBarmen: 1, tableSeats: 4, barSeats: 2 }, "no-waiter");
  assert.equal(a.text, "No waiter on shift — guests at the tables can't order.");
});

test("a drinks-only menu with a barman needs no chef", () => {
  assert.deepEqual(ids({ activeChefs: 0, activeBarmen: 1, menuFood: 0, menuDrinks: 2 }), []);
});

test("food and drinks with a barman but no chef: the line says food", () => {
  const a = one({ activeChefs: 0, activeBarmen: 1, menuFood: 2, menuDrinks: 2 }, "no-chef");
  assert.equal(a.text, "No chef on shift — food can't be cooked.");
});

test("empty menu with a barman but no chef: only the menu line (drinks alone would be fine)", () => {
  assert.deepEqual(ids({ activeChefs: 0, activeBarmen: 1, menuFood: 0, menuDrinks: 0 }), ["empty-menu"]);
});

// ── nobody buys ingredients (Auto-shop off / no errand helper) ────────────
// The server buys ingredients only when Auto-shop is on AND an errand helper
// is on shift; there is no way to buy by hand. Without both, a kitchen with a
// chef and a menu cooks nothing and guests walk out after two minutes.

test("Auto-shop off: one line, button opens the Pantry", () => {
  assert.deepEqual(ids({ autoShopOn: false }), ["autoshop-off"]);
  const a = one({ autoShopOn: false }, "autoshop-off");
  assert.equal(a.target, "pantry");
  assert.equal(a.button, "Open Pantry");
  assert.equal(a.text, "Auto-shop is off — nobody buys ingredients, so nothing can be cooked.");
});

test("no errand helper on shift: one line, button opens Staff on the errand helper", () => {
  assert.deepEqual(ids({ activeErrands: 0 }), ["no-errand"]);
  const a = one({ activeErrands: 0 }, "no-errand");
  assert.equal(a.target, "staff");
  assert.equal(a.button, "Open Staff");
  assert.equal(a.staffRole, "errand");
  assert.equal(a.text, "No errand helper on shift — nobody buys ingredients, so nothing can be cooked.");
});

test("Auto-shop on and a helper on shift: neither line", () => {
  assert.deepEqual(ids({ autoShopOn: true, activeErrands: 1 }), []);
});

test("Auto-shop off AND no helper: both lines, the switch first", () => {
  assert.deepEqual(ids({ autoShopOn: false, activeErrands: 0 }), ["autoshop-off", "no-errand"]);
});

test("neither line while the tutorial is still running", () => {
  assert.deepEqual(ids({ tutorialRunning: true, autoShopOn: false, activeErrands: 0 }), []);
});

test("neither line while something bigger is missing: no chef, or an empty menu", () => {
  assert.deepEqual(ids({ autoShopOn: false, activeErrands: 0, activeChefs: 0 }), ["no-chef"]);
  assert.deepEqual(ids({ autoShopOn: false, activeErrands: 0, menuFood: 0 }), ["empty-menu"]);
});

test("neither line behind closed doors", () => {
  assert.deepEqual(ids({ restaurantOpen: false, autoShopOn: false, activeErrands: 0 }), []);
});

test("a drinks menu with a barman needs ingredients too", () => {
  const bar = { activeChefs: 0, activeBarmen: 1, menuFood: 0, menuDrinks: 2 };
  assert.deepEqual(ids({ ...bar, autoShopOn: false }), ["autoshop-off"]);
  assert.deepEqual(ids({ ...bar, activeErrands: 0 }), ["no-errand"]);
});

test("the shopping lines come after the staffing lines and before the shortages", () => {
  assert.deepEqual(
    ids({ activeWaiters: 0, autoShopOn: false, cleanPlates: 0 }),
    ["no-waiter", "autoshop-off", "no-plates"],
  );
});

// ── the lines that were there before ──────────────────────────────────────

test("plates and glasses: only when owned and none clean, button opens the Pantry", () => {
  assert.deepEqual(ids({ cleanPlates: 0 }), ["no-plates"]);
  assert.deepEqual(ids({ ownsPlates: false, cleanPlates: 0 }), []);
  assert.deepEqual(ids({ ownsGlasses: true, cleanGlasses: 0 }), ["no-glasses"]);
  assert.equal(one({ cleanPlates: 0 }, "no-plates").target, "pantry");
});

test("stuck ingredients: three names then a count, button opens Staff on the errand helper", () => {
  const a = one({ stuckIngredients: ["Tomato", "Cheese", "Flour", "Egg", "Milk"] }, "no-ingredients");
  assert.equal(a.text, "Out of Tomato, Cheese, Flour, +2 more (none on the way) — some dishes can't be cooked.");
  assert.equal(a.target, "staff");
  assert.equal(a.staffRole, "errand");
});

test("staffing lines come before shortages", () => {
  assert.deepEqual(
    ids({ activeWaiters: 0, cleanPlates: 0, stuckIngredients: ["Tomato"] }),
    ["no-waiter", "no-plates", "no-ingredients"],
  );
});

test("the signature changes when the set of lines or a line's wording changes", () => {
  const sig = (facts) => alertSignature(pickServiceAlerts({ ...ok, ...facts }));
  assert.equal(sig({}), "");
  assert.notEqual(sig({ activeWaiters: 0 }), sig({ activeWaiters: 0, activeChefs: 0 }));
  assert.notEqual(sig({ stuckIngredients: ["Tomato"] }), sig({ stuckIngredients: ["Cheese"] }));
  assert.equal(sig({ activeWaiters: 0 }), sig({ activeWaiters: 0, cleanPlates: 3 }));
});
