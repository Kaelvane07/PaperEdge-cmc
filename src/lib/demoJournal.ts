import { api, useSession } from "./api";
import { useStore } from "./store";
import { uid } from "./format";
import type { Trade } from "./types";

const DEMO_ACCOUNT = "demo-journal";

export type DemoTrader = "chaser" | "steady";
export const DEMO_TRADERS: Record<DemoTrader, { account: string; name: string; blurb: string }> = {
  chaser: {
    account: DEMO_ACCOUNT,
    name: "Chaser",
    blurb: "Jumps in after big moves and holds 1 to 3 days.",
  },
  steady: {
    account: "demo-steady",
    name: "Steady",
    blurb: "Buys dips in uptrends, sells rips in downtrends, holds about a week.",
  },
};
interface DemoTrade {
  symbol: string;
  side: "long" | "short";
  open: number;
  close: number;
  entry: number;
  exit: number;
  qty: number;
  fees: number;
  pnl: number;
}

export async function loadDemoJournal(trader: DemoTrader = "chaser") {
  const { account, name } = DEMO_TRADERS[trader];
  const { trades: list } = await api<{ trades: DemoTrade[] }>(`demo/trades?trader=${trader}`);
  const st = useStore.getState();
  useStore.setState((s) => ({ trades: s.trades.filter((t) => t.accountId !== account) }));
  st.upsertAccount({
    id: account,
    name: `Demo trader: ${name}`,
    broker: "Demo",
    currency: "USD",
    startingBalance: 10000,
    color: "#a0a0ab",
  });
  const now = new Date().toISOString();
  st.addTrades(
    list.map((t): Trade => ({
      id: uid(),
      accountId: account,
      symbol: t.symbol,
      market: "crypto",
      side: t.side,
      openTime: new Date(t.open).toISOString(),
      closeTime: new Date(t.close).toISOString(),
      entry: t.entry,
      exit: t.exit,
      qty: t.qty,
      multiplier: 1,
      fees: t.fees,
      pnl: t.pnl,
      tags: ["demo"],
      mistakes: [],
      followedPlan: null,
      notes: "",
      lesson: "",
      screenshots: [],
      source: "demo",
      status: "closed",
      reviewed: true,
      createdAt: now,
    })),
  );
  st.setFilters({ accountId: account });
}

export async function startDemoAccount() {
  const s = useSession.getState();
  if (s.handle) return;
  await api("demo/start", { adult: true, accept: s.config?.legalVersion });
  await s.load();
}
