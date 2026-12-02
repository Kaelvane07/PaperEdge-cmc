import { useCallback, useMemo } from "react";
import { create } from "zustand";
import { persist } from "zustand/middleware";
import * as shared from "../../server/fees.mjs";

interface FeeMap {
  spot: { rate: number };
  perp: { taker: number; maker: number };
  option: { rate: number };
  backtest: { rate: number };
}
export type FeeProduct = keyof FeeMap;
type Rates = Record<string, number>;

export const DEFAULTS: FeeMap = shared.FEE_DEFAULTS;
export const MAX_FEE_PCT: number = shared.MAX_FEE_PCT;
export const ratesOf: (item: { kind: string; fees?: Rates }) => Rates = shared.ratesOf;
const validPct: (n: unknown) => boolean = shared.validPct;

interface FeeStore {
  saved: Partial<Record<FeeProduct, Record<string, number>>>;
  save: (product: FeeProduct, fees: Record<string, number> | null) => void;
}

const useFeeStore = create<FeeStore>()(
  persist(
    (set) => ({
      saved: {},
      save: (product, fees) => set((s) => ({ saved: { ...s.saved, [product]: fees ?? undefined } })),
    }),
    { name: "paperedge-fees" },
  ),
);

export function useFees<P extends FeeProduct>(product: P) {
  const saved = useFeeStore((s) => s.saved[product]);
  const store = useFeeStore((s) => s.save);
  const fees = useMemo(() => {
    const entries = Object.entries(DEFAULTS[product]).map(([name, fallback]) => [
      name,
      validPct(saved?.[name]) ? saved![name] : fallback,
    ]);
    return Object.fromEntries(entries) as FeeMap[P];
  }, [saved, product]);
  const custom = Object.entries(DEFAULTS[product]).some(
    ([name, fallback]) => (fees as Record<string, number>)[name] !== fallback,
  );
  const save = useCallback((next: Record<string, number> | null) => store(product, next), [store, product]);
  return { fees, custom, save };
}

export const pctText = (pct: number) => `${Number(pct.toFixed(4))}%`;
