import { create } from "zustand";
import { createJSONStorage, persist } from "zustand/middleware";
import { useSession } from "./api";
import type { Account, DayNote, Filters, Settings, Strategy, Trade } from "./types";
import { DEFAULT_MISTAKES, DEFAULT_TAGS } from "./types";
import { uid } from "./format";
import type { Backup } from "./safety";
import { filterRange } from "./stats";
import { useMemo } from "react";

type Flow = { kind: "close"; id: string } | { kind: "review"; id: string };

interface State {
  trades: Trade[];
  accounts: Account[];
  strategies: Strategy[];
  notes: DayNote[];
  tagLibrary: string[];
  mistakeLibrary: string[];
  settings: Settings;
  filters: Filters;
  isDemo: boolean;
  onboarded: boolean;

  editing: Trade | "new" | null;
  flow: Flow | null;
  setFlow: (f: Flow | null) => void;
  openTradeForm: (t?: Trade) => void;
  closeTradeForm: () => void;

  upsertTrade: (t: Trade) => void;
  deleteTrade: (id: string) => void;
  addTrades: (ts: Trade[]) => { added: number; skipped: number };
  upsertAccount: (a: Account) => void;
  deleteAccount: (id: string) => void;
  upsertStrategy: (s: Strategy) => void;
  deleteStrategy: (id: string) => void;
  upsertNote: (n: DayNote) => void;
  addTag: (t: string) => void;
  addMistake: (m: string) => void;
  setSettings: (p: Partial<Settings>) => void;
  setFilters: (p: Partial<Filters>) => void;
  clearAll: () => void;
  importBackup: (data: Backup) => void;
  setOnboarded: () => void;
}

const defaultSettings: Settings = {
  traderName: "Trader",
  currency: "USD",
  maxRiskPct: 1,
  dailyLossLimit: 1500,
  maxTradesPerDay: 4,
  revengeWindowMin: 30,
  hideAmountsOnShare: false,
};

const emptyAccounts = (currency = "USD"): Account[] => [
  { id: uid(), name: "Main Account", broker: "Manual", currency, startingBalance: 10000, color: "#ab9ff2" },
];

const tradeFingerprint = (t: Trade) =>
  `${t.accountId}|${t.symbol}|${new Date(t.openTime).getTime()}|${t.entry}|${t.qty}|${t.side}`;

export const useStore = create<State>()(
  persist(
    (set, get) => ({
      trades: [],
      accounts: emptyAccounts(),
      strategies: [],
      notes: [],
      tagLibrary: DEFAULT_TAGS,
      mistakeLibrary: DEFAULT_MISTAKES,
      settings: defaultSettings,
      filters: { accountId: "all", range: "all" },
      isDemo: false,
      onboarded: false,

      editing: null,
      flow: null,
      setFlow: (f) => set({ flow: f }),
      openTradeForm: (t) => set({ editing: t ?? "new" }),
      closeTradeForm: () => set({ editing: null }),

      upsertTrade: (t) =>
        set((s) => {
          const exists = s.trades.some((x) => x.id === t.id);
          return {
            trades: exists ? s.trades.map((x) => (x.id === t.id ? t : x)) : [...s.trades, t],
            tagLibrary: [...new Set([...s.tagLibrary, ...t.tags])],
            mistakeLibrary: [...new Set([...s.mistakeLibrary, ...t.mistakes])],
          };
        }),
      deleteTrade: (id) => set((s) => ({ trades: s.trades.filter((t) => t.id !== id) })),
      addTrades: (ts) => {
        const seen = new Set(get().trades.map(tradeFingerprint));
        const fresh = ts.filter((t) => {
          const f = tradeFingerprint(t);
          if (seen.has(f)) return false;
          seen.add(f);
          return true;
        });
        set((s) => ({ trades: [...s.trades, ...fresh] }));
        return { added: fresh.length, skipped: ts.length - fresh.length };
      },
      upsertAccount: (a) =>
        set((s) => ({
          accounts: s.accounts.some((x) => x.id === a.id)
            ? s.accounts.map((x) => (x.id === a.id ? a : x))
            : [...s.accounts, a],
        })),
      deleteAccount: (id) =>
        set((s) => ({
          accounts: s.accounts.filter((a) => a.id !== id),
          trades: s.trades.filter((t) => t.accountId !== id),
        })),
      upsertStrategy: (st) =>
        set((s) => ({
          strategies: s.strategies.some((x) => x.id === st.id)
            ? s.strategies.map((x) => (x.id === st.id ? st : x))
            : [...s.strategies, st],
        })),
      deleteStrategy: (id) =>
        set((s) => ({
          strategies: s.strategies.filter((x) => x.id !== id),
          trades: s.trades.map((t) => (t.strategyId === id ? { ...t, strategyId: undefined } : t)),
        })),
      upsertNote: (n) => set((s) => ({ notes: [...s.notes.filter((x) => x.date !== n.date), n] })),
      addTag: (t) => set((s) => ({ tagLibrary: [...new Set([...s.tagLibrary, t])] })),
      addMistake: (m) => set((s) => ({ mistakeLibrary: [...new Set([...s.mistakeLibrary, m])] })),
      setSettings: (p) => set((s) => ({ settings: { ...s.settings, ...p } })),
      setFilters: (p) => set((s) => ({ filters: { ...s.filters, ...p } })),
      clearAll: () =>
        set({
          trades: [],
          notes: [],
          accounts: emptyAccounts(get().settings.currency),
          strategies: [],
          isDemo: false,
          filters: { accountId: "all", range: "all" },
        }),
      importBackup: (data) =>
        set((s) => ({
          trades: data.trades ?? s.trades,
          accounts: data.accounts ?? s.accounts,
          strategies: data.strategies ?? s.strategies,
          notes: data.notes ?? s.notes,
          tagLibrary: data.tagLibrary ?? s.tagLibrary,
          mistakeLibrary: data.mistakeLibrary ?? s.mistakeLibrary,
          settings: { ...s.settings, ...data.settings },
          isDemo: false,
        })),
      setOnboarded: () => set({ onboarded: true }),
    }),
    {
      name: "paperedge-v1",
      storage: createJSONStorage(() => ({
        getItem: (key) => localStorage.getItem(key),
        removeItem: (key) => localStorage.removeItem(key),
        setItem: (key, value) => {
          try {
            localStorage.setItem(key, value);
          } catch {
            useSession
              .getState()
              .say(
                "Browser storage is full, so this change wasn't saved. Remove screenshots or download a backup.",
                true,
              );
          }
        },
      })),
      version: 4,
      migrate: (persisted, version) => {
        const st = persisted as State & { chat?: unknown };
        if (!st) return st;

        if (version < 2)
          st.strategies = (st.strategies ?? []).map(({ emoji: _e, ...rest }: Strategy & { emoji?: string }) => rest);

        if (version < 4) {
          delete st.chat;
          if (st.isDemo) {
            st.trades = [];
            st.notes = [];
            st.strategies = [];
            st.accounts = emptyAccounts(st.settings?.currency);
            st.filters = { accountId: "all", range: "all" };
            st.isDemo = false;
          }
        }
        return st;
      },
      partialize: (s) => {
        const { editing: _e, flow: _f, ...rest } = s;
        return rest;
      },
    },
  ),
);

export function useFilteredTrades() {
  const trades = useStore((s) => s.trades);
  const filters = useStore((s) => s.filters);
  return useMemo(() => {
    const closed = trades.filter((t) => t.status !== "open");
    const byAcc = filters.accountId === "all" ? closed : closed.filter((t) => t.accountId === filters.accountId);
    return filterRange(byAcc, filters.range);
  }, [trades, filters]);
}

export function useOpenTrades() {
  const trades = useStore((s) => s.trades);
  return useMemo(
    () => trades.filter((t) => t.status === "open").sort((a, b) => +new Date(b.openTime) - +new Date(a.openTime)),
    [trades],
  );
}

export function useReviewQueue() {
  const trades = useStore((s) => s.trades);
  return useMemo(
    () =>
      trades
        .filter((t) => t.status !== "open" && t.reviewed === false)
        .sort((a, b) => +new Date(b.closeTime) - +new Date(a.closeTime)),
    [trades],
  );
}
