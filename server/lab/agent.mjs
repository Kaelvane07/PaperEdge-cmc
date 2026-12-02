import { Oops, text } from "../util.mjs";
import { backtest } from "./backtest.mjs";
import { parseStrategy } from "./strategy.mjs";
import { AGENT_PROMPT, STRATEGY_SCHEMA } from "./prompts.mjs";
import { trimForSentiment } from "./sentiment.mjs";

export const AGENT_LIMITS = { rounds: 8, toolCalls: 20, backtests: 6 };
const FRAMES = ["15m", "1h", "4h", "1d"];
const WEEKDAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];

const marketParam = {
  type: "string",
  description: 'Market id from find_market, e.g. "c:BTC". A plain symbol like "BTC" also works.',
};
const frameParam = { type: "string", enum: FRAMES, description: "Candle size." };
const dateParam = (what) => ({
  type: "string",
  description: `${what} as YYYY-MM-DD (UTC), or "" for none. Set it whenever the trader names a year or period, e.g. "from 2020" -> "2020-01-01".`,
});
const tool = (name, description, properties) => ({
  name,
  description,
  strict: true,
  input_schema: { type: "object", additionalProperties: false, required: Object.keys(properties), properties },
});

export const TOOLS = [
  tool(
    "find_market",
    "Search markets by name or symbol (crypto, stocks, forex, indices, commodities). Returns up to 8 matches with the id to use in other tools.",
    {
      query: { type: "string", description: "Name or symbol, e.g. bitcoin, ETH, gold, AAPL." },
    },
  ),
  tool(
    "ask_for_market",
    "Ask the trader which market they mean, with a picker in the chat. Use it only when the question needs a market, names none, none was picked, and no earlier strategy was tested on one. Any coin, ticker, company (NVIDIA, Apple), metal (gold) or index the trader mentions counts as naming a market: call find_market for it instead. It ends your turn: say nothing else.",
    {},
  ),
  tool("get_price", "Current price and 24h change for one market.", { market: marketParam }),
  tool(
    "price_stats",
    "Statistics over the market's available history at a timeframe (up to about 5,000 candles): total change, share of up candles, average candle range, biggest drawdown, highs and lows. Optionally grouped by year, month, weekday or hour of day (UTC) to find patterns.",
    {
      market: marketParam,
      timeframe: frameParam,
      group_by: {
        type: "string",
        enum: ["none", "year", "month", "weekday", "hour"],
        description: "hour needs 15m or 1h candles.",
      },
    },
  ),
  tool(
    "get_candles",
    "The most recent candles (time UTC, open, high, low, close, volume) to read current price action.",
    {
      market: marketParam,
      timeframe: frameParam,
      count: { type: "integer", description: "How many recent candles, 5 to 100." },
    },
  ),
  tool(
    "market_overview",
    "The whole crypto market now and over the last N days: total market cap and its change, 24h volume, BTC and ETH dominance, and the Fear & Greed index (latest, 7 and 30 day averages).",
    { days: { type: "integer", description: "Look-back for the changes, 7 to 365." } },
  ),
  tool(
    "coin_info",
    "Fundamentals for one coin from CoinMarketCap: rank, market cap, fully diluted cap, volume, supply (circulating, total, max), dominance, listing date, tags and price change over 1h, 24h, 7d, 30d, 60d and 90d.",
    { market: marketParam },
  ),
  tool(
    "fear_greed_study",
    "Fear & Greed index history joined with a market's daily closes: for each zone (extreme fear 0-25, fear 26-45, neutral 46-55, greed 56-75, extreme greed 76-100) how many days, and the average return 1 and 7 days later, plus the latest reading. Use for any sentiment question.",
    {
      market: marketParam,
      days: { type: "integer", description: "How far back, 30 to 1500. Use 1500 for the most data." },
    },
  ),
  tool(
    "compare_markets",
    "Compare 2 to 6 markets over the same window: change, volatility (annualized), worst drawdown, best and worst candle, and how closely their returns move together (correlation).",
    {
      markets: {
        type: "array",
        items: { type: "string" },
        description: 'Market ids or symbols, e.g. ["c:BTC","c:ETH"].',
      },
      timeframe: frameParam,
      days: {
        type: "integer",
        description:
          "Window in days, 7 to 5000, ending today. Ignored when from is set. Capped by the history each timeframe has.",
      },
      from: dateParam("Start of the window"),
    },
  ),
  tool(
    "list_categories",
    "CoinMarketCap categories (sectors like AI, Layer 1, Memes, DeFi, RWA): market cap, 24h change in market cap, number of coins. Optional name filter.",
    { query: { type: "string", description: 'Filter by name, e.g. "ai", "meme". Empty for the 20 largest.' } },
  ),
  tool(
    "category_coins",
    "The largest coins in one category, with price and 24h and 7d change. Use the category name or id from list_categories.",
    { category: { type: "string", description: 'Category name or id, e.g. "Memes".' } },
  ),
  tool(
    "convert",
    "Convert an amount between coins and currencies (USD, EUR, GBP, JPY, IDR, SGD, AUD, CAD, INR, KRW, CHF, CNY) at current prices.",
    {
      amount: { type: "number", description: "The amount to convert." },
      from: { type: "string", description: 'Coin symbol or currency code, e.g. "BTC" or "IDR".' },
      to: { type: "string", description: 'Coin symbol or currency code, e.g. "USD" or "ETH".' },
    },
  ),
  tool(
    "run_backtest",
    "Backtest one rule-based strategy on a market and timeframe with the trader's fees. Returns the results, including holdPct (buy and hold over the same window) to compare against; the trader sees each tested strategy as a card with its equity curve. Test variants with separate calls. Without from/to it uses all available history (1d goes back to 2013 for BTC).",
    {
      market: marketParam,
      timeframe: frameParam,
      strategy: STRATEGY_SCHEMA,
      from: dateParam("First day to trade"),
      to: dateParam("Last day to trade"),
    },
  ),
  tool(
    "propose_bot",
    "Propose a paper-trading bot that runs a strategy you backtested in THIS message (use its ref, e.g. r1). The bot trades a practice portfolio with practice money, opening when the entry rules fire on a closed candle and closing on the exit rules, stop or target. The trader sees a card and starts it with a button.",
    {
      ref: { type: "string", description: 'The ref from run_backtest in this message, e.g. "r1".' },
      name: { type: "string", description: "2 to 5 plain words, e.g. BTC trend bot." },
      portfolio: {
        type: "string",
        description: 'Portfolio id from the list given in the context, or "main".',
      },
      amount: { type: "number", description: "Dollars of practice money per trade, 10 to 1000000. Default 1000." },
    },
  ),
];

const round = (n, d = 2) => (Number.isFinite(n) ? Number(n.toFixed(d)) : null);

const ASKS_TEST =
  /\b(test|backtest|strateg\w*|strat|try|uji|coba|tes|buy (the )?dips?|buy when|sell when|short when|long when|breakout|crossover|cross|rsi|macd|ema|sma|bollinger|moving average|does .+ work|would .+ work|improve|tweak|change the|stop ?loss|take ?profit)\b/i;
const ASKS_STATS =
  /\b(how often|percent|average|avg|drawdown|weekday|monday|tuesday|wednesday|thursday|friday|saturday|sunday|hour|month|year|best (day|hour|time)|volatil\w*|range|up days|down days|pattern|seasonal\w*)\b/i;
const ASKS_PRICE = /\b(price|harga|how much|worth|trading at|current|now)\b/i;

const ASKS_COMPARE =
  /\b(compare|comparison|vs\.?|versus|correlat\w*|bandingkan|dibanding|which (one|coin) (is|was|moved))\b/i;
const ASKS_SENTIMENT =
  /\b(fear|greed|sentiment|mood|panic|euphori\w*|market (cap|overview|today|now)|dominance|total market|whole market|altseason|alt season|global)\b/i;
const ASKS_SECTOR = /\b(categor\w*|sector|narrative|meme\w*|ai coins?|defi|layer ?[12]|gaming|rwa|depin|kategori)\b/i;
const ASKS_CONVERT =
  /\b(convert|conversion|in (usd|eur|idr|rupiah|sgd|jpy|gbp|aud|inr)|to (usd|eur|idr|rupiah|sgd|jpy|gbp|aud|inr)|rupiah|berapa .* (rp|idr))\b/i;
const ASKS_COIN =
  /\b(what is|what's|tell me about|fundamental\w*|supply|tokenomics|market cap of|fdv|fully diluted|max supply|listed|apa itu)\b/i;

const ASKS_HOLD = /\b(buy[ -]?(and|&|n)[ -]?hold|just hold\w*|holding|hodl)\b/i;
const TWO_MARKETS = /\b(vs\.?|versus|against|and|dan|with)\b.*\b[A-Z]{2,6}\b/;

const HAS_RULES =
  /\b(rsi|macd|ema|sma|moving average|average|breakout|cross\w*|when|dips?|trend|stop|take profit|vs\.?|versus|compare)\b/i;

export const ASKS_BOT = /\b(bot|bots|auto[- ]?trade|trade (it|this) for me|run (it|this) automatically|robot)\b/i;

export function planFor(message, previous = []) {
  if (ASKS_BOT.test(message))
    return "Suggested plan: BOT (type L). Call run_backtest for the exact strategy (the one on screen, or build one from the chart scan levels with the value source), then call propose_bot with its ref, the portfolio and the amount. Answer with the backtest bullets and one line on what the bot will do.";
  if (previous.length && ASKS_HOLD.test(message) && !TWO_MARKETS.test(message))
    return "Suggested plan: FOLLOW-UP on the strategy already on screen. Call run_backtest again with the same market, timeframe and strategy (keep its from/to) so the trader gets a fresh card whose chart draws the strategy and buy and hold as two lines. Then answer in the Step 5 format, leading with holding vs the strategy: return, per year, worst drop. Never say you can't make charts: the card is the chart. Do not switch to other markets.";
  if (ASKS_HOLD.test(message) && !HAS_RULES.test(message))
    return "Suggested plan: BUY AND HOLD (type B). The rules language can't express plain buying and holding, so never fake it with run_backtest (no tiny averages or huge stops). Call price_stats on 1d with group_by year for the market, then answer: the first and last date and price, total change, worst drop (maxDrawdownPct) and each year's change. Say it means buying on the first day and never selling.";
  if (ASKS_TEST.test(message) && !ASKS_SENTIMENT.test(message))
    return "Suggested plan: this asks to TEST an idea (type C or D). Write 1-3 strategies using the examples, check them against the checklist, call run_backtest for each, then answer in the Step 5 format.";
  if (
    ASKS_SENTIMENT.test(message) &&
    /\b(after|when|during|work|return|buy|sell|test|history|historically)\b/i.test(message)
  )
    return "Suggested plan: SENTIMENT RESEARCH (type G). Call fear_greed_study (days 1500) for the market, together with market_overview in the same round, then answer with the zone numbers.";
  if (ASKS_COMPARE.test(message))
    return "Suggested plan: COMPARE (type I). Call compare_markets once with all markets (1d unless they ask for intraday), then answer with the key differences.";
  if (ASKS_SENTIMENT.test(message))
    return "Suggested plan: MARKET OVERVIEW (type G). Call market_overview (days 30), plus coin_info for any coin they name, in the same round.";
  if (ASKS_SECTOR.test(message))
    return "Suggested plan: SECTORS (type H). Call list_categories (with a query if they name one), then category_coins for the category they care about.";
  if (ASKS_CONVERT.test(message))
    return "Suggested plan: CONVERT (type K). Call convert once and answer in one sentence.";
  if (ASKS_TEST.test(message))
    return "Suggested plan: this asks to TEST an idea (type C or D). Write 1-3 strategies using the examples, check them against the checklist, call run_backtest for each, then answer in the Step 5 format.";
  if (ASKS_STATS.test(message))
    return "Suggested plan: this asks for STATS (type B). Call price_stats with the right timeframe and group_by, then answer with the key numbers.";
  if (ASKS_PRICE.test(message))
    return "Suggested plan: this asks for a PRICE (type A). Call get_price once and answer in 1-2 sentences.";
  if (ASKS_COIN.test(message))
    return "Suggested plan: COIN RESEARCH (type J). Call coin_info and price_stats (1d, group_by none) for the coin in the same round, then summarise.";
  return "Suggested plan: decide the question type with Step 1. Use tools for any number you mention.";
}

const warmupOf = (strategy) =>
  Math.max(
    0,
    ...[...strategy.entry, ...strategy.exit].flatMap((r) =>
      [r.left, r.right].map((o) => (["macd", "macd_signal"].includes(o.source) ? 35 : o.source === "value" ? 0 : o.n)),
    ),
  );

export function tidyReply(reply) {
  return reply
    .split("\n")
    .filter((line) => !/^\s*\|?\s*:?-{3,}/.test(line))
    .map((line) =>
      line.replace(/^#{1,6}\s+/, "").replace(
        /^\s*\|(.+)\|\s*$/,
        (_, row) =>
          `- ${row
            .split("|")
            .map((c) => c.trim())
            .filter(Boolean)
            .join(", ")}`,
      ),
    )
    .join("\n")
    .replace(/\s*\u2014\s*/g, ", ")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}
const pct = (a, b) => (b ? (a / b - 1) * 100 : 0);
const iso = (t) => new Date(t).toISOString().slice(0, 16).replace("T", " ");

export function priceStats(bars, groupBy = "none") {
  if (!bars.length) throw new Oops("No history for that market");
  let peak = bars[0].c,
    maxDd = 0,
    hi = bars[0],
    lo = bars[0];
  for (const b of bars) {
    peak = Math.max(peak, b.c);
    maxDd = Math.max(maxDd, 1 - b.c / peak);
    if (b.h > hi.h) hi = b;
    if (b.l < lo.l) lo = b;
  }
  const summarize = (list) => {
    const up = list.filter((b) => b.c > b.o).length;
    return {
      candles: list.length,
      upPct: round((up / list.length) * 100, 1),
      avgMovePct: round(list.reduce((s, b) => s + pct(b.c, b.o), 0) / list.length, 3),
      avgRangePct: round(list.reduce((s, b) => s + pct(b.h, b.l), 0) / list.length, 3),
      changePct: round(pct(list.at(-1).c, list[0].o), 2),
    };
  };
  const out = {
    from: iso(bars[0].t),
    to: iso(bars.at(-1).t),
    firstOpen: bars[0].o,
    lastClose: bars.at(-1).c,
    ...summarize(bars),
    maxDrawdownPct: round(maxDd * 100, 1),
    highest: { price: hi.h, at: iso(hi.t) },
    lowest: { price: lo.l, at: iso(lo.t) },
  };
  if (groupBy !== "none") {
    const key = {
      year: (d) => String(d.getUTCFullYear()),
      month: (d) => d.toISOString().slice(0, 7),
      weekday: (d) => WEEKDAYS[d.getUTCDay()],
      hour: (d) => `${String(d.getUTCHours()).padStart(2, "0")}:00 UTC`,
    }[groupBy];
    const groups = new Map();
    for (const b of bars) {
      const k = key(new Date(b.t));
      if (!groups.has(k)) groups.set(k, []);
      groups.get(k).push(b);
    }
    out.groups = [...groups].slice(-120).map(([k, list]) => ({ group: k, ...summarize(list) }));
  }
  return out;
}

const ZONES = [
  ["extreme fear", 0, 25],
  ["fear", 26, 45],
  ["neutral", 46, 55],
  ["greed", 56, 75],
  ["extreme greed", 76, 100],
];
const zoneOf = (v) => ZONES.find(([, lo, hi]) => v >= lo && v <= hi)?.[0] ?? "neutral";
const mean = (xs) => (xs.length ? xs.reduce((s, x) => s + x, 0) / xs.length : null);

export function fearGreedStudy(fng, bars) {
  const DAY = 86_400_000;
  const close = new Map(bars.map((b) => [Math.floor(b.t / DAY) * DAY, b.c]));
  const zones = new Map(ZONES.map(([z]) => [z, { days: 0, next1: [], next7: [] }]));
  for (const f of fng) {
    const z = zones.get(zoneOf(f.value));
    z.days++;
    const c0 = close.get(f.t);
    const c1 = close.get(f.t + DAY);
    const c7 = close.get(f.t + 7 * DAY);
    if (c0 && c1) z.next1.push(pct(c1, c0));
    if (c0 && c7) z.next7.push(pct(c7, c0));
  }
  const last = fng.at(-1);
  return {
    from: fng[0] ? iso(fng[0].t).slice(0, 10) : null,
    to: last ? iso(last.t).slice(0, 10) : null,
    latest: last ? { value: last.value, zone: zoneOf(last.value), date: iso(last.t).slice(0, 10) } : null,
    avg7: round(mean(fng.slice(-7).map((f) => f.value)), 1),
    avg30: round(mean(fng.slice(-30).map((f) => f.value)), 1),
    zones: [...zones].map(([zone, z]) => ({
      zone,
      days: z.days,
      avgNext1dPct: round(mean(z.next1), 2),
      avgNext7dPct: round(mean(z.next7), 2),
      upAfter7dPct: z.next7.length ? round((z.next7.filter((x) => x > 0).length / z.next7.length) * 100, 1) : null,
      samples7d: z.next7.length,
    })),
  };
}

export function compareStats(series, periodsPerYear) {
  const common = series
    .map((s) => new Set(s.bars.map((b) => b.t)))
    .reduce((a, b) => new Set([...a].filter((t) => b.has(t))));
  const aligned = series.map((s) => ({ ...s, bars: s.bars.filter((b) => common.has(b.t)) }));
  if (!aligned[0]?.bars.length || aligned[0].bars.length < 3) throw new Oops("Not enough shared history to compare");
  const returns = aligned.map((s) => s.bars.slice(1).map((b, i) => b.c / s.bars[i].c - 1));
  const corr = (a, b) => {
    const ma = mean(a);
    const mb = mean(b);
    let num = 0,
      da = 0,
      db = 0;
    for (let i = 0; i < a.length; i++) {
      num += (a[i] - ma) * (b[i] - mb);
      da += (a[i] - ma) ** 2;
      db += (b[i] - mb) ** 2;
    }
    return da && db ? round(num / Math.sqrt(da * db), 2) : null;
  };
  return {
    from: iso(aligned[0].bars[0].t),
    to: iso(aligned[0].bars.at(-1).t),
    candles: aligned[0].bars.length,
    markets: aligned.map((s, i) => {
      const r = returns[i];
      const m = mean(r);
      const sd = Math.sqrt(mean(r.map((x) => (x - m) ** 2)));
      let peak = s.bars[0].c,
        dd = 0;
      for (const b of s.bars) {
        peak = Math.max(peak, b.c);
        dd = Math.max(dd, 1 - b.c / peak);
      }
      return {
        symbol: s.symbol,
        changePct: round(pct(s.bars.at(-1).c, s.bars[0].c), 2),
        volatilityPct: round(sd * Math.sqrt(periodsPerYear) * 100, 1),
        maxDrawdownPct: round(dd * 100, 1),
        bestCandlePct: round(Math.max(...r) * 100, 2),
        worstCandlePct: round(Math.min(...r) * 100, 2),
      };
    }),
    correlation: aligned.flatMap((a, i) =>
      aligned
        .slice(i + 1)
        .map((b, j) => ({ pair: `${a.symbol}/${b.symbol}`, value: corr(returns[i], returns[i + j + 1]) })),
    ),
  };
}

export async function runAgent({
  ai,
  lab,
  market,
  context,
  history,
  message,
  previous,
  fees,
  rate,
  onStep = () => {},
  onCost = () => {},
}) {
  const tested = [];
  const proposals = [];
  let needsMarket = false;
  const skipped = [];
  let calls = 0;
  let backtests = 0;
  let stepId = 0;
  const bars = new Map();

  async function resolve(id) {
    const raw = text(id, 40);
    if (!raw) throw new Oops("Give a market");
    if (raw.includes(":")) return raw;
    if (!market.search) return `c:${raw.toUpperCase()}`;
    const found = await market.search(raw);
    if (!found?.length) throw new Oops(`No market called ${raw}. Use find_market.`);
    return found[0].id;
  }
  async function loadBars(id, tf) {
    if (!FRAMES.includes(tf)) throw new Oops("Pick 15m, 1h, 4h or 1d");
    const key = `${id}|${tf}`;
    if (!bars.has(key)) bars.set(key, lab.history(id, tf));
    return bars.get(key);
  }

  const run = {
    async ask_for_market() {
      needsMarket = true;
      return { ok: true, note: "The trader will pick a market. Stop here." };
    },
    async find_market({ query }) {
      if (!market.search) throw new Oops("Market search isn't available");
      const found = await market.search(text(query, 40));
      return (found ?? []).slice(0, 8).map((f) => ({ id: f.id, symbol: f.symbol, name: f.name, kind: f.kind }));
    },
    async get_price({ market: m }) {
      if (!market.quote) throw new Oops("Live prices aren't available");
      const q = await market.quote(await resolve(m));
      return {
        symbol: q.asset.symbol,
        price: q.price,
        currency: q.currency,
        change24hPct: round(q.change, 2),
        marketOpen: q.open,
        at: iso(q.at),
      };
    },
    async price_stats({ market: m, timeframe, group_by }) {
      if (group_by === "hour" && !["15m", "1h"].includes(timeframe))
        throw new Oops("Hour of day needs 15m or 1h candles");
      const { asset, bars: list } = await loadBars(await resolve(m), timeframe);
      return { symbol: asset.symbol, timeframe, ...priceStats(list, group_by) };
    },
    async get_candles({ market: m, timeframe, count }) {
      const n = Math.max(5, Math.min(100, Math.round(Number(count) || 30)));
      const { asset, bars: list } = await loadBars(await resolve(m), timeframe);
      return {
        symbol: asset.symbol,
        timeframe,
        candles: list.slice(-n).map((b) => [iso(b.t), b.o, b.h, b.l, b.c, round(b.v, 2)]),
      };
    },
    async market_overview({ days }) {
      const d = Math.max(7, Math.min(365, Math.round(Number(days) || 30)));
      const [now, global, fng] = await Promise.all([
        market.overview ? market.overview() : null,
        market.globalHistory ? market.globalHistory(d) : [],
        market.fearGreed ? market.fearGreed(Math.max(d, 30)) : [],
      ]);
      const first = global[0];
      const last = global.at(-1);
      const values = fng.map((f) => f.value);
      return {
        totalMarketCap: now?.cap ?? last?.cap ?? null,
        capChange24hPct: round(now?.capChange, 2),
        volume24h: now?.volume ?? last?.volume ?? null,
        btcDominancePct: round(now?.btcDominance ?? last?.btcDominance, 2),
        ethDominancePct: round(last?.ethDominance, 2),
        ...(first &&
          last &&
          first !== last && {
            [`capChange${d}dPct`]: round(pct(last.cap, first.cap), 2),
            [`btcDominanceChange${d}dPts`]: round((last.btcDominance ?? 0) - (first.btcDominance ?? 0), 2),
            historyFrom: iso(first.t).slice(0, 10),
          }),
        fearGreed: fng.length
          ? {
              latest: values.at(-1),
              zone: zoneOf(values.at(-1)),
              avg7: round(mean(values.slice(-7)), 1),
              avg30: round(mean(values.slice(-30)), 1),
              min30: Math.min(...values.slice(-30)),
              max30: Math.max(...values.slice(-30)),
            }
          : (now?.mood ?? null),
        source: "CoinMarketCap",
      };
    },
    async coin_info({ market: m }) {
      if (!market.coinInfo) throw new Oops("Coin details aren't available");
      return market.coinInfo(await resolve(m));
    },
    async fear_greed_study({ market: m, days }) {
      if (!market.fearGreed) throw new Oops("Fear & Greed history isn't available");
      const d = Math.max(30, Math.min(1500, Math.round(Number(days) || 1500)));
      const [fng, { asset, bars: list }] = await Promise.all([market.fearGreed(d), loadBars(await resolve(m), "1d")]);
      if (!fng.length) throw new Oops("No Fear & Greed history saved yet. Try again in a minute.");
      return { symbol: asset.symbol, ...fearGreedStudy(fng, list) };
    },
    async compare_markets({ markets: list, timeframe, days, from }) {
      const ids = [...new Set((Array.isArray(list) ? list : []).slice(0, 6))];
      if (ids.length < 2)
        throw new Oops(
          "Give 2 to 6 markets. To compare one strategy with buying and holding, use the holdPct from run_backtest instead.",
        );
      const start = from ? Date.parse(`${String(from).slice(0, 10)}T00:00:00Z`) : NaN;
      const d = Math.max(7, Math.min(5000, Math.round(Number(days) || 365)));
      const since = Number.isFinite(start) ? start : Date.now() - d * 86_400_000;
      const loaded = await Promise.all(
        ids.map(async (raw) => {
          const { asset, bars: b } = await loadBars(await resolve(raw), timeframe);
          return { symbol: asset.symbol, bars: b.filter((x) => x.t >= since) };
        }),
      );
      const perYear = { "15m": 35_040, "1h": 8760, "4h": 2190, "1d": 365 }[timeframe];
      return { timeframe, ...compareStats(loaded, perYear) };
    },
    async list_categories({ query }) {
      if (!market.categories) throw new Oops("Categories aren't available");
      const q = text(query, 40).toLowerCase();
      const all = await market.categories();
      return (q ? all.filter((c) => c.name.toLowerCase().includes(q)) : all)
        .slice(0, 20)
        .map(({ id, name, coins, cap, capChangePct, avgChangePct }) => ({
          id,
          name,
          coins,
          cap: Math.round(cap),
          capChangePct,
          avgChangePct,
        }));
    },
    async category_coins({ category }) {
      if (!market.category) throw new Oops("Categories aren't available");
      const q = text(category, 60).toLowerCase();
      const all = await market.categories();
      const found =
        all.find((c) => c.id === q || c.name.toLowerCase() === q) ?? all.find((c) => c.name.toLowerCase().includes(q));
      if (!found) throw new Oops(`No category like "${q}". Use list_categories.`);
      const out = await market.category(found.id);
      return {
        category: out.name,
        coins: out.coins,
        cap: Math.round(out.cap),
        largest: out.list.slice(0, 15).map((c) => ({
          symbol: c.symbol,
          name: c.name,
          rank: c.rank,
          price: c.price,
          change24hPct: round(c.change24hPct, 2),
          change7dPct: round(c.change7dPct, 2),
        })),
      };
    },
    async convert({ amount, from, to }) {
      if (!market.convert) throw new Oops("Conversion isn't available");
      const out = await market.convert({ amount, from: text(from, 40), to: text(to, 40) });
      return { amount: out.amount, from: out.from.code, to: out.to.code, result: out.result, rate: out.rate };
    },
    async propose_bot({ ref, name, portfolio, amount }) {
      const test = tested.find((t) => t.ref === text(ref, 8));
      if (!test)
        throw new Oops("Unknown ref. Call run_backtest for this strategy in this message first, then use its ref.");
      const pfs = context.portfolios ?? [{ id: "main", name: "Main" }];
      const pf = pfs.find((p) => p.id === portfolio) ?? pfs.find((p) => p.id === "main") ?? pfs[0];
      const n = Number(amount);
      const dollars = Number.isFinite(n) && n >= 10 && n <= 1_000_000 ? Math.round(n * 100) / 100 : 1000;
      if (proposals.some((p) => p.ref === test.ref)) throw new Oops("You already proposed a bot for that ref.");
      proposals.push({
        ref: test.ref,
        name: text(name, 60) || `${test.strategy.name} bot`,
        asset: test.asset,
        symbol: test.symbol,
        tf: test.tf,
        strategy: test.strategy,
        portfolio: pf.id,
        portfolioName: pf.name,
        amount: dollars,
        verdict: test.result.verdict,
      });
      return {
        ok: true,
        note: 'Proposed. The trader starts it with the Start bot button on the card. Say it is "ready to start"; never say you set it up, started it or that it is running.',
        portfolio: pf.name,
        amount: dollars,
      };
    },
    async run_backtest({ market: m, timeframe, strategy: raw, from, to }) {
      const input = { ...raw, from: from || raw?.from, to: to || raw?.to };

      if (++backtests > AGENT_LIMITS.backtests)
        throw new Oops(`Backtest limit reached (${AGENT_LIMITS.backtests} per message). Summarize what you have.`);
      let strategy;
      try {
        strategy = parseStrategy(input);
      } catch (err) {
        if (err instanceof Oops) {
          skipped.push(`${text(input?.name, 60) || "A variant"}: ${err.message}`);
          throw new Oops(
            `${err.message}. Fix that field and call run_backtest again. Reminders: n is 0 for price, open, macd, macd_signal, volume and fear_greed; stopPct above 0; leverage a whole number from 1 to 20 with stopPct below 90 / leverage; riskPct 0.1 to 10.`,
          );
        }
        throw err;
      }
      const id = await resolve(m);
      const { asset, bars: loaded } = await loadBars(id, timeframe);
      const list = trimForSentiment(loaded, strategy);
      if (list.length < 50) {
        backtests--;
        throw new Oops("Not enough Fear & Greed history on this timeframe. Use 1d.");
      }
      const warm = warmupOf(strategy);
      if (warm * 2 > list.length) {
        backtests--;
        throw new Oops(
          `${timeframe} has only ${list.length} candles here, too few for a period of ${warm}. Use 1d, or periods under ${Math.floor(list.length / 3)}.`,
        );
      }
      const result = backtest(list, strategy, rate);
      const ref = `r${tested.length + 1}`;
      tested.push({ ref, asset: id, symbol: asset.symbol, tf: timeframe, strategy, result });
      const { curve: _c, trades: _t, from: f, to: t, splitAt, ...stats } = result;

      const date = (ms) => new Date(ms).toISOString().slice(0, 10);
      return {
        ref,
        symbol: asset.symbol,
        timeframe,
        name: strategy.name,
        from: date(f),
        to: date(t),
        recentFrom: date(splitAt),
        ...stats,
      };
    },
  };

  const label = (name, input) => {
    const raw = String(input?.market ?? "").replace(/^\w:/, "");
    const m = /^\d+$/.test(raw) ? "the chosen market" : raw;
    return (
      {
        ask_for_market: "Asking which market",
        find_market: `Searching markets for "${text(input?.query, 30)}"`,
        get_price: `Checking the ${m} price`,
        price_stats: `Studying ${m} ${input?.timeframe} history${input?.group_by && input.group_by !== "none" ? ` by ${input.group_by}` : ""}`,
        get_candles: `Reading recent ${m} ${input?.timeframe} candles`,
        run_backtest: `Testing "${text(input?.strategy?.name, 40) || "a strategy"}" on ${m} ${input?.timeframe}`,
        market_overview: "Reading the whole market and Fear & Greed",
        coin_info: `Looking up ${m} fundamentals`,
        fear_greed_study: `Studying ${m} after Fear & Greed readings`,
        compare_markets: `Comparing ${(Array.isArray(input?.markets) ? input.markets : [])
          .map((x) => String(x).replace(/^\w:/, ""))
          .slice(0, 6)
          .join(", ")}`,
        list_categories: input?.query
          ? `Finding "${text(input.query, 30)}" categories`
          : "Listing the largest categories",
        category_coins: `Reading the ${text(input?.category, 30)} category`,
        convert: `Converting ${text(String(input?.from ?? ""), 12)} to ${text(String(input?.to ?? ""), 12)}`,
        propose_bot: "Preparing the bot",
      }[name] ?? name
    );
  };

  async function execute(use) {
    const step = { id: ++stepId, label: label(use.name, use.input), status: "running" };
    onStep({ ...step });
    try {
      if (++calls > AGENT_LIMITS.toolCalls)
        throw new Oops("Tool limit reached for this message. Answer with what you have.");
      if (!Object.hasOwn(run, use.name)) throw new Oops("Unknown tool");
      const out = await run[use.name](use.input ?? {});
      onStep({ ...step, status: "done" });
      return { type: "tool_result", tool_use_id: use.id, content: JSON.stringify(out).slice(0, 12_000) };
    } catch (err) {
      onStep({ ...step, status: "error" });
      const msg = err instanceof Oops ? err.message : "That lookup failed. Try again or use another market.";
      if (!(err instanceof Oops)) console.error(`[agent] ${use.name}: ${err.message}`);
      return { type: "tool_result", tool_use_id: use.id, content: msg, is_error: true };
    }
  }

  const ask = [
    context.portfolios?.length
      ? `Practice portfolios for bots: ${context.portfolios.map((p) => `${p.name} (id ${p.id})`).join(", ")}.`
      : null,
    `Today: ${new Date().toISOString().slice(0, 10)} (UTC). ${context.asset ? `Market picked by the trader: ${context.symbol} (${context.asset}).` : "The trader hasn't picked a market. If the question needs one and names none, call ask_for_market instead of guessing."} You choose the timeframe. Fees ${fees}% per side.`,
    planFor(message, previous),
    previous.length
      ? `Strategies on screen from earlier (including the trader's own edits): ${JSON.stringify(previous)}`
      : null,
    `Message: ${message}`,
  ]
    .filter(Boolean)
    .join("\n\n");
  const messages = [];
  for (const turn of history) {
    const role = turn.role === "assistant" ? "assistant" : "user";
    if (!messages.length && role !== "user") continue;
    if (messages.at(-1)?.role === role) messages.at(-1).content += `\n\n${turn.text}`;
    else messages.push({ role, content: turn.text });
  }
  if (messages.at(-1)?.role === "user") messages.push({ role: "assistant", content: "(noted)" });
  messages.push({ role: "user", content: ask });

  const wantsTest = /TEST an idea|BOT \(type L\)/.test(planFor(message, previous));
  const wantsBot = ASKS_BOT.test(message);
  let botNudged = false;
  let nudged = false;
  const usage = { rounds: 0, inputTokens: 0, outputTokens: 0, cost: 0 };
  const finish = (reply) => {
    if (usage.cost)
      console.log(
        `[ai] ${usage.rounds} rounds, ${usage.inputTokens}+${usage.outputTokens} tokens, $${usage.cost.toFixed(4)}`,
      );
    if (needsMarket)
      return { reply: "Which market should I look at?", tested, skipped, usage, needsMarket: true, proposals: [] };
    return {
      reply: tidyReply(reply).slice(0, 4000) || "Done. The results are below.",
      tested,
      skipped,
      usage,
      proposals,
    };
  };

  for (let roundNo = 1; ; roundNo++) {
    const res = await ai.converse({ system: AGENT_PROMPT, tools: TOOLS, messages });
    usage.rounds++;
    usage.inputTokens += res.usage?.prompt_tokens ?? res.usage?.input_tokens ?? 0;
    usage.outputTokens += res.usage?.completion_tokens ?? res.usage?.output_tokens ?? 0;

    const cost =
      res.cost ??
      ((res.usage?.prompt_tokens ?? res.usage?.input_tokens ?? 0) * 5 +
        (res.usage?.completion_tokens ?? res.usage?.output_tokens ?? 0) * 25) /
        1e6;
    usage.cost += cost;
    onCost(cost);
    if (res.stop_reason === "refusal")
      throw new Oops("The AI couldn't help with that. Describe a trading idea to research or test.", 422);
    messages.push({ role: "assistant", content: res.content });
    const uses = res.content.filter((b) => b.type === "tool_use");
    const reply = res.content
      .flatMap((b) => (b.type === "text" ? [b.text] : []))
      .join("\n")
      .trim();
    if (res.stop_reason !== "tool_use" || !uses.length || roundNo > AGENT_LIMITS.rounds) {
      if (wantsBot && tested.length && !proposals.length && !botNudged && roundNo < AGENT_LIMITS.rounds) {
        botNudged = true;
        messages.push({
          role: "user",
          content:
            "The trader asked for a bot. Call propose_bot now with the ref of the strategy you tested, then answer.",
        });
        continue;
      }
      if (wantsTest && !tested.length && !nudged && roundNo < AGENT_LIMITS.rounds) {
        nudged = true;
        messages.push({
          role: "user",
          content:
            "You answered without running a backtest. This question asks to test an idea: write the strategy and call run_backtest now, then answer using the results. If it truly can't be expressed in the rules language, say why in one sentence instead.",
        });
        continue;
      }
      return finish(reply);
    }
    const results = await Promise.all(uses.map(execute));
    if (needsMarket) return finish("");
    if (roundNo === AGENT_LIMITS.rounds)
      results.push({ type: "text", text: "That was your last tool round for this message. Write your answer now." });
    messages.push({ role: "user", content: results });
  }
}
