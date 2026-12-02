import Papa from "papaparse";
import type { Market, Side, Trade } from "./types";
import { riskFromStop, uid } from "./format";

export type FieldKey =
  | "symbol"
  | "side"
  | "openTime"
  | "closeTime"
  | "entry"
  | "exit"
  | "qty"
  | "pnl"
  | "fees"
  | "commission"
  | "swap"
  | "stop"
  | "target";

export const FIELD_LABELS: Record<FieldKey, string> = {
  symbol: "Symbol",
  side: "Side / Direction",
  openTime: "Open time",
  closeTime: "Close time",
  entry: "Entry price",
  exit: "Exit price",
  qty: "Quantity / Lots",
  pnl: "Profit / P&L",
  fees: "Fees",
  commission: "Commission",
  swap: "Swap / Funding",
  stop: "Stop loss",
  target: "Take profit",
};

export const REQUIRED: FieldKey[] = ["symbol", "side", "openTime", "pnl"];

const ALIASES: Record<FieldKey, string[]> = {
  symbol: [
    "symbol",
    "item",
    "instrument",
    "contract",
    "contracts",
    "pair",
    "market",
    "ticker",
    "asset",
    "underlying",
    "contractname",
  ],
  side: [
    "type",
    "side",
    "direction",
    "openingdirection",
    "marketpos",
    "position",
    "action",
    "buysell",
    "closingdirection",
    "tradetype",
    "longshort",
  ],
  openTime: [
    "opentime",
    "openingtime",
    "entrytime",
    "timeopen",
    "opendate",
    "entrydate",
    "boughttimestamp",
    "datetime",
    "dateutc",
    "date",
    "time",
    "createtime",
    "opened",
    "tradetime",
    "executiontime",
  ],
  closeTime: [
    "closetime",
    "closingtime",
    "exittime",
    "timeclose",
    "closedate",
    "exitdate",
    "soldtimestamp",
    "closed",
    "updatedtime",
  ],
  entry: [
    "openprice",
    "entryprice",
    "price",
    "avgentryprice",
    "entry",
    "buyprice",
    "averageentryprice",
    "openingprice",
    "avgprice",
  ],
  exit: [
    "closeprice",
    "exitprice",
    "closingprice",
    "avgexitprice",
    "exit",
    "sellprice",
    "averageexitprice",
    "price1",
    "closeprice1",
  ],
  qty: [
    "volume",
    "size",
    "lots",
    "qty",
    "quantity",
    "contracts",
    "closingquantity",
    "amount",
    "units",
    "shares",
    "filledqty",
    "executedqty",
  ],
  pnl: [
    "profit",
    "pnl",
    "netprofit",
    "realizedprofit",
    "realizedpnl",
    "closedpnl",
    "closedpl",
    "netusd",
    "net",
    "netpl",
    "pl",
    "profitusd",
    "realisedpnl",
    "gross",
    "profitloss",
    "netpnl",
    "realizedpl",
  ],
  fees: ["fee", "fees", "tradingfee", "totalfees"],
  commission: ["commission", "commissions", "comm"],
  swap: ["swap", "swaps", "funding", "fundingfee", "rollover"],
  stop: ["sl", "stoploss", "stop", "s/l"],
  target: ["tp", "takeprofit", "target", "t/p"],
};

const norm = (h: string) => h.toLowerCase().replace(/[^a-z0-9]/g, "");

export interface Platform {
  id: string;
  name: string;
  color: string;
  kind: "Forex/CFD" | "Crypto" | "Futures" | "Stocks" | "Any";
  how: string[];
}

export const PLATFORMS: Platform[] = [
  {
    id: "mt5",
    name: "MetaTrader 5",
    color: "#4ea1ff",
    kind: "Forex/CFD",
    how: [
      "Toolbox → History tab",
      "Right-click → Positions",
      "Right-click → Report → Open XML / CSV (or copy rows into a sheet & save CSV)",
    ],
  },
  {
    id: "mt4",
    name: "MetaTrader 4",
    color: "#3d7bd9",
    kind: "Forex/CFD",
    how: [
      "Terminal → Account History",
      "Right-click → All History",
      "Right-click → Save as Report, open in Excel, Save As CSV",
    ],
  },
  {
    id: "ctrader",
    name: "cTrader",
    color: "#ff5e5e",
    kind: "Forex/CFD",
    how: ["History tab", "Click the export icon", "Choose CSV"],
  },
  {
    id: "tradingview",
    name: "TradingView",
    color: "#2ad3ff",
    kind: "Any",
    how: ["Strategy Tester → List of Trades → Export", "or Paper Trading → History → Export data"],
  },
  {
    id: "binance",
    name: "Binance",
    color: "#f3ba2f",
    kind: "Crypto",
    how: ["Orders → Futures Order → Trade History", "Export → choose range → CSV"],
  },
  {
    id: "bybit",
    name: "Bybit",
    color: "#f7a600",
    kind: "Crypto",
    how: ["Orders → Derivatives → Closed P&L", "Export → CSV"],
  },
  {
    id: "okx",
    name: "OKX",
    color: "#d9d9d9",
    kind: "Crypto",
    how: ["Assets → Order center → Position history", "Download → CSV"],
  },
  {
    id: "tradovate",
    name: "Tradovate",
    color: "#7cc4ff",
    kind: "Futures",
    how: ["Reports → Performance", "Download CSV"],
  },
  {
    id: "ninjatrader",
    name: "NinjaTrader",
    color: "#ff8a3d",
    kind: "Futures",
    how: ["Control Center → Trade Performance", "Generate → Trades tab → right-click Export CSV"],
  },
  {
    id: "ibkr",
    name: "Interactive Brokers",
    color: "#ee5a68",
    kind: "Stocks",
    how: [
      "Performance & Reports → Flex Queries",
      "Create a Trades query with symbol, side, dates, prices, qty, realized P&L",
      "Run → CSV",
    ],
  },
  {
    id: "generic",
    name: "Any CSV / Excel",
    color: "#ab9ff2",
    kind: "Any",
    how: ["Any spreadsheet with one row per trade", "Map the columns on the next screen"],
  },
];

export function detectPlatform(headers: string[]): string {
  const h = headers.map(norm);
  const has = (...k: string[]) => k.every((x) => h.includes(x));
  if (has("ticket") || has("position", "swap")) return h.includes("item") ? "mt4" : "mt5";
  if (has("openingdirection") || has("netusd")) return "ctrader";
  if (has("trade", "signal") || (h.includes("trade") && h.includes("type") && h.some((x) => x.startsWith("profit"))))
    return "tradingview";
  if (has("realizedprofit") || has("dateutc")) return "binance";
  if (has("closedpnl") || has("closingdirection")) return "bybit";
  if (has("boughttimestamp") || has("buyprice", "sellprice")) return "tradovate";
  if (has("marketpos") || has("entryname")) return "ninjatrader";
  if (has("realizedpl") || has("tprice")) return "ibkr";
  return "generic";
}

export function autoMap(headers: string[]): Partial<Record<FieldKey, string>> {
  const map: Partial<Record<FieldKey, string>> = {};
  const used = new Set<string>();

  const order: FieldKey[] = [
    "pnl",
    "closeTime",
    "exit",
    "openTime",
    "entry",
    "symbol",
    "side",
    "qty",
    "commission",
    "swap",
    "fees",
    "stop",
    "target",
  ];
  for (const f of order) {
    for (const alias of ALIASES[f]) {
      const hit = headers.find((h) => !used.has(h) && norm(h) === norm(alias));
      if (hit) {
        map[f] = hit;
        used.add(hit);
        break;
      }
    }
  }

  const time1 = headers.find((h) => /^time_1$/i.test(h) || /^close.?time$/i.test(h));
  const timeA = headers.find((h) => /^time$/i.test(h) || /^open.?time$/i.test(h));
  if (timeA && time1 && !map.closeTime) {
    map.openTime = timeA;
    map.closeTime = time1;
  }
  const price1 = headers.find((h) => /^price_1$/i.test(h));
  if (price1) {
    map.entry = headers.find((h) => /^price$/i.test(h)) ?? map.entry;
    map.exit = price1;
  }
  return map;
}

export function parseCsvText(text: string) {
  const res = Papa.parse<Record<string, string>>(text.trim(), {
    header: true,
    skipEmptyLines: true,
    transformHeader: (h) => h.trim(),
  });
  return { headers: res.meta.fields ?? [], rows: res.data };
}

function toNum(v: unknown): number {
  if (v === undefined || v === null) return NaN;
  let s = String(v).trim();
  if (!s) return NaN;
  s = s.replace(/[$€£¥\s]|USDT|USD/gi, "");
  if (/^\(.*\)$/.test(s)) s = "-" + s.slice(1, -1);

  if (/^-?\d+,\d{1,2}$|^-?0,\d+$/.test(s)) return parseFloat(s.replace(",", "."));

  if (/^-?\d{1,3}(\.\d{3})+,\d+$/.test(s)) s = s.replace(/\./g, "").replace(",", ".");
  s = s.replace(/,/g, "");
  return parseFloat(s);
}

type DateOrder = "DMY" | "MDY";
const SLASH_DATE =
  /^(\d{1,2})[/.-](\d{1,2})[/.-](\d{2,4})(?:[ T,]+(\d{1,2}):(\d{2})(?::(\d{2}))?(?:\.\d+)?\s*(AM|PM)?)?/i;

function detectDateOrder(values: unknown[], platform: string): DateOrder {
  for (const v of values) {
    const m = String(v ?? "")
      .trim()
      .match(SLASH_DATE);
    if (!m) continue;
    if (+m[1] > 12) return "DMY";
    if (+m[2] > 12) return "MDY";
  }
  return ["tradovate", "ninjatrader", "ibkr", "tradingview"].includes(platform) ? "MDY" : "DMY";
}

function parseDate(v: unknown, order: DateOrder = "DMY"): Date | null {
  if (!v) return null;
  let s = String(v).trim();
  if (/^\d{10,13}$/.test(s)) return new Date(s.length === 10 ? +s * 1000 : +s);
  const m = s.match(SLASH_DATE);
  if (m) {
    const [, a, b, y, hh = "0", mm = "0", ss = "0", ampm] = m;
    const year = y.length === 2 ? 2000 + +y : +y;
    const [day, month] = order === "DMY" ? [+a, +b] : [+b, +a];
    let hour = +hh;
    if (ampm) hour = (hour % 12) + (/pm/i.test(ampm) ? 12 : 0);
    const d = new Date(year, month - 1, day, hour, +mm, +ss);

    return isNaN(+d) || d.getDate() !== day || d.getMonth() !== month - 1 ? null : d;
  }
  s = s.replace(/^(\d{4})\.(\d{2})\.(\d{2})/, "$1-$2-$3");
  if (/^\d{4}-\d{2}-\d{2} \d/.test(s)) s = s.replace(" ", "T");
  const d = new Date(s);
  return isNaN(+d) ? null : d;
}

function parseSide(v: unknown, pnl: number, entry: number, exit: number): Side | null {
  const s = String(v ?? "").toLowerCase();
  if (/buy|long|bought|^b$|^l$/.test(s)) return /close/.test(s) && !/open|long/.test(s) ? "short" : "long";
  if (/sell|short|sold|^s$/.test(s)) return /close/.test(s) && !/open|short/.test(s) ? "long" : "short";
  if (!s && entry && exit && pnl) return (exit - entry) * pnl > 0 ? "long" : "short";
  return null;
}

export function guessMarket(symbol: string): Market {
  const s = symbol.toUpperCase();
  if (/USDT|BUSD|USDC|PERP|BTC|ETH|SOL|XRP|DOGE/.test(s)) return "crypto";
  if (/^(XAU|XAG)|^[A-Z]{6}$/.test(s)) return "forex";
  if (/NAS|US30|SPX|US500|GER|DAX|UK100|JP225|DJI/.test(s)) return "indices";
  if (/^(ES|NQ|YM|RTY|CL|GC|SI|MES|MNQ|MYM|M2K|MGC|ZB|ZN|6E)[FGHJKMNQUVXZ]?\d{0,2}$/.test(s)) return "futures";
  if (/^[A-Z]{1,5}$/.test(s)) return "stocks";
  return "other";
}

interface ImportResult {
  trades: Trade[];
  errors: { row: number; reason: string }[];
}

function collapseTradingView(rows: Record<string, string>[], symbol: string) {
  const byId = new Map<string, Record<string, string>[]>();
  const idKey = Object.keys(rows[0] ?? {}).find((k) => norm(k) === "trade") ?? "Trade #";
  for (const r of rows) {
    const id = r[idKey];
    if (!byId.has(id)) byId.set(id, []);
    byId.get(id)!.push(r);
  }
  const out: Record<string, string>[] = [];
  for (const [, rs] of byId) {
    const typeKey = Object.keys(rs[0]).find((k) => norm(k) === "type")!;
    const en = rs.find((r) => /entry/i.test(r[typeKey])) ?? rs[0];
    const ex = rs.find((r) => /exit/i.test(r[typeKey])) ?? rs[rs.length - 1];
    const priceKey = Object.keys(en).find((k) => /^price/i.test(k))!;
    const dateKey = Object.keys(en).find((k) => /date|time/i.test(k))!;
    const profitKey = Object.keys(ex).find((k) => /^(net )?p&?l|^profit/i.test(k) && !/%/.test(k))!;
    const qtyKey = Object.keys(en).find((k) => /contracts|quantity|qty|size/i.test(k));
    out.push({
      Symbol: en["Symbol"] ?? symbol,
      Side: /long/i.test(en[typeKey]) ? "long" : "short",
      "Open Time": en[dateKey],
      "Close Time": ex[dateKey],
      "Entry Price": en[priceKey],
      "Exit Price": ex[priceKey],
      Qty: qtyKey ? en[qtyKey] : "1",
      Profit: ex[profitKey] ?? "0",
    });
  }
  return out;
}

export function rowsToTrades(
  rawRows: Record<string, string>[],
  map: Partial<Record<FieldKey, string>>,
  opts: { accountId: string; platform: string; fallbackSymbol?: string; multiplier?: number },
): ImportResult {
  const rows =
    opts.platform === "tradingview" && rawRows.length && Object.keys(rawRows[0]).some((k) => norm(k) === "trade")
      ? collapseTradingView(rawRows, opts.fallbackSymbol || "UNKNOWN")
      : rawRows;
  const m = opts.platform === "tradingview" && rows !== rawRows ? autoMap(Object.keys(rows[0] ?? {})) : map;
  const trades: Trade[] = [];
  const errors: { row: number; reason: string }[] = [];
  const get = (r: Record<string, string>, f: FieldKey) => (m[f] ? r[m[f]!] : undefined);

  const order = detectDateOrder(
    rows.flatMap((r) => [get(r, "openTime"), get(r, "closeTime")]),
    opts.platform,
  );
  const sideHeader = (m.side ?? "").toLowerCase();
  const sideIsClosing = /clos/.test(sideHeader);

  rows.forEach((r, i) => {
    const sideRaw = String(get(r, "side") ?? "");
    if (/balance|deposit|withdraw|credit|transfer|funding fee/i.test(sideRaw)) return;
    const symbol = String(get(r, "symbol") ?? opts.fallbackSymbol ?? "")
      .trim()
      .toUpperCase();
    const utc = (f: FieldKey) => {
      const v = get(r, f);
      return v && /utc/i.test(m[f] ?? "") && /^\d{4}-\d{2}-\d{2}[ T]\d{2}:\d{2}(:\d{2})?$/.test(v.trim())
        ? v.trim().replace(" ", "T") + "Z"
        : v;
    };
    let open = parseDate(utc("openTime"), order);
    let close = parseDate(utc("closeTime"), order) ?? open;
    let entry = toNum(get(r, "entry"));
    let exit = toNum(get(r, "exit"));
    const qty = Math.abs(toNum(get(r, "qty")));
    const pnlRaw = toNum(get(r, "pnl"));
    const fees = Math.abs(toNum(get(r, "fees")) || 0) + Math.abs(toNum(get(r, "commission")) || 0);
    const swap = toNum(get(r, "swap")) || 0;
    if (!symbol) return errors.push({ row: i + 2, reason: "Missing symbol" });
    if (!open) return errors.push({ row: i + 2, reason: "Unreadable date" });
    if (Number.isNaN(pnlRaw)) return errors.push({ row: i + 2, reason: "Missing profit" });
    if (opts.platform === "binance" && pnlRaw === 0) return;
    let side = parseSide(sideRaw, pnlRaw, entry, exit);
    if (sideIsClosing && side) side = side === "long" ? "short" : "long";
    if (opts.platform === "binance" && side) {
      side = side === "long" ? "short" : "long";
      exit = entry;
      const q = Math.abs(toNum(get(r, "qty")));
      if (q && Number.isFinite(exit)) entry = +(exit - (side === "long" ? 1 : -1) * (pnlRaw / q)).toFixed(8);
    }
    if (opts.platform === "tradovate" && open && close && close < open) {
      side = "short";
      [open, close] = [close, open];
      [entry, exit] = [exit, entry];
    }
    if (!side) return errors.push({ row: i + 2, reason: `Unknown side "${sideRaw}"` });

    const commissionIsSigned = m.commission && toNum(get(r, "commission")) < 0;
    const alreadyNet = m.pnl ? /net/i.test(m.pnl) : false;
    const pnl = alreadyNet
      ? +pnlRaw.toFixed(2)
      : +(pnlRaw - (commissionIsSigned ? -toNum(get(r, "commission")) : fees) + swap).toFixed(2);
    const stop = toNum(get(r, "stop"));
    const target = toNum(get(r, "target"));
    const market = guessMarket(symbol);
    const safeEntry = Number.isFinite(entry) ? entry : 0;
    const safeExit = Number.isFinite(exit) ? exit : safeEntry;

    let mult = opts.multiplier ?? 1;
    if (!opts.multiplier && safeEntry && safeExit !== safeEntry && qty) {
      const implied = Math.abs(pnlRaw / ((safeExit - safeEntry) * qty));
      if (Number.isFinite(implied) && implied > 0) {
        const nice = [1, 10, 100, 1000, 100000, 50, 20, 5, 2];
        mult = nice.reduce((b, n) => (Math.abs(Math.log(n / implied)) < Math.abs(Math.log(b / implied)) ? n : b), 1);
      }
    }
    const t: Trade = {
      id: uid(),
      accountId: opts.accountId,
      symbol,
      market,
      side,
      openTime: open.toISOString(),
      closeTime: (close ?? open).toISOString(),
      entry: safeEntry,
      exit: safeExit,
      qty: qty || 1,
      multiplier: mult,
      stop: stop > 0 ? stop : undefined,
      target: target > 0 ? target : undefined,
      fees: +fees.toFixed(2),
      pnl,
      tags: [],
      mistakes: [],
      followedPlan: null,
      notes: "",
      lesson: "",
      screenshots: [],
      source: `csv:${opts.platform}`,
      status: "closed",
      reviewed: false,
      createdAt: new Date().toISOString(),
    };
    t.riskAmount = riskFromStop(t);
    trades.push(t);
  });
  return { trades, errors };
}
