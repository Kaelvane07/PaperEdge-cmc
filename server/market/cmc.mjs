import { DAY, MIN, Oops } from "../util.mjs";
import { PlanError, getJson } from "./http.mjs";

const CMC = "https://pro-api.coinmarketcap.com";

const FREE_MONTHLY = 15_000;
const OPTIONAL_SHARE = 0.45;

const SAMPLE_CHARS = 1600;
const LOG_SIZE = 120;
const PLAN_RETRY = 60 * MIN;

function sampleOf(data) {
  try {
    const text = JSON.stringify(
      data,
      (k, v) => (Array.isArray(v) && v.length > 3 ? [...v.slice(0, 3), `+${v.length - 3} more`] : v),
      2,
    );
    return text.length > SAMPLE_CHARS ? `${text.slice(0, SAMPLE_CHARS)}\n...` : text;
  } catch {
    return "";
  }
}

export function createCmc({ db, key, cached }) {
  if (!key)
    console.log(
      "[markets] No CMC_API_KEY in .env: the app shows the recorded sample. Add a key and restart for live data.",
    );
  const failed = new Map();
  const refused = new Map();
  const endpointOf = (path) => path.split("?")[0];
  const isRefused = (endpoint) => Date.now() - (refused.get(endpoint) ?? -Infinity) < PLAN_RETRY;
  const blocked = (prefix) => [...refused.keys()].some((e) => e.startsWith(prefix) && isRefused(e));
  const log = [];
  function record(entry) {
    log.unshift(entry);
    if (log.length > LOG_SIZE) log.pop();
    const endpoint = entry.path.split("?")[0];
    const totals = db.kvGet("cmclog:endpoints") ?? {};
    const t = (totals[endpoint] ??= { calls: 0, credits: 0, errors: 0, ms: 0, last: 0 });
    t.calls++;
    t.credits += entry.credits ?? 0;
    t.errors += entry.ok ? 0 : 1;
    t.ms += entry.ms;
    t.last = entry.at;
    db.kvSet("cmclog:endpoints", totals);
  }
  const budget = () =>
    cached("cmc:budget", 6 * 60 * MIN, async () => {
      let monthly = FREE_MONTHLY;
      try {
        if (key)
          monthly = (await getJson(`${CMC}/v1/key/info`, { "X-CMC_PRO_API_KEY": key }, "error")).data.plan
            .credit_limit_monthly;
      } catch {}
      const daily = Math.floor(monthly / 31);
      return { daily, optional: Math.floor(daily * OPTIONAL_SHARE), monthly };
    });

  async function cmc(path, ttl, cost, { optionalData = false, save = true } = {}) {
    const store = `cmc:${path}`;
    const load = async () => {
      if (!key) throw new Oops("Add CMC_API_KEY to .env and restart", 503);
      const saved = db.kvGet(store);
      if (saved && Date.now() - saved.at < ttl) return saved.data;
      const day = `credits:${Math.floor(Date.now() / DAY)}`;
      const used = db.kvGet(day) ?? 0;
      const { daily, optional } = await budget();
      try {
        if (isRefused(endpointOf(path))) throw new PlanError();
        if (Date.now() - (failed.get(path) ?? 0) < 5 * MIN) {
          if (optionalData) return saved?.data ?? null;
          throw new Oops("CoinMarketCap data is unavailable. Try again in a few minutes.", 503);
        }
        if (used + cost > daily) throw new Oops("Today's CoinMarketCap credit budget is used up", 503);
        if (!optionalData) {
          const extra = db.kvGet(`extra:${day}`) ?? 0;
          if (extra + cost > optional) throw new Oops("This chart is unavailable until tomorrow", 503);
          db.kvSet(`extra:${day}`, extra + cost);
        }
        db.kvSet(day, used + cost);
        const started = Date.now();
        let body;
        try {
          body = await getJson(CMC + path, { "X-CMC_PRO_API_KEY": key }, "error");
        } catch (err) {
          record({ at: started, path, ms: Date.now() - started, ok: false, credits: 0, error: err.message });
          throw err;
        }
        record({
          at: started,
          path,
          ms: Date.now() - started,
          ok: true,
          credits: Number(body?.status?.credit_count ?? cost),
          sample: sampleOf(body?.data),
        });

        if (save) db.kvSet(store, { at: Date.now(), data: body.data });
        return body.data;
      } catch (err) {
        if (err.plan) {
          if (!isRefused(endpointOf(path))) refused.set(endpointOf(path), Date.now());
          if (optionalData) return null;
          throw err;
        }
        failed.set(path, Date.now());
        console.error(`[markets] CMC ${path.split("?")[0]}: ${err.message}`);
        if (optionalData) return saved?.data ?? null;
        throw err;
      }
    };
    return cached(store, Math.min(ttl, 60_000), load);
  }

  const listings = async () =>
    (await cmc("/v1/cryptocurrency/listings/latest?limit=1000", 30 * MIN, 5, { optionalData: true })) ?? [];

  const calls = () => ({
    recent: log.map(({ sample: _s, ...e }) => e),
    endpoints: db.kvGet("cmclog:endpoints") ?? {},
    refused: [...refused.keys()].filter(isRefused),
  });
  const sample = (at) => log.find((e) => e.at === Number(at))?.sample ?? null;

  return { cmc, listings, budget, calls, sample, blocked };
}
