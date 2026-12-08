# PaperEdge

[![Check](https://github.com/Kaelvane07/PaperEdge-cmc/actions/workflows/check.yml/badge.svg)](https://github.com/Kaelvane07/PaperEdge-cmc/actions/workflows/check.yml)

**Prove you have an edge on real CoinMarketCap data before you risk real money.**

![The guided tour: Edge Check's verdict, then the spotlight moves to the second demo trader](docs/images/tour.gif)

PaperEdge is a practice trading app and trading journal built on the CoinMarketCap API. You paper trade crypto, perps,
options and tokenized stocks on live CMC prices, journal what you do, and then **Edge Check** tells you whether your
results beat 2,000 random traders on the same coins, or whether you were just lucky.

Built for **Build with CMC, Round 2** (DoraHacks, November 2026). **Track: Markets & Trading Tools.**

| | |
|---|---|
| Live demo | https://paperedge.pages.dev |
| Demo video | https://www.youtube.com/watch?v=lrVkY9BDi0o |
| X post | https://x.com/Kaelvane07/status/2130202279911547310 |
| DoraHacks | https://dorahacks.io/build/53666 |

The live demo is an interactive copy of the app recorded from real CoinMarketCap API responses just before
submission, so it keeps working after the hackathon's CMC API access ends on 9 December. Everything is clickable:
trades, bots, chart scans and backtests run in your browser on the recorded prices. To run it on live CMC data, see
[Run it locally](#run-it-locally).

Practice money only. PaperEdge is not a broker and gives no financial advice.

| | |
|---|---|
| ![Edge Check: the Chaser's 48 trades against 2,000 random traders](docs/images/edge-check.png) | ![ETH perp ticket with live price, real funding, open interest and 24h liquidations](docs/images/perp-ticket.png) |
| **Edge Check**: your trades against 2,000 random traders on CMC history | **Live perp**: real funding, open interest and liquidations from CMC |
| ![Chart Scanner report: falling wedge with two possible outcomes, drawn on real BTC candles](docs/images/chart-scanner.png) | ![CMC data page: every call with credits, speed and errors](docs/images/cmc-data.png) |
| **Chart Scanner**: pattern, levels and outcomes on real candles | **CMC data**: every call the server made, with credits and responses |
| ![AI backtester: a 50-day trend strategy tested on 13 years of CMC daily candles against buy and hold](docs/images/ai-backtester.png) | ![A running BTC trend bot with its rules and action log](docs/images/bot.png) |
| **AI backtester**: plain-words idea, tested on CMC history against holding | **Bots**: the tested rules, trading practice money on live CMC candles |

## The problem

Most new traders can't tell skill from luck. A good month feels like an edge, a bad one feels like bad luck, and
nobody checks. Trading apps make it easy to trade more, not to find out whether you should. PaperEdge is built the
other way around: practise for free on real prices, then get an honest answer from the data.

## Try it in two minutes

Open the demo link and start the tour. It's hands-on: a small guide panel walks you through the app one click at a
time (open ETH, switch to Perp, press Long, place the trade, close it, find it in your portfolio history, add a
holding, turn a backtest into a bot, scan a chart). Do each step yourself, or just press Next and it does the click
for you. The twelve stops:

1. **Check a trader's edge**: 48 trades by the "Chaser" demo trader run through Edge Check on real CMC prices.
2. **Compare a second trader**: the "Steady" trader on the same coins gets a different verdict.
3. **Read the trading journal**: every demo trade with entry, exit and profit.
4. **Find what wins and what loses**: Analytics by discipline, strategy, time and coin.
5. **Make a practice trade**: open ETH, switch to Perp (real funding, open interest and liquidations from CMC), go
   long, then close it.
6. **Open your portfolio**: find the closed trade in your history, next to the demo's open positions.
7. **Track your real holdings**: the second kind of portfolio; add a buy and its price fills in from CMC.
8. **Ask the AI backtester**: recorded answers turn a question into a tested strategy, then into a bot you start.
9. **Let a bot trade a strategy**: your bots, their rules and a log of every action.
10. **Scan a real chart**: pick a market and a range; see its pattern, levels and possible outcomes on real candles.
11. **Watch a strategy, get alerts**: two watched strategies and the signals they raised on real CMC prices.
12. **See every CMC call**: each request with credits, speed and the real response.

Everything is clickable in the demo too: trades fill at the recorded CMC price, and holdings, bots and watches are
saved in your browser ("Reset demo" starts over).

On a local server the demo account is one click: no sign-up, no email, no password.

## What was built for this hackathon

| Feature | What it does | CMC data | Code |
|---|---|---|---|
| **Edge Check** | Tests your closed trades against 2,000 simulated random traders who trade the same coins, direction and holding time. Gives a verdict, a luck probability, and findings: which Fear & Greed mood you lose in, whether you chase moves, whether trades right after a loss do worse, and whether your longs beat holding BTC | OHLCV history, Fear & Greed history, listings | `server/edge.mjs`, `src/pages/EdgeCheck.tsx` |
| **Real perp costs** | Paper perps pay or earn the real open-interest-weighted funding rate across CEX perpetual markets every 8 hours, instead of a made-up fixed rate (a flat 0.01%, labelled simulated, is used only when CMC has no rate for that coin). The ticket shows open interest, the largest venues and 24h long/short liquidations | v5 derivatives market pairs, v5 liquidations | `server/market/derivs.mjs`, `src/components/practice/CmcInsights.tsx` |
| **Live prices** | A server-side WebSocket subscribes to coins with open positions or orders and the market on screen (max 12), so stops, targets and liquidations react within seconds | `market@crypto_latest_price` | `server/market/stream.mjs` |
| **Tokenized stock issuers** | For each tokenized stock: the underlying asset, every issuer's token, its price gap to the average tokenized price, and total tokenized market cap | v5 Real World Assets quotes | `server/market/derivs.mjs` |
| **Market liquidations** | Total 24h liquidations and the long/short split on the Markets strip | v5 liquidations | `server/market/cmcmarket.mjs` |
| **v5 candles** | Charts, backtests and the archive use `/v5/cryptocurrency/ohlcv/historical` where the plan allows it | v5 OHLCV | `server/market/ohlcv.mjs` |
| **CMC data page** | Every CMC call with endpoint, credits, latency, status and a response sample, plus stream status | all | `server/market/cmc.mjs`, `src/pages/CmcData.tsx` |
| **Demo mode** | A hands-on guided tour, one-click throwaway accounts that start with open positions, holdings, a bot, watched strategies and example alerts, and two demo traders built from real CMC candles | OHLCV | `server/demo.mjs`, `src/pages/StartHere.tsx`, `src/components/Guide.tsx` |
| **Holdings** | A second kind of portfolio next to practice trading: enter each real buy with its date and price (PaperEdge fills in that day's CMC close), record sells, and see value, unrealized and realized profit and allocation at live prices | OHLCV history, quotes | `server/holdings.mjs`, `src/components/practice/HoldingsTracker.tsx` |
| **Chart Scanner** | Pick any market, a candle size and a range. PaperEdge reads the real CMC candles: the trend (a regression), support and resistance (clustered swing highs and lows, with how many times price turned there), fitted trendlines, the pattern (16 shapes such as ascending triangle, bull flag or double top) and two or three possible outcomes with trigger, target and the price that proves them wrong. A short report shows the current shape and outcomes X and Y as simple drawings, then everything is drawn on a real candle chart, with a plain risk warning | OHLCV | `server/lab/chartScan.mjs`, `src/components/lab/ChartScanner.tsx`, `src/components/lab/ScanChart.tsx` |
| **AI backtester** | Ask in plain words, like "buy BTC when the 50-day trend turns up". The AI only writes the rules; a fixed engine tests them on years of CMC daily candles (or hourly and 4h ones): a signal on a closed candle fills at the next candle's open, with fees and slippage. Every result is compared with just holding the coin (return, worst drop, return per year), and flagged when it has fewer than 30 trades or stopped working recently. Rules can also use Fear & Greed | OHLCV history, Fear & Greed history | `server/lab/backtest.mjs`, `server/lab/agent.mjs`, `src/components/lab/AskAi.tsx` |
| **Bots** | Ask the AI to run a strategy (or a chart scan) as a bot. Before proposing it, PaperEdge backtests the exact rules on CMC candle history and shows how they did against holding; you press Start. The bot then paper-trades a practice portfolio on live CMC candles, the same data it was tested on: it opens when the entry rules fire on a closed candle, with the stop and target set, and closes on the exit rules | OHLCV history, live quotes | `server/lab/bots.mjs`, `src/components/practice/Bots.tsx` |
| **Sample site and no-key mode** | A static copy of the app with real CMC responses recorded by `npm run sample`, for a public link that needs no server. It stays interactive: trades, holdings, bots, watches, chart scans and custom backtests run in the browser on the recorded prices. A local server with no CMC key uses the same recordings, and any request CMC's plan refuses falls back to them, with a banner saying so | all | `scripts/sample.mjs`, `src/lib/sample.ts`, `src/lib/sampleLocal.ts` |

The rest of the app (paper trading engine, journal, analytics, alerts, share links) was built around
these features: the project layout below shows where each part lives.

## How the Chart Scanner reads a chart

The scanner doesn't guess from a picture. It reads the candles CoinMarketCap returned, so every line sits on a real
price:

- **Trend**: a regression on log prices; direction needs a big enough move, a good fit and the same direction as the
  overall move from first to last candle, so a choppy chart reads as sideways.
- **Support and resistance**: swing highs and lows are grouped when they sit within about 60% of an average candle's
  range of each other. A level's strength is how many times price turned there. Support is always below the price, resistance
  above.
- **Pattern**: lines fitted through the last swing highs and lows decide the shape: flat top and rising lows is an
  ascending triangle, both lines rising and converging is a rising wedge, and so on. Double tops and bottoms and flags
  are checked first.
- **Outcomes**: targets are the next real levels, the trigger is a candle close beyond the nearest level, and each
  outcome names the price that would prove it wrong. The pattern decides which outcome is more likely.
- **Risk**: the average candle range sets the risk level and how far a stop under support really is.

`tests/features.test.mjs` builds charts with known shapes (an ascending triangle, a downtrend, a range) and checks
the scanner finds them, keeps levels on the right side of the price and uses real levels as targets.

## How Edge Check works

For every closed trade with CMC data:

1. Its return is the price move in the trade's direction, before leverage and fees.
2. Every other possible entry on the same coin, with the same direction and holding time, is a "random trade". Trades
   held for less than a day use daily candles scaled by the square root of the holding time.
3. 2,000 random traders each take one random trade for every trade you made. The **luck probability** is the share of
   them whose average return was at least yours.
4. Below 5%: real edge. 5 to 20%: promising. Higher, and at or below the random average: no edge yet.
5. Each entry is matched to the CMC Fear & Greed reading that day and the coin's move over the 3 days before.

The verdict is deterministic for the same trades, needs at least 8 trades, and is covered by tests
(`tests/edge.test.mjs`), including a check that perfect-hindsight trades are flagged as an edge and their mirror image
is not.

## CoinMarketCap endpoints used

All calls run on the server. The key is read from `.env` and never sent to the browser.

| Endpoint | Used for |
|---|---|
| `GET /v1/cryptocurrency/listings/latest` | Top 500 coins (200 on the free plan) and live quotes: markets list, prices, paper fills, Holdings value, bot entries |
| `GET /v2/cryptocurrency/quotes/latest` | Tokenized stocks and gold tokens, by CMC id |
| `GET /v5/cryptocurrency/ohlcv/historical` | Candles for the last 30 days: charts, alerts, bots, backtests, the Chart Scanner, archive updates |
| `GET /v2/cryptocurrency/ohlcv/historical` | Longer daily history (a year and more): Edge Check, demo traders, backtests, the close on a Holdings buy date, archive backfill |
| `GET /v3/cryptocurrency/quotes/historical` | Short-interval charts, option settlement |
| `GET /v5/cryptocurrency/derivatives/market-pairs/list/latest` | Funding rate and open interest for paper perps |
| `GET /v5/derivatives/liquidations/cryptocurrency/list/latest` | 24h long/short liquidations per coin |
| `GET /v5/derivatives/liquidations/quotes/latest` | Market-wide liquidations |
| `GET /v5/real-world-assets/quotes/latest` | Underlying asset, issuers and price gaps for tokenized stocks |
| `GET /v3/fear-and-greed/latest` | Market mood strip |
| `GET /v3/fear-and-greed/historical` | Edge Check mood at entry, AI research, Fear & Greed backtest rules |
| `GET /v1/global-metrics/quotes/latest` | Total market cap, volume, BTC dominance |
| `GET /v1/global-metrics/quotes/historical` | Market history for the AI research assistant |
| `GET /v1/cryptocurrency/categories`, `/v1/cryptocurrency/category` | Sectors and their coins |
| `GET /v2/tools/price-conversion` | Convert tool, 12 currencies |
| `GET /v1/key/info` | Reads the plan's monthly credits to set daily budgets |
| `wss://pro-stream.coinmarketcap.com/v1`, channel `market@crypto_latest_price` | Live prices |

## Proof of real API calls

- **In the app**: the **CMC data** page lists every request the server made, live, with credits and response samples.
- **In the repo**: [`docs/cmc-api-proof.json`](docs/cmc-api-proof.json) holds real responses from every endpoint above
  and four WebSocket messages, captured on 5 December 2026. Regenerate it with `npm run proof`.
- **In code**: every REST call goes through one function, `cmc()` in [`server/market/cmc.mjs`](server/market/cmc.mjs),
  which enforces the daily credit budget, caches responses in SQLite and records the call log.

Excerpt from the proof file (perp funding for Bitcoin, trimmed):

```json
{
  "request": "GET https://pro-api.coinmarketcap.com/v5/cryptocurrency/derivatives/market-pairs/list/latest?crypto_id=1&category=perpetual&center_type=cex&sort=cmc_rank_advanced&limit=3",
  "http": 200,
  "credits": 1,
  "data": {
    "crypto_name": "Bitcoin",
    "num_market_pairs": 151,
    "market_pairs": [
      {
        "market_pair_symbol": "BTC/USDT",
        "category": "perpetual",
        "exchange": { "exchange_name": "Binance" },
        "exchange_reported_quotes": [
          { "price": 42789.1, "open_interest": 4927540424.93, "funding_rate": 0.00005691 }
        ]
      }
    ]
  }
}
```

## What the API made possible

- **One data source for everything.** Coins, tokenized stocks, gold, funding, liquidations, sentiment and history all
  come from CMC, so a paper position never switches price source between opening and closing.
- **Real costs on fake money.** The v5 derivatives data turns a simulated funding fee into the actual market rate.
- **Sentiment as evidence.** Years of Fear & Greed history let Edge Check show traders the mood they lose money in.
- **Tokenized stocks with context.** The RWA endpoints show that "NVIDIA" is really seven tokens from different
  issuers at slightly different prices.
- **A real portfolio tracker in one call.** Holdings fill in the CMC close for any past buy date from OHLCV history, so
  a beginner only types what they bought and when.
- **Bots that trade on the same data they were tested on.** A bot runs the exact rules the AI backtested on CMC
  history, on live CMC candles, so the test and the trading never disagree about prices.
- **A chart reader that can't misread a price.** The Chart Scanner works on CMC's candles directly, so every level,
  target and stop it draws is a real price, not a guess from a picture.

## Where the API fell short

- **v5 OHLCV only reaches back about 30 days on the Startup plan.** Asking for 60 daily candles returns 403 ("plan
  doesn't support this endpoint"), while the deprecated v2 endpoint still returns a year or more. PaperEdge uses v5 for
  windows inside 30 days and v2 for longer ones (`server/market/ohlcv.mjs`). The archive keeps what it fetched, so a
  coin's history only has to be paid for once.
- **v5 OHLCV is not a drop-in replacement.** It rejects `time_period`, returns positional arrays instead of objects,
  and uses different interval names. On the plus side its 4h and weekly candles are real ones; v2's `4h` returned one
  hourly candle per step, which the app had to rebuild from hourly data.
- **No funding history.** The derivatives endpoints only give the latest rate, so a position that was open while the
  server was down is charged the current rate for the missed periods.
- **No order book.** CMC prices are averages across exchanges, so market orders fill 0.1% worse than the CMC price to
  stand in for the spread.
- **CMC AI endpoints aren't in the Startup plan.** `/v5/cmc-ai/coins/latest` returns 403, so the AI research assistant
  uses its own model on top of CMC data instead.
- **WebSocket cost.** At 0.025 credits per message, streaming 500 coins would use a month's credits in days, so the
  server streams at most 12 coins: the ones with open positions or orders, and the market someone is looking at.
- **Quotes have no 24h high and low.** They are computed from the last 24 hourly candles.
- **Browser calls are blocked.** Good for key safety, but it means every feature needs a server.
- **The keyless public API covers only 4 of the 11 REST endpoint families PaperEdge uses**, so it can't stand in when
  a paid key isn't available.
- **Hackathon access ends with the submission window.** The free Startup tier drops to Basic when submissions close.
  CMC's docs list the WebSocket from Startup up, and the v5 derivatives, RWA and longer OHLCV data may not be on Basic
  either. That's why the public demo is a
  static sample recorded from real CMC responses before the deadline, and why the app shows a clear plan message
  (or the recorded sample) when CMC refuses a request.

## Run it locally

You need **Node 22.13 or newer** (`node -v` to check) and a CoinMarketCap API key from
https://pro.coinmarketcap.com.

**1. Install**

```bash
npm install
```

**2. Add your keys**

```bash
cp .env.example .env
```

Open `.env` and set `CMC_API_KEY`. A paid plan (the hackathon's free Startup upgrade works) turns on real candles,
the archive and the live stream. Optional: `OPENAI_API_KEY` turns on live questions in the AI backtester. Without it
the Backtest tab shows the recorded sample answers. The Chart Scanner doesn't use AI, so it always works.

**3. Start**

```bash
npm run dev
```

Open http://localhost:5180. You land on the tour. When a step needs an account, the guide offers "Start the demo",
and the demo account starts in one click. Everything is saved in `data/paperedge.db`, so stopping and starting keeps your demo data.

| Command | What it does |
|---|---|
| `npm run dev` | App, API, paper engine, archive and stream on http://localhost:5180 |
| `npm test` | Unit tests: money math, backtester, AI loop and bot proposals, archive, Edge Check, chart reader, bots, holdings, derivatives, stream, sample data, security. No network |
| `npm run check` | Format check, typecheck, tests and production build. GitHub Actions runs it on every push |
| `npm run proof` | Calls every CMC endpoint once and saves the responses to `docs/cmc-api-proof.json` |
| `npm run sample` | Records the sample: boots the server in memory, starts a demo account and saves every response the tour needs to `public/sample/`. Add `-- --ai` to also record the AI backtester answers (a few cents of AI credit) |
| `npm run build:sample` | Builds the static sample site into `dist-sample/` |
| `npm run preview:sample` | Serves `dist-sample/` on http://localhost:5190 to check it before publishing |

**If something goes wrong**

- *No `.env` at all*: the app still runs. A banner says there's no CoinMarketCap key, and every page uses the real CMC
  data recorded in `public/sample/`, fully clickable. Add `CMC_API_KEY` and restart for live data.
- *"This data isn't included in the CoinMarketCap API plan"*: your key's plan doesn't cover that endpoint. Pages
  with a recorded sample show it instead, with a banner.
- *Port 5180 in use*: another copy is running. Stop it, or run `npx vite --port 5181`.

## Demo mode

Running locally (`npm run dev`), PaperEdge is in demo mode:

- The home screen is the guided tour, and "Start the demo" makes a throwaway account in one click, with $100,000 of
  practice money, open positions, holdings, a running bot, watched strategies and example alerts. No sign-up, email
  or password.
- Sign-up, login and the Settings, Import and social pages are hidden.
- The legal links show one short Demo notice: practice money only, not financial advice, where the data comes from
  and what is stored.
- On the static sample site there are no accounts: everyone gets the recorded demo account, saved in their own
  browser, and "Reset demo" starts over.

Every setting, with a comment, is in [`.env.example`](.env.example).

## Publish the sample on Cloudflare Pages

The public link is a static copy of the app. It has no server and no database, and it never calls CoinMarketCap
from the browser: every screen shows real CMC data recorded on the day you run `npm run sample`. It is still fully
interactive: trades fill at the recorded prices, holdings, bots and watches work, chart scans and custom backtests run
in the browser, and it's all saved in the visitor's browser. Only live AI questions need the live app.

```bash
npm run sample -- --ai
```

```bash
npm run build:sample
```

```bash
npx wrangler pages deploy dist-sample --project-name paperedge --branch main
```

The first time, log in with `npx wrangler login` and create the project once:

```bash
npx wrangler pages project create paperedge --production-branch main --force
```

`--force` keeps the project on classic Cloudflare Pages: newer Wrangler versions otherwise hand Pages commands to
Workers, which needs a different setup. The site is then live at https://paperedge.pages.dev. To refresh the data,
run `npm run sample -- --ai`, `npm run build:sample` and the deploy command again. You can also upload the
`dist-sample` folder by hand in the Cloudflare dashboard (Workers & Pages, Create, Pages, Upload assets).

## Security

- The CMC key lives only in `.env` on the server. `.env`, `data/` and `backups/` are in `.gitignore`.
- All API traffic is same-origin with HttpOnly, SameSite=Strict session cookies. Cross-site writes are blocked by
  Origin and Sec-Fetch-Site checks, and there are rate limits per IP and per user and a 16 KB request limit.
- Every CMC call is budgeted per day, so a bug or abuse can't burn the monthly credits.

## Project layout

```text
server/
  edge.mjs              Edge Check: random-trader simulation, sentiment, chasing, revenge trades
  demo.mjs              demo accounts, the two demo traders, seeded positions, holdings, a bot, watches and alerts
  holdings.mjs          real holdings: buys, sells, valuation and allocation
  sampleKey.mjs         file names for recorded sample responses
  market/
    cmc.mjs             CMC client: credit budget, SQLite cache, call log
    cmcmarket.mjs       markets on CMC: prices, candles, perps, RWA, sectors, conversion
    derivs.mjs          funding, open interest, liquidations, RWA issuers
    stream.mjs          WebSocket price stream
    ohlcv.mjs           v5 and v2 candle requests
    archive.mjs         saved candles, Fear & Greed and market totals
  paper/                practice trading engine and ledger
  lab/                  backtester, AI research agent, chart reader (chartScan.mjs) and bots (bots.mjs)
  routes/               HTTP routes
src/
  pages/StartHere.tsx   home screen and demo tour
  components/Guide.tsx  the hands-on tour guide
  components/lab/ChartScanner.tsx, ScanChart.tsx   chart scanner and its real-candle chart
  pages/EdgeCheck.tsx   Edge Check
  lib/sample.ts         sample mode and the recorded-data backup
  lib/sampleLocal.ts    the demo's in-browser backend: trades, holdings, bots, watches, backtests
  lib/tour.ts, lib/guides.ts   the demo tour and its step-by-step guide
  pages/CmcData.tsx     CMC call log
  pages/practice/       markets, trading, portfolio, backtest, alerts
  components/practice/CmcInsights.tsx   perp and RWA cards
tests/                  node --test, no network
scripts/cmc-proof.mjs   captures real API responses
scripts/sample.mjs      records the sample site data
public/sample/          recorded CMC responses and AI answers for the sample site
docs/cmc-api-proof.json real responses from every CMC endpoint the app uses
docs/images/            README screenshots and the tour GIF
```

## Licence

MIT. See [LICENSE](LICENSE).
