import { useCallback, useEffect, useRef, useState } from "react";
import { create } from "zustand";
import { createJSONStorage, persist } from "zustand/middleware";
import { SAMPLE, sampleApi, sampleGet, switchToSample, type SampleError } from "./sample";
import type { RuleStrategy } from "./lab";
import { NO_VALUE } from "./format";

export type Product = "spot" | "perp" | "option";
export type Side = "long" | "short";
export type OptionType = "call" | "put";

export interface Asset {
  id: string;
  kind: "crypto" | "stock" | "forex" | "index" | "commodity";
  symbol: string;
  name: string;
  currency: string;
  products: Product[];
  maxLeverage: number;
  rank?: number;
  cap?: number;

  rwa?: { tracks: string; type: "stock" | "etf" | "gold"; issuer: string | null };
}
export interface Quote {
  asset: Asset;
  product: Product;
  src: "cmc";
  currency: string;
  price: number;
  mark: number;
  fx: number;
  open: boolean;
  at: number;
  change: number | null;
  high?: number;
  low?: number;

  ask?: number;
  bid?: number;
  volume?: number | null;
  funding?: { rate: number; next: number; simulated?: boolean };
  unavailable?: { derivatives?: string; rwa?: string };
  live?: boolean;
  derivatives?: {
    openInterest: number;
    pairs: number;
    venues: { exchange: string; pair: string; funding: number | null; oi: number }[];
    liquidations: Liquidations | null;
  };
  underlying?: {
    rwaId: number;
    name: string;
    symbol: string;
    type: string;
    average: number | null;
    tokenizedCap: number | null;
    tokenizedVolume: number | null;
    gap: number | null;
    tokens: {
      cryptoId: number;
      symbol: string;
      name: string;
      issuer: string;
      price: number;
      cap: number;
      volume: number;
      gap: number | null;
    }[];
  };
}
interface Liquidations {
  h1: { long: number; short: number };
  h4: { long: number; short: number };
  h24: { long: number; short: number };
  at: number | null;
}
export interface Bar {
  t: number;
  o: number;
  h: number;
  l: number;
  c: number;
  v: number;
}
export interface MarketRow {
  id: string;
  symbol: string;
  name: string;
  price: number;
  change: number | null;
  rank?: number;
  cap?: number;
  volume?: number;
  currency?: string;
  perp?: boolean;
  tracks?: string;
  type?: "stock" | "etf" | "gold";
  issuer?: string | null;
}
export interface Found {
  id: string;
  symbol: string;
  name: string;
  kind: string;
  exchange?: string;
}
export interface Overview {
  cap?: number;
  capChange?: number;
  volume?: number;
  btcDominance?: number;
  mood?: { value: number; label: string } | null;
  liquidations?: Liquidations | null;
}
interface Opt {
  type: OptionType;
  strike: number;
  expiry: number;
  iv: number;
}

interface Holding {
  id: string;
  asset: string;
  symbol: string;
  name: string;
  kind: Product;
  side: Side;
  strategy?: string;
  note?: string;
  leverage?: number;
  opt?: Opt;
}
export interface Position extends Holding {
  fees?: Record<string, number>;
  feed: { currency: string };
  entry: number;
  qty: number;
  cost: number;
  opened: number;
  mode?: "isolated" | "cross";
  tp: number | null;
  sl: number | null;
  funding?: number;
  pnl: number;
  pnlPct: number;
  basis: number;
  value: number;
  mark: number | null;
  underlying: number | null;
  fx: number;
  liq: number | null;
  marketOpen: boolean;
}
export interface Order extends Holding {
  feed: { currency: string };
  type: "market" | "limit" | "stop";
  price?: number;
  amount: number;
  created: number;
  sellOf?: string;
}
export interface PaperTrade extends Holding {
  currency: string;
  entry: number;
  exit: number;
  qty: number;
  opened: number;
  created: number;
  reason: string;
  cost: number;
  pnl: number;
}
export interface Portfolio {
  start: number;
  cash: number;
  available: number;
  reserved: number;
  equity: number;
  open: number;
  positions: Position[];
  orders: Order[];
  trades: PaperTrade[];
}

export interface Chain {
  price: number;
  fx: number;
  iv: number;
  expiry: number;
  expiries: number[];
  rows: ({ strike: number } & Record<OptionType, { bid: number; ask: number }>)[];
}
export interface Call {
  purpose: "education" | "opinion";
  interest: "none" | "holding" | "paid";
  asset: string;
  symbol: string;
  name: string;
  side: Side;
  feed: { currency: string };
  entry: number;
  afterHours: boolean;
  target: number | null;
  stop: number | null;
  status: "open" | "closed" | "target" | "stop";
  closedAt?: number;
  exit?: number;
  now: number;
  move: number;
  best: number;
  upside: number | null;
  left: number | null;
}

export interface ShareAttachment {
  id: string | null;
  gone?: boolean;
  kind?: "portfolio" | "backtest";
  title?: string;
  returnPct?: number;
  curve?: number[];
  stats?: { label: string; value: string }[];
}
export interface Reply {
  id: string;
  author: string;
  created: number;
  body: string;
  mine: boolean;
}
export interface Post {
  id: string;
  created: number;
  body: string;
  author: string;
  call?: Call;
  share?: ShareAttachment;

  comments: boolean;
  likes: number;
  liked: boolean;
  replies: number;
  mine: boolean;
  canDelete: boolean;
}
export interface Profile {
  handle: string;
  joined: number;
  me: boolean;
  following: boolean;
  blocked: boolean;
  followers: number;
  follows: number;
  calls: number;
  average: number | null;
  inProfit: number | null;
  best: number | null;
  targets: number;
  posts: Post[];
}
export interface Person {
  handle: string;
  followers: number;
  calls: number;
  following: boolean;
  me: boolean;
}
export interface Thread {
  handle: string;
  last: string;
  mine: boolean;
  created: number;
  unread: number;
  request: boolean;
}
export interface Conversation {
  handle: string;
  left: number | null;
  messages: { id: string; body: string; created: number; mine: boolean; seen: boolean }[];
}
export interface AppConfig {
  isPublic: boolean;
  social: boolean;
  legalVersion: string;

  google?: boolean;

  aiProvider?: "OpenAI" | "Anthropic" | null;

  passwordSignup?: boolean;
  logos: boolean;
  operator: {
    name: string;
    email: string;
    address: string;
    country: string;
    euRep?: string;
    ukRep?: string;
    copyrightAgent?: string;
  };
  availability?: { blocked: string[]; theses: string[] | null };
  demo?: boolean;
  noKey?: boolean;
}

export class ApiError extends Error {
  status: number;
  constructor(message: string, status: number) {
    super(message);
    this.status = status;
  }
}

export async function api<T>(path: string, body?: object): Promise<T> {
  if (SAMPLE) {
    try {
      return await sampleApi<T>(path, body);
    } catch (e) {
      throw new ApiError((e as Error).message, (e as SampleError).status ?? 500);
    }
  }
  let res: Response;
  try {
    res = await fetch(
      `/api/${path}`,
      body
        ? { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }
        : undefined,
    );
  } catch {
    throw new ApiError("Can't reach the PaperEdge server. Is npm run dev still running?", 0);
  }
  const data = await res.json().catch(() => null);
  if (!res.ok) {
    if (!body && data?.code === "plan") {
      const backup = path.startsWith("lab/scan?")
        ? await sampleApi<T>(path).catch(() => null)
        : await sampleGet<T>(path);
      if (backup !== null) {
        if (!useSession.getState().sampled) useSession.setState({ sampled: "plan" });
        return backup;
      }
    }
    throw new ApiError(data?.error ?? "The PaperEdge server didn't respond. Start it with npm run dev.", res.status);
  }
  return data as T;
}

interface Session {
  handle: string | null;

  ready: boolean;
  unread: number;

  consent: boolean;

  notices: number;

  alerts: number;
  config: AppConfig | null;
  sampled: false | "site" | "nokey" | "plan";
  joinOpen: boolean;
  message: { text: string; bad: boolean } | null;
  version: number;
  load: () => Promise<void>;
  askJoin: (open?: boolean) => void;
  say: (text: string, bad?: boolean) => void;
  refresh: () => void;
}

const memory = new Map<string, unknown>();

export const useSession = create<Session>()((set, get) => ({
  handle: null,
  ready: false,
  unread: 0,
  consent: true,
  notices: 0,
  alerts: 0,
  config: null,
  sampled: SAMPLE ? "site" : false,
  joinOpen: false,
  message: null,
  version: 0,
  load: async () => {
    if (!get().config) {
      const config = await api<AppConfig>("config").catch(() => null);
      if (config?.noKey && !SAMPLE) {
        switchToSample();
        set({ sampled: "nokey" });
      }
      if (config) set({ config });
    }
    const me = await api<{
      handle: string | null;
      unread: number;
      consent?: boolean;
      notices?: number;
      alerts?: number;
    }>("me").catch(() => null);
    if (!me) return set({ ready: true });
    const { handle, version, ready } = get();
    const switched = me.handle !== handle;

    if (switched) memory.clear();
    set({
      handle: me.handle,
      unread: me.unread,
      consent: me.consent ?? true,
      notices: me.notices ?? 0,
      alerts: me.alerts ?? 0,
      ready: true,
      version: switched && ready ? version + 1 : version,
    });
  },
  askJoin: (open = true) => set({ joinOpen: open }),
  say: (text, bad = false) => set({ message: { text, bad } }),
  refresh: () => set((s) => ({ version: s.version + 1 })),
}));

export function useAction() {
  const [busy, setBusy] = useState(false);
  const run = useCallback(
    async <T>(path: string, body: object = {}, done?: string | ((r: T) => string)): Promise<T | null> => {
      const s = useSession.getState();
      if (!s.handle) {
        s.askJoin();
        return null;
      }
      setBusy(true);
      try {
        const result = await api<T>(path, body);
        if (done) s.say(typeof done === "string" ? done : done(result));
        s.refresh();
        return result;
      } catch (e) {
        if (e instanceof ApiError && e.status === 401) s.askJoin();
        s.say((e as Error).message, true);
        return null;
      } finally {
        setBusy(false);
      }
    },
    [],
  );
  return { busy, run };
}

export function useLive<T>(path: string | null, every = 0) {
  const version = useSession((s) => s.version);
  const handle = useSession((s) => s.handle);
  const key = path && `${handle ?? ""} ${path}`;
  const [state, setState] = useState<{ key: string | null; data: T | null; error: string }>({
    key: null,
    data: null,
    error: "",
  });
  const latest = useRef(0);
  useEffect(() => {
    if (!path || !key) return;
    let live = true;
    let timer: number | undefined;
    const load = async (first = false) => {
      if (first || !document.hidden) {
        const n = ++latest.current;
        try {
          const data = await api<T>(path);
          if (!live || n !== latest.current) return;
          if (memory.size > 120) memory.delete(memory.keys().next().value!);
          memory.set(key, data);
          setState({ key, data, error: "" });
        } catch (e) {
          if (!live || n !== latest.current) return;
          const err = e as ApiError;
          setState((s) => ({
            key,
            data: err.status === 401 || err.status === 404 ? null : s.key === key ? s.data : null,
            error: err.message,
          }));
          if (err.status === 401) void useSession.getState().load();
        }
      }
      if (live && every) timer = window.setTimeout(load, every);
    };
    void load(true);
    return () => {
      live = false;
      window.clearTimeout(timer);
    };
  }, [path, key, every, version]);
  if (state.key === key && key) return state;
  return { key, data: key ? ((memory.get(key) as T | undefined) ?? null) : null, error: "" };
}

export interface PortfolioInfo {
  id: string;
  name: string;
  main: boolean;
  created?: number;
}

export const usePortfolioPick = create<{ pf: string; setPf: (pf: string) => void }>()(
  persist((set) => ({ pf: "main", setPf: (pf) => set({ pf }) }), {
    name: "paperedge-portfolio",
    storage: createJSONStorage(() => localStorage),
  }),
);

export const inPortfolio = <T extends object>(body: T) => ({ ...body, portfolio: usePortfolioPick.getState().pf });

export function usePortfolios() {
  const handle = useSession((s) => s.handle);
  const { pf, setPf } = usePortfolioPick();
  const live = useLive<PortfolioInfo[]>(handle ? "portfolios" : null);
  useEffect(() => {
    if (live.data && !live.data.some((p) => p.id === pf)) setPf("main");
  }, [live.data, pf, setPf]);
  return { ...live, pf, setPf, current: live.data?.find((p) => p.id === pf) ?? live.data?.[0] };
}

export function usePortfolio() {
  const handle = useSession((s) => s.handle);
  const pf = usePortfolioPick((s) => s.pf);
  const out = useLive<Portfolio>(handle ? `portfolio?pf=${encodeURIComponent(pf)}` : null, 4000);

  useEffect(() => {
    if (out.error === "Portfolio not found") usePortfolioPick.getState().setPf("main");
  }, [out.error]);
  return out;
}

export const assetPath = (id: string, product?: Product) =>
  `/trade-market/${encodeURIComponent(id)}${product ? `?product=${product}` : ""}`;
export function signed(n: number | null | undefined, digits = 2) {
  if (n == null || !Number.isFinite(n)) return NO_VALUE;
  const text = n.toFixed(digits);

  return Number(text) === 0 ? `${Math.abs(Number(text)).toFixed(digits)}%` : `${n > 0 ? "+" : ""}${text}%`;
}
export const toneOf = (n: number | null | undefined) => (!n ? "flat" : n > 0 ? "pos" : "neg");

export function priceText(n: number | null | undefined) {
  if (n == null || !Number.isFinite(n)) return NO_VALUE;
  const a = Math.abs(n);
  if (a >= 100000) return n.toLocaleString("en-US", { maximumFractionDigits: 0 });
  if (a >= 100) return n.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  if (a >= 10) return n.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  if (a >= 1) return n.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 4 });
  return n.toLocaleString("en-US", { maximumSignificantDigits: 5 });
}

export function nativePrice(n: number | null | undefined, currency?: string) {
  const s = priceText(n);
  if (s === NO_VALUE || currency === "") return s;
  return !currency || currency === "USD" ? `$${s}` : `${currency} ${s}`;
}

export function bigUsd(n: number | null | undefined) {
  return n
    ? `$${new Intl.NumberFormat("en-US", { notation: "compact", maximumFractionDigits: 2 }).format(n)}`
    : NO_VALUE;
}

export function timeAgo(t: number) {
  const m = Math.max(0, (Date.now() - t) / 60000);
  if (m < 1) return "now";
  if (m < 60) return `${Math.floor(m)}m`;
  if (m < 1440) return `${Math.floor(m / 60)}h`;
  if (m < 43200) return `${Math.floor(m / 1440)}d`;
  return new Date(t).toLocaleDateString(undefined, { month: "short", day: "numeric" });
}

export const shortDate = (t: number) => new Date(t).toLocaleDateString(undefined, { month: "short", day: "numeric" });
export const dateTime = (t: number) =>
  new Date(t).toLocaleString(undefined, { month: "short", day: "numeric", hour: "2-digit", minute: "2-digit" });

export interface HoldingLot {
  id: string;
  created: number;
  asset: string;
  symbol: string;
  name: string;
  qty: number;
  price: number;
  date: string;
  fees: number;
  note: string;
  sold: { price: number; date: string; fees: number } | null;
  now: number | null;
  cost: number;
  value: number | null;
  pnl: number | null;
  pnlPct: number | null;
  days: number;
}
export interface HoldingsView {
  lots: HoldingLot[];
  totals: {
    value: number;
    cost: number;
    pnl: number;
    pnlPct: number | null;
    realized: number;
    open: number;
    closed: number;
    unpriced: number;
  };
  allocation: {
    asset: string;
    symbol: string;
    name: string;
    qty: number;
    value: number;
    cost: number;
    share: number;
    avgPrice: number;
    pnl: number;
  }[];
}

interface BotLog {
  at: number;
  kind: "start" | "open" | "close" | "skip" | "pause" | "resume" | "example";
  text: string;
  price?: number | null;
  pnl?: number;
}
export interface Bot {
  id: string;
  created: number;
  name: string;
  source: "backtest" | "scan";
  strategy: RuleStrategy;
  tf: string;
  asset: { id: string; symbol: string };
  product: Product;
  portfolio: string;
  amount: number;
  active: boolean;
  stats: { trades: number; wins: number; pnl: number };
  log: BotLog[];
  position: {
    id: string;
    side: string;
    entry: number;
    qty: number;
    sl: number | null;
    tp: number | null;
    opened: number;
    cost: number;
  } | null;
}
export interface BotProposal {
  ref: string;
  name: string;
  asset: string;
  symbol: string;
  tf: string;
  strategy: RuleStrategy;
  portfolio: string;
  portfolioName: string;
  amount: number;
  verdict?: string;
}

export interface ChartScan {
  asset: { id: string; symbol: string; name: string };
  tf: string;
  range: string;
  bars: Bar[];
  from: number;
  to: number;
  count: number;
  lastPrice: number;
  changePct: number;
  high: number;
  low: number;
  trend: { direction: "up" | "down" | "sideways"; strength: "weak" | "moderate" | "strong"; summary: string };
  setup: { shape: string; name: string; summary: string };
  levels: { kind: "support" | "resistance"; price: number; touches: number; strength: string; note: string }[];
  trendlines: {
    kind: "support" | "resistance";
    from: { t: number; price: number };
    to: { t: number; price: number };
  }[];
  scenarios: {
    name: string;
    bias: "up" | "down" | "sideways";
    chance: "low" | "medium" | "high";
    trigger: string;
    target: number | null;
    invalidation: number | null;
    detail: string;
  }[];
  risk: { level: "low" | "medium" | "high" | "very high"; atrPct: number; warning: string; points: string[] };
  beginner: string[];
  at: number;
}
