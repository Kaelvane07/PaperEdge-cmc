import {
  EMOTIONS,
  type Account,
  type DayNote,
  type Emotion,
  type Market,
  type Settings,
  type Strategy,
  type Trade,
} from "./types";

export const MAX_BACKUP_BYTES = 25_000_000;
export const MAX_CSV_BYTES = 5_000_000;
export const MAX_CSV_ROWS = 20_000;
export const MAX_SHOTS = 8;

const IMAGE_DATA = /^data:image\/(png|jpeg|webp|gif);base64,[A-Za-z0-9+/=]+$/;

export const isInlineImage = (value: string) => value.length < 4_000_000 && IMAGE_DATA.test(value);

export function safeLink(value: string): string | null {
  try {
    const url = new URL(value);
    return url.protocol === "https:" && !url.username && !url.password ? url.href : null;
  } catch {
    return null;
  }
}

type Raw = Record<string, unknown>;
const record = (v: unknown): Raw => (v && typeof v === "object" && !Array.isArray(v) ? (v as Raw) : {});
const list = (v: unknown, max: number): unknown[] => (Array.isArray(v) ? v.slice(0, max) : []);
const str = (v: unknown, max: number, fallback = "") => (typeof v === "string" ? v.slice(0, max) : fallback);
const num = (v: unknown, fallback = 0) =>
  typeof v === "number" && Number.isFinite(v) && Math.abs(v) < 1e15 ? v : fallback;
const maybe = (v: unknown) => (typeof v === "number" && Number.isFinite(v) ? v : undefined);
const color = (v: unknown) => (typeof v === "string" && /^#[0-9a-f]{6}$/i.test(v) ? v : "#a0a0ab");
const date = (v: unknown) => (typeof v === "string" && !Number.isNaN(Date.parse(v)) ? new Date(v).toISOString() : null);
const id = (v: unknown) => (typeof v === "string" && /^[\w-]{1,64}$/.test(v) ? v : null);
const words = (v: unknown, count: number, max = 60) =>
  list(v, count).flatMap((x) => (typeof x === "string" && x ? [x.slice(0, max)] : []));
const currency = (v: unknown) => (typeof v === "string" && /^[A-Z]{3,4}$/.test(v) ? v : "USD");
const emotion = (v: unknown) => EMOTIONS.find((e) => e.id === v)?.id as Emotion | undefined;
const score = (v: unknown) => ([1, 2, 3, 4, 5].includes(v as number) ? (v as number) : undefined);
const MARKETS: Market[] = ["forex", "crypto", "stocks", "futures", "options", "indices", "other"];

function trade(value: unknown): Trade[] {
  const t = record(value);
  const key = id(t.id),
    account = id(t.accountId),
    openTime = date(t.openTime);
  const symbol = str(t.symbol, 30).trim();
  if (!key || !account || !openTime || !symbol) return [];
  return [
    {
      id: key,
      accountId: account,
      symbol,
      openTime,
      market: MARKETS.find((m) => m === t.market) ?? "other",
      side: t.side === "short" ? "short" : "long",
      closeTime: date(t.closeTime) ?? openTime,
      entry: num(t.entry),
      exit: num(t.exit),
      qty: num(t.qty, 1),
      multiplier: num(t.multiplier, 1),
      stop: maybe(t.stop),
      target: maybe(t.target),
      riskAmount: maybe(t.riskAmount),
      fees: num(t.fees),
      pnl: num(t.pnl),
      strategyId: id(t.strategyId) ?? undefined,
      tags: words(t.tags, 30),
      mistakes: words(t.mistakes, 30),
      emotionBefore: emotion(t.emotionBefore),
      emotionAfter: emotion(t.emotionAfter),
      confidence: score(t.confidence),
      rating: score(t.rating),
      followedPlan: typeof t.followedPlan === "boolean" ? t.followedPlan : null,
      notes: str(t.notes, 10_000),
      lesson: str(t.lesson, 2000),
      screenshots: list(t.screenshots, MAX_SHOTS).flatMap((s) =>
        typeof s !== "string" ? [] : isInlineImage(s) ? [s] : (safeLink(s) ?? []),
      ),
      source: str(t.source, 40, "backup"),
      status: t.status === "open" ? "open" : "closed",
      reviewed: typeof t.reviewed === "boolean" ? t.reviewed : undefined,
      createdAt: date(t.createdAt) ?? openTime,
    },
  ];
}

export interface Backup {
  trades: Trade[];
  accounts: Account[];
  strategies: Strategy[];
  notes: DayNote[];
  tagLibrary: string[];
  mistakeLibrary: string[];
  settings: Partial<Settings>;
}

export function cleanBackup(value: unknown): Backup {
  const b = record(value);
  if (!Array.isArray(b.trades)) throw new Error("Not a PaperEdge backup");

  const trades = [
    ...new Map(
      b.trades
        .slice(0, 50_000)
        .flatMap(trade)
        .map((t) => [t.id, t]),
    ).values(),
  ];
  const accounts = list(b.accounts, 50).flatMap((value): Account[] => {
    const a = record(value),
      key = id(a.id);
    return key
      ? [
          {
            id: key,
            name: str(a.name, 60, "Account"),
            broker: str(a.broker, 60),
            currency: currency(a.currency),
            startingBalance: num(a.startingBalance),
            color: color(a.color),
          },
        ]
      : [];
  });
  if (!accounts.length)
    accounts.push({
      id: "restored",
      name: "Main account",
      broker: "Manual",
      currency: "USD",
      startingBalance: 10000,
      color: "#a0a0ab",
    });
  const known = new Set(accounts.map((a) => a.id));
  for (const t of trades) if (!known.has(t.accountId)) t.accountId = accounts[0].id;

  const strategies = list(b.strategies, 200).flatMap((value): Strategy[] => {
    const s = record(value),
      key = id(s.id);
    return key
      ? [
          {
            id: key,
            name: str(s.name, 80, "Strategy"),
            description: str(s.description, 2000),
            rules: words(s.rules, 40, 300),
            color: color(s.color),
          },
        ]
      : [];
  });
  const notes = list(b.notes, 5000).flatMap((value): DayNote[] => {
    const n = record(value);
    return typeof n.date === "string" && /^\d{4}-\d{2}-\d{2}$/.test(n.date)
      ? [{ date: n.date, mood: emotion(n.mood), plan: str(n.plan, 5000), review: str(n.review, 5000) }]
      : [];
  });

  const s = record(b.settings);
  const settings: Partial<Settings> = {};
  if (typeof s.traderName === "string") settings.traderName = s.traderName.slice(0, 40);
  if (s.currency) settings.currency = currency(s.currency);
  for (const k of ["maxRiskPct", "dailyLossLimit", "maxTradesPerDay", "revengeWindowMin"] as const) {
    const n = maybe(s[k]);
    if (n !== undefined && n >= 0 && n < 1e12) settings[k] = n;
  }
  if (typeof s.hideAmountsOnShare === "boolean") settings.hideAmountsOnShare = s.hideAmountsOnShare;

  return {
    trades,
    accounts,
    strategies,
    notes,
    settings,
    tagLibrary: words(b.tagLibrary, 200),
    mistakeLibrary: words(b.mistakeLibrary, 200),
  };
}
