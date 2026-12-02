import { MIN } from "../util.mjs";

const num = (x) => {
  const n = Number(x);
  return Number.isFinite(n) ? n : null;
};

export function summarizePerps(data) {
  const pairs = (data?.market_pairs ?? [])
    .filter((p) => p.category === "perpetual" && !p.outlier_detected)
    .map((p) => {
      const r = p.exchange_reported_quotes?.[0] ?? {};
      return {
        exchange: p.exchange?.exchange_name ?? "",
        pair: p.market_pair_symbol,
        funding: num(r.funding_rate),
        oi: num(r.open_interest) ?? num(p.quotes?.[0]?.open_interest) ?? 0,
        volume: num(p.quotes?.[0]?.volume_24h) ?? 0,
      };
    })
    .filter((p) => p.oi > 0);
  const rated = pairs.filter((p) => p.funding !== null && Math.abs(p.funding) < 0.01);
  const weight = rated.reduce((s, p) => s + p.oi, 0);
  if (!weight) return null;
  const funding = rated.reduce((s, p) => s + p.funding * p.oi, 0) / weight;
  const venues = [...pairs].sort((a, b) => b.oi - a.oi).slice(0, 3);
  return {
    funding,
    openInterest: pairs.reduce((s, p) => s + p.oi, 0),
    venues: venues.map((v) => ({ exchange: v.exchange, pair: v.pair, funding: v.funding, oi: v.oi })),
    pairs: pairs.length,
  };
}

export function summarizeLiquidations(q) {
  if (!q) return null;
  const f = (k) => num(q[k]) ?? 0;
  return {
    h1: { long: f("long_liquidations_1h"), short: f("short_liquidations_1h") },
    h4: { long: f("long_liquidations_4h"), short: f("short_liquidations_4h") },
    h24: { long: f("long_liquidations_24h"), short: f("short_liquidations_24h") },
    at: Date.parse(q.last_updated) || null,
  };
}

export function rwaTicker(tracks, type) {
  if (type === "gold") return "GOLD";
  const m = /\(([A-Z][A-Z0-9.]{0,9})\)\s*$/.exec(tracks ?? "");
  return m ? m[1] : null;
}

export function summarizeRwa(a, cryptoId) {
  const avg = num(a.average_tokenized_price);
  const tokens = (a.tokens ?? [])
    .filter((t) => num(t.price) && num(t.market_cap))
    .map((t) => ({
      cryptoId: t.crypto_id,
      symbol: t.symbol,
      name: t.name,
      issuer: t.issuer_name,
      price: num(t.price),
      cap: num(t.market_cap),
      volume: num(t.volume_24h) ?? 0,
      gap: avg ? (num(t.price) / avg - 1) * 100 : null,
    }))
    .sort((x, y) => y.cap - x.cap);
  const self = tokens.find((t) => t.cryptoId === cryptoId);
  return {
    rwaId: a.rwa_id,
    name: a.name,
    symbol: a.symbol,
    type: a.asset_type,
    average: avg,
    tokenizedCap: num(a.tokenized_market_cap),
    tokenizedVolume: num(a.tokenized_volume_24h),
    gap: self?.gap ?? null,
    tokens: tokens.slice(0, 8),
    at: Date.parse(a.last_updated) || null,
  };
}

export function createDerivs({ cmc, cached, rwaList }) {
  const perps = (coinId) =>
    cached(`derivs:${coinId}`, 10 * MIN, async () =>
      summarizePerps(
        await cmc(
          `/v5/cryptocurrency/derivatives/market-pairs/list/latest?crypto_id=${coinId}&category=perpetual&center_type=cex&sort=cmc_rank_advanced&limit=50`,
          10 * MIN,
          1,
          { optionalData: true },
        ),
      ),
    );

  const liquidationBook = () =>
    cached("liqs:all", 5 * MIN, async () => {
      const data = await cmc("/v5/derivatives/liquidations/cryptocurrency/list/latest?limit=200", 5 * MIN, 1, {
        optionalData: true,
      });
      const out = new Map();
      for (const c of data?.cryptocurrencies ?? []) out.set(c.crypto_id, summarizeLiquidations(c.quotes?.[0]));
      return out;
    });

  const liquidations = async (coinId) => (await liquidationBook()).get(Number(coinId)) ?? null;

  const marketLiquidations = () =>
    cached("liqs:total", 5 * MIN, async () => {
      const data = await cmc("/v5/derivatives/liquidations/quotes/latest", 5 * MIN, 1, { optionalData: true });
      return summarizeLiquidations(data?.quotes?.[0]);
    });

  const rwaBook = () =>
    cached("rwa:underlying", 5 * MIN, async () => {
      const tickers = [...new Set(rwaList.map((r) => rwaTicker(r.tracks, r.type)).filter(Boolean))];
      const out = new Map();
      for (let i = 0; i < tickers.length; i += 50) {
        const data = await cmc(
          `/v5/real-world-assets/quotes/latest?symbol=${tickers.slice(i, i + 50).join(",")}&skip_invalid=true`,
          5 * MIN,
          1,
          { optionalData: true },
        );
        for (const a of data?.rwa_assets ?? []) for (const t of a.tokens ?? []) out.set(t.crypto_id, a);
      }
      return out;
    });

  async function underlying(cryptoId) {
    const a = (await rwaBook()).get(Number(cryptoId));
    return a ? summarizeRwa(a, Number(cryptoId)) : null;
  }

  return { perps, liquidations, marketLiquidations, underlying };
}
