import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { create } from "zustand";
import {
  BarChart3,
  Bell,
  BookOpen,
  Bot,
  CandlestickChart,
  Database,
  FlaskConical,
  PieChart,
  ScanLine,
  Scale,
  Users,
  Wallet,
  type LucideIcon,
} from "lucide-react";
import { useSession } from "./api";
import { startDemoAccount, type DemoTrader } from "./demoJournal";

interface TourStep {
  id: string;
  icon: LucideIcon;
  title: string;
  detail: string;
  to: string;
  state?: { run: true; trader: DemoTrader };
  account?: boolean;
}

export const TOUR_STEPS: TourStep[] = [
  {
    id: "edge",
    icon: Scale,
    title: "Check a trader's edge",
    detail: "48 trades by the Chaser, tested against 2,000 random traders on real CMC prices.",
    to: "/edge-check",
    state: { run: true, trader: "chaser" },
  },
  {
    id: "compare",
    icon: Users,
    title: "Compare a second trader",
    detail: "Same coins, different habits. See how the Steady trader's verdict differs.",
    to: "/edge-check",
    state: { run: true, trader: "steady" },
  },
  {
    id: "journal",
    icon: BookOpen,
    title: "Read the trading journal",
    detail: "Every demo trade, with entry, exit and profit. Filter by trader, coin or result.",
    to: "/journal",
  },
  {
    id: "analytics",
    icon: BarChart3,
    title: "Find what wins and what loses",
    detail: "Analytics splits the trades by discipline, strategy, time and coin.",
    to: "/analytics",
  },
  {
    id: "perp",
    icon: CandlestickChart,
    title: "Make a practice trade",
    detail: "Open ETH, go long with leverage, then close it. Real CMC prices, practice money.",
    to: "/markets",
    account: true,
  },
  {
    id: "portfolio",
    icon: Wallet,
    title: "Open your portfolio",
    detail: "Three demo positions are already open: ETH long, BTC spot and a SOL short.",
    to: "/portfolio",
    account: true,
  },
  {
    id: "holdings",
    icon: PieChart,
    title: "Track your real holdings",
    detail: "A second kind of portfolio: buys with their date and price, valued at live CMC prices.",
    to: "/portfolio?view=holdings",
    account: true,
  },
  {
    id: "backtest",
    icon: FlaskConical,
    title: "Ask the AI backtester",
    detail: "Sample answers show how a question becomes a tested strategy, no AI credit needed.",
    to: "/backtest",
  },
  {
    id: "bot",
    icon: Bot,
    title: "Let a bot trade a strategy",
    detail: "A demo bot already runs the 50-day trend on BTC with practice money. See what it did.",
    to: "/portfolio?tab=bots",
    account: true,
  },
  {
    id: "scan",
    icon: ScanLine,
    title: "Scan a real chart",
    detail: "Pick a market and a range. See its pattern, support and resistance and what could happen next.",
    to: "/backtest?tab=scan",
  },
  {
    id: "alerts",
    icon: Bell,
    title: "Watch a strategy, get alerts",
    detail: "Two watched strategies and the signals they raised on real CMC prices.",
    to: "/alerts",
    account: true,
  },
  {
    id: "cmc",
    icon: Database,
    title: "See every CMC call",
    detail: "Each CoinMarketCap request the app made, with credits, speed and a response sample.",
    to: "/cmc",
  },
];

const DONE_KEY = "paperedge-tour";
const ACTIVE_KEY = "paperedge-tour-active";

function load<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    return raw === null ? fallback : (JSON.parse(raw) as T);
  } catch {
    return fallback;
  }
}

function keep(key: string, value: unknown) {
  try {
    if (value === null) localStorage.removeItem(key);
    else localStorage.setItem(key, JSON.stringify(value));
  } catch {}
}

const known = (id: unknown): id is string => typeof id === "string" && TOUR_STEPS.some((s) => s.id === id);

interface Tour {
  done: string[];
  active: string | null;
  guide: boolean;
  sub: number;
  fills: Record<string, string>;
  mark: (id: string) => void;
  offer: (field: string, value: string) => void;
  take: (field: string) => void;
  setSub: (n: number) => void;
  showGuide: (on: boolean) => void;
  end: () => void;
  reset: () => void;
}

export const useTour = create<Tour>()((set, get) => ({
  done: load<unknown[]>(DONE_KEY, []).filter(known),
  active: ((id) => (known(id) ? id : null))(load<unknown>(ACTIVE_KEY, null)),
  guide: false,
  sub: 0,
  fills: {},
  offer: (field, value) => set({ fills: { ...get().fills, [field]: value } }),
  take: (field) => {
    const fills = { ...get().fills };
    delete fills[field];
    set({ fills });
  },
  mark: (id) => {
    const done = get().done.includes(id) ? get().done : [...get().done, id];
    keep(DONE_KEY, done);
    keep(ACTIVE_KEY, id);
    set({ done, active: id, guide: true, sub: 0 });
  },
  setSub: (n) => set({ sub: n }),
  showGuide: (on) => set({ guide: on }),
  end: () => {
    keep(ACTIVE_KEY, null);
    set({ active: null, guide: false, sub: 0 });
  },
  reset: () => {
    keep(DONE_KEY, []);
    keep(ACTIVE_KEY, null);
    set({ done: [], active: null, guide: false, sub: 0 });
  },
}));

export function useOpenStep() {
  const nav = useNavigate();
  const handle = useSession((s) => s.handle);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState("");

  const open = async (step: TourStep) => {
    setError("");
    if (step.account && !handle) {
      setBusy(step.id);
      try {
        await startDemoAccount();
      } catch (e) {
        setError((e as Error).message);
        setBusy(null);
        return;
      }
    }
    setBusy(null);
    useTour.getState().mark(step.id);
    nav(step.to, step.state ? { state: step.state } : undefined);
    window.scrollTo(0, 0);
  };

  return { open, busy, error };
}

export function useGuideFill(field: string, apply: (value: string) => void) {
  const value = useTour((s) => s.fills[field]);
  useEffect(() => {
    if (value === undefined) return;
    apply(value);
    useTour.getState().take(field);
  }, [field, value, apply]);
}
