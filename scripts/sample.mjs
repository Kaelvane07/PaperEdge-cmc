import { createServer } from "node:http";
import { existsSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { createApp } from "../server/app.mjs";
import { loadConfig } from "../server/config.mjs";
import { edgeKey, sampleKey } from "../server/sampleKey.mjs";

const root = resolve(import.meta.dirname, "..");
const out = resolve(root, "public/sample");
const apiDir = resolve(out, "api");
const withAi = process.argv.includes("--ai");

const COINS = ["c:BTC", "c:ETH", "c:SOL", "c:XRP", "c:DOGE"];
const RWA = ["m:5176", "m:36992"];
const MARKET_TOP = 24;
const FRAMES = ["1h", "4h", "1d"];
const MAX_SEND = 130;
const AI_QUESTIONS = [
  { message: "Test a 50-day trend strategy", asset: "c:BTC" },
  { message: "Which weekday does BTC rise most often?", asset: "c:BTC" },
  { message: "Compare a 20-day and a 55-day breakout", asset: "c:ETH" },
  { message: "Run the 50-day trend strategy on ETH as a bot with $1,000 a trade", asset: "c:ETH" },
];

const config = {
  ...loadConfig(root),
  file: ":memory:",
  isPublic: false,
  social: false,
  demo: true,
  stream: false,
};
if (!config.key) {
  console.error("Add CMC_API_KEY to .env first. The sample is recorded from real CoinMarketCap data.");
  process.exit(1);
}

const app = createApp(config);
const server = createServer((req, res) =>
  app.handle(req, res, () => {
    res.writeHead(404);
    res.end();
  }),
);
await new Promise((done) => server.listen(0, "127.0.0.1", done));
const base = `http://127.0.0.1:${server.address().port}/api/`;

const { cookie } = await app.demoSession();
const saved = new Map();
const failed = [];

async function call(method, path, body) {
  const res = await fetch(base + path, {
    method,
    headers: { cookie, ...(body && { "Content-Type": "application/json" }) },
    body: body ? JSON.stringify(body) : undefined,
  });
  const data = await res.json().catch(() => null);
  if (!res.ok) throw new Error(`${method} ${path}: ${data?.error ?? res.status}`);
  return data;
}

async function record(path, patch = (x) => x) {
  try {
    const data = patch(await call("GET", path));
    saved.set(sampleKey("GET", path), data);
    return data;
  } catch (err) {
    failed.push(err.message);
    return null;
  }
}

function edgeBody(trades) {
  return trades
    .map((t) => ({
      s: t.symbol,
      side: t.side,
      o: t.open,
      c: t.close,
      e: t.entry,
      x: t.exit,
      p: Math.round(t.pnl * 100) / 100,
    }))
    .sort((a, b) => b.c - a.c)
    .slice(0, MAX_SEND);
}

console.log("Recording market data...");
await record("config", (c) => ({ ...c, isPublic: true, social: false, demo: true, google: false }));
await record("me");
await record("icons");
await record("notices");
const markets = await record("markets?kind=crypto");
await record("markets?kind=rwa");
await record("overview");
await record("market/fiats");
await record("market/fear-greed?days=90");
await record("market/global?days=90");
const categories = await record("categories");
for (const c of (categories ?? []).slice(0, 6)) await record(`categories/${encodeURIComponent(c.id)}`);

const top = (markets ?? []).slice(0, MARKET_TOP).map((r) => r.id);
const assets = [...new Set([...COINS, ...RWA, ...top])];
for (const id of assets) {
  for (const product of ["spot", "perp"]) {
    const q = await record(`quote?id=${encodeURIComponent(id)}&product=${product}`);
    if (!q || q.product !== product) continue;
    const frames = COINS.includes(id) || RWA.includes(id) ? FRAMES : ["1h"];
    for (const tf of frames) await record(`candles?id=${encodeURIComponent(id)}&product=${product}&tf=${tf}`);
  }
}
for (const id of COINS.slice(0, 2)) await record(`lab/history?id=${encodeURIComponent(id)}&tf=1d`);

console.log("Recording the demo account...");
await record("portfolios");
await record("portfolio?pf=main");
await record("watches");
await record("alerts");
await record("telegram");
await record("alerts/email");
await record("lab", (s) => ({ ...s, enabled: true }));
await record("holdings");
await record("bots");

console.log("Recording Edge Check for both demo traders...");
for (const trader of ["chaser", "steady"]) {
  const demo = await record(`demo/trades?trader=${trader}`);
  if (!demo) continue;
  const trades = edgeBody(demo.trades);
  try {
    saved.set(edgeKey(trades), await call("POST", "edge-check", { trades }));
  } catch (err) {
    failed.push(err.message);
  }
}

const labFile = resolve(out, "lab.json");
let lab = existsSync(labFile) ? JSON.parse(readFileSync(labFile, "utf8")) : { recorded: null, turns: [] };
if (withAi) {
  console.log("Asking the AI backtester (uses AI credit)...");
  const turns = [];
  for (const q of AI_QUESTIONS) {
    try {
      const { job } = await call("POST", "lab/chat", {
        asset: q.asset,
        message: q.message,
        consent: true,
        earlier: [],
        previous: [],
      });
      let state = { status: "running" };
      while (state.status === "running") {
        await new Promise((done) => setTimeout(done, 1500));
        state = await call("GET", `lab/jobs/${job}`);
      }
      if (state.status !== "done") throw new Error(`lab: ${state.error ?? "failed"}`);
      turns.push({
        message: q.message,
        steps: state.steps ?? [],
        reply: state.reply ?? "",
        tested: state.tested ?? [],
        skipped: state.skipped ?? [],
        proposals: state.proposals ?? [],
      });
    } catch (err) {
      failed.push(err.message);
    }
  }
  if (turns.length) lab = { recorded: Date.now(), turns };
}

const log = await call("GET", "cmc/log").catch(() => null);
if (log) {
  saved.set(sampleKey("GET", "cmc/log"), log);
  for (const c of log.recent.slice(0, 40)) await record(`cmc/sample?at=${c.at}`);
}

if (existsSync(apiDir)) for (const f of readdirSync(apiDir)) if (f.endsWith(".json")) rmSync(resolve(apiDir, f));
mkdirSync(apiDir, { recursive: true });
for (const [key, data] of saved) writeFileSync(resolve(apiDir, `${key}.json`), JSON.stringify(data));
writeFileSync(
  resolve(out, "index.json"),
  JSON.stringify({ recorded: Date.now(), files: saved.size, keys: [...saved.keys()] }),
);
writeFileSync(labFile, JSON.stringify(lab));

server.close();
app.stop();
console.log(
  `Saved ${saved.size} responses to public/sample.${lab.turns.length ? ` ${lab.turns.length} AI answers.` : ""}`,
);
if (failed.length) console.log(`Skipped ${failed.length}:\n  ${failed.slice(0, 20).join("\n  ")}`);
process.exit(0);
