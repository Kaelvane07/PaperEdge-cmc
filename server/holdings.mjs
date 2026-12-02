import { DAY, Oops, positive, text } from "./util.mjs";

const HOLDING_LIMITS = { lots: 100 };

const isoDay = (ms) => new Date(ms).toISOString().slice(0, 10);

function day(value, label) {
  const v = String(value ?? "").slice(0, 10);
  const ms = Date.parse(`${v}T00:00:00Z`);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(v) || Number.isNaN(ms)) throw new Oops(`${label} must be a date like 2024-05-01`);
  if (ms > Date.now() + DAY) throw new Oops(`${label} can't be in the future`);
  if (ms < Date.UTC(2009, 0, 3)) throw new Oops(`${label} is too far back`);
  return v;
}

function fee(value) {
  if (value === undefined || value === null || value === "") return 0;
  const n = Number(value);
  if (!Number.isFinite(n) || n < 0 || n > 1e9) throw new Oops("Fees must be 0 or more");
  return n;
}

export function valueLots(lots, prices) {
  const rows = lots.map((lot) => {
    const cost = lot.qty * lot.price + lot.fees;
    const sold = lot.sold ?? null;
    const now = prices.get(lot.asset) ?? null;
    const exit = sold ? sold.price : now;
    const value = exit === null ? null : lot.qty * exit - (sold ? sold.fees : 0);
    const pnl = value === null ? null : value - cost;
    return {
      ...lot,
      now,
      cost,
      value,
      pnl,
      pnlPct: pnl === null || !cost ? null : (pnl / cost) * 100,
      days: Math.max(0, Math.round(((sold ? Date.parse(sold.date) : Date.now()) - Date.parse(lot.date)) / DAY)),
    };
  });
  const open = rows.filter((r) => !r.sold);
  const closed = rows.filter((r) => r.sold);
  const sum = (list, key) => list.reduce((s, r) => s + (r[key] ?? 0), 0);
  const priced = open.filter((r) => r.value !== null);
  const value = sum(priced, "value");
  const cost = sum(priced, "cost");
  const byAsset = new Map();
  for (const r of priced) {
    const a = byAsset.get(r.asset) ?? { asset: r.asset, symbol: r.symbol, name: r.name, qty: 0, value: 0, cost: 0 };
    a.qty += r.qty;
    a.value += r.value;
    a.cost += r.cost;
    byAsset.set(r.asset, a);
  }
  const allocation = [...byAsset.values()]
    .map((a) => ({
      ...a,
      share: value ? (a.value / value) * 100 : 0,
      avgPrice: a.qty ? a.cost / a.qty : 0,
      pnl: a.value - a.cost,
    }))
    .sort((x, y) => y.value - x.value);
  return {
    lots: rows,
    totals: {
      value,
      cost,
      pnl: value - cost,
      pnlPct: cost ? ((value - cost) / cost) * 100 : null,
      realized: sum(closed, "pnl"),
      open: open.length,
      closed: closed.length,
      unpriced: open.length - priced.length,
    },
    allocation,
  };
}

export function createHoldings({ db, market }) {
  const own = (uid, id) => {
    const lot = db.get("holding", id);
    if (!lot || lot.uid !== uid) throw new Oops("Holding not found", 404);
    return lot;
  };

  async function priceOn(id, date) {
    const a = await market.asset(id);
    const when = day(date, "Date");
    if (when === isoDay(Date.now())) {
      const q = await market.price(market.feed(a, a.products.includes("spot") ? "spot" : a.products[0]));
      return { price: q.price, date: when, source: "now" };
    }
    const feed = market.feed(a, a.products.includes("spot") ? "spot" : a.products[0]);
    const bars = await market.deepHistory(feed, "1d");
    const t = Date.parse(`${when}T00:00:00Z`);
    const bar = bars.find((b) => b.t === t) ?? bars.filter((b) => b.t <= t).at(-1);
    if (!bar || t - bar.t > 7 * DAY) throw new Oops(`No ${a.symbol} price for ${when}. Type the price you paid.`);
    return { price: bar.c, date: isoDay(bar.t), source: "close" };
  }

  async function clean(input) {
    const a = await market.asset(input?.asset);
    return {
      asset: a.id,
      symbol: a.symbol,
      name: a.name,
      qty: positive(input?.qty, "quantity"),
      price: positive(input?.price, "buy price"),
      date: day(input?.date, "Buy date"),
      fees: fee(input?.fees),
      note: text(input?.note, 200),
    };
  }

  async function list(uid) {
    const lots = db.mine("holding", uid).map(({ uid: _u, ...lot }) => lot);
    const ids = [...new Set(lots.filter((l) => !l.sold).map((l) => l.asset))];
    const prices = new Map();
    await Promise.all(
      ids.map(async (id) => {
        try {
          const a = await market.asset(id);
          const q = await market.price(market.feed(a, a.products.includes("spot") ? "spot" : a.products[0]));
          prices.set(id, q.price);
        } catch {}
      }),
    );
    const out = valueLots(lots, prices);
    out.lots.sort((x, y) => Number(!!x.sold) - Number(!!y.sold) || y.date.localeCompare(x.date));
    return out;
  }

  async function add(uid, input) {
    if (db.total("holding", uid) >= HOLDING_LIMITS.lots)
      throw new Oops(`You can track ${HOLDING_LIMITS.lots} buys. Delete old ones first.`);
    const lot = await clean(input);
    const { uid: _u, ...saved } = db.add("holding", uid, { ...lot, sold: null });
    return saved;
  }

  async function edit(uid, id, input) {
    const before = own(uid, id);
    const lot = await clean({ ...before, ...input, asset: before.asset });
    if (before.sold && Date.parse(before.sold.date) < Date.parse(lot.date))
      throw new Oops("The sell date must be on or after the buy date");
    db.save({ ...before, ...lot });
    return { ok: true };
  }

  function sell(uid, id, input) {
    const lot = own(uid, id);
    if (lot.sold) throw new Oops("This buy is already sold");
    const date = day(input?.date, "Sell date");
    if (Date.parse(date) < Date.parse(lot.date)) throw new Oops("The sell date must be on or after the buy date");
    const qty = input?.qty === undefined || input?.qty === null ? lot.qty : positive(input.qty, "quantity");
    if (qty > lot.qty * 1.000001) throw new Oops(`You only hold ${lot.qty} ${lot.symbol} in this buy`);
    const sold = { price: positive(input?.price, "sell price"), date, fees: fee(input?.fees) };
    return db.tx(() => {
      if (qty < lot.qty * 0.999999) {
        const share = qty / lot.qty;
        const { id: _id, uid: _uid, created: _created, ...rest } = lot;
        db.save({ ...lot, qty: lot.qty - qty, fees: lot.fees * (1 - share) });
        db.add("holding", uid, { ...rest, qty, fees: lot.fees * share, sold });
      } else db.save({ ...lot, sold });
      return { ok: true };
    });
  }

  function remove(uid, id) {
    own(uid, id);
    db.remove(id);
    return { ok: true };
  }

  return { list, add, edit, sell, remove, priceOn };
}
