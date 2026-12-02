import test from "node:test";
import assert from "node:assert/strict";
import { createServer, request } from "node:http";
import { openDb } from "../server/db.mjs";
import { createApp } from "../server/app.mjs";
import { createAccounts, MAX_PORTFOLIOS } from "../server/paper/accounts.mjs";
import { LEGAL_VERSION } from "../server/config.mjs";
import { START_CASH } from "../server/practice.mjs";

function setup() {
  const db = openDb(":memory:");
  const user = (handle) => {
    const id = `id-${handle}`;
    db.q("INSERT INTO users VALUES (?,?,?,?,?)").run(id, handle, "x", START_CASH, Date.now());
    return id;
  };
  return { db, user, accounts: createAccounts({ db }) };
}

test("each portfolio has its own cash, and the main one is the original account", () => {
  const { db, user, accounts } = setup();
  const alice = user("alice");
  const { id } = accounts.create(alice, { name: "  Swing  " });
  assert.equal(accounts.resolve(alice, "main"), alice);
  assert.equal(accounts.resolve(alice, undefined), alice);
  assert.equal(accounts.resolve(alice, id), id);
  db.addCash(id, -2500);
  assert.equal(db.cash(id), START_CASH - 2500);
  assert.equal(db.cash(alice), START_CASH, "spending in one portfolio leaves the others alone");
  db.setCash(id, START_CASH);
  assert.equal(db.cash(id), START_CASH);
  assert.deepEqual(
    accounts.list(alice).map((p) => [p.id === "main" ? "main" : "extra", p.name]),
    [
      ["main", "Main"],
      ["extra", "Swing"],
    ],
  );
  accounts.rename(alice, "main", { name: "Long term" });
  assert.equal(accounts.list(alice)[0].name, "Long term");
  assert.throws(() => accounts.create(alice, { name: "   " }), /Give the portfolio a name/);
});

test("nobody can use, rename, read or delete someone else's portfolio", () => {
  const { db, user, accounts } = setup();
  const alice = user("alice");
  const bob = user("bob");
  const { id } = accounts.create(alice, { name: "Mine" });
  db.add("trade", id, { symbol: "BTC", pnl: 5, cost: 100, created: 1 });
  assert.throws(() => accounts.resolve(bob, id), /Portfolio not found/);
  assert.throws(() => accounts.resolve(bob, alice), /Portfolio not found/, "a user id isn't a portfolio id");
  assert.throws(() => accounts.resolve(bob, { id }), /Portfolio not found/);
  assert.throws(() => accounts.rename(bob, id, { name: "x" }), /not found/);
  assert.throws(() => accounts.remove(bob, id), /not found/);
  assert.throws(() => accounts.trades(bob, id), /not found/);
  assert.equal(accounts.trades(alice, id).length, 1);
});

test("a cap on portfolios; the main one can't be deleted; deleting removes its history", () => {
  const { db, user, accounts } = setup();
  const alice = user("alice");
  const made = [];
  for (let i = 1; i < MAX_PORTFOLIOS; i++) made.push(accounts.create(alice, { name: `P${i}` }).id);
  assert.throws(() => accounts.create(alice, { name: "One more" }), new RegExp(`${MAX_PORTFOLIOS} portfolios`));
  assert.throws(() => accounts.remove(alice, "main"), /can't be deleted/);
  db.add("pos", made[0], { symbol: "ETH" });
  db.add("trade", made[0], { symbol: "ETH" });
  accounts.remove(alice, made[0]);
  assert.equal(db.q("SELECT COUNT(*) n FROM items WHERE uid=?").get(made[0]).n, 0);
  assert.throws(() => accounts.resolve(alice, made[0]), /not found/);
  accounts.create(alice, { name: "Room again" });
});

test("deleting the account removes every portfolio; export includes them", () => {
  const { db, user, accounts } = setup();
  const alice = user("alice");
  const { id } = accounts.create(alice, { name: "Extra" });
  db.add("trade", id, { symbol: "SOL" });
  const exported = db.exportUser(alice);
  assert.equal(exported.portfolios.length, 1);
  assert.ok(exported.items.some((i) => i.uid === id));
  db.deleteUser(alice);
  assert.equal(db.q("SELECT COUNT(*) n FROM portfolios").get().n, 0);
  assert.equal(db.q("SELECT COUNT(*) n FROM items WHERE uid=?").get(id).n, 0);
});

test("over HTTP: portfolios are per user and every trading route checks the portfolio", async (t) => {
  const app = createApp({ file: ":memory:", sources: new Set(), social: false });
  const server = createServer((req, res) => app.handle(req, res, () => res.writeHead(404).end()));
  await new Promise((done) => server.listen(0, "127.0.0.1", done));
  t.after(() => {
    app.stop();
    server.closeAllConnections();
    server.close();
  });
  const { port } = server.address();
  const client = () => {
    let cookie = "";
    return (path, body) =>
      new Promise((done, fail) => {
        const payload = body === undefined ? undefined : JSON.stringify(body);
        const req = request(
          {
            port,
            host: "127.0.0.1",
            path: `/api/${path}`,
            method: payload === undefined ? "GET" : "POST",
            headers: { ...(payload && { "content-type": "application/json" }), ...(cookie && { cookie }) },
          },
          (res) => {
            let data = "";
            res.on("data", (c) => (data += c));
            res.on("end", () => {
              const set = res.headers["set-cookie"]?.[0];
              if (set) cookie = set.split(";")[0];
              done({ status: res.statusCode, body: JSON.parse(data || "null") });
            });
          },
        );
        req.on("error", fail);
        req.end(payload);
      });
  };
  const signup = async (handle) => {
    const call = client();
    const res = await call("signup", {
      handle,
      password: "correct horse battery staple",
      adult: true,
      accept: LEGAL_VERSION,
    });
    assert.equal(res.status, 200, res.body?.error);
    return call;
  };
  const alice = await signup("alice");
  const bob = await signup("bob");
  assert.equal((await client()("portfolios")).status, 401);
  const { body: made } = await alice("portfolios", { name: "Swing" });
  assert.equal((await alice(`portfolio?pf=${made.id}`)).body.cash, START_CASH);
  assert.equal((await alice("portfolios")).body.length, 2);
  assert.equal((await bob("portfolios")).body.length, 1);
  assert.equal((await bob(`portfolio?pf=${made.id}`)).status, 404);
  assert.equal((await bob(`portfolios/${made.id}/trades`)).status, 404);
  assert.equal((await bob("reset", { portfolio: made.id })).status, 404);
  assert.equal((await bob("orders", { portfolio: made.id, asset: "c:BTC" })).status, 404);
  assert.equal((await bob(`positions/x/close`, { portfolio: made.id })).status, 404);
  assert.equal((await bob(`portfolios/${made.id}/delete`, {})).status, 404);
  assert.equal((await alice("reset", { portfolio: made.id })).status, 200);
  assert.equal((await alice(`portfolios/${made.id}/delete`, {})).status, 200);
  assert.equal((await alice(`portfolio?pf=${made.id}`)).status, 404);
});
