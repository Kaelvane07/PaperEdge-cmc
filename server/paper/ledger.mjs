import * as M from "../math.mjs";
import { nextMinute } from "../util.mjs";
import { ratesOf } from "../fees.mjs";

const shortCollateral = (opt, spot) => (opt.type === "put" ? opt.strike : Math.max(opt.strike, spot));

export function createLedger(db) {
  function openPosition(order, { price, spot, fx, maker = false, at = Date.now() }) {
    const { amount, kind, side, feed, opt } = order;
    const fees = ratesOf(order);
    const base = {
      asset: order.asset,
      symbol: order.symbol,
      name: order.name,
      kind,
      side,
      feed,
      fees,
      strategy: order.strategy,
      note: order.note,
      tp: order.tp,
      sl: order.sl,
      opened: at,
      seen: nextMinute(at),
    };
    if (kind === "spot") {
      const qty = amount / (1 + fees.rate) / (price * fx);
      const held = db
        .mine("pos", order.uid)
        .find((p) => p.kind === "spot" && p.asset === order.asset && (p.strategy ?? "") === order.strategy);
      if (held) {
        held.entry = (held.entry * held.qty + price * qty) / (held.qty + qty);

        held.fees = { rate: (ratesOf(held).rate * held.qty + fees.rate * qty) / (held.qty + qty) };
        held.qty += qty;
        held.cost += amount;
        if (order.tp) held.tp = order.tp;
        if (order.sl) held.sl = order.sl;
        held.seen = nextMinute(at);
        db.save(held);
        return held;
      }

      const tp = base.tp > price ? base.tp : null;
      const sl = base.sl && base.sl < price ? base.sl : null;
      return db.add("pos", order.uid, { ...base, tp, sl, entry: price, qty, cost: amount }, at);
    }
    if (kind === "perp") {
      const notional = amount * order.leverage;
      const fee = notional * (maker ? fees.maker : fees.taker);

      db.addCash(order.uid, order.reserved - amount - fee);
      const p = {
        ...base,
        entry: price,
        qty: notional / (price * fx),
        margin: amount,
        cost: amount + fee,
        leverage: order.leverage,
        mode: order.mode,
        funding: 0,
        fundedUntil: at,
      };

      const d = M.sign(side);
      if (p.tp && (p.tp - price) * d <= 0) p.tp = null;
      if (p.sl && (p.sl - price) * d >= 0) p.sl = null;
      return db.add("pos", order.uid, p, at);
    }
    const fee = M.optionFee(spot, price, fees.rate);
    let qty, margin;
    if (side === "long") {
      qty = amount / ((price + fee) * fx);
      margin = price * qty * fx;
    } else {
      qty = amount / (shortCollateral(opt, spot) * fx);
      margin = amount - fee * qty * fx;
    }
    return db.add("pos", order.uid, { ...base, tp: null, sl: null, entry: price, qty, margin, cost: amount, opt }, at);
  }

  function closePosition(
    p,
    { price, fx, spot = price, fraction = 1, reason, maker = false, fees = ratesOf(p), at = Date.now() },
  ) {
    const part = fraction >= 0.999999 ? 1 : fraction;
    const qty = p.qty * part;
    let credit;
    if (p.kind === "spot") {
      credit = qty * price * fx * (1 - fees.rate);
    } else {
      const margin = p.margin * part;
      const isolated = p.kind === "option" || p.mode === "isolated";
      if (reason === "liquidated" && isolated) credit = 0;
      else {
        let fee = 0;
        if (p.kind === "perp") fee = qty * price * fx * (maker ? fees.maker : fees.taker);
        else if (reason !== "expired") fee = M.optionFee(spot, price, fees.rate) * qty * fx;
        credit = margin + M.unrealized(p, price, fx) * part - fee;
        if (isolated) credit = Math.max(0, credit);
      }
    }
    const cost = p.cost * part;
    db.addCash(p.uid, credit);
    db.add(
      "trade",
      p.uid,
      {
        asset: p.asset,
        symbol: p.symbol,
        name: p.name,
        kind: p.kind,
        side: p.side,
        strategy: p.strategy,
        note: p.note,
        leverage: p.leverage,
        opt: p.opt,
        currency: p.feed.currency,
        entry: p.entry,
        exit: price,
        qty,
        opened: p.opened,
        reason,
        cost,
        pnl: credit - cost,
      },
      at,
    );
    if (part === 1) {
      db.remove(p.id);
      settleDeficit(p.uid);
      return;
    }
    p.qty -= qty;
    p.cost -= cost;
    if (p.margin) p.margin *= 1 - part;
    if (p.funding) p.funding *= 1 - part;
    db.save(p);
  }

  function releaseOrders(uid) {
    const held = db.mine("order", uid).filter((o) => o.reserved > 0);
    for (const o of held) {
      db.remove(o.id);
      db.addCash(uid, o.reserved);
    }
    return held.length;
  }

  function settleDeficit(uid) {
    if (db.cash(uid) >= 0 || db.mine("pos", uid).some((p) => p.mode === "cross")) return;
    releaseOrders(uid);
    const cash = db.cash(uid);
    if (cash < 0) db.addCash(uid, -cash);
  }

  function fillOrder(order, fill) {
    db.remove(order.id);
    if (order.sellOf) {
      const p = db.get("pos", order.sellOf);
      if (p)
        closePosition(p, { ...fill, fees: order.fees, fraction: Math.min(1, order.qty / p.qty), reason: order.type });
      return null;
    }
    return openPosition(order, fill);
  }

  return { openPosition, closePosition, fillOrder, releaseOrders };
}
