import { DAY } from "../util.mjs";
import { shareCard } from "../card.mjs";

export function shareRoutes({ route, limit, shares, member }) {
  route(
    "POST",
    "shares",
    ({ user, body }) => {
      limit(`share:${user.id}`, 30, DAY);
      return shares.create(user.id, body);
    },
    member,
  );
  route("GET", "shares", ({ user }) => shares.mine(user.id), member);
  route("GET", "shares/:id", ({ user, args }) => shares.get(user?.id, args[0]));
  route("POST", "shares/:id/edit", ({ user, args, body }) => shares.edit(user.id, args[0], body), member);
  route("POST", "shares/:id/settings", ({ user, args, body }) => shares.settings(user.id, args[0], body), member);
  route("POST", "shares/:id/delete", ({ user, args }) => shares.remove(user.id, args[0]), member);

  route("GET", "shares/:id/card", ({ args, ip }) => {
    limit(`card:${ip}`, 120);
    const p = shares.preview(args[0]);
    if (!p) return { raw: true, status: 404, type: "text/plain; charset=utf-8", body: "Not found" };
    return {
      raw: true,
      type: "image/png",
      maxAge: 600,
      body: shareCard({ kind: p.kind, returnPct: p.returnPct, curve: p.curve }),
    };
  });
}
