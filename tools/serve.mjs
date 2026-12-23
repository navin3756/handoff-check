// Serves both sites for local checks, with the headers vercel.json sets and the scripted guide.
import http from "node:http";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import guide from "../shared/scripted-guide.mjs";

const root = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const TYPES = { ".html": "text/html; charset=utf-8", ".js": "text/javascript; charset=utf-8", ".mjs": "text/javascript; charset=utf-8", ".json": "application/json; charset=utf-8", ".css": "text/css; charset=utf-8", ".svg": "image/svg+xml", ".woff2": "font/woff2", ".txt": "text/plain; charset=utf-8" };
const serve = async (folder, host, port) => {
  const base = path.join(root, folder);
  const { headers } = JSON.parse(await readFile(path.join(base, "vercel.json"), "utf8"));
  http.createServer(async (request, response) => {
    const url = new URL(request.url, "http://localhost");
    if (url.pathname === "/api/v1/chat/completions") return guide(request, response);
    const file = path.normalize(path.join(base, decodeURIComponent(url.pathname), url.pathname.endsWith("/") ? "index.html" : ""));
    try {
      if (!file.startsWith(base + path.sep)) throw new Error("outside");
      const data = await readFile(file);
      for (const rule of headers) if (new RegExp(`^${rule.source}$`).test(url.pathname)) for (const { key, value } of rule.headers) response.setHeader(key, value);
      response.setHeader("Content-Type", TYPES[path.extname(file)] || "application/octet-stream");
      response.setHeader("Cache-Control", "no-store");
      response.end(data);
    } catch { response.statusCode = 404; response.end("Not found"); }
  }).listen(port, host);
};
await serve("check", "127.0.0.1", 8080);
await serve("partner", "localhost", 8081);
console.log("http://127.0.0.1:8080/ and http://localhost:8081/");
