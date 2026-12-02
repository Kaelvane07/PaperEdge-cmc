import { existsSync, mkdirSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";

const root = resolve(import.meta.dirname, "..");
if (existsSync(resolve(root, ".env"))) process.loadEnvFile(resolve(root, ".env"));
const key = process.env.CMC_API_KEY;
if (!key) {
  console.error("Add CMC_API_KEY to .env first");
  process.exit(1);
}

const REST = "https://pro-api.coinmarketcap.com";
const CALLS = [
  ["Top coins with live quotes", "/v1/cryptocurrency/listings/latest?limit=5"],
  ["Tokenized stock tokens by CMC id", "/v2/cryptocurrency/quotes/latest?id=36992,5176"],
  ["Recent candles (v5, last 30 days on Startup)", "/v5/cryptocurrency/ohlcv/historical?id=1&interval=4h&count=3"],
  [
    "Long history (v2, a year of daily candles)",
    "/v2/cryptocurrency/ohlcv/historical?id=1&time_period=daily&interval=daily&count=3",
  ],
  ["Short-interval quote history", "/v3/cryptocurrency/quotes/historical?id=1&interval=15m&count=3"],
  [
    "Perp funding and open interest",
    "/v5/cryptocurrency/derivatives/market-pairs/list/latest?crypto_id=1&category=perpetual&center_type=cex&sort=cmc_rank_advanced&limit=3",
  ],
  ["Liquidations per coin", "/v5/derivatives/liquidations/cryptocurrency/list/latest?limit=3"],
  ["Market-wide liquidations", "/v5/derivatives/liquidations/quotes/latest"],
  ["RWA underlying and issuers", "/v5/real-world-assets/quotes/latest?symbol=NVDA&skip_invalid=true"],
  ["Fear & Greed now", "/v3/fear-and-greed/latest"],
  ["Fear & Greed history", "/v3/fear-and-greed/historical?limit=3"],
  ["Global metrics", "/v1/global-metrics/quotes/latest"],
  ["Global metrics history", "/v1/global-metrics/quotes/historical?interval=daily&count=3"],
  ["Sectors", "/v1/cryptocurrency/categories?limit=3"],
  ["Coins in a sector", "/v1/cryptocurrency/category?id=605e2ce9d41eae1066535f7c&limit=3"],
  ["Currency conversion", "/v2/tools/price-conversion?amount=1&id=1&convert=IDR"],
  ["Plan and credit limits", "/v1/key/info"],
];

function trim(value, depth = 0) {
  if (Array.isArray(value)) return value.slice(0, 3).map((v) => trim(v, depth + 1));
  if (value && typeof value === "object") {
    if (depth > 5) return "...";
    return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, trim(v, depth + 1)]));
  }
  return value;
}

async function rest(label, path) {
  const started = Date.now();
  const res = await fetch(REST + path, { headers: { "X-CMC_PRO_API_KEY": key, Accept: "application/json" } });
  const body = await res.json().catch(() => null);
  return {
    label,
    request: `GET ${REST}${path}`,
    http: res.status,
    ms: Date.now() - started,
    credits: body?.status?.credit_count ?? null,
    error: body?.status?.error_message || null,
    data: trim(body?.data),
  };
}

function stream(seconds = 12) {
  return new Promise((done) => {
    const out = { label: "Live prices over WebSocket", request: "wss://pro-stream.coinmarketcap.com/v1", messages: [] };
    const ws = new WebSocket("wss://pro-stream.coinmarketcap.com/v1", { headers: { "X-CMC_PRO_API_KEY": key } });
    ws.onopen = () =>
      ws.send(
        JSON.stringify({
          id: 1,
          method: "subscribe",
          channel: "market@crypto_latest_price",
          params: { crypto_ids: [1, 1027] },
        }),
      );
    ws.onmessage = (e) => {
      if (out.messages.length < 4) out.messages.push(JSON.parse(String(e.data)));
    };
    ws.onerror = (e) => (out.error = e?.message ?? "error");
    setTimeout(() => {
      ws.close();
      done(out);
    }, seconds * 1000);
  });
}

const results = [];
for (const [label, path] of CALLS) {
  const r = await rest(label, path);
  console.log(`${r.http} ${r.credits ?? "-"} cr ${String(r.ms).padStart(5)} ms  ${path.split("?")[0]}`);
  results.push(r);
}
const ws = await stream();
console.log(`WS ${ws.messages.length} messages  market@crypto_latest_price`);

mkdirSync(resolve(root, "docs"), { recursive: true });
const file = resolve(root, "docs/cmc-api-proof.json");
writeFileSync(file, JSON.stringify({ capturedAt: new Date().toISOString(), rest: results, websocket: ws }, null, 2));
console.log(`Saved ${file}`);
