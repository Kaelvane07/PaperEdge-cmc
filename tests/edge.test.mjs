import test from "node:test";
import assert from "node:assert/strict";
import { analyze, baseSymbol, cleanTrades, MIN_TRADES } from "../server/edge.mjs";
import { rwaTicker, summarizeLiquidations, summarizePerps, summarizeRwa } from "../server/market/derivs.mjs";
import { ohlcvPath, parseOhlcv } from "../server/market/ohlcv.mjs";
import { createStream } from "../server/market/stream.mjs";

const DAY = 86_400_000;
const START = Date.UTC(2026, 0, 1);

function walk(days, seed = 1) {
  let a = seed;
  let c = 100;
  return Array.from({ length: days }, (_, i) => {
    a = (a * 16807) % 2147483647;
    const o = c;
    c = o * (1 + (a / 2147483647 - 0.5) * 0.06);
    return { t: START + i * DAY, o, h: Math.max(o, c), l: Math.min(o, c), c, v: 1 };
  });
}

test("symbols from any broker format map to the CMC base symbol", () => {
  assert.equal(baseSymbol("BTCUSDT"), "BTC");
  assert.equal(baseSymbol("eth-usd"), "ETH");
  assert.equal(baseSymbol("SOLUSDTPERP"), "SOL");
  assert.equal(baseSymbol("USDT"), "USDT");
});

test("bad trades are dropped before analysis", () => {
  const out = cleanTrades([
    { s: "BTC", side: "long", o: 1, c: 2, e: 10, x: 11, p: 1 },
    { s: "BTC", side: "long", o: 5, c: 2, e: 10, x: 11, p: 1 },
    { s: "ETH", side: "long", o: 1, c: 2, e: 0, x: 11, p: 1 },
    null,
  ]);
  assert.equal(out.length, 1);
});

test("too few trades gives a clear message, not a verdict", () => {
  const bars = new Map([["BTC", walk(200)]]);
  const trades = cleanTrades([{ s: "BTC", side: "long", o: START + 50 * DAY, c: START + 52 * DAY, e: 100, x: 101 }]);
  const r = analyze({ trades, bars });
  assert.equal(r.verdict, "few");
  assert.ok(r.headline.includes(String(MIN_TRADES)));
});

test("perfect hindsight trades show an edge; their mirror image does not", () => {
  const series = walk(300, 7);
  const bars = new Map([["BTC", series]]);
  const make = (good) =>
    Array.from({ length: 40 }, (_, k) => {
      const i = 20 + k * 6;
      const up = series[i + 2].c > series[i].c;
      const side = up === good ? "long" : "short";
      return { s: "BTC", side, o: series[i].t, c: series[i + 2].t, e: series[i].c, x: series[i + 2].c, p: 0 };
    }).map((t) => ({ ...t, p: ((t.side === "long" ? 1 : -1) * (t.x - t.e)) / t.e }));
  const good = analyze({ trades: cleanTrades(make(true)), bars });
  const bad = analyze({ trades: cleanTrades(make(false)), bars });
  assert.equal(good.verdict, "edge");
  assert.ok(good.luck < 0.05);
  assert.equal(bad.verdict, "gambling");
  assert.ok(bad.luck > 0.9);
  assert.equal(good.spread.bins.length, 24);
});

test("fear and greed buckets and chasing are counted from the data", () => {
  const series = walk(200, 3);
  const bars = new Map([["ETH", series]]);
  const fearGreed = series.map((b, i) => ({ t: b.t, value: i % 2 ? 90 : 10 }));
  const trades = cleanTrades(
    Array.from({ length: 20 }, (_, k) => {
      const i = 10 + k * 8;
      return {
        s: "ETH",
        side: "long",
        o: series[i].t + 3600_000,
        c: series[i + 1].t,
        e: 100,
        x: k % 2 ? 90 : 110,
        p: k % 2 ? -10 : 10,
      };
    }),
  );
  const r = analyze({ trades, bars, fearGreed });
  const total = r.sentiment.reduce((s, b) => s + b.n, 0);
  assert.equal(total, 20);
  assert.ok(r.sentiment.every((b) => b.id === "xfear" || b.id === "xgreed"));
});

test("trades on coins without data are reported as skipped", () => {
  const bars = new Map([["BTC", walk(100)]]);
  const trades = cleanTrades([{ s: "NOPE", side: "long", o: START + DAY, c: START + 2 * DAY, e: 1, x: 2 }]);
  const r = analyze({ trades, bars });
  assert.deepEqual(r.skipped, [{ symbol: "NOPE", count: 1 }]);
});

test("v5 OHLCV rows are parsed by position", () => {
  assert.equal(ohlcvPath(1, "hourly", 3), "/v5/cryptocurrency/ohlcv/historical?id=1&interval=1h&count=3");
  const now = Date.UTC(2026, 10, 27);
  assert.ok(ohlcvPath(1, "daily", 5, now - 3 * DAY, now).startsWith("/v5/"));
  assert.ok(ohlcvPath(1, "daily", 5, now - 3 * DAY, now).endsWith(`&time_start=${(now - 3 * DAY) / 1000}`));
  assert.ok(ohlcvPath(1, "daily", 366, 0, now).startsWith("/v2/"), "v5 only serves the last 30 days on Startup");
  assert.ok(ohlcvPath(1, "hourly", 700, 0, now).startsWith("/v5/"));
  assert.equal(
    parseOhlcv({
      quotes: [
        {
          time_open: "2026-01-01T00:00:00.000Z",
          quote: { USD: { open: 1, high: 2, low: 0.5, close: 1.5, volume: 3 } },
        },
      ],
    }).length,
    1,
  );
  const bars = parseOhlcv([
    [1, 2, 0.5, 1.5, 10, 99, "2026-01-01T00:00:00.000Z", "", "", ""],
    [1, 2, 0.5, null, 10, 99, "2026-01-02T00:00:00.000Z", "", "", ""],
  ]);
  assert.deepEqual(bars, [{ t: Date.UTC(2026, 0, 1), o: 1, h: 2, l: 0.5, c: 1.5, v: 10 }]);
});

test("funding is weighted by open interest and ignores outliers", () => {
  const pair = (exchange, funding, oi, extra = {}) => ({
    category: "perpetual",
    outlier_detected: false,
    market_pair_symbol: "BTC/USDT",
    exchange: { exchange_name: exchange },
    exchange_reported_quotes: [{ funding_rate: funding, open_interest: oi }],
    ...extra,
  });
  const s = summarizePerps({
    market_pairs: [
      pair("A", 0.0001, 300),
      pair("B", 0.0003, 100),
      pair("C", 0.5, 1000),
      pair("D", 0.0001, 5000, { outlier_detected: true }),
    ],
  });
  assert.ok(Math.abs(s.funding - 0.00015) < 1e-12);
  assert.equal(s.venues[0].exchange, "C");
  assert.equal(summarizePerps({ market_pairs: [] }), null);
  const l = summarizeLiquidations({ long_liquidations_24h: "5", short_liquidations_24h: 7 });
  assert.deepEqual(l.h24, { long: 5, short: 7 });
});

test("RWA tokens are compared with the average tokenized price", () => {
  assert.equal(rwaTicker("NVIDIA (NVDA)", "stock"), "NVDA");
  assert.equal(rwaTicker("Gold", "gold"), "GOLD");
  const r = summarizeRwa(
    {
      rwa_id: 2,
      name: "Nvidia",
      symbol: "NVDA",
      asset_type: "stock",
      average_tokenized_price: 100,
      tokens: [
        { crypto_id: 1, symbol: "NVDAX", issuer_name: "Backed", price: 101, market_cap: 10 },
        { crypto_id: 2, symbol: "NVDAon", issuer_name: "Ondo", price: 99, market_cap: 20 },
        { crypto_id: 3, symbol: "DEAD", issuer_name: "X", price: null, market_cap: null },
      ],
    },
    1,
  );
  assert.equal(r.tokens.length, 2);
  assert.equal(r.tokens[0].issuer, "Ondo");
  assert.ok(Math.abs(r.gap - 1) < 1e-9);
});

test("the price stream subscribes to what is held and watched, within the cap", () => {
  const sent = [];
  const kv = new Map();
  const db = { kvGet: (k) => kv.get(k), kvSet: (k, v) => kv.set(k, v) };
  let sock;
  const stream = createStream({
    key: "k",
    db,
    max: 2,
    socket: () => (sock = { send: (m) => sent.push(JSON.parse(m)), close() {} }),
  });
  stream.start();
  sock.onopen();
  stream.hold([1]);
  stream.watch(1027);
  stream.watch(5426);
  const live = stream.status().subscribed;
  assert.equal(live.length, 2, "never more than the cap");
  assert.ok(live.includes(1), "coins with open positions always stay subscribed");
  assert.ok(sent.some((m) => m.method === "subscribe"));
  stream._message(JSON.stringify({ type: "data", ts: Date.now(), data: { cid: 1, p: 61000, p24h: 2 } }));
  assert.equal(stream.latest(1).price, 61000);
  assert.equal(stream.status().messages, 1);
  stream.stop();
  assert.equal(kv.size, 1);
});

test("the demo journal is built from real candles and is repeatable", async () => {
  const { buildDemoTrades } = await import("../server/demo.mjs");
  const series = new Map([
    ["BTC", walk(220, 5)],
    ["ETH", walk(220, 9)],
  ]);
  const a = buildDemoTrades(series);
  const b = buildDemoTrades(series);
  assert.equal(a.length, 48);
  assert.deepEqual(a, b);
  assert.ok(a.every((t) => t.close > t.open && t.entry > 0 && t.symbol.endsWith("USDT")));
  const r = analyze({
    trades: cleanTrades(
      a.map((t) => ({ s: t.symbol, side: t.side, o: t.open, c: t.close, e: t.entry, x: t.exit, p: t.pnl })),
    ),
    bars: new Map([
      ["BTC", series.get("BTC")],
      ["ETH", series.get("ETH")],
    ]),
  });
  assert.equal(r.n, 48);
});
