import { MIN, Oops, eachLimit, text } from "../util.mjs";
import { parseStrategy, describeOperand } from "./strategy.mjs";
import { entrySignal } from "./backtest.mjs";
import { withFearGreed } from "./sentiment.mjs";

export const WATCH_LIMITS = { watches: 10, assets: 10, alertsKept: 200 };
const FRAMES = { "15m": 15 * MIN, "1h": 60 * MIN, "4h": 240 * MIN, "1d": 1440 * MIN };
const RETRY = 5 * MIN;
const CATCH_UP = 3;

export function createWatcher({ db, market, notify = async () => {} }) {
  const tried = new Map();

  const bars = async (feed, tf) => {
    const [list, readings] = await Promise.all([
      market.recent ? market.recent(feed, tf) : market.deepHistory(feed, tf),
      market.fearGreed ? market.fearGreed(30).catch(() => []) : [],
    ]);
    return withFearGreed(list, readings, tf);
  };
  const feedOf = (asset) => market.feed(asset, asset.products.includes("spot") ? "spot" : "perp");

  function view(w) {
    const { id, created, name, strategy, tf, assets, active } = w;
    return { id, created, name, strategy, tf, assets, active };
  }

  async function parseAssets(list) {
    if (!Array.isArray(list) || list.length < 1 || list.length > WATCH_LIMITS.assets)
      throw new Oops(`Pick 1 to ${WATCH_LIMITS.assets} markets`);
    const ids = [...new Set(list.filter((x) => typeof x === "string"))];
    return Promise.all(
      ids.map(async (id) => {
        const a = await market.asset(id);
        return { id: a.id, symbol: a.symbol };
      }),
    );
  }

  async function checkWarm(strategy, tf, asset) {
    const recent = await bars(feedOf(await market.asset(asset.id)), tf);
    if (!entrySignal(recent, strategy).ready) {
      const longest = strategy.entry
        .flatMap((r) => [r.left, r.right])
        .filter((o) => o.n > 0 && o.source !== "value")
        .sort((a, b) => b.n - a.n)[0];
      throw new Oops(
        `Only ${recent.length} ${tf} candles are available live, too few for ${longest ? describeOperand(longest) : "these rules"}. Use a shorter period or a longer timeframe.`,
      );
    }
  }

  async function create(uid, input) {
    if (db.total("watch", uid) >= WATCH_LIMITS.watches)
      throw new Oops(`You can watch up to ${WATCH_LIMITS.watches} strategies. Delete one first.`, 429);
    const strategy = parseStrategy(input?.strategy);
    const tf = input?.tf;
    if (!Object.hasOwn(FRAMES, tf)) throw new Oops("Pick 15m, 1h, 4h or 1d");
    const assets = await parseAssets(input?.assets);
    await checkWarm(strategy, tf, assets[0]);
    const w = db.add("watch", uid, {
      name: text(input?.name, 60) || strategy.name,
      strategy,
      tf,
      assets,
      active: true,
      seen: {},
    });
    return view(w);
  }

  function own(uid, id) {
    const w = db.get("watch", id);
    if (!w || w.uid !== uid) throw new Oops("Strategy not found", 404);
    return w;
  }

  async function update(uid, id, input) {
    const w = own(uid, id);
    if (typeof input?.active === "boolean") w.active = input.active;
    if (input?.name !== undefined) w.name = text(input.name, 60) || w.name;
    if (input?.assets !== undefined) {
      w.assets = await parseAssets(input.assets);
      const keep = new Set(w.assets.map((a) => a.id));
      w.seen = Object.fromEntries(Object.entries(w.seen ?? {}).filter(([k]) => keep.has(k)));
    }
    db.save(w);
    return view(w);
  }

  function remove(uid, id) {
    own(uid, id);
    db.remove(id);
    return { ok: true };
  }

  const list = (uid) => db.mine("watch", uid).map(view);

  function alerts(uid) {
    return db
      .mine("alert", uid)
      .slice(0, 50)
      .map(({ uid: _u, ...a }) => a);
  }

  function readAll(uid) {
    db.tx(() => {
      for (const a of db.mine("alert", uid)) {
        if (a.read) continue;
        a.read = Date.now();
        db.save(a);
      }
    });
    return { ok: true };
  }

  const unread = (uid) =>
    db.q("SELECT COUNT(*) n FROM items WHERE type='alert' AND uid=? AND json_extract(data,'$.read') IS NULL").get(uid)
      .n;

  function raise(w, asset, bar, outbox) {
    const { side, stopPct, targetPct } = w.strategy;
    const d = side === "long" ? 1 : -1;
    const alert = db.add("alert", w.uid, {
      watch: w.id,
      name: w.name,
      asset: asset.id,
      symbol: asset.symbol,
      tf: w.tf,
      side,
      price: bar.c,
      stop: bar.c * (1 - (d * stopPct) / 100),
      target: targetPct ? bar.c * (1 + (d * targetPct) / 100) : null,
      bar: bar.t,
    });
    outbox.push([w.uid, alert]);

    const all = db.mine("alert", w.uid);
    for (const old of all.slice(WATCH_LIMITS.alertsKept)) db.remove(old.id);
  }

  async function check(now = Date.now()) {
    const watches = db.all("watch").filter((w) => w.active);
    const due = new Map();
    for (const w of watches) {
      const ms = FRAMES[w.tf];
      const expected = Math.floor(now / ms) * ms - ms;
      for (const a of w.assets) {
        if ((w.seen?.[a.id] ?? 0) >= expected) continue;
        const k = `${a.id}|${w.tf}`;
        if (now - (tried.get(k) ?? 0) < RETRY && !due.has(k)) continue;
        if (!due.has(k)) due.set(k, []);
        due.get(k).push(w.id);
      }
    }
    await eachLimit([...due], 4, async ([k, ids]) => {
      tried.set(k, now);
      const [assetId, tf] = k.split("|");
      let recent;
      try {
        recent = await bars(feedOf(await market.asset(assetId)), tf);
      } catch (err) {
        console.error("[watch]", assetId, tf, err.message);
        return;
      }
      if (recent.length < 2) return;
      const newest = recent.at(-1).t;
      const outbox = [];
      for (const id of ids) {
        db.tx(() => {
          const w = db.get("watch", id);
          if (!w?.active) return;
          const asset = w.assets.find((a) => a.id === assetId);
          if (!asset) return;
          const seen = w.seen?.[assetId];
          if (seen !== undefined && seen >= newest) return;
          if (seen !== undefined) {
            const signal = entrySignal(recent, w.strategy);
            const from = Math.max(1, recent.length - CATCH_UP);
            for (let i = from; i < recent.length; i++) {
              if (recent[i].t > seen && signal.at(i) && !signal.at(i - 1)) raise(w, asset, recent[i], outbox);
            }
          }
          w.seen = { ...w.seen, [assetId]: newest };
          db.save(w);
        });
      }
      for (const [uid, alert] of outbox) await notify(uid, alert);
    });
  }

  return { create, update, remove, list, alerts, readAll, unread, check };
}
