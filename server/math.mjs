import { DAY } from "./util.mjs";

export const OPTION_SPREAD = 0.01;

export const sign = (side) => (side === "long" ? 1 : -1);
export const mmr = (leverage) => Math.min(0.005, 0.5 / leverage);
export const optionFee = (underlying, premium, rate) => Math.min(underlying * rate, premium * 0.1);

export function liquidationPrice({ side, entry, qty, margin, funding = 0, leverage, fx = 1 }) {
  const d = sign(side);
  const price = (entry - (d * (margin + funding)) / (qty * fx)) / (1 - d * mmr(leverage));
  return price > 0 ? price : null;
}

export function crossLiquidationPrice(p, cash, others) {
  let buffer = cash + p.margin;
  for (const o of others) buffer += o.margin + o.upnl - o.maintenance;
  return liquidationPrice({ ...p, margin: buffer });
}

function normCdf(x) {
  const t = 1 / (1 + 0.2316419 * Math.abs(x));
  const tail =
    0.3989422804 *
    Math.exp((-x * x) / 2) *
    t *
    (0.31938153 + t * (-0.356563782 + t * (1.781477937 + t * (-1.821255978 + t * 1.330274429))));
  return x >= 0 ? 1 - tail : tail;
}

export function optionPrice(type, spot, strike, msLeft, vol) {
  const call = type === "call";
  const intrinsic = Math.max(0, call ? spot - strike : strike - spot);
  if (msLeft <= 0) return intrinsic;
  const sd = vol * Math.sqrt(msLeft / (365 * DAY));
  const d1 = Math.log(spot / strike) / sd + sd / 2;
  const d2 = d1 - sd;
  const value = call ? spot * normCdf(d1) - strike * normCdf(d2) : strike * normCdf(-d2) - spot * normCdf(-d1);
  return Math.max(intrinsic, value);
}

export function realizedVol(closes, periodsPerYear) {
  const r = closes
    .slice(1)
    .map((c, i) => Math.log(c / closes[i]))
    .filter(Number.isFinite);
  if (r.length < 5) return 0.6;
  const mean = r.reduce((a, b) => a + b, 0) / r.length;
  const variance = r.reduce((a, b) => a + (b - mean) ** 2, 0) / (r.length - 1);
  return Math.max(0.06, Math.min(2.5, Math.sqrt(variance * periodsPerYear)));
}

export function strikesAround(spot) {
  const raw = spot * 0.025;
  const unit = 10 ** Math.floor(Math.log10(raw));
  const step = [1, 2, 2.5, 5, 10].map((m) => m * unit).find((s) => s >= raw);
  const middle = Math.round(spot / step);
  return Array.from({ length: 11 }, (_, i) => Number(((middle + i - 5) * step).toPrecision(8))).filter((s) => s > 0);
}

export function expiries(now) {
  let first = Math.floor(now / DAY) * DAY + 8 * 3_600_000;
  while (first < now + 3_600_000) first += DAY;
  return [0, 2, 6, 13, 29, 89].map((days) => first + days * DAY);
}

export function unrealized(p, price, fx = 1) {
  if (p.kind === "spot") return p.qty * price * fx - p.cost;
  const raw = (price - p.entry) * sign(p.side) * p.qty * fx + (p.funding ?? 0);
  const capped = p.kind === "option" || p.mode === "isolated";
  return capped ? Math.max(-p.margin, raw) : raw;
}

export function exitHit({ side, tp, sl, liq }, { o, h, l }) {
  const long = side === "long";
  const against = (level) => !!level && (long ? l <= level : h >= level);
  const slFirst = !!sl && (!liq || (long ? sl >= liq : sl <= liq));
  if (slFirst && against(sl)) {
    const price = long ? Math.min(sl, o) : Math.max(sl, o);

    if (liq && (long ? price <= liq : price >= liq)) return { reason: "liquidated", price: liq };
    return { reason: "stop", price };
  }
  if (against(liq)) return { reason: "liquidated", price: liq };
  if (tp && (long ? h >= tp : l <= tp)) return { reason: "target", price: tp };
  return null;
}

export function orderHit({ side, type, price }, { o, h, l }) {
  const buy = side === "long";
  if (type === "limit" && (buy ? l <= price : h >= price)) return buy ? Math.min(price, o) : Math.max(price, o);
  if (type === "stop" && (buy ? h >= price : l <= price)) return buy ? Math.max(price, o) : Math.min(price, o);
  return null;
}
