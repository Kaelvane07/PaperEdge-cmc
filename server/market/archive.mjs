import { DAY, MIN } from "../util.mjs";
import { ohlcvPath, parseOhlcv } from "./ohlcv.mjs";

const HOUR = 60 * MIN;
const PERIODS = { hourly: HOUR, daily: DAY };

const FIRST = { hourly: 720, daily: 5000 };
const WRITE_THROUGH_RANK = 100;
const STABLE = /^(USDT|USDC|FDUSD|DAI|TUSD|USDP|USDE|USD1|PYUSD|USDS|RLUSD|BUSD)$/;

export function createArchive({ db, cmc, top, coins = 10, hourlyDays = 730 }) {
  const insert = db.q("INSERT OR REPLACE INTO candles VALUES (?,?,?,?,?,?,?,?)");
  const lastOf = db.q("SELECT MAX(t) t FROM candles WHERE sym=? AND tf=?");
  const putSeries = db.q("INSERT OR REPLACE INTO series VALUES (?,?,?)");
  const lastSeries = db.q("SELECT MAX(t) t FROM series WHERE name=?");
  let running = null;

  function save(sym, tf, bars, now = Date.now()) {
    const ms = PERIODS[tf];
    const closed = bars.filter((b) => b.t + ms <= now && [b.o, b.h, b.l, b.c].every(Number.isFinite));
    if (!closed.length) return 0;
    db.tx(() => {
      for (const b of closed) insert.run(String(sym), tf, b.t, b.o, b.h, b.l, b.c, b.v ?? 0);
    });
    return closed.length;
  }

  const bars = (sym, tf, since = 0) =>
    db
      .q("SELECT t, o, h, l, c, v FROM candles WHERE sym=? AND tf=? AND t>=? ORDER BY t")
      .all(String(sym), tf, since)
      .map((r) => ({ ...r }));

  const newest = (sym, tf) => lastOf.get(String(sym), tf).t ?? null;

  async function tracked() {
    const rows = await top();
    return rows
      .filter((c) => !STABLE.test(c.symbol.toUpperCase()))
      .sort((a, b) => a.cmc_rank - b.cmc_rank)
      .slice(0, coins);
  }

  const keeps = (coin) => coin.cmc_rank <= WRITE_THROUGH_RANK && !STABLE.test(coin.symbol.toUpperCase());

  async function fetchNew(coin, tf, now) {
    const ms = PERIODS[tf];
    const last = newest(coin.id, tf);
    const missing = last ? Math.floor((now - last) / ms) - 1 : FIRST[tf];
    if (missing < 1) return 0;

    const count = Math.min(FIRST[tf], missing + 1);
    const from = last && missing < FIRST[tf] ? last + ms : 0;
    const data = await cmc(ohlcvPath(coin.id, tf, count, from), MIN, Math.ceil(count / 100), { save: false });
    return save(coin.id, tf, parseOhlcv(data, coin.id), now);
  }

  async function syncFearGreed(now) {
    const last = lastSeries.get("fng").t;
    if (last && now - last < DAY + HOUR) return 0;
    let saved = 0;

    for (let start = 1; start <= (last ? 1 : 1001); start += 500) {
      const data = await cmc(`/v3/fear-and-greed/historical?start=${start}&limit=${last ? 10 : 500}`, HOUR, 1, {
        save: false,
        optionalData: true,
      });
      if (!Array.isArray(data) || !data.length) break;
      db.tx(() => {
        for (const d of data) {
          const t = Math.floor((Number(d.timestamp) * 1000) / DAY) * DAY;
          if (!Number.isFinite(t) || !Number.isFinite(Number(d.value))) continue;
          putSeries.run("fng", t, JSON.stringify({ value: Number(d.value), label: d.value_classification }));
          saved++;
        }
      });
      if (data.length < 500) break;
    }
    return saved;
  }

  async function syncGlobal(now) {
    const last = lastSeries.get("global").t;
    if (last && now - last < DAY + HOUR) return 0;
    const day = Math.floor(now / DAY) * DAY;
    const keep = (t, g) => {
      const usd = g?.quote?.USD;
      if (!usd?.total_market_cap) return false;
      putSeries.run(
        "global",
        t,
        JSON.stringify({
          cap: usd.total_market_cap,
          volume: usd.total_volume_24h ?? null,
          btcDominance: g.btc_dominance ?? null,
          ethDominance: g.eth_dominance ?? null,
        }),
      );
      return true;
    };
    let saved = 0;

    const hist = await cmc(`/v1/global-metrics/quotes/historical?interval=daily&count=${last ? 5 : 365}`, HOUR, 1, {
      save: false,
      optionalData: true,
    }).catch(() => null);
    if (hist?.quotes?.length)
      db.tx(() => {
        for (const g of hist.quotes) if (keep(Math.floor(Date.parse(g.timestamp) / DAY) * DAY, g)) saved++;
      });
    if (!saved) {
      const latest = await cmc("/v1/global-metrics/quotes/latest", 60 * MIN, 1, { optionalData: true });
      if (keep(day, latest)) saved++;
    }
    return saved;
  }

  function prune(now = Date.now()) {
    return Number(db.q("DELETE FROM candles WHERE tf='hourly' AND t < ?").run(now - hourlyDays * DAY).changes);
  }

  function sync(now = Date.now()) {
    running ??= (async () => {
      const out = { candles: 0, fng: 0, global: 0, errors: 0 };
      try {
        for (const coin of await tracked())
          for (const tf of ["hourly", "daily"])
            try {
              out.candles += await fetchNew(coin, tf, now);
            } catch (err) {
              out.errors++;
              console.error(`[archive] ${coin.symbol} ${tf}: ${err.message}`);
            }
        out.fng = await syncFearGreed(now).catch(() => (out.errors++, 0));
        out.global = await syncGlobal(now).catch(() => (out.errors++, 0));
        prune(now);
      } catch (err) {
        out.errors++;
        console.error(`[archive] ${err.message}`);
      }
      return out;
    })().finally(() => (running = null));
    return running;
  }

  const seriesOf = (name, days) =>
    db
      .q("SELECT t, data FROM series WHERE name=? AND t>=? ORDER BY t")
      .all(name, days ? Date.now() - days * DAY : 0)
      .map((r) => ({ t: r.t, ...JSON.parse(r.data) }));

  return {
    sync,
    save,
    bars,
    newest,
    keeps,
    prune,
    fearGreed: (days) => seriesOf("fng", days),
    global: (days) => seriesOf("global", days),

    stats: () => ({
      coins: db.q("SELECT COUNT(DISTINCT sym) n FROM candles").get().n,
      candles: db.q("SELECT COUNT(*) n FROM candles").get().n,
      fng: db.q("SELECT COUNT(*) n FROM series WHERE name='fng'").get().n,
      global: db.q("SELECT COUNT(*) n FROM series WHERE name='global'").get().n,
    }),
  };
}
