import { randomBytes } from "node:crypto";
import { DAY, MIN, Oops, text } from "../util.mjs";
import { parseFees } from "../fees.mjs";
import { backtest } from "./backtest.mjs";
import { parseStrategy } from "./strategy.mjs";
import { runAgent } from "./agent.mjs";
import { trimForSentiment, withFearGreed } from "./sentiment.mjs";
import { SCAN_RANGES, analyzeChart } from "./chartScan.mjs";

const FRAMES = new Set(["15m", "1h", "4h", "1d"]);

export function createLab({ db, market, ai, monthlyCredit = 5, dailyGlobal = 20, portfolios = null }) {
  const running = new Set();

  async function history(id, tf) {
    if (!FRAMES.has(tf)) throw new Oops("Pick 15m, 1h, 4h or 1d");
    const asset = await market.asset(id);

    const feed = market.feed(asset, asset.products.includes("spot") ? "spot" : "perp");
    const [bars, readings] = await Promise.all([
      market.deepHistory(feed, tf),
      market.fearGreed ? market.fearGreed(1500).catch(() => []) : [],
    ]);
    return { asset, bars: withFearGreed(bars, readings, tf) };
  }

  async function run(input) {
    const strategy = parseStrategy(input.strategy);
    const { rate } = parseFees("backtest", input.fees);
    const { bars } = await history(input.asset, input.tf);
    const used = trimForSentiment(bars, strategy);
    if (used.length < 50) throw new Oops("Not enough Fear & Greed history for this test. Use 1d candles.");
    return { strategy, result: backtest(used, strategy, rate) };
  }

  const MICRO = 1_000_000;
  const usageKeys = (uid) => {
    const now = new Date();
    return {
      mine: `aicredit:${now.toISOString().slice(0, 7)}:${uid}`,
      everyone: `aispend:${Math.floor(now.getTime() / DAY)}`,
    };
  };
  const nextMonth = () => {
    const now = new Date();
    return Date.UTC(now.getUTCFullYear(), now.getUTCMonth() + 1, 1);
  };

  const leftPct = (uid) => {
    const used = uid ? (db.kvGet(usageKeys(uid).mine) ?? 0) : 0;
    return Math.max(0, Math.min(100, Math.floor(100 - (used / (monthlyCredit * MICRO)) * 100)));
  };

  function status(uid) {
    return { enabled: !!ai, leftPct: leftPct(uid), resets: nextMonth() };
  }

  function check(uid) {
    const { mine, everyone } = usageKeys(uid);
    if ((db.kvGet(mine) ?? 0) >= monthlyCredit * MICRO) {
      const when = new Date(nextMonth()).toLocaleDateString("en-US", {
        month: "long",
        day: "numeric",
        timeZone: "UTC",
      });
      throw new Oops(
        `You've used all of this month's AI credit. It resets on ${when}. Customizing results and Replay still work.`,
        429,
      );
    }
    if ((db.kvGet(everyone) ?? 0) >= dailyGlobal * MICRO)
      throw new Oops("The AI has reached today's limit. Try again tomorrow.", 429);
  }

  function charge(uid, dollars) {
    const micro = Math.ceil(Math.max(0, Number(dollars) || 0) * MICRO);
    if (!micro) return;
    const { mine, everyone } = usageKeys(uid);
    db.tx(() => {
      db.kvSet(mine, (db.kvGet(mine) ?? 0) + micro);
      db.kvSet(everyone, (db.kvGet(everyone) ?? 0) + micro);
    });
  }

  function previous(list) {
    return (Array.isArray(list) ? list.slice(0, 3) : []).flatMap((item) => {
      try {
        return [parseStrategy(item)];
      } catch {
        return [];
      }
    });
  }

  async function converse(uid, input, onStep) {
    if (!ai) throw new Oops("AI chat isn't switched on. Replay still works.", 503);
    if (input.consent !== true) throw new Oops("Allow sending your message to our AI provider first");
    const message = text(input.message, 1500);
    if (!message) throw new Oops("Ask something first");
    const { rate } = parseFees("backtest", input.fees);
    if (running.has(uid)) throw new Oops("Your last question is still running", 429);
    running.add(uid);
    try {
      const asset = input.asset ? await market.asset(input.asset) : null;

      check(uid);
      const earlier = (Array.isArray(input.earlier) ? input.earlier.slice(-8) : [])
        .map((m) => ({ role: m?.role === "assistant" ? "assistant" : "user", text: text(m?.text, 1500) }))
        .filter((m) => m.text);
      const out = await runAgent({
        ai,
        lab: { history },
        market,
        context: {
          ...(asset && { asset: input.asset, symbol: asset.symbol }),
          ...(portfolios && { portfolios: portfolios(uid).map((p) => ({ id: p.id, name: p.name })) }),
        },
        history: earlier,
        message,
        previous: previous(input.previous),
        fees: rate,
        rate,
        onStep,
        onCost: (dollars) => charge(uid, dollars),
      });

      const { usage: _usage, ...answer } = out;
      return { ...answer, leftPct: leftPct(uid) };
    } finally {
      running.delete(uid);
    }
  }

  const jobs = new Map();
  function chat(uid, input) {
    for (const [id, j] of jobs) if (Date.now() - j.at > 15 * MIN) jobs.delete(id);
    if (running.has(uid)) throw new Oops("Your last question is still running", 429);
    const id = randomBytes(12).toString("base64url");
    const job = { uid, at: Date.now(), status: "running", steps: [] };
    jobs.set(id, job);
    converse(uid, input, (step) => {
      const i = job.steps.findIndex((s) => s.id === step.id);
      if (i >= 0) job.steps[i] = step;
      else job.steps.push(step);
    }).then(
      (out) => Object.assign(job, { status: "done", ...out }),
      (err) => {
        if (!(err instanceof Oops)) console.error(`[ai] ${err.message}`);
        Object.assign(job, {
          status: "error",
          error: err instanceof Oops ? err.message : "Something went wrong. Try again.",
        });
      },
    );
    return { job: id };
  }
  function job(uid, id) {
    const j = jobs.get(id);
    if (!j || j.uid !== uid) throw new Oops("That answer has expired. Ask again.", 404);
    const { uid: _uid, at: _at, ...out } = j;
    return out;
  }

  async function scanMarket(input) {
    const tf = input?.tf;
    const ranges = Object.hasOwn(SCAN_RANGES, tf) ? SCAN_RANGES[tf] : null;
    if (!ranges) throw new Oops("Pick 1h, 4h or 1d candles");
    if (!Object.hasOwn(ranges, input?.range)) throw new Oops(`Pick a range: ${Object.keys(ranges).join(", ")}`);
    const asset = await market.asset(input?.asset);
    const feed = market.feed(asset, asset.products.includes("spot") ? "spot" : "perp");
    const bars = (await market.deepHistory(feed, tf)).slice(-ranges[input.range]);
    return {
      asset: { id: asset.id, symbol: asset.symbol, name: asset.name },
      range: input.range,
      bars: bars.map((b) => ({ t: b.t, o: b.o, h: b.h, l: b.l, c: b.c })),
      ...analyzeChart(bars, { tf }),
      at: Date.now(),
    };
  }

  return { history, run, status, chat, job, converse, scanMarket };
}
