import { valueLots } from "../../server/holdings.mjs";
import { backtest } from "../../server/lab/backtest.mjs";
import { parseStrategy } from "../../server/lab/strategy.mjs";
import { parseFees } from "../../server/fees.mjs";
import { uid } from "./format";

const KEY = "paperedge-sample-v1";
const START = 100_000;
const SPREAD = 0.001;
const FEE = { spot: 0.001, perp: 0.0005 };

type Json = Record<string, unknown>;
interface Pos {
  id: string;
  asset: string;
  symbol: string;
  name: string;
  kind: "spot" | "perp";
  side: "long" | "short";
  entry: number;
  qty: number;
  cost: number;
  margin?: number;
  leverage: number;
  mode?: string;
  tp: number | null;
  sl: number | null;
  opened: number;
  created: number;
  strategy?: string;
  note?: string;
}
interface State {
  cash: number;
  positions: Pos[];
  trades: Json[];
  lots: Json[];
  bots: Json[];
  watches: Json[];
}

class LocalError extends Error {
  status = 400;
}

type Getter = <T>(path: string) => Promise<T | null>;

function load(): State | null {
  try {
    const raw = localStorage.getItem(KEY);
    return raw ? (JSON.parse(raw) as State) : null;
  } catch {
    return null;
  }
}
function save(s: State) {
  try {
    localStorage.setItem(KEY, JSON.stringify(s));
  } catch {}
}
export function resetLocal() {
  try {
    localStorage.removeItem(KEY);
  } catch {}
}
const hasLocal = () => load() !== null;

async function state(get: Getter): Promise<State> {
  const have = load();
  if (have) return have;
  const pf = await get<{ cash: number; positions: Pos[]; trades: Json[] }>("portfolio?pf=main");
  const holdings = await get<{ lots: Json[] }>("holdings");
  const bots = (await get<Json[]>("bots")) ?? [];
  const watches = (await get<Json[]>("watches")) ?? [];
  const fresh: State = {
    cash: pf?.cash ?? START,
    positions: (pf?.positions ?? []).map((p) => ({ ...p })),
    trades: pf?.trades ?? [],
    lots: (holdings?.lots ?? []).map(({ id, created, asset, symbol, name, qty, price, date, fees, note, sold }) => ({
      id,
      created,
      asset,
      symbol,
      name,
      qty,
      price,
      date,
      fees,
      note,
      sold,
    })),
    bots,
    watches,
  };
  save(fresh);
  return fresh;
}

async function quote(get: Getter, id: string, kind: string) {
  const enc = encodeURIComponent(id);
  const q =
    (await get<{ price: number; asset: { symbol: string; name: string; products: string[] } }>(
      `quote?id=${enc}&product=${kind}`,
    )) ??
    (await get<{ price: number; asset: { symbol: string; name: string; products: string[] } }>(
      `quote?id=${enc}&product=spot`,
    ));
  if (!q?.price) throw new LocalError("This market isn't in the sample. Try BTC, ETH or SOL.");
  return q;
}

function value(p: Pos, mark: number) {
  const sign = p.side === "long" ? 1 : -1;
  if (p.kind === "spot") {
    const v = p.qty * mark * (1 - FEE.spot);
    return { value: v, basis: p.cost, pnl: v - p.cost, liq: null };
  }
  const margin = p.margin ?? p.cost;
  const pnl = sign * (mark - p.entry) * p.qty - p.qty * mark * FEE.perp;
  const liq = p.entry * (1 - (sign * 0.9) / p.leverage);
  return { value: Math.max(0, margin + pnl), basis: margin, pnl, liq };
}

async function portfolio(get: Getter, s: State) {
  const marks = new Map<string, number>();
  for (const p of s.positions) if (!marks.has(p.asset)) marks.set(p.asset, (await quote(get, p.asset, p.kind)).price);
  const positions = s.positions.map((p) => {
    const mark = marks.get(p.asset)!;
    const v = value(p, mark);
    return {
      ...p,
      feed: { currency: "USD" },
      fees: p.kind === "spot" ? { rate: FEE.spot } : { taker: FEE.perp, maker: 0.0002 },
      ...v,
      pnlPct: v.basis ? (v.pnl / v.basis) * 100 : 0,
      mark,
      underlying: mark,
      fx: 1,
      marketOpen: true,
    };
  });
  const open = positions.reduce((sum, p) => sum + p.pnl, 0);
  const held = positions.reduce((sum, p) => sum + p.value, 0);
  return {
    start: START,
    cash: s.cash,
    available: s.cash,
    reserved: 0,
    equity: s.cash + held,
    open,
    positions,
    orders: [],
    trades: s.trades,
  };
}

async function holdings(get: Getter, s: State) {
  const prices = new Map<string, number>();
  for (const l of s.lots)
    if (!l.sold && !prices.has(l.asset as string))
      prices.set(l.asset as string, (await quote(get, l.asset as string, "spot")).price);
  const out = valueLots(s.lots, prices);
  out.lots.sort(
    (x: Json, y: Json) => Number(!!x.sold) - Number(!!y.sold) || String(y.date).localeCompare(String(x.date)),
  );
  return out;
}

async function closeOf(get: Getter, id: string, date: string) {
  const bars = await get<{ t: number; c: number }[]>(`candles?id=${encodeURIComponent(id)}&product=spot&tf=1d`);
  const t = Date.parse(`${date}T00:00:00Z`);
  const bar = (bars ?? []).filter((b) => b.t <= t).at(-1);
  if (!bar || t - bar.t > 7 * 86_400_000)
    throw new LocalError("The sample only has about the last year of prices. Type the price you paid.");
  return bar.c;
}

const positiveNum = (v: unknown, label: string) => {
  const n = Number(v);
  if (!Number.isFinite(n) || n <= 0) throw new LocalError(`Enter a valid ${label}`);
  return n;
};

export async function localGet<T>(path: string, get: Getter): Promise<T | undefined> {
  if (path.startsWith("holdings/price?")) {
    const q = new URLSearchParams(path.slice("holdings/price?".length));
    const id = q.get("id") ?? "";
    const date = q.get("date") ?? "";
    const today = new Date().toISOString().slice(0, 10);
    if (date >= today) return { price: (await quote(get, id, "spot")).price, date: today, source: "now" } as T;
    return { price: await closeOf(get, id, date), date, source: "close" } as T;
  }
  if (!hasLocal()) return undefined;
  const s = await state(get);
  if (path === "portfolio?pf=main" || path === "portfolio?pf=") return (await portfolio(get, s)) as T;
  if (path === "holdings") return (await holdings(get, s)) as T;
  if (path === "bots") return s.bots as T;
  if (path === "watches") return s.watches as T;
  return undefined;
}

export async function localPost<T>(path: string, body: Json, get: Getter): Promise<T | undefined> {
  if (path === "lab/run") {
    const id = String(body.asset ?? "");
    const enc = encodeURIComponent(id);
    const strategy = parseStrategy(body.strategy);
    const { rate } = parseFees("backtest", body.fees);
    const history = await get<{ bars: Json[] }>(`lab/history?id=${enc}&tf=1d`);
    const bars = history?.bars ?? (await get<Json[]>(`candles?id=${enc}&product=spot&tf=1d`));
    if (!bars?.length) throw new LocalError("The sample has daily history for BTC and ETH. Test on those.");
    return { strategy, result: backtest(bars, strategy, rate) } as T;
  }

  const known =
    /^(orders|reset|holdings|bots|watches)$/.test(path) ||
    /^(positions|holdings|bots|watches)\/[^/]+(\/(close|edit|sell|delete))?$/.test(path);
  if (!known) return undefined;
  const s = await state(get);
  const done = (out: unknown) => {
    save(s);
    return out as T;
  };

  if (path === "orders") {
    if ((body.type ?? "market") !== "market")
      throw new LocalError("In the demo, orders fill at the market price. Limit and stop orders need the live app.");
    const kind = body.kind === "perp" ? "perp" : body.kind === "spot" ? "spot" : null;
    if (!kind) throw new LocalError("Options need the live app. Try spot or perp.");
    const amount = positiveNum(body.amount, "amount");
    const q = await quote(get, String(body.asset), kind);
    const side = body.side === "short" ? "short" : "long";
    if (kind === "spot" && side === "short") {
      const held = s.positions.filter((p) => p.kind === "spot" && p.asset === body.asset);
      const total = held.reduce((sum, p) => sum + p.qty * q.price, 0);
      if (!total) throw new LocalError(`You don't own any ${q.asset.symbol}. Buy first, or use Perp to bet on a drop.`);
      const share = Math.min(1, amount / total);
      for (const p of held) closePos(s, p, q.price * (1 - SPREAD), share, "sold");
      return done({ status: "filled" });
    }
    const leverage = kind === "perp" ? Math.max(1, Math.min(20, Math.round(Number(body.leverage ?? 1)))) : 1;
    const cost = amount * (1 + (kind === "spot" ? FEE.spot : FEE.perp * leverage));
    if (cost > s.cash)
      throw new LocalError(`Not enough practice cash. You have $${Math.floor(s.cash).toLocaleString()}.`);
    const entry = q.price * (side === "long" ? 1 + SPREAD : 1 - SPREAD);
    const now = Date.now();
    const pos: Pos = {
      id: uid(),
      asset: String(body.asset),
      symbol: q.asset.symbol,
      name: q.asset.name,
      kind,
      side,
      entry,
      qty: (amount * leverage) / entry,
      cost,
      ...(kind === "perp" && { margin: amount, mode: "isolated" }),
      leverage,
      tp: Number(body.tp) > 0 ? Number(body.tp) : null,
      sl: Number(body.sl) > 0 ? Number(body.sl) : null,
      opened: now,
      created: now,
      strategy: typeof body.strategy === "string" ? body.strategy : "",
      note: typeof body.note === "string" ? body.note : "",
    };
    s.cash -= cost;
    s.positions.push(pos);
    return done({ status: "filled", position: pos });
  }

  if (path === "reset") {
    resetLocal();
    return { ok: true } as T;
  }

  const [kindPath, id, action] = path.split("/");
  if (kindPath === "positions") {
    const p = s.positions.find((x) => x.id === id);
    if (!p) throw new LocalError("That position is already closed");
    const q = await quote(get, p.asset, p.kind);
    if (action === "close") {
      const fraction = Math.min(1, positiveNum(body.fraction ?? 1, "size"));
      closePos(s, p, q.price * (p.side === "long" ? 1 - SPREAD : 1 + SPREAD), fraction, "closed");
      return done({ ok: true });
    }
    if (action === "edit") {
      p.tp = Number(body.tp) > 0 ? Number(body.tp) : null;
      p.sl = Number(body.sl) > 0 ? Number(body.sl) : null;
      return done({ ok: true });
    }
  }

  if (kindPath === "holdings") {
    if (!id) {
      const q = await quote(get, String(body.asset), "spot");
      const lot = {
        id: uid(),
        created: Date.now(),
        asset: String(body.asset),
        symbol: q.asset.symbol,
        name: q.asset.name,
        qty: positiveNum(body.qty, "quantity"),
        price: positiveNum(body.price, "buy price"),
        date: String(body.date ?? "").slice(0, 10),
        fees: Math.max(0, Number(body.fees) || 0),
        note: typeof body.note === "string" ? body.note.slice(0, 200) : "",
        sold: null,
      };
      s.lots.push(lot);
      return done(lot);
    }
    const lot = s.lots.find((l) => l.id === id);
    if (!lot) throw new LocalError("Holding not found");
    if (action === "delete") {
      s.lots = s.lots.filter((l) => l.id !== id);
      return done({ ok: true });
    }
    if (action === "sell") {
      const qty = body.qty === undefined ? (lot.qty as number) : positiveNum(body.qty, "quantity");
      const sold = {
        price: positiveNum(body.price, "sell price"),
        date: String(body.date).slice(0, 10),
        fees: Math.max(0, Number(body.fees) || 0),
      };
      if (qty < (lot.qty as number) * 0.999999) {
        const share = qty / (lot.qty as number);
        s.lots.push({ ...lot, id: uid(), qty, fees: (lot.fees as number) * share, sold });
        lot.qty = (lot.qty as number) - qty;
        lot.fees = (lot.fees as number) * (1 - share);
      } else lot.sold = sold;
      return done({ ok: true });
    }
    if (action === "edit") {
      Object.assign(lot, {
        qty: positiveNum(body.qty ?? lot.qty, "quantity"),
        price: positiveNum(body.price ?? lot.price, "buy price"),
      });
      return done({ ok: true });
    }
  }

  if (kindPath === "bots") {
    if (!id) {
      const strategy = parseStrategy(body.strategy);
      const q = await quote(get, String(body.asset), "spot");
      const bot = {
        id: uid(),
        created: Date.now(),
        name: typeof body.name === "string" && body.name ? body.name : `${strategy.name} bot`,
        source: "backtest",
        strategy,
        tf: body.tf,
        asset: { id: String(body.asset), symbol: q.asset.symbol },
        product: strategy.side === "short" || strategy.leverage > 1 ? "perp" : "spot",
        portfolio: body.portfolio ?? "main",
        amount: positiveNum(body.amount, "amount per trade"),
        active: true,
        stats: { trades: 0, wins: 0, pnl: 0 },
        log: [
          {
            at: Date.now(),
            kind: "start",
            text: `Started. Watching ${q.asset.symbol} ${body.tf} candles for the entry rules.`,
          },
        ],
        position: null,
      };
      s.bots.unshift(bot);
      return done(bot);
    }
    const bot = s.bots.find((b) => b.id === id);
    if (!bot) throw new LocalError("Bot not found");
    if (action === "delete") {
      s.bots = s.bots.filter((b) => b.id !== id);
      return done({ ok: true });
    }
    if (typeof body.active === "boolean" && body.active !== bot.active) {
      bot.active = body.active;
      bot.log = [
        { at: Date.now(), kind: body.active ? "resume" : "pause", text: body.active ? "Resumed" : "Paused" },
        ...(bot.log as Json[]),
      ];
    }
    if (body.amount !== undefined) bot.amount = positiveNum(body.amount, "amount per trade");
    return done(bot);
  }

  if (kindPath === "watches") {
    if (!id) {
      const strategy = parseStrategy(body.strategy);
      const ids = Array.isArray(body.assets) ? body.assets.map(String) : [];
      if (!ids.length) throw new LocalError("Pick at least one market");
      const assets = [];
      for (const a of ids) assets.push({ id: a, symbol: (await quote(get, a, "spot")).asset.symbol });
      const watch = {
        id: uid(),
        created: Date.now(),
        name: body.name || strategy.name,
        strategy,
        tf: body.tf,
        assets,
        active: true,
      };
      s.watches.unshift(watch);
      return done(watch);
    }
    const watch = s.watches.find((w) => w.id === id);
    if (!watch) throw new LocalError("Strategy not found");
    if (action === "delete") {
      s.watches = s.watches.filter((w) => w.id !== id);
      return done({ ok: true });
    }
    if (typeof body.active === "boolean") watch.active = body.active;
    if (typeof body.name === "string" && body.name) watch.name = body.name;
    return done(watch);
  }
  return undefined;
}

function closePos(s: State, p: Pos, price: number, fraction: number, reason: string) {
  const part = fraction >= 0.999999 ? 1 : fraction;
  const v = value(p, price);
  const credit = v.value * part;
  const cost = p.cost * part;
  s.cash += credit;
  s.trades.unshift({
    id: uid(),
    asset: p.asset,
    symbol: p.symbol,
    name: p.name,
    kind: p.kind,
    side: p.side,
    strategy: p.strategy,
    leverage: p.leverage,
    currency: "USD",
    entry: p.entry,
    exit: price,
    qty: p.qty * part,
    opened: p.opened,
    created: Date.now(),
    reason,
    cost,
    pnl: credit - cost,
  });
  if (part === 1) s.positions = s.positions.filter((x) => x.id !== p.id);
  else {
    p.qty *= 1 - part;
    p.cost *= 1 - part;
    if (p.margin) p.margin *= 1 - part;
  }
}
