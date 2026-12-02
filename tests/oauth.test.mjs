import test from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { openDb } from "../server/db.mjs";
import { createAuth } from "../server/auth.mjs";
import { createOAuth } from "../server/oauth.mjs";
import { createLimiter } from "../server/limits.mjs";
import { LEGAL_VERSION } from "../server/config.mjs";

const SUPA = "https://demo.supabase.co";

function setup() {
  const db = openDb(":memory:");
  const auth = createAuth(db, { limit: createLimiter(), secure: false });
  const exchanges = [];
  let person = { id: "sup-1", email: "dee.trader@gmail.com", user_metadata: { full_name: "Dee" } };
  const fetchImpl = async (url, init) => {
    exchanges.push({ url, body: JSON.parse(init.body), apikey: init.headers.apikey });
    if (exchanges.at(-1).body.auth_code === "bad-code-123") return { ok: false, status: 400, json: async () => ({}) };
    return { ok: true, status: 200, json: async () => ({ access_token: "x", user: person }) };
  };
  const oauth = createOAuth({ db, auth, supabaseUrl: SUPA, publishableKey: "sb_publishable_test", fetchImpl });

  const jar = new Map();
  const res = () => {
    const h = {};
    return {
      setHeader: (k, v) => (h[k.toLowerCase()] = v),
      getHeader: (k) => h[k.toLowerCase()],
      headers: h,
    };
  };
  const req = () => ({
    headers: { host: "localhost:5180", cookie: [...jar].map(([k, v]) => `${k.split("|")[0]}=${v}`).join("; ") },
  });
  const keep = (r) => {
    const c = r.headers["set-cookie"];
    for (const line of Array.isArray(c) ? c : c ? [c] : []) {
      const [, k, v] = /^([^=]+)=([^;]*)/.exec(line);
      const key = `${k}|${/Path=([^;]*)/.exec(line)?.[1] ?? "/"}`;
      if (/Max-Age=0/.test(line) || !v) jar.delete(key);
      else jar.set(key, v);
    }
  };
  const call = async (fn, extra = {}) => {
    const r = res();
    const rq = req();
    const out = await fn({ req: rq, res: r, ip: "1.2.3.4", q: {}, body: {}, ...extra });
    keep(r);
    return { out, location: r.headers.location };
  };

  const google = async (q = {}, user) => {
    const s = await call(oauth.start, { q, user });
    return call(oauth.callback, { q: { code: "good-code-123" }, location: s.location });
  };
  const me = () => auth.user(req());
  return { db, auth, oauth, call, google, me, jar, exchanges, setPerson: (p) => (person = p) };
}

test("new Google user: PKCE exchange, then picks a username and gets a session", async () => {
  const { db, oauth, call, google, me, jar, exchanges } = setup();
  const s = await call(oauth.start, { q: { back: "/markets" } });
  const url = new URL(s.location);
  assert.equal(url.origin + url.pathname, `${SUPA}/auth/v1/authorize`);
  assert.equal(url.searchParams.get("provider"), "google");
  assert.equal(url.searchParams.get("redirect_to"), "http://localhost:5180/api/auth/google/callback");
  assert.ok([...jar.keys()].some((k) => k.startsWith("pe_oauth|")));

  const cb = await call(oauth.callback, { q: { code: "good-code-123" } });
  assert.equal(cb.location, "/#/markets");

  const { body, apikey } = exchanges.at(-1);
  assert.equal(apikey, "sb_publishable_test");
  const challenge = createHash("sha256").update(body.code_verifier).digest("base64url");
  assert.equal(challenge, url.searchParams.get("code_challenge"));
  assert.equal(me(), undefined, "no account until a username is picked");

  const w = await call(oauth.waiting);
  assert.deepEqual(w.out, { pending: true, email: "dee.trader@gmail.com", suggestion: "deetrader" });

  await assert.rejects(
    () => call(oauth.finish, { body: { handle: "deetrader", adult: true, accept: "old" } }),
    /Terms/,
  );
  const f = await call(oauth.finish, { body: { handle: "deetrader", adult: true, accept: LEGAL_VERSION } });
  assert.equal(f.out.handle, "deetrader");
  assert.equal(me().handle, "deetrader");
  assert.equal(db.q("SELECT COUNT(*) n FROM identities").get().n, 1);
  assert.equal((await call(oauth.waiting)).out.pending, false);

  jar.clear();
  const again = await google();
  assert.equal(again.location, "/#/");
  assert.equal(me().handle, "deetrader");
});

test("Google-only accounts can't be entered with a password, and must confirm deletion by username", async () => {
  const { auth, oauth, call, google, me } = setup();
  await google();
  await call(oauth.finish, { body: { handle: "deetrader", adult: true, accept: LEGAL_VERSION } });
  const user = me();
  await assert.rejects(
    () => call(auth.login, { body: { handle: "deetrader", password: "anything-at-all" } }),
    /Wrong username or password/,
  );
  await assert.rejects(() => call(oauth.unlink, { user }), /Set a password first/);
  await assert.rejects(() => call(auth.deleteAccount, { user, body: { confirm: "nope" } }), /Type your username/);

  await call(auth.changePassword, { user, body: { next: "a-good-long-pass" } });
  assert.equal((await call(oauth.methods, { user: me() })).out.password, true);
  await call(oauth.unlink, { user: me() });
  assert.equal((await call(oauth.methods, { user: me() })).out.google, null);
});

test("linking Google to an existing account, and refusing one that belongs to someone else", async () => {
  const { auth, oauth, call, google, me, jar, setPerson } = setup();
  await call(auth.signup, {
    body: { handle: "kai", password: "a-good-long-pass", adult: true, accept: LEGAL_VERSION },
  });
  const kai = me();
  const linked = await google({ link: "1" }, kai);
  assert.equal(linked.location, "/#/settings?google=linked");
  assert.equal((await call(oauth.methods, { user: kai })).out.google.email, "dee.trader@gmail.com");

  jar.clear();
  await google();
  assert.equal(me().handle, "kai", "the linked Google account logs into kai");

  await call(auth.signup, {
    body: { handle: "lee", password: "another-long-pass", adult: true, accept: LEGAL_VERSION },
  });
  const taken = await google({ link: "1" }, me());
  assert.equal(taken.location, "/#/settings?google=taken");

  setPerson({ id: "sup-2", email: "lee@example.com" });
  jar.clear();
  await google();
  assert.equal(me(), undefined);
});

test("bad, replayed or foreign callbacks never log anyone in", async () => {
  const { oauth, call, me, db } = setup();

  assert.equal((await call(oauth.callback, { q: { code: "good-code-123" } })).location, "/#/?login=expired");

  await call(oauth.start);
  assert.equal((await call(oauth.callback, { q: { code: "bad-code-123" } })).location, "/#/?login=failed");

  await call(oauth.start);
  await call(oauth.callback, { q: { code: "good-code-123" } });
  assert.equal((await call(oauth.callback, { q: { code: "good-code-123" } })).location, "/#/?login=expired");

  const s = await call(oauth.start, { q: { back: "//evil.example" } });
  assert.ok(s.location.startsWith(SUPA));
  assert.equal((await call(oauth.callback, { q: { code: "good-code-123" } })).location, "/#/");
  assert.equal(me(), undefined);
  assert.equal(db.q("SELECT COUNT(*) n FROM users").get().n, 0);

  const off = createOAuth({ db, auth: null, supabaseUrl: "", publishableKey: "" });
  assert.equal(off.enabled, false);
  assert.throws(() => off.start({ q: {} }), /isn't set up/);
});
