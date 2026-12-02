import test from "node:test";
import assert from "node:assert/strict";
import { PLAN_MESSAGE, getJson } from "../server/market/http.mjs";
import { createCmc } from "../server/market/cmc.mjs";
import { STREAM_PLAN_MESSAGE, createStream } from "../server/market/stream.mjs";

function memoryDb() {
  const kv = new Map();
  return { kvGet: (k) => kv.get(k), kvSet: (k, v) => kv.set(k, v) };
}

function mockFetch(handler) {
  const real = globalThis.fetch;
  const seen = [];
  globalThis.fetch = async (url) => {
    seen.push(String(url));
    const { status = 200, body = {} } = handler(String(url));
    return new Response(JSON.stringify(body), { status });
  };
  return { seen, restore: () => (globalThis.fetch = real) };
}

const quiet = (fn) => async () => {
  const real = console.error;
  console.error = () => {};
  try {
    await fn();
  } finally {
    console.error = real;
  }
};

test(
  "a CMC plan refusal becomes a clear plan error",
  quiet(async () => {
    const f = mockFetch(() => ({
      status: 403,
      body: { status: { error_code: 1006, error_message: "Your plan doesn't support this endpoint." } },
    }));
    try {
      await assert.rejects(getJson("https://pro-api.coinmarketcap.com/v5/x"), (err) => {
        assert.equal(err.plan, true);
        assert.equal(err.message, PLAN_MESSAGE);
        assert.equal(err.status, 503);
        return true;
      });
    } finally {
      f.restore();
    }
  }),
);

test(
  "a refused endpoint is not called again and saved data is not served",
  quiet(async () => {
    const f = mockFetch((url) =>
      url.includes("/v1/key/info")
        ? { body: { data: { plan: { credit_limit_monthly: 300_000 } } } }
        : { status: 403, body: { status: { error_message: "Plan" } } },
    );
    try {
      const db = memoryDb();
      db.kvSet("cmc:/v5/derivatives/liquidations/quotes/latest", { at: 0, data: { old: true } });
      const { cmc, blocked, calls } = createCmc({ db, key: "k", cached: (_k, _t, fn) => fn() });
      const path = "/v5/derivatives/liquidations/quotes/latest";
      assert.equal(await cmc(path, 60_000, 1, { optionalData: true }), null);
      assert.equal(await cmc(path, 60_000, 1, { optionalData: true }), null);
      assert.equal(f.seen.filter((u) => u.includes(path)).length, 1, "refused endpoint is not retried");
      assert.equal(blocked("/v5/derivatives"), true);
      assert.deepEqual(calls().refused, [path]);
      await assert.rejects(cmc("/v5/cryptocurrency/ohlcv/historical?id=1", 60_000, 1), { message: PLAN_MESSAGE });
    } finally {
      f.restore();
    }
  }),
);

test("the live stream pauses after repeated refused connections", () => {
  const db = memoryDb();
  let sock;
  let connects = 0;
  const realTimeout = globalThis.setTimeout;
  const timers = [];
  globalThis.setTimeout = (fn) => {
    timers.push(fn);
    return { unref() {} };
  };
  try {
    const stream = createStream({
      key: "k",
      db,
      log: {},
      socket: () => {
        connects++;
        return (sock = { send() {}, close() {} });
      },
    });
    stream.start();
    for (let i = 0; i < 5; i++) {
      sock.onclose();
      if (i < 4) timers.shift()();
    }
    const st = stream.status();
    assert.equal(st.paused, true);
    assert.equal(st.error, STREAM_PLAN_MESSAGE);
    assert.equal(connects, 5);
    stream.stop();
  } finally {
    globalThis.setTimeout = realTimeout;
  }
});
