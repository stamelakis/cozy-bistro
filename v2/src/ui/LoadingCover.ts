import { barFraction, coverMode } from "../game/graphicsWarmupRules";

/**
 * The first screen: "Loading Cozy Bistro 3D…" with a bar, shown from the
 * moment the page arrives until the first 3D picture is drawn (step B of
 * docs/decisions/loading-speed.md).
 *
 * The element and its looks are in index.html (`#loading`), so it is on
 * screen before any script has arrived. This class only moves the bar and
 * switches between the two looks:
 *
 *  - full: covers the page (nothing useful to see or do yet);
 *  - strip: a slim bar at the bottom, ABOVE the login form, which stays
 *    usable. Clicks go through it (pointer-events: none in the CSS).
 *
 * The bar's shine is a CSS animation of `transform`, which the browser runs
 * off the page's main thread: it keeps moving through short hiccups.
 */
export class LoadingCover {
  private el: HTMLElement | null = document.getElementById("loading");
  private readonly fill: HTMLElement | null = this.el?.querySelector<HTMLElement>(".cb-load-fill") ?? null;
  private shown = 0;
  private formOnScreen = false;
  private pictureDrawn = false;

  /** Is the loading screen (full or strip) still there? */
  isUp(): boolean {
    return this.el != null;
  }

  /** `ready` of `total` graphics programs are built. */
  setProgress(ready: number, total: number): void {
    if (!this.fill) return;
    const next = barFraction({ ready, total, shownBefore: this.shown });
    if (next === this.shown) return;
    this.shown = next;
    this.fill.style.transform = `scaleX(${next.toFixed(3)})`;
  }

  /** A form the visitor has to use (login, pick a plot) came or went. */
  setFormOnScreen(on: boolean): void {
    this.formOnScreen = on;
    this.apply();
  }

  /** The first 3D picture is on screen: fill the bar and fade out. */
  pictureIsDrawn(): void {
    this.pictureDrawn = true;
    this.apply();
  }

  private apply(): void {
    const el = this.el;
    if (!el) return;
    const mode = coverMode({ pictureDrawn: this.pictureDrawn, formOnScreen: this.formOnScreen });
    if (mode === "gone") {
      this.el = null;
      if (this.fill) this.fill.style.transform = "scaleX(1)";
      el.style.pointerEvents = "none";
      el.style.opacity = "0";
      // setTimeout, not transitionend: a hidden tab runs no transitions.
      window.setTimeout(() => el.remove(), 260);
      return;
    }
    el.classList.toggle("cb-strip", mode === "strip");
  }
}
