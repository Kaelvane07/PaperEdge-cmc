import test from "node:test";
import assert from "node:assert/strict";
import { openDb } from "../server/db.mjs";
import { createTelegram } from "../server/telegram.mjs";
import { createWatcher } from "../server/lab/watch.mjs";

function fakeTelegram() {
  const sent = [];
  const queue = [];
  let id = 0;
  const fetchImpl = async (url, init) => {
    const method = url.split("/").at(-1);
    const body = JSON.parse(init.body);
    let result;
    if (method === "getMe") result = { username: "pe_test_bot" };
    else if (method === "getUpdates") result = queue.splice(0);
    else if (method === "sendMessage") {
      if (body.chat_id === 666)
        return { json: async () => ({ ok: false, description: "Forbidden: bot was blocked by the user" }) };
      sent.push(body);
      result = { message_id: sent.length };
    }
    return { json: async () => ({ ok: true, result }) };
  };
  const say = (chat, text, first_name = "Dee") =>
    queue.push({ update_id: ++id, message: { chat: { id: chat, type: "private" }, from: { first_name }, text } });
  return { fetchImpl, sent, say };
}

function setup() {
  const db = openDb(":memory:");
  db.q("INSERT INTO users VALUES (?,?,?,?,?)").run("u1", "dee", "x", 100_000, Date.now());
  db.q("INSERT INTO users VALUES (?,?,?,?,?)").run("u2", "kai", "x", 100_000, Date.now());
  const t = fakeTelegram();
  const tg = createTelegram({ db, token: "123:abc", fetchImpl: t.fetchImpl });
  return { db, tg, ...t };
}

const codeOf = (url) => new URL(url).searchParams.get("start");

test("links a chat with a one-time code and sends alerts there", async () => {
  const { tg, sent, say } = setup();
  assert.deepEqual(tg.status("u1"), { enabled: true, linked: false, name: null, since: null });
  const { url } = await tg.link("u1");
  assert.match(url, /^https:\/\/t\.me\/pe_test_bot\?start=[A-Za-z0-9_-]{16}$/);
  say(42, `/start ${codeOf(url)}`);
  await tg.poll(0);
  assert.equal(tg.status("u1").linked, true);
  assert.equal(tg.status("u1").name, "Dee");
  assert.match(sent.at(-1).text, /^Linked/);

  say(43, `/start ${codeOf(url)}`);
  await tg.poll(0);
  assert.match(sent.at(-1).text, /expired/);
  assert.equal(sent.at(-1).chat_id, 43);

  await tg.send("u1", {
    symbol: "ETH",
    side: "long",
    name: "Trend",
    tf: "1d",
    price: 3012.5,
    stop: 2771.5,
    target: null,
  });
  assert.equal(sent.at(-1).chat_id, 42);
  assert.match(sent.at(-1).text, /ETH LONG entry: Trend\n1d close at \$3,012\.5\nStop \$2,771\.5/);
  assert.doesNotMatch(sent.at(-1).text, /Target/);

  await tg.send("u2", { symbol: "BTC", side: "short", name: "x", tf: "1h", price: 1, stop: 1, target: 1 });
  assert.equal(sent.at(-1).chat_id, 42, "people without a chat get nothing");
});

test("/stop, unlink and a blocked bot all forget the chat", async () => {
  const { tg, say } = setup();
  say(42, `/start ${codeOf((await tg.link("u1")).url)}`);
  await tg.poll(0);
  say(42, "/stop");
  await tg.poll(0);
  assert.equal(tg.status("u1").linked, false);

  say(42, `/start ${codeOf((await tg.link("u1")).url)}`);
  await tg.poll(0);
  tg.unlink("u1");
  assert.equal(tg.status("u1").linked, false);

  say(666, `/start ${codeOf((await tg.link("u1")).url)}`);
  await tg.poll(0).catch(() => {});
  assert.equal(tg.status("u1").linked, true);
  await tg.send("u1", { symbol: "BTC", side: "long", name: "x", tf: "1h", price: 1, stop: 1, target: null });
  assert.equal(tg.status("u1").linked, false);
});

test("expired codes and group chats are refused; no token means switched off", async () => {
  const { tg, say, sent, db } = setup();
  const code = codeOf((await tg.link("u1")).url);
  db.kvSet(`tg:code:${code}`, { uid: "u1", at: Date.now() - 16 * 60 * 1000 });
  say(42, `/start ${code}`);
  await tg.poll(0);
  assert.equal(tg.status("u1").linked, false);
  assert.match(sent.at(-1).text, /expired/);

  const off = createTelegram({ db, token: "" });
  assert.equal(off.enabled, false);
  assert.throws(() => off.link("u1"), /aren't set up/);
});

test("the watcher hands new alerts to Telegram after saving them", async () => {
  const db = openDb(":memory:");
  const H = 60 * 60 * 1000;
  const T0 = Date.UTC(2026, 10, 1);
  let closes = [90, 95, 99];
  const market = {
    asset: async (id) => ({ id, symbol: id.slice(2), products: ["spot"] }),
    feed: (a) => ({ src: "cmc", sym: a.symbol }),
    recent: async () => closes.map((c, i) => ({ t: T0 + i * H, o: c, h: c, l: c, c, v: 1 })),
  };
  const got = [];
  const watcher = createWatcher({
    db,
    market,
    notify: async (uid, a) => got.push([uid, a.symbol, db.get("alert", a.id)?.price]),
  });
  const strategy = {
    name: "Breakout",
    side: "long",
    entry: [{ left: { source: "price", n: 0 }, op: "above", right: { source: "value", n: 100 } }],
    exit: [],
    stopPct: 2,
    targetPct: 0,
    maxBars: 0,
    riskPct: 1,
    leverage: 1,
  };
  await watcher.create("u1", { strategy, tf: "1h", assets: ["c:BTC"] });
  await watcher.check(T0 + 3 * H + 1000);
  closes = [90, 95, 99, 105];
  await watcher.check(T0 + 4 * H + 1000);
  assert.deepEqual(got, [["u1", "BTC", 105]]);
});
