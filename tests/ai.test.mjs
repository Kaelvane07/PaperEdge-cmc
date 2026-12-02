import test from "node:test";
import assert from "node:assert/strict";
import { createServer } from "node:http";
import { openDb } from "../server/db.mjs";
import { createAi } from "../server/lab/ai.mjs";
import { createLab } from "../server/lab/service.mjs";
import { AGENT_LIMITS, priceStats } from "../server/lab/agent.mjs";
import { TEMPLATES } from "./fixtures/strategies.mjs";

const toolUse = (calls) => ({
  stop: "tool_use",
  content: calls.map(([name, input], i) => ({ type: "tool_use", id: `toolu_${Date.now()}_${i}`, name, input })),
});
const say = (text) => ({ content: [{ type: "text", text }] });
const backtestCall = (strategy) => ["run_backtest", { market: "c:TST", timeframe: "1h", strategy }];

async function setup(t, answers, limits = {}) {
  const requests = [];
  const server = createServer(async (req, res) => {
    let raw = "";
    for await (const chunk of req) raw += chunk;
    requests.push({ headers: req.headers, body: JSON.parse(raw) });
    const next = typeof answers === "function" ? answers() : answers.shift();
    const { status = 200, content = [], stop = "end_turn" } = next ?? { status: 500 };
    res.writeHead(status, { "content-type": "application/json", "x-should-retry": "false" });
    res.end(
      JSON.stringify(
        status === 200
          ? {
              id: "msg_test",
              type: "message",
              role: "assistant",
              model: "test-model",
              content,
              stop_reason: stop,
              usage: { input_tokens: 1, output_tokens: 1 },
            }
          : { type: "error", error: { type: "api_error", message: "failed" } },
      ),
    );
  });
  await new Promise((done) => server.listen(0, "127.0.0.1", done));
  t.after(() => {
    server.closeAllConnections();
    server.close();
  });
  const bars = Array.from({ length: 300 }, (_, i) => {
    const c = 100 + Math.sin(i / 8) * 8;
    return { t: i * 3_600_000, o: c, h: c + 1, l: c - 1, c, v: 5 };
  });
  const market = {
    asset: async () => ({ symbol: "TST", kind: "crypto", products: ["spot"] }),
    feed: () => ({}),
    deepHistory: async () => bars,
    search: async (q) => [{ id: "c:TST", symbol: "TST", name: `Test ${q}`, kind: "crypto" }],
    quote: async () => ({ asset: { symbol: "TST" }, price: 101.5, currency: "USD", change: 1.2, open: true, at: 0 }),
  };
  const ai = createAi({
    apiKey: "test-key",
    model: "test-model",
    baseURL: `http://127.0.0.1:${server.address().port}`,
  });
  const lab = createLab({ db: openDb(":memory:"), market, ai, ...limits });
  const ask = (extra) =>
    lab.converse(
      "private-user-id",
      { asset: "c:TST", tf: "1h", message: "trend idea", consent: true, ...extra },
      () => {},
    );
  return { requests, ask, lab };
}

test("the agent runs tools and backtests; requests are well formed and carry no identity", async (t) => {
  const { requests, ask } = await setup(t, [
    toolUse([["get_price", { market: "TST" }], backtestCall(TEMPLATES[0])]),
    say("Trend held up, but few trades."),
  ]);
  const out = await ask();
  assert.equal(out.tested.length, 1);
  assert.equal(out.tested[0].symbol, "TST");
  assert.equal(out.reply, "Trend held up, but few trades.");
  const [first, second] = requests;
  assert.equal(first.body.model, "test-model");
  assert.equal(first.body.fallbacks, "default");
  assert.match(first.headers["anthropic-beta"], /server-side-fallback-2026-07-01/);
  assert.equal(first.body.system[0].cache_control.type, "ephemeral");
  assert.ok(first.body.tools.every((tool) => tool.strict === true && tool.input_schema.additionalProperties === false));
  for (const banned of ["temperature", "thinking", "tool_choice"]) assert.equal(first.body[banned], undefined, banned);
  const results = second.body.messages.at(-1).content;
  assert.equal(results.length, 2);
  assert.ok(results.every((r) => r.type === "tool_result" && !r.is_error));
  assert.match(results[0].content, /101.5/);
  assert.ok(!JSON.stringify(requests.map((r) => r.body)).includes("private-user-id"));
});

test("invalid strategies are reported back to the model and skipped", async (t) => {
  const { requests, ask } = await setup(t, [toolUse([backtestCall({ ...TEMPLATES[0], riskPct: 900 })]), say("Fixed.")]);
  const out = await ask();
  assert.equal(out.tested.length, 0);
  assert.equal(out.skipped.length, 1);
  assert.equal(requests[1].body.messages.at(-1).content[0].is_error, true);
});

test("tool rounds and backtests per message are capped", async (t) => {
  const always = () => toolUse([["get_price", { market: "TST" }]]);
  const { requests, ask } = await setup(t, always);
  await ask();
  assert.equal(requests.length, AGENT_LIMITS.rounds + 1);

  const many = Array.from({ length: AGENT_LIMITS.backtests + 2 }, () => backtestCall(TEMPLATES[0]));
  const { ask: ask2 } = await setup(t, [toolUse(many), say("Done.")]);
  assert.equal((await ask2()).tested.length, AGENT_LIMITS.backtests);
});

test("a refusal becomes a clear error", async (t) => {
  const { ask } = await setup(t, [{ stop: "refusal" }]);
  await assert.rejects(ask(), /couldn't help/);
});

test("no consent means no request", async (t) => {
  const { ask, requests } = await setup(t, []);
  await assert.rejects(ask({ consent: false }), /our AI provider/);
  assert.equal(requests.length, 0);
});

test("the monthly AI credit is charged by real cost and stops spending when used up", async (t) => {
  const { ask, requests } = await setup(t, [say("One.")], { monthlyCredit: 0.00002 });
  await ask();
  await assert.rejects(ask(), /this month's AI credit/);
  assert.equal(requests.length, 1);
});

test("a job is readable only by the person who started it", async (t) => {
  const { lab } = await setup(t, [
    toolUse([["price_stats", { market: "TST", timeframe: "1h", group_by: "hour" }]]),
    say("Hours vary."),
  ]);
  const { job } = lab.chat("owner", { asset: "c:TST", tf: "1h", message: "best hour?", consent: true });
  assert.throws(() => lab.job("someone-else", job), /expired/);
  let state;
  for (let i = 0; i < 100; i++) {
    state = lab.job("owner", job);
    if (state.status !== "running") break;
    await new Promise((r) => setTimeout(r, 20));
  }
  assert.equal(state.status, "done");
  assert.equal(state.reply, "Hours vary.");
  assert.equal(state.steps[0].status, "done");
  assert.match(state.steps[0].label, /by hour/);
});

test("price statistics", () => {
  const day = 86_400_000;
  const bars = [
    { t: Date.UTC(2024, 0, 1), o: 100, h: 110, l: 95, c: 108, v: 1 },
    { t: Date.UTC(2024, 0, 2), o: 108, h: 109, l: 90, c: 92, v: 1 },
    { t: Date.UTC(2025, 0, 1), o: 92, h: 130, l: 91, c: 120, v: 1 },
  ];
  const s = priceStats(bars, "year");
  assert.equal(s.candles, 3);
  assert.equal(s.upPct, 66.7);
  assert.equal(s.changePct, 20);
  assert.equal(s.maxDrawdownPct, 14.8);
  assert.equal(s.highest.price, 130);
  assert.deepEqual(
    s.groups.map((g) => [g.group, g.candles]),
    [
      ["2024", 2],
      ["2025", 1],
    ],
  );
  assert.ok(day);
});

test("a buy-and-hold follow-up on a strategy on screen isn't routed to compare_markets", async () => {
  const { planFor } = await import("../server/lab/agent.mjs");
  const onScreen = [{ name: "50-day trend" }];
  assert.match(planFor("make chart comparison if just buy and hold", onScreen), /FOLLOW-UP/);
  assert.match(planFor("make chart comparison if just buy and hold", []), /BUY AND HOLD/);
  assert.match(
    planFor("i need you back test for $PUMP if buy and hold from earliest possible date", []),
    /BUY AND HOLD/,
  );
  assert.match(planFor("buy and hold but sell when RSI is above 70", []), /TEST an idea/);
  assert.match(planFor("compare BTC vs ETH", onScreen), /COMPARE/);
});
