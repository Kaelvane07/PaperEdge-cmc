import { Oops } from "../util.mjs";
import { FEE_DEFAULTS } from "../fees.mjs";
import { exitHit, liquidationPrice, sign } from "../math.mjs";
import { createSeries } from "./indicators.mjs";

export const START_EQUITY = 10_000;
export const SLIPPAGE = 0.0002;
export const MIN_BARS = 120;
export const ENOUGH_TRADES = 30;
const TEST_SHARE = 0.3;

function compile(rule, series) {
  const a = series(rule.left);
  const b = series(rule.right);
  switch (rule.op) {
    case "above":
      return (i) => a[i] > b[i];
    case "below":
      return (i) => a[i] < b[i];
    case "crosses_above":
      return (i) => i > 0 && a[i] > b[i] && a[i - 1] <= b[i - 1];
    default:
      return (i) => i > 0 && a[i] < b[i] && a[i - 1] >= b[i - 1];
  }
}

export function entrySignal(bars, strategy) {
  const series = createSeries(bars);
  const tests = strategy.entry.map((rule) => compile(rule, series));
  const operands = strategy.entry.flatMap((r) => [r.left, r.right]);
  const last = bars.length - 1;
  return {
    at: (i) => tests.every((test) => test(i)),
    ready: last > 0 && operands.every((o) => Number.isFinite(series(o)[last]) && Number.isFinite(series(o)[last - 1])),
  };
}

export function exitSignal(bars, strategy) {
  if (!strategy.exit?.length) return { at: () => false };
  const series = createSeries(bars);
  const tests = strategy.exit.map((rule) => compile(rule, series));
  return { at: (i) => tests.some((test) => test(i)) };
}

function summarise(trades, equity) {
  let wins = 0;
  let won = 0;
  let lost = 0;
  for (const t of trades) {
    if (t.pnl > 0) {
      wins++;
      won += t.pnl;
    } else lost -= t.pnl;
  }
  return {
    trades: trades.length,
    winRate: trades.length ? (wins / trades.length) * 100 : null,
    profitFactor: lost ? won / lost : null,
    returnPct: equity[0] ? (equity.at(-1) / equity[0] - 1) * 100 : 0,
  };
}

function verdict(total, recent) {
  if (total.trades === 0) return "none";
  if (total.trades < ENOUGH_TRADES) return "few";
  if (total.returnPct <= 0) return "losing";
  return recent.returnPct > 0 && recent.trades >= 5 ? "held" : "fragile";
}

export function backtest(allBars, strategy, feePct = FEE_DEFAULTS.backtest.rate) {
  const fromT = strategy.from ? Date.parse(`${strategy.from}T00:00:00Z`) : -Infinity;
  const toT = strategy.to ? Date.parse(`${strategy.to}T23:59:59Z`) : Infinity;
  const bars = allBars.filter((b) => b.t <= toT);
  let start = bars.findIndex((b) => b.t >= fromT);
  if (start < 0) start = bars.length;
  if (bars.length - start < MIN_BARS)
    throw new Oops(
      strategy.from || strategy.to
        ? "Not enough candles in that date range to test. Pick a longer range or a smaller timeframe."
        : "Not enough history to test on this timeframe",
    );
  const { side, stopPct, targetPct, maxBars, riskPct, leverage } = strategy;
  const d = sign(side);
  const feeRate = feePct / 100;
  const series = createSeries(bars);
  const entries = strategy.entry.map((rule) => compile(rule, series));
  const exits = strategy.exit.map((rule) => compile(rule, series));

  let cash = START_EQUITY;
  let position = null;
  let exitNext = false;
  const trades = [];
  const equity = [];
  let invested = 0;

  const close = (i, price, reason) => {
    const fill = price * (1 - d * SLIPPAGE);
    const gross = position.qty * (fill - position.entry) * d;

    const change = Math.max(-cash, gross - position.qty * fill * feeRate);
    cash += change;
    trades.push({
      side,
      openedAt: bars[position.index].t,
      closedAt: bars[i].t,
      index: i - start,
      entry: position.entry,
      exit: fill,
      reason,
      pnl: change - position.fee,
      pct: ((change - position.fee) / position.before) * 100,
    });
    position = null;
    exitNext = false;
  };

  for (let i = start; i < bars.length; i++) {
    const bar = bars[i];
    if (position && exitNext) close(i, bar.o, "rule");
    else if (!position && cash > 1 && i > 0 && entries.every((test) => test(i - 1))) {
      const entry = bar.o * (1 + d * SLIPPAGE);
      const qty = Math.min(
        (cash * riskPct) / 100 / ((entry * stopPct) / 100),
        (cash * leverage) / (entry * (1 + leverage * feeRate)),
      );
      const fee = qty * entry * feeRate;
      const before = cash;
      cash -= fee;
      position = {
        index: i,
        entry,
        qty,
        fee,
        before,
        sl: entry * (1 - (d * stopPct) / 100),
        tp: targetPct && (side === "long" || targetPct < 100) ? entry * (1 + (d * targetPct) / 100) : null,
        liq: liquidationPrice({ side, entry, qty, margin: cash, leverage }),
      };
    }
    if (position) {
      const hit = exitHit({ side, sl: position.sl, tp: position.tp, liq: position.liq }, bar);
      if (hit) close(i, hit.price, hit.reason);
      else if (i === bars.length - 1) close(i, bar.c, "end");
      else if ((maxBars && i - position.index + 1 >= maxBars) || exits.some((test) => test(i))) exitNext = true;
    }
    if (position) invested++;
    equity.push(position ? Math.max(0, cash + position.qty * (bar.c - position.entry) * d) : cash);
  }

  const worstDrop = (values) => {
    let peak = START_EQUITY;
    let drop = 0;
    for (const value of values) {
      peak = Math.max(peak, value);
      drop = Math.max(drop, (peak - value) / peak);
    }
    return drop;
  };
  const drawdown = worstDrop(equity);

  const shown = bars.slice(start);

  const hold = shown.map((b) => (START_EQUITY * b.c) / shown[0].o);
  const years = Math.max((shown.at(-1).t - shown[0].t) / (365.25 * 86_400_000), 1 / 365);
  const perYear = (end) => (end > 0 ? ((end / START_EQUITY) ** (1 / years) - 1) * 100 : -100);
  const split = Math.floor(shown.length * (1 - TEST_SHARE));
  const total = summarise(trades, [START_EQUITY, ...equity]);
  const earlier = summarise(
    trades.filter((t) => t.index < split),
    [START_EQUITY, ...equity.slice(0, split)],
  );
  const recent = summarise(
    trades.filter((t) => t.index >= split),
    equity.slice(split - 1),
  );
  const step = Math.max(1, Math.ceil(shown.length / 300));

  return {
    feePct,
    total,
    earlier,
    recent,
    verdict: verdict(total, recent),
    drawdownPct: drawdown * 100,
    holdPct: (shown.at(-1).c / shown[0].o - 1) * 100,

    perYearPct: perYear(equity.at(-1)),
    exposurePct: (invested / shown.length) * 100,
    holdDrawdownPct: worstDrop(hold) * 100,
    holdPerYearPct: perYear(hold.at(-1)),
    from: shown[0].t,
    splitAt: shown[split].t,
    to: shown.at(-1).t,
    bars: shown.length,
    curve: shown.flatMap((b, i) =>
      i % step === 0 || i === shown.length - 1 ? [{ t: b.t, value: equity[i], hold: hold[i] }] : [],
    ),
    trades: trades.slice(-50).reverse(),
  };
}
