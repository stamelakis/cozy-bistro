// MUST be first — isolates staging's localStorage/sessionStorage from prod
// before anything reads the save or auth token. See envStorage.ts.
import "./envStorage";
import { Engine } from "./game/Engine";
import { initMobileUI } from "./ui/MobileUI";

const app = document.getElementById("app");
if (!app) {
  throw new Error("App container #app not found");
}

// Build the game in a task of its own, not in the one that read the script.
// Both are heavy (about half a second each on a first visit); as one task
// they held the page still for over a second with the loading screen up
// (step B of docs/decisions/loading-speed.md).
const host = app;
window.setTimeout(() => {
  const engine = new Engine(host);
  engine.start();

  // Bolt on the mobile / touch layer. No-op on a wide mouse-driven desktop —
  // it only activates when the pointer is coarse or the viewport is narrow.
  // Must stay AFTER the Engine constructor (see CLAUDE.md, Gotchas).
  initMobileUI();

  // Surface engine in dev for in-browser debugging.
  if (import.meta.env.DEV) {
    (window as unknown as { __cozyBistro3D: Engine }).__cozyBistro3D = engine;
  }
}, 0);

// The first screen (#loading in index.html) is NOT removed here any more:
// Engine takes it away when the first 3D picture is drawn (LoadingCover).
