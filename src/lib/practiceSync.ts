import { useEffect } from "react";
import { api, useSession, type PortfolioInfo } from "./api";
import { useStore } from "./store";
import { START_CASH } from "./practice";
import type { Account, Trade } from "./types";

const EVERY = 60_000;
const PREFIX = "practice:";
export const practiceAccountId = (pf: string) => `${PREFIX}${useSession.getState().handle ?? ""}:${pf}`;
interface ServerTrade {
  id: string;
  symbol: string;
  kind: "spot" | "perp" | "option";
  side: "long" | "short";
  leverage: number;
  entry: number;
  exit: number;
  qty: number;
  cost: number;
  pnl: number;
  strategy?: string;
  note?: string;
  opened: number;
  closed: number;
}

function toJournal(t: ServerTrade, accountId: string, keep?: Trade): Trade {
  const numbers = {
    id: `pe:${t.id}`,
    accountId,
    symbol: t.symbol,
    market: (t.kind === "option" ? "options" : "crypto") as Trade["market"],
    side: t.side,
    openTime: new Date(t.opened).toISOString(),
    closeTime: new Date(t.closed).toISOString(),
    entry: t.entry,
    exit: t.exit,
    qty: t.qty,
    multiplier: 1,
    fees: 0,
    pnl: t.pnl,
    source: "practice",
    status: "closed" as const,
  };
  if (keep) return { ...keep, ...numbers };
  return {
    ...numbers,
    tags: t.strategy ? [t.strategy] : [],
    mistakes: [],
    followedPlan: null,
    notes: t.note ?? "",
    lesson: "",
    screenshots: [],
    createdAt: new Date(t.closed).toISOString(),
  };
}

async function sync() {
  const handle = useSession.getState().handle;
  if (!handle) return;
  const list = await api<PortfolioInfo[]>("portfolios");
  const loaded = await Promise.all(
    list.map(async (p) => ({ p, trades: await api<ServerTrade[]>(`portfolios/${p.id}/trades`) })),
  );
  const mine = `${PREFIX}${handle}:`;
  useStore.setState((s) => {
    const live = new Set(loaded.map(({ p }) => practiceAccountId(p.id)));

    let accounts = s.accounts.filter((a) => !a.id.startsWith(mine) || live.has(a.id));
    let trades = s.trades.filter((t) => !t.accountId.startsWith(mine) || live.has(t.accountId));
    for (const { p, trades: server } of loaded) {
      const id = practiceAccountId(p.id);
      const account: Account = {
        id,
        name: p.name,
        broker: "PaperEdge",
        currency: "USD",
        startingBalance: START_CASH,
        color: "#a0a0ab",
      };
      accounts = accounts.some((a) => a.id === id)
        ? accounts.map((a) => (a.id === id ? { ...a, name: account.name } : a))
        : [...accounts, account];
      const existing = new Map(trades.filter((t) => t.accountId === id).map((t) => [t.id, t]));
      const fresh = server.map((t) => toJournal(t, id, existing.get(`pe:${t.id}`)));

      trades = [...trades.filter((t) => t.accountId !== id), ...fresh];
    }

    const used = new Set(trades.map((t) => t.accountId));
    accounts = accounts.filter(
      (a) => !(a.broker === "Manual" && a.name === "Main Account" && a.startingBalance === 10000 && !used.has(a.id)),
    );
    const filters = accounts.some((a) => a.id === s.filters.accountId) ? s.filters : { ...s.filters, accountId: "all" };
    return { accounts, trades, filters };
  });
}

export function usePracticeSync() {
  const handle = useSession((s) => s.handle);
  const version = useSession((s) => s.version);
  useEffect(() => {
    if (!handle) return;
    let live = true;
    const run = () => {
      if (live && !document.hidden) void sync().catch(() => undefined);
    };
    run();
    const timer = window.setInterval(run, EVERY);
    return () => {
      live = false;
      window.clearInterval(timer);
    };
  }, [handle, version]);
}
