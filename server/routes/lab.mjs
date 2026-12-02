const REPLAY_CAP = { "15m": 2800, "1h": 720, "4h": 180, "1d": 5000 };

export function labRoutes({ route, limit, lab, watcher, telegram, emailAlerts, member, bots }) {
  route("GET", "lab", ({ user }) => lab.status(user?.id));

  route("GET", "lab/history", async ({ q, ip }) => {
    limit(`history:${ip}`, 20);
    const out = await lab.history(q.id, q.tf);
    return { ...out, bars: out.bars.slice(-(REPLAY_CAP[q.tf] ?? 720)) };
  });
  route("POST", "lab/run", ({ body, ip }) => {
    limit(`backtest:${ip}`, 20);
    return lab.run(body);
  });
  route(
    "POST",
    "lab/chat",
    ({ user, body }) => {
      limit(`ai:${user.id}`, 6);
      return lab.chat(user.id, body);
    },
    member,
  );
  route("GET", "lab/jobs/:id", ({ user, args }) => lab.job(user.id, args[0]), member);

  route("GET", "lab/scan", ({ q, ip }) => {
    limit(`scan:${ip}`, 30);
    return lab.scanMarket({ asset: q.id, tf: q.tf, range: q.range });
  });

  route("GET", "bots", ({ user }) => bots.list(user.id), member);
  route(
    "POST",
    "bots",
    ({ user, body }) => {
      limit(`bot:${user.id}`, 10);
      return bots.create(user.id, body);
    },
    member,
  );
  route("POST", "bots/:id", ({ user, args, body }) => bots.update(user.id, args[0], body), member);
  route("POST", "bots/:id/delete", ({ user, args }) => bots.remove(user.id, args[0]), member);

  route("GET", "watches", ({ user }) => watcher.list(user.id), member);
  route(
    "POST",
    "watches",
    ({ user, body }) => {
      limit(`watch:${user.id}`, 10);
      return watcher.create(user.id, body);
    },
    member,
  );
  route(
    "POST",
    "watches/:id",
    ({ user, args, body }) => {
      limit(`watch:${user.id}`, 30);
      return watcher.update(user.id, args[0], body);
    },
    member,
  );
  route("POST", "watches/:id/delete", ({ user, args }) => watcher.remove(user.id, args[0]), member);
  route("GET", "alerts", ({ user }) => watcher.alerts(user.id), member);
  route("POST", "alerts/read", ({ user }) => watcher.readAll(user.id), member);

  route("GET", "telegram", ({ user }) => telegram.status(user.id), member);
  route(
    "POST",
    "telegram/link",
    ({ user }) => {
      limit(`telegram:${user.id}`, 10);
      return telegram.link(user.id);
    },
    member,
  );
  route("POST", "telegram/unlink", ({ user }) => telegram.unlink(user.id), member);

  route("GET", "alerts/email", ({ user }) => emailAlerts.status(user.id), member);
  route("POST", "alerts/email", ({ user, body }) => emailAlerts.set(user.id, body?.on === true), member);
  route(
    "POST",
    "alerts/email/test",
    ({ user }) => {
      limit(`mailtest:${user.id}`, 3);
      return emailAlerts.test(user.id);
    },
    member,
  );
}
