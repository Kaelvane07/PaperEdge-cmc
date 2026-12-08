export class Oops extends Error {
  constructor(message, status = 400) {
    super(message);
    this.status = status;
  }
}
export const MIN = 60_000;
export const DAY = 86_400_000;
export const NO_VALUE = "n/a";

export const nextMinute = (t = Date.now()) => Math.ceil(t / MIN) * MIN;

export function positive(value, label) {
  const n = Number(value);
  if (!Number.isFinite(n) || n <= 0 || n > 1e15) throw new Oops(`Enter a valid ${label}`);
  return n;
}
export const optional = (value, label) =>
  value === undefined || value === null || value === "" ? null : positive(value, label);

const UNSAFE = /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F\u202A-\u202E\u2066-\u2069]/g;
export const text = (value, max) => (typeof value === "string" ? value.replace(UNSAFE, "").trim().slice(0, max) : "");

export function makeCache(max = 1000) {
  const map = new Map();
  return async function cached(key, ttl, load, { stale = true } = {}) {
    const hit = map.get(key);
    if (hit?.at && Date.now() - hit.at < ttl) return hit.value;
    if (hit?.pending) return hit.pending;
    const entry = hit ?? {};
    entry.pending = load()
      .then((value) => {
        entry.value = value;
        entry.at = Date.now();
        return value;
      })
      .catch((err) => {
        if (stale && entry.at) return entry.value;
        throw err;
      })
      .finally(() => {
        entry.pending = undefined;
      });
    if (!hit) {
      if (map.size >= max) map.delete(map.keys().next().value);
      map.set(key, entry);
    }
    return entry.pending;
  };
}

export async function eachLimit(list, size, work) {
  const queue = [...list];
  await Promise.all(
    Array.from({ length: Math.min(size, queue.length) }, async () => {
      while (queue.length) await work(queue.shift());
    }),
  );
}
