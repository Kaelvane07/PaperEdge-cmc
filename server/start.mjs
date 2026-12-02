import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import { extname, resolve, sep } from "node:path";
import { createApp } from "./app.mjs";
import { launchBlockers, loadConfig } from "./config.mjs";
import { SHARE_PATH, shareHtml } from "./sharepage.mjs";
import { BLOCKED_HTML, countryOf } from "./geo.mjs";

const root = resolve(import.meta.dirname, "..");
const config = loadConfig(root, { isPublic: true });
const blockers = launchBlockers(config);
if (blockers.length) {
  console.error(
    `Not safe to launch yet:\n${blockers.map((b) => `  - ${b}`).join("\n")}\nEvery setting is described in .env.example. For local use: npm run dev`,
  );
  process.exit(1);
}

const dist = resolve(root, "dist");
const app = createApp(config);
const port = Number(process.env.PORT ?? 5180);
const bind = process.env.HOST ?? "127.0.0.1";
const allowedHost = new URL(config.origin).host;
const TYPES = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".woff2": "font/woff2",
  ".txt": "text/plain; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".webmanifest": "application/manifest+json",
};

const images = ["'self'", "data:", "blob:", "https://s2.coinmarketcap.com", "https://hatscripts.github.io"];
if (config.sources.has("logos"))
  images.push("https://s3-symbol-logo.tradingview.com", "https://financialmodelingprep.com");
const HEADERS = {
  "Content-Security-Policy": [
    "default-src 'none'",
    "script-src 'self'",
    "style-src 'self' 'unsafe-inline'",
    "font-src 'self' data:",
    `img-src ${images.join(" ")}`,
    "connect-src 'self' data:",
    "manifest-src 'self'",
    "base-uri 'self'",
    "form-action 'self'",
    "frame-ancestors 'none'",
    "object-src 'none'",
  ].join("; "),
  "Strict-Transport-Security": "max-age=31536000",
  "X-Content-Type-Options": "nosniff",
  "X-Frame-Options": "DENY",
  "Referrer-Policy": "no-referrer",
  "Permissions-Policy": "camera=(), microphone=(), geolocation=(), payment=(), usb=()",
  "Cross-Origin-Opener-Policy": "same-origin",
};

async function serveStatic(req, res) {
  if (req.method !== "GET" && req.method !== "HEAD") return res.writeHead(405).end();
  try {
    const path = decodeURIComponent(req.url.split("?")[0]);
    const file = resolve(dist, `.${path === "/" ? "/index.html" : path}`);
    if (!file.startsWith(dist + sep)) throw new Error("outside dist");
    const body = await readFile(file);
    res.writeHead(200, {
      "Content-Type": TYPES[extname(file)] ?? "application/octet-stream",
      "Cache-Control": file.startsWith(resolve(dist, "assets") + sep)
        ? "public, max-age=31536000, immutable"
        : "no-cache",
    });
    res.end(req.method === "HEAD" ? undefined : body);
  } catch {
    res.writeHead(404).end("Not found");
  }
}

async function serveShare(req, res, id) {
  try {
    const preview = app.sharePreview(id);
    const html = shareHtml(await readFile(resolve(dist, "index.html"), "utf8"), { id, preview, origin: config.origin });
    res.writeHead(preview ? 200 : 404, { "Content-Type": TYPES[".html"], "Cache-Control": "no-cache" });
    res.end(req.method === "HEAD" ? undefined : html);
  } catch {
    res.writeHead(500).end();
  }
}

const server = createServer({ requestTimeout: 15_000, headersTimeout: 10_000, maxHeaderSize: 16_384 }, (req, res) => {
  for (const [name, value] of Object.entries(HEADERS)) res.setHeader(name, value);
  if (req.headers.host !== allowedHost && req.url !== "/api/health") return res.writeHead(421).end();
  const country = countryOf(req, config.trustProxy);
  if (country && config.blockedCountries.has(country) && !req.url.startsWith("/api/")) {
    res.writeHead(451, { "Content-Type": TYPES[".html"], "Cache-Control": "no-store" });
    return res.end(BLOCKED_HTML);
  }
  const share = SHARE_PATH.exec(req.url.split("?")[0]);
  if (share && (req.method === "GET" || req.method === "HEAD")) return void serveShare(req, res, share[1]);
  app.handle(req, res, () => void serveStatic(req, res));
});
server.listen(port, bind, () => {
  app.start();
  console.log(`PaperEdge listening on ${bind}:${port} for ${config.origin}`);
});

function shutdown() {
  server.close(() => {
    app.stop();
    process.exit(0);
  });
  setTimeout(() => process.exit(0), 5000).unref();
}
process.on("SIGTERM", shutdown);
process.on("SIGINT", shutdown);
