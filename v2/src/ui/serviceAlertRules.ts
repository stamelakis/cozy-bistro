/**
 * The rule behind the red warning banner at the top of the screen
 * (ServiceAlertBanner): given a few plain facts about the restaurant, which
 * lines does it show, in which order, and which panel does each button open.
 *
 * A pure function on purpose: no DOM, no game objects, no imports, so it can
 * be tested with plain node (`npm run test:page` in v2/).
 *
 * The staffing lines mirror the server's STAFFING GATES (`has_active_role`
 * in restaurant_sim.rs — a role counts only when someone is hired AND not
 * benched):
 *   • a guest at a table can only order through an active waiter, a guest
 *     at the bar only through an active barman;
 *   • food is only cooked by an active chef, drinks (appliance "bar") only
 *     by an active barman.
 * A line is shown only when that rule really blocks something, so a bar-only
 * room run by a barman is not told to hire a waiter.
 *
 * The two shopping lines mirror the server's third gate: ingredients are
 * bought only when Auto-shop is on AND an errand helper is on shift. There is
 * no way to buy ingredients by hand, so without both the kitchen cooks nothing
 * and every guest walks out after two minutes
 * (docs/decisions/new-restaurant-autoshop.md).
 */

export type FixTarget = "pantry" | "staff" | "recipes";

export type ServiceAlertId =
  | "no-waiter" | "no-chef" | "empty-menu"
  | "autoshop-off" | "no-errand"
  | "no-plates" | "no-glasses" | "no-ingredients";

export interface ServiceAlert {
  id: ServiceAlertId;
  /** The warning itself, one short sentence. */
  text: string;
  /** What to do about it; shown when this is the only line. */
  hint: string;
  /** The panel the line's button opens. */
  target: FixTarget;
  /** The button's label. */
  button: string;
  /** For target "staff": the hire button to pulse. */
  staffRole?: "waiter" | "chef" | "errand";
}

export interface ServiceFacts {
  /** Logged in and inside the game (the login card is gone). */
  signedIn: boolean;
  /** The tutorial is on screen, or has not been finished or skipped yet. */
  tutorialRunning: boolean;
  /** The OPEN/CLOSED switch: closed doors let no guests in. */
  restaurantOpen: boolean;
  /** Hired AND not benched, per role. */
  activeWaiters: number;
  activeChefs: number;
  activeBarmen: number;
  activeErrands: number;
  /** The Pantry's Auto-shop switch. */
  autoShopOn: boolean;
  /** Seats a guest can use (a chair at a table / a stool at the bar). */
  tableSeats: number;
  barSeats: number;
  /** Dishes on the menu: food (cooked by a chef) and drinks (made at the bar). */
  menuFood: number;
  menuDrinks: number;
  /** The player has ever owned plates / glasses, and how many are clean now. */
  ownsPlates: boolean;
  cleanPlates: number;
  ownsGlasses: boolean;
  cleanGlasses: number;
  /** Names of ingredients at zero with nothing on the way. */
  stuckIngredients: readonly string[];
}

/** The lines to show, most important first. Empty = no banner. */
export function pickServiceAlerts(f: ServiceFacts): ServiceAlert[] {
  // Never talk over the login card or the tutorial chef.
  if (!f.signedIn || f.tutorialRunning) return [];

  const out: ServiceAlert[] = [];

  // "Why is nothing happening": only while the doors are open — a closed
  // restaurant is empty on purpose.
  if (f.restaurantOpen) {
    const menuSize = f.menuFood + f.menuDrinks;
    const barmanOn = f.activeBarmen > 0;

    // Orders. A waiter is not what is missing only when every seat is a bar
    // seat and a barman is there to take those orders.
    const barOnlyRoom = f.barSeats > 0 && f.tableSeats === 0;
    if (f.activeWaiters === 0 && !(barOnlyRoom && barmanOn)) {
      const barCovered = barmanOn && f.barSeats > 0;
      out.push({
        id: "no-waiter",
        text: barCovered
          ? "No waiter on shift — guests at the tables can't order."
          : "No waiter on shift — guests can't order.",
        hint: "Open Staff and hire a waiter (or rehire a benched one).",
        target: "staff",
        button: "Open Staff",
        staffRole: "waiter",
      });
    }

    // Cooking. A chef is what is missing when there is food on the menu, or
    // when the menu is still empty and nobody at all could prepare anything.
    const chefNeeded = f.menuFood > 0 || (menuSize === 0 && !barmanOn);
    if (f.activeChefs === 0 && chefNeeded) {
      const drinksCovered = barmanOn && f.menuDrinks > 0;
      out.push({
        id: "no-chef",
        text: drinksCovered
          ? "No chef on shift — food can't be cooked."
          : "No chef on shift — nothing gets cooked.",
        hint: "Open Staff and hire a chef (or rehire a benched one).",
        target: "staff",
        button: "Open Staff",
        staffRole: "chef",
      });
    }

    if (menuSize === 0) {
      out.push({
        id: "empty-menu",
        text: "Your menu is empty — guests have nothing to order.",
        hint: "Open Recipes and add a few dishes to your menu.",
        target: "recipes",
        button: "Open Recipes",
      });
    }

    // Shopping. Only once somebody could actually prepare something from the
    // menu (a chef with food on it, or a barman with drinks): before that the
    // lines above name the bigger problem.
    const canPrepare = (f.activeChefs > 0 && f.menuFood > 0) || (barmanOn && f.menuDrinks > 0);
    if (canPrepare) {
      if (!f.autoShopOn) {
        out.push({
          id: "autoshop-off",
          text: "Auto-shop is off — nobody buys ingredients, so nothing can be cooked.",
          hint: "Open the Pantry and switch Auto-shop on (under the ingredient list).",
          target: "pantry",
          button: "Open Pantry",
        });
      }
      if (f.activeErrands === 0) {
        out.push({
          id: "no-errand",
          text: "No errand helper on shift — nobody buys ingredients, so nothing can be cooked.",
          hint: "Open Staff and hire an errand helper (or rehire a benched one).",
          target: "staff",
          button: "Open Staff",
          staffRole: "errand",
        });
      }
    }
  }

  // Shortages (unchanged from before the staffing lines existed).
  if (f.ownsPlates && f.cleanPlates === 0) {
    out.push({
      id: "no-plates",
      text: "Out of clean plates — food orders can't be served.",
      hint: "Buy more sets in the Pantry, or add a dishwasher / another waiter.",
      target: "pantry",
      button: "Open Pantry",
    });
  }
  if (f.ownsGlasses && f.cleanGlasses === 0) {
    out.push({
      id: "no-glasses",
      text: "Out of clean glasses — drinks can't be served.",
      hint: "Buy more sets in the Pantry, or add a dishwasher / another waiter.",
      target: "pantry",
      button: "Open Pantry",
    });
  }
  if (f.stuckIngredients.length > 0) {
    const shown = f.stuckIngredients.slice(0, 3).join(", ");
    const more = f.stuckIngredients.length > 3 ? `, +${f.stuckIngredients.length - 3} more` : "";
    out.push({
      id: "no-ingredients",
      text: `Out of ${shown}${more} (none on the way) — some dishes can't be cooked.`,
      hint: "Hire an errand helper (Staff) to restock — it buys groceries when the pantry runs low.",
      target: "staff",
      button: "Hire errand helper",
      staffRole: "errand",
    });
  }
  return out;
}

/** Identifies one exact set of lines: the ✕ button silences this set, and a
 * different set brings the banner back. */
export function alertSignature(alerts: readonly ServiceAlert[]): string {
  return alerts.map((a) => `${a.id}:${a.text}`).join("|");
}
