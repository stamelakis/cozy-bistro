// Tests of the rule for sending a restaurant's dishes to a server that has
// none of them. Run: `npm run test:page` in v2/.
import { test } from "node:test";
import assert from "node:assert/strict";
import { kindsTheServerLacks, dishesHeldByGuests } from "../src/game/dishStockRules.ts";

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

// A guest getting up keeps the plate until the server settles it (when the
// guest is gone). Dropping it from "in use" earlier read as "LEAK 1".
test("a guest on the way out still holds the dishes until settled", () => {
  assert.deepEqual(
    dishesHeldByGuests([{ ...guest("1,2", "stove,oven"), state: "leaving" }]),
    [{ kind: "plate", tier: 1, count: 1 }, { kind: "plate", tier: 2, count: 1 }],
  );
});

test("held dishes: counted per kind and tier; tier 0 and settled guests are not", () => {
  assert.deepEqual(
    dishesHeldByGuests([
      guest("1,0,1", "stove,bar,bar"),
      guest("1", "oven"),
      guest("1", "stove", true),
      guest(""),
    ]),
    [{ kind: "plate", tier: 1, count: 2 }, { kind: "glass", tier: 1, count: 1 }],
  );
});
