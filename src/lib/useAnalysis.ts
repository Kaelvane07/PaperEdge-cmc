import { useMemo } from "react";
import { useFilteredTrades, useStore } from "./store";
import { analyze, insights } from "./coach";

export function useAnalysis() {
  const trades = useFilteredTrades();
  const settings = useStore((s) => s.settings);
  const accounts = useStore((s) => s.accounts);
  const strategies = useStore((s) => s.strategies);
  const ctx = useMemo(() => ({ trades, settings, accounts, strategies }), [trades, settings, accounts, strategies]);
  const a = useMemo(() => analyze(ctx), [ctx]);
  const ins = useMemo(() => insights(ctx, a), [ctx, a]);
  return { ctx, a, ins, trades };
}

export function greeting() {
  const h = new Date().getHours();
  return h < 5 ? "Late night grind" : h < 12 ? "Good morning" : h < 18 ? "Good afternoon" : "Good evening";
}
