// The "still gets in" checks for a change to how the game opens. LOCAL copy
// only: it creates test accounts.
// usage: node ways-in.mjs <label> <devBuildUrl> <normalBuildUrl>
//
//  <devBuildUrl>     a copy built with NODE_ENV=development, so the page
//                    exposes window.__cozyBistro3D (the script reads staff
//                    positions through it)
//  <normalBuildUrl>  the normal build (phone-size check, first-screen picture)
//
// What it does:
//  A. signs up, hires a chef and two waiters, reloads twice, then once more
//     with the browser's graphics memory emptied. After every load it reads
//     where the staff stood from the moment the "Setting up your
//     restaurant…" screen lifted: nobody may be seen walking in.
//  B. the same account logs in from a brand-new browser profile (the "old
//     player stranded on pick a building" case): same restaurant, same staff,
//     the saved game in the page within 2 s of the login, every staff
//     figure in place when the screen lifts, and the server still has all
//     of them 20 s later (the "staff missing after a login
//     from another browser" case).
//  B2. the same account logs in from a browser that showed the login page
//     before and holds the empty game an older page left there: a logged-out
//     page now leaves nothing; the account's staff are on the list and
//     standing; the server's saved game still has them after the page saved.
//  C. a phone-size window with touch: sign-up gets into the game.
//  D. a picture of the first screen (the script file is held back).
// Results: out/<label>-ways-in.json and out/<label>-*.png
import { readFileSync, writeFileSync, mkdirSync, readdirSync, rmSync, statSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { randomBytes } from "node:crypto";
import { launch, sleep, removeProfile } from "./cdp.mjs";

const here = dirname(fileURLToPath(import.meta.url));
const [label, devUrl, url] = process.argv.slice(2);
mkdirSync(join(here, "out"), { recursive: true });
const user = "t" + randomBytes(4).toString("hex");
const pass = randomBytes(9).toString("base64url");
const report = { label, devUrl, url, checks: [] };
const check = (name, ok, detail) => { report.checks.push({ name, ok: !!ok, detail }); console.log(ok ? "PASS" : "FAIL", name, detail == null ? "" : JSON.stringify(detail)); };

async function waitFor(cdp, expr, timeoutMs, what) {
  const t0 = Date.now();
  while (Date.now() - t0 < timeoutMs) {
    try { if (await cdp.eval(expr)) return true; } catch { /* page busy or navigating */ }
    await sleep(250);
  }
  console.log("timed out waiting for", what);
  return false;
}
const freshPage = "!window.__old && !!window.__cbm";
async function reload(cdp) { await cdp.eval("window.__old = true"); await cdp.send("Page.reload", {}); await waitFor(cdp, freshPage, 30000, "the reloaded page"); }
const loginForm = "!!(window.__cbm && window.__cbm.marks.loginFormVisible)";
const veilSettled = `(() => { const m = window.__cbm; if (!m || !m.marks.canvas) return false; const v = m.veils; const last = v[v.length - 1]; return !!last && last[1] != null && performance.now() - last[1] > 4000; })()`;
// After a click on "Create account": the "Setting up" screen that came AFTER
// the click has been gone for 4 s. veilSettled alone is true at once when the
// page's first such screen ended more than 4 s before the click (a slow PC),
// and the script then looked for a restaurant that did not exist yet.
const settledAfterSubmit = `(() => { const m = window.__cbm; if (!m || m.marks.submit == null) return false; const v = m.veils; const last = v[v.length - 1]; return !!last && last[1] != null && last[1] > m.marks.submit && performance.now() - last[1] > 4000; })()`;
// The same, and the page knows its new restaurant (development build only).
const newRestaurantSettled = `(() => { const e = window.__cozyBistro3D; return !!e && e.cloud.getMyRestaurantId() != null && ${settledAfterSubmit}; })()`;
const fillAndSubmit = (tab, button) => `(() => {
  document.querySelector('button[data-tab-id="${tab}"]').click();
  const ins = [...document.querySelectorAll('input')].filter(i => i.offsetParent !== null && (i.type === 'text' || i.type === 'password'));
  ins[0].value = ${JSON.stringify(user)}; ins[1].value = ${JSON.stringify(pass)};
  window.__cbOnce('submit');
  [...document.querySelectorAll('button')].find(x => !x.dataset.tabId && x.textContent === ${JSON.stringify(button)}).click();
  return true;
})()`;
async function shot(cdp, name) {
  const r = await cdp.send("Page.captureScreenshot", { format: "png" });
  writeFileSync(join(here, "out", `${label}-${name}.png`), Buffer.from(r.data, "base64"));
}

// Records, every 50 ms, whether the "Setting up" screen is up and where each
// hired staff member's figure stands.
const TRACE = String.raw`(() => {
  if (location.protocol === 'about:' || window.__staffTrace) return;
  const T = window.__staffTrace = [];
  setInterval(() => {
    const e = window.__cozyBistro3D; if (!e || !e.router || !document.body) return;
    const veil = [...document.body.children].some(el => el.textContent === 'Setting up your restaurant…' && el.style.opacity !== '0');
    const rows = [];
    for (const role of ['chef', 'waiter', 'barman', 'errand']) for (const m of e.game.staff.getMembers(role)) {
      const c = e.router.findCharacterByMemberId(m.id) || (e.errand && e.errand.findCharacterByMemberId(m.id));
      rows.push([m.id, role, c ? +c.groundPos.x.toFixed(2) : null, c ? +c.groundPos.y.toFixed(2) : null]);
    }
    if (T.length < 4000) T.push([Math.round(performance.now()), veil ? 1 : 0, rows]);
  }, 50);
})();`;
const STATE = `JSON.stringify((() => {
  const e = window.__cozyBistro3D; const m = window.__cbm;
  return {
    restaurantId: e ? String(e.cloud.getMyRestaurantId()) : null,
    members: e ? ['chef', 'waiter', 'barman', 'errand'].flatMap(r => e.game.staff.getMembers(r).map(x => [x.id, r])) : null,
    server: e ? e.cloud.listStaffActors().map(a => [a.memberId, a.role, +a.x.toFixed(2), +a.z.toFixed(2), a.state]) : null,
    // Staff ids in the server's saved game for this account (its two copies).
    saved: e ? (() => {
      const ids = (row) => { if (!row) return null; try { return (JSON.parse(row.data).staffMembers || []).map(x => x.id).sort(); } catch { return 'unreadable'; } };
      const u = localStorage.getItem('cozy-bistro.username');
      return { account: ids(u ? e.cloud.getAccountSave(u) : null), player: ids(e.cloud.identity ? e.cloud.getPlayerSave(e.cloud.identity) : null) };
    })() : null,
    marks: m && m.marks, veils: m && m.veils, trace: window.__staffTrace || [],
    // The page's longest stand-stills (ms between two frames), to tell a busy PC from a fault.
    longestGaps: m ? m.gaps.map(g => g[1]).sort((x, y) => y - x).slice(0, 3) : null,
    // When the account's saved game was put into the page (the page's own log line).
    savedGameAt: m ? (m.log.find(l => /applied cloud save in-place/.test(l[2])) || [null])[0] : null,
    // When the server's answer to the login reached the page (the page finds the account's restaurant).
    loginLandedAt: m ? (m.log.find(l => /restaurant [^ ]+ resolved via re-scan/.test(l[2])) || [null])[0] : null,
    log: m ? m.log.filter(l => /auto-claim|BuildingPick|restaurant .* (arrived|resolved)|season-reset|hydrateFromCloud|\\[Load\\]|error/i.test(l[2])) : [],
    tail: m ? m.log.slice(-40) : [],
    pickModal: !![...document.querySelectorAll('*')].find(el => /PICK YOUR BUILDING/.test(el.textContent || '') && el.children.length === 0),
  };
})())`;

// How far did each staff member move in the 3 s after the screen lifted, and
// how far from the server's place were they at that moment?
function staffAfterLift(state) {
  const tr = state.trace; let lift = -1;
  for (let i = 1; i < tr.length; i++) if (tr[i - 1][1] === 1 && tr[i][1] === 0) lift = i;
  if (lift < 0) return { lifted: false };
  const t0 = tr[lift][0]; const server = new Map(state.server.map(r => [r[0], r]));
  const out = { lifted: true, liftAt: t0, staff: [] };
  for (const [id, role, x0, z0] of tr[lift][2]) {
    let moved = 0;
    for (let i = lift; i < tr.length && tr[i][0] - t0 <= 3000; i++) {
      const r = tr[i][2].find(q => q[0] === id); if (!r || r[2] == null || x0 == null) continue;
      moved = Math.max(moved, Math.hypot(r[2] - x0, r[3] - z0));
    }
    const s = server.get(id);
    out.staff.push({ id: id.slice(-6), role, atLift: [x0, z0], movedIn3s: +moved.toFixed(2), fromServerPlace: s && x0 != null ? +Math.hypot(s[2] - x0, s[3] - z0).toFixed(2) : null, serverState: s ? s[4] : "no row" });
  }
  return out;
}
function judge(name, state, before) {
  // A page that never came up (no game on it after the wait): a FAIL with
  // what is known, not a script that stops without its report.
  if (!state.members || !state.server || !state.marks) { check(name + ": the page came up", false, { restaurantId: state.restaurantId, marks: state.marks ?? null, veils: state.veils ?? null }); return; }
  const a = staffAfterLift(state);
  const sameStaff = before ? JSON.stringify(state.members.map(m => m[0]).sort()) === JSON.stringify(before.members.map(m => m[0]).sort()) : true;
  // An idle staff member stands still; one the server has at work may walk
  // to its job, so only "idle and moved" counts as walking in.
  const walkedIn = a.lifted ? a.staff.filter(s => s.atLift[0] == null || (s.serverState === "idle" && s.movedIn3s > 0.5) || (s.fromServerPlace != null && s.fromServerPlace > 1.5)) : [{ note: "screen never lifted" }];
  check(name + ": same restaurant and staff", state.restaurantId === (before ? before.restaurantId : state.restaurantId) && sameStaff && state.members.length === 3, { restaurantId: state.restaurantId, staff: state.members.length });
  check(name + ": no login form, no plot picker", !state.marks.loginFormVisible && !state.pickModal, { loginForm: state.marks.loginFormVisible ?? null });
  check(name + ": staff in place when the screen lifts", walkedIn.length === 0, a);
  report[name] = { marks: state.marks, veils: state.veils, after: a, log: state.log };
}
function clearGpuCaches(dir, depth = 0) {
  const removed = [];
  for (const n of readdirSync(dir)) {
    const p = join(dir, n);
    let isDir = false; try { isDir = statSync(p).isDirectory(); } catch { continue; }
    if (!isDir) continue;
    if (/^(GPUCache|ShaderCache|GrShaderCache|GraphiteDawnCache|DawnGraphiteCache|DawnWebGPUCache|DawnCache)$/i.test(n)) { rmSync(p, { recursive: true, force: true }); removed.push(n); }
    else if (depth < 2) removed.push(...clearGpuCaches(p, depth + 1));
  }
  return removed;
}

// ---- A. sign up, hire staff, reload -------------------------------------
const dirA = join(here, "edge-profile-" + label + "-a");
let before;
let b = await launch(dirA, { keep: true });
try {
  await b.cdp.send("Page.addScriptToEvaluateOnNewDocument", { source: TRACE });
  await b.cdp.send("Page.navigate", { url: devUrl });
  await waitFor(b.cdp, loginForm, 120000, "login form");
  await sleep(1000);
  await b.cdp.eval(fillAndSubmit("signup", "Create account"));
  const inGame = await waitFor(b.cdp, newRestaurantSettled, 60000, "restaurant after sign-up");
  const s0 = JSON.parse(await b.cdp.eval(STATE));
  const lastVeil = s0.veils[s0.veils.length - 1];
  check("A new account gets in", inGame && s0.restaurantId !== "null" && !s0.pickModal, { restaurantId: s0.restaurantId, secondsAfterButton: lastVeil && lastVeil[1] != null ? +((lastVeil[1] - s0.marks.submit) / 1000).toFixed(2) : "screen still up", longestStandStillMs: s0.longestGaps });
  for (const role of ['chef', 'waiter', 'waiter']) { await b.cdp.eval(`window.__cozyBistro3D.game.hireStaff('${role}')`); await sleep(4000); }
  const hired = await b.cdp.eval(`['chef','waiter'].map(r => window.__cozyBistro3D.game.staff.getMembers(r).length)`);
  await sleep(20000); // figures load, the page registers them with the server, they walk to their places
  await b.cdp.eval(`(() => { const e = window.__cozyBistro3D; try { e.saver && e.saver.saveNow(); } catch {} try { e.cloud.cloudSaveNow(); } catch {} return true; })()`);
  await sleep(3000);
  before = JSON.parse(await b.cdp.eval(STATE));
  check("A staff hired and known to the server", before.members.length === 3 && before.server.length === 3, { hired, server: before.server });
  for (const n of [1, 2]) {
    await reload(b.cdp);
    await waitFor(b.cdp, veilSettled, 90000, "restaurant after reload " + n);
    await sleep(1000);
    judge("A reload " + n, JSON.parse(await b.cdp.eval(STATE)), before);
  }
  await shot(b.cdp, "a-old-account-after-reload");
} finally { await b.close(); }
await sleep(2000);
console.log("graphics memory emptied:", clearGpuCaches(dirA).join(", "));
b = await launch(dirA, { keep: true });
try {
  await b.cdp.send("Page.addScriptToEvaluateOnNewDocument", { source: TRACE });
  await b.cdp.send("Page.navigate", { url: devUrl });
  await waitFor(b.cdp, veilSettled, 120000, "restaurant with empty graphics memory");
  await sleep(1000);
  judge("A reopen, graphics memory empty", JSON.parse(await b.cdp.eval(STATE)), before);
} finally { await b.close(); }
removeProfile(dirA);

// ---- B. the same account from a brand-new browser -----------------------
const dirB = join(here, "edge-profile-" + label + "-b");
b = await launch(dirB);
try {
  await b.cdp.send("Page.addScriptToEvaluateOnNewDocument", { source: TRACE });
  await b.cdp.send("Page.navigate", { url: devUrl });
  await waitFor(b.cdp, loginForm, 120000, "login form");
  await sleep(1000);
  await b.cdp.eval(fillAndSubmit("login", "Log in"));
  // A first login on a new device loads the account's save and reloads the
  // page once, so wait for a settled restaurant with the staff in it.
  await sleep(6000);
  await waitFor(b.cdp, `(() => { const e = window.__cozyBistro3D; return !!e && e.cloud.getMyRestaurantId() != null && e.game.staff.getMembers('waiter').length === 2 && ${veilSettled}; })()`, 90000, "old restaurant on the new browser");
  const s = JSON.parse(await b.cdp.eval(STATE));
  check("B old account, new browser: its own restaurant, staff kept, no plot picker", s.restaurantId === before.restaurantId && s.members.length === 3 && !s.pickModal && !s.log.some(l => /auto-claim/i.test(l[2])), { restaurantId: s.restaurantId, was: before.restaurantId, staff: s.members.length, serverStaff: s.server.length });
  const lift = staffAfterLift(s);
  report["B new browser"] = { marks: s.marks, veils: s.veils, log: s.log, tail: s.tail, after: lift };
  // The saved game arrives up to 5 s after the login. Until 2 Dec 2026 the
  // page had by then removed the account's staff from the server, and no
  // figure was ever built. Now: every figure stands at its place when the
  // "Setting up" screen lifts, and the server keeps all three, also 20 s on.
  const absent = lift.lifted ? lift.staff.filter(x => x.atLift[0] == null || (x.serverState === "idle" && x.movedIn3s > 0.5) || (x.fromServerPlace != null && x.fromServerPlace > 1.5)) : [{ note: "screen never lifted" }];
  check("B old account, new browser: staff in place when the screen lifts", lift.lifted && lift.staff.length === 3 && absent.length === 0, lift);
  const firstStaff = s.trace.find(t => t[2].some(r => r[2] != null));
  // The account signed up in browser A and never logged in by hand. Until
  // 3 Dec 2026 sign-up did not keep the account's name, so no saved game was
  // written under it and this login waited 5 s before it took the other copy.
  // Counted from the moment the server's answer to the login reached the
  // page: on a busy PC a new browser's page can stand still for seconds
  // between the click and that answer (5.9 s in one run), which is not this
  // wait. The time from the click is in the details.
  const firstOnList = s.trace.find(t => t[2].length > 0);
  const gameAt = s.savedGameAt ?? (firstOnList ? firstOnList[0] : null);
  const from = s.loginLandedAt ?? s.marks.submit;
  const seconds = (a) => gameAt != null && a != null ? +((gameAt - a) / 1000).toFixed(2) : null;
  check("B old account, new browser: the saved game is in the page within 2 s of the login", seconds(from) != null && seconds(from) < 2, { secondsAfterLoginLanded: seconds(s.loginLandedAt), secondsAfterClick: seconds(s.marks.submit), savedGameUnderAccountName: s.saved.account != null });
  await sleep(20000);
  const later = JSON.parse(await b.cdp.eval(STATE));
  const ids = rows => JSON.stringify(rows.map(r => r[0]).sort());
  const figures20sLater = later.trace.length ? later.trace[later.trace.length - 1][2].filter(r => r[2] != null).length : 0;
  report["B new browser"].info = { screenLiftedAt: lift.liftAt ?? null, firstStaffFigureAt: firstStaff ? firstStaff[0] : null, serverStaffAtOnce: s.server.length, serverStaff20sLater: later.server.length, figures20sLater, purged: later.tail.concat(later.log).filter(l => /purging ghost/.test(l[2])).length };
  check("B old account, new browser: the server still has the staff, at once and 20 s later", ids(s.server) === ids(before.server) && ids(later.server) === ids(before.server) && figures20sLater === 3, report["B new browser"].info);
  await shot(b.cdp, "b-old-account-new-browser");
} finally { await b.close(); }

// ---- B2. the same account from a browser that showed the login page before
// Until 3 Dec 2026 a logged-out page wrote its empty game into the browser
// when it was left. Such a browser did not count as new, a young account's
// saved game was never loaded there, and the empty game was sent to the
// server over it (docs/decisions/loading-speed.md).
const dirB2 = join(here, "edge-profile-" + label + "-b2");
b = await launch(dirB2);
try {
  await b.cdp.send("Page.addScriptToEvaluateOnNewDocument", { source: TRACE });
  await b.cdp.send("Page.navigate", { url: devUrl });
  await waitFor(b.cdp, loginForm, 120000, "login form");
  await sleep(1000);
  await reload(b.cdp);
  await waitFor(b.cdp, loginForm, 120000, "login form again");
  await sleep(1000);
  const left = await b.cdp.eval(`(localStorage.getItem('cozy-bistro-3d-save') || '').length`);
  check("B2 a logged-out page leaves no saved game in the browser", left === 0, { characters: left });
  // The browser of a player who opened the game before this fix: it holds
  // the empty game an older page wrote (the real file, kept with the tests).
  const oldEmptyGame = readFileSync(join(here, "..", "..", "v2", "tests", "fixtures", "logged-out-page-save.json"), "utf8");
  await b.cdp.eval(`localStorage.setItem('cozy-bistro-3d-save', ${JSON.stringify(oldEmptyGame)})`);
  await reload(b.cdp);
  await waitFor(b.cdp, loginForm, 120000, "login form, old empty game in the browser");
  await sleep(1000);
  await b.cdp.eval(fillAndSubmit("login", "Log in"));
  await sleep(6000);
  await waitFor(b.cdp, `(() => { const e = window.__cozyBistro3D; return !!e && e.cloud.getMyRestaurantId() != null && e.game.staff.getMembers('waiter').length === 2 && ${veilSettled}; })()`, 40000, "old restaurant with its staff, browser that showed the login page before");
  const s = JSON.parse(await b.cdp.eval(STATE));
  const lift = staffAfterLift(s);
  const standing = lift.lifted ? lift.staff.filter(x => x.atLift[0] != null).length : 0;
  check("B2 browser that showed the login page before: the account's staff on the list and standing", s.restaurantId === before.restaurantId && s.members.length === 3 && standing === 3 && !s.pickModal, { restaurantId: s.restaurantId, staff: s.members.length, standing, serverStaff: s.server.length });
  // Closing the first dialogs sends the page's game to the server ("Skip"
  // opens the doors). Before the fix that was the empty game.
  for (let i = 0; i < 6; i++) {
    const clicked = await b.cdp.eval(`(() => { const x = [...document.querySelectorAll('button')].find(q => q.offsetParent !== null && /^(Later|Got it|Skip)/.test(q.textContent.trim())); if (x) { x.click(); return x.textContent.trim(); } return null; })()`);
    if (!clicked) break; await sleep(700);
  }
  await b.cdp.eval(`(() => { try { window.__cozyBistro3D.cloud.cloudSaveNow(); } catch {} return true; })()`);
  await sleep(20000);
  const later = JSON.parse(await b.cdp.eval(STATE));
  const want = JSON.stringify(before.members.map(m => m[0]).sort());
  const copies = [later.saved.account, later.saved.player].filter(c => c != null);
  report["B2 login page shown before"] = { marks: s.marks, veils: s.veils, log: s.log, after: lift, savedAtOnce: s.saved, saved20sLater: later.saved };
  check("B2 browser that showed the login page before: the server's saved game still has the staff after the page saved", copies.length > 0 && copies.every(c => JSON.stringify(c) === want) && later.server.length === 3, { savedGame: later.saved, serverStaff: later.server.length });
  await shot(b.cdp, "b2-login-page-shown-before");
} finally { await b.close(); }

// ---- C. phone-size window with touch ------------------------------------
const dirC = join(here, "edge-profile-" + label + "-c");
b = await launch(dirC);
try {
  await b.cdp.send("Emulation.setDeviceMetricsOverride", { width: 390, height: 844, deviceScaleFactor: 2, mobile: true });
  await b.cdp.send("Emulation.setTouchEmulationEnabled", { enabled: true, maxTouchPoints: 5 });
  await b.cdp.send("Emulation.setEmitTouchEventsForMouse", { enabled: true, configuration: "mobile" });
  await b.cdp.send("Page.navigate", { url });
  const form = await waitFor(b.cdp, loginForm, 120000, "login form (phone)");
  await sleep(800);
  await shot(b.cdp, "c-phone-login");
  const c0 = JSON.parse(await b.cdp.eval(`JSON.stringify({ marks: window.__cbm.marks, inner: [innerWidth, innerHeight], mobile: document.body.classList.contains('cb-mobile'), coarse: matchMedia('(pointer: coarse)').matches })`));
  check("C phone-size visitor sees the login form", form && c0.mobile, c0);
  // A second test account for the phone.
  await b.cdp.eval(fillAndSubmit("signup", "Create account").replace(JSON.stringify(user), JSON.stringify(user + "p")));
  const inGame = await waitFor(b.cdp, `!document.querySelector('input[type=password]') && ${settledAfterSubmit}`, 60000, "restaurant after sign-up (phone)");
  await sleep(1500);
  const c1 = JSON.parse(await b.cdp.eval(`JSON.stringify({ marks: window.__cbm.marks, veils: window.__cbm.veils, formGone: !document.querySelector('input[type=password]'), bars: [...document.querySelectorAll('[class*="cb-mobile"]')].filter(el => el.offsetParent !== null || getComputedStyle(el).position === 'fixed').map(el => el.className).slice(0, 8), errors: window.__cbm.log.filter(l => l[1] === 'error').map(l => l[2]).slice(0, 5) })`));
  check("C phone-size new account gets in", inGame && c1.formGone, { secondsAfterButton: c1.veils.length ? +((c1.veils[c1.veils.length - 1][1] - c1.marks.submit) / 1000).toFixed(2) : null, bars: c1.bars, errors: c1.errors });
  report["C phone"] = { before: c0, after: c1 };
  await shot(b.cdp, "c-phone-in-game");
} finally { await b.close(); }

// ---- D. the first screen, as it looks while the script is still coming ---
const dirD = join(here, "edge-profile-" + label + "-d");
b = await launch(dirD);
try {
  await b.cdp.send("Network.setBlockedURLs", { urls: ["*/assets/index-*.js"] });
  await b.cdp.send("Page.navigate", { url });
  await sleep(2500);
  const text = await b.cdp.eval(`(document.getElementById('loading') || {}).innerText || ''`);
  check("D first screen says what is happening", /Preparing the graphics/.test(text), text);
  await shot(b.cdp, "d-first-screen");
} finally { await b.close(); }

writeFileSync(join(here, "out", `${label}-ways-in.json`), JSON.stringify(report, null, 1));
const failed = report.checks.filter(c => !c.ok);
console.log(failed.length ? `FAILED ${failed.length} of ${report.checks.length}` : `all ${report.checks.length} checks passed`);
process.exit(failed.length ? 1 : 0);
