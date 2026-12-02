import test from "node:test";
import assert from "node:assert/strict";
import { edgeKey, sampleKey } from "../server/sampleKey.mjs";
import { DEMO_TRADERS, DEMO_WATCHES, buildDemoTrades, buildSteadyTrades } from "../server/demo.mjs";
import { parseStrategy } from "../server/lab/strategy.mjs";

const DAY = 86_400_000;

function walk(days, seed) {
  let a = seed;
  let c = 100;
  return Array.from({ length: days }, (_, i) => {
    a = (a * 16807) % 2147483647;
    const o = c;
    c = o * (1 + (a / 2147483647 - 0.5) * 0.08);
    return { t: Date.UTC(2026, 0, 1) + i * DAY, o, h: Math.max(o, c), l: Math.min(o, c), c, v: 1 };
  });
}

const series = new Map([
  ["BTC", walk(220, 3)],
  ["ETH", walk(220, 11)],
  ["SOL", walk(220, 29)],
]);

test("sample keys are stable and depend on the request", () => {
  assert.equal(sampleKey("GET", "quote?id=c%3ABTC&product=spot"), sampleKey("GET", "quote?id=c%3ABTC&product=spot"));
  assert.notEqual(sampleKey("GET", "quote?id=c%3ABTC&product=spot"), sampleKey("GET", "quote?id=c%3ABTC&product=perp"));
  assert.notEqual(sampleKey("GET", "lab"), sampleKey("POST", "lab"));
  assert.match(sampleKey("GET", "config"), /^[0-9a-f]{16}$/);
});

test("Edge Check sample keys ignore trade order", () => {
  const a = { s: "BTCUSDT", side: "long", o: 1, c: 2, e: 10, x: 11, p: 1 };
  const b = { s: "ETHUSDT", side: "short", o: 3, c: 4, e: 20, x: 19, p: 1 };
  assert.equal(edgeKey([a, b]), edgeKey([b, a]));
  assert.notEqual(edgeKey([a, b]), edgeKey([a]));
});

test("the two demo traders trade differently on the same data", () => {
  const chaser = buildDemoTrades(series);
  const steady = buildSteadyTrades(series);
  assert.ok(chaser.length > 20);
  assert.ok(steady.length > 20);
  const avgHold = (list) => list.reduce((s, t) => s + (t.close - t.open), 0) / list.length / DAY;
  assert.ok(avgHold(steady) > avgHold(chaser), "steady holds longer");
  assert.deepEqual(Object.keys(DEMO_TRADERS), ["chaser", "steady"]);
});

test("steady demo trades are valid and never overlap on one coin", () => {
  const trades = buildSteadyTrades(series);
  const byCoin = new Map();
  for (const t of trades) {
    assert.ok(t.close > t.open);
    assert.ok(t.entry > 0 && t.exit > 0);
    assert.ok(["long", "short"].includes(t.side));
    const sign = t.side === "long" ? 1 : -1;
    assert.ok(Math.abs(sign * (t.exit - t.entry) * t.qty - t.fees - t.pnl) < 0.02);
    byCoin.set(t.symbol, [...(byCoin.get(t.symbol) ?? []), t]);
  }
  for (const list of byCoin.values()) {
    const sorted = list.sort((a, b) => a.open - b.open);
    for (let i = 1; i < sorted.length; i++) assert.ok(sorted[i].open >= sorted[i - 1].close - DAY);
  }
  assert.deepEqual(buildSteadyTrades(series), buildSteadyTrades(series), "same data, same trades");
});

test("demo watches are valid strategies", () => {
  for (const w of DEMO_WATCHES) {
    assert.doesNotThrow(() => parseStrategy(w.strategy));
    assert.ok(w.assets.length >= 1);
    assert.equal(w.tf, "1d");
  }
});
