import type { Account, Settings, Strategy, Trade } from "./types";
import { EMOTIONS } from "./types";
import { dayKey, holdMinutes, riskFromStop, tradeR } from "./format";

interface Summary {
  count: number;
  wins: number;
  losses: number;
  breakeven: number;
  winRate: number;
  net: number;
  grossProfit: number;
  grossLoss: number;
  profitFactor: number;
  avgWin: number;
  avgLoss: number;
  payoff: number;
  expectancy: number;
  avgR?: number;
  totalR?: number;
  rCount: number;
  largestWin: number;
  largestLoss: number;
  maxDrawdown: number;
  maxWinStreak: number;
  maxLossStreak: number;
  avgHoldMin: number;
  fees: number;
}

function sortByOpen(trades: Trade[]) {
  return [...trades].sort((a, b) => +new Date(a.openTime) - +new Date(b.openTime));
}
export function sortByClose(trades: Trade[]) {
  return [...trades].sort((a, b) => +new Date(a.closeTime) - +new Date(b.closeTime));
}

export function summarize(trades: Trade[]): Summary {
  const sorted = sortByClose(trades);
  let wins = 0,
    losses = 0,
    be = 0,
    gp = 0,
    gl = 0,
    lw = 0,
    ll = 0,
    fees = 0,
    hold = 0;
  let eq = 0,
    peak = 0,
    mdd = 0,
    ws = 0,
    ls = 0,
    mws = 0,
    mls = 0;
  let rSum = 0,
    rCount = 0;
  for (const t of sorted) {
    const p = t.pnl;
    fees += t.fees || 0;
    hold += holdMinutes(t);
    if (p > 0) {
      wins++;
      gp += p;
      lw = Math.max(lw, p);
      ws++;
      ls = 0;
    } else if (p < 0) {
      losses++;
      gl += -p;
      ll = Math.min(ll, p);
      ls++;
      ws = 0;
    } else {
      be++;
    }
    mws = Math.max(mws, ws);
    mls = Math.max(mls, ls);
    eq += p;
    peak = Math.max(peak, eq);
    mdd = Math.max(mdd, peak - eq);
    const r = tradeR(t);
    if (r !== undefined && Number.isFinite(r)) {
      rSum += r;
      rCount++;
    }
  }
  const n = trades.length;
  const decided = wins + losses;
  const avgWin = wins ? gp / wins : 0;
  const avgLoss = losses ? gl / losses : 0;
  return {
    count: n,
    wins,
    losses,
    breakeven: be,
    winRate: decided ? wins / decided : 0,
    net: gp - gl,
    grossProfit: gp,
    grossLoss: gl,
    profitFactor: gl ? gp / gl : gp > 0 ? Infinity : 0,
    avgWin,
    avgLoss,
    payoff: avgLoss ? avgWin / avgLoss : avgWin > 0 ? Infinity : 0,
    expectancy: n ? (gp - gl) / n : 0,
    avgR: rCount ? rSum / rCount : undefined,
    totalR: rCount ? rSum : undefined,
    rCount,
    largestWin: lw,
    largestLoss: ll,
    maxDrawdown: mdd,
    maxWinStreak: mws,
    maxLossStreak: mls,
    avgHoldMin: n ? hold / n : 0,
    fees,
  };
}

export function equityCurve(trades: Trade[], start = 0) {
  let eq = start;
  return sortByClose(trades).map((t, i) => {
    eq += t.pnl;
    return { i: i + 1, date: dayKey(t.closeTime), equity: Math.round(eq * 100) / 100, pnl: t.pnl, symbol: t.symbol };
  });
}

export function dailyPnl(trades: Trade[]) {
  const m = new Map<string, { pnl: number; count: number; wins: number }>();
  for (const t of trades) {
    const k = dayKey(t.closeTime);
    const d = m.get(k) ?? { pnl: 0, count: 0, wins: 0 };
    d.pnl += t.pnl;
    d.count++;
    if (t.pnl > 0) d.wins++;
    m.set(k, d);
  }
  return m;
}

export interface Group {
  key: string;
  label: string;
  color?: string;
  s: Summary;
  trades: Trade[];
}

export function groupBy(
  trades: Trade[],
  keyFn: (t: Trade) => string | string[] | undefined,
  labelFn?: (k: string) => string,
): Group[] {
  const m = new Map<string, Trade[]>();
  for (const t of trades) {
    const k = keyFn(t);
    const keys = Array.isArray(k) ? k : k === undefined ? [] : [k];
    for (const kk of keys) {
      if (!m.has(kk)) m.set(kk, []);
      m.get(kk)!.push(t);
    }
  }
  return [...m.entries()]
    .map(([key, ts]) => ({ key, label: labelFn ? labelFn(key) : key, s: summarize(ts), trades: ts }))
    .sort((a, b) => b.s.net - a.s.net);
}

export const WEEKDAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

export function sessionOf(iso: string) {
  const h = new Date(iso).getUTCHours();
  if (h >= 0 && h < 7) return "Asia";
  if (h >= 7 && h < 12) return "London";
  if (h >= 12 && h < 17) return "New York";
  return "After hours";
}

export const emotionLabel = (id: string) => {
  const e = EMOTIONS.find((x) => x.id === id);
  return e ? e.label : id;
};

export type FlagId = "revenge" | "noStop" | "oversized" | "overtrading" | "pastLimit" | "brokePlan" | "tilt";

export const FLAG_META: Record<FlagId, { label: string; desc: string }> = {
  revenge: { label: "Revenge trade", desc: "Opened shortly after a loss closed." },
  noStop: { label: "No stop loss", desc: "No stop / defined risk on the trade." },
  oversized: { label: "Oversized", desc: "Risk bigger than your max risk per trade, or size way above your normal." },
  overtrading: { label: "Overtrading", desc: "Taken after you already hit your max trades for the day." },
  pastLimit: { label: "Past daily limit", desc: "Opened after the day was already past your daily loss limit." },
  brokePlan: { label: "Broke plan", desc: "You marked it as not following your plan." },
  tilt: { label: "Tilt sizing", desc: "Size increased right after a loss. Classic martingale behaviour." },
};

export function computeFlags(trades: Trade[], settings: Settings, accounts: Account[]) {
  const flags = new Map<string, FlagId[]>();
  const byAcc = new Map<string, Trade[]>();
  for (const t of trades) {
    if (!byAcc.has(t.accountId)) byAcc.set(t.accountId, []);
    byAcc.get(t.accountId)!.push(t);
  }
  for (const [accId, list] of byAcc) {
    const acc = accounts.find((a) => a.id === accId);
    const sorted = sortByOpen(list);

    const sizeBySym = new Map<string, number[]>();
    for (const t of sorted) {
      const arr = sizeBySym.get(t.symbol) ?? [];
      arr.push(t.qty);
      sizeBySym.set(t.symbol, arr);
    }
    const median = (a: number[]) => {
      const s = [...a].sort((x, y) => x - y);
      return s[Math.floor(s.length / 2)] ?? 0;
    };
    const medSize = new Map([...sizeBySym].map(([k, v]) => [k, median(v)]));
    let balance = acc?.startingBalance ?? 0;
    const closedBefore = sortByClose(list);
    const dayCount = new Map<string, number>();
    const dayClosed = new Map<string, number>();
    let ptr = 0;
    let last: Trade | undefined;

    for (const t of sorted) {
      const f: FlagId[] = [];
      const open = +new Date(t.openTime);

      while (ptr < closedBefore.length && +new Date(closedBefore[ptr].closeTime) <= open) {
        const p = closedBefore[ptr++];
        balance += p.pnl;
        const k = dayKey(p.closeTime);
        dayClosed.set(k, (dayClosed.get(k) ?? 0) + p.pnl);
        last = p;
      }

      if (last && last.pnl < 0 && open - +new Date(last.closeTime) <= settings.revengeWindowMin * 60000)
        f.push("revenge");
      if (last && last.pnl < 0 && last.symbol === t.symbol && t.qty > last.qty * 1.4) f.push("tilt");

      const risk = t.riskAmount ?? riskFromStop(t);
      if (!risk) f.push("noStop");
      const med = medSize.get(t.symbol) ?? 0;
      if (
        (risk && balance > 0 && risk > balance * (settings.maxRiskPct / 100) * 1.25) ||
        (med > 0 && t.qty >= med * 2 && sizeBySym.get(t.symbol)!.length >= 4)
      )
        f.push("oversized");

      const dk = dayKey(t.openTime);
      const c = (dayCount.get(dk) ?? 0) + 1;
      dayCount.set(dk, c);
      if (settings.maxTradesPerDay > 0 && c > settings.maxTradesPerDay) f.push("overtrading");

      const dayLoss = dayClosed.get(dk) ?? 0;
      if (settings.dailyLossLimit > 0 && dayLoss <= -settings.dailyLossLimit) f.push("pastLimit");
      if (t.followedPlan === false) f.push("brokePlan");
      flags.set(t.id, f);
    }
  }
  return flags;
}

interface Leak {
  id: FlagId;
  count: number;
  net: number;
  winRate: number;
  share: number;
}

export function leaks(trades: Trade[], flags: Map<string, FlagId[]>): Leak[] {
  const ids = Object.keys(FLAG_META) as FlagId[];
  return ids
    .map((id) => {
      const ts = trades.filter((t) => flags.get(t.id)?.includes(id));
      const s = summarize(ts);
      return {
        id,
        count: ts.length,
        net: s.net,
        winRate: s.winRate,
        share: trades.length ? ts.length / trades.length : 0,
      };
    })
    .filter((l) => l.count > 0)
    .sort((a, b) => a.net - b.net);
}

const MIN_FOR_VERDICT = 5;

interface Discipline {
  score: number;
  verdict: "Trader" | "Developing" | "Gambler" | "Too early" | "No data";
  parts: { label: string; value: number; weight: number }[];
  cleanNet: number;
  dirtyNet: number;
  cleanCount: number;
  dirtyCount: number;
}

export function discipline(trades: Trade[], flags: Map<string, FlagId[]>): Discipline {
  if (!trades.length)
    return { score: 0, verdict: "No data", parts: [], cleanNet: 0, dirtyNet: 0, cleanCount: 0, dirtyCount: 0 };
  const n = trades.length;
  const without = (id: FlagId) => trades.filter((t) => !flags.get(t.id)?.includes(id)).length / n;
  const planKnown = trades.filter((t) => t.followedPlan !== null);
  const plan = planKnown.length ? planKnown.filter((t) => t.followedPlan).length / planKnown.length : 0.5;
  const journaled = trades.filter((t) => t.strategyId && (t.notes || t.tags.length || t.emotionBefore)).length / n;
  const parts = [
    { label: "Followed plan", value: plan, weight: 25 },
    { label: "Stop loss defined", value: without("noStop"), weight: 20 },
    {
      label: "No revenge / tilt",
      value: trades.filter((t) => !flags.get(t.id)?.some((f) => f === "revenge" || f === "tilt")).length / n,
      weight: 20,
    },
    { label: "Sized correctly", value: without("oversized"), weight: 15 },
    {
      label: "Respected limits",
      value: trades.filter((t) => !flags.get(t.id)?.some((f) => f === "overtrading" || f === "pastLimit")).length / n,
      weight: 10,
    },
    { label: "Journaled properly", value: journaled, weight: 10 },
  ];
  const clean = trades.filter((t) => !flags.get(t.id)?.length);
  const dirty = trades.filter((t) => flags.get(t.id)?.length);

  const weighted = parts.reduce((s, p) => s + p.value * p.weight, 0);
  const score = Math.round(weighted * 0.5 + (clean.length / n) * 100 * 0.5);
  return {
    score,

    verdict: n < MIN_FOR_VERDICT ? "Too early" : score >= 80 ? "Trader" : score >= 55 ? "Developing" : "Gambler",
    parts,
    cleanNet: summarize(clean).net,
    dirtyNet: summarize(dirty).net,
    cleanCount: clean.length,
    dirtyCount: dirty.length,
  };
}

export function strategyName(strategies: Strategy[], id?: string) {
  if (!id) return "No strategy";
  return strategies.find((s) => s.id === id)?.name ?? "Unknown";
}

export function edgeVerdict(s: Summary) {
  if (s.count < 15)
    return { label: "Unproven", tone: "info" as const, hint: `Need ${15 - s.count} more trades for a real sample` };
  if (s.expectancy > 0 && s.profitFactor >= 1.3)
    return { label: "Has edge", tone: "good" as const, hint: "Positive expectancy over a fair sample" };
  if (s.expectancy > 0)
    return { label: "Thin edge", tone: "warn" as const, hint: "Barely profitable. Tighten the rules" };
  return { label: "Bleeding", tone: "bad" as const, hint: "Negative expectancy. Stop or fix" };
}

export function filterRange(trades: Trade[], range: string) {
  if (range === "all") return trades;
  const now = new Date();
  let from: number;
  if (range === "ytd") from = +new Date(now.getFullYear(), 0, 1);
  else from = +now - parseInt(range) * 86400000;
  return trades.filter((t) => +new Date(t.closeTime) >= from);
}
