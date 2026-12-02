import { randomBytes, randomUUID } from "node:crypto";
import { DAY, MIN, Oops } from "./util.mjs";
import { LEGAL_VERSION } from "./config.mjs";
import { entrySignal, exitSignal } from "./lab/backtest.mjs";

const COINS = ["BTC", "ETH", "SOL", "XRP", "DOGE"];
const TRADES = 48;
const STEADY_TRADES = 40;
const NOTIONAL = 1000;
const FEE = 0.001;

function rng(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a * 1664525 + 1013904223) >>> 0;
    return a / 4294967296;
  };
}

export function buildDemoTrades(series, seed = 42) {
  const rand = rng(seed);
  const out = [];
  const coins = [...series.keys()];
  let guard = 0;
  while (out.length < TRADES && guard++ < 5000) {
    const symbol = coins[Math.floor(rand() * coins.length)];
    const bars = series.get(symbol);
    if (!bars || bars.length < 60) continue;
    const i = 30 + Math.floor(rand() * (bars.length - 35));
    const move = (bars[i - 1].c - bars[i - 4].c) / bars[i - 4].c;
    const chase = Math.abs(move) > 0.06;
    if (!chase && rand() < 0.55) continue;
    const side = chase ? (move > 0 ? "long" : "short") : rand() < 0.7 ? "long" : "short";
    const hold = 1 + Math.floor(rand() * 3);
    const openAt = bars[i].t + Math.floor(rand() * 20) * 60 * MIN;
    const entry = bars[i].o;
    const exitBar = bars[Math.min(bars.length - 1, i + hold)];
    const exit = exitBar.c;
    const qty = NOTIONAL / entry;
    const sign = side === "long" ? 1 : -1;
    const fees = NOTIONAL * FEE * 2;
    out.push({
      symbol: `${symbol}USDT`,
      side,
      open: openAt,
      close: Math.max(openAt + 60 * MIN, exitBar.t + DAY - 2 * 60 * MIN),
      entry,
      exit,
      qty,
      fees: Math.round(fees * 100) / 100,
      pnl: Math.round((sign * (exit - entry) * qty - fees) * 100) / 100,
    });
  }
  return out.sort((a, b) => a.open - b.open);
}

export function buildSteadyTrades(series, seed = 7) {
  const rand = rng(seed);
  const out = [];
  const coins = [...series.keys()];
  let guard = 0;
  const busy = new Map();
  while (out.length < STEADY_TRADES && guard++ < 8000) {
    const symbol = coins[Math.floor(rand() * coins.length)];
    const bars = series.get(symbol);
    if (!bars || bars.length < 80) continue;
    const i = 55 + Math.floor(rand() * (bars.length - 66));
    const avg = bars.slice(i - 50, i).reduce((sum, b) => sum + b.c, 0) / 50;
    const prev = bars[i - 1].c;
    const dip = (prev - bars[i - 4].c) / bars[i - 4].c;
    let side = null;
    if (prev > avg && dip < -0.02) side = "long";
    else if (prev < avg && dip > 0.02) side = "short";
    if (!side) continue;
    const hold = 4 + Math.floor(rand() * 6);
    const entry = bars[i].o;
    const sign = side === "long" ? 1 : -1;
    let j = i;
    while (j < Math.min(bars.length - 1, i + hold)) {
      j++;
      if ((sign * (bars[j].c - entry)) / entry < -0.06) break;
    }
    if ((busy.get(symbol) ?? []).some(([from, to]) => i - 1 <= to && j + 1 >= from)) continue;
    const exitBar = bars[j];
    const exit = exitBar.c;
    const qty = NOTIONAL / entry;
    const fees = NOTIONAL * FEE * 2;
    const openAt = bars[i].t + (2 + Math.floor(rand() * 10)) * 60 * MIN;
    busy.set(symbol, [...(busy.get(symbol) ?? []), [i - 1, j + 1]]);
    out.push({
      symbol: `${symbol}USDT`,
      side,
      open: openAt,
      close: Math.max(openAt + 60 * MIN, exitBar.t + DAY - 3 * 60 * MIN),
      entry,
      exit,
      qty,
      fees: Math.round(fees * 100) / 100,
      pnl: Math.round((sign * (exit - entry) * qty - fees) * 100) / 100,
    });
  }
  return out.sort((a, b) => a.open - b.open);
}

export const DEMO_TRADERS = {
  chaser: { name: "Demo trader: Chaser", build: buildDemoTrades },
  steady: { name: "Demo trader: Steady", build: buildSteadyTrades },
};

export const DEMO_WATCHES = [
  {
    name: "50-day trend",
    tf: "1d",
    assets: ["c:BTC", "c:ETH", "c:SOL"],
    strategy: {
      name: "50-day trend",
      side: "long",
      entry: [{ left: { source: "price", n: 0 }, op: "crosses_above", right: { source: "sma", n: 50 } }],
      exit: [{ left: { source: "price", n: 0 }, op: "crosses_below", right: { source: "sma", n: 50 } }],
      stopPct: 8,
      targetPct: 0,
      maxBars: 0,
      riskPct: 1,
      leverage: 1,
    },
  },
  {
    name: "RSI dip buy",
    tf: "1d",
    assets: ["c:BTC", "c:ETH"],
    strategy: {
      name: "RSI dip buy",
      side: "long",
      entry: [{ left: { source: "rsi", n: 14 }, op: "crosses_above", right: { source: "value", n: 35 } }],
      exit: [{ left: { source: "rsi", n: 14 }, op: "crosses_above", right: { source: "value", n: 65 } }],
      stopPct: 6,
      targetPct: 12,
      maxBars: 20,
      riskPct: 1,
      leverage: 1,
    },
  },
];

const DEMO_ORDERS = [
  { asset: "c:ETH", kind: "perp", side: "long", amount: 5000, strategy: "50-day trend" },
  { asset: "c:BTC", kind: "spot", side: "long", amount: 10000, strategy: "RSI dip buy" },
  { asset: "c:SOL", kind: "perp", side: "short", amount: 2000, strategy: "Fade the pump" },
];
const EXAMPLE_ALERTS = 4;

export const DEMO_HOLDINGS = [
  { asset: "c:BTC", qty: 0.05, daysAgo: 320, fees: 3 },
  { asset: "c:ETH", qty: 1.5, daysAgo: 210, fees: 2.5 },
  { asset: "c:SOL", qty: 25, daysAgo: 95, fees: 1.5 },
  { asset: "c:ETH", qty: 0.8, daysAgo: 260, fees: 1.2, soldDaysAgo: 70 },
];
export const DEMO_BOT = {
  name: "BTC trend bot",
  asset: "c:BTC",
  tf: "1d",
  amount: 2000,
  strategy: DEMO_WATCHES[0].strategy,
};
const dayAgo = (n) => new Date(Date.now() - n * DAY).toISOString().slice(0, 10);

export function createDemo({
  db,
  market,
  auth,
  cached,
  enabled,
  paper = null,
  watcher = null,
  holdings = null,
  bots = null,
}) {
  async function trades(trader = "chaser") {
    const pick = Object.hasOwn(DEMO_TRADERS, trader) ? trader : "chaser";
    return cached(`demo:trades:${pick}`, 60 * MIN, async () => {
      const series = new Map();
      let planError = null;
      const skip = (err) => {
        if (err?.plan) planError = err;
        return null;
      };
      await Promise.all(
        COINS.map(async (s) => {
          const a = await market.asset(`c:${s}`).catch(skip);
          if (!a) return;
          const bars = await market.candles(market.feed(a, "spot"), "1d").catch(skip);
          if (bars?.length) series.set(s, bars.filter((b) => b.t + DAY <= Date.now()).slice(-220));
        }),
      );
      if (!series.size && planError) throw planError;
      if (!series.size) throw new Oops("Market data is unavailable right now. Try again in a minute.", 503);
      return {
        trader: pick,
        name: DEMO_TRADERS[pick].name,
        trades: DEMO_TRADERS[pick].build(series),
        coins: [...series.keys()],
      };
    });
  }

  async function exampleAlerts(uid, watch) {
    const found = [];
    for (const ref of watch.assets) {
      const a = await market.asset(ref.id).catch(() => null);
      if (!a) continue;
      const bars = await market.candles(market.feed(a, "spot"), "1d").catch(() => null);
      if (!bars?.length) continue;
      const closed = bars.filter((b) => b.t + DAY <= Date.now());
      const signal = entrySignal(closed, watch.strategy);
      for (let i = Math.max(1, closed.length - 120); i < closed.length; i++)
        if (signal.at(i) && !signal.at(i - 1)) found.push({ asset: ref, bar: closed[i] });
    }
    const d = watch.strategy.side === "long" ? 1 : -1;
    for (const { asset, bar } of found
      .sort((x, y) => y.bar.t - x.bar.t)
      .slice(0, EXAMPLE_ALERTS)
      .reverse()) {
      db.add("alert", uid, {
        watch: watch.id,
        name: watch.name,
        asset: asset.id,
        symbol: asset.symbol,
        tf: watch.tf,
        side: watch.strategy.side,
        price: bar.c,
        stop: bar.c * (1 - (d * watch.strategy.stopPct) / 100),
        target: watch.strategy.targetPct ? bar.c * (1 + (d * watch.strategy.targetPct) / 100) : null,
        bar: bar.t,
        example: true,
      });
    }
  }

  async function seedHoldings(uid) {
    for (const h of DEMO_HOLDINGS) {
      const bought = await holdings.priceOn(h.asset, dayAgo(h.daysAgo));
      const lot = await holdings.add(uid, {
        asset: h.asset,
        qty: h.qty,
        price: Number(bought.price.toPrecision(6)),
        date: bought.date,
        fees: h.fees,
        note: "Demo buy at that day's CMC close",
      });
      if (h.soldDaysAgo) {
        const sold = await holdings.priceOn(h.asset, dayAgo(h.soldDaysAgo));
        holdings.sell(uid, lot.id, { price: Number(sold.price.toPrecision(6)), date: sold.date, fees: h.fees });
      }
    }
  }

  async function seedBot(uid) {
    const bot = await bots.create(uid, {
      name: DEMO_BOT.name,
      asset: DEMO_BOT.asset,
      tf: DEMO_BOT.tf,
      amount: DEMO_BOT.amount,
      portfolio: "main",
      strategy: DEMO_BOT.strategy,
    });
    const a = await market.asset(DEMO_BOT.asset);
    const bars = (await market.candles(market.feed(a, "spot"), "1d")).filter((b) => b.t + DAY <= Date.now());
    const entry = entrySignal(bars, bot.strategy);
    const exit = exitSignal(bars, bot.strategy);
    const events = [];
    let open = false;
    for (let i = Math.max(1, bars.length - 150); i < bars.length; i++) {
      if (!open && entry.at(i) && !entry.at(i - 1)) {
        open = true;
        events.push({
          at: bars[i].t + DAY,
          kind: "example",
          text: `Past signal: would have bought BTC`,
          price: bars[i].c,
        });
      } else if (open && exit.at(i)) {
        open = false;
        events.push({
          at: bars[i].t + DAY,
          kind: "example",
          text: `Past signal: would have sold BTC`,
          price: bars[i].c,
        });
      }
    }
    const saved = db.get("bot", bot.id);
    saved.log = [...saved.log, ...events.reverse().slice(0, 6)];
    db.save(saved);
  }

  async function seed(uid) {
    if (paper)
      for (const order of DEMO_ORDERS)
        await paper.place(uid, { ...order, type: "market" }).catch((err) => console.error("[demo]", err.message));
    if (watcher)
      for (const w of DEMO_WATCHES) {
        const made = await watcher
          .create(uid, { name: w.name, tf: w.tf, assets: w.assets, strategy: w.strategy })
          .catch((err) => console.error("[demo]", err.message));
        if (made) await exampleAlerts(uid, made).catch((err) => console.error("[demo]", err.message));
      }
    if (holdings) await seedHoldings(uid).catch((err) => console.error("[demo]", err.message));
    if (bots) await seedBot(uid).catch((err) => console.error("[demo]", err.message));
  }

  async function session() {
    const id = randomUUID();
    const handle = `demo_${randomBytes(4).toString("hex")}`;
    db.tx(() => auth.createUser(id, handle, "demo"));
    db.kvSet(`demo:${id}`, Date.now());
    let cookie = "";
    auth.startSession(
      { headers: {} },
      {
        setHeader: (_name, value) => {
          cookie = [value].flat()[0].split(";")[0];
        },
      },
      id,
    );
    await seed(id);
    return { id, handle, cookie };
  }

  async function start({ req, res, body, ip }) {
    if (!enabled) throw new Oops("The demo is off on this server", 404);
    auth.limit(`demo:${ip}`, 10, 60 * MIN);
    if (body.adult !== true) throw new Oops("You must be 18 or older");
    if (body.accept !== LEGAL_VERSION) throw new Oops("Accept the Terms to try the demo");
    const id = randomUUID();
    const handle = `demo_${randomBytes(4).toString("hex")}`;
    db.tx(() => auth.createUser(id, handle, "demo"));
    db.kvSet(`demo:${id}`, Date.now());
    auth.startSession(req, res, id);
    await seed(id);
    return { handle };
  }

  return { trades, start, seed, session, enabled };
}
