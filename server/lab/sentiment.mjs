const DAY = 86_400_000;
export const FRAME_MS = { "15m": 15 * 60_000, "1h": 3_600_000, "4h": 4 * 3_600_000, "1d": DAY };

const STALE = 3 * DAY;

export function withFearGreed(bars, readings, tf) {
  const ms = FRAME_MS[tf];
  if (!ms || !readings?.length) return bars;
  let j = -1;
  return bars.map((b) => {
    const close = b.t + ms;
    while (j + 1 < readings.length && readings[j + 1].t + DAY <= close) j++;
    const r = readings[j];
    const fg = r && close - (r.t + DAY) <= STALE ? r.value : NaN;
    return { ...b, fg };
  });
}

export const usesFearGreed = (strategy) =>
  [...strategy.entry, ...strategy.exit].some((r) => r.left.source === "fear_greed" || r.right.source === "fear_greed");

const warmup = (strategy) =>
  Math.max(
    0,
    ...[...strategy.entry, ...strategy.exit].flatMap((r) =>
      [r.left, r.right].map((o) => (["macd", "macd_signal"].includes(o.source) ? 35 : o.source === "value" ? 0 : o.n)),
    ),
  );

export function trimForSentiment(bars, strategy) {
  if (!usesFearGreed(strategy)) return bars;
  const first = bars.findIndex((b) => Number.isFinite(b.fg));
  if (first < 0) return [];
  return bars.slice(Math.max(0, first - warmup(strategy)));
}
