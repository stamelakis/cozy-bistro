// Visitor run (not logged in): cold load, then warm reload. Read-only.
// usage: node visitor.mjs <label> <url> [waitSec]
import { writeFileSync, mkdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { launch, sleep, COLLECT } from "./cdp.mjs";

const here = dirname(fileURLToPath(import.meta.url));
const [label, url, waitArg] = process.argv.slice(2);
const waitMs = Number(waitArg ?? 25) * 1000;
mkdirSync(join(here, "out"), { recursive: true });

const { cdp, close } = await launch(join(here, "edge-profile-" + label));
try {
  await cdp.send("Page.navigate", { url });
  await sleep(waitMs);
  writeFileSync(join(here, "out", label + "-cold.json"), await cdp.eval(COLLECT));
  await cdp.send("Page.reload", {});
  await sleep(waitMs);
  writeFileSync(join(here, "out", label + "-warm.json"), await cdp.eval(COLLECT));
} finally {
  await close();
}
console.log("done", label);
