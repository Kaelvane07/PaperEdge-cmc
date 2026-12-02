import { Oops } from "../util.mjs";
import { OPTION_SPREAD, expiries, optionPrice, strikesAround } from "../math.mjs";

const need = (fn) => {
  if (!fn) throw new Oops("Not available with this data source", 404);
  return fn;
};

export function marketRoutes({ route, market, feedFor, edge, limit }) {
  route("POST", "edge-check", ({ body, ip }) => {
    limit(`edge:${ip}`, 30);
    return edge.check(body);
  });
  route("GET", "overview", () => market.overview());
  route("GET", "markets", ({ q }) => market.list(q.kind ?? "crypto"));
  route("GET", "icons", () => market.icons());

  route("GET", "categories", () => need(market.categories)());
  route("GET", "categories/:id", ({ args }) => need(market.category)(args[0]));
  route("GET", "convert", ({ q }) => need(market.convert)({ amount: q.amount, from: q.from, to: q.to }));
  route("GET", "market/fiats", () => (market.fiats ? market.fiats() : ["USD"]));
  route("GET", "market/fear-greed", ({ q }) => need(market.fearGreed)(q.days));
  route("GET", "market/global", ({ q }) => need(market.globalHistory)(q.days));
  route("GET", "search", ({ q }) => market.search(q.q));
  route("GET", "quote", ({ q }) => market.quote(q.id, q.product));
  route("GET", "cmc/log", () => need(market.apiLog)());
  route("GET", "cmc/sample", ({ q }) => ({ sample: need(market.apiSample)(q.at) }));
  route("GET", "candles", async ({ q }) => market.candles(await feedFor(q), q.tf ?? "1h"));
  route("GET", "options", async ({ q }) => {
    const a = await market.asset(q.id);
    if (!a.products.includes("option")) throw new Oops("No options on this market");
    const feed = market.feed(a, "option");
    const [{ price, fx }, iv] = await Promise.all([market.price(feed), market.volatility(feed, a.kind)]);
    const now = Date.now();
    const dates = expiries(now);
    const expiry = dates.includes(Number(q.expiry)) ? Number(q.expiry) : dates[2];
    const side = (type, strike) => {
      const mid = optionPrice(type, price, strike, expiry - now, iv);
      return { bid: mid * (1 - OPTION_SPREAD), ask: mid * (1 + OPTION_SPREAD) };
    };
    return {
      price,
      fx,
      iv,
      expiry,
      expiries: dates,
      rows: strikesAround(price).map((strike) => ({ strike, call: side("call", strike), put: side("put", strike) })),
    };
  });
}
