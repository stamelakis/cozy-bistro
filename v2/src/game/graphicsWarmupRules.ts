/**
 * The rules for the loading screen and for "may the 3D picture be drawn yet"
 * (step B of docs/decisions/loading-speed.md).
 *
 * Pure functions on purpose: no DOM, no three.js, no imports, so they can be
 * tested with plain node (`npm run test:page` in v2/).
 *
 * Why this exists: before the game can draw, the graphics card has to build
 * about 20 programs, 1 to 4 s each on a GTX 1050 Ti. Drawing a picture that
 * needs a program which is not built yet makes the page WAIT for it, frozen:
 * no typing, no moving bar. So the page hands the programs to the graphics
 * card, which builds them in the background, and simply does not draw until
 * the ones on screen are ready (scene/ProgramGate.ts). Everything else keeps
 * running: the loading bar, the login form, the connection to the server.
 */

/** The way out when a program never reports ready (a driver that hangs, a
 * lost graphics context): after this long without ANY program finishing, the
 * page draws anyway, which is the old behaviour (it waits, frozen). Counted
 * in running time, so a frozen page does not use it up. One program takes up
 * to 4 s on the reference PC; 30 s without a single one is not "slow". */
export const PROGRAM_STALL_MS = 30000;

/** How long the "Setting up your restaurant…" screen waits for the picture
 * before it lifts anyway. Only for a page whose frame loop has stopped: a
 * running one draws after PROGRAM_STALL_MS at the latest. */
export const PICTURE_WAIT_LIMIT_MS = 120000;

/** One check counts at most this much running time. A page that was frozen
 * or in a hidden tab for 20 s has waited one check, not 20 s. */
export const GATE_TICK_CAP_MS = 250;

export interface RenderGateFacts {
  /** Programs that something visible needs and that are not built yet. */
  neededPending: number;
  /** Running time since a program last finished (or since the wait began). */
  stalledMs: number;
}

/** "draw": draw the picture. "hold": skip drawing this frame, the picture
 * on screen stays as it is and the page stays responsive. */
export type RenderGateStep = "draw" | "hold";

export function renderGateStep(f: RenderGateFacts): RenderGateStep {
  if (f.neededPending <= 0) return "draw";
  return f.stalledMs >= PROGRAM_STALL_MS ? "draw" : "hold";
}

/** How the stall clock moves from one check to the next. It starts again
 * whenever the work left (programs being built + objects still waiting to be
 * handed over) went down since the last check, or the wait is new. */
export function nextStalledMs(f: {
  stalledMs: number;
  sinceLastCheckMs: number;
  workBefore: number;
  workNow: number;
  wasHolding: boolean;
}): number {
  if (!f.wasHolding || f.workNow < f.workBefore) return 0;
  const dt = Math.max(0, Math.min(f.sinceLastCheckMs, GATE_TICK_CAP_MS));
  return f.stalledMs + dt;
}

/** How many programs the graphics card may be building at the same time.
 *
 * The browser builds them on a small pool of worker threads (about one per
 * processor core, minus one) that it ALSO needs to draw the page itself: the
 * loading bar, the login form. Handing over all ~20 programs at once filled
 * every worker with a 1-second job and the page stood still for about 3 s
 * although no script was waiting (measured 2 Dec 2026 with a browser trace,
 * 6-core PC). So: a third of the cores, at least 1, at most 3. Fewer is
 * slower in total but never freezes the page; more is the freeze again.
 * `cores` is navigator.hardwareConcurrency (0 or missing = unknown). */
export function maxProgramsInFlight(cores: number): number {
  if (!Number.isFinite(cores) || cores <= 0) return 1;
  return Math.max(1, Math.min(3, Math.floor(cores / 3)));
}

/** The smallest bar that still reads as "a bar that has started". */
export const BAR_MIN = 0.04;
/** The bar reaches 1 only when the picture is on screen. */
export const BAR_MAX_WHILE_BUILDING = 0.96;

/** How full the loading bar is, 0..1. It never moves backwards: programs
 * are added while others finish (the people models arrive later), and a bar
 * that jumps back reads as "it started over". */
export function barFraction(f: { ready: number; total: number; shownBefore: number }): number {
  const raw = f.total > 0 ? f.ready / f.total : 0;
  const capped = Math.min(Math.max(raw, BAR_MIN), BAR_MAX_WHILE_BUILDING);
  return Math.max(capped, Math.min(f.shownBefore, BAR_MAX_WHILE_BUILDING));
}

export interface CoverFacts {
  /** The first 3D picture has been drawn. */
  pictureDrawn: boolean;
  /** A form the visitor has to use is on screen (login, pick a plot). */
  formOnScreen: boolean;
}

/** "full": the loading screen covers the page. "strip": only a slim bar at
 * the bottom, above the form, which stays usable. "gone": removed. */
export type CoverMode = "full" | "strip" | "gone";

export function coverMode(f: CoverFacts): CoverMode {
  if (f.pictureDrawn) return "gone";
  return f.formOnScreen ? "strip" : "full";
}
