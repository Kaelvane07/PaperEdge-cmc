import * as strategy from "../../server/lab/strategy.mjs";
import * as replay from "../../server/lab/replay.mjs";
import type { Bar, Side } from "./api";

export type Frame = "15m" | "1h" | "4h" | "1d";
export interface Operand {
  source: string;
  n: number;
}
export interface Rule {
  left: Operand;
  op: string;
  right: Operand;
}
export interface RuleStrategy {
  name: string;
  side: Side;
  entry: Rule[];
  exit: Rule[];
  stopPct: number;
  targetPct: number;
  maxBars: number;
  riskPct: number;
  leverage: number;

  from?: string;
  to?: string;
}
export interface Period {
  trades: number;
  winRate: number | null;
  profitFactor: number | null;
  returnPct: number;
}
interface LabTrade {
  side: Side;
  openedAt: number;
  closedAt: number;
  entry: number;
  exit: number;
  reason: string;
  pnl: number;
  pct: number;
}
export interface TestResult {
  feePct: number;
  total: Period;
  earlier: Period;
  recent: Period;
  verdict: "none" | "few" | "losing" | "fragile" | "held";
  drawdownPct: number;
  holdPct: number;

  perYearPct?: number;
  exposurePct?: number;
  holdDrawdownPct?: number;
  holdPerYearPct?: number;
  from: number;
  splitAt: number;
  to: number;
  bars: number;
  curve: { t: number; value: number; hold?: number }[];
  trades: LabTrade[];
}
export interface Tested {
  strategy: RuleStrategy;
  result: TestResult;
}
export interface ReplayState {
  index: number;
  cash: number;
  position: { side: Side; entry: number; qty: number; sl: number; tp: number | null } | null;
  trades: { side: Side; entry: number; exit: number; pnl: number; reason: string; closedAt: number }[];
}

export const INDICATORS: Record<string, { label: string; period: number | null }> = strategy.INDICATORS;
export const OPERATORS: Record<string, string> = strategy.OPERATORS;
export const MAX_RULES: number = strategy.LIMITS.conditions;
export const describeStrategy = (s: RuleStrategy): string[] =>
  strategy.describeStrategy(s).filter((line): line is string => typeof line === "string");

export const newReplay: (bars: Bar[]) => ReplayState = replay.newReplay;
export const openTrade: (
  state: ReplayState,
  bars: Bar[],
  order: { side: Side; riskPct: number; stopPct: number; targetPct: number; feePct: number },
) => ReplayState = replay.openTrade;
export const closeTrade: (state: ReplayState, bars: Bar[]) => ReplayState = replay.closeTrade;
export const stepReplay: (state: ReplayState, bars: Bar[]) => ReplayState = replay.stepReplay;
export const replayEquity: (state: ReplayState, bars: Bar[]) => number = replay.replayEquity;
export const START_EQUITY = 10_000;

export function sameTest(
  a: { asset: string; tf: string; strategy: RuleStrategy },
  b: { asset: string; tf: string; strategy: RuleStrategy },
) {
  const key = ({ name: _name, ...rest }: RuleStrategy) =>
    JSON.stringify(Object.fromEntries(Object.entries(rest).sort(([x], [y]) => x.localeCompare(y))));
  return a.asset === b.asset && a.tf === b.tf && key(a.strategy) === key(b.strategy);
}

export function summary(r: TestResult) {
  return {
    returnPct: r.total.returnPct,
    trades: r.total.trades,
    winRate: r.total.winRate,
    drawdownPct: r.drawdownPct,
    verdict: r.verdict,
    from: r.from,
    to: r.to,
    feePct: r.feePct,
  };
}
