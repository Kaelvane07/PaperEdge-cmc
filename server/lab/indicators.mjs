function sma(values, n) {
  const out = new Array(values.length).fill(NaN);
  let sum = 0;
  for (let i = 0; i < values.length; i++) {
    sum += values[i];
    if (i >= n) sum -= values[i - n];
    if (i >= n - 1) out[i] = sum / n;
  }
  return out;
}

function ema(values, n) {
  const out = new Array(values.length).fill(NaN);
  const first = values.findIndex(Number.isFinite);
  if (first < 0 || first + n > values.length) return out;
  let value = 0;
  for (let i = first; i < first + n; i++) value += values[i] / n;
  out[first + n - 1] = value;
  const k = 2 / (n + 1);
  for (let i = first + n; i < values.length; i++) {
    value += (values[i] - value) * k;
    out[i] = value;
  }
  return out;
}

export function rsi(closes, n) {
  const out = new Array(closes.length).fill(NaN);
  let gain = 0;
  let loss = 0;
  for (let i = 1; i < closes.length; i++) {
    const change = closes[i] - closes[i - 1];
    const up = Math.max(change, 0);
    const down = Math.max(-change, 0);
    if (i <= n) {
      gain += up / n;
      loss += down / n;
    } else {
      gain = (gain * (n - 1) + up) / n;
      loss = (loss * (n - 1) + down) / n;
    }
    if (i >= n) out[i] = gain + loss === 0 ? 50 : (100 * gain) / (gain + loss);
  }
  return out;
}

function previousExtreme(values, n, pick) {
  const out = new Array(values.length).fill(NaN);
  for (let i = n; i < values.length; i++) {
    let best = values[i - n];
    for (let j = i - n + 1; j < i; j++) best = pick(best, values[j]);
    out[i] = best;
  }
  return out;
}

function band(closes, n, deviations) {
  const mean = sma(closes, n);
  return mean.map((m, i) => {
    if (!Number.isFinite(m)) return NaN;
    let squares = 0;
    for (let j = i - n + 1; j <= i; j++) squares += (closes[j] - m) ** 2;
    return m + deviations * Math.sqrt(squares / n);
  });
}

function macd(closes) {
  const slow = ema(closes, 26);
  return ema(closes, 12).map((fast, i) => fast - slow[i]);
}

const BUILD = {
  price: (d) => d.close,
  open: (d) => d.open,
  volume: (d) => d.volume,
  sma: (d, n) => sma(d.close, n),
  ema: (d, n) => ema(d.close, n),
  rsi: (d, n) => rsi(d.close, n),
  highest: (d, n) => previousExtreme(d.high, n, Math.max),
  lowest: (d, n) => previousExtreme(d.low, n, Math.min),
  bb_upper: (d, n) => band(d.close, n, 2),
  bb_lower: (d, n) => band(d.close, n, -2),
  macd: (d) => macd(d.close),
  macd_signal: (d) => ema(macd(d.close), 9),
  volume_avg: (d, n) => sma(d.volume, n),

  fear_greed: (d) => d.fearGreed,
  value: (d, n) => new Array(d.close.length).fill(n),
};

export function createSeries(bars) {
  const data = {
    open: bars.map((b) => b.o),
    high: bars.map((b) => b.h),
    low: bars.map((b) => b.l),
    close: bars.map((b) => b.c),
    volume: bars.map((b) => b.v),
    fearGreed: bars.map((b) => (Number.isFinite(b.fg) ? b.fg : NaN)),
  };
  const built = new Map();
  return ({ source, n }) => {
    const key = `${source}:${n}`;
    if (!built.has(key)) built.set(key, BUILD[source](data, n));
    return built.get(key);
  };
}
