// What happens when one browser is used by TWO accounts, one after the other:
// log out, then log in to (or sign up) a DIFFERENT account. The first
// account's game stays in the browser's storage, so which game does the
// second account get, and is either account's saved game on the server
// changed? Prints the facts at every step; it judges nothing.
// usage: node two-accounts.mjs <label> <test address> [relogin]
//   relogin = only step R: ONE account logs out and in again, on the same
//             browser, then logs out and logs in on a second browser.
//
//  Q.  account Y is made in its own browser: one chef. That browser is closed.
//  P1. account X is made in browser P: a chef and two waiters.
//  P2. P logs out (what the ACCOUNT section's "Log out" button does: the
//      server's logout, then a reload).
//  P3. P logs in as Y: at once, 20 s later, after the first dialogs are
//      closed and the page saved, after a reload.
//  P4. P logs out and logs in as X again.
//  P5. P logs out and signs up a brand-new account Z.
//  R.  account W in its own browser (one chef) logs out and logs in again
//      (R2), then logs out and logs in on a second browser (R3).
// Local copy only: it creates four test accounts. The test address must serve
// the development build (docs/decisions/loading-speed.md, "Measuring again").
// Results: out/<label>-two-accounts.json
import { writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { randomBytes } from "node:crypto";
import { launch, sleep } from "./cdp.mjs";

const here = dirname(fileURLToPath(import.meta.url));
const [label, devUrl, only] = process.argv.slice(2);
const stem = randomBytes(3).toString("hex");
const X = "x" + stem, Y = "y" + stem, Z = "z" + stem, W = "w" + stem;
const pass = randomBytes(9).toString("base64url");
const out = { label, accounts: { X, Y, Z, W }, steps: [] };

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
// The "Setting up" screen that came after the click has been gone for 4 s,
// and the page knows its restaurant. Since 3 Dec 2026 the page loads itself
// anew right after a login when the browser held ANOTHER account's game; that
// new page has no click of its own (no "submit" mark), so there any "Setting
// up" screen counts. Before the click nothing passes: a logged-out page has
// no restaurant.
const inRestaurant = `(() => { const e = window.__cozyBistro3D, m = window.__cbm; if (!e || !m) return false; const last = m.veils[m.veils.length - 1]; return e.cloud.getMyRestaurantId() != null && !!last && last[1] != null && (m.marks.submit == null || last[1] > m.marks.submit) && performance.now() - last[1] > 4000; })()`;
const fillAndSubmit = (user, tab, button) => `(() => {
  document.querySelector('button[data-tab-id="${tab}"]').click();
  const ins = [...document.querySelectorAll('input')].filter(i => i.offsetParent !== null && (i.type === 'text' || i.type === 'password'));
  ins[0].value = ${JSON.stringify(user)}; ins[1].value = ${JSON.stringify(pass)};
  window.__cbOnce('submit');
  [...document.querySelectorAll('button')].find(x => !x.dataset.tabId && x.textContent === ${JSON.stringify(button)}).click();
  return true;
})()`;
// Staff ids, money and day: of the page's game, of the server's rows for the
// restaurant the page is in, of the server's saved game for each account, and
// of the copy in the browser's storage.
const STATE = (names) => `JSON.stringify((() => {
  const e = window.__cozyBistro3D;
  const game = (json) => { if (!json) return null; try { const j = JSON.parse(json); return { owner: j.accountName ?? null, staff: (j.staffMembers || []).map(m => m.id).sort(), money: Math.round(j.money), day: j.dayNumber, playSeconds: Math.round(j.totalPlaySeconds || 0), tutorial: j.tutorialDone ? 'done' : (j.tutorialStepId || null) }; } catch { return 'unreadable'; } };
  const acct = e && e.cloud.getCurrentAccount ? e.cloud.getCurrentAccount() : null;
  return {
    loggedInAs: acct ? acct.username : null,
    nameInBrowser: localStorage.getItem('cozy-bistro.username'),
    restaurantId: e && e.cloud.getMyRestaurantId() != null ? String(e.cloud.getMyRestaurantId()) : null,
    pageLoadedAnewAfterLogin: !!window.__cbm && window.__cbm.marks.submit == null,
    page: e ? { staff: ['chef', 'waiter', 'barman', 'errand'].flatMap(r => e.game.staff.getMembers(r).map(x => x.id)).sort(), money: Math.round(e.game.economy.getMoney()), day: e.game.day.getDayNumber(), tutorial: e.game.tutorialDone ? 'done' : (e.game.tutorialStepId || null) } : null,
    tutorialChefOnScreen: !!(e && e.tutorial && e.tutorial.active),
    dialogButtons: [...document.querySelectorAll('button')].filter(q => q.offsetParent !== null && /^(Later|Got it|Skip)/.test(q.textContent.trim())).map(q => q.textContent.trim()),
    figures: e && e.router ? ['chef', 'waiter', 'barman', 'errand'].flatMap(r => e.game.staff.getMembers(r)).filter(x => e.router.findCharacterByMemberId(x.id) || (e.errand && e.errand.findCharacterByMemberId(x.id))).length : null,
    serverStaffHere: e ? e.cloud.listStaffActors().map(a => a.memberId).sort() : null,
    savedOnServer: e ? Object.fromEntries(${JSON.stringify(names)}.map(n => [n, game((e.cloud.getAccountSave(n) || {}).data)])) : null,
    savedUnderThisBrowsersIdentity: e && e.cloud.identity ? game((e.cloud.getPlayerSave(e.cloud.identity) || {}).data) : null,
    inBrowser: game(localStorage.getItem('cozy-bistro-3d-save')),
    pickModal: !![...document.querySelectorAll('*')].find(el => /PICK YOUR BUILDING/.test(el.textContent || '') && el.children.length === 0),
    log: window.__cbm ? window.__cbm.log.filter(l => /post-login|cloud save|in-place|NOT sending|purging ghost|ghost|auto-claim|REFUSED|Refusing|season-reset|another account|error/i.test(l[2])).map(l => l[2].slice(0, 200)) : [],
  };
})())`;
const names = [X, Y, Z, W];
async function note(cdp, step) {
  const s = JSON.parse(await cdp.eval(STATE(names)));
  out.steps.push({ step, ...s });
  const { log, ...short } = s;
  console.log("\n== " + step + "\n" + JSON.stringify(short));
  for (const l of log) console.log("   log:", l);
  return s;
}
async function signUpWithStaff(cdp, user, roles) {
  await cdp.send("Page.navigate", { url: devUrl });
  await waitFor(cdp, loginForm, 120000, "login form");
  await sleep(1000);
  await cdp.eval(fillAndSubmit(user, "signup", "Create account"));
  await waitFor(cdp, inRestaurant, 90000, "restaurant after sign-up of " + user);
  for (const role of roles) { await cdp.eval(`window.__cozyBistro3D.game.hireStaff('${role}')`); await sleep(4000); }
  await sleep(15000);
  await cdp.eval(`(() => { const e = window.__cozyBistro3D; try { e.saver && e.saver.saveNow(); } catch {} try { e.cloud.cloudSaveNow(); } catch {} return true; })()`);
  await sleep(3000);
}
async function logOut(cdp) {
  await cdp.eval(`(() => { window.__old = true; window.confirm = () => true; window.__cozyBistro3D.logout(); return true; })()`);
  await waitFor(cdp, "!window.__old && !!window.__cbm", 30000, "page after log out");
  await waitFor(cdp, loginForm, 120000, "login form after log out");
  await sleep(1500);
}
async function closeDialogsAndSave(cdp) {
  for (let i = 0; i < 6; i++) {
    const clicked = await cdp.eval(`(() => { const x = [...document.querySelectorAll('button')].find(q => q.offsetParent !== null && /^(Later|Got it|Skip)/.test(q.textContent.trim())); if (x) { x.click(); return x.textContent.trim(); } return null; })()`);
    if (!clicked) break; console.log("closed:", clicked); await sleep(700);
  }
  await cdp.eval(`(() => { try { window.__cozyBistro3D.cloud.cloudSaveNow(); } catch {} return true; })()`);
}
async function shot(cdp, name) {
  const r = await cdp.send("Page.captureScreenshot", { format: "png" });
  writeFileSync(join(here, "out", `${label}-${name}.png`), Buffer.from(r.data, "base64"));
}

let b;
if (only !== "relogin") {
// ---- Q. account Y in its own browser -------------------------------------
b = await launch(join(here, "edge-profile-" + label + "-q"));
try {
  await signUpWithStaff(b.cdp, Y, ["chef"]);
  await note(b.cdp, "Q  account Y in its own browser (one chef)");
} finally { await b.close(); }
await sleep(2000);

// ---- P. one browser, account X, then others ------------------------------
b = await launch(join(here, "edge-profile-" + label + "-p"));
try {
  await signUpWithStaff(b.cdp, X, ["chef", "waiter", "waiter"]);
  await note(b.cdp, "P1 account X in browser P (a chef, two waiters)");

  await logOut(b.cdp);
  await note(b.cdp, "P2 logged out (login page; what the browser still holds)");

  await b.cdp.eval(fillAndSubmit(Y, "login", "Log in"));
  await sleep(6000);
  await waitFor(b.cdp, inRestaurant, 60000, "restaurant after the login as Y");
  await note(b.cdp, "P3 logged in as Y in browser P: at once");
  await shot(b.cdp, "p3-logged-in-as-y");
  await sleep(20000);
  await note(b.cdp, "P3 logged in as Y: 20 s later");
  await closeDialogsAndSave(b.cdp);
  await sleep(20000);
  await note(b.cdp, "P3 logged in as Y: dialogs closed, saved, 20 s later");
  await b.cdp.eval("window.__old = true"); await b.cdp.send("Page.reload", {});
  await waitFor(b.cdp, "!window.__old && !!window.__cbm", 30000, "reloaded page");
  await waitFor(b.cdp, `(() => { const e = window.__cozyBistro3D, m = window.__cbm; const last = m && m.veils[m.veils.length - 1]; return !!e && e.cloud.getMyRestaurantId() != null && !!last && last[1] != null && performance.now() - last[1] > 4000; })()`, 90000, "restaurant after reload");
  await note(b.cdp, "P3 logged in as Y: after a reload");

  await logOut(b.cdp);
  await b.cdp.eval(fillAndSubmit(X, "login", "Log in"));
  await sleep(6000);
  await waitFor(b.cdp, inRestaurant, 60000, "restaurant after the login as X again");
  await note(b.cdp, "P4 logged in as X again: at once");
  await closeDialogsAndSave(b.cdp);
  await sleep(20000);
  await note(b.cdp, "P4 logged in as X again: dialogs closed, saved, 20 s later");

  await logOut(b.cdp);
  await b.cdp.eval(fillAndSubmit(Z, "signup", "Create account"));
  await waitFor(b.cdp, inRestaurant, 90000, "restaurant after sign-up of Z");
  await note(b.cdp, "P5 signed up new account Z in browser P: at once");
  await shot(b.cdp, "p5-new-account-z");
  await closeDialogsAndSave(b.cdp);
  await sleep(20000);
  await note(b.cdp, "P5 new account Z: dialogs closed, saved, 20 s later");
} finally { await b.close(); }
await sleep(2000);
}

// ---- R. one account logs out and in again, same browser ------------------
b = await launch(join(here, "edge-profile-" + label + "-r"));
try {
  await signUpWithStaff(b.cdp, W, ["chef"]);
  await note(b.cdp, "R1 account W in its own browser (one chef)");
  await logOut(b.cdp);
  await b.cdp.eval(fillAndSubmit(W, "login", "Log in"));
  await sleep(6000);
  await waitFor(b.cdp, inRestaurant, 60000, "restaurant after W logged in again");
  await note(b.cdp, "R2 W logged out and in again: at once");
  await shot(b.cdp, "r2-logged-in-again");
  await closeDialogsAndSave(b.cdp);
  await sleep(20000);
  await note(b.cdp, "R2 W logged out and in again: dialogs closed, saved, 20 s later");
  await logOut(b.cdp);
  await note(b.cdp, "R3 W logged out again (login page)");
} finally { await b.close(); }
await sleep(2000);

// ---- R3. the same account logs in on a SECOND browser after that log out --
b = await launch(join(here, "edge-profile-" + label + "-r2"));
try {
  await b.cdp.send("Page.navigate", { url: devUrl });
  await waitFor(b.cdp, loginForm, 120000, "login form in the second browser");
  await sleep(1000);
  await b.cdp.eval(fillAndSubmit(W, "login", "Log in"));
  await sleep(6000);
  await waitFor(b.cdp, inRestaurant, 60000, "restaurant after W logged in on a second browser");
  await note(b.cdp, "R3 W logged in on a second browser: at once");
  await shot(b.cdp, "r3-second-browser");
  await closeDialogsAndSave(b.cdp);
  await sleep(20000);
  await note(b.cdp, "R3 W on a second browser: dialogs closed, saved, 20 s later");
} finally { await b.close(); }
writeFileSync(join(here, "out", `${label}-two-accounts.json`), JSON.stringify(out, null, 1));
