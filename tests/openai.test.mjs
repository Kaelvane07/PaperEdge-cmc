import test from "node:test";
import assert from "node:assert/strict";
import { openDb } from "../server/db.mjs";
import { createOpenAi, costOf, fromOpenAi, toOpenAi } from "../server/lab/openai.mjs";
import { createLab } from "../server/lab/service.mjs";
import { planFor, tidyReply } from "../server/lab/agent.mjs";

const strategy = (n) => ({
  name: `SMA ${n}`,
  side: "long",
  entry: [{ left: { source: "price", n: 0 }, op: "above", right: { source: "sma", n } }],
  exit: [{ left: { source: "price", n: 0 }, op: "below", right: { source: "sma", n } }],
  stopPct: 5,
  targetPct: 0,
  maxBars: 0,
  riskPct: 1,
  leverage: 1,
});
const call = (name, args) => ({
  finish_reason: "tool_calls",
  message: {
    content: null,
    tool_calls: [
      { id: `call_${Math.random()}`, type: "function", function: { name, arguments: JSON.stringify(args) } },
    ],
  },
});
const answer = (text) => ({ finish_reason: "stop", message: { content: text } });

function setup(choices, { bars = 300 } = {}) {
  const requests = [];
  const fetchImpl = async (_url, init) => {
    requests.push(JSON.parse(init.body));
    const next = choices.shift() ?? answer("done");
    return {
      ok: true,
      status: 200,
      json: async () => ({ choices: [next], usage: { prompt_tokens: 1000, completion_tokens: 100 } }),
    };
  };
  const list = Array.from({ length: bars }, (_, i) => {
    const c = 100 + Math.sin(i / 8) * 8 + i / 20;
    return { t: i * 3_600_000, o: c, h: c + 1, l: c - 1, c, v: 5 };
  });
  const market = {
    asset: async () => ({ symbol: "TST", kind: "crypto", products: ["spot"] }),
    feed: () => ({}),
    deepHistory: async () => list,
    search: async () => [{ id: "c:TST", symbol: "TST", name: "Test", kind: "crypto" }],
  };
  const ai = createOpenAi({ apiKey: "sk-test", model: "gpt-5-mini", fetchImpl });
  const lab = createLab({ db: openDb(":memory:"), market, ai });
  const ask = (message, tf = "1h") =>
    lab.converse("u1", { asset: "c:TST", tf, message, consent: true, fees: { rate: 0.05 } });
  return { requests, ask, lab };
}

test("translates tools and messages both ways", () => {
  const { messages, tools } = toOpenAi({
    system: "sys",
    tools: [{ name: "get_price", description: "d", input_schema: { type: "object", properties: {} } }],
    messages: [
      { role: "user", content: "hi" },
      {
        role: "assistant",
        content: [
          { type: "text", text: "checking" },
          { type: "tool_use", id: "a1", name: "get_price", input: { market: "c:BTC" } },
        ],
      },
      {
        role: "user",
        content: [
          { type: "tool_result", tool_use_id: "a1", content: "oops", is_error: true },
          { type: "text", text: "last round" },
        ],
      },
    ],
  });
  assert.deepEqual(
    messages.map((m) => m.role),
    ["system", "user", "assistant", "tool", "user"],
  );
  assert.equal(messages[2].tool_calls[0].function.arguments, '{"market":"c:BTC"}');
  assert.equal(messages[3].content, "ERROR: oops");
  assert.equal(tools[0].function.strict, true);

  const back = fromOpenAi(call("get_price", { market: "c:ETH" }));
  assert.equal(back.stop_reason, "tool_use");
  assert.deepEqual(back.content[0].input, { market: "c:ETH" });
  assert.equal(fromOpenAi({ finish_reason: "stop", message: { refusal: "no" } }).stop_reason, "refusal");
  assert.equal(fromOpenAi({ finish_reason: "length", message: { content: "cut" } }).stop_reason, "max_tokens");
  assert.ok(Math.abs(costOf("gpt-5-mini", { prompt_tokens: 1_000_000, completion_tokens: 0 }) - 0.25) < 1e-9);
});

test("runs a backtest through OpenAI and returns the card, cost (server side only) and a tidy reply", async () => {
  const { ask, requests, lab } = setup([
    call("run_backtest", { market: "c:TST", timeframe: "1h", strategy: strategy(20) }),
    answer("## Result\n| Return | 5% |\n|---|---|\nIt held up."),
  ]);
  const out = await ask("test a 20 hour trend");
  assert.equal(out.tested.length, 1);
  assert.equal(out.reply, "Result\n- Return, 5%\nIt held up.");

  assert.equal(out.usage, undefined);
  assert.ok(out.leftPct < 100 || lab.status("u1").leftPct <= 100);
  assert.ok(!JSON.stringify(out).includes("cost"));

  const first = requests[0].messages.at(-1).content;
  assert.match(first, /Today: \d{4}-\d{2}-\d{2}/);
  assert.match(first, /Suggested plan: this asks to TEST/);
  assert.equal(requests[0].reasoning_effort, "low");
});

test("a period too long for the history is refused with a hint, without using up a backtest", async () => {
  const { ask, requests } = setup(
    [
      call("run_backtest", { market: "c:TST", timeframe: "4h", strategy: strategy(200) }),
      call("run_backtest", { market: "c:TST", timeframe: "4h", strategy: strategy(20) }),
      answer("Done."),
    ],
    { bars: 175 },
  );
  const out = await ask("test a 200 period trend", "4h");
  const toolReply = requests[1].messages.find((m) => m.role === "tool").content;
  assert.match(toolReply, /^ERROR: 4h has only 175 candles here, too few for a period of 200\. Use 1d/);
  assert.equal(out.tested.length, 1);
});

test("asked to test but answered without testing: sent back once", async () => {
  const { ask, requests } = setup([
    answer("RSI usually works."),
    call("run_backtest", { market: "c:TST", timeframe: "1h", strategy: strategy(14) }),
    answer("Tested it."),
  ]);
  const out = await ask("does buying RSI dips work?");
  assert.equal(out.tested.length, 1);
  assert.equal(out.reply, "Tested it.");
  assert.match(requests[1].messages.at(-1).content, /You answered without running a backtest/);
});

test("plans by question type, and newer models get reasoning off with tools", async () => {
  assert.match(planFor("what's the btc price"), /PRICE/);
  assert.match(planFor("which weekday is best"), /STATS/);
  assert.match(planFor("coba strategi breakout"), /TEST/);
  assert.equal(tidyReply("# Hi\n\n\n\nthere"), "Hi\n\nthere");

  const bodies = [];
  const ai = createOpenAi({
    apiKey: "sk-test",
    model: "gpt-5.4-mini",
    fetchImpl: async (_u, init) => {
      bodies.push(JSON.parse(init.body));
      return { ok: true, status: 200, json: async () => ({ choices: [answer("ok")] }) };
    },
  });
  await ai.converse({ system: "s", tools: [], messages: [{ role: "user", content: "hi" }] });
  assert.equal(bodies[0].reasoning_effort, "none");
});

test("a rejected key and rate limits become friendly errors", async () => {
  for (const [status, re] of [
    [401, /isn't set up correctly/],
    [429, /busy/],
    [500, /had a problem/],
  ]) {
    const ai = createOpenAi({
      apiKey: "sk-test",
      fetchImpl: async () => ({ ok: false, status, json: async () => ({ error: { message: "x" } }) }),
    });
    await assert.rejects(
      () => ai.converse({ system: "s", tools: [], messages: [{ role: "user", content: "hi" }] }),
      re,
    );
  }
  assert.equal(createOpenAi({ apiKey: "" }), null);
});
