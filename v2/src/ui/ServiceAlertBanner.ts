import type { Game } from "../game/Game";
import {
  alertSignature, pickServiceAlerts,
  type ServiceAlert, type ServiceFacts,
} from "./serviceAlertRules";

/**
 * Prominent top-of-screen warning banner that fires ONLY when something is
 * actually BLOCKING SERVICE (not just "low"):
 *   • no waiter / no chef on shift, or an empty menu → the room stays empty
 *     and nothing explains why (the staffing gates; a player who skipped the
 *     tutorial watched an empty room for ten minutes and left)
 *   • Auto-shop off, or no errand helper on shift → nobody buys ingredients,
 *     so a kitchen with a chef and a menu still cooks nothing
 *   • 0 clean plates (and you own plates)   → food orders can't be served
 *   • 0 clean glasses (and you own glasses) → drinks can't be served
 *   • an ingredient is fully out with NOTHING inbound (auto-shop off or
 *     can't keep up) → dishes needing it can't be cooked
 *
 * WHICH lines show is decided by `pickServiceAlerts` in serviceAlertRules.ts
 * (a pure function with tests: `npm run test:page`). This class only reads
 * the facts from the game and draws the result. Each line names the cause
 * and has its own button to the panel that fixes it.
 *
 * UX rules:
 *   • Never during the tutorial or before login.
 *   • A 2.5s grace before showing, so a brief clean-dish dip that the wash
 *     loop immediately recovers doesn't flash the banner.
 *   • Dismissible (✕) — but it re-appears the instant the SET of blockers
 *     CHANGES, so a new / worse shortage still alerts.
 *   • Fully hides the moment nothing is blocking.
 *   • Steps aside while Staff, Pantry or Recipes is open, and on PC sits just
 *     under the top bar, so it never covers what the player needs to click.
 *   • The rows (and their buttons) are rebuilt only when the set of lines
 *     changes, never on the ~5 Hz tick: a button replaced between mousedown
 *     and mouseup loses its click.
 */
const GRACE_MS = 2500;

/** What the banner cannot read from `Game` itself; Engine supplies it. */
export interface ServiceAlertEnv {
  /** The tutorial is on screen, or not finished/skipped yet. */
  isTutorialRunning: () => boolean;
  /** Usable seats by kind; zeros until the room is built / loaded. */
  getSeatCounts: () => { table: number; bar: number };
  /** Staff, Pantry or Recipes is open: the banner steps aside so it never
   * covers the panel its own button just opened. */
  isFixPanelOpen: () => boolean;
  /** Where the banner's top edge goes, in px; null keeps the default. */
  getTopPx: () => number | null;
}

const DEFAULT_TOP_PX = 96;

export class ServiceAlertBanner {
  private readonly root: HTMLElement;
  private readonly rows: HTMLElement;
  private renderedSig: string | null = null;
  private dismissedSig: string | null = null;
  private blockedSince: number | null = null;

  constructor(
    private readonly game: Game,
    private readonly env: ServiceAlertEnv,
    private readonly onFix: (alert: ServiceAlert) => void,
  ) {
    this.root = document.createElement("div");
    this.root.className = "cb-service-alert";
    Object.assign(this.root.style, {
      position: "fixed",
      top: `${DEFAULT_TOP_PX}px`,
      left: "50%",
      transform: "translateX(-50%)",
      display: "none",
      alignItems: "center",
      gap: "12px",
      width: "max-content",
      maxWidth: "min(560px, calc(100vw - 32px))",
      padding: "9px 10px 9px 14px",
      background: "linear-gradient(90deg, rgba(158,32,32,0.97), rgba(122,24,24,0.97))",
      color: "#fff",
      font: "600 13px/1.35 system-ui, sans-serif",
      borderRadius: "9px",
      border: "1px solid rgba(255,160,160,0.6)",
      boxShadow: "0 6px 22px rgba(0,0,0,0.5)",
      zIndex: "1200",
      pointerEvents: "auto",
    } as Partial<CSSStyleDeclaration>);

    const icon = document.createElement("span");
    icon.textContent = "⚠";
    Object.assign(icon.style, { fontSize: "18px", flexShrink: "0", lineHeight: "1" } as Partial<CSSStyleDeclaration>);
    this.root.appendChild(icon);

    this.rows = document.createElement("div");
    Object.assign(this.rows.style, {
      flex: "1", minWidth: "0", display: "flex", flexDirection: "column", gap: "6px",
    } as Partial<CSSStyleDeclaration>);
    this.root.appendChild(this.rows);

    const closeBtn = document.createElement("button");
    closeBtn.textContent = "✕";
    closeBtn.title = "Hide this warning";
    Object.assign(closeBtn.style, {
      flexShrink: "0",
      alignSelf: "flex-start",
      background: "transparent",
      color: "rgba(255,255,255,0.85)",
      border: "none",
      cursor: "pointer",
      font: "700 14px system-ui, sans-serif",
      padding: "0 2px",
    } as Partial<CSSStyleDeclaration>);
    closeBtn.onclick = () => {
      // Silence THIS exact set of blockers; a different set re-alerts.
      this.dismissedSig = alertSignature(this.computeAlerts());
      this.root.style.display = "none";
    };
    this.root.appendChild(closeBtn);

    document.body.appendChild(this.root);
  }

  /** Called on the HUD's throttled cadence (~5 Hz). */
  update(): void {
    const alerts = this.computeAlerts();
    if (alerts.length === 0) {
      this.blockedSince = null;
      this.dismissedSig = null;      // resolved → a future blocker alerts fresh
      this.root.style.display = "none";
      return;
    }
    const now = performance.now();
    if (this.blockedSince === null) this.blockedSince = now;
    if (now - this.blockedSince < GRACE_MS) {
      this.root.style.display = "none"; // wait out a transient dip
      return;
    }
    const sig = alertSignature(alerts);
    if (sig === this.dismissedSig) {
      this.root.style.display = "none"; // player dismissed this exact set
      return;
    }
    this.dismissedSig = null;           // set changed → force back into view
    if (this.env.isFixPanelOpen()) {
      this.root.style.display = "none"; // the player is in the panel that fixes it
      return;
    }
    if (sig !== this.renderedSig) {
      this.render(alerts);
      this.renderedSig = sig;
    }
    const top = `${this.env.getTopPx() ?? DEFAULT_TOP_PX}px`;
    if (this.root.style.top !== top) this.root.style.top = top;
    this.root.style.display = "flex";
  }

  /** Read the facts off the game and let the rule pick the lines. */
  private computeAlerts(): ServiceAlert[] {
    const g = this.game;
    const active = (role: "waiter" | "chef" | "barman" | "errand"): number =>
      g.staff.getMembers(role).filter((m) => !m.isDeactivated).length;
    const seats = this.env.getSeatCounts();
    const menu = g.cooking.getMenuCounts();
    const dish = g.dishware;
    const lifetime = dish.getLifetimeAddedByKind();
    const facts: ServiceFacts = {
      signedIn: !g.isAuthGated(),
      tutorialRunning: this.env.isTutorialRunning(),
      restaurantOpen: g.restaurantOpen,
      activeWaiters: active("waiter"),
      activeChefs: active("chef"),
      activeBarmen: active("barman"),
      activeErrands: active("errand"),
      autoShopOn: g.autoShopEnabled,
      tableSeats: seats.table,
      barSeats: seats.bar,
      menuFood: menu.food,
      menuDrinks: menu.drinks,
      ownsPlates: lifetime.plate > 0,
      cleanPlates: dish.getClean("plate"),
      ownsGlasses: lifetime.glass > 0,
      cleanGlasses: dish.getClean("glass"),
      // Ingredients fully out with NOTHING inbound (auto-shop off or unable
      // to keep up) — a genuinely stuck restock, not a momentary dip a
      // helper is already covering.
      stuckIngredients: g.cooking.getPantry()
        .filter((s) => s.quantity === 0 && g.cooking.getPendingForIngredient(s.id) === 0)
        .map((s) => s.name),
    };
    return pickServiceAlerts(facts);
  }

  /** Rebuild the rows. Only called when the set of lines changed. */
  private render(alerts: ServiceAlert[]): void {
    this.rows.replaceChildren();
    const single = alerts.length === 1;
    if (!single) {
      const head = document.createElement("div");
      head.textContent = "Service is stalling:";
      this.rows.appendChild(head);
    }
    for (const alert of alerts) {
      const row = document.createElement("div");
      row.dataset.alert = alert.id;
      Object.assign(row.style, {
        display: "flex", alignItems: "center", gap: "10px",
      } as Partial<CSSStyleDeclaration>);

      const text = document.createElement("div");
      Object.assign(text.style, { flex: "1", minWidth: "0" } as Partial<CSSStyleDeclaration>);
      const line = document.createElement("div");
      line.textContent = single ? alert.text : `• ${alert.text}`;
      if (!single) Object.assign(line.style, { fontWeight: "400", fontSize: "12px" } as Partial<CSSStyleDeclaration>);
      text.appendChild(line);
      if (single) {
        const hint = document.createElement("div");
        hint.textContent = alert.hint;
        Object.assign(hint.style, {
          fontWeight: "400", opacity: "0.9", fontSize: "11px", marginTop: "2px",
        } as Partial<CSSStyleDeclaration>);
        text.appendChild(hint);
      }
      row.appendChild(text);

      const btn = document.createElement("button");
      btn.textContent = alert.button;
      btn.dataset.fix = alert.target;
      Object.assign(btn.style, {
        flexShrink: "0",
        background: "rgba(255,255,255,0.94)",
        color: "#7a1818",
        border: "none",
        borderRadius: "5px",
        padding: single ? "6px 12px" : "4px 10px",
        cursor: "pointer",
        font: "700 12px system-ui, sans-serif",
        whiteSpace: "nowrap",
      } as Partial<CSSStyleDeclaration>);
      btn.onclick = () => this.onFix(alert);
      row.appendChild(btn);

      this.rows.appendChild(row);
    }
  }
}
