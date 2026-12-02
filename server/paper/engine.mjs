import { MIN, eachLimit } from "../util.mjs";
import * as M from "../math.mjs";
import { pnlNow, priceOf } from "./pricing.mjs";

export function createEngine({ db, market, ledger, quotesFor }) {
  const { closePosition, fillOrder, releaseOrders } = ledger;

  function applyExit(id, test) {
    db.tx(() => {
      const p = db.get("pos", id);
      const exit = p && test(p);
      if (exit) closePosition(p, exit);
    });
  }

  async function replay() {
    const now = Date.now();
    await eachLimit(
      db.all("order").filter((o) => o.seen + MIN <= now),
      8,
      async (seenOrder) => {
        try {
          const { bars, until } = await market.history(seenOrder.feed, seenOrder.seen);
          if (until === seenOrder.seen) return;
          const { fx } = await market.price(seenOrder.feed);
          db.tx(() => {
            const o = db.get("order", seenOrder.id);
            if (!o) return;

            if (o.kind !== "option") {
              for (const b of bars) {
                const price = o.type === "market" ? b.o : M.orderHit(o, b);
                if (price)
                  return void fillOrder(o, { price, spot: price, fx, maker: o.type === "limit", at: b.t + MIN });
              }
            }
            o.seen = until;
            db.save(o);
          });
        } catch (err) {
          console.error(`[paper] order replay ${seenOrder.symbol}: ${err.message}`);
        }
      },
    );

    await eachLimit(
      db.all("pos").filter((p) => p.kind !== "option" && p.seen + MIN <= now),
      8,
      async (seenPos) => {
        try {
          const { bars, until } = await market.history(seenPos.feed, seenPos.seen, { mark: seenPos.kind === "perp" });
          if (until === seenPos.seen) return;
          const { fx } = await market.price(seenPos.feed);
          db.tx(() => {
            const p = db.get("pos", seenPos.id);

            if (!p || p.seen !== seenPos.seen) return;
            const liq = p.mode === "isolated" ? M.liquidationPrice({ ...p, fx }) : null;
            for (const b of bars) {
              const hit = M.exitHit({ ...p, liq }, b);
              if (hit) return void closePosition(p, { ...hit, fx, maker: hit.reason === "target", at: b.t + MIN });
            }
            p.seen = until;
            db.save(p);
          });
        } catch (err) {
          console.error(`[paper] position replay ${seenPos.symbol}: ${err.message}`);
        }
      },
    );

    await eachLimit(
      db.all("pos").filter((p) => p.kind === "perp" && (p.feed.src === "fut" || p.feed.src === "cmc")),
      6,
      async (old) => {
        try {
          const payments = await market.funding(old.feed.sym, Math.floor(old.fundedUntil / MIN) * MIN);
          db.tx(() => {
            const p = db.get("pos", old.id);
            if (!p) return;
            let changed = false;
            for (const f of payments) {
              if (f.fundingTime <= p.fundedUntil || !+f.markPrice) continue;
              p.funding -= M.sign(p.side) * p.qty * +f.markPrice * +f.fundingRate;
              p.fundedUntil = f.fundingTime;
              changed = true;
            }
            if (changed) db.save(p);
          });
        } catch (err) {
          console.error(`[paper] funding ${old.symbol}: ${err.message}`);
        }
      },
    );
  }

  async function check() {
    const orders = db.all("order");
    const positions = db.all("pos");
    const quote = await quotesFor([...orders, ...positions]);
    const now = Date.now();

    for (const old of orders) {
      const q = quote(old);
      if (!q?.open || q.at < old.created) continue;

      if (old.kind !== "option" && old.type !== "market" && !M.orderHit(old, { o: q.price, h: q.price, l: q.price }))
        continue;
      db.tx(() => {
        const o = db.get("order", old.id);
        if (!o) return;
        if (o.kind === "option") {
          if (o.opt.expiry <= now) {
            db.remove(o.id);
            db.addCash(o.uid, o.reserved);
            return;
          }
          const price = priceOf(o, q) * (1 + M.sign(o.side) * M.OPTION_SPREAD);
          if (price >= q.price * 1e-5) fillOrder(o, { price, spot: q.price, fx: q.fx });
          return;
        }
        const price = o.type === "market" ? q.price : M.orderHit(o, { o: q.price, h: q.price, l: q.price });
        if (price) fillOrder(o, { price, spot: q.price, fx: q.fx, maker: o.type === "limit" });
      });
    }

    for (const old of positions) {
      const q = quote(old);
      if (!q) continue;
      if (old.kind === "option" && old.opt.expiry <= now) {
        try {
          const spot = await market.settlement(old.feed, old.opt.expiry);
          const price = M.optionPrice(old.opt.type, spot, old.opt.strike, 0, old.opt.iv);
          applyExit(old.id, () => ({ price, spot, fx: q.fx, reason: "expired", at: old.opt.expiry }));
        } catch (err) {
          console.error(`[paper] expiry ${old.symbol}: ${err.message}`);
        }
        continue;
      }
      if (!q.open || q.at < old.opened) continue;
      const test = (p) => {
        const price = priceOf(p, q);
        if (p.kind === "option") {
          const liquidated = p.side === "short" && M.unrealized(p, price, q.fx) <= -0.9 * p.margin;
          return liquidated ? { price, fx: q.fx, reason: "liquidated" } : null;
        }
        const liq = p.mode === "isolated" ? M.liquidationPrice({ ...p, fx: q.fx }) : null;
        const hit = M.exitHit({ ...p, liq }, { o: price, h: price, l: price });
        return hit && { ...hit, fx: q.fx, maker: hit.reason === "target" };
      };
      if (test(old)) applyExit(old.id, test);
    }

    const accounts = new Set(positions.filter((p) => p.mode === "cross").map((p) => p.uid));
    for (const uid of accounts) {
      db.tx(() => {
        const cross = db.mine("pos", uid).filter((p) => p.mode === "cross");

        if (!cross.length || cross.some((p) => !quote(p))) return;
        let health = db.cash(uid);
        for (const p of cross) {
          const q = quote(p);
          health += p.margin + pnlNow(p, q) - p.qty * q.mark * q.fx * M.mmr(p.leverage);
        }
        if (health > 0) return;

        if (releaseOrders(uid)) return;
        for (const p of cross.sort((a, b) => pnlNow(b, quote(b)) - pnlNow(a, quote(a)))) {
          const q = quote(p);
          closePosition(p, { price: q.mark, fx: q.fx, reason: "liquidated" });
        }
      });
    }
  }

  return { replay, check };
}
