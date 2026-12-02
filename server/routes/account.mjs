import { DAY, Oops } from "../util.mjs";
import { LEGAL_VERSION } from "../config.mjs";

export function accountRoutes({
  route,
  limit,
  db,
  auth,
  oauth,
  passwordSignup,
  config,
  people,
  watcher,
  member,
  demo,
}) {
  const { isPublic = false, social: socialOn = true, sources, operator } = config;
  route("GET", "health", () => ({ ok: true }));
  route("GET", "config", () => ({
    isPublic,
    social: socialOn,
    legalVersion: LEGAL_VERSION,
    operator,

    availability: {
      blocked: [...(config.blockedCountries ?? [])].sort(),
      theses: config.thesisCountries ? [...config.thesisCountries].sort() : null,
    },
    logos: !sources || sources.has("logos"),
    google: oauth.enabled,

    aiProvider: config.openaiKey ? "OpenAI" : config.aiKey && config.aiModel ? "Anthropic" : null,
    passwordSignup,
    demo: demo.enabled,
    noKey: !config.key,
  }));
  route("GET", "me", ({ user }) => ({
    handle: user?.handle ?? null,
    unread: user && socialOn ? people.unread(user.id) : 0,
    alerts: user ? watcher.unread(user.id) : 0,

    consent: user ? auth.consented(user.id) : true,
    notices: user
      ? db
          .q("SELECT COUNT(*) n FROM items WHERE type='notice' AND uid=? AND json_extract(data,'$.read') IS NULL")
          .get(user.id).n
      : 0,
  }));
  route("POST", "account/consent", auth.acceptTerms, member);

  route(
    "GET",
    "notices",
    ({ user }) =>
      db
        .mine("notice", user.id)
        .filter((n) => !n.read)
        .map(({ id, kind, reason, created }) => ({ id, kind, reason, created })),
    member,
  );
  route(
    "POST",
    "notices/:id/read",
    ({ user, args }) => {
      const n = db.get("notice", args[0]);
      if (!n || n.uid !== user.id) throw new Oops("Notice not found", 404);
      db.save({ ...n, read: Date.now() });
      return { ok: true };
    },
    member,
  );
  route("GET", "demo/trades", ({ ip, q }) => {
    limit(`demo-trades:${ip}`, 20);
    return demo.trades(String(q?.trader ?? "chaser"));
  });
  route("POST", "demo/start", (ctx) => demo.start(ctx));
  route("POST", "signup", (ctx) => {
    if (!passwordSignup)
      throw new Oops("Sign up with Google. It confirms your email, which keeps out fake accounts.", 403);
    return auth.signup(ctx);
  });

  route("GET", "auth/google", oauth.start);
  route("GET", "auth/google/callback", oauth.callback);
  route("GET", "auth/google/pending", oauth.waiting);
  route("POST", "auth/google/finish", oauth.finish);
  route("GET", "account/sign-in", oauth.methods, member);
  route("POST", "account/google/unlink", oauth.unlink, member);
  route("POST", "login", auth.login);
  route("POST", "logout", auth.logout);
  route("POST", "account/logout-all", auth.logoutAll, member);
  route("POST", "account/password", auth.changePassword, member);
  route("POST", "account/delete", auth.deleteAccount, member);
  route(
    "GET",
    "account/export",
    ({ user }) => {
      limit(`export:${user.id}`, 5, DAY);
      return db.exportUser(user.id);
    },
    member,
  );
}
