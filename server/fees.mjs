import { Oops } from "./util.mjs";

export const MAX_FEE_PCT = 2;

export const FEE_DEFAULTS = {
  spot: { rate: 0.1 },
  perp: { taker: 0.05, maker: 0.02 },
  option: { rate: 0.03 },
  backtest: { rate: 0.05 },
};

export const validPct = (n) => typeof n === "number" && Number.isFinite(n) && n >= 0 && n <= MAX_FEE_PCT;

export function parseFees(product, input) {
  if (input !== undefined && (typeof input !== "object" || input === null || Array.isArray(input)))
    throw new Oops("Invalid fee");
  return Object.fromEntries(
    Object.entries(FEE_DEFAULTS[product]).map(([name, fallback]) => {
      const value = input?.[name] ?? fallback;
      if (!validPct(value)) throw new Oops(`A fee must be from 0% to ${MAX_FEE_PCT}%`);
      return [name, value];
    }),
  );
}

export const toRates = (pcts) => Object.fromEntries(Object.entries(pcts).map(([name, pct]) => [name, pct / 100]));

const DEFAULT_RATES = Object.fromEntries(
  Object.entries(FEE_DEFAULTS).map(([product, pcts]) => [product, toRates(pcts)]),
);

export const ratesOf = (item) => item.fees ?? DEFAULT_RATES[item.kind];
