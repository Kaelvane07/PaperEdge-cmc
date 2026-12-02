import { readFile } from "node:fs/promises";
import { resolve } from "node:path";
import { createApp } from "./app.mjs";
import { loadConfig } from "./config.mjs";
import { SHARE_PATH, shareHtml } from "./sharepage.mjs";

export function journalApi() {
  const mount = (server, root, { dev }) => {
    const app = createApp(loadConfig(root));
    server.middlewares.use(app.handle);

    server.middlewares.use(async (req, res, next) => {
      const share = SHARE_PATH.exec(req.url.split("?")[0]);
      if (!share || req.method !== "GET") return next();
      try {
        const file = resolve(root, dev ? "index.html" : "dist/index.html");
        let html = await readFile(file, "utf8");
        if (dev) html = await server.transformIndexHtml(req.url, html);
        const preview = app.sharePreview(share[1]);
        res.writeHead(preview ? 200 : 404, { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-cache" });
        res.end(shareHtml(html, { id: share[1], preview, origin: `http://${req.headers.host}` }));
      } catch (err) {
        next(err);
      }
    });
    app.start();
    server.httpServer?.on("close", app.stop);
  };
  return {
    name: "paperedge-api",
    configureServer: (server) => mount(server, server.config.root, { dev: true }),
    configurePreviewServer: (server) => mount(server, server.config.root, { dev: false }),
  };
}
