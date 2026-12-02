import test from "node:test";
import assert from "node:assert/strict";
import { openDb, START_CASH } from "../server/db.mjs";
import { createPaper } from "../server/paper/index.mjs";
import { FEE_DEFAULTS, parseFees } from "../server/fees.mjs";
import { backtest } from "../server/lab/backtest.mjs";
import { createLab } from "../server/lab/service.mjs";
import { parseStrategy } from "../server/lab/strategy.mjs";
import { TEMPLATES } from "./fixtures/strategies.mjs";
import { newReplay, openTrade } from "../server/lab/replay.mjs";
import * as M from "../server/math.mjs";

const near = (a, b, e = 1e-6) => assert.ok(Math.abs(a - b) < e, `${a} != ${b}`);

function setup() {
  const db = openDb(":memory:");
  db.q("INSERT INTO users VALUES (?,?,?,?,?)").run("u", "tester", "x", START_CASH, 0);
  const s = { price: 100, settle: 100 };
  const now = () => ({ price: s.price, mark: s.price, fx: 1, open: true, at: Date.now() + 1000 });
  const market = {
    asset: async (id) => ({
      id,
      symbol: "TST",
      name: "Test",
      kind: "crypto",
      products: ["spot", "perp", "option"],
      maxLeverage: 100,
    }),
    feed: () => ({ src: "fut", sym: "TST", currency: "USD" }),
    price: async () => now(),
    execution: async () => now(),
    volatility: async () => 0.6,
    settlement: async () => s.settle,
  };
  const paper = createPaper({ db, market });
  const order = (input) => paper.place("u", { asset: "c:TST", side: "long", amount: 1000, ...input });
  const state = () => paper.portfolio("u");
  return { db, s, paper, order, state };
}

test("bad fees are refused, missing ones default", () => {
  for (const rate of [-0.01, 2.01, NaN, Infinity, "0.1", true, {}])
    assert.throws(() => parseFees("spot", { rate }), String(rate));
  for (const input of [null, [], "0.1"]) assert.throws(() => parseFees("spot", input));
  assert.deepEqual(parseFees("perp"), FEE_DEFAULTS.perp);
  assert.deepEqual(parseFees("perp", { taker: 0, junk: 9 }), { taker: 0, maker: 0.02 });
});

test("a 0% spot fee loses nothing on a flat round trip", async () => {
  const t = setup();
  await t.order({ kind: "spot", fees: { rate: 0 } });
  await t.paper.close("u", (await t.state()).positions[0].id);
  near((await t.state()).equity, START_CASH);
});

test("perp uses the custom taker fee on both sides", async () => {
  const t = setup();
  await t.order({ kind: "perp", leverage: 5, fees: { taker: 0.2, maker: 0 } });
  await t.paper.close("u", (await t.state()).positions[0].id);
  near((await t.state()).equity, START_CASH - 20);
});

test("a take profit pays the custom maker fee", async () => {
  const t = setup();
  await t.order({ kind: "perp", leverage: 5, tp: 110, fees: { taker: 0.1, maker: 0.01 } });
  t.s.price = 110;
  await t.paper.check();
  near((await t.state()).equity, START_CASH + 500 - 5 - 5500 * 0.0001);
});

test("maker above taker still reserves enough, and cancel refunds it", async () => {
  const t = setup();
  await t.order({ kind: "perp", type: "limit", price: 90, leverage: 5, fees: { taker: 0.01, maker: 1 } });
  near((await t.state()).cash, START_CASH - 1050);
  await t.paper.cancel("u", (await t.state()).orders[0].id);
  near((await t.state()).cash, START_CASH);
});

test("a waiting order keeps the fee it was placed with", async () => {
  const t = setup();
  await t.order({ kind: "perp", type: "limit", price: 90, leverage: 5, fees: { taker: 0.1, maker: 0.04 } });
  t.s.price = 89;
  await t.paper.check();
  near((await t.state()).cash, START_CASH - 1002);
});

test("spot lots bought at different fees blend", async () => {
  const t = setup();
  await t.order({ kind: "spot", fees: { rate: 0 } });
  await t.order({ kind: "spot", fees: { rate: 1 } });
  const [p] = t.db.all("pos");
  const second = 1000 / 1.01 / 100;
  near(p.fees.rate, (second * 0.01) / (10 + second));
});

test("selling uses the fee on the sell ticket, instant or waiting", async () => {
  const t = setup();
  await t.order({ kind: "spot", fees: { rate: 0 } });
  await t.order({ kind: "spot", side: "short", amount: 500, fees: { rate: 1 } });
  near((await t.state()).cash, START_CASH - 1000 + 495);
  await t.order({ kind: "spot", side: "short", type: "limit", price: 110, amount: 550, fees: { rate: 2 } });
  t.s.price = 110;
  await t.paper.check();
  near((await t.state()).cash, START_CASH - 1000 + 495 + 539);
});

test("options use the custom fee, capped at 10% of premium", async () => {
  near(M.optionFee(100, 10, 0.001), 0.1);
  near(M.optionFee(100, 0.5, 0.02), 0.05);
  const t = setup();
  const opt = { type: "call", strike: 100, expiry: M.expiries(Date.now())[2] };
  await t.order({ kind: "option", opt, fees: { rate: 0 } });
  near(t.db.all("pos")[0].margin, 1000);
});

test("positions saved before fees existed close at the defaults", async () => {
  const t = setup();
  await t.order({ kind: "perp", leverage: 5 });
  const { fees: _fees, ...old } = t.db.all("pos")[0];
  t.db.save(old);
  await t.paper.close("u", old.id);
  near((await t.state()).equity, START_CASH - 5);
});

const bars = Array.from({ length: 600 }, (_, i) => {
  const c = 100 + Math.sin(i / 9) * 6 + Math.sin(i / 2);
  return { t: i * 3_600_000, o: c, h: c + 0.6, l: c - 0.6, c, v: 10 };
});

test("a higher fee makes the same backtest worse", () => {
  const strategy = parseStrategy(TEMPLATES[0]);
  const [free, dear] = [backtest(bars, strategy, 0), backtest(bars, strategy, 0.5)];
  assert.ok(free.total.trades > 0);
  assert.ok(free.total.returnPct > dear.total.returnPct);
  assert.equal(dear.feePct, 0.5);
});

test("the backtest service validates the fee", async () => {
  const market = { asset: async () => ({ products: ["spot"] }), feed: () => ({}), deepHistory: async () => bars };
  const lab = createLab({ db: openDb(":memory:"), market, ai: null });
  const request = { asset: "c:TST", tf: "1h", strategy: TEMPLATES[0] };
  await assert.rejects(lab.run({ ...request, fees: { rate: 5 } }), /0% to 2%/);
  assert.equal((await lab.run({ ...request, fees: { rate: 0 } })).result.feePct, 0);
});

test("replay charges the chosen fee", () => {
  const order = { side: "long", riskPct: 1, stopPct: 2, targetPct: 0 };
  const state = newReplay(bars, 0);
  assert.equal(openTrade(state, bars, { ...order, feePct: 0 }).position.fee, 0);
  assert.ok(openTrade(state, bars, { ...order, feePct: 1 }).position.fee > 0);
  assert.equal(openTrade(state, bars, { ...order, feePct: 9 }).position, null);
});
