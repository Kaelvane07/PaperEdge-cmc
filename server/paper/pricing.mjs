import * as M from "../math.mjs";
import { eachLimit } from "../util.mjs";

export function priceOf(p, q) {
  if (p.kind === "option") return M.optionPrice(p.opt.type, q.price, p.opt.strike, p.opt.expiry - Date.now(), p.opt.iv);
  return p.kind === "perp" ? q.mark : q.price;
}

export const pnlNow = (p, q) => (q ? M.unrealized(p, priceOf(p, q), q.fx) : 0);

export function createPricing({ db, market }) {
  async function quotesFor(list) {
    const out = new Map();
    const feeds = new Map(list.map((x) => [`${x.feed.src}:${x.feed.sym}`, x.feed]));
    await eachLimit(feeds, 12, async ([key, feed]) => {
      try {
        out.set(key, await market.price(feed));
      } catch {}
    });
    return (x) => out.get(`${x.feed.src}:${x.feed.sym}`);
  }

  async function available(uid) {
    const cross = db.mine("pos", uid).filter((p) => p.mode === "cross");
    const quote = await quotesFor(cross);
    let open = 0;
    for (const p of cross) open += pnlNow(p, quote(p));
    return Math.max(0, db.cash(uid) + Math.min(0, open));
  }

  return { quotesFor, available };
}
