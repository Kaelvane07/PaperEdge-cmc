import { MIN, Oops, makeCache } from "./util.mjs";
import { clientIp, createLimiter } from "./limits.mjs";
import { countryOf } from "./geo.mjs";
import { createPeople } from "./people.mjs";
import { openDb } from "./db.mjs";
import { createMarket } from "./market/index.mjs";
import { createPaper } from "./paper/index.mjs";
import { createHoldings } from "./holdings.mjs";
import { createBots } from "./lab/bots.mjs";
import { createSocial } from "./social.mjs";
import { createAuth } from "./auth.mjs";
import { createAi } from "./lab/ai.mjs";
import { createOpenAi } from "./lab/openai.mjs";
import { createLab } from "./lab/service.mjs";
import { createShares } from "./shares.mjs";

import { accountRoutes } from "./routes/account.mjs";
import { marketRoutes } from "./routes/market.mjs";
import { tradingRoutes } from "./routes/trading.mjs";
import { communityRoutes } from "./routes/community.mjs";
import { labRoutes } from "./routes/lab.mjs";
import { createWatcher } from "./lab/watch.mjs";
import { createTelegram } from "./telegram.mjs";
import { createEmailAlerts } from "./emailAlerts.mjs";
import { createOAuth } from "./oauth.mjs";
import { shareRoutes } from "./routes/shares.mjs";
import { createEdge } from "./edge.mjs";
import { createDemo } from "./demo.mjs";

const TICK = 3000;
const CONSENT_FREE = new Set([
  "/api/account/consent",
  "/api/account/export",
  "/api/account/delete",
  "/api/account/logout-all",
  "/api/notices",
]);

async function readBody(req, max = 16_384) {
  if (!String(req.headers["content-type"]).startsWith("application/json")) throw new Oops("Send JSON", 415);
  const chunks = [];
  let size = 0;
  if (Number(req.headers["content-length"]) > max) throw new Oops("Request too large", 413);
  for await (const chunk of req) {
    size += chunk.length;
    if (size > max) throw new Oops("Request too large", 413);
    chunks.push(chunk);
  }
  try {
    const body = JSON.parse(Buffer.concat(chunks).toString() || "{}");
    if (body && typeof body === "object" && !Array.isArray(body)) return body;
  } catch {}
  throw new Oops("Invalid JSON");
}

export function createApp(config) {
  const { file, key, isPublic = false, social: socialOn = true, trustProxy = false, origin } = config;
  const db = openDb(file);
  const limit = createLimiter();
  const market = createMarket({ db, key, archive: config.archive, stream: config.stream });
  const people = createPeople({ db, limit });
  const lab = createLab({
    db,
    market,
    ai: config.openaiKey
      ? createOpenAi({ apiKey: config.openaiKey, ...(config.openaiModel && { model: config.openaiModel }) })
      : createAi({ apiKey: config.aiKey, model: config.aiModel }),
    monthlyCredit: config.aiCredit,
    dailyGlobal: config.aiGlobalUsd,
    portfolios: (uid) => paper.accounts.list(uid),
  });
  const paper = createPaper({ db, market });
  const holdings = createHoldings({ db, market });
  const bots = createBots({ db, market, paper });
  const telegram = createTelegram({
    db,
    token: config.telegramToken,
    ...(config.telegramApi && { api: config.telegramApi }),
  });
  const emailAlerts = createEmailAlerts({
    db,
    apiKey: config.resendKey,
    from: config.mailFrom,
    origin: origin ?? "http://localhost:5180",
  });

  const notify = async (uid, alert) => {
    await telegram.send(uid, alert);
    await emailAlerts.send(uid, alert);
  };
  const watcher = createWatcher({ db, market, notify });
  const social = createSocial({ db, market, limits: config.postLimits, thesisCountries: config.thesisCountries });
  const auth = createAuth(db, { limit, secure: isPublic });
  const oauth = createOAuth({
    db,
    auth,
    supabaseUrl: config.supabaseUrl,
    publishableKey: config.supabaseKey,
    origin: isPublic ? origin : null,
    secure: isPublic,
  });

  const passwordSignup = config.passwordSignup ?? !oauth.enabled;
  const shares = createShares({ db, paper, lab, market, limits: config.shareLimits });

  const routes = [];
  const route = (method, path, handler, { login = false, community = false, maxBody } = {}) =>
    routes.push({
      method,
      pattern: new RegExp(`^/api/${path.replace(/:\w+/g, "([A-Za-z0-9_-]{1,64})")}$`),
      handler,
      login,
      community,
      maxBody,
    });
  const member = { login: true };
  const open = { community: true };
  const communityMember = { login: true, community: true };

  async function feedFor(q) {
    const a = await market.asset(q.id);
    return market.feed(a, a.products.includes(q.product) ? q.product : a.products[0]);
  }

  const shared = {
    route,
    limit,
    db,
    config,
    auth,
    oauth,
    passwordSignup,
    market,
    paper,
    social,
    people,
    lab,
    watcher,
    telegram,
    emailAlerts,
    shares,
    holdings,
    bots,
    member,
    open,
    communityMember,
    feedFor,
    edge: createEdge({ market }),
    demo: createDemo({
      db,
      market,
      auth,
      paper,
      watcher,
      holdings,
      bots,
      cached: makeCache(10),
      enabled: config.demo || !isPublic,
    }),
  };
  for (const register of [accountRoutes, marketRoutes, tradingRoutes, communityRoutes, labRoutes, shareRoutes])
    register(shared);

  async function handle(req, res, next) {
    const path = req.url.split("?")[0];
    if (!path.startsWith("/api/")) return next();
    let status = 200;
    let out;
    try {
      const ip = clientIp(req, trustProxy);
      const country = countryOf(req, trustProxy);
      if (country && config.blockedCountries?.has(country) && path !== "/api/health")
        throw new Oops("PaperEdge isn't available in your region.", 451);
      limit(`ip:${ip}`, 1500);
      const match = routes.find((r) => r.method === req.method && r.pattern.test(path));
      if (!match) throw new Oops("Not found", 404);
      if (match.community && !socialOn) throw new Oops("Community features aren't available", 404);
      let body = {};
      if (req.method === "POST") {
        limit(`write:${ip}`, 120);
        const { origin: from, host } = req.headers;
        const site = req.headers["sec-fetch-site"];
        if (site && site !== "same-origin" && site !== "none") throw new Oops("Cross-site request blocked", 403);
        const allowed = isPublic ? from === origin : !from || from === `http://${host}` || from === `https://${host}`;
        if (!allowed) throw new Oops("Cross-site request blocked", 403);
        body = await readBody(req, match.maxBody);
      } else if (/^\/api\/(search|quote|candles|options|people|convert|categories.*|market\/.+)$/.test(path)) {
        limit(`lookup:${ip}`, 240);
      }
      const user = auth.user(req);
      if (match.login && !user) throw new Oops("Log in first", 401);

      if (match.login && !CONSENT_FREE.has(path) && !auth.consented(user.id))
        throw new Oops("Accept the updated Terms to continue", 403);
      const args = match.pattern.exec(path).slice(1);
      const q = Object.fromEntries(new URLSearchParams(req.url.slice(path.length)));
      out = await match.handler({ req, res, user, body, args, q, ip, country });
      if (out?.raw) {
        res.writeHead(out.status ?? 200, {
          "Content-Type": out.type,
          "Cache-Control": out.maxAge ? `public, max-age=${out.maxAge}` : "no-store",
          "X-Content-Type-Options": "nosniff",
          "Cross-Origin-Resource-Policy": "cross-origin",
        });
        return res.end(req.method === "HEAD" ? undefined : out.body);
      }
    } catch (err) {
      status = err instanceof Oops ? err.status : 500;
      if (status === 500) console.error("[api]", req.method, path, err.stack ?? err);
      out = { error: status === 500 ? "Something went wrong" : err.message, ...(err.plan && { code: "plan" }) };
    }
    res.writeHead(status, {
      "Content-Type": "application/json",
      "Cache-Control": "no-store",
      "X-Content-Type-Options": "nosniff",
      "Cross-Origin-Resource-Policy": "same-origin",
    });
    res.end(JSON.stringify(out ?? null));
  }

  let timer;
  let stopped = false;
  let lastReplay = 0;
  let lastWatch = 0;
  let lastArchive = 0;
  async function loop() {
    try {
      if (Date.now() - lastReplay >= MIN) {
        lastReplay = Date.now();
        await paper.replay();
        await social.replay();
      }
      if (stopped) return;
      if (market.stream) {
        const ids = [...db.all("order"), ...db.all("pos")]
          .filter((x) => x.feed?.src === "cmc")
          .map((x) => Number(x.feed.sym));
        market.stream.hold(ids);
      }
      await paper.check();
      if (!stopped) await social.check();

      if (!stopped && market.archiveSync && Date.now() - lastArchive >= 60 * MIN) {
        lastArchive = Date.now();
        void market.archiveSync().catch((err) => console.error("[archive]", err.message));
      }
      if (!stopped && Date.now() - lastWatch >= MIN) {
        lastWatch = Date.now();
        await watcher.check();
        if (!stopped) await bots.check();
      }
    } catch (err) {
      if (!stopped) console.error("[engine]", err.message);
    }
    if (!stopped) timer = setTimeout(loop, TICK);
  }

  return {
    handle,
    demoSession: () => shared.demo.session(),

    sharePreview: (id) => shares.preview(id),
    start() {
      void loop();
      telegram.start?.();
      if (market.stream)
        void market
          .budget()
          .then((b) => b.monthly > 15_000 && market.stream.start())
          .catch((err) => console.error("[stream]", err.message));
    },
    stop() {
      if (stopped) return;
      stopped = true;
      clearTimeout(timer);
      telegram.stop();
      market.stream?.stop();
      db.close();
    },
  };
}
