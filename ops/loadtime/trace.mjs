// One load with the browser's own trace on: shows what the page's main
// thread and the graphics process were busy with, slice by slice. For a
// stall that the CPU profiler only reports as "(program)".
// usage: node trace.mjs <label> <url> <waitSec> [minMs]
import { writeFileSync, mkdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { launch, sleep, COLLECT } from "./cdp.mjs";
const here = dirname(fileURLToPath(import.meta.url));
const [label, url, waitArg, minArg] = process.argv.slice(2);
const minMs = Number(minArg ?? 300);
mkdirSync(join(here, "out"), { recursive: true });
const { cdp, close } = await launch(join(here, "edge-profile-" + label));
try {
  const events = [];
  let done;
  const finished = new Promise((r) => { done = r; });
  cdp.on((msg) => {
    if (msg.method === "Tracing.dataCollected") events.push(...msg.params.value);
    if (msg.method === "Tracing.tracingComplete") done();
  });
  await cdp.send("Tracing.start", { transferMode: "ReportEvents", traceConfig: { includedCategories: ["toplevel", "blink", "cc", "gpu", "viz", "v8", "devtools.timeline", "loading"] } });
  await cdp.send("Page.navigate", { url });
  await sleep(Number(waitArg) * 1000);
  writeFileSync(join(here, "out", label + ".json"), await cdp.eval(COLLECT));
  await cdp.send("Tracing.end");
  await finished;
  // thread names
  const names = new Map();
  for (const e of events) if (e.ph === "M" && e.name === "thread_name") names.set(e.pid + ":" + e.tid, e.args.name);
  const procs = new Map();
  for (const e of events) if (e.ph === "M" && e.name === "process_name") procs.set(e.pid, e.args.name);
  const nav = events.find((e) => e.name === "navigationStart" && e.args?.data?.documentLoaderURL?.startsWith("http"));
  let t0 = nav ? nav.ts : Infinity;
  if (!nav) for (const e of events) if (e.ts && e.ts < t0) t0 = e.ts;
  const long = events.filter((e) => e.ph === "X" && e.dur >= minMs * 1000)
    .map((e) => ({ at: Math.round((e.ts - t0) / 1000), ms: Math.round(e.dur / 1000), proc: (procs.get(e.pid) ?? "?") + "#" + e.pid, thread: names.get(e.pid + ":" + e.tid) ?? e.tid, name: e.name, cat: e.cat }))
    .sort((a, b) => a.at - b.at);
  const lines = long.map((l) => `${String(l.at).padStart(7)} +${String(l.ms).padStart(6)} ms  ${l.proc} / ${l.thread}  ${l.name}  [${l.cat}]`);
  writeFileSync(join(here, "out", label + ".trace.txt"), lines.join("\n") + "\n");
  console.log(lines.join("\n"));
  console.log("events", events.length);
} finally { await close(); }
console.log("done", label);
