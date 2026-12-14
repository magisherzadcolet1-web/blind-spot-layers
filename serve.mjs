// Minimal static server, no dependencies. Usage: node serve.mjs [port]. Binds to 127.0.0.1 only.
import http from "node:http";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), "site");
const port = Number(process.argv[2] || 4330);
const types = { ".html": "text/html; charset=utf-8", ".js": "text/javascript; charset=utf-8", ".css": "text/css; charset=utf-8", ".json": "application/json", ".png": "image/png", ".svg": "image/svg+xml" };

const here = path.dirname(fileURLToPath(import.meta.url));
const saveDir = path.join(here, "validacion", "datos"); // exportar.html saves case grids here
http.createServer((req, res) => {
  // POST /save?name=file: stores a case grid exported by site/exportar.html into validacion/datos (local use only)
  if (req.method === "POST" && req.url.startsWith("/save")) {
    const q = new URL(req.url, "http://x").searchParams;
    const name = path.basename(q.get("name") || "dato.bin");

    fs.mkdirSync(saveDir, { recursive: true });
    const chunks = []; req.on("data", (c) => chunks.push(c));
    req.on("end", () => { fs.writeFileSync(path.join(saveDir, name), Buffer.concat(chunks)); res.writeHead(200).end("ok"); });
    return;
  }
  let p = decodeURIComponent(new URL(req.url, "http://x").pathname);
  if (p === "/") p = "/index.html";
  const file = path.normalize(path.join(root, p));
  if (!file.startsWith(root) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) return res.writeHead(404).end("No encontrado");
  res.writeHead(200, { "Content-Type": types[path.extname(file)] || "application/octet-stream", "Cache-Control": "no-cache" });
  fs.createReadStream(file).pipe(res);
}).listen(port, "127.0.0.1", () => console.log(`Simulador en http://127.0.0.1:${port}`));
