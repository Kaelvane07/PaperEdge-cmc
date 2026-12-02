import { Oops, nextMinute, optional, positive, text } from "../util.mjs";
import { START_CASH } from "../db.mjs";
import { parseFees, toRates } from "../fees.mjs";
import * as M from "../math.mjs";
import { priceOf } from "./pricing.mjs";

const MAX_POSITIONS = 60;
const MAX_ORDERS = 40;

const usd = (n) => `$${n.toLocaleString("en-US", { maximumFractionDigits: 2 })}`;

function checkLevels(side, ref, tp, sl) {
  const long = side === "long";
  if (tp && (long ? tp <= ref : tp >= ref)) throw new Oops(`Take profit must be ${long ? "above" : "below"} the price`);
  if (sl && (long ? sl >= ref : sl <= ref)) throw new Oops(`Stop loss must be ${long ? "below" : "above"} the price`);
}

export function createTrading({ db, market, ledger, available }) {
  const { openPosition, closePosition } = ledger;

  async function place(uid, input) {
    const a = await market.asset(input.asset);
    const { kind, side } = input;
    const type = input.type ?? "market";
    if (!a.products.includes(kind)) throw new Oops("That product isn't available for this market");
    if (side !== "long" && side !== "short") throw new Oops("Pick a direction");
    if (!["market", "limit", "stop"].includes(type) || (kind === "option" && type !== "market"))
      throw new Oops("Unknown order type");
    const fees = toRates(parseFees(kind, input.fees));
    const amount = positive(input.amount, "amount");
    if (amount < 1) throw new Oops("The minimum is $1");
    const feed = market.feed(a, kind);
    const buy = side === "long";
    const q = await market.execution(feed, kind === "option" || buy);
    const order = {
      asset: a.id,
      symbol: a.symbol,
      name: a.name,
      kind,
      side,
      type,
      feed,
      fees,
      amount,
      reserved: amount,
      strategy: text(input.strategy, 60),
      note: text(input.note, 300),
      tp: null,
      sl: null,
    };

    let price = q.price;
    if (type !== "market") {
      order.price = price = positive(input.price, `${type} price`);
      if (type === "stop" && (buy ? price <= q.price : price >= q.price))
        throw new Oops(`A stop ${buy ? "buy" : "sell"} triggers ${buy ? "above" : "below"} the current price`);
    }

    const instant = q.open && (type === "market" || (type === "limit" && (buy ? price >= q.price : price <= q.price)));

    if (kind === "spot" && !buy) {
      return db.tx(() => {
        if (!instant && db.total("order", uid) >= MAX_ORDERS)
          throw new Oops(`You can have ${MAX_ORDERS} waiting orders. Cancel one first.`);
        const held = db.mine("pos", uid).filter((p) => p.kind === "spot" && p.asset === a.id);
        const total = held.reduce((sum, p) => sum + p.qty, 0);
        if (!total) throw new Oops(`You don't own any ${a.symbol}. Buy first, or use Perp to bet on a drop.`);
        let left = amount / (price * q.fx);
        if (left > total * 1.02) throw new Oops(`You only have ${usd(total * price * q.fx)} of ${a.symbol}`);

        if (left >= total * 0.995) left = total;
        for (const p of held) {
          if (left <= total * 1e-9) break;
          const qty = Math.min(left, p.qty);
          left -= qty;
          if (instant) closePosition(p, { price: q.price, fx: q.fx, fees, fraction: qty / p.qty, reason: "sold" });
          else
            db.add("order", uid, {
              ...order,
              strategy: p.strategy,
              reserved: 0,
              sellOf: p.id,
              qty,
              amount: qty * price * q.fx,
              seen: nextMinute(),
            });
        }
        return { status: instant ? "filled" : "waiting" };
      });
    }

    let fillPrice = q.price;
    if (kind === "perp") {
      const lev = Number(input.leverage ?? 1);
      if (!Number.isInteger(lev) || lev < 1 || lev > a.maxLeverage)
        throw new Oops(`Leverage on ${a.symbol} is 1x to ${a.maxLeverage}x`);
      order.leverage = lev;
      order.mode = input.mode === "cross" ? "cross" : "isolated";
      order.reserved = amount + amount * lev * Math.max(fees.taker, fees.maker);
    }
    if (kind === "option") {
      const { type: optType, strike, expiry } = input.opt ?? {};
      if (optType !== "call" && optType !== "put") throw new Oops("Pick call or put");
      const mid = await market.price(feed);
      const k = positive(strike, "strike");
      if (k < mid.price / 3 || k > mid.price * 3) throw new Oops("That strike is too far from the price");
      if (!M.expiries(Date.now()).includes(expiry)) throw new Oops("That expiry is no longer offered. Pick another.");
      order.opt = { type: optType, strike: k, expiry, iv: await market.volatility(feed, a.kind) };
      const premium = M.optionPrice(optType, mid.price, k, expiry - Date.now(), order.opt.iv);
      if (premium < mid.price * 1e-5) throw new Oops("This option is almost worthless. Pick a closer strike.");
      fillPrice = premium * (1 + (buy ? M.OPTION_SPREAD : -M.OPTION_SPREAD));
    } else if (buy || kind === "perp") {
      order.tp = optional(input.tp, "take profit");
      order.sl = optional(input.sl, "stop loss");
      checkLevels(side, instant ? q.price : price, order.tp, order.sl);
    }

    const free = await available(uid);
    return db.tx(() => {
      if (instant && db.total("pos", uid) >= MAX_POSITIONS)
        throw new Oops(`You can hold ${MAX_POSITIONS} positions. Close one first.`);
      if (!instant && db.total("order", uid) >= MAX_ORDERS)
        throw new Oops(`You can have ${MAX_ORDERS} waiting orders. Cancel one first.`);
      if (order.reserved > Math.min(free, db.cash(uid)) + 0.005)
        throw new Oops(`Not enough cash. You have ${usd(free)} available.`);
      db.addCash(uid, -order.reserved);
      if (!instant) return { status: "waiting", order: db.add("order", uid, { ...order, seen: nextMinute() }) };
      return {
        status: "filled",
        position: openPosition({ ...order, uid }, { price: fillPrice, spot: q.price, fx: q.fx }),
      };
    });
  }

  function owned(type, uid, id) {
    const item = db.get(type, id);
    if (item?.uid !== uid)
      throw new Oops(type === "pos" ? "That position is already closed" : "That order is already done", 404);
    return item;
  }

  async function close(uid, id, rawFraction = 1) {
    const fraction = positive(rawFraction, "size");
    if (fraction > 1) throw new Oops("You can't close more than 100%");
    const before = owned("pos", uid, id);
    if (before.kind === "option" && before.opt.expiry <= Date.now())
      throw new Oops("This option expired and is settling");
    const long = before.side === "long";
    const q = await market.execution(before.feed, before.kind === "option" ? true : !long);
    if (!q.open) throw new Oops("This market is closed. You can close when it reopens.");
    let price = q.price;
    if (before.kind === "option")
      price = priceOf(before, await market.price(before.feed)) * (1 + (long ? -M.OPTION_SPREAD : M.OPTION_SPREAD));
    return db.tx(() => {
      closePosition(owned("pos", uid, id), { price, fx: q.fx, spot: q.price, fraction, reason: "closed" });
      return { ok: true };
    });
  }

  async function edit(uid, id, input) {
    const before = owned("pos", uid, id);
    if (before.kind === "option") throw new Oops("Options don't use take profit or stop loss");
    const tp = optional(input.tp, "take profit");
    const sl = optional(input.sl, "stop loss");
    checkLevels(before.side, priceOf(before, await market.price(before.feed)), tp, sl);
    return db.tx(() => {
      db.save({ ...owned("pos", uid, id), tp, sl, seen: nextMinute() });
      return { ok: true };
    });
  }

  function cancel(uid, id) {
    return db.tx(() => {
      const order = owned("order", uid, id);
      db.remove(order.id);
      db.addCash(uid, order.reserved);
      return { ok: true };
    });
  }

  function reset(uid) {
    return db.tx(() => {
      db.q("DELETE FROM items WHERE uid=? AND type IN ('pos','order','trade')").run(uid);
      db.setCash(uid, START_CASH);
      return { ok: true };
    });
  }

  return { place, close, edit, cancel, reset };
}
