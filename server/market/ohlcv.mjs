import { DAY } from "../util.mjs";

const STEP = { hourly: DAY / 24, daily: DAY };
const V5_INTERVAL = { hourly: "1h", daily: "1d" };
const V5_WINDOW = 30 * DAY;

export function ohlcvPath(id, period, count, timeStart, now = Date.now()) {
  const n = Math.min(10_000, count);
  const from = timeStart || now - n * (STEP[period] ?? DAY);
  const start = timeStart ? `&time_start=${Math.floor(timeStart / 1000)}` : "";
  if (now - from <= V5_WINDOW)
    return `/v5/cryptocurrency/ohlcv/historical?id=${id}&interval=${V5_INTERVAL[period] ?? period}&count=${n}${start}`;
  return `/v2/cryptocurrency/ohlcv/historical?id=${id}&time_period=${period}&interval=${period}&count=${n}${start}`;
}

export function parseOhlcv(data, id) {
  if (Array.isArray(data))
    return data
      .filter((r) => Array.isArray(r) && Number.isFinite(r[3]) && r[3] > 0)
      .map((r) => ({ t: Date.parse(r[6]), o: r[0], h: r[1], l: r[2], c: r[3], v: r[4] ?? 0 }))
      .filter((b) => Number.isFinite(b.t));
  return (data?.quotes ?? data?.[id]?.quotes ?? [])
    .filter((q) => q.quote?.USD?.close)
    .map((q) => {
      const u = q.quote.USD;
      return { t: Date.parse(q.time_open), o: u.open, h: u.high, l: u.low, c: u.close, v: u.volume ?? 0 };
    });
}
