import { DAY, MIN, Oops } from "../util.mjs";
import { realizedVol } from "../math.mjs";
import { ohlcvPath, parseOhlcv } from "./ohlcv.mjs";
import { createDerivs } from "./derivs.mjs";
import { PLAN_MESSAGE } from "./http.mjs";

const SIM_FUNDING_RATE = 0.0001;
const FUNDING_EVERY = 8 * 60 * MIN;
const SPREAD = 0.001;
const STABLE = new Set([
  "USDT",
  "USDC",
  "FDUSD",
  "DAI",
  "TUSD",
  "USDP",
  "USDE",
  "USD1",
  "PYUSD",
  "USDS",
  "RLUSD",
  "BUSD",
]);
const OFF = "Stocks, forex and indices are turned off for now. Crypto and tokenized stocks (RWA tab) are available.";

const RWA = [
  { id: 5176, tracks: "Gold", type: "gold" },
  { id: 4705, tracks: "Gold", type: "gold" },
  { id: 37006, tracks: "S&P 500 (SPY)", type: "etf" },
  { id: 37057, tracks: "Nasdaq 100 (QQQ)", type: "etf" },
  { id: 39284, tracks: "Nasdaq 100 3x (TQQQ)", type: "etf", maxLeverage: 2 },
  { id: 37024, tracks: "Gold ETF (GLD)", type: "etf" },
  { id: 36992, tracks: "NVIDIA (NVDA)", type: "stock" },
  { id: 36994, tracks: "Apple (AAPL)", type: "stock" },
  { id: 38086, tracks: "Microsoft (MSFT)", type: "stock" },
  { id: 38001, tracks: "Alphabet (GOOGL)", type: "stock" },
  { id: 37014, tracks: "Amazon (AMZN)", type: "stock" },
  { id: 38065, tracks: "Meta (META)", type: "stock" },
  { id: 37004, tracks: "Tesla (TSLA)", type: "stock" },
  { id: 38062, tracks: "Broadcom (AVGO)", type: "stock" },
  { id: 38027, tracks: "AMD (AMD)", type: "stock" },
  { id: 38073, tracks: "Palantir (PLTR)", type: "stock" },
  { id: 38009, tracks: "Oracle (ORCL)", type: "stock" },
  { id: 38018, tracks: "IBM (IBM)", type: "stock" },
  { id: 38070, tracks: "Cisco (CSCO)", type: "stock" },
  { id: 38082, tracks: "JPMorgan Chase (JPM)", type: "stock" },
  { id: 38054, tracks: "Mastercard (MA)", type: "stock" },
  { id: 38049, tracks: "McDonald's (MCD)", type: "stock" },
  { id: 38015, tracks: "PepsiCo (PEP)", type: "stock" },
  { id: 36989, tracks: "Coinbase (COIN)", type: "stock" },
  { id: 37003, tracks: "MicroStrategy (MSTR)", type: "stock" },
  { id: 37041, tracks: "Robinhood (HOOD)", type: "stock" },
  { id: 37005, tracks: "Circle (CRCL)", type: "stock" },

  { id: 40794, tracks: "Semicon Bull 3X ETF (SOXL)", type: "etf", maxLeverage: 2 },
  { id: 40217, tracks: "SpaceX (SPCX)", type: "stock" },
  { id: 40930, tracks: "Direxion Semiconductor Bear 3X ETF (SOXS)", type: "etf", maxLeverage: 2 },
  { id: 40876, tracks: "South Korea Bull 3X ETF (KORU)", type: "etf", maxLeverage: 2 },
  { id: 40212, tracks: "Micron Technology (MU)", type: "stock" },
  { id: 41961, tracks: "Moderna (MRNA)", type: "stock" },
  { id: 40880, tracks: "Tradr 2X Long SNDK ETF (SNXX)", type: "etf", maxLeverage: 2 },
  { id: 40216, tracks: "SanDisk (SNDK)", type: "stock" },
  { id: 40797, tracks: "Nebius (NBIS)", type: "stock" },
  { id: 42290, tracks: "BNB Standard (BNC)", type: "stock" },
  { id: 40813, tracks: "SK Hynix (SKHY)", type: "stock" },
  { id: 40540, tracks: "Intel (INTC)", type: "stock" },
  { id: 40883, tracks: "GraniteShares 2X Long INTC ETF (INTW)", type: "etf", maxLeverage: 2 },
  { id: 39758, tracks: "iShares China Large-Cap (FXI)", type: "etf" },
  { id: 40881, tracks: "Direxion MU Bull 2X ETF (MUU)", type: "etf", maxLeverage: 2 },
  { id: 40933, tracks: "Bloom Energy (BE)", type: "stock" },
  { id: 40539, tracks: "iShares MSCI South Korea ETF (EWY)", type: "etf" },
  { id: 40798, tracks: "Roundhill Memory ETF (DRAM)", type: "etf" },
  { id: 40846, tracks: "TSMC (TSM)", type: "stock" },
  { id: 38057, tracks: "iShares Silver Trust (SLV)", type: "etf" },
  { id: 40964, tracks: "BitMine Immersion Technologies (BMNR)", type: "stock" },
  { id: 38019, tracks: "Costco (COST)", type: "stock" },
  { id: 40875, tracks: "AXT (AXTI)", type: "stock" },
  { id: 40844, tracks: "Applied Optoelectronics (AAOI)", type: "stock" },
  { id: 40852, tracks: "Alibaba (BABA)", type: "stock" },
  { id: 40848, tracks: "Marvell Technology (MRVL)", type: "stock" },
  { id: 40591, tracks: "Lumentum (LITE)", type: "stock" },
  { id: 40877, tracks: "CoreWeave (CRWV)", type: "stock" },
  { id: 40791, tracks: "Cerebras (CBRS)", type: "stock" },
  { id: 40792, tracks: "Qualcomm (QCOM)", type: "stock" },
  { id: 40879, tracks: "GraniteShares 2X Long MRVL ETF (MVLL)", type: "etf", maxLeverage: 2 },
  { id: 40849, tracks: "Rocket Lab (RKLB)", type: "stock" },
  { id: 40796, tracks: "Western Digital (WDC)", type: "stock" },
  { id: 40936, tracks: "Applied Materials (AMAT)", type: "stock" },
  { id: 40928, tracks: "VanEck Semiconductor ETF (SMH)", type: "etf" },
  { id: 40970, tracks: "IREN (IREN)", type: "stock" },
  { id: 40795, tracks: "Corning (GLW)", type: "stock" },
  { id: 42353, tracks: "Axe Compute (AGPU)", type: "stock" },
  { id: 40853, tracks: "Nokia (NOK)", type: "stock" },
  { id: 40969, tracks: "USA Rare Earth (USAR)", type: "stock" },
  { id: 40971, tracks: "AST SpaceMobile (ASTS)", type: "stock" },
  { id: 42383, tracks: "PDD Holdings (PDD)", type: "stock" },
  { id: 40851, tracks: "Arm (ARM)", type: "stock" },
  { id: 40965, tracks: "Coherent (COHR)", type: "stock" },
  { id: 38050, tracks: "ASML (ASML)", type: "stock" },
  { id: 40973, tracks: "Netflix (NFLX)", type: "stock" },
  { id: 38042, tracks: "Chevron (CVX)", type: "stock" },
  { id: 38064, tracks: "Accenture (ACN)", type: "stock" },
  { id: 42354, tracks: "Cypherpunk Technologies (CYPH)", type: "stock" },
  { id: 42683, tracks: "Applovin (APP)", type: "stock" },
  { id: 38034, tracks: "Hims & Hers Health (HIMS)", type: "stock" },
  { id: 42417, tracks: "Securitize (SECZ)", type: "stock" },
  { id: 38041, tracks: "iShares Gold Trust (IAU)", type: "etf" },
  { id: 42534, tracks: "Blackberry (BB)", type: "stock" },
  { id: 41077, tracks: "GameStop (GME)", type: "stock" },
  { id: 38021, tracks: "iShares Core MSCI EAFE (IEFA)", type: "etf" },
  { id: 38060, tracks: "Walmart (WMT)", type: "stock" },
  { id: 38031, tracks: "iShares 20+ Year Treasury Bond (TLT)", type: "etf" },
  { id: 37996, tracks: "Super Micro Computer (SMCI)", type: "stock" },
  { id: 38091, tracks: "Boeing (BA)", type: "stock" },
  { id: 37999, tracks: "Petrobras (PBR)", type: "stock" },
  { id: 39923, tracks: "Strategy Stretch Preferred (STRC)", type: "stock" },
  { id: 38063, tracks: "Snowflake (SNOW)", type: "stock" },
  { id: 38002, tracks: "Novo Nordisk (NVO)", type: "stock" },
  { id: 42615, tracks: "KraneShares STAR Market 50 ETF (KSTR)", type: "etf" },
  { id: 38061, tracks: "Palo Alto Networks (PANW)", type: "stock" },
  { id: 38039, tracks: "UnitedHealth (UNH)", type: "stock" },
  { id: 38052, tracks: "JD.com (JD)", type: "stock" },
  { id: 38044, tracks: "Airbnb (ABNB)", type: "stock" },
  { id: 38025, tracks: "ServiceNow (NOW)", type: "stock" },
  { id: 38010, tracks: "PayPal (PYPL)", type: "stock" },
  { id: 38008, tracks: "Chipotle (CMG)", type: "stock" },
  { id: 38058, tracks: "Nike (NKE)", type: "stock" },
  { id: 38085, tracks: "General Electric (GE)", type: "stock" },
  { id: 42681, tracks: "GE Vernova (GEV)", type: "stock" },
  { id: 38006, tracks: "Abbott (ABT)", type: "stock" },
  { id: 39763, tracks: "Eaton (ETN)", type: "stock" },
  { id: 38047, tracks: "Equinix (EQIX)", type: "stock" },
  { id: 38080, tracks: "Disney (DIS)", type: "stock" },
  { id: 37038, tracks: "Eli Lilly (LLY)", type: "stock" },
  { id: 38055, tracks: "Starbucks (SBUX)", type: "stock" },
  { id: 38072, tracks: "iShares Core US Aggregate Bond (AGG)", type: "etf" },
  { id: 40190, tracks: "Dell Technologies (DELL)", type: "stock" },
  { id: 38096, tracks: "Procter & Gamble (PG)", type: "stock" },
  { id: 42599, tracks: "ProShares UltraPro Short QQQ (SQQQ)", type: "etf", maxLeverage: 2 },
  { id: 37033, tracks: "Coca-Cola (KO)", type: "stock" },
];
const RWA_BY_ID = new Map(RWA.map((r) => [String(r.id), r]));
const RWA_LEVERAGE = { gold: 20, etf: 10, stock: 10 };
const ISSUERS = [
  [/ondo/i, "Ondo"],
  [/xstock/i, "xStocks"],
  [/bstocks/i, "bStocks"],
  [/reality/i, "Reality"],
];
const issuerOf = (name) => ISSUERS.find(([re]) => re.test(name))?.[1] ?? null;

const CHART = {
  "1m": { interval: "5m", count: 200, ttl: 5 * MIN, ms: 5 * MIN },
  "5m": { interval: "5m", count: 200, ttl: 5 * MIN, ms: 5 * MIN },
  "15m": { interval: "15m", count: 200, ttl: 15 * MIN, ms: 15 * MIN },
  "1h": { interval: "1h", count: 200, ttl: 30 * MIN, ms: 60 * MIN },
  "4h": { interval: "4h", count: 170, ttl: 60 * MIN, ms: 4 * 60 * MIN },
  "1d": { interval: "daily", count: 365, ttl: 6 * 60 * MIN, ms: DAY },
  "1w": { interval: "7d", count: 52, ttl: DAY, ms: 7 * DAY },
};

const DEEP = {
  "15m": { interval: "15m", count: 480, ttl: 60 * MIN, ms: 15 * MIN },
  "1h": { interval: "1h", count: 720, ttl: 2 * 60 * MIN, ms: 60 * MIN },
  "4h": { interval: "4h", count: 180, ttl: 4 * 60 * MIN, ms: 4 * 60 * MIN },
  "1d": { interval: "daily", count: 365, ttl: 12 * 60 * MIN, ms: DAY },
};

const FIATS = ["USD", "EUR", "GBP", "JPY", "IDR", "SGD", "AUD", "CAD", "INR", "KRW", "CHF", "CNY"];
const USD_ID = 2781;
const NOT_SECTORS =
  /portfolio|estate|sec\/cftc|holdings|reserve|treasur|alpha|launchpool|hodler|megadrop|made in|signals|research|capital|ventures|labs\b|fund\b|binance ecosystem/i;
const MAX_DEEP = 20_000;

export function createCmcMarket({ cmc, cached, budget, archive = null, blocked = () => false }) {
  const paid = async () => (await budget()).monthly > 15_000;
  const derivs = createDerivs({ cmc, cached, rwaList: RWA });
  const liveFunding = new Map();
  let stream = null;
  async function realFunding(coinId) {
    if (RWA_BY_ID.has(String(coinId))) return null;
    const p = await derivs.perps(coinId).catch(() => null);
    if (p) liveFunding.set(Number(coinId), p.funding);
    return p;
  }

  const top = async () => {
    const big = await paid();
    const rows = await cmc(
      `/v1/cryptocurrency/listings/latest?limit=${big ? 500 : 200}`,
      big ? MIN : 5 * MIN,
      big ? 3 : 1,
      {
        optionalData: true,
      },
    );
    if (!rows?.length)
      throw new Oops("CoinMarketCap prices are unavailable right now. Try again in a few minutes.", 503);
    return rows;
  };

  const rwaQuotes = async () => {
    const big = await paid();
    const data = await cmc(
      `/v2/cryptocurrency/quotes/latest?id=${RWA.map((r) => r.id).join(",")}`,
      big ? 2 * MIN : 5 * MIN,
      Math.ceil(RWA.length / 100),
      { optionalData: true },
    );
    return RWA.map((r) => data?.[r.id] ?? data?.[String(r.id)]).filter((c) => c?.quote?.USD?.price);
  };
  const index = () =>
    cached("cmc:index", 60_000, async () => {
      const [all, rwa] = await Promise.all([top(), rwaQuotes().catch(() => [])]);

      const rows = all.filter((c) => !RWA_BY_ID.has(String(c.id)));
      const byId = new Map([...rows, ...rwa].map((c) => [String(c.id), c]));
      const bySymbol = new Map();
      for (const c of [...rows, ...rwa])
        if (!bySymbol.has(c.symbol.toUpperCase())) bySymbol.set(c.symbol.toUpperCase(), c);
      return { rows, rwa, byId, bySymbol };
    });

  async function coinFor(ref) {
    const { byId, bySymbol } = await index();
    const symbol = ref.toUpperCase();
    const coin = /^\d+$/.test(ref)
      ? byId.get(ref)
      : (bySymbol.get(symbol) ?? bySymbol.get(symbol.replace(/USDT$/, "")));
    if (!coin) throw new Oops("Market not found (only the largest coins by market cap are available right now)", 404);
    return coin;
  }
  const feedRef = (f) => (f.src === "cmc" ? f.sym : f.sym.replace(/USDT$/, ""));

  async function asset(id) {
    if (typeof id !== "string" || id.length > 40) throw new Oops("Pick a market");
    if (id.startsWith("y:") || id.startsWith("b:")) throw new Oops(OFF, 404);
    if (!id.startsWith("c:") && !id.startsWith("m:")) throw new Oops("Market not found", 404);
    const coin = await coinFor(id.slice(2));
    const stable = STABLE.has(coin.symbol.toUpperCase());
    const rwa = RWA_BY_ID.get(String(coin.id));
    if (rwa)
      return {
        id: `m:${coin.id}`,
        kind: "crypto",
        symbol: coin.symbol.toUpperCase(),
        name: coin.name,
        cmcId: coin.id,
        rank: coin.cmc_rank,
        cap: coin.quote.USD.market_cap,
        currency: "USD",
        products: ["spot", "perp", "option"],
        maxLeverage: rwa.maxLeverage ?? RWA_LEVERAGE[rwa.type],
        rwa: { tracks: rwa.tracks, type: rwa.type, issuer: issuerOf(coin.name) },
      };
    return {
      id: `c:${coin.symbol.toUpperCase()}`,
      kind: "crypto",
      symbol: coin.symbol.toUpperCase(),
      name: coin.name,
      cmcId: coin.id,
      rank: coin.cmc_rank,
      cap: coin.quote.USD.market_cap,
      currency: "USD",
      products: stable ? ["spot"] : ["spot", "perp", "option"],
      maxLeverage: coin.symbol === "BTC" || coin.symbol === "ETH" ? 100 : 50,
    };
  }

  const feed = (a) => ({ src: "cmc", sym: String(a.cmcId), currency: "USD" });

  const nextFunding = (t = Date.now()) => Math.ceil((t + 1) / FUNDING_EVERY) * FUNDING_EVERY;

  async function price(f) {
    const coin = await coinFor(feedRef(f));
    const q = coin.quote.USD;
    if (!q?.price) throw new Oops("No live price for this coin", 503);
    const listed = Date.parse(q.last_updated);
    const tick = stream?.latest(coin.id);
    const live = tick && tick.at > listed ? tick : null;
    const rate = liveFunding.get(Number(coin.id));
    return {
      price: live ? live.price : q.price,
      mark: live ? live.price : q.price,
      fx: 1,
      open: true,
      at: live ? live.at : listed,
      change: live?.change ?? q.percent_change_24h,
      volume: live?.volume ?? q.volume_24h,
      live: Boolean(live),
      funding: { rate: rate ?? SIM_FUNDING_RATE, next: nextFunding(), simulated: rate === undefined },
    };
  }

  async function execution(f, buy) {
    const q = await price(f);
    return { ...q, price: q.price * (buy ? 1 + SPREAD : 1 - SPREAD) };
  }

  async function quote(id, product) {
    const a = await asset(id);
    const shown = a.products.includes(product) ? product : a.products[0];
    const f = feed(a);
    const q = await price(f);

    const coinId = Number(a.cmcId);
    const [day, perp, liqs, underlying] = await Promise.all([
      candles(f, "1h")
        .then((bars) => bars.filter((b) => b.t >= Date.now() - DAY))
        .catch(() => []),
      shown === "perp" ? realFunding(coinId) : null,
      shown === "perp" && !a.rwa ? derivs.liquidations(coinId).catch(() => null) : null,
      a.rwa ? derivs.underlying(coinId).catch(() => null) : null,
    ]);
    stream?.watch(coinId);
    const unavailable = {
      ...(shown === "perp" &&
        !a.rwa &&
        !perp &&
        blocked("/v5/cryptocurrency/derivatives") && { derivatives: PLAN_MESSAGE }),
      ...(a.rwa && !underlying && blocked("/v5/real-world-assets") && { rwa: PLAN_MESSAGE }),
    };
    return {
      asset: a,
      product: shown,
      src: "cmc",
      currency: "USD",
      change: q.change ?? null,
      volume: q.volume ?? null,
      ...(day.length && { high: Math.max(...day.map((b) => b.h)), low: Math.min(...day.map((b) => b.l)) }),

      ask: q.price * (1 + SPREAD),
      bid: q.price * (1 - SPREAD),
      ...q,
      ...(perp && {
        funding: { rate: perp.funding, next: nextFunding(), simulated: false },
        derivatives: { openInterest: perp.openInterest, venues: perp.venues, pairs: perp.pairs, liquidations: liqs },
      }),
      ...(underlying && { underlying }),
      ...(Object.keys(unavailable).length && { unavailable }),
    };
  }

  async function points(f, cfg) {
    const coin = await coinFor(feedRef(f));
    const data = await cmc(
      `/v3/cryptocurrency/quotes/historical?id=${coin.id}&interval=${cfg.interval}&count=${cfg.count}`,
      cfg.ttl,
      Math.ceil(cfg.count / 100),
    );
    const list = (data?.[coin.id]?.quotes ?? data?.quotes ?? []).filter((q) => q.quote?.USD?.price);
    return list.map((q, i) => {
      const c = q.quote.USD.price;
      const o = list[i - 1]?.quote.USD.price ?? c;
      return { t: Date.parse(q.timestamp), o, c, h: Math.max(o, c), l: Math.min(o, c), v: q.quote.USD.volume_24h ?? 0 };
    });
  }

  async function rawOhlcv(coin, period, count, ttl) {
    return parseOhlcv(await cmc(ohlcvPath(coin.id, period, count), ttl, Math.ceil(count / 100)), coin.id);
  }

  function combine(bars, ms, anchor = 0) {
    const out = [];
    for (const b of bars) {
      const start = Math.floor((b.t - anchor) / ms) * ms + anchor;
      const last = out.at(-1);
      if (last?.t === start) {
        last.h = Math.max(last.h, b.h);
        last.l = Math.min(last.l, b.l);
        last.c = b.c;
        last.v += b.v;
      } else out.push({ t: start, o: b.o, h: b.h, l: b.l, c: b.c, v: b.v, first: b.t });
    }

    if (out[0] && out[0].first !== out[0].t) out.shift();
    return out.map(({ first: _f, ...b }) => b);
  }

  async function deepOhlcv(coin, { period, per = 1, ms, anchor, deep, ttl }) {
    const step = period === "hourly" ? 60 * MIN : DAY;
    const stored = archive ? archive.bars(coin.id, period) : [];
    const newest = stored.at(-1)?.t ?? 0;
    const current = Date.now() - newest <= 2 * step && stored.length >= deep * per;
    let fresh = [];
    if (!current) {
      fresh = await rawOhlcv(coin, period, (deep + 1) * per, ttl);
      if (archive?.keeps(coin)) archive.save(coin.id, period, fresh);
    }
    const byTime = new Map(stored.map((b) => [b.t, b]));
    for (const b of fresh) byTime.set(b.t, b);
    const merged = [...byTime.values()].sort((a, b) => a.t - b.t).slice(-MAX_DEEP * per);
    return per > 1 ? combine(merged, ms, anchor) : merged;
  }

  async function ohlcv(f, { period, per = 1, ms, anchor, count, ttl }) {
    const coin = await coinFor(feedRef(f));
    const bars = await rawOhlcv(coin, period, (count + 1) * per, ttl);
    return per > 1 ? combine(bars, ms, anchor).slice(-count) : bars;
  }

  const OHLC = {
    "1h": { period: "hourly", chart: 200, deep: 700, ttl: 10 * MIN },
    "4h": { period: "hourly", per: 4, ms: 4 * 60 * MIN, chart: 170, deep: 175, ttl: 30 * MIN },
    "1d": { period: "daily", chart: 365, deep: 5000, ttl: 3 * 60 * MIN },

    "1w": { period: "daily", per: 7, ms: 7 * DAY, anchor: 4 * DAY, chart: 200, deep: 0, ttl: 12 * 60 * MIN },
  };

  async function candles(f, tf) {
    const cfg = Object.hasOwn(CHART, tf) ? CHART[tf] : null;
    if (!cfg) throw new Oops("Unknown timeframe");
    const o = OHLC[tf];
    const bars = o && (await paid()) ? await ohlcv(f, { ...o, count: o.chart }) : await points(f, cfg);

    const q = await price(f).catch(() => null);
    const last = bars.at(-1);
    if (q && last && q.at > last.t)
      bars.push({ t: q.at, o: last.c, c: q.price, h: Math.max(last.c, q.price), l: Math.min(last.c, q.price), v: 0 });
    return bars;
  }

  async function deepHistory(f, tf) {
    const cfg = Object.hasOwn(DEEP, tf) ? DEEP[tf] : null;
    if (!cfg) throw new Oops("Pick 15m, 1h, 4h or 1d");
    const now = Date.now();
    const o = OHLC[tf];
    const bars =
      o?.deep && (await paid())
        ? await deepOhlcv(await coinFor(feedRef(f)), { ...o, ttl: cfg.ttl })
        : await points(f, tf === "15m" && (await paid()) ? { ...cfg, count: 2800 } : cfg);
    return bars.filter((b) => b.t + cfg.ms <= now);
  }

  async function recent(f, tf) {
    const cfg = Object.hasOwn(DEEP, tf) ? DEEP[tf] : null;
    if (!cfg) throw new Oops("Pick 15m, 1h, 4h or 1d");
    const now = Date.now();
    const o = OHLC[tf];
    const big = await paid();
    const bars =
      o && big
        ? await ohlcv(f, { ...o, count: Math.min(450, o.deep), ttl: MIN })
        : await points(f, { ...cfg, count: big ? 450 : Math.min(450, cfg.count), ttl: MIN });
    return bars.filter((b) => b.t + cfg.ms <= now);
  }

  const history = async (_f, from) => ({ bars: [], until: from });

  async function funding(sym, since) {
    const { price: p } = await price({ src: "cmc", sym });
    const out = [];
    const first = nextFunding(since);
    if (first > Date.now()) return out;
    const real = await realFunding(sym);
    const rate = real ? real.funding : SIM_FUNDING_RATE;
    for (let t = first; t <= Date.now() && out.length < 1000; t += FUNDING_EVERY)
      out.push({ fundingTime: t, fundingRate: String(rate), markPrice: String(p), simulated: !real });
    return out;
  }

  async function settlement(f, at) {
    const gap = Date.now() - at;
    if (gap < 10 * MIN) return (await price(f)).price;
    const bars = await points(f, gap < 15 * 60 * MIN ? CHART["5m"] : CHART["1d"]);
    const last = bars.filter((b) => b.t <= at).at(-1);
    if (!last) throw new Oops("No settlement price yet", 503);
    return last.c;
  }

  const volatility = (f) =>
    cached(`vol:cmc:${feedRef(f)}`, 60 * MIN, async () =>
      realizedVol(
        (await points(f, CHART["1d"])).slice(-46).map((b) => b.c),
        365,
      ),
    );

  async function list(kind) {
    if (kind === "rwa") {
      const { rwa } = await index();
      return rwa
        .map((c) => {
          const r = RWA_BY_ID.get(String(c.id));
          return {
            id: `m:${c.id}`,
            symbol: c.symbol.toUpperCase(),
            name: r.type === "gold" ? c.name : r.tracks,
            tracks: r.tracks,
            type: r.type,
            issuer: issuerOf(c.name),
            rank: c.cmc_rank,
            cap: c.quote.USD.market_cap,
            perp: true,
            price: c.quote.USD.price,
            change: c.quote.USD.percent_change_24h,
            volume: c.quote.USD.volume_24h,
          };
        })
        .sort((a, b) => (b.cap ?? 0) - (a.cap ?? 0));
    }
    if (kind !== "crypto") return [];
    return (await index()).rows.map((c) => ({
      id: `c:${c.symbol.toUpperCase()}`,
      symbol: c.symbol.toUpperCase(),
      name: c.name,
      rank: c.cmc_rank,
      cap: c.quote.USD.market_cap,
      perp: !STABLE.has(c.symbol.toUpperCase()),
      price: c.quote.USD.price,
      change: c.quote.USD.percent_change_24h,
      volume: c.quote.USD.volume_24h,
    }));
  }

  async function search(input) {
    const q = String(input ?? "")
      .trim()
      .toLowerCase()
      .slice(0, 30);
    if (!q) return [];
    return [...(await list("rwa")), ...(await list("crypto"))]
      .filter((c) => c.symbol.toLowerCase().includes(q) || c.name.toLowerCase().includes(q))
      .sort((a, b) => Number(b.symbol.toLowerCase() === q) - Number(a.symbol.toLowerCase() === q))
      .slice(0, 12)
      .map((c) =>
        c.tracks
          ? { id: c.id, symbol: c.symbol, name: c.name, kind: "rwa", exchange: "Tokenized" }
          : { id: c.id, symbol: c.symbol, name: c.name, kind: "crypto" },
      );
  }

  async function icons() {
    const { rows } = await index();
    const assets = {};
    const topIds = {};
    for (const c of rows) {
      assets[`c:${c.symbol.toUpperCase()}`] = c.id;
      topIds[c.symbol.toUpperCase()] ??= c.id;
    }
    return { assets, top: topIds };
  }

  async function overview() {
    const [global, mood, liqs] = await Promise.all([
      cmc("/v1/global-metrics/quotes/latest", 60 * MIN, 1, { optionalData: true }),
      cmc("/v3/fear-and-greed/latest", 4 * 60 * MIN, 1, { optionalData: true }),
      derivs.marketLiquidations().catch(() => null),
    ]);
    const q = global?.quote?.USD;
    return {
      cap: q?.total_market_cap,
      capChange: q?.total_market_cap_yesterday_percentage_change,
      volume: q?.total_volume_24h,
      btcDominance: global?.btc_dominance,
      mood: mood && { value: mood.value, label: mood.value_classification },
      liquidations: liqs,
    };
  }

  async function coinInfo(id) {
    const a = await asset(id);
    const { byId } = await index();
    const c = byId.get(String(a.cmcId));
    const q = c.quote.USD;
    const r = (n, d = 2) => (Number.isFinite(n) ? Number(n.toFixed(d)) : null);
    return {
      id: a.id,
      symbol: a.symbol,
      name: a.name,
      rank: c.cmc_rank,
      price: q.price,
      cap: q.market_cap,
      fullyDilutedCap: q.fully_diluted_market_cap ?? null,
      volume24h: q.volume_24h,
      volumeChange24hPct: r(q.volume_change_24h),
      changePct: {
        "1h": r(q.percent_change_1h),
        "24h": r(q.percent_change_24h),
        "7d": r(q.percent_change_7d),
        "30d": r(q.percent_change_30d),
        "60d": r(q.percent_change_60d),
        "90d": r(q.percent_change_90d),
      },
      dominancePct: r(q.market_cap_dominance),
      supply: { circulating: c.circulating_supply, total: c.total_supply, max: c.max_supply },
      listed: c.date_added?.slice(0, 10) ?? null,
      tags: (c.tags ?? []).filter((t) => typeof t === "string").slice(0, 12),
      rwa: a.rwa ?? null,
    };
  }

  const categories = () =>
    cached("cmc:categories", 10 * MIN, async () => {
      const rows = await cmc("/v1/cryptocurrency/categories?limit=1000", 6 * 60 * MIN, 10, { optionalData: true });
      if (!Array.isArray(rows)) throw new Oops("Categories are unavailable right now", 503);
      return rows

        .filter((c) => c.market_cap > 0 && c.num_tokens > 0 && !NOT_SECTORS.test(c.name))
        .map((c) => ({
          id: String(c.id),
          name: c.name,
          coins: c.num_tokens,
          cap: c.market_cap,
          capChangePct: Number.isFinite(c.market_cap_change) ? Number(c.market_cap_change.toFixed(2)) : null,
          volume: c.volume,
          avgChangePct: Number.isFinite(c.avg_price_change) ? Number(c.avg_price_change.toFixed(2)) : null,
        }))
        .sort((a, b) => b.cap - a.cap);
    });

  async function category(id) {
    const all = await categories();
    const found = all.find((c) => c.id === String(id));
    if (!found) throw new Oops("Category not found", 404);
    const data = await cmc(`/v1/cryptocurrency/category?id=${found.id}&limit=100`, 30 * MIN, 2, {
      optionalData: true,
    });
    const { bySymbol } = await index();
    const coins = (data?.coins ?? [])
      .filter((c) => c.quote?.USD?.price)
      .sort((a, b) => a.cmc_rank - b.cmc_rank)
      .map((c) => ({
        id: bySymbol.get(c.symbol.toUpperCase())?.id === c.id ? `c:${c.symbol.toUpperCase()}` : null,
        symbol: c.symbol.toUpperCase(),
        name: c.name,
        rank: c.cmc_rank,
        price: c.quote.USD.price,
        change24hPct: c.quote.USD.percent_change_24h,
        change7dPct: c.quote.USD.percent_change_7d,
        cap: c.quote.USD.market_cap,
      }));
    return { ...found, list: coins };
  }

  const fiatRates = () =>
    cached("cmc:fiat", 30 * MIN, async () => {
      const out = { USD: 1 };
      await Promise.all(
        FIATS.filter((f) => f !== "USD").map(async (code) => {
          const d = await cmc(`/v2/tools/price-conversion?amount=1&id=${USD_ID}&convert=${code}`, 6 * 60 * MIN, 1, {
            optionalData: true,
          }).catch(() => null);
          const perUsd = d?.quote?.[code]?.price ?? d?.[0]?.quote?.[code]?.price;
          if (perUsd > 0) out[code] = 1 / perUsd;
        }),
      );
      return out;
    });

  async function convert({ amount, from, to }) {
    const n = Number(amount);
    if (!Number.isFinite(n) || n < 0 || n > 1e15) throw new Oops("Enter a valid amount");
    const fiats = await fiatRates();
    const unit = async (raw) => {
      const code = String(raw ?? "")
        .trim()
        .toUpperCase()
        .slice(0, 40);
      if (!code) throw new Oops("Pick what to convert");
      if (FIATS.includes(code)) {
        if (!fiats[code]) throw new Oops(`${code} rates are unavailable right now`, 503);
        return { code, name: code, usd: fiats[code], fiat: true };
      }
      const a = await asset(code.includes(":") ? String(raw).trim() : `c:${code}`);
      return { code: a.symbol, name: a.name, id: a.id, usd: (await price(feed(a))).price, fiat: false };
    };
    const [a, b] = await Promise.all([unit(from), unit(to)]);
    return {
      amount: n,
      from: a,
      to: b,
      result: (n * a.usd) / b.usd,
      rate: a.usd / b.usd,
      at: Date.now(),
    };
  }

  async function storedSeries(name, days) {
    const d = Math.max(7, Math.min(1500, Math.round(Number(days) || 90)));
    if (!archive) return [];
    let rows = name === "fng" ? archive.fearGreed(d) : archive.global(d);
    if (!rows.length && (await paid())) {
      await archive.sync();
      rows = name === "fng" ? archive.fearGreed(d) : archive.global(d);
    }
    return rows;
  }

  return {
    useStream(s) {
      stream = s;
    },
    coins: async () => (await index()).rows,
    archive,

    archiveSync: async () => (archive && (await paid()) ? archive.sync() : null),
    coinInfo,
    categories,
    category,
    convert,
    fiats: () => FIATS,
    fearGreed: (days) => storedSeries("fng", days),
    globalHistory: (days) => storedSeries("global", days),
    asset,
    feed,
    price,
    execution,
    quote,
    candles,
    history,
    deepHistory,
    recent,
    funding,
    settlement,
    volatility,
    list,
    search,
    icons,
    overview,
    cmcOnly: true,
  };
}
