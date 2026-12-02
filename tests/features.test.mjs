import test from "node:test";
import assert from "node:assert/strict";
import { openDb } from "../server/db.mjs";
import { createPaper } from "../server/paper/index.mjs";
import { createHoldings, valueLots } from "../server/holdings.mjs";
import { createBots, decide, levelsFor, productFor } from "../server/lab/bots.mjs";
import { analyzeChart, clusterLevels, SCAN_RANGES } from "../server/lab/chartScan.mjs";
import { runAgent, planFor, ASKS_BOT, tidyReply } from "../server/lab/agent.mjs";
import { createLab } from "../server/lab/service.mjs";
import { DAY } from "../server/util.mjs";

const near = (a, b, e = 1e-6) => assert.ok(Math.abs(a - b) < e, `${a} != ${b}`);
const iso = (ms) => new Date(ms).toISOString().slice(0, 10);

function walkBars(n, { start = 100, slope = 0, step = DAY } = {}) {
  const now = Math.floor(Date.now() / step) * step;
  return Array.from({ length: n }, (_, i) => {
    const c = start + slope * i + Math.sin(i / 5) * 2;
    return { t: now - (n - i) * step, o: c - 0.5, h: c + 1, l: c - 1, c, v: 10 };
  });
}

function world({ products = ["spot", "perp"] } = {}) {
  const db = openDb(":memory:");
  const uid = "u1";
  db.q("INSERT INTO users VALUES (?,?,?,?,?)").run(uid, "tester", "x", 100_000, 0);
  const s = { price: 100, bars: walkBars(120) };
  const now = () => ({ price: s.price, mark: s.price, fx: 1, open: true, at: Date.now() + 1000 });
  const market = {
    asset: async (id) => {
      if (!id) throw new Error("no id");
      return { id, symbol: "TST", name: "Test", kind: "crypto", rank: 5, products, maxLeverage: 20 };
    },
    feed: () => ({ src: "cmc", sym: "1", currency: "USD" }),
    price: async () => now(),
    execution: async () => now(),
    volatility: async () => 0.6,
    recent: async () => s.bars,
    deepHistory: async () => s.bars,
    history: async (_f, from) => ({ bars: [], until: from }),
    funding: async () => [],
    settlement: async () => s.price,
  };
  const paper = createPaper({ db, market });
  return { db, uid, s, market, paper };
}

test("holdings value lots with fees and split partial sells", async () => {
  const w = world();
  const h = createHoldings({ db: w.db, market: w.market });
  const lot = await h.add(w.uid, { asset: "c:TST", qty: 2, price: 50, date: "2025-01-02", fees: 4 });
  w.s.price = 80;
  let out = await h.list(w.uid);
  near(out.totals.cost, 104);
  near(out.totals.value, 160);
  near(out.totals.pnl, 56);
  near(out.allocation[0].share, 100);
  h.sell(w.uid, lot.id, { qty: 0.5, price: 90, date: "2025-03-01", fees: 1 });
  out = await h.list(w.uid);
  const open = out.lots.find((l) => !l.sold);
  const sold = out.lots.find((l) => l.sold);
  near(open.qty, 1.5);
  near(open.fees, 3);
  near(sold.qty, 0.5);
  near(sold.pnl, 0.5 * 90 - 1 - (0.5 * 50 + 1));
  near(out.totals.realized, sold.pnl);
  near(out.totals.cost, 1.5 * 50 + 3);
});

test("holdings reject bad input and look up the close on a date", async () => {
  const w = world();
  const h = createHoldings({ db: w.db, market: w.market });
  await assert.rejects(h.add(w.uid, { asset: "c:TST", qty: 1, price: 10, date: iso(Date.now() + 5 * DAY) }), /future/);
  await assert.rejects(h.add(w.uid, { asset: "c:TST", qty: 0, price: 10, date: "2025-01-01" }), /quantity/);
  const lot = await h.add(w.uid, { asset: "c:TST", qty: 1, price: 10, date: "2025-02-01" });
  assert.throws(() => h.sell(w.uid, lot.id, { price: 12, date: "2025-01-01" }), /on or after/);
  assert.throws(() => h.sell("other", lot.id, { price: 12, date: "2025-03-01" }), /not found/);
  const bar = w.s.bars[60];
  const found = await h.priceOn("c:TST", iso(bar.t));
  near(found.price, bar.c);
  assert.equal(found.source, "close");
});

test("valueLots marks unpriced lots without breaking totals", () => {
  const out = valueLots(
    [{ asset: "a", symbol: "A", name: "A", qty: 1, price: 10, fees: 0, date: "2025-01-01", sold: null }],
    new Map(),
  );
  assert.equal(out.totals.unpriced, 1);
  assert.equal(out.totals.value, 0);
  assert.equal(out.lots[0].pnl, null);
});

const breakout = (level, extra = {}) => ({
  name: "Breakout",
  side: "long",
  entry: [{ left: { source: "price", n: 0 }, op: "crosses_above", right: { source: "value", n: level } }],
  exit: [{ left: { source: "price", n: 0 }, op: "crosses_below", right: { source: "value", n: level - 10 } }],
  stopPct: 5,
  targetPct: 10,
  maxBars: 0,
  riskPct: 1,
  leverage: 1,
  ...extra,
});

test("bots pick the right product, levels and decisions", () => {
  const spotOnly = { symbol: "X", products: ["spot"] };
  assert.equal(productFor(spotOnly, { side: "long", leverage: 1 }), "spot");
  assert.throws(() => productFor(spotOnly, { side: "short", leverage: 1 }), /no perp/);
  assert.equal(productFor({ symbol: "Y", products: ["spot", "perp"] }, { side: "long", leverage: 3 }), "perp");
  const lv = levelsFor({ side: "short", stopPct: 5, targetPct: 10 }, 200);
  near(lv.sl, 210);
  near(lv.tp, 180);
  assert.equal(levelsFor({ side: "long", stopPct: 5, targetPct: 0 }, 100).tp, null);

  const bars = walkBars(40, { start: 100 });
  bars[38].c = 99;
  bars[39].c = 106;
  const bot = { strategy: breakout(105), position: null };
  assert.equal(decide(bot, bars).action, "open");
  assert.equal(decide(bot, bars.slice(0, 39)).action, "wait");
  bars[39].c = 80;
  assert.equal(decide({ ...bot, position: { id: "p" } }, bars, 3).action, "close");
  assert.equal(
    decide({ strategy: breakout(105, { maxBars: 2 }), position: { id: "p" } }, bars, 2).reason,
    "time limit",
  );
});

test("a bot opens on a fresh signal, sets stop and target, and records the close", async () => {
  const w = world();
  const bots = createBots({ db: w.db, market: w.market, paper: w.paper });
  const strategy = breakout(150);
  const made = await bots.create(w.uid, { asset: "c:TST", tf: "1d", amount: 1000, strategy, name: "Test bot" });
  assert.equal(made.product, "spot");
  assert.equal(made.log[0].kind, "start");
  await assert.rejects(bots.create(w.uid, { asset: "c:TST", tf: "1d", amount: 5, strategy }), /Amount/);
  const second = await bots.create(w.uid, { asset: "c:TST", tf: "1d", amount: 500, strategy, name: "Test bot" });
  assert.equal(second.name, "Test bot 2");
  bots.remove(w.uid, second.id);

  const next = w.s.bars.at(-1).t + DAY;
  w.s.bars = [...w.s.bars.slice(1), { t: next, o: 140, h: 156, l: 139, c: 155, v: 10 }];
  w.s.price = 155;
  const bot = w.db.get("bot", made.id);
  assert.equal(await bots.step(bot, w.s.bars), true);
  const [pos] = (await w.paper.portfolio(w.uid)).positions;
  assert.equal(pos.strategy, "Test bot");
  near(pos.sl, 155 * 0.95);
  near(pos.tp, 155 * 1.1);
  assert.equal(bot.log[0].kind, "open");
  assert.equal(await bots.step(bot, w.s.bars), false, "same candle is not traded twice");
  w.db.save(bot);

  w.s.price = 140;
  await w.paper.check();
  assert.equal((await w.paper.portfolio(w.uid)).positions.length, 0, "stop loss closed it");
  await bots.check(Date.now() + 2 * DAY);
  const after = bots.list(w.uid)[0];
  assert.equal(after.position, null);
  assert.equal(after.stats.trades, 1);
  assert.ok(after.stats.pnl < 0);
  assert.match(after.log.find((l) => l.kind === "close").text, /stop loss/);
});

test("bots are private and can be paused", async () => {
  const w = world();
  const bots = createBots({ db: w.db, market: w.market, paper: w.paper });
  const made = await bots.create(w.uid, { asset: "c:TST", tf: "1d", amount: 100, strategy: breakout(150) });
  assert.throws(() => bots.update("someone", made.id, { active: false }), /not found/);
  const paused = bots.update(w.uid, made.id, { active: false });
  assert.equal(paused.active, false);
  assert.equal(paused.log[0].kind, "pause");
  await assert.rejects(
    bots.create(w.uid, { asset: "c:TST", tf: "1d", amount: 100, strategy: breakout(150), portfolio: "nope" }),
    /Portfolio not found/,
  );
});

function shapeBars(n, fn) {
  const t0 = Date.UTC(2026, 0, 1);
  let prev = fn(0);
  return Array.from({ length: n }, (_, i) => {
    const c = fn(i);
    const o = prev;
    prev = c;
    return { t: t0 + i * DAY, o, h: Math.max(o, c) * 1.004, l: Math.min(o, c) * 0.996, c, v: 1 };
  });
}
const wave = (i, period) => Math.sin((i / period) * Math.PI * 2);

test("the chart reader finds an ascending triangle and its flat top", () => {
  const bars = shapeBars(120, (i) => {
    const floor = 80 + i * 0.22;
    const w = (wave(i, 20) + 1) / 2;
    return floor + (110 - floor) * w;
  });
  const out = analyzeChart(bars, { tf: "1d" });
  assert.equal(out.setup.shape, "ascending_triangle");
  const top = out.levels.find((l) => l.kind === "resistance");
  assert.ok(top && Math.abs(top.price - 110 * 1.004) / 110 < 0.02, "resistance sits on the flat top");
  assert.ok(top.touches >= 2);
});

test("the chart reader sees a downtrend and orders outcomes by chance", () => {
  const bars = shapeBars(150, (i) => 200 * Math.exp(-i * 0.004) * (1 + 0.04 * wave(i, 15)));
  const out = analyzeChart(bars, { tf: "1d" });
  assert.equal(out.trend.direction, "down");
  assert.ok(["downtrend", "channel_down", "falling_wedge"].includes(out.setup.shape), out.setup.shape);
  const chances = out.scenarios.map((s) => ({ high: 3, medium: 2, low: 1 })[s.chance]);
  assert.deepEqual(
    chances,
    [...chances].sort((a, b) => b - a),
  );
  assert.ok(out.scenarios.some((s) => s.bias === "down"));
  assert.ok(!out.scenarios.every((s) => s.chance === "high"));
});

test("the chart reader keeps levels on the right side of the price, with real targets", () => {
  const bars = shapeBars(100, (i) => 100 + 10 * wave(i, 25));
  const out = analyzeChart(bars, { tf: "4h" });
  assert.equal(out.trend.direction, "sideways");
  for (const l of out.levels) assert.ok(l.kind === "support" ? l.price < out.lastPrice : l.price > out.lastPrice);
  const levelPrices = out.levels.map((l) => l.price);
  for (const s of out.scenarios.filter((x) => x.bias !== "sideways"))
    assert.ok(levelPrices.includes(s.target), "targets are real levels");
  assert.ok(out.risk.atrPct > 0 && out.risk.warning.includes("%"));
  assert.ok(out.setup.summary.length > 20 && out.beginner.length >= 2);
  assert.throws(() => analyzeChart(bars.slice(0, 10)), /Not enough candles/);
});

test("nearby swing points merge into one level with a touch count", () => {
  const levels = clusterLevels(
    [
      { i: 1, price: 100 },
      { i: 5, price: 100.4 },
      { i: 9, price: 99.8 },
      { i: 12, price: 120 },
    ],
    1,
  );
  assert.equal(levels.length, 2);
  assert.equal(levels[0].touches, 3);
  assert.equal(levels[0].last, 9);
});

test("a market scan validates the candle size and range and returns that many candles", async () => {
  const w = world();
  w.s.bars = shapeBars(400, (i) => 100 + 10 * wave(i, 25));
  const lab = createLab({ db: w.db, market: w.market, ai: null });
  await assert.rejects(lab.scanMarket({ asset: "c:TST", tf: "15m", range: "3d" }), /1h, 4h or 1d/);
  await assert.rejects(lab.scanMarket({ asset: "c:TST", tf: "1d", range: "5y" }), /Pick a range/);
  const out = await lab.scanMarket({ asset: "c:TST", tf: "1d", range: "6m" });
  assert.equal(out.bars.length, SCAN_RANGES["1d"]["6m"]);
  assert.equal(out.asset.symbol, "TST");
  assert.ok(out.setup.shape && out.levels.length);
});

function scripted(steps) {
  let i = 0;
  return {
    converse: async () => {
      const s = steps[Math.min(i++, steps.length - 1)];
      return {
        stop_reason: s.tools ? "tool_use" : "end_turn",
        content: s.tools ?? [{ type: "text", text: s.text }],
        cost: 0,
      };
    },
    calls: () => i,
  };
}

test("the AI proposes a bot only for a strategy it tested, and nudges if it forgets", async () => {
  const bars = walkBars(300, { start: 100, slope: 0.2 });
  const lab = { history: async () => ({ asset: { symbol: "TST" }, bars }) };
  const market = { search: async () => [{ id: "c:TST", symbol: "TST", name: "Test", kind: "crypto" }] };
  const strategy = breakout(130);
  const ai = scripted([
    {
      tools: [
        {
          type: "tool_use",
          id: "a",
          name: "propose_bot",
          input: { ref: "r1", name: "x", portfolio: "main", amount: 50 },
        },
      ],
    },
    {
      tools: [
        {
          type: "tool_use",
          id: "b",
          name: "run_backtest",
          input: { market: "TST", timeframe: "1d", strategy, from: "", to: "" },
        },
      ],
    },
    { text: "Tested." },
    {
      tools: [
        {
          type: "tool_use",
          id: "c",
          name: "propose_bot",
          input: { ref: "r1", name: "TST bot", portfolio: "p2", amount: 5 },
        },
      ],
    },
    { text: "Here is the bot." },
  ]);
  const out = await runAgent({
    ai,
    lab,
    market,
    context: {
      portfolios: [
        { id: "main", name: "Main" },
        { id: "p2", name: "Swing" },
      ],
    },
    history: [],
    message: "Run a breakout on TST as a bot",
    previous: [],
    fees: 0.1,
    rate: 0.001,
  });
  assert.equal(out.tested.length, 1);
  assert.equal(out.proposals.length, 1);
  const [p] = out.proposals;
  assert.equal(p.portfolio, "p2");
  assert.equal(p.portfolioName, "Swing");
  assert.equal(p.amount, 1000, "an out-of-range amount falls back to $1,000");
  assert.equal(p.tf, "1d");
  assert.deepEqual(p.strategy.entry, strategy.entry);
  assert.equal(ai.calls(), 5, "nudged once to propose after testing");
  assert.ok(ASKS_BOT.test("set up a bot for this") && !ASKS_BOT.test("robotics stocks"));
  assert.match(planFor("let a bot trade it"), /BOT/);
});

test("AI replies never show an em dash", () => {
  assert.equal(tidyReply("Holding won \u2014 by a lot"), "Holding won, by a lot");
});
