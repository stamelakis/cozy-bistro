// What happens after a login from another browser: sign up, hire a chef and
// two waiters, then log in to that account from a second, new Edge profile.
// Prints the staff on the page and on the server (at once, 20 s later, after
// a reload), the staff in the server's SAVED GAME for the account (both
// copies, account_save and player_save; with "shell" also 3 minutes after
// the login) and the page's own log lines about staff and saved games.
// usage: node login-elsewhere.mjs <label> <test address> [shell [saved-game file]]
//   shell = the second browser first shows the login page and is reloaded,
//           as a browser that has opened the game before (logged out).
//   saved-game file = also put this file into the browser as its saved game
//           before the login (v2/tests/fixtures/logged-out-page-save.json is
//           what a logged-out page wrote there until 3 Dec 2026).
// Local copy only: it creates a test account. The test address must serve
// the development build (see docs/decisions/loading-speed.md, "Measuring again").
import { readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { randomBytes } from "node:crypto";

const here = dirname(fileURLToPath(import.meta.url));
import { launch, sleep } from "./cdp.mjs";
const [label, devUrl] = process.argv.slice(2);
const user = "t" + randomBytes(4).toString("hex");
const pass = randomBytes(9).toString("base64url");

async function waitFor(cdp, expr, timeoutMs, what) {
  const t0 = Date.now();
  while (Date.now() - t0 < timeoutMs) {
    try { if (await cdp.eval(expr)) return true; } catch { /* busy */ }
    await sleep(250);
  }
  console.log("timed out waiting for", what);
  return false;
}
const loginForm = "!!(window.__cbm && window.__cbm.marks.loginFormVisible)";
const veilSettled = `(() => { const m = window.__cbm; if (!m || !m.marks.canvas) return false; const v = m.veils; const last = v[v.length - 1]; return !!last && last[1] != null && performance.now() - last[1] > 4000; })()`;
const fillAndSubmit = (tab, button) => `(() => {
  document.querySelector('button[data-tab-id="${tab}"]').click();
  const ins = [...document.querySelectorAll('input')].filter(i => i.offsetParent !== null && (i.type === 'text' || i.type === 'password'));
  ins[0].value = ${JSON.stringify(user)}; ins[1].value = ${JSON.stringify(pass)};
  window.__cbOnce('submit');
  [...document.querySelectorAll('button')].find(x => !x.dataset.tabId && x.textContent === ${JSON.stringify(button)}).click();
  return true;
})()`;
// Keep every staff-related console line (the shared hook caps its log at 500).
const KEEP = String.raw`(() => {
  if (location.protocol === 'about:' || window.__keep) return;
  const K = window.__keep = [];
  for (const lvl of ['log','info','warn','error']) {
    const orig = console[lvl].bind(console);
    console[lvl] = (...a) => {
      let s; try { s = a.map(x => typeof x === 'string' ? x : (x && x.message) || String(x)).join(' ').slice(0, 260); } catch { s = '?'; }
      if (/9\.12|H\.74|H\.48|H\.65|syncStaff|staffReady|SpacetimeDB\]|post-login|cloud save|in-place|Engine\]|roster|error|fail/i.test(s) && K.length < 400) K.push([Math.round(performance.now()), lvl, s]);
      orig(...a);
    };
  }
})();`;
const STATE = `JSON.stringify((() => {
  const e = window.__cozyBistro3D;
  const fig = (id) => { const c = e.router.findCharacterByMemberId(id) || (e.errand && e.errand.findCharacterByMemberId(id)); return c ? [+c.groundPos.x.toFixed(2), +c.groundPos.y.toFixed(2)] : null; };
  return {
    at: Math.round(performance.now()),
    restaurantId: e ? String(e.cloud.getMyRestaurantId()) : null,
    members: e ? ['chef', 'waiter', 'barman', 'errand'].flatMap(r => e.game.staff.getMembers(r).map(x => [x.id, r, fig(x.id)])) : null,
    server: e ? e.cloud.listStaffActors().map(a => [a.memberId, a.role, +a.x.toFixed(2), +a.z.toFixed(2), a.state]) : null,
    // Staff ids in the server's saved game for this account, and in the browser's own copy.
    saved: e ? (() => {
      const ids = (row) => { if (!row) return null; try { return (JSON.parse(row.data).staffMembers || []).map(m => m.id).sort(); } catch { return 'unreadable'; } };
      const u = localStorage.getItem('cozy-bistro.username');
      return { account: ids(u ? e.cloud.getAccountSave(u) : null), player: ids(e.cloud.identity ? e.cloud.getPlayerSave(e.cloud.identity) : null) };
    })() : null,
    browser: (() => { const s = localStorage.getItem('cozy-bistro-3d-save'); if (!s) return null; try { const j = JSON.parse(s); return { chars: s.length, staff: (j.staffMembers || []).length, playSeconds: j.totalPlaySeconds }; } catch { return 'unreadable'; } })(),
    keep: window.__keep || [], marks: window.__cbm && window.__cbm.marks, veils: window.__cbm && window.__cbm.veils,
  };
})())`;
const out = {};

const dirA = join(here, "edge-profile-" + label + "-a");
let b = await launch(dirA);
try {
  await b.cdp.send("Page.addScriptToEvaluateOnNewDocument", { source: KEEP });
  await b.cdp.send("Page.navigate", { url: devUrl });
  await waitFor(b.cdp, loginForm, 120000, "login form");
  await sleep(1000);
  await b.cdp.eval(fillAndSubmit("signup", "Create account"));
  // Not veilSettled alone: on a slow PC the page's first "Setting up" screen
  // ended more than 4 s before the click, and that is true at once.
  await waitFor(b.cdp, `(() => { const e = window.__cozyBistro3D, m = window.__cbm; const last = m && m.veils[m.veils.length - 1]; return !!e && e.cloud.getMyRestaurantId() != null && !!last && last[1] != null && last[1] > m.marks.submit && ${veilSettled}; })()`, 60000, "restaurant after sign-up");
  for (const role of ['chef', 'waiter', 'waiter']) { await b.cdp.eval(`window.__cozyBistro3D.game.hireStaff('${role}')`); await sleep(4000); }
  await sleep(20000);
  await b.cdp.eval(`(() => { const e = window.__cozyBistro3D; try { e.saver && e.saver.saveNow(); } catch {} try { e.cloud.cloudSaveNow(); } catch {} return true; })()`);
  await sleep(3000);
  out.before = JSON.parse(await b.cdp.eval(STATE));
  console.log("A members", JSON.stringify(out.before.members), "server", JSON.stringify(out.before.server));
  console.log("A saved game on the server:", JSON.stringify(out.before.saved));
} finally { await b.close(); }
await sleep(2000);

const dirB = join(here, "edge-profile-" + label + "-b");
b = await launch(dirB);
try {
  await b.cdp.send("Page.addScriptToEvaluateOnNewDocument", { source: KEEP });
  await b.cdp.send("Page.navigate", { url: devUrl });
  await waitFor(b.cdp, loginForm, 120000, "login form");
  await sleep(1000);
  if (process.argv[4] === "shell") {
    // A browser that has shown the login page before: the logged-out page
    // writes its empty game as it unloads.
    await b.cdp.eval("window.__old = true"); await b.cdp.send("Page.reload", {});
    await waitFor(b.cdp, "!window.__old && !!window.__cbm", 30000, "reloaded login page");
    await waitFor(b.cdp, loginForm, 120000, "login form again");
    await sleep(1000);
    const shell = await b.cdp.eval(`localStorage.getItem('cozy-bistro-3d-save')`);
    console.log("B what the logged-out page left in this browser:", shell ? shell.length + " chars, staff " + (JSON.parse(shell).staffMembers || []).length + ", play seconds " + JSON.parse(shell).totalPlaySeconds : "nothing");
    if (shell) writeFileSync(join(here, "out", label + "-logged-out-save.json"), shell);
    out.loggedOutSave = shell ? shell.length : null;
    if (process.argv[5]) {
      // A browser in which a page from BEFORE 3 Dec 2026 left its empty game:
      // put that file into the browser's storage and open the game again.
      const old = readFileSync(process.argv[5], "utf8");
      await b.cdp.eval(`localStorage.setItem('cozy-bistro-3d-save', ${JSON.stringify(old)})`);
      await b.cdp.eval("window.__old = true"); await b.cdp.send("Page.reload", {});
      await waitFor(b.cdp, "!window.__old && !!window.__cbm", 30000, "reloaded login page");
      await waitFor(b.cdp, loginForm, 120000, "login form again");
      await sleep(1000);
      console.log("B put an old page's empty game into this browser:", await b.cdp.eval(`(localStorage.getItem('cozy-bistro-3d-save') || '').length`), "chars");
    }
  }
  await b.cdp.eval(fillAndSubmit("login", "Log in"));
  const loginAt = Date.now();
  await sleep(6000);
  await waitFor(b.cdp, `(() => { const e = window.__cozyBistro3D; return !!e && e.cloud.getMyRestaurantId() != null && e.game.staff.getMembers('waiter').length === 2 && ${veilSettled}; })()`, 40000, "old restaurant with its staff on the new browser");
  out.atOnce = JSON.parse(await b.cdp.eval(STATE));
  await sleep(20000);
  out.later = JSON.parse(await b.cdp.eval(STATE));
  console.log("B at once: members", JSON.stringify(out.atOnce.members), "server", out.atOnce.server.length, "saved game", JSON.stringify(out.atOnce.saved));
  console.log("B 20 s later: members", JSON.stringify(out.later.members), "server", JSON.stringify(out.later.server), "saved game", JSON.stringify(out.later.saved));
  console.log("submit at", out.later.marks.submit, "veils", JSON.stringify(out.later.veils));
  { const took = out.later.keep.find(l => /applied cloud save in-place/.test(l[2]));
    out.savedGameSeconds = took ? +((took[0] - out.later.marks.submit) / 1000).toFixed(2) : null;
    console.log("B saved game in the page", out.savedGameSeconds, "s after 'Log in'"); }
  for (const l of out.later.keep) console.log(l[0], l[1], l[2]);
  // A picture with the dialogs out of the way.
  for (let i = 0; i < 6; i++) {
    const clicked = await b.cdp.eval(`(() => { const x = [...document.querySelectorAll('button')].find(q => q.offsetParent !== null && /^(Later|Got it|Skip)/.test(q.textContent.trim())); if (x) { x.click(); return x.textContent.trim(); } return null; })()`);
    if (!clicked) break; console.log("closed:", clicked); await sleep(700);
  }
  await sleep(1500);
  { const r = await b.cdp.send("Page.captureScreenshot", { format: "png" }); writeFileSync(join(here, "out", label + "-login-elsewhere.png"), Buffer.from(r.data, "base64")); }
  if (process.argv[4] === "shell") {
    // Is the account's saved game still on the server 3 minutes after the login?
    const left = 185000 - (Date.now() - loginAt);
    if (left > 0) await sleep(left);
    out.after3min = JSON.parse(await b.cdp.eval(STATE));
    console.log("B", Math.round((Date.now() - loginAt) / 1000), "s after the login: members", out.after3min.members.length, "server staff", out.after3min.server.length, "saved game", JSON.stringify(out.after3min.saved), "browser", JSON.stringify(out.after3min.browser));
  }
  // Does a reload on that browser bring them back?
  await b.cdp.eval("window.__old = true"); await b.cdp.send("Page.reload", {});
  await waitFor(b.cdp, "!window.__old && !!window.__cbm", 30000, "reloaded page");
  await waitFor(b.cdp, veilSettled, 90000, "restaurant after reload");
  await sleep(8000);
  out.reload = JSON.parse(await b.cdp.eval(STATE));
  console.log("B after a reload: members", JSON.stringify(out.reload.members), "server", JSON.stringify(out.reload.server), "saved game", JSON.stringify(out.reload.saved), "browser", JSON.stringify(out.reload.browser));
} finally { await b.close(); }
writeFileSync(join(here, "out", label + "-login-elsewhere.json"), JSON.stringify(out, null, 1));
