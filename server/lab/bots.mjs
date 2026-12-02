import { MIN, Oops, eachLimit, text } from "../util.mjs";
import { parseStrategy, describeOperand } from "./strategy.mjs";
import { entrySignal, exitSignal } from "./backtest.mjs";
import { withFearGreed } from "./sentiment.mjs";

const BOT_LIMITS = { bots: 5, log: 30, minAmount: 10, maxAmount: 1_000_000 };
const FRAMES = { "15m": 15 * MIN, "1h": 60 * MIN, "4h": 240 * MIN, "1d": 1440 * MIN };
const RETRY = 5 * MIN;

export function productFor(asset, strategy) {
  const wantsPerp = strategy.side === "short" || strategy.leverage > 1;
  if (wantsPerp) {
    if (!asset.products.includes("perp"))
      throw new Oops(
        `${asset.symbol} has no perp market, so a bot can't ${strategy.side === "short" ? "short it" : "use leverage"}`,
      );
    return "perp";
  }
  if (asset.products.includes("spot")) return "spot";
  if (asset.products.includes("perp")) return "perp";
  throw new Oops(`${asset.symbol} can't be traded by a bot`);
}

export function levelsFor(strategy, price) {
  const d = strategy.side === "long" ? 1 : -1;
  return {
    sl: price * (1 - (d * strategy.stopPct) / 100),
    tp: strategy.targetPct ? price * (1 + (d * strategy.targetPct) / 100) : null,
  };
}

export function decide(bot, bars, openBars) {
  if (bars.length < 2) return { action: "wait" };
  const i = bars.length - 1;
  if (!bot.position) {
    const entry = entrySignal(bars, bot.strategy);
    if (!entry.ready) return { action: "wait", reason: "Not enough candles yet" };
    return entry.at(i) && !entry.at(i - 1) ? { action: "open" } : { action: "wait" };
  }
  if (bot.strategy.maxBars && openBars >= bot.strategy.maxBars) return { action: "close", reason: "time limit" };
  if (exitSignal(bars, bot.strategy).at(i)) return { action: "close", reason: "exit rule" };
  return { action: "hold" };
}

export function createBots({ db, market, paper }) {
  const tried = new Map();
  const feedOf = (asset, product) => market.feed(asset, product);
  const bars = async (asset, product, tf) => {
    const feed = feedOf(asset, product);
    const [list, readings] = await Promise.all([
      market.recent ? market.recent(feed, tf) : market.deepHistory(feed, tf),
      market.fearGreed ? market.fearGreed(30).catch(() => []) : [],
    ]);
    return withFearGreed(list, readings, tf);
  };

  function note(bot, entry) {
    bot.log = [{ at: Date.now(), ...entry }, ...(bot.log ?? [])].slice(0, BOT_LIMITS.log);
  }

  function view(bot) {
    const { uid: _uid, ...rest } = bot;
    const pos = bot.position ? db.get("pos", bot.position.id) : null;
    return {
      ...rest,
      position: pos
        ? {
            id: pos.id,
            side: pos.side,
            entry: pos.entry,
            qty: pos.qty,
            sl: pos.sl,
            tp: pos.tp,
            opened: pos.opened,
            cost: pos.cost,
          }
        : null,
    };
  }

  function own(uid, id) {
    const bot = db.get("bot", id);
    if (!bot || bot.uid !== uid) throw new Oops("Bot not found", 404);
    return bot;
  }

  async function create(uid, input) {
    if (db.total("bot", uid) >= BOT_LIMITS.bots)
      throw new Oops(`You can run ${BOT_LIMITS.bots} bots. Delete one first.`, 429);
    const strategy = parseStrategy(input?.strategy);
    const tf = input?.tf;
    if (!Object.hasOwn(FRAMES, tf)) throw new Oops("Pick 15m, 1h, 4h or 1d");
    const asset = await market.asset(input?.asset);
    const product = productFor(asset, strategy);
    const pf = typeof input?.portfolio === "string" && input.portfolio ? input.portfolio : "main";
    paper.accounts.resolve(uid, pf);
    const amount = Number(input?.amount);
    if (!Number.isFinite(amount) || amount < BOT_LIMITS.minAmount || amount > BOT_LIMITS.maxAmount)
      throw new Oops(`Amount per trade must be $${BOT_LIMITS.minAmount} to $${BOT_LIMITS.maxAmount.toLocaleString()}`);
    const recent = await bars(asset, product, tf);
    if (!entrySignal(recent, strategy).ready) {
      const longest = strategy.entry
        .flatMap((r) => [r.left, r.right])
        .filter((o) => o.n > 0 && o.source !== "value")
        .sort((a, b) => b.n - a.n)[0];
      throw new Oops(
        `Only ${recent.length} ${tf} candles are available live, too few for ${longest ? describeOperand(longest) : "these rules"}. Use a shorter period or a longer timeframe.`,
      );
    }
    const wanted = text(input?.name, 56) || `${strategy.name} bot`;
    const taken = new Set(db.mine("bot", uid).map((b) => b.name));
    let name = wanted;
    for (let n = 2; taken.has(name); n++) name = `${wanted} ${n}`;
    const bot = {
      name,
      source: input?.source === "scan" ? "scan" : "backtest",
      strategy,
      tf,
      asset: { id: asset.id, symbol: asset.symbol },
      product,
      portfolio: pf,
      amount,
      active: true,
      seen: recent.at(-1)?.t ?? null,
      position: null,
      stats: { trades: 0, wins: 0, pnl: 0 },
      log: [],
    };
    note(bot, { kind: "start", text: `Started. Watching ${asset.symbol} ${tf} candles for the entry rules.` });
    return view(db.add("bot", uid, bot));
  }

  function list(uid) {
    return db.mine("bot", uid).map(view);
  }

  function update(uid, id, input) {
    const bot = own(uid, id);
    if (typeof input?.active === "boolean" && input.active !== bot.active) {
      bot.active = input.active;
      note(bot, { kind: input.active ? "resume" : "pause", text: input.active ? "Resumed" : "Paused" });
    }
    if (input?.amount !== undefined) {
      const amount = Number(input.amount);
      if (!Number.isFinite(amount) || amount < BOT_LIMITS.minAmount || amount > BOT_LIMITS.maxAmount)
        throw new Oops(
          `Amount per trade must be $${BOT_LIMITS.minAmount} to $${BOT_LIMITS.maxAmount.toLocaleString()}`,
        );
      bot.amount = amount;
    }
    if (input?.name !== undefined) bot.name = text(input.name, 60) || bot.name;
    db.save(bot);
    return view(bot);
  }

  function remove(uid, id) {
    own(uid, id);
    db.remove(id);
    return { ok: true };
  }

  function settle(bot) {
    if (!bot.position || db.get("pos", bot.position.id)) return false;
    const acct = paper.accounts.resolve(bot.uid, bot.portfolio);
    const closed = db.mine("trade", acct).filter((t) => t.asset === bot.asset.id && t.opened === bot.position.opened);
    const pnl = closed.reduce((s, t) => s + (t.pnl ?? 0), 0);
    const last = closed[0];
    bot.stats = {
      trades: bot.stats.trades + 1,
      wins: bot.stats.wins + (pnl > 0 ? 1 : 0),
      pnl: bot.stats.pnl + pnl,
    };
    const why = { target: "take profit", stop: "stop loss", liquidated: "liquidation" }[last?.reason];
    note(bot, {
      kind: "close",
      text: `Closed ${bot.asset.symbol}${why ? ` by ${why}` : ""}`,
      price: last?.exit ?? null,
      pnl,
    });
    bot.position = null;
    return true;
  }

  async function step(bot, recent) {
    const acct = paper.accounts.resolve(bot.uid, bot.portfolio);
    const changed = settle(bot);
    const newest = recent.at(-1);
    if (!newest || (bot.seen !== null && newest.t <= bot.seen)) return changed;
    const openBars = bot.position ? recent.filter((b) => b.t >= bot.position.bar).length : 0;
    const plan = decide(bot, recent, openBars);
    bot.seen = newest.t;
    if (plan.action === "open") {
      try {
        const q = await market.price(feedOf(await market.asset(bot.asset.id), bot.product));
        const { sl, tp } = levelsFor(bot.strategy, q.price);
        const out = await paper.place(acct, {
          asset: bot.asset.id,
          kind: bot.product,
          side: bot.strategy.side,
          type: "market",
          amount: bot.amount,
          ...(bot.product === "perp" && { leverage: bot.strategy.leverage, mode: "isolated" }),
          strategy: bot.name,
          note: `Opened by the ${bot.name} bot`,
          sl,
          tp,
        });
        const pos = out.position;
        bot.position = { id: pos.id, opened: pos.opened, bar: newest.t };
        note(bot, {
          kind: "open",
          text: `Opened ${bot.strategy.side} ${bot.asset.symbol} with $${bot.amount.toLocaleString()}`,
          price: pos.entry,
        });
      } catch (err) {
        note(bot, { kind: "skip", text: `Signal skipped: ${err.message}` });
      }
    } else if (plan.action === "close") {
      try {
        await paper.close(acct, bot.position.id, 1);
        settle(bot);
        if (bot.log[0]?.kind === "close") bot.log[0].text += ` (${plan.reason})`;
      } catch (err) {
        note(bot, { kind: "skip", text: `Couldn't close: ${err.message}` });
      }
    }
    return true;
  }

  async function check(now = Date.now()) {
    const bots = db.all("bot").filter((b) => b.active);
    for (const bot of bots) if (settle(bot)) db.save(bot);
    const due = new Map();
    for (const bot of bots) {
      const ms = FRAMES[bot.tf];
      const expected = Math.floor(now / ms) * ms - ms;
      if (bot.seen !== null && bot.seen >= expected) continue;
      const k = `${bot.asset.id}|${bot.product}|${bot.tf}`;
      if (now - (tried.get(k) ?? 0) < RETRY && !due.has(k)) continue;
      if (!due.has(k)) due.set(k, []);
      due.get(k).push(bot.id);
    }
    await eachLimit([...due], 3, async ([k, ids]) => {
      tried.set(k, now);
      const [assetId, product, tf] = k.split("|");
      let recent;
      try {
        recent = await bars(await market.asset(assetId), product, tf);
      } catch (err) {
        console.error("[bots]", assetId, tf, err.message);
        return;
      }
      for (const id of ids) {
        const bot = db.get("bot", id);
        if (!bot?.active) continue;
        if (await step(bot, recent)) db.save(bot);
      }
    });
  }

  return { create, list, update, remove, check, step };
}
