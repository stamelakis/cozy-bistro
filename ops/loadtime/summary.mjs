// Print a short summary of one or more out/*.json files.
import { readFileSync } from "node:fs";
for (const f of process.argv.slice(2)) {
  const d = JSON.parse(readFileSync(f, "utf8"));
  const m = d.m;
  console.log("\n=== " + f.split(/[\\/]/).pop() + "  " + d.href + "  window " + d.inner.join("x") + " dpr " + d.dpr + " vis " + d.visibility + " mobile " + d.mobileClass + " collected at " + d.at);
  console.log("nav", JSON.stringify(d.nav), "paint", JSON.stringify(d.paint));
  console.log("marks", JSON.stringify(m.marks), "veils", JSON.stringify(m.veils), "firstFrames", JSON.stringify(m.firstFrames), "frames", m.frames);
  for (const w of m.ws) console.log("ws", JSON.stringify(w));
  const groups = {};
  for (const [name, start, end, xfer, decoded] of d.res) {
    const clean = name.split("?")[0];
    const ext = (clean.match(/\.([a-z0-9]+)$/i) || [, "other"])[1].toLowerCase();
    const g = (groups[ext] ||= { n: 0, xfer: 0, decoded: 0, firstStart: Infinity, lastEnd: 0, cached: 0 });
    g.n++; g.xfer += xfer; g.decoded += decoded; g.firstStart = Math.min(g.firstStart, start); g.lastEnd = Math.max(g.lastEnd, end);
    if (xfer === 0 && decoded > 0) g.cached++;
  }
  for (const [ext, g] of Object.entries(groups)) console.log(`res .${ext}: ${g.n} files, sent ${(g.xfer / 1e6).toFixed(2)} MB, unpacked ${(g.decoded / 1e6).toFixed(2)} MB, from cache ${g.cached}, first start ${g.firstStart} ms, last end ${g.lastEnd} ms`);
  const big = d.res.filter((r) => r[2] - r[1] > 400).sort((a, b) => (b[2] - b[1]) - (a[2] - a[1])).slice(0, 8);
  for (const r of big) console.log("slow res", r[0].slice(-60), r[1], "->", r[2], "sent", r[3]);
  if (m.gl) { const w = [...m.gl.waits].sort((a, b) => b[1] - a[1]); console.log("gpu", JSON.stringify(d.gpu), "shader programs built:", m.gl.link, "first", m.gl.firstLink, "last", m.gl.lastLink, "time waiting for them:", Math.round(m.gl.waitTotal), "ms; waits >5ms:", w.length, "slowest:", JSON.stringify(w.slice(0, 8)), "built after 30s:", m.gl.waits.filter((x) => x[0] > 30000).length); }
  const longTotal = m.long.reduce((s, x) => s + x[1], 0);
  console.log("long tasks:", m.long.length, "total", longTotal, "ms; biggest:", JSON.stringify([...m.long].sort((a, b) => b[1] - a[1]).slice(0, 10)));
  console.log("frame gaps >100ms:", m.gaps.length, JSON.stringify([...m.gaps].sort((a, b) => b[1] - a[1]).slice(0, 12)));
  if (process.env.LOGS) for (const l of m.log) console.log("log", JSON.stringify(l));
}
