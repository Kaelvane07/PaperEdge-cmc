import test from "node:test";
import assert from "node:assert/strict";
import { openDb } from "../server/db.mjs";
import { createEmailAlerts } from "../server/emailAlerts.mjs";

const alert = { symbol: "BTC", side: "long", name: "50-day trend", tf: "1d", price: 60000, stop: 55200, target: null };

function setup({ apiKey = "re_test", from = "PaperEdge <a@b.test>" } = {}) {
  const db = openDb(":memory:");
  const sent = [];
  const fetchImpl = async (url, init) => {
    sent.push({ url, init, body: JSON.parse(init.body) });
    return { ok: true, status: 200 };
  };
  const mail = createEmailAlerts({ db, apiKey, from, origin: "https://paperedge.test", fetchImpl });
  db.q("INSERT INTO identities VALUES ('google','sub1','u1','trader@example.com',1)").run();
  return { db, mail, sent };
}

test("email alerts are opt-in and need a verified email", async () => {
  const { mail, sent } = setup();
  assert.deepEqual(mail.status("u1"), {
    available: true,
    on: false,
    email: "t***@example.com",
    live: true,
  });
  await mail.send("u1", alert);
  assert.equal(sent.length, 0, "nothing is sent before turning it on");
  assert.equal(mail.status("nobody").available, false);
  assert.throws(() => mail.set("nobody", true), /Google/);
});

test("an alert goes to the signed-up address, with a way to turn it off, and stops at the daily cap", async () => {
  const { mail, sent } = setup();
  mail.set("u1", true);
  await mail.send("u1", alert);
  assert.equal(sent.length, 1);
  assert.equal(sent[0].url, "https://api.resend.com/emails");
  assert.deepEqual(sent[0].body.to, ["trader@example.com"]);
  assert.match(sent[0].body.subject, /BTC long entry: 50-day trend/);
  assert.match(sent[0].body.text, /not financial advice/);
  assert.match(sent[0].body.text, /Turn off email alerts/);
  assert.match(sent[0].init.headers.Authorization, /^Bearer re_test$/);
  for (let i = 0; i < 40; i++) await mail.send("u1", alert);
  assert.equal(sent.length, 30, "at most 30 a day");
  mail.set("u1", false);
  assert.equal(mail.status("u1").on, false);
});

test("without a Resend key nothing leaves the server", async () => {
  const { mail, sent } = setup({ apiKey: "" });
  mail.set("u1", true);
  await mail.send("u1", alert);
  assert.equal((await mail.test("u1")).live, false);
  assert.equal(sent.length, 0);
});
