import test from "node:test";
import assert from "node:assert/strict";
import { openDb } from "../server/db.mjs";
import { createPaper } from "../server/paper/index.mjs";
import { createSocial } from "../server/social.mjs";
import * as M from "../server/math.mjs";
import { DAY, MIN } from "../server/util.mjs";

const near = (a, b, e = 1e-6) => assert.ok(Math.abs(a - b) < e, `${a} != ${b}`);

function setup({ fx = 1 } = {}) {
  const db = openDb(":memory:");
  const uid = "u1";
  db.q("INSERT INTO users VALUES (?,?,?,?,?)").run(uid, "tester", "x", 10_000, 0);
  const s = { price: 100, open: true, bars: [], funding: [], settle: 100 };
  const now = () => ({ price: s.price, mark: s.price, fx, open: s.open, at: Date.now() + 1000 });
  const market = {
    asset: async (id) => ({
      id,
      symbol: "TST",
      name: "Test",
      kind: "crypto",
      rank: 5,
      products: ["spot", "perp", "option"],
      maxLeverage: 100,
    }),
    feed: () => ({ src: "fut", sym: "TST", currency: "USD" }),
    price: async () => now(),
    execution: async () => now(),
    volatility: async () => 0.6,
    history: async (_f, from) => (s.bars.length ? { bars: s.bars, until: Date.now() } : { bars: [], until: from }),
    funding: async () => s.funding,
    settlement: async () => s.settle,
  };
  const paper = createPaper({ db, market });
  const order = (input) => paper.place(uid, { asset: "c:TST", kind: "perp", side: "long", amount: 1000, ...input });
  const state = () => paper.portfolio(uid);
  const rewind = (type) => {
    for (const x of db.all(type)) db.save({ ...x, seen: Date.now() - 5 * MIN });
  };
  return { db, uid, s, market, paper, order, state, rewind };
}

test("Black-Scholes: put-call parity and a textbook value", () => {
  const c = M.optionPrice("call", 100, 100, 365 * DAY, 0.2);
  const p = M.optionPrice("put", 100, 100, 365 * DAY, 0.2);
  near(c, 7.9656, 0.001);
  near(c - p, 0);
  for (const k of [60, 90, 130])
    near(M.optionPrice("call", 100, k, 30 * DAY, 0.8) - M.optionPrice("put", 100, k, 30 * DAY, 0.8), 100 - k);
});

test("at the liquidation price, equity equals maintenance margin", () => {
  for (const side of ["long", "short"]) {
    for (const leverage of [2, 10, 100]) {
      const p = { side, entry: 100, qty: 10 * leverage, margin: 1000, leverage, fx: 1 };
      const x = M.liquidationPrice(p);
      near(1000 + (x - 100) * M.sign(side) * p.qty, p.qty * x * M.mmr(leverage));
    }
  }
});

test("spot round trip costs the fees", async () => {
  const t = setup();
  await t.order({ kind: "spot" });
  const [p] = (await t.state()).positions;
  near(p.qty, 1000 / 1.001 / 100);
  await t.paper.close(t.uid, p.id);
  near((await t.state()).equity, 9000 + p.qty * 100 * 0.999);
});

test("spot can't sell what isn't owned", async () => {
  const t = setup();
  await assert.rejects(t.order({ kind: "spot", side: "short" }), /don't own/);
});

test("spot max sell empties the holding", async () => {
  const t = setup();
  await t.order({ kind: "spot" });
  await t.order({ kind: "spot", side: "short", amount: 998.5 });
  assert.equal((await t.state()).positions.length, 0);
});

for (const [side, exit] of [
  ["long", 110],
  ["short", 90],
]) {
  test(`perp ${side} profit, net of both fees`, async () => {
    const t = setup();
    await t.order({ side, leverage: 5 });
    t.s.price = exit;
    const [p] = (await t.state()).positions;
    near(p.pnl, 500);
    await t.paper.close(t.uid, p.id);
    near((await t.state()).equity, 10000 + 500 - 2.5 - 50 * exit * 0.0005);
  });
}

test("foreign-currency positions settle in USD", async () => {
  const t = setup({ fx: 1 / 16000 });
  await t.order({ leverage: 2 });
  t.s.price = 105;
  near((await t.state()).positions[0].pnl, 100);
});

test("partial close leaves the proportional remainder", async () => {
  const t = setup();
  await t.order({ leverage: 4 });
  await t.paper.close(t.uid, (await t.state()).positions[0].id, 0.25);
  const [p] = (await t.state()).positions;
  near(p.qty, 30);
  near(p.margin, 750);
});

test("isolated liquidation loses the margin and no more", async () => {
  const t = setup();
  await t.order({ leverage: 10 });
  t.s.price = 50;
  await t.paper.check();
  const a = await t.state();
  near(a.equity, 10000 - 1000 - 5);
  assert.equal(a.trades[0].reason, "liquidated");
});

test("a stop closes before liquidation", async () => {
  const t = setup();
  await t.order({ leverage: 10, sl: 95 });
  t.rewind("pos");
  t.s.bars = [{ t: Date.now() - 2 * MIN, o: 99, h: 110, l: 80, c: 100 }];
  await t.paper.replay();
  const [trade] = (await t.state()).trades;
  assert.equal(trade.reason, "stop");
  assert.equal(trade.exit, 95);
});

test("a gap through liquidation can't be saved by a stop", () => {
  assert.equal(M.exitHit({ side: "long", sl: 95, liq: 90.4 }, { o: 85, h: 86, l: 84 }).reason, "liquidated");
});

test("limit order reserves cash, fills, and refunds the maker fee difference", async () => {
  const t = setup();
  await t.order({ type: "limit", price: 90, leverage: 5 });
  near((await t.state()).cash, 10000 - 1002.5);
  near((await t.state()).equity, 10000);
  t.s.price = 89;
  await t.paper.check();
  near((await t.state()).cash, 10000 - 1001);
});

test("cancel refunds exactly", async () => {
  const t = setup();
  await t.order({ type: "limit", price: 80 });
  await t.paper.cancel(t.uid, (await t.state()).orders[0].id);
  near((await t.state()).cash, 10000);
});

test("orders fill from candles missed during downtime", async () => {
  const t = setup();
  await t.order({ type: "limit", price: 90 });
  t.rewind("order");
  t.s.bars = [{ t: Date.now() - 2 * MIN, o: 100, h: 100, l: 88, c: 99 }];
  await t.paper.replay();
  assert.equal((await t.state()).positions[0].entry, 90);
});

test("closed market queues, then fills at the open", async () => {
  const t = setup();
  t.s.open = false;
  assert.equal(
    (await t.order({ kind: "option", opt: { type: "put", strike: 100, expiry: M.expiries(Date.now())[2] } })).status,
    "waiting",
  );
  await t.paper.check();
  assert.equal((await t.state()).positions.length, 0);
  t.s.open = true;
  await t.paper.check();
  assert.equal((await t.state()).positions[0].kind, "option");
});

for (const type of ["call", "put"]) {
  for (const side of ["long", "short"]) {
    for (const settle of [60, 100, 140]) {
      test(`${side} ${type} expiring at ${settle}`, async () => {
        const t = setup();
        await t.order({ kind: "option", side, opt: { type, strike: 100, expiry: M.expiries(Date.now())[2] } });
        const [p] = t.db.all("pos");
        const worth = Math.max(0, type === "call" ? settle - 100 : 100 - settle);
        const expected = Math.max(0, p.margin + (worth - p.entry) * M.sign(side) * p.qty);
        t.db.save({ ...p, opt: { ...p.opt, expiry: Date.now() - 1 } });
        t.s.settle = settle;
        await t.paper.check();
        near((await t.state()).cash, 9000 + expected);
      });
    }
  }
}

test("closing a cross loser doesn't create money", async () => {
  const t = setup();
  await t.order({ amount: 4500, leverage: 100, mode: "cross" });
  await t.order({ amount: 4500, leverage: 100, mode: "cross", side: "short" });
  t.s.price = 103;
  const before = await t.state();
  await t.paper.close(t.uid, before.positions.find((p) => p.side === "short").id);
  const after = await t.state();
  assert.ok(after.equity <= before.equity + 1e-6, `${after.equity} > ${before.equity}`);
  assert.equal(after.available, 0);
});

test("cross liquidation uses the whole balance, then floors at zero", async () => {
  const t = setup();
  await t.order({ leverage: 50, mode: "cross" });
  t.s.price = 95;
  await t.paper.check();
  assert.equal((await t.state()).positions.length, 1);
  t.s.price = 70;
  await t.paper.check();
  assert.equal((await t.state()).cash, 0);
});

test("parked orders can't shield cash from a cross loss", async () => {
  const t = setup();
  await t.order({ leverage: 50, mode: "cross" });
  await t.order({ amount: 8900, type: "limit", price: 1 });
  t.s.price = 70;
  await t.paper.check();
  await t.paper.check();
  assert.equal((await t.state()).equity, 0);
});

test("funding: longs pay a positive rate, once", async () => {
  const t = setup();
  await t.order({ leverage: 10 });
  const [p] = t.db.all("pos");
  t.s.funding = [{ fundingTime: p.fundedUntil + 1, markPrice: "100", fundingRate: "0.001" }];
  await t.paper.replay();
  await t.paper.replay();
  near(t.db.get("pos", p.id).funding, -10);
});

test("parallel orders can't overspend", async () => {
  const t = setup();
  const results = await Promise.allSettled(Array.from({ length: 5 }, () => t.order({ kind: "spot", amount: 4000 })));
  assert.equal(results.filter((r) => r.status === "fulfilled").length, 2);
  near((await t.state()).cash, 2000);
});

test("double close pays once", async () => {
  const t = setup();
  await t.order({});
  const id = (await t.state()).positions[0].id;
  const results = await Promise.allSettled([t.paper.close(t.uid, id), t.paper.close(t.uid, id)]);
  assert.equal(results.filter((r) => r.status === "fulfilled").length, 1);
});

test("bad input and other users' positions are refused", async () => {
  const t = setup();
  for (const bad of [
    { amount: -5 },
    { amount: "Infinity" },
    { leverage: 1.5 },
    { leverage: 500 },
    { amount: 999999 },
    { sl: 120 },
    { tp: 90 },
  ])
    await assert.rejects(t.order(bad));
  await t.order({});
  await assert.rejects(t.paper.close("someone-else", (await t.state()).positions[0].id));
});

test("a thesis stamps the server price and freezes at its target", async () => {
  const t = setup();
  const social = createSocial({ db: t.db, market: t.market });
  await social.create(t.uid, {
    body: "up",
    asset: "c:TST",
    side: "long",
    purpose: "opinion",
    interest: "none",
    target: 120,
    entry: 1,
  });
  let [post] = social.feed(t.uid, {});
  assert.equal(post.call.entry, 100);
  near(post.call.upside, 20);
  t.s.price = 125;
  await social.check();
  t.s.price = 50;
  await social.check();
  [post] = social.feed(t.uid, {});
  assert.equal(post.call.status, "target");
  near(post.call.move, 20);
});

test("a short thesis gains when price falls", async () => {
  const t = setup();
  const social = createSocial({ db: t.db, market: t.market });
  await social.create(t.uid, { body: "down", asset: "c:TST", side: "short", purpose: "opinion", interest: "none" });
  t.s.price = 90;
  await social.check();
  near(social.feed(t.uid, {})[0].call.move, 10);
});

test("old calls can't be deleted", async () => {
  const t = setup();
  const social = createSocial({ db: t.db, market: t.market });
  const post = await social.create(t.uid, {
    body: "up",
    asset: "c:TST",
    side: "long",
    purpose: "opinion",
    interest: "none",
  });
  t.db.q("UPDATE items SET created=? WHERE id=?").run(Date.now() - 3 * MIN, post.id);
  assert.throws(() => social.remove(t.uid, post.id), /can't be deleted/);
});
