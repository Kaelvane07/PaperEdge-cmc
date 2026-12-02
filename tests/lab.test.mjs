import test from "node:test";
import assert from "node:assert/strict";
import { backtest, SLIPPAGE, START_EQUITY } from "../server/lab/backtest.mjs";
import { createSeries, rsi } from "../server/lab/indicators.mjs";
import { INDICATORS, parseStrategy } from "../server/lab/strategy.mjs";
import { TEMPLATES } from "./fixtures/strategies.mjs";
import { closeTrade, newReplay, openTrade, replayEquity, stepReplay } from "../server/lab/replay.mjs";

const HOUR = 3_600_000;
const flat = (n = 150) => Array.from({ length: n }, (_, i) => ({ t: i * HOUR, o: 100, h: 100, l: 100, c: 100, v: 10 }));
const wavy = (n = 1500) => {
  let price = 100;
  return Array.from({ length: n }, (_, i) => {
    const o = price;
    price *= 1 + Math.sin(i / 17) * 0.006 + Math.sin(i * 1.9) * 0.004;
    return { t: i * HOUR, o, c: price, h: Math.max(o, price) * 1.002, l: Math.min(o, price) * 0.998, v: 10 + (i % 13) };
  });
};
const simple = (extra = {}) =>
  parseStrategy({
    name: "Test",
    side: "long",
    entry: [{ left: { source: "price" }, op: "above", right: { source: "value", n: 100 } }],
    exit: [],
    stopPct: 2,
    targetPct: 4,
    maxBars: 0,
    riskPct: 1,
    leverage: 5,
    ...extra,
  });
const near = (a, b, e = 1e-6) => assert.ok(Math.abs(a - b) < e, `${a} != ${b}`);

test("no indicator can see the future", () => {
  const bars = wavy(400);
  const full = createSeries(bars);
  const cut = createSeries(bars.slice(0, 250));
  for (const [source, { period }] of Object.entries(INDICATORS)) {
    const operand = { source, n: source === "value" ? 7 : (period ?? 0) };
    assert.deepEqual(full(operand).slice(0, 250), cut(operand), source);
  }
});

test("RSI extremes", () => {
  const up = Array.from({ length: 30 }, (_, i) => i + 1);
  assert.equal(rsi(up, 14).at(-1), 100);
  assert.equal(rsi([...up].reverse(), 14).at(-1), 0);
  assert.equal(rsi(new Array(30).fill(5), 14).at(-1), 50);
});

test("a signal fills at the next open, not the signal close", () => {
  const bars = flat();
  bars[50] = { ...bars[50], c: 101, h: 101 };
  bars[51] = { ...bars[51], o: 105, c: 105, h: 105, l: 105 };
  const [trade] = backtest(bars, simple()).trades.slice(-1);
  assert.equal(trade.openedAt, bars[51].t);
  near(trade.entry, 105 * (1 + SLIPPAGE));
});

test("risk sizing loses about the chosen percent at the stop", () => {
  const bars = flat();
  bars[50] = { ...bars[50], c: 101, h: 101 };
  bars[51] = { ...bars[51], l: 90 };
  const [trade] = backtest(bars, simple()).trades.slice(-1);
  assert.equal(trade.reason, "stop");
  assert.ok(trade.pct < -1 && trade.pct > -1.1, trade.pct);
});

test("stop wins when the target is in the same candle", () => {
  const bars = flat();
  bars[50] = { ...bars[50], c: 101, h: 101 };
  bars[51] = { ...bars[51], l: 90, h: 120 };
  assert.equal(backtest(bars, simple()).trades.at(-1).reason, "stop");
});

test("totals reconcile with trades", () => {
  for (const template of TEMPLATES) {
    const result = backtest(wavy(1200), parseStrategy(template));
    if (result.total.trades > 50) continue;
    near(
      START_EQUITY * (1 + result.total.returnPct / 100),
      START_EQUITY + result.trades.reduce((s, t) => s + t.pnl, 0),
      1e-5,
    );
  }
});

test("earlier and recent periods compound to the total", () => {
  for (const template of TEMPLATES) {
    const r = backtest(wavy(), parseStrategy(template));
    near((1 + r.earlier.returnPct / 100) * (1 + r.recent.returnPct / 100), 1 + r.total.returnPct / 100, 1e-9);
    assert.equal(r.earlier.trades + r.recent.trades, r.total.trades);
  }
});

test("no trades is not called a working strategy", () => {
  assert.equal(backtest(flat(), simple()).verdict, "none");
});

test("hostile strategies are refused", () => {
  const bad = [
    { stopPct: 0 },
    { stopPct: "2" },
    { riskPct: 100 },
    { leverage: 1.5 },
    { stopPct: 30, leverage: 5 },
    { entry: [] },
    { targetPct: NaN },
    { entry: [{ left: { source: "constructor" }, op: "above", right: { source: "price" } }] },
    { entry: [{ left: { source: "price" }, op: "__proto__", right: { source: "price" } }] },
    { entry: [{ left: { source: "sma", n: 1e7 }, op: "above", right: { source: "price" } }] },
  ];
  for (const change of bad) assert.throws(() => simple(change), JSON.stringify(change));
});

test("replay: stop, fees and manual close", () => {
  const bars = flat(400);
  let state = newReplay(bars, 0);
  state = openTrade(state, bars, { side: "long", riskPct: 1, stopPct: 2, targetPct: 4 });
  near(
    replayEquity(state, bars),
    START_EQUITY - state.position.fee - state.position.qty * (state.position.entry - 100),
  );
  bars[state.index + 1] = { ...bars[state.index + 1], l: 90 };
  state = stepReplay(state, bars);
  assert.equal(state.position, null);
  assert.equal(state.trades[0].reason, "stop");
  state = closeTrade(openTrade(state, bars, { side: "short", riskPct: 1, stopPct: 2, targetPct: 0 }), bars);
  near(state.cash, START_EQUITY + state.trades.reduce((sum, t) => sum + t.pnl, 0));
  assert.ok(state.trades[0].pnl < 0);
});

test("a from/to window limits trades, holding and dates but keeps indicator warm-up", () => {
  const DAY = 86_400_000;
  const days = wavy(1500).map((b, i) => ({ ...b, t: Date.UTC(2016, 0, 1) + i * DAY }));
  const trend = (extra = {}) =>
    parseStrategy({
      name: "Trend",
      side: "long",
      entry: [{ left: { source: "price" }, op: "above", right: { source: "sma", n: 50 } }],
      exit: [{ left: { source: "price" }, op: "below", right: { source: "sma", n: 50 } }],
      stopPct: 8,
      targetPct: 0,
      maxBars: 0,
      riskPct: 1,
      leverage: 1,
      ...extra,
    });
  const all = backtest(days, trend());
  const windowed = backtest(days, trend({ from: "2018-01-01", to: "2019-06-30" }));
  assert.equal(new Date(windowed.from).toISOString().slice(0, 10), "2018-01-01");
  assert.equal(new Date(windowed.to).toISOString().slice(0, 10), "2019-06-30");
  assert.ok(windowed.bars < all.bars);
  const first = days.find((b) => b.t >= Date.UTC(2018, 0, 1));
  const last = days.findLast((b) => b.t <= Date.UTC(2019, 5, 30, 23, 59));
  near(windowed.holdPct, (last.c / first.o - 1) * 100);
  for (const t of windowed.trades) assert.ok(t.openedAt >= first.t && t.closedAt <= last.t);

  assert.throws(() => trend({ from: "2020-13-01" }), /date like/);
  assert.throws(() => trend({ from: "2020-01-01", to: "2019-01-01" }), /before the end/);
  assert.throws(() => backtest(days, trend({ from: "2030-01-01" })), /date range/);
  assert.equal(trend({ from: "" }).from, undefined);
});
