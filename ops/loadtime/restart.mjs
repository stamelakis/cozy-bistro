// Visitor: first visit, then CLOSE Edge and open it again (same profile), twice.
import { writeFileSync, rmSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { launch, sleep, COLLECT } from "./cdp.mjs";
const here = dirname(fileURLToPath(import.meta.url));
const [label, url] = process.argv.slice(2);
const dir = join(here, "edge-profile-" + label);
rmSync(dir, { recursive: true, force: true });
async function open() {
  for (let i = 0; i < 3; i++) {
    try { return await launch(dir, { keep: true }); } catch (e) { console.log("launch retry:", e.message); await sleep(5000); }
  }
  throw new Error("Edge did not start after 3 tries");
}
let b = await open();
try { await b.cdp.send("Page.navigate", { url }); await sleep(70000); writeFileSync(join(here, "out", label + "-first.json"), await b.cdp.eval(COLLECT)); } finally { await b.close(); }
for (const n of [1, 2]) {
  await sleep(8000);
  b = await open();
  try { await b.cdp.send("Page.navigate", { url }); await sleep(35000); writeFileSync(join(here, "out", label + "-after-restart" + n + ".json"), await b.cdp.eval(COLLECT)); } finally { await b.close(); }
}
await sleep(3000);
rmSync(dir, { recursive: true, force: true });
console.log("done", label);
