import test from "node:test";
import assert from "node:assert/strict";
import { openDb } from "../server/db.mjs";
import { createArchive } from "../server/market/archive.mjs";
import { createCmcMarket } from "../server/market/cmcmarket.mjs";
import { compareStats, fearGreedStudy, planFor } from "../server/lab/agent.mjs";
import { makeCache } from "../server/util.mjs";

const HOUR = 3_600_000;
const DAY = 86_400_000;
const coin = (id, symbol, rank, price = 100) => ({
  id,
  symbol,
  name: symbol,
  cmc_rank: rank,
  quote: { USD: { price, market_cap: 1e9 / rank, percent_change_24h: 1, last_updated: new Date().toISOString() } },
});

function fakeCmc(start) {
  const calls = [];
  let now = start;
  const cmc = async (path) => {
    calls.push(path);
    const u = new URL(`https://x${path}`);
    if (u.pathname.includes("ohlcv")) {
      const step = ["1h", "hourly"].includes(u.searchParams.get("interval")) ? HOUR : DAY;
      const count = Number(u.searchParams.get("count"));
      const start = u.searchParams.get("time_start");
      const first = start ? Number(start) * 1000 : Math.floor(now / step) * step - (count - 1) * step;
      return Array.from({ length: count }, (_, i) => {
        const t = first + i * step;
        const at = new Date(t).toISOString();
        return [100, 110, 90, 100 + i, 5, 1e9, at, at, at, at];
      }).filter((r) => Date.parse(r[6]) <= now);
    }
    if (u.pathname.includes("fear-and-greed"))
      return Array.from({ length: 40 }, (_, i) => ({
        timestamp: String(Math.floor((now - i * DAY) / 1000)),
        value: i % 2 ? 20 : 80,
        value_classification: i % 2 ? "Extreme fear" : "Extreme greed",
      }));
    if (u.pathname.includes("global-metrics/quotes/historical")) return null;
    if (u.pathname.includes("global-metrics/quotes/latest"))
      return { btc_dominance: 55, quote: { USD: { total_market_cap: 3e12, total_volume_24h: 1e11 } } };
    if (u.pathname.endsWith("/categories"))
      return [
        { id: "a1", name: "AI Big Data", num_tokens: 50, market_cap: 2e10, market_cap_change: 3.2, volume: 1e9 },
        { id: "m1", name: "Memes", num_tokens: 300, market_cap: 5e10, market_cap_change: -1, volume: 4e9 },
      ];
    if (u.pathname.endsWith("/category")) return { coins: [coin(1, "BTC", 1, 60_000)] };
    if (u.pathname.includes("price-conversion")) {
      const code = u.searchParams.get("convert");
      return { quote: { [code]: { price: code === "IDR" ? 16_000 : 0.9 } } };
    }
    if (u.pathname.includes("listings"))
      return [coin(1, "BTC", 1, 60_000), coin(825, "USDT", 3, 1), coin(1027, "ETH", 2, 3000)];
    if (u.pathname.includes("quotes/latest")) return {};
    return null;
  };
  return { cmc, calls, setNow: (t) => (now = t) };
}

test("the archive saves only closed candles, skips stablecoins, and then fetches only what's new", async () => {
  const db = openDb(":memory:");
  const now = Date.UTC(2026, 10, 26, 12, 30);
  const { cmc, calls, setNow } = fakeCmc(now);
  const top = async () => [coin(1, "BTC", 1), coin(825, "USDT", 3), coin(1027, "ETH", 2)];
  const archive = createArchive({ db, cmc, top, coins: 2 });
  await archive.sync(now);
  const btc = archive.bars(1, "hourly");
  assert.ok(btc.length >= 700);
  assert.ok(
    btc.every((b) => b.t + HOUR <= now),
    "no unfinished candle is stored",
  );
  assert.equal(archive.bars(825, "hourly").length, 0, "stablecoins aren't archived");
  assert.ok(archive.bars(1027, "daily").length > 100);
  assert.ok(archive.fearGreed().length >= 30);
  assert.equal(archive.global().at(-1).btcDominance, 55);

  calls.length = 0;
  setNow(now + 2 * HOUR);
  await archive.sync(now + 2 * HOUR);
  const ranged = calls.filter((c) => c.includes("ohlcv") && c.includes("interval=1h"));
  assert.equal(ranged.length, 2);
  assert.ok(ranged.every((c) => c.includes("time_start=") && /count=[1-3]&/.test(c)));
  assert.equal(archive.newest(1, "hourly"), Math.floor((now + 2 * HOUR) / HOUR) * HOUR - HOUR);
  assert.ok(!calls.some((c) => c.includes("fear-and-greed")), "daily series wait a day");
});

test("old hourly candles are pruned; nothing is written for unfinished data", () => {
  const db = openDb(":memory:");
  const archive = createArchive({ db, cmc: async () => null, top: async () => [], hourlyDays: 30 });
  const now = Date.now();
  archive.save(1, "hourly", [
    { t: now - 40 * DAY, o: 1, h: 1, l: 1, c: 1, v: 0 },
    { t: now - 2 * HOUR, o: 1, h: 1, l: 1, c: 1, v: 0 },
    { t: now - 10 * 60_000, o: 1, h: 1, l: 1, c: 1, v: 0 },
    { t: now - 3 * HOUR, o: NaN, h: 1, l: 1, c: 1, v: 0 },
  ]);
  assert.equal(archive.bars(1, "hourly").length, 2);
  archive.prune(now);
  assert.equal(archive.bars(1, "hourly").length, 1);
});

test("backtests use stored candles and skip CMC when the store is current", async () => {
  const db = openDb(":memory:");
  const now = Date.now();
  const { cmc, calls } = fakeCmc(now);
  const budget = async () => ({ monthly: 450_000, daily: 14_000, optional: 6000 });
  let market;
  const archive = createArchive({ db, cmc, top: () => market.coins(), coins: 1 });
  market = createCmcMarket({ cmc, cached: makeCache(), budget, archive });

  const old = Array.from({ length: 2000 }, (_, i) => ({
    t: Math.floor(now / HOUR) * HOUR - (3000 - i) * HOUR,
    o: 1,
    h: 2,
    l: 0.5,
    c: 1.5,
    v: 1,
  }));
  archive.save(1, "hourly", old);
  const feed = market.feed(await market.asset("c:BTC"));
  const first = await market.deepHistory(feed, "1h");
  assert.ok(first.length > 2500, "stored history extends past CMC's month");
  calls.length = 0;
  const again = await market.deepHistory(feed, "1h");
  assert.equal(again.length, first.length);
  assert.equal(calls.filter((c) => c.includes("ohlcv")).length, 0, "a repeat backtest costs no credits");
});

test("categories, coin info and conversion come from cached data", async () => {
  const db = openDb(":memory:");
  const now = Date.now();
  const { cmc, calls } = fakeCmc(now);
  const budget = async () => ({ monthly: 450_000, daily: 14_000, optional: 6000 });
  const market = createCmcMarket({ cmc, cached: makeCache(), budget, archive: null });
  const cats = await market.categories();
  assert.deepEqual(
    cats.map((c) => c.name),
    ["Memes", "AI Big Data"],
  );
  await assert.rejects(market.category("junk-id"), /Category not found/);
  assert.equal((await market.category("m1")).list[0].symbol, "BTC");
  const info = await market.coinInfo("c:ETH");
  assert.equal(info.rank, 2);
  const out = await market.convert({ amount: 0.5, from: "btc", to: "IDR" });
  assert.equal(Math.round(out.result), 0.5 * 60_000 * 16_000);
  calls.length = 0;
  await market.convert({ amount: 2, from: "ETH", to: "BTC" });
  assert.equal(calls.filter((c) => c.includes("price-conversion")).length, 0, "conversions reuse cached rates");
  await assert.rejects(market.convert({ amount: -1, from: "BTC", to: "USD" }), /valid amount/);
  await assert.rejects(market.convert({ amount: 1, from: "NOPE", to: "USD" }), /not found/);
});

test("Fear & Greed study and market comparison are computed from the data, and questions route to them", () => {
  const days = Array.from({ length: 60 }, (_, i) => Date.UTC(2026, 0, 1) + i * DAY);
  const bars = days.map((t, i) => ({ t, o: 100, h: 100, l: 100, c: 100 + i, v: 0 }));
  const fng = days.map((t, i) => ({ t, value: i < 30 ? 10 : 90 }));
  const s = fearGreedStudy(fng, bars);
  const fear = s.zones.find((z) => z.zone === "extreme fear");
  assert.equal(fear.days, 30);
  assert.equal(fear.upAfter7dPct, 100);
  assert.equal(s.latest.zone, "extreme greed");

  const a = { symbol: "A", bars };
  const b = { symbol: "B", bars: bars.map((x) => ({ ...x, c: x.c * 2 })) };
  const c = compareStats([a, b], 365);
  assert.equal(c.correlation[0].value, 1);
  assert.equal(c.markets[0].changePct, c.markets[1].changePct);

  assert.match(planFor("does buying BTC in extreme fear work historically"), /SENTIMENT/);
  assert.match(planFor("compare SOL vs ETH"), /COMPARE/);
  assert.match(planFor("best AI coins category"), /SECTORS/);
  assert.match(planFor("convert 0.5 btc to idr"), /CONVERT/);
  assert.match(planFor("tell me about solana"), /COIN/);
  assert.match(planFor("what's the btc price"), /PRICE/);
});

test("Fear & Greed as a rule: no lookahead, fair test window, and it trades on the readings", async () => {
  const { withFearGreed, trimForSentiment } = await import("../server/lab/sentiment.mjs");
  const { backtest } = await import("../server/lab/backtest.mjs");
  const { parseStrategy } = await import("../server/lab/strategy.mjs");
  const day0 = Date.UTC(2026, 0, 1);
  const readings = [
    { t: day0, value: 10 },
    { t: day0 + DAY, value: 90 },
  ];

  const hourly = withFearGreed([{ t: day0 + DAY + 5 * HOUR, o: 1, h: 1, l: 1, c: 1, v: 0 }], readings, "1h");
  assert.equal(hourly[0].fg, 10);
  const daily = withFearGreed([{ t: day0 + DAY, o: 1, h: 1, l: 1, c: 1, v: 0 }], readings, "1d");
  assert.equal(daily[0].fg, 90);
  const early = withFearGreed([{ t: day0 - 5 * DAY, o: 1, h: 1, l: 1, c: 1, v: 0 }], readings, "1d");
  assert.ok(Number.isNaN(early[0].fg), "before the index existed there's no value");
  const stale = withFearGreed([{ t: day0 + 10 * DAY, o: 1, h: 1, l: 1, c: 1, v: 0 }], readings, "1d");
  assert.ok(Number.isNaN(stale[0].fg), "a stopped feed isn't carried forward");

  const bars = Array.from({ length: 400 }, (_, i) => ({
    t: day0 + i * DAY,
    o: 100 + i * 0.1,
    h: 102 + i * 0.1,
    l: 98 + i * 0.1,
    c: 100 + i * 0.1,
    v: 1,
  }));
  const series = Array.from({ length: 200 }, (_, i) => ({
    t: day0 + (200 + i) * DAY,
    value: Math.floor(i / 20) % 2 ? 80 : 15,
  }));
  const strategy = parseStrategy({
    name: "Extreme fear buy",
    side: "long",
    entry: [{ left: { source: "fear_greed", n: 0 }, op: "below", right: { source: "value", n: 25 } }],
    exit: [{ left: { source: "fear_greed", n: 0 }, op: "above", right: { source: "value", n: 60 } }],
    stopPct: 10,
    targetPct: 0,
    maxBars: 0,
    riskPct: 1,
    leverage: 1,
  });
  const joined = withFearGreed(bars, series, "1d");
  const used = trimForSentiment(joined, strategy);
  assert.equal(used[0].t, day0 + 200 * DAY, "the test starts when the index does");
  const result = backtest(used, strategy, 0.05);
  assert.ok(result.total.trades >= 4);
  assert.equal(result.from, day0 + 200 * DAY);

  assert.equal(trimForSentiment(joined, { ...strategy, entry: [], exit: [] }).length, 400);
});

test("USDT opens as its own market, and pair symbols still resolve to the coin", async () => {
  const { cmc } = fakeCmc(Date.now());
  const budget = async () => ({ monthly: 450_000, daily: 14_000, optional: 6000 });
  const market = createCmcMarket({ cmc, cached: makeCache(), budget, archive: null });
  const usdt = await market.asset("c:USDT");
  assert.equal(usdt.symbol, "USDT");
  assert.deepEqual(usdt.products, ["spot"]);
  assert.equal((await market.coinInfo("c:BTCUSDT")).rank, 1);
});
