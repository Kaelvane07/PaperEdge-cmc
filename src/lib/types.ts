import type { Frame, RuleStrategy } from "./lab";
export type Side = "long" | "short";
export type Market = "forex" | "crypto" | "stocks" | "futures" | "options" | "indices" | "other";

export const EMOTIONS = [
  { id: "calm", label: "Calm" },
  { id: "confident", label: "Confident" },
  { id: "focused", label: "Focused" },
  { id: "anxious", label: "Anxious" },
  { id: "fomo", label: "FOMO" },
  { id: "greedy", label: "Greedy" },
  { id: "revenge", label: "Revenge" },
  { id: "bored", label: "Bored" },
  { id: "tired", label: "Tired" },
  { id: "frustrated", label: "Frustrated" },
] as const;
export type Emotion = (typeof EMOTIONS)[number]["id"];

export const DEFAULT_MISTAKES = [
  "No stop loss",
  "Moved stop",
  "Oversized",
  "Chased entry",
  "Early exit",
  "Held loser too long",
  "Revenge trade",
  "Traded news",
  "Broke daily limit",
  "No setup / impulse",
  "Overtrading",
];

export const DEFAULT_TAGS = [
  "Trend",
  "Reversal",
  "Breakout",
  "Range",
  "Pullback",
  "A+ setup",
  "News",
  "London",
  "New York",
  "Asia",
  "Scalp",
  "Swing",
];

export interface Trade {
  id: string;
  accountId: string;
  symbol: string;
  market: Market;
  side: Side;
  openTime: string;
  closeTime: string;
  entry: number;
  exit: number;
  qty: number;
  multiplier: number;
  stop?: number;
  target?: number;
  fees: number;
  pnl: number;
  riskAmount?: number;
  strategyId?: string;
  tags: string[];
  mistakes: string[];
  emotionBefore?: Emotion;
  emotionAfter?: Emotion;
  confidence?: number;
  followedPlan: boolean | null;
  rating?: number;
  notes: string;
  lesson: string;
  screenshots: string[];
  source: string;
  status?: "open" | "closed";
  reviewed?: boolean;
  createdAt: string;
}

export interface Account {
  id: string;
  name: string;
  broker: string;
  currency: string;
  startingBalance: number;
  color: string;
}

export interface Strategy {
  id: string;
  name: string;
  description: string;
  rules: string[];
  color: string;

  backtest?: SavedTest;
}

export interface SavedTest {
  strategy: RuleStrategy;
  asset: string;
  symbol: string;
  tf: Frame;
  returnPct: number;
  trades: number;
  winRate: number | null;
  drawdownPct: number;
  verdict: "none" | "few" | "losing" | "fragile" | "held";
  from: number;
  to: number;
  feePct: number;
  testedAt: number;
}

export interface DayNote {
  date: string;
  mood?: Emotion;
  plan: string;
  review: string;
}

export interface Settings {
  traderName: string;
  currency: string;
  maxRiskPct: number;
  dailyLossLimit: number;
  maxTradesPerDay: number;
  revengeWindowMin: number;
  hideAmountsOnShare: boolean;
}

export interface Filters {
  accountId: string | "all";
  range: "7d" | "30d" | "90d" | "ytd" | "all";
}
