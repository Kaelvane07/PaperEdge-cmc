import test from "node:test";
import assert from "node:assert/strict";
import { openDb } from "../server/db.mjs";
import { createWatcher, WATCH_LIMITS } from "../server/lab/watch.mjs";

const H = 60 * 60 * 1000;
const T0 = Date.UTC(2026, 10, 1);

const strategy = {
  name: "Breakout",
  side: "long",
  entry: [{ left: { source: "price", n: 0 }, op: "above", right: { source: "value", n: 100 } }],
  exit: [],
  stopPct: 2,
  targetPct: 4,
  maxBars: 0,
  riskPct: 1,
  leverage: 1,
};

function setup() {
  const db = openDb(":memory:");
  let closes = [];
  const market = {
    asset: async (id) => {
      if (!id.startsWith("c:")) throw new Error("Market not found");
      return { id, symbol: id.slice(2), products: ["spot", "perp"] };
    },
    feed: (a) => ({ src: "cmc", sym: a.symbol }),

    recent: async () => closes.map((c, i) => ({ t: T0 + i * H, o: c, h: c, l: c, c, v: 1 })),
  };
  const watcher = createWatcher({ db, market });

  const at = (i) => T0 + (i + 1) * H + 1000;
  return { db, watcher, setCloses: (c) => (closes = c), at };
}

test("alerts once when the entry rules start holding, then waits for them to reset", async () => {
  const { db, watcher, setCloses, at } = setup();
  setCloses([90, 95, 99]);
  const w = await watcher.create("u1", { strategy, tf: "1h", assets: ["c:BTC"] });
  assert.equal(w.active, true);

  await watcher.check(at(2));
  assert.equal(watcher.unread("u1"), 0);

  setCloses([90, 95, 99, 105]);
  await watcher.check(at(3));
  assert.equal(watcher.unread("u1"), 1);
  const [a] = watcher.alerts("u1");
  assert.equal(a.symbol, "BTC");
  assert.equal(a.price, 105);
  assert.equal(a.stop, 105 * 0.98);
  assert.ok(Math.abs(a.target - 105 * 1.04) < 1e-9);

  setCloses([90, 95, 99, 105, 110]);
  await watcher.check(at(4) + 6 * 60 * 1000);
  assert.equal(watcher.unread("u1"), 1);

  setCloses([90, 95, 99, 105, 110, 98, 101]);
  await watcher.check(at(6) + 12 * 60 * 1000);
  assert.equal(watcher.unread("u1"), 2);

  watcher.readAll("u1");
  assert.equal(watcher.unread("u1"), 0);
  assert.equal(db.mine("alert", "u1").length, 2);
});

test("paused strategies and other people's strategies stay quiet and private", async () => {
  const { watcher, setCloses, at } = setup();
  setCloses([90, 95]);
  const w = await watcher.create("u1", { strategy, tf: "1h", assets: ["c:BTC", "c:ETH"] });
  await watcher.check(at(1));
  await watcher.update("u1", w.id, { active: false });
  setCloses([90, 95, 120]);
  await watcher.check(at(2));
  assert.equal(watcher.unread("u1"), 0);
  await assert.rejects(() => watcher.update("u2", w.id, { active: true }), /not found/);
  assert.throws(() => watcher.remove("u2", w.id), /not found/);
  assert.equal(watcher.list("u2").length, 0);
  assert.equal(watcher.remove("u1", w.id).ok, true);
});

test("rejects bad input and too many strategies", async () => {
  const { watcher, setCloses } = setup();
  setCloses([90, 95, 99]);
  await assert.rejects(() => watcher.create("u1", { strategy, tf: "2m", assets: ["c:BTC"] }), /Pick 15m/);
  await assert.rejects(() => watcher.create("u1", { strategy, tf: "1h", assets: [] }), /Pick 1 to/);
  await assert.rejects(() =>
    watcher.create("u1", { strategy: { ...strategy, side: "up" }, tf: "1h", assets: ["c:BTC"] }),
  );

  const slow = {
    ...strategy,
    entry: [{ left: { source: "price", n: 0 }, op: "above", right: { source: "sma", n: 200 } }],
  };
  await assert.rejects(() => watcher.create("u1", { strategy: slow, tf: "1h", assets: ["c:BTC"] }), /too few/);
  for (let i = 0; i < WATCH_LIMITS.watches; i++) await watcher.create("u1", { strategy, tf: "1h", assets: ["c:BTC"] });
  await assert.rejects(() => watcher.create("u1", { strategy, tf: "1h", assets: ["c:BTC"] }), /up to/);
});
