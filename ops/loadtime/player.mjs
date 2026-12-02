// Logged-in flow on the LOCAL throwaway server only (test account made here).
// usage: node player.mjs <label> <baseUrl>
import { writeFileSync, mkdirSync, readdirSync, rmSync, statSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { randomBytes } from "node:crypto";
import { launch, sleep, COLLECT } from "./cdp.mjs";

const here = dirname(fileURLToPath(import.meta.url));
const [label, url] = process.argv.slice(2);
const out = (name, json) => writeFileSync(join(here, "out", `${label}-${name}.json`), json);
mkdirSync(join(here, "out"), { recursive: true });
const profileDir = join(here, "edge-profile-" + label);
const user = "t" + randomBytes(4).toString("hex");
const pass = randomBytes(9).toString("base64url");

async function waitFor(cdp, expr, timeoutMs, what) {
  const t0 = Date.now();
  while (Date.now() - t0 < timeoutMs) {
    try { if (await cdp.eval(expr)) return true; } catch { /* page busy or navigating */ }
    await sleep(250);
  }
  console.log("timed out waiting for", what);
  return false;
}
const veilSettled = `(() => { const m = window.__cbm; if (!m || !m.marks.canvas) return false; const v = m.veils; const last = v[v.length - 1]; return !!last && last[1] != null && performance.now() - last[1] > 4000; })()`;

function clearGpuCaches(dir, depth = 0) {
  const removed = [];
  for (const name of readdirSync(dir)) {
    const p = join(dir, name);
    let isDir = false; try { isDir = statSync(p).isDirectory(); } catch { continue; }
    if (!isDir) continue;
    if (/^(GPUCache|ShaderCache|GrShaderCache|GraphiteDawnCache|DawnGraphiteCache|DawnWebGPUCache|DawnCache)$/i.test(name)) { rmSync(p, { recursive: true, force: true }); removed.push(name); }
    else if (depth < 2) removed.push(...clearGpuCaches(p, depth + 1));
  }
  return removed;
}

// 1) New player, first visit: nothing cached.
let b = await launch(profileDir, { keep: true });
try {
  await b.cdp.send("Page.navigate", { url });
  await waitFor(b.cdp, "!!(window.__cbm && window.__cbm.marks.loginFormVisible)", 90000, "login form");
  await sleep(1500);
  await b.cdp.eval(`(() => {
    document.querySelector('button[data-tab-id="signup"]').click();
    const ins = [...document.querySelectorAll('input')].filter(i => i.offsetParent !== null && (i.type === 'text' || i.type === 'password'));
    ins[0].value = ${JSON.stringify(user)}; ins[1].value = ${JSON.stringify(pass)};
    window.__cbOnce('signupSubmit');
    [...document.querySelectorAll('button')].find(x => x.textContent === 'Create account').click();
    return true;
  })()`);
  await waitFor(b.cdp, `(() => { const m = window.__cbm; const v = m.veils; const last = v[v.length - 1]; return last && last[0] > m.marks.signupSubmit - 50 && last[1] != null && performance.now() - last[1] > 4000 || (last && last[1] != null && last[1] > m.marks.signupSubmit && performance.now() - last[1] > 4000); })()`, 90000, "restaurant after sign-up");
  await sleep(12000);
  out("1-newplayer-cold", await b.cdp.eval(COLLECT));

  // 2) Same player presses reload: files and shader cache are warm.
  await b.cdp.send("Page.reload", {});
  await waitFor(b.cdp, veilSettled, 90000, "restaurant after reload");
  await sleep(12000);
  out("2-returning-warm", await b.cdp.eval(COLLECT));
  await b.cdp.send("Page.reload", {});
  await waitFor(b.cdp, veilSettled, 90000, "restaurant after reload 2");
  await sleep(12000);
  out("2b-returning-warm", await b.cdp.eval(COLLECT));
} finally { await b.close(); }

// 3) Same player, still logged in, but the browser's shader cache is gone
//    (what an Edge or graphics-driver update does).
await sleep(2000);
console.log("cleared:", clearGpuCaches(profileDir).join(", "));
b = await launch(profileDir, { keep: true });
try {
  await b.cdp.send("Page.navigate", { url });
  await waitFor(b.cdp, veilSettled, 120000, "restaurant with empty shader cache");
  await sleep(12000);
  out("3-returning-shadercache-empty", await b.cdp.eval(COLLECT));
} finally { await b.close(); }
rmSync(profileDir, { recursive: true, force: true });
console.log("done", label);
