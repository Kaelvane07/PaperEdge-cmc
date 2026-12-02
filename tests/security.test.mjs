import test from "node:test";
import assert from "node:assert/strict";
import { createServer, request } from "node:http";
import { createApp } from "../server/app.mjs";
import { LEGAL_VERSION, launchBlockers } from "../server/config.mjs";
import { clientIp, createLimiter } from "../server/limits.mjs";
import { START_CASH } from "../server/practice.mjs";

const PASSWORD = "correct horse battery staple";

async function setup(t, options = {}) {
  const app = createApp({ file: ":memory:", sources: new Set(), ...options });
  const server = createServer((req, res) => app.handle(req, res, () => res.writeHead(404).end()));
  await new Promise((done) => server.listen(0, "127.0.0.1", done));
  t.after(() => {
    app.stop();
    server.closeAllConnections();
    server.close();
  });
  const { port } = server.address();

  function client() {
    let cookie = "";
    const call = (path, body, headers = {}) =>
      new Promise((done, fail) => {
        const payload = body === undefined ? undefined : typeof body === "string" ? body : JSON.stringify(body);
        const req = request(
          {
            port,
            host: "127.0.0.1",
            path: `/api/${path}`,
            method: payload === undefined ? "GET" : "POST",
            headers: {
              ...(payload !== undefined && {
                "content-type": "application/json",
                "content-length": Buffer.byteLength(payload),
              }),
              ...(cookie && { cookie }),
              ...headers,
            },
          },
          (res) => {
            let data = "";
            res.on("data", (c) => (data += c));
            res.on("end", () => {
              const set = res.headers["set-cookie"]?.[0];
              if (set) cookie = set.split(";")[0];
              done({ status: res.statusCode, set, body: JSON.parse(data || "null") });
            });
          },
        );
        req.on("error", fail);
        req.end(payload);
      });
    call.cookie = () => cookie;
    call.setCookie = (c) => (cookie = c);
    return call;
  }

  async function user(handle) {
    const call = client();
    const res = await call("signup", { handle, password: PASSWORD, adult: true, accept: LEGAL_VERSION });
    assert.equal(res.status, 200, res.body.error);
    return call;
  }
  return { client, user };
}

test("signup needs age, current terms and a strong password", async (t) => {
  const { client } = await setup(t);
  const good = { handle: "someone", password: PASSWORD, adult: true, accept: LEGAL_VERSION };
  for (const bad of [
    { adult: false },
    { accept: "old" },
    { password: "short" },
    { password: "password12345" },
    { password: "aaaaaaaaaaaa" },
    { handle: "admin" },
    { handle: "<script>" },
  ]) {
    assert.equal((await client()("signup", { ...good, ...bad })).status, 400, JSON.stringify(bad));
  }
});

test("with Google set up, new accounts can't be made with just a username and password", async (t) => {
  const { client } = await setup(t, { supabaseUrl: "https://demo.supabase.co", supabaseKey: "sb_publishable_x" });
  const call = client();
  const config = (await call("config")).body;
  assert.equal(config.google, true);
  assert.equal(config.passwordSignup, false);
  const res = await call("signup", { handle: "spammer1", password: PASSWORD, adult: true, accept: LEGAL_VERSION });
  assert.equal(res.status, 403);
  assert.match(res.body.error, /Sign up with Google/);

  const { client: open } = await setup(t, {
    supabaseUrl: "https://demo.supabase.co",
    supabaseKey: "sb_publishable_x",
    passwordSignup: true,
  });
  const ok = await open()("signup", { handle: "allowed1", password: PASSWORD, adult: true, accept: LEGAL_VERSION });
  assert.equal(ok.status, 200);
});

test("session cookie is HttpOnly and SameSite", async (t) => {
  const { client } = await setup(t);
  const { set } = await client()("signup", {
    handle: "cookie_test",
    password: PASSWORD,
    adult: true,
    accept: LEGAL_VERSION,
  });
  assert.match(set, /HttpOnly/);
  assert.match(set, /SameSite=Strict/);
});

test("public mode: exact origin, Secure __Host cookie", async (t) => {
  const origin = "https://app.example";
  const { client } = await setup(t, { isPublic: true, origin });
  const body = { handle: "public_test", password: PASSWORD, adult: true, accept: LEGAL_VERSION };
  assert.equal((await client()("signup", body)).status, 403, "no origin");
  assert.equal((await client()("signup", body, { origin: "http://app.example" })).status, 403, "plain http");
  const { set } = await client()("signup", body, { origin });
  assert.match(set, /^__Host-pe=/);
  assert.match(set, /; Secure/);
});

test("cross-site, form and oversized writes are refused", async (t) => {
  const { client } = await setup(t);
  assert.equal((await client()("login", {}, { origin: "https://evil.example" })).status, 403);
  assert.equal((await client()("login", {}, { "sec-fetch-site": "cross-site" })).status, 403);
  assert.equal((await client()("login", "a=b", { "content-type": "application/x-www-form-urlencoded" })).status, 415);
  assert.equal((await client()("login", "[]")).status, 400);
  assert.equal((await client()("login", { x: "a".repeat(17000) })).status, 413);
});

test("private routes need a session", async (t) => {
  const { client } = await setup(t);
  for (const path of ["portfolio", "messages", "messages/someone", "people?q=a", "blocked", "account/export"])
    assert.equal((await client()(path)).status, 401, path);
});

test("login guessing is throttled", async (t) => {
  const { client, user } = await setup(t);
  await user("victim");
  let last;
  for (let i = 0; i < 10; i++) last = await client()("login", { handle: "victim", password: "wrong password!!" });
  assert.equal(last.status, 429);
});

test("messages are private to their two participants", async (t) => {
  const { user } = await setup(t);
  const [alice, bob, eve] = [await user("alice"), await user("bob"), await user("eve")];
  const sent = await alice("messages/bob", { body: "private hello" });
  assert.equal((await bob("messages/alice")).body.messages[0].body, "private hello");
  for (const path of ["messages", "messages/alice", "messages/bob", "account/export"])
    assert.ok(!JSON.stringify((await eve(path)).body).includes("private hello"), path);
  assert.equal((await eve("report", { kind: "message", id: sent.body.id, reason: "other" })).status, 404);
});

test("strangers get three messages until a reply", async (t) => {
  const { user } = await setup(t);
  const [a, b] = [await user("sender"), await user("receiver")];
  for (let i = 0; i < 3; i++) assert.equal((await a("messages/receiver", { body: "hi" })).status, 200);
  assert.equal((await a("messages/receiver", { body: "hi" })).status, 403);
  await b("messages/sender", { body: "hello" });
  assert.equal((await a("messages/receiver", { body: "thanks" })).status, 200);
});

test("only marking read changes read state", async (t) => {
  const { user } = await setup(t);
  const [a, b] = [await user("reader_a"), await user("reader_b")];
  await a("messages/reader_b", { body: "hi" });
  await b("messages/reader_a");
  assert.equal((await b("me")).body.unread, 1);
  await b("messages/reader_a/read", {});
  assert.equal((await b("me")).body.unread, 0);
});

test("block cuts follows, messages, replies, search and the feed", async (t) => {
  const { user } = await setup(t);
  const [a, b] = [await user("blocker"), await user("blocked_one")];
  await b("users/blocker/follow", {});
  const post = await a("posts", { body: "hello" });
  await a("users/blocked_one/block", {});
  assert.equal((await b("messages/blocker", { body: "hi" })).status, 403);
  assert.equal((await b("users/blocker/follow", {})).status, 403);
  assert.equal((await b(`posts/${post.body.id}/reply`, { body: "x" })).status, 404);
  assert.equal((await b("users/blocker")).status, 404);
  assert.equal((await b("people?q=blocker")).body.length, 0);
  assert.equal((await b("posts")).body.length, 0);
});

test("search treats underscore and percent literally", async (t) => {
  const { user } = await setup(t);
  const a = await user("searcher");
  await user("ab_cd");
  await user("abxcd");
  assert.deepEqual(
    (await a("people?q=b_c")).body.map((u) => u.handle),
    ["ab_cd"],
  );
});

test("nobody can delete or close another person's content", async (t) => {
  const { user } = await setup(t);
  const [a, b] = [await user("owner"), await user("intruder")];
  const { body: post } = await a("posts", { body: "mine" });
  const { body: reply } = await a(`posts/${post.id}/reply`, { body: "also mine" });
  assert.equal((await b(`posts/${post.id}/delete`, {})).status, 403);
  assert.equal((await b(`posts/${post.id}/close`, {})).status, 403);
  assert.equal((await b(`replies/${reply.id}/delete`, {})).status, 404);
});

test("password change revokes other sessions", async (t) => {
  const { client, user } = await setup(t);
  const a = await user("changer");
  const stolen = client();
  stolen.setCookie(a.cookie());
  assert.equal(
    (await a("account/password", { current: "not it at all", next: "another long passphrase" })).status,
    400,
  );
  assert.equal((await a("account/password", { current: PASSWORD, next: "another long passphrase" })).status, 200);
  assert.equal((await stolen("me")).body.handle, null);
  assert.equal((await a("me")).body.handle, "changer");
});

test("export has no password hash, deletion removes everything", async (t) => {
  const { user } = await setup(t);
  const [a, b] = [await user("leaver"), await user("stayer")];
  await a("posts", { body: "bye" });
  await a("messages/stayer", { body: "bye" });
  const dump = (await a("account/export")).body;
  assert.equal(dump.account.pass, undefined);
  assert.equal((await a("account/delete", { password: PASSWORD })).status, 200);
  assert.equal((await b("users/leaver")).status, 404);
  assert.equal((await b("messages")).body.length, 0);
  assert.equal((await b("posts")).body.length, 0);
});

test("community can be switched off completely", async (t) => {
  const { user } = await setup(t, { social: false });
  const a = await user("solo");
  for (const path of ["posts", "messages", "people?q=x", "users/solo"]) assert.equal((await a(path)).status, 404, path);
});

test("an unconfigured public launch is refused", () => {
  assert.ok(launchBlockers({ sources: new Set(), operator: {} }).length >= 6);
});

test("forged forwarding headers are ignored", () => {
  const req = { headers: { "x-forwarded-for": "6.6.6.6, 9.9.9.9" }, socket: { remoteAddress: "127.0.0.1" } };
  assert.equal(clientIp(req, false), "127.0.0.1");
  assert.equal(clientIp(req, true), "9.9.9.9");
});

test("flooding the limiter doesn't reset everyone", () => {
  const limit = createLimiter(10);
  for (let i = 0; i < 9; i++) limit(`k${i}`, 1);
  limit("k9", 1);
  limit("new", 1);
  assert.throws(() => limit("k5", 1), /Slow down/);
});

test("a stale cookie can't hide the live session, and login clears it", async (t) => {
  const { client, user } = await setup(t);
  const member = await user("stale_cookie");
  const browser = client();
  browser.setCookie(`pe_session=${"a".repeat(64)}; ${member.cookie()}`);
  assert.equal((await browser("me")).body.handle, "stale_cookie");
  assert.equal((await browser("logout", {})).status, 200);
  assert.equal((await member("me")).body.handle, null);
});

test("a new practice account starts with $100,000", async (t) => {
  const { user } = await setup(t);
  const account = (await (await user("new_trader"))("portfolio")).body;
  assert.equal(START_CASH, 100_000);
  assert.equal(account.cash, START_CASH);
  assert.equal(account.start, START_CASH);
  assert.equal(account.equity, START_CASH);
});

test("after a Terms update, members must accept before using the app", async (t) => {
  const { mkdtempSync, rmSync } = await import("node:fs");
  const { join } = await import("node:path");
  const { tmpdir } = await import("node:os");
  const { openDb } = await import("../server/db.mjs");
  const dir = mkdtempSync(join(tmpdir(), "pe-consent-"));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const file = join(dir, "test.db");
  const { user } = await setup(t, { file });
  const member = await user("consenter");
  assert.equal((await member("portfolio")).status, 200);

  const db = openDb(file);
  db.q("UPDATE consents SET version='old'").run();
  db.close();
  assert.equal((await member("me")).body.consent, false);
  assert.equal((await member("portfolio")).status, 403);
  assert.equal((await member("account/export")).status, 200, "export stays possible");
  assert.equal((await member("account/consent", { accept: "wrong" })).status, 400);
  assert.equal((await member("account/consent", { accept: LEGAL_VERSION })).status, 200);
  assert.equal((await member("me")).body.consent, true);
  assert.equal((await member("portfolio")).status, 200);
});

test("blocked countries are refused, but only when the proxy header is trusted", async (t) => {
  const blocked = await setup(t, { trustProxy: true, blockedCountries: new Set(["IR"]) });
  assert.equal((await blocked.client()("config", undefined, { "cf-ipcountry": "IR" })).status, 451);
  assert.equal((await blocked.client()("config", undefined, { "cf-ipcountry": "US" })).status, 200);
  const direct = await setup(t, { trustProxy: false, blockedCountries: new Set(["IR"]) });
  assert.equal((await direct.client()("config", undefined, { "cf-ipcountry": "IR" })).status, 200);
});
