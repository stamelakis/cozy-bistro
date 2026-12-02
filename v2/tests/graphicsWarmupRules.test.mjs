// Tests of the rules for the loading screen and for "may the 3D picture be
// drawn yet" (faster opening, step B: docs/decisions/loading-speed.md).
// Run: `npm run test:page` in v2/.
import { test } from "node:test";
import assert from "node:assert/strict";
import {
  renderGateStep, nextStalledMs, maxProgramsInFlight, barFraction, coverMode,
  PROGRAM_STALL_MS, GATE_TICK_CAP_MS, BAR_MIN, BAR_MAX_WHILE_BUILDING,
} from "../src/game/graphicsWarmupRules.ts";

// ---- May the picture be drawn? ---------------------------------------------

test("nothing visible is waiting: draw", () => {
  for (const stalledMs of [0, 500, PROGRAM_STALL_MS, 10 * PROGRAM_STALL_MS]) {
    assert.equal(renderGateStep({ neededPending: 0, stalledMs }), "draw");
  }
});

test("something visible still waits: hold the picture, the page stays alive", () => {
  for (const neededPending of [1, 2, 20]) {
    assert.equal(renderGateStep({ neededPending, stalledMs: 0 }), "hold");
    assert.equal(renderGateStep({ neededPending, stalledMs: PROGRAM_STALL_MS - 1 }), "hold");
  }
});

test("the way out: nothing finished for a long time, draw anyway (the old behaviour)", () => {
  assert.equal(renderGateStep({ neededPending: 3, stalledMs: PROGRAM_STALL_MS }), "draw");
  assert.equal(renderGateStep({ neededPending: 3, stalledMs: PROGRAM_STALL_MS + 5000 }), "draw");
});

test("the way out is far beyond one slow program (4 s on the reference PC)", () => {
  assert.ok(PROGRAM_STALL_MS >= 5 * 4000);
});

// ---- The stall clock --------------------------------------------------------

test("the clock runs while the work left stays the same", () => {
  const next = nextStalledMs({ stalledMs: 1000, sinceLastCheckMs: 16, workBefore: 5, workNow: 5, wasHolding: true });
  assert.equal(next, 1016);
});

test("the clock starts again when anything finished since the last check", () => {
  const next = nextStalledMs({ stalledMs: 29000, sinceLastCheckMs: 16, workBefore: 5, workNow: 4, wasHolding: true });
  assert.equal(next, 0);
});

test("the clock starts again when the wait is new", () => {
  const next = nextStalledMs({ stalledMs: 29000, sinceLastCheckMs: 16, workBefore: 0, workNow: 3, wasHolding: false });
  assert.equal(next, 0);
});

test("more work arriving does not restart the clock, and does not run it faster", () => {
  const next = nextStalledMs({ stalledMs: 100, sinceLastCheckMs: 16, workBefore: 2, workNow: 9, wasHolding: true });
  assert.equal(next, 116);
});

test("a frozen page or a hidden tab does not use the wait up", () => {
  // 20 s without a check counts as one check, not as 20 s.
  const next = nextStalledMs({ stalledMs: 0, sinceLastCheckMs: 20_000, workBefore: 5, workNow: 5, wasHolding: true });
  assert.equal(next, GATE_TICK_CAP_MS);
  // So the way out needs many checks of a RUNNING page.
  let stalled = 0;
  let checks = 0;
  while (renderGateStep({ neededPending: 1, stalledMs: stalled }) === "hold") {
    stalled = nextStalledMs({ stalledMs: stalled, sinceLastCheckMs: 60_000, workBefore: 1, workNow: 1, wasHolding: true });
    checks++;
  }
  assert.equal(checks, PROGRAM_STALL_MS / GATE_TICK_CAP_MS);
});

test("a clock that runs backwards (time correction) does not shorten the wait", () => {
  const next = nextStalledMs({ stalledMs: 500, sinceLastCheckMs: -1000, workBefore: 5, workNow: 5, wasHolding: true });
  assert.equal(next, 500);
});

// ---- How many programs at the same time -------------------------------------

test("never all at once: at most 3, on any processor", () => {
  for (const cores of [1, 2, 4, 6, 8, 12, 16, 32, 128]) {
    const n = maxProgramsInFlight(cores);
    assert.ok(n >= 1 && n <= 3, `cores ${cores} -> ${n}`);
  }
});

test("the reference PC (6 cores) builds 2 at a time: what was measured without a freeze", () => {
  assert.equal(maxProgramsInFlight(6), 2);
});

test("small or unknown processors build one at a time", () => {
  for (const cores of [0, 1, 2, 4, 5, -3, NaN, undefined, Infinity]) {
    assert.equal(maxProgramsInFlight(cores), 1, `cores ${cores}`);
  }
});

test("more cores never means fewer programs at a time", () => {
  let before = 0;
  for (let cores = 1; cores <= 64; cores++) {
    const n = maxProgramsInFlight(cores);
    assert.ok(n >= before, `cores ${cores}`);
    before = n;
  }
});

// ---- The loading bar --------------------------------------------------------

test("the bar starts visible and is never full while the picture is not drawn", () => {
  assert.equal(barFraction({ ready: 0, total: 0, shownBefore: 0 }), BAR_MIN);
  assert.equal(barFraction({ ready: 0, total: 20, shownBefore: 0 }), BAR_MIN);
  assert.equal(barFraction({ ready: 20, total: 20, shownBefore: 0 }), BAR_MAX_WHILE_BUILDING);
  assert.equal(barFraction({ ready: 25, total: 20, shownBefore: 0 }), BAR_MAX_WHILE_BUILDING);
});

test("the bar follows the work done", () => {
  assert.equal(barFraction({ ready: 10, total: 20, shownBefore: 0 }), 0.5);
  assert.equal(barFraction({ ready: 15, total: 20, shownBefore: 0.5 }), 0.75);
});

test("the bar never moves backwards when more work is added", () => {
  // 10 of 20 shown, then the people models arrive: 10 of 40.
  assert.equal(barFraction({ ready: 10, total: 40, shownBefore: 0.5 }), 0.5);
  assert.equal(barFraction({ ready: 0, total: 0, shownBefore: 0.8 }), 0.8);
});

test("the bar stays inside its limits whatever it is given", () => {
  for (const ready of [-5, 0, 3, 1000]) {
    for (const total of [-1, 0, 1, 20]) {
      for (const shownBefore of [0, 0.3, 1, 5]) {
        const f = barFraction({ ready, total, shownBefore });
        assert.ok(f >= BAR_MIN && f <= BAR_MAX_WHILE_BUILDING, `${ready}/${total} before ${shownBefore} -> ${f}`);
      }
    }
  }
});

// ---- Full screen, slim strip or gone ----------------------------------------

test("no form on screen and no picture yet: the loading screen covers the page", () => {
  assert.equal(coverMode({ pictureDrawn: false, formOnScreen: false }), "full");
});

test("a form the visitor has to use is on screen: only a slim strip, the form stays usable", () => {
  assert.equal(coverMode({ pictureDrawn: false, formOnScreen: true }), "strip");
});

test("the picture is drawn: the loading screen goes, form or not", () => {
  assert.equal(coverMode({ pictureDrawn: true, formOnScreen: false }), "gone");
  assert.equal(coverMode({ pictureDrawn: true, formOnScreen: true }), "gone");
});
