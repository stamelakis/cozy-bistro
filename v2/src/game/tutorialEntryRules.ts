/**
 * The rule for what a player sees first when they enter their restaurant
 * (Engine.enterGame, after login): the first-visit guide, the tutorial chef,
 * or neither.
 *
 * A pure function on purpose: no DOM, no game objects, no imports, so it can
 * be tested with plain node (`npm run test:page` in v2/).
 *
 * The chef comes back after ANY reload of an unfinished tutorial (Andreas,
 * 2 Dec 2026; docs/decisions/new-restaurant-autoshop.md). Before, he came
 * back only while the doors were still closed, so a player who reloaded after
 * the "first guest" step never saw him again; the tutorial then never counted
 * as finished and the red warning banner stayed silent for that account.
 * The doors are deliberately NOT part of the answer: `restaurantOpen` is in
 * the facts only so the tests can pin that down.
 */

export interface TutorialEntryFacts {
  /** This browser has dismissed the first-visit guide before. */
  guideSeen: boolean;
  /** The tutorial was finished or skipped (saved with the restaurant). A save
   * from before the tutorial existed counts as done (Game.hydrate). */
  tutorialDone: boolean;
  /** The doors' state. Does not change the answer. */
  restaurantOpen: boolean;
}

/** "guide": show the first-visit guide; closing it starts the chef if the
 * tutorial is unfinished. "chef": bring the chef back at the saved step.
 * "none": nothing. */
export type TutorialEntryAction = "guide" | "chef" | "none";

export function tutorialOnEntry(facts: TutorialEntryFacts): TutorialEntryAction {
  if (!facts.guideSeen) return "guide";
  return facts.tutorialDone ? "none" : "chef";
}
