// Tiny Chrome DevTools Protocol driver for Edge (no dependencies, Node 22+).
// Measurement only: opens a page in a throwaway Edge profile and reads timings.
import { spawn } from "node:child_process";
import { mkdirSync, rmSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

// Results go to ./out next to these scripts (not in git).
mkdirSync(join(dirname(fileURLToPath(import.meta.url)), "out"), { recursive: true });

const EDGE = "C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe";

export const HOOK = String.raw`(() => {
  if (window.__cbm || location.protocol === 'about:') return;
  const M = window.__cbm = { marks: {}, log: [], long: [], gaps: [], ws: [], frames: 0, veils: [], firstFrames: [] };
  try { performance.setResourceTimingBufferSize(3000); } catch {}
  const now = () => Math.round(performance.now());
  const once = (k) => { if (!(k in M.marks)) M.marks[k] = now(); };
  window.__cbOnce = once;
  for (const lvl of ['log','info','warn','error']) {
    const orig = console[lvl].bind(console);
    console[lvl] = (...a) => {
      if (M.log.length < 500) { let s; try { s = a.map(x => typeof x === 'string' ? x : (x && x.message) || String(x)).join(' ').slice(0, 220); } catch { s = '?'; } M.log.push([now(), lvl, s]); }
      orig(...a);
    };
  }
  const WS = window.WebSocket;
  window.WebSocket = class extends WS {
    constructor(...a) {
      super(...a);
      const rec = { url: String(a[0]).slice(0, 80), created: now(), count: 0, bytes: 0, first: [] };
      M.ws.push(rec);
      this.addEventListener('open', () => { rec.open = now(); });
      this.addEventListener('close', () => { rec.close = now(); });
      this.addEventListener('message', (e) => {
        const d = e.data; const n = d == null ? 0 : (d.byteLength ?? d.size ?? d.length ?? 0);
        rec.count++; rec.bytes += n; if (rec.first.length < 12) rec.first.push([now(), n]);
      });
    }
  };
  try { new PerformanceObserver((l) => { for (const e of l.getEntries()) if (M.long.length < 600) M.long.push([Math.round(e.startTime), Math.round(e.duration)]); }).observe({ type: 'longtask', buffered: true }); } catch {}
  try {
    const GL = WebGL2RenderingContext.prototype;
    M.gl = { link: 0, firstLink: null, lastLink: null, waits: [], waitTotal: 0, programs: [] };
    const src = new WeakMap(), progs = new WeakMap();
    const ss = GL.shaderSource; GL.shaderSource = function (sh, text) { src.set(sh, text); return ss.call(this, sh, text); };
    const as = GL.attachShader; GL.attachShader = function (p, sh) { let a = progs.get(p); if (!a) progs.set(p, a = { shaders: [] }); a.shaders.push(src.get(sh) || ''); return as.call(this, p, sh); };
    const maxIdx = (t, name) => { let m = -1; const re = new RegExp(name + '\[\s*(\d+)\s*\]', 'g'); let x; while ((x = re.exec(t))) m = Math.max(m, +x[1]); return m + 1; };
    const lp = GL.linkProgram;
    GL.linkProgram = function (p) {
      M.gl.link++; if (M.gl.firstLink == null) M.gl.firstLink = now(); M.gl.lastLink = now();
      const a = progs.get(p);
      if (a && M.gl.programs.length < 200) {
        const fs = a.shaders[1] || '', vs = a.shaders[0] || '';
        const def = (n) => (fs.match(new RegExp('#define ' + n + ' (\S+)')) || [])[1];
        a.rec = { at: now(), type: def('SHADER_TYPE'), name: def('SHADER_NAME'), vsLen: vs.length, fsLen: fs.length,
          dir: maxIdx(fs, 'directionalLights'), point: maxIdx(fs, 'pointLights'), spot: maxIdx(fs, 'spotLights'), hemi: maxIdx(fs, 'hemisphereLights'),
          dirShadow: maxIdx(fs, 'directionalShadowMap'), pointShadow: maxIdx(fs, 'pointShadowMap'), spotShadow: maxIdx(fs, 'spotShadowMap'),
          shadowType: (fs.match(/#define (SHADOWMAP_TYPE_\w+)/) || [])[1], skinning: /#define USE_SKINNING/.test(vs), map: /#define USE_MAP\b/.test(fs), envmap: /#define USE_ENVMAP\b/.test(fs), wait: null };
        M.gl.programs.push(a.rec);
      }
      return lp.call(this, p);
    };
    const gil = GL.getProgramInfoLog;
    GL.getProgramInfoLog = function (p) { const t = performance.now(); const r = gil.call(this, p); const dt = performance.now() - t; M.gl.waitTotal += dt; const a = progs.get(p); if (a && a.rec && a.rec.wait == null) a.rec.wait = Math.round(dt); if (dt > 5 && M.gl.waits.length < 400) M.gl.waits.push([Math.round(t), Math.round(dt)]); return r; };
  } catch {}
  let last = 0;
  const raf = (t) => {
    M.frames++;
    if (M.firstFrames.length < 5) M.firstFrames.push(Math.round(t));
    if (last && t - last > 100 && M.gaps.length < 600) M.gaps.push([Math.round(last), Math.round(t - last)]);
    last = t; requestAnimationFrame(raf);
  };
  requestAnimationFrame(raf);
  let veilUp = false;
  const poll = () => {
    const d = document; if (!d.body) return;
    const canvas = d.querySelector('canvas');
    if (canvas) once('canvas');
    if (canvas && !d.getElementById('loading')) once('loadingTextGone');
    const veil = [...d.body.children].some(el => el.textContent === 'Setting up your restaurant…' && el.style.opacity !== '0');
    if (veil && !veilUp) { veilUp = true; M.veils.push([now(), null]); }
    else if (!veil && veilUp) { veilUp = false; M.veils[M.veils.length - 1][1] = now(); }
    const pw = d.querySelector('input[type=password]');
    if (pw && pw.offsetParent !== null && pw.getBoundingClientRect().width > 0) once('loginFormVisible');
  };
  setInterval(poll, 16);
})();`;

export const COLLECT = `JSON.stringify((() => {
  const nav = performance.getEntriesByType('navigation')[0];
  const res = performance.getEntriesByType('resource').map(r => [r.name.replace(location.origin, ''), Math.round(r.startTime), Math.round(r.responseEnd), r.transferSize, r.decodedBodySize, r.initiatorType]);
  return {
    at: Math.round(performance.now()), href: location.href, inner: [innerWidth, innerHeight], dpr: devicePixelRatio,
    visibility: document.visibilityState, mobileClass: document.body.classList.contains('cb-mobile'),
    nav: nav ? { ttfb: Math.round(nav.responseStart), htmlDone: Math.round(nav.responseEnd), dcl: Math.round(nav.domContentLoadedEventEnd), load: Math.round(nav.loadEventEnd), xfer: nav.transferSize } : null,
    paint: performance.getEntriesByType('paint').map(p => [p.name, Math.round(p.startTime)]),
    gpu: (() => { try { const g = document.createElement('canvas').getContext('webgl2'); const e = g.getExtension('WEBGL_debug_renderer_info'); return { renderer: e ? g.getParameter(e.UNMASKED_RENDERER_WEBGL) : null, parallel: !!g.getExtension('KHR_parallel_shader_compile') }; } catch (e) { return String(e); } })(),
    m: window.__cbm, res,
  };
})())`;

export async function launch(profileDir, { port = 9333, extra = [], keep = false } = {}) {
  if (!keep) rmSync(profileDir, { recursive: true, force: true });
  mkdirSync(profileDir, { recursive: true });
  // Two tries: a reopen right after a close sometimes finds the profile
  // still held by the Edge that is shutting down, and then never answers.
  let proc = null, target = null;
  for (let attempt = 0; attempt < 2 && !target; attempt++) {
    if (proc) { try { proc.kill(); } catch { /* gone */ } await sleep(3000); }
    proc = spawn(EDGE, [
      `--remote-debugging-port=${port}`, `--user-data-dir=${profileDir}`,
      "--no-first-run", "--no-default-browser-check", "--disable-sync",
      "--disable-background-timer-throttling", "--disable-backgrounding-occluded-windows",
      "--disable-renderer-backgrounding", "--disable-features=CalculateNativeWinOcclusion,msImplicitSignin,msEdgeWelcomePage",
      "--start-maximized", "--new-window", ...extra, "about:blank",
    ], { stdio: "ignore", detached: false });
    for (let i = 0; i < 100 && !target; i++) {
      await sleep(200);
      try {
        const list = await (await fetch(`http://127.0.0.1:${port}/json/list`)).json();
        target = list.find((t) => t.type === "page");
      } catch { /* not up yet */ }
    }
  }
  if (!target) throw new Error("Edge did not start");
  const cdp = await connect(target.webSocketDebuggerUrl);
  await cdp.send("Page.enable");
  await cdp.send("Runtime.enable");
  await cdp.send("Network.enable");
  await cdp.send("Page.addScriptToEvaluateOnNewDocument", { source: HOOK });
  const close = async () => {
    // Edge sometimes drops the socket without answering "close"; the answer
    // then never comes and node stops the script with exit code 13.
    try { await Promise.race([cdp.send("Browser.close"), sleep(3000)]); } catch { /* already gone */ }
    await sleep(1500);
    try { proc.kill(); } catch { /* gone */ }
    await sleep(500);
    if (!keep) removeProfile(profileDir);
  };
  return { cdp, close, proc };
}

// Delete a throwaway Edge profile. An Edge that is still shutting down holds
// its files for a while (half a minute on a busy PC), so a profile that cannot
// go now is tried again when the script ends. It must never stop a run (it
// did, 3 Dec 2026: EPERM in the middle of ways-in.mjs).
const lockedProfiles = new Set();
export function removeProfile(profileDir) {
  try { rmSync(profileDir, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }); lockedProfiles.delete(profileDir); return true; }
  catch { lockedProfiles.add(profileDir); return false; }
}
process.on("exit", () => {
  for (const dir of lockedProfiles) {
    try { rmSync(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 300 }); }
    catch { console.log("could not delete", dir, "(still in use): delete it by hand"); }
  }
});

export function sleep(ms) { return new Promise((r) => setTimeout(r, ms)); }

function connect(url) {
  return new Promise((resolve, reject) => {
    const ws = new WebSocket(url);
    let id = 0; const pending = new Map(); const listeners = [];
    ws.onopen = () => resolve({
      send(method, params = {}) {
        const myId = ++id;
        ws.send(JSON.stringify({ id: myId, method, params }));
        return new Promise((res, rej) => pending.set(myId, { res, rej, method }));
      },
      on(fn) { listeners.push(fn); },
      async eval(expression, awaitPromise = true) {
        const r = await this.send("Runtime.evaluate", { expression, awaitPromise, returnByValue: true });
        if (r.exceptionDetails) throw new Error("eval failed: " + JSON.stringify(r.exceptionDetails).slice(0, 400));
        return r.result.value;
      },
    });
    ws.onerror = (e) => reject(new Error("cdp socket error " + (e.message ?? "")));
    ws.onmessage = (ev) => {
      const msg = JSON.parse(ev.data);
      if (msg.id && pending.has(msg.id)) {
        const p = pending.get(msg.id); pending.delete(msg.id);
        if (msg.error) p.rej(new Error(p.method + ": " + msg.error.message)); else p.res(msg.result);
      } else if (msg.method) for (const fn of listeners) fn(msg);
    };
  });
}
