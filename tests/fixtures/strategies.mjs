const rule = (left, op, right) => ({ left, op, right });
const of = (source, n = 0) => ({ source, n });
const defaults = { side: "long", exit: [], maxBars: 0, riskPct: 1, leverage: 3 };

export const TEMPLATES = [
  {
    ...defaults,
    name: "Trend crossover",
    entry: [rule(of("ema", 20), "crosses_above", of("ema", 50))],
    exit: [rule(of("ema", 20), "crosses_below", of("ema", 50))],
    stopPct: 3,
    targetPct: 0,
  },
  {
    ...defaults,
    name: "Breakout",
    entry: [rule(of("price"), "crosses_above", of("highest", 20)), rule(of("volume"), "above", of("volume_avg", 20))],
    exit: [rule(of("price"), "below", of("lowest", 10))],
    stopPct: 3,
    targetPct: 9,
  },
  {
    ...defaults,
    name: "Buy the dip",
    entry: [rule(of("rsi", 14), "crosses_above", of("value", 30))],
    exit: [rule(of("rsi", 14), "above", of("value", 60))],
    stopPct: 2.5,
    targetPct: 5,
  },
  {
    ...defaults,
    name: "Short the breakdown",
    side: "short",
    entry: [rule(of("price"), "crosses_below", of("lowest", 20)), rule(of("price"), "below", of("sma", 100))],
    exit: [rule(of("price"), "above", of("ema", 20))],
    stopPct: 3,
    targetPct: 6,
  },
];
