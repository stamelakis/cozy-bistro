// Tests of the rule for sending a restaurant's dishes to a server that has
// none of them. Run: `npm run test:page` in v2/.
import { test } from "node:test";
import assert from "node:assert/strict";
import { kindsTheServerLacks } from "../src/game/dishStockRules.ts";

const server = (over) => ({ poolKinds: [], washLoads: [], guestNotes: [], ...over });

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

test("a guest holding a dish: no answer yet", () => {
  assert.equal(kindsTheServerLacks(server({ guestNotes: ["", "0,2"] })), null);
});

test("guests who got no dish do not hold the answer back", () => {
  assert.deepEqual(kindsTheServerLacks(server({ guestNotes: ["", "0", "0,0"] })), ["plate", "glass"]);
});
