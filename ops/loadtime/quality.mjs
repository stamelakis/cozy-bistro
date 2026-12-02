// Visitor on the LOCAL copy with a chosen graphics quality: first visit (nothing cached), then reload.
import { writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { launch, sleep, COLLECT } from "./cdp.mjs";
const here = dirname(fileURLToPath(import.meta.url));
const [quality, url] = process.argv.slice(2);
const b = await launch(join(here, "edge-profile-q-" + quality));
try {
  await b.cdp.send("Page.addScriptToEvaluateOnNewDocument", { source: `if (location.protocol !== 'about:') localStorage.setItem('cozy-bistro.graphics-quality', ${JSON.stringify(quality)});` });
  for (const run of ["cold", "warm"]) {
    if (run === "cold") await b.cdp.send("Page.navigate", { url }); else await b.cdp.send("Page.reload", {});
    for (let i = 0; i < 240; i++) { await sleep(500); try { if (await b.cdp.eval("!!(window.__cbm && window.__cbm.marks.loginFormVisible)")) break; } catch {} }
    await sleep(12000);
    writeFileSync(join(here, "out", `q-${quality}-${run}.json`), await b.cdp.eval(COLLECT));
  }
} finally { await b.close(); }
console.log("done", quality);
process.exit(0);
