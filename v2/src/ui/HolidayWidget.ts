/**
 * Holiday event (Christmas 2026) — sidebar card, next to Daily Goals.
 * Shows "🎄 142 / 200 guests" with a bar while the event is on; at the
 * goal it says the Winter Lodge theme is yours. The server counts and
 * grants (holiday_rules.rs); this card only reads. Hidden when the event
 * is off or the server doesn't know it yet.
 *
 * Render discipline (GoalsWidget's lesson): the DOM is built ONCE; the
 * ~5 Hz tick only changes text, a width and display.
 */

import type { SpacetimeClient } from "../cloud/SpacetimeClient";
import { HOLIDAY_GOAL_GUESTS, type HolidayState } from "../game/HolidayEvent";
import { showEventBanner } from "./uiHints";

export class HolidayWidget {
  private readonly root: HTMLDivElement;
  private readonly countEl: HTMLDivElement;
  private readonly barFill: HTMLDivElement;
  private readonly noteEl: HTMLDivElement;
  private readonly cloud: SpacetimeClient;
  /** Keepsake as last seen; null until the first real reading, so a
   * player who already has it gets no banner on every page load. */
  private lastKeepsake: boolean | null = null;

  constructor(parent: HTMLElement, cloud: SpacetimeClient) {
    this.cloud = cloud;
    this.root = document.createElement("div");
    this.root.classList.add("cb-holiday-card");
    Object.assign(this.root.style, {
      display: "none",
      background: "linear-gradient(180deg, rgba(190, 40, 40, 0.20), rgba(30, 110, 60, 0.18))",
      border: "1px solid rgba(255, 245, 220, 0.22)",
      borderRadius: "8px",
      padding: "8px 10px",
      marginTop: "8px",
      font: "12px/1.4 system-ui, sans-serif",
      color: "#fff5dc",
    } as Partial<CSSStyleDeclaration>);
    this.root.title =
      "Holiday event, 15 Dec – 6 Jan. Serve " + HOLIDAY_GOAL_GUESTS +
      " guests while it runs to unlock the Winter Lodge decor theme — yours to keep.";

    const title = document.createElement("div");
    title.textContent = "🎄 HOLIDAY EVENT";
    Object.assign(title.style, {
      fontSize: "10px", fontWeight: "700", letterSpacing: "0.06em", opacity: "0.8", marginBottom: "4px",
    } as Partial<CSSStyleDeclaration>);
    this.root.appendChild(title);

    this.countEl = document.createElement("div");
    Object.assign(this.countEl.style, { fontWeight: "700", fontSize: "13px" } as Partial<CSSStyleDeclaration>);
    this.root.appendChild(this.countEl);

    const bar = document.createElement("div");
    Object.assign(bar.style, {
      height: "6px", borderRadius: "3px", background: "rgba(255, 245, 220, 0.15)",
      overflow: "hidden", margin: "4px 0",
    } as Partial<CSSStyleDeclaration>);
    this.barFill = document.createElement("div");
    Object.assign(this.barFill.style, {
      height: "100%", width: "0%", background: "linear-gradient(90deg, #e8f4ff, #ffd966)",
    } as Partial<CSSStyleDeclaration>);
    bar.appendChild(this.barFill);
    this.root.appendChild(bar);

    this.noteEl = document.createElement("div");
    Object.assign(this.noteEl.style, { fontSize: "11px", opacity: "0.85" } as Partial<CSSStyleDeclaration>);
    this.root.appendChild(this.noteEl);

    parent.appendChild(this.root);
  }

  /** ~5 Hz from Engine's UI updater. Returns the state it read, so the
   * Engine can drive the winter look from the same reading. */
  update(): HolidayState {
    const s = this.cloud.getHolidayState();
    const show = s.available && s.on && this.cloud.hasRestaurantContext();
    this.root.style.display = show ? "block" : "none";
    if (!s.available) return s;

    if (this.lastKeepsake === false && s.keepsake) {
      showEventBanner("Winter Lodge theme unlocked — yours to keep! Find it in Decor.", {
        icon: "🎄", accent: "#e8f4ff", ms: 7000,
      });
    }
    this.lastKeepsake = s.keepsake;
    if (!show) return s;

    const shown = Math.min(s.guests, HOLIDAY_GOAL_GUESTS);
    this.countEl.textContent = s.keepsake
      ? `✅ ${HOLIDAY_GOAL_GUESTS} / ${HOLIDAY_GOAL_GUESTS} guests`
      : `${shown} / ${HOLIDAY_GOAL_GUESTS} guests served`;
    this.barFill.style.width = `${(shown / HOLIDAY_GOAL_GUESTS) * 100}%`;
    this.noteEl.textContent = s.keepsake
      ? "Winter Lodge theme is yours — pick it in Decor."
      : "Reward: Winter Lodge decor theme, yours to keep.";
    return s;
  }
}
