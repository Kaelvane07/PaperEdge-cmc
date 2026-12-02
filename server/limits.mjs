import { MIN, Oops } from "./util.mjs";

export function createLimiter(maxKeys = 50_000) {
  const windows = new Map();
  return function limit(key, max, ms = MIN) {
    const now = Date.now();
    const w = windows.get(key);
    if (w && w.until > now) {
      if (++w.n > max) throw new Oops(`Slow down. Try again in ${Math.ceil((w.until - now) / 1000)} seconds.`, 429);
      return;
    }
    windows.delete(key);
    if (windows.size >= maxKeys) {
      for (const [k, v] of windows) if (v.until <= now) windows.delete(k);

      if (windows.size >= maxKeys) windows.delete(windows.keys().next().value);
    }
    windows.set(key, { n: 1, until: now + ms });
  };
}

export function clientIp(req, trustProxy) {
  const forwarded = trustProxy
    ? String(req.headers["x-forwarded-for"] ?? "")
        .split(",")
        .at(-1)
        .trim()
    : "";
  const ip = (forwarded || req.socket.remoteAddress || "unknown").slice(0, 45);

  return ip.includes(":") && !ip.includes(".") ? ip.split(":").slice(0, 4).join(":") : ip;
}
