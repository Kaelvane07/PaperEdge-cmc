import { Oops, text } from "../util.mjs";

export const INDICATORS = {
  price: { label: "Close price", period: null },
  open: { label: "Open price", period: null },
  sma: { label: "Average (SMA)", period: 50 },
  ema: { label: "Fast average (EMA)", period: 20 },
  rsi: { label: "RSI", period: 14 },
  highest: { label: "Previous high", period: 20 },
  lowest: { label: "Previous low", period: 20 },
  bb_upper: { label: "Upper band", period: 20 },
  bb_lower: { label: "Lower band", period: 20 },
  macd: { label: "MACD (12, 26)", period: null },
  macd_signal: { label: "MACD signal (9)", period: null },
  volume: { label: "Volume", period: null },
  volume_avg: { label: "Average volume", period: 20 },
  fear_greed: { label: "Fear & Greed (0-100)", period: null },
  value: { label: "Number", period: null },
};

export const OPERATORS = {
  above: "is above",
  below: "is below",
  crosses_above: "crosses above",
  crosses_below: "crosses below",
};

export const LIMITS = {
  stopPct: [0.1, 50],
  targetPct: [0, 500],
  maxBars: [0, 1000],
  riskPct: [0.1, 10],
  leverage: [1, 20],
  period: [2, 400],
  conditions: 4,
};

function within(value, [min, max], label, integer = false) {
  if (
    typeof value !== "number" ||
    !Number.isFinite(value) ||
    value < min ||
    value > max ||
    (integer && !Number.isInteger(value))
  ) {
    throw new Oops(`${label} must be ${integer ? "a whole number " : ""}from ${min} to ${max}`);
  }
  return value;
}

function operand(input) {
  const source = input?.source;
  if (typeof source !== "string" || !Object.hasOwn(INDICATORS, source)) throw new Oops("Unknown indicator");
  if (source === "value") return { source, n: within(input.n, [-1e9, 1e9], "Number") };
  if (INDICATORS[source].period === null) return { source, n: 0 };
  return { source, n: within(input.n, LIMITS.period, `${INDICATORS[source].label} period`, true) };
}

function conditions(input, label, min) {
  if (!Array.isArray(input) || input.length < min || input.length > LIMITS.conditions) {
    throw new Oops(`${label} needs ${min} to ${LIMITS.conditions} rules`);
  }
  return input.map((rule) => {
    if (typeof rule?.op !== "string" || !Object.hasOwn(OPERATORS, rule.op)) throw new Oops("Unknown comparison");
    return { left: operand(rule.left), op: rule.op, right: operand(rule.right) };
  });
}

function day(value, label) {
  if (value === undefined || value === null || value === "") return undefined;
  const v = String(value).slice(0, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(v) || Number.isNaN(Date.parse(`${v}T00:00:00Z`)))
    throw new Oops(`${label} must be a date like 2020-01-01`);
  return v;
}

export function parseStrategy(input) {
  if (input?.side !== "long" && input?.side !== "short") throw new Oops("Pick long or short");
  const stopPct = within(input.stopPct, LIMITS.stopPct, "Stop loss %");
  const leverage = within(input.leverage, LIMITS.leverage, "Max leverage", true);
  if (stopPct >= 90 / leverage)
    throw new Oops(`At ${leverage}x a ${stopPct}% stop sits past liquidation. Lower one of them.`);
  return {
    name: text(input.name, 60) || "Strategy",
    side: input.side,
    entry: conditions(input.entry, "Entry", 1),
    exit: conditions(input.exit, "Exit", 0),
    stopPct,
    targetPct: within(input.targetPct, LIMITS.targetPct, "Take profit %"),
    maxBars: within(input.maxBars, LIMITS.maxBars, "Max candles in trade", true),
    riskPct: within(input.riskPct, LIMITS.riskPct, "Risk %"),
    leverage,
    ...window(input),
  };
}

function window(input) {
  const from = day(input.from, "Start date");
  const to = day(input.to, "End date");
  if (from && to && from >= to) throw new Oops("The start date must be before the end date");
  return { ...(from && { from }), ...(to && { to }) };
}

export function describeOperand({ source, n }) {
  if (source === "value") return String(n);
  const { label, period } = INDICATORS[source];
  return period === null ? label : `${label} ${n}`;
}

export function describeStrategy(s) {
  const rule = (c) => `${describeOperand(c.left)} ${OPERATORS[c.op]} ${describeOperand(c.right)}`;
  return [
    `${s.side === "long" ? "Buy" : "Short"} when ${s.entry.map(rule).join(", and ")}`,
    s.exit.length ? `Exit when ${s.exit.map(rule).join(", or ")}` : null,
    `Stop ${s.stopPct}% from entry`,
    s.targetPct ? `Take profit ${s.targetPct}% from entry` : null,
    s.maxBars ? `Exit after ${s.maxBars} candles` : null,
    `Risk ${s.riskPct}% of the account, up to ${s.leverage}x`,
    s.from || s.to
      ? `Tested ${s.from ? `from ${s.from}` : "from the start"} ${s.to ? `to ${s.to}` : "to today"}`
      : null,
  ].filter(Boolean);
}
