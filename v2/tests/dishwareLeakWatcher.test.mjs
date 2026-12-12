// Tests of the page's plate watchdog: it may add "missing" plates back by
// itself only when the page keeps the pool. Run: `npm run test:page` in v2/.
import { test } from "node:test";
import assert from "node:assert/strict";
import { DishwareLeakWatcher } from "../src/systems/DishwareLeakWatcher.ts";

/** A minute of one-second checks with one plate of 40 missing, well past
 * the watcher's boot settle. Returns how often it "restored". */
function restoresOverAMinute(t, autoRestore) {
  let now = 0;
  t.mock.method(performance, "now", () => now);
  t.mock.method(console, "warn", () => {});
  t.mock.method(console, "info", () => {});
  let restores = 0;
  const dishware = {
    getLifetimeAdded: () => 40,
    getOwned: (kind) => (kind === "plate" ? 19 : 20),
    reconcileToLifetime: () => { restores += 1; return { restored: 1, trimmed: 0 }; },
  };
  const inFlight = { getInFlightDishCount: () => 0, getInFlightList: () => [] };
  const watcher = new DishwareLeakWatcher(dishware, inFlight, { autoRestore });
  now = 60_000;
  for (let i = 0; i < 60; i += 1) { now += 1000; watcher.checkOnce(); }
  return restores;
}

test("server keeps the pool: a count that looks short is left alone", (t) => {
  assert.equal(restoresOverAMinute(t, false), 0);
});

test("page keeps the pool: a settled loss is restored, as before", (t) => {
  assert.ok(restoresOverAMinute(t, true) > 0);
});
