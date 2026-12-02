// Static file server for the scratch builds (measurement only).
import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import { join, extname, normalize } from "node:path";
const [dir, port] = process.argv.slice(2);
const types = { ".html": "text/html", ".js": "text/javascript", ".png": "image/png", ".jpg": "image/jpeg", ".glb": "model/gltf-binary", ".mp3": "audio/mpeg", ".json": "application/json", ".map": "application/json", ".ico": "image/x-icon", ".css": "text/css", ".wasm": "application/wasm" };
createServer(async (req, res) => {
  let p = decodeURIComponent(new URL(req.url, "http://x").pathname);
  if (p.endsWith("/")) p += "index.html";
  const file = join(dir, normalize(p).replace(/^([\/]|\.\.)+/, ""));
  if (!file.startsWith(dir)) { res.writeHead(403).end(); return; }
  try {
    const body = await readFile(file);
    res.writeHead(200, { "content-type": types[extname(file)] ?? "application/octet-stream", "cache-control": "max-age=600" }).end(body);
  } catch { res.writeHead(404).end("not found"); }
}).listen(Number(port), "127.0.0.1", () => console.log("serving", dir, "on", port));
