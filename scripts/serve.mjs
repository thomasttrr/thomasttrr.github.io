// Local preview server for the site and the browser tests.
//
//   npm run serve                 -> http://127.0.0.1:4173
//   node scripts/serve.mjs --port 8080
//
// No dependencies. It serves the repo folder the way GitHub Pages does:
// files only, no directory listings, and nothing whose path starts with a
// dot (.git, .github), because Pages does not publish those either.

import { createServer } from "node:http";
import { readFile, stat } from "node:fs/promises";
import { extname, resolve, sep } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

export const ROOT = resolve(fileURLToPath(new URL("..", import.meta.url)));

const TYPES = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".mjs": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".svg": "image/svg+xml",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".png": "image/png",
  ".webp": "image/webp",
  ".ico": "image/x-icon",
  ".pdf": "application/pdf",
  ".woff2": "font/woff2",
  ".json": "application/json; charset=utf-8",
  ".txt": "text/plain; charset=utf-8",
  ".md": "text/plain; charset=utf-8",
};

function send(res, status, body, headers = {}) {
  res.writeHead(status, { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "no-store", ...headers });
  res.end(body);
}

// Maps a request path to a file inside root, or returns "" when the path
// must not be served (outside root, or a dot-folder such as .git).
export function resolveRequestPath(root, rawPath) {
  let pathname;
  try {
    pathname = decodeURIComponent(rawPath);
  } catch {
    return "";
  }
  if (pathname.includes("\0")) return "";
  if (pathname.endsWith("/")) pathname += "index.html";
  if (pathname.split(/[\\/]/).some((part) => part.startsWith("."))) return "";
  const file = resolve(root, `.${pathname}`);
  return file === root || file.startsWith(root + sep) ? file : "";
}

export function createStaticServer(root = ROOT) {
  return createServer(async (req, res) => {
    if (req.method !== "GET" && req.method !== "HEAD") {
      send(res, 405, "Method not allowed", { Allow: "GET, HEAD" });
      return;
    }
    const url = new URL(req.url || "/", "http://localhost");
    const file = resolveRequestPath(root, url.pathname);
    if (!file) {
      send(res, 403, "Forbidden");
      return;
    }
    try {
      const info = await stat(file);
      if (!info.isFile()) throw new Error("not a file");
      const body = await readFile(file);
      res.writeHead(200, {
        "Content-Type": TYPES[extname(file).toLowerCase()] || "application/octet-stream",
        "Content-Length": body.length,
        "Cache-Control": "no-store",
      });
      res.end(req.method === "HEAD" ? undefined : body);
    } catch {
      send(res, 404, "Not found");
    }
  });
}

function parseArgs(argv) {
  const options = { port: Number(process.env.PORT) || 4173, host: "127.0.0.1" };
  for (let i = 0; i < argv.length; i += 1) {
    if (argv[i] === "--port") options.port = Number(argv[(i += 1)]);
    else if (argv[i] === "--host") options.host = argv[(i += 1)];
  }
  return options;
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  const { port, host } = parseArgs(process.argv.slice(2));
  createStaticServer().listen(port, host, () => {
    console.log(`Serving ${ROOT} at http://${host}:${port}/`);
  });
}
