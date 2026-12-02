import { createHash, randomBytes, randomUUID } from "node:crypto";
import { MIN, Oops } from "./util.mjs";

const FLOW_TTL = 10 * MIN;
const COOKIE = "pe_oauth";
const PENDING = "pe_google_new";
const b64url = (buf) => buf.toString("base64url");

export function createOAuth({ db, auth, supabaseUrl, publishableKey, origin, secure, fetchImpl = fetch }) {
  const enabled = !!(supabaseUrl && publishableKey);
  const flows = new Map();
  const pending = new Map();

  const sweep = () => {
    const now = Date.now();
    for (const m of [flows, pending]) for (const [k, v] of m) if (now - v.at > FLOW_TTL) m.delete(k);
  };
  const cookieOf = (req, name) =>
    new RegExp(`(?:^|; )${name}=([A-Za-z0-9_-]{16,64})(?:;|$)`).exec(req.headers.cookie ?? "")?.[1];

  const cookie = (name, value, age, path) =>
    `${name}=${value}; HttpOnly; SameSite=Lax; Path=${path}; Max-Age=${age}${secure ? "; Secure" : ""}`;
  const addCookie = (res, c) => {
    const had = res.getHeader("Set-Cookie");
    res.setHeader("Set-Cookie", [...(Array.isArray(had) ? had : had ? [had] : []), c]);
  };
  const redirect = (res, to) => {
    res.setHeader("Location", to);
    return { raw: true, status: 302, type: "text/plain; charset=utf-8", body: "" };
  };
  const siteOf = (req) => origin || `http://${req.headers.host}`;

  const safeBack = (v) => (typeof v === "string" && /^\/(?!\/)[A-Za-z0-9/_:.-]{0,80}$/.test(v) ? v : "/");

  function start({ req, res, user, q, ip }) {
    if (!enabled) throw new Oops("Google sign-in isn't set up on this server", 503);
    auth.limit(`google:${ip}`, 20, 15 * MIN);
    sweep();
    const id = b64url(randomBytes(18));
    const verifier = b64url(randomBytes(32));
    flows.set(id, {
      verifier,
      linkUid: q.link === "1" ? (user?.id ?? null) : null,
      back: safeBack(q.back),
      at: Date.now(),
    });
    addCookie(res, cookie(COOKIE, id, FLOW_TTL / 1000, "/api/auth"));
    const url = new URL(`${supabaseUrl}/auth/v1/authorize`);
    url.searchParams.set("provider", "google");
    url.searchParams.set("redirect_to", `${siteOf(req)}/api/auth/google/callback`);
    url.searchParams.set("code_challenge", b64url(createHash("sha256").update(verifier).digest()));
    url.searchParams.set("code_challenge_method", "s256");
    return redirect(res, url.toString());
  }

  async function exchange(code, verifier) {
    const r = await fetchImpl(`${supabaseUrl}/auth/v1/token?grant_type=pkce`, {
      method: "POST",
      headers: { apikey: publishableKey, "Content-Type": "application/json" },
      body: JSON.stringify({ auth_code: code, code_verifier: verifier }),
    });
    const out = await r.json().catch(() => null);
    if (!r.ok || !out?.user?.id)
      throw new Error(`supabase token: ${r.status} ${out?.error_description ?? out?.msg ?? ""}`);
    return out.user;
  }

  async function callback({ req, res, q, ip }) {
    auth.limit(`google:${ip}`, 20, 15 * MIN);
    const id = cookieOf(req, COOKIE);
    const flow = id && flows.get(id);
    if (id) flows.delete(id);
    addCookie(res, cookie(COOKIE, "", 0, "/api/auth"));
    const fail = (why) => redirect(res, `/#/?login=${why}`);
    if (!flow || Date.now() - flow.at > FLOW_TTL) return fail("expired");
    if (typeof q.code !== "string" || !/^[A-Za-z0-9-]{8,128}$/.test(q.code)) return fail("cancelled");

    let person;
    try {
      person = await exchange(q.code, flow.verifier);
    } catch (err) {
      console.error("[google]", err.message);
      return fail("failed");
    }
    const sub = String(person.id);
    const email = typeof person.email === "string" ? person.email.slice(0, 200) : null;
    const owner = db.q("SELECT uid FROM identities WHERE provider='google' AND sub=?").get(sub)?.uid;

    if (flow.linkUid) {
      if (owner && owner !== flow.linkUid) return redirect(res, "/#/settings?google=taken");
      if (!owner) db.q("INSERT INTO identities VALUES ('google',?,?,?,?)").run(sub, flow.linkUid, email, Date.now());
      return redirect(res, "/#/settings?google=linked");
    }
    if (owner) {
      if (db.q("SELECT 1 FROM suspended WHERE uid=?").get(owner)) return fail("suspended");
      auth.startSession(req, res, owner);
      return redirect(res, `/#${flow.back}`);
    }

    sweep();
    const p = b64url(randomBytes(18));
    pending.set(p, { sub, email, name: String(person.user_metadata?.full_name ?? "").slice(0, 60), at: Date.now() });
    addCookie(res, cookie(PENDING, p, FLOW_TTL / 1000, "/api/auth"));
    return redirect(res, `/#${flow.back}`);
  }

  const pendingOf = (req) => {
    const p = cookieOf(req, PENDING);
    const found = p && pending.get(p);
    return found && Date.now() - found.at <= FLOW_TTL ? { id: p, ...found } : null;
  };

  function waiting({ req }) {
    const p = pendingOf(req);
    if (!p) return { pending: false };
    const suggestion = (p.email?.split("@")[0] ?? p.name)
      .toLowerCase()
      .replace(/[^a-z0-9_]/g, "")
      .slice(0, 20);
    return { pending: true, email: p.email, suggestion: suggestion.length >= 3 ? suggestion : "" };
  }

  function finish({ req, res, body, ip }) {
    const p = pendingOf(req);
    if (!p) throw new Oops("Your Google sign-in expired. Press Continue with Google again.", 400);
    const handle = auth.checkSignup(body, ip);
    const uid = randomUUID();
    db.tx(() => {
      if (db.q("SELECT 1 FROM identities WHERE provider='google' AND sub=?").get(p.sub))
        throw new Oops("This Google account already has a PaperEdge account. Log in instead.");
      auth.createUser(uid, handle, "google");
      db.q("INSERT INTO identities VALUES ('google',?,?,?,?)").run(p.sub, uid, p.email, Date.now());
    });
    pending.delete(p.id);
    addCookie(res, cookie(PENDING, "", 0, "/api/auth"));
    auth.startSession(req, res, uid);
    return { handle };
  }

  function methods({ user }) {
    const google = db.q("SELECT email FROM identities WHERE provider='google' AND uid=?").get(user.id);
    return { enabled, google: google ? { email: google.email } : null, password: auth.hasPassword(user.id) };
  }

  function unlink({ user }) {
    if (!auth.hasPassword(user.id)) throw new Oops("Set a password first, or you'd have no way to log in.", 400);
    db.q("DELETE FROM identities WHERE provider='google' AND uid=?").run(user.id);
    return { ok: true };
  }

  return { enabled, start, callback, waiting, finish, methods, unlink };
}
