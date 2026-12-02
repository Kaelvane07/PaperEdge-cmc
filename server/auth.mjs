import { createHash, randomBytes, randomUUID, scrypt, timingSafeEqual } from "node:crypto";
import { promisify } from "node:util";
import { DAY, MIN, Oops, text } from "./util.mjs";
import { START_CASH } from "./db.mjs";
import { LEGAL_VERSION } from "./config.mjs";

const deriveKey = promisify(scrypt);

const SCRYPT = { N: 2 ** 15, r: 8, p: 3, maxmem: 48 * 1024 * 1024 };
const LIFETIME = 14 * DAY;
const RESERVED = new Set([
  "admin",
  "administrator",
  "support",
  "staff",
  "moderator",
  "official",
  "paperedge",
  "pip",
  "system",
  "security",
  "help",
  "root",
  "unknown",
  "binance",
  "coinmarketcap",
  "ojk",
  "bappebti",
]);
const sha = (s) => createHash("sha256").update(s).digest("hex");

let hashing = 0;
async function hash(password, salt) {
  if (hashing >= 12) throw new Oops("Busy right now. Try again in a moment.", 503);
  hashing++;
  try {
    return await deriveKey(password.normalize("NFKC"), salt, 32, SCRYPT);
  } finally {
    hashing--;
  }
}

async function makeHash(password) {
  const salt = randomBytes(16).toString("hex");
  return `${salt}:${(await hash(password, salt)).toString("hex")}`;
}

const isHash = (stored) => typeof stored === "string" && /^[a-f0-9]{32}:[a-f0-9]{64}$/.test(stored);

async function matches(password, stored) {
  const [salt, expected] = (isHash(stored) ? stored : `${"0".repeat(32)}:${"0".repeat(64)}`).split(":");
  const given = typeof password === "string" && password.length <= 200 ? password : "";
  const ok = timingSafeEqual(await hash(given, salt), Buffer.from(expected, "hex"));
  return ok && isHash(stored);
}

function checkPassword(password, handle) {
  if (typeof password !== "string" || password.length < 10 || password.length > 200)
    throw new Oops("Password: at least 10 characters");
  const p = password.toLowerCase();
  if (p === handle || new Set(p).size < 4 || /^(password|qwerty|1234567890|paperedge|iloveyou)/.test(p))
    throw new Oops("That password is too easy to guess");
}

export function createAuth(db, { limit, secure }) {
  const name = secure ? "__Host-pe" : "pe_session";
  const pattern = new RegExp(`(?:^|; )${name}=([a-f0-9]{64})(?:;|$)`);

  const tokensFrom = (req) =>
    [...(req.headers.cookie ?? "").split(/; */)].flatMap((part) => pattern.exec(part)?.[1] ?? []).slice(0, 5);
  const setCookie = (res, token, age) => {
    const cookies = [`${name}=${token}; HttpOnly; SameSite=Strict; Path=/; Max-Age=${age}${secure ? "; Secure" : ""}`];

    if (!secure) cookies.push(`${name}=; HttpOnly; SameSite=Strict; Path=/api; Max-Age=0`);
    res.setHeader("Set-Cookie", cookies);
  };

  function startSession(req, res, uid) {
    for (const old of tokensFrom(req)) db.q("DELETE FROM sessions WHERE token=?").run(sha(old));
    db.q("DELETE FROM sessions WHERE expires<?").run(Date.now());
    const token = randomBytes(32).toString("hex");
    db.q("INSERT INTO sessions VALUES (?,?,?)").run(sha(token), uid, Date.now() + LIFETIME);
    setCookie(res, token, LIFETIME / 1000);
  }

  function checkSignup(body, ip) {
    limit(`signup:${ip}`, 8, 60 * MIN);
    const handle = text(body.handle, 30).toLowerCase();
    if (!/^[a-z0-9_]{3,20}$/.test(handle)) throw new Oops("Username: 3-20 letters, numbers or underscores");
    if (RESERVED.has(handle) || handle.startsWith("paperedge") || handle.startsWith("deleted_"))
      throw new Oops("That username is reserved");
    if (body.adult !== true) throw new Oops("You must be 18 or older");
    if (body.accept !== LEGAL_VERSION)
      throw new Oops("Accept the current Terms and read the Privacy notice to continue");
    return handle;
  }

  function createUser(id, handle, pass) {
    const now = Date.now();
    if (!db.q("INSERT OR IGNORE INTO users VALUES (?,?,?,?,?)").run(id, handle, pass, START_CASH, now).changes)
      throw new Oops("That username is taken");
    db.q("INSERT INTO consents VALUES (?,?,?)").run(id, LEGAL_VERSION, now);
  }

  const hasPassword = (uid) => isHash(db.user(uid)?.pass);

  async function reauthenticate(uid, password) {
    limit(`reauth:${uid}`, 8, 15 * MIN);
    if (!(await matches(password, db.user(uid).pass))) throw new Oops("Your current password is wrong", 400);
  }

  return {
    limit,
    startSession,
    checkSignup,
    createUser,
    hasPassword,

    user(req) {
      for (const token of tokensFrom(req)) {
        const found = db
          .q(
            "SELECT u.id, u.handle FROM sessions s JOIN users u ON u.id=s.uid WHERE s.token=? AND s.expires>? AND NOT EXISTS (SELECT 1 FROM suspended x WHERE x.uid=u.id)",
          )
          .get(sha(token), Date.now());
        if (found) return found;
      }
      return undefined;
    },

    consented: (uid) => !!db.q("SELECT 1 FROM consents WHERE uid=? AND version=?").get(uid, LEGAL_VERSION),

    acceptTerms({ user, body }) {
      if (body.accept !== LEGAL_VERSION) throw new Oops("Accept the current Terms to continue");
      if (!db.q("SELECT 1 FROM consents WHERE uid=? AND version=?").get(user.id, LEGAL_VERSION))
        db.q("INSERT INTO consents VALUES (?,?,?)").run(user.id, LEGAL_VERSION, Date.now());
      return { ok: true };
    },

    async signup({ req, res, body, ip }) {
      const handle = checkSignup(body, ip);
      checkPassword(body.password, handle);
      const pass = await makeHash(body.password);
      const id = randomUUID();
      db.tx(() => createUser(id, handle, pass));
      startSession(req, res, id);
      return { handle };
    },

    async login({ req, res, body, ip }) {
      const handle = text(body.handle, 30).toLowerCase();
      limit(`login-ip:${ip}`, 30, 15 * MIN);
      limit(`login:${ip}:${handle}`, 8, 15 * MIN);
      limit(`login-name:${handle}`, 60, 15 * MIN);
      const user = db.q("SELECT * FROM users WHERE handle=?").get(handle);
      if (!(await matches(body.password, user?.pass))) throw new Oops("Wrong username or password", 401);
      if (db.q("SELECT 1 FROM suspended WHERE uid=?").get(user.id))
        throw new Oops("This account is suspended. Contact support.", 403);
      startSession(req, res, user.id);
      return { handle };
    },

    logout({ req, res }) {
      for (const token of tokensFrom(req)) db.q("DELETE FROM sessions WHERE token=?").run(sha(token));
      setCookie(res, "", 0);
      return { ok: true };
    },

    logoutAll({ res, user }) {
      db.q("DELETE FROM sessions WHERE uid=?").run(user.id);
      setCookie(res, "", 0);
      return { ok: true };
    },

    async changePassword({ req, res, user, body }) {
      if (hasPassword(user.id)) await reauthenticate(user.id, body.current);
      checkPassword(body.next, user.handle);
      const pass = await makeHash(body.next);
      db.tx(() => {
        db.q("UPDATE users SET pass=? WHERE id=?").run(pass, user.id);
        db.q("DELETE FROM sessions WHERE uid=?").run(user.id);
      });
      startSession(req, res, user.id);
      return { ok: true };
    },

    async deleteAccount({ res, user, body }) {
      if (hasPassword(user.id)) await reauthenticate(user.id, body.password);
      else if (body.confirm !== user.handle) throw new Oops("Type your username to confirm", 400);
      db.deleteUser(user.id);
      setCookie(res, "", 0);
      return { ok: true };
    },
  };
}
