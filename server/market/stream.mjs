import { DAY, MIN } from "../util.mjs";

const URL = "wss://pro-stream.coinmarketcap.com/v1";
const CHANNEL = "market@crypto_latest_price";
const CREDIT_PER_MESSAGE = 0.025;
const IDLE = 3 * MIN;
const REFUSED_AFTER = 5;
const PAUSE = 60 * MIN;
export const STREAM_PLAN_MESSAGE =
  "Live prices aren't included in the CoinMarketCap API plan this server uses right now. Prices refresh every few seconds instead.";
const DENIED = /plan|subscription|unauthori[sz]ed|forbidden|api key|401|403/i;

export function createStream({ key, db, max = 12, socket = (url, init) => new WebSocket(url, init), log = console }) {
  const ticks = new Map();
  const wanted = new Map();
  let held = new Set();
  const subscribed = new Set();
  let ws = null;
  let open = false;
  let retry = 0;
  let nextId = 1;
  let pingTimer = null;
  let pruneTimer = null;
  let stopped = true;
  let pendingCredits = 0;
  let fails = 0;
  let pausedUntil = 0;
  const stats = { messages: 0, credits: 0, connects: 0, since: null, lastMessage: null, error: null };

  function pause() {
    pausedUntil = Date.now() + PAUSE;
    fails = 0;
    stats.error = STREAM_PLAN_MESSAGE;
    log.error?.("[stream] CoinMarketCap refused the live stream. Paused for an hour.");
    const sock = ws;
    ws = null;
    open = false;
    subscribed.clear();
    if (sock) {
      sock.onclose = null;
      try {
        sock.close();
      } catch {}
    }
    setTimeout(() => {
      pausedUntil = 0;
      connect();
    }, PAUSE).unref?.();
  }

  const desired = () => {
    const now = Date.now();
    const ids = [...held];
    const recent = [...wanted.entries()]
      .filter(([id, t]) => now - t < IDLE && !held.has(id))
      .sort((a, b) => b[1] - a[1])
      .map(([id]) => id);
    return new Set([...ids, ...recent].slice(0, max));
  };

  const send = (method, ids) => {
    if (!open || !ids.length) return;
    ws.send(JSON.stringify({ id: nextId++, method, channel: CHANNEL, params: { crypto_ids: ids } }));
  };

  function sync() {
    if (!open) return;
    const want = desired();
    const add = [...want].filter((id) => !subscribed.has(id));
    const drop = [...subscribed].filter((id) => !want.has(id));
    send("unsubscribe", drop);
    for (const id of drop) subscribed.delete(id);
    send("subscribe", add);
    for (const id of add) subscribed.add(id);
  }

  function flushCredits() {
    if (!pendingCredits) return;
    const day = `credits:${Math.floor(Date.now() / DAY)}`;
    db.kvSet(day, (db.kvGet(day) ?? 0) + pendingCredits);
    pendingCredits = 0;
  }

  function onMessage(raw) {
    let msg;
    try {
      msg = JSON.parse(String(raw));
    } catch {
      return;
    }
    if (msg.type === "error") {
      stats.error = msg.msg ?? "Stream error";
      if (DENIED.test(String(msg.msg ?? ""))) return pause();
    }
    if (msg.type !== "data" || !msg.data?.cid) return;
    stats.messages++;
    stats.credits += CREDIT_PER_MESSAGE;
    pendingCredits += CREDIT_PER_MESSAGE;
    stats.lastMessage = Date.now();
    const d = msg.data;
    if (!(d.p > 0)) return;
    ticks.set(Number(d.cid), { price: d.p, at: msg.ts ?? Date.now(), change: d.p24h ?? null, volume: d.vu ?? null });
  }

  function connect() {
    if (stopped || !key || Date.now() < pausedUntil) return;
    let opened = false;
    try {
      ws = socket(URL, { headers: { "X-CMC_PRO_API_KEY": key } });
    } catch (err) {
      stats.error = err.message;
      return void schedule();
    }
    ws.onopen = () => {
      opened = true;
      open = true;
      retry = 0;
      fails = 0;
      stats.connects++;
      stats.since = Date.now();
      stats.error = null;
      subscribed.clear();
      sync();
    };
    ws.onmessage = (e) => onMessage(e.data);
    ws.onerror = (e) => {
      stats.error = e?.message ?? "Connection error";
    };
    ws.onclose = () => {
      open = false;
      subscribed.clear();
      ws = null;
      if (!opened && ++fails >= REFUSED_AFTER) return pause();
      schedule();
    };
  }

  function schedule() {
    if (stopped) return;
    const wait = Math.min(60_000, 1000 * 2 ** retry++);
    setTimeout(connect, wait).unref?.();
  }

  return {
    start() {
      if (!stopped || !key) return;
      stopped = false;
      connect();
      pingTimer = setInterval(() => {
        if (open) ws.send(JSON.stringify({ id: nextId++, method: "ping" }));
      }, 10_000);
      pruneTimer = setInterval(() => {
        sync();
        flushCredits();
      }, 15_000);
      pingTimer.unref?.();
      pruneTimer.unref?.();
    },
    stop() {
      stopped = true;
      clearInterval(pingTimer);
      clearInterval(pruneTimer);
      flushCredits();
      try {
        ws?.close();
      } catch (err) {
        log.error?.(`[stream] ${err.message}`);
      }
    },
    watch(id) {
      const n = Number(id);
      if (!Number.isFinite(n)) return;
      const fresh = !wanted.has(n);
      wanted.set(n, Date.now());
      if (fresh) sync();
    },
    hold(ids) {
      held = new Set([...ids].map(Number).filter(Number.isFinite));
      sync();
    },
    latest(id) {
      const t = ticks.get(Number(id));
      return t && Date.now() - t.at < 2 * MIN ? t : null;
    },
    status() {
      return {
        on: !stopped,
        connected: open,
        paused: Date.now() < pausedUntil,
        subscribed: [...subscribed],
        max,
        messages: stats.messages,
        credits: Number(stats.credits.toFixed(3)),
        connects: stats.connects,
        since: stats.since,
        lastMessage: stats.lastMessage,
        error: stats.error,
      };
    },
    _message: onMessage,
  };
}
