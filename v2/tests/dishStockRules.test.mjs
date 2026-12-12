// Tests of the rule for sending a restaurant's dishes to a server that has
// none of them. Run: `npm run test:page` in v2/.
import { test } from "node:test";
import assert from "node:assert/strict";
import { kindsTheServerLacks } from "../src/game/dishStockRules.ts";

const server = (over) => ({ poolKinds: [], washLoads: [], guests: [], ...over });
const guest = (reservedDishTiers, orderAppliances = "", dishesSettled = false) =>
  ({ reservedDishTiers, orderAppliances, dishesSettled });

test("nothing on the server: both kinds are sent", () => {
  assert.deepEqual(kindsTheServerLacks(server({})), ["plate", "glass"]);
});

test("the plates ran out but glasses are there: only plates", () => {
  assert.deepEqual(kindsTheServerLacks(server({ poolKinds: ["glass", "glass"] })), ["plate"]);
});

test("both kinds there, clean or dirty: nothing is sent", () => {
  assert.deepEqual(kindsTheServerLacks(server({ poolKinds: ["plate", "glass"] })), []);
});

test("dishes in the dishwasher are not missing", () => {
  assert.deepEqual(kindsTheServerLacks(server({ washLoads: [{ plates: 4, glasses: 0 }] })), ["glass"]);
});

test("a guest holding a dish of a missing kind: no answer yet", () => {
  assert.equal(kindsTheServerLacks(server({ guests: [guest(""), guest("0,2", "stove,oven")] })), null);
  assert.equal(kindsTheServerLacks(server({ poolKinds: ["plate"], guests: [guest("1", "bar")] })), null);
});

test("a guest holding a glass does not hold back the missing plates", () => {
  assert.deepEqual(
    kindsTheServerLacks(server({ poolKinds: ["glass"], guests: [guest("0,1", "stove,bar")] })),
    ["plate"],
  );
});

test("guests who got no dish, or gave it back, do not hold the answer back", () => {
  const guests = [guest(""), guest("0", "stove"), guest("0,0", "stove,bar"), guest("3", "stove", true)];
  assert.deepEqual(kindsTheServerLacks(server({ guests })), ["plate", "glass"]);
});
