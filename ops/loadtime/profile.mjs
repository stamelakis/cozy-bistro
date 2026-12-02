// One load with the CPU profiler on. usage: node profile.mjs <label> <url> <waitSec> [keep] [clearcache]
import { writeFileSync, mkdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { launch, sleep, COLLECT } from "./cdp.mjs";
const here = dirname(fileURLToPath(import.meta.url));
const [label, url, waitArg, ...flags] = process.argv.slice(2);
const profileName = (flags.find((f) => f.startsWith("profile=")) ?? "profile=" + label).slice(8);
mkdirSync(join(here, "out"), { recursive: true });
const { cdp, close } = await launch(join(here, "edge-profile-" + profileName), { keep: flags.includes("keep") });
try {
  if (flags.includes("clearcache")) await cdp.send("Network.clearBrowserCache");
  await cdp.send("Profiler.enable");
  await cdp.send("Profiler.setSamplingInterval", { interval: 500 });
  await cdp.send("Profiler.start");
  await cdp.send("Page.navigate", { url });
  await sleep(Number(waitArg) * 1000);
  const { profile } = await cdp.send("Profiler.stop");
  writeFileSync(join(here, "out", label + ".json"), await cdp.eval(COLLECT));
  // self time per node
  const byId = new Map(profile.nodes.map((n) => [n.id, n]));
  const self = new Map();
  for (let i = 0; i < profile.samples.length; i++) self.set(profile.samples[i], (self.get(profile.samples[i]) ?? 0) + (profile.timeDeltas[i] ?? 0));
  const parent = new Map();
  for (const n of profile.nodes) for (const c of n.children ?? []) parent.set(c, n.id);
  const key = (n) => `${n.callFrame.functionName || "(anon)"} ${n.callFrame.url.split("/").pop()}:${n.callFrame.lineNumber + 1}:${n.callFrame.columnNumber + 1}`;
  const selfBy = new Map(), inclBy = new Map();
  for (const [id, t] of self) {
    const n = byId.get(id);
    selfBy.set(key(n), (selfBy.get(key(n)) ?? 0) + t);
    const seen = new Set();
    for (let cur = id; cur != null; cur = parent.get(cur)) {
      const k = key(byId.get(cur));
      if (seen.has(k)) continue; seen.add(k);
      inclBy.set(k, (inclBy.get(k) ?? 0) + t);
    }
  }
  const top = (m, n) => [...m].sort((a, b) => b[1] - a[1]).slice(0, n).map(([k, t]) => `${(t / 1000).toFixed(0).padStart(7)} ms  ${k}`).join("\n");
  writeFileSync(join(here, "out", label + ".profile.txt"), "SELF\n" + top(selfBy, 45) + "\n\nINCLUSIVE\n" + top(inclBy, 90) + "\n");
} finally { await close(); }
console.log("done", label);
