import type { Trade } from "./types";

export const NO_VALUE = "n/a";

const SYMBOLS: Record<string, string> = {
  USD: "$",
  EUR: "€",
  GBP: "£",
  JPY: "¥",
  IDR: "Rp",
  SGD: "S$",
  AUD: "A$",
  MYR: "RM",
  USDT: "₮",
};

export function money(n: number, currency = "USD", opts: { sign?: boolean; compact?: boolean } = {}) {
  const sym = SYMBOLS[currency] ?? currency + " ";
  const abs = Math.abs(n);
  let body: string;
  if (opts.compact && abs >= 1000) {
    body = abs >= 1e6 ? (abs / 1e6).toFixed(2) + "M" : (abs / 1e3).toFixed(abs >= 1e4 ? 1 : 2) + "k";
  } else {
    body = abs.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  }
  const sign = n < 0 ? "-" : opts.sign && n > 0 ? "+" : "";
  return `${sign}${sym}${body}`;
}

export const pct = (n: number, digits = 1) => `${(n * 100).toFixed(digits)}%`;
export const num = (n: number, digits = 2) =>
  Number.isFinite(n) ? n.toLocaleString(undefined, { maximumFractionDigits: digits, minimumFractionDigits: 0 }) : "∞";
export const rMult = (n: number | undefined) =>
  n === undefined || !Number.isFinite(n) ? NO_VALUE : `${n >= 0 ? "+" : ""}${n.toFixed(2)}R`;

export const uid = () => Math.random().toString(36).slice(2, 10) + Date.now().toString(36).slice(-4);

const dir = (t: Pick<Trade, "side">) => (t.side === "long" ? 1 : -1);

export function grossPnl(t: Pick<Trade, "side" | "entry" | "exit" | "qty" | "multiplier">) {
  return (t.exit - t.entry) * dir(t) * t.qty * (t.multiplier || 1);
}

export function riskFromStop(t: Pick<Trade, "entry" | "stop" | "qty" | "multiplier">) {
  if (t.stop === undefined || t.stop === null || Number.isNaN(t.stop)) return undefined;
  const r = Math.abs(t.entry - t.stop) * t.qty * (t.multiplier || 1);
  return r > 0 ? r : undefined;
}

export function tradeR(t: Trade): number | undefined {
  const risk = t.riskAmount ?? riskFromStop(t);
  if (!risk) return undefined;
  return t.pnl / risk;
}

export function holdMinutes(t: Trade) {
  return Math.max(0, (new Date(t.closeTime).getTime() - new Date(t.openTime).getTime()) / 60000);
}

export function fmtDuration(min: number) {
  if (min < 60) return `${Math.round(min)}m`;
  if (min < 60 * 24) return `${Math.floor(min / 60)}h ${Math.round(min % 60)}m`;
  return `${Math.floor(min / 1440)}d ${Math.floor((min % 1440) / 60)}h`;
}

export function dayKey(iso: string) {
  const d = new Date(iso);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

export function toLocalInput(iso: string) {
  const d = new Date(iso);
  const off = d.getTimezoneOffset();
  return new Date(d.getTime() - off * 60000).toISOString().slice(0, 16);
}

export function pnlClass(n: number) {
  return n > 0 ? "pos" : n < 0 ? "neg" : "flat";
}
