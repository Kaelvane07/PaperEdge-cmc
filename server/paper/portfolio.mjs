import { START_CASH } from "../db.mjs";
import * as M from "../math.mjs";
import { pnlNow, priceOf } from "./pricing.mjs";

export function createPortfolio({ db, quotesFor }) {
  async function portfolio(uid) {
    const held = db.mine("pos", uid);
    const quote = await quotesFor(held);

    const positions = db.mine("pos", uid);
    const orders = db.mine("order", uid);
    const trades = db.mine("trade", uid).slice(0, 1000);
    const cash = db.cash(uid);

    let invested = 0;
    let open = 0;
    let crossOpen = 0;
    const rows = positions.map((p) => {
      const q = quote(p);
      const pnl = pnlNow(p, q);
      const basis = p.kind === "spot" ? p.cost : p.margin;
      invested += basis + pnl;
      open += pnl;
      if (p.mode === "cross") crossOpen += pnl;
      return {
        ...p,
        pnl,
        basis,
        value: basis + pnl,
        pnlPct: basis ? (pnl / basis) * 100 : 0,
        mark: q ? priceOf(p, q) : null,
        underlying: q?.price ?? null,
        fx: q?.fx ?? 1,
        marketOpen: q?.open ?? true,
        liq: p.kind === "perp" && p.mode === "isolated" ? M.liquidationPrice({ ...p, fx: q?.fx }) : null,
      };
    });
    const cross = rows.filter((p) => p.mode === "cross" && p.mark);
    for (const p of cross) {
      const others = cross
        .filter((o) => o !== p)
        .map((o) => ({ margin: o.margin, upnl: o.pnl, maintenance: o.qty * o.mark * o.fx * M.mmr(o.leverage) }));
      p.liq = M.crossLiquidationPrice(p, cash, others);
    }
    const reserved = orders.reduce((sum, o) => sum + o.reserved, 0);
    return {
      start: START_CASH,
      cash,
      available: Math.max(0, cash + Math.min(0, crossOpen)),
      reserved,
      equity: Math.max(0, cash + reserved + invested),
      open,
      positions: rows,
      orders,
      trades,
    };
  }

  return portfolio;
}
