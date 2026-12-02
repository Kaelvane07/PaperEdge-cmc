import { DAY, MIN, Oops } from "../util.mjs";

export function communityRoutes({ route, limit, market, social, people, open, communityMember }) {
  route("GET", "posts", ({ user, q }) => social.feed(user?.id, q), open);
  route(
    "POST",
    "posts",
    ({ user, body, country }) => {
      limit(`post:${user.id}`, 30, DAY);
      return social.create(user.id, body, { country });
    },
    communityMember,
  );
  route("GET", "posts/:id", ({ user, args }) => social.thread(user?.id, args[0]), open);
  route(
    "GET",
    "posts/:id/chart",
    async ({ user, args }) => {
      const { call, created } = social.thread(user?.id, args[0]).post;
      if (!call) throw new Oops("No chart for this post", 404);
      const age = Date.now() - created;

      const tf =
        age < 6 * 60 * MIN
          ? "5m"
          : age < 30 * 60 * MIN
            ? "15m"
            : age < 7 * 1440 * MIN
              ? "1h"
              : age < 28 * 1440 * MIN
                ? "4h"
                : "1d";
      return { tf, bars: (await market.candles(call.feed, tf)).slice(-260) };
    },
    open,
  );
  route(
    "POST",
    "posts/:id/reply",
    ({ user, args, body }) => {
      limit(`reply:${user.id}`, 20, 10 * MIN);
      return social.reply(user.id, args[0], body);
    },
    communityMember,
  );
  route(
    "POST",
    "posts/:id/settings",
    ({ user, args, body }) => social.postSettings(user.id, args[0], body),
    communityMember,
  );

  route("GET", "shares/:id/comments", ({ user, args }) => social.shareComments(user?.id, args[0]), open);
  route(
    "POST",
    "shares/:id/comments",
    ({ user, args, body }) => {
      limit(`reply:${user.id}`, 20, 10 * MIN);
      return social.commentOnShare(user.id, args[0], body);
    },
    communityMember,
  );
  route("POST", "replies/:id/delete", ({ user, args }) => social.removeReply(user.id, args[0]), communityMember);
  route("POST", "posts/:id/like", ({ user, args }) => social.like(user.id, args[0]), communityMember);
  route("POST", "posts/:id/close", ({ user, args }) => social.closeCall(user.id, args[0]), communityMember);
  route("POST", "posts/:id/delete", ({ user, args }) => social.remove(user.id, args[0]), communityMember);

  route("GET", "people", ({ user, q }) => people.search(user.id, q.q), communityMember);
  route("GET", "users/:handle", ({ user, args }) => social.profile(user?.id, args[0]), open);
  for (const kind of ["followers", "following"])
    route(
      "GET",
      `users/:handle/${kind}`,
      ({ user, args }) => people.connections(user.id, args[0], kind),
      communityMember,
    );
  route("POST", "users/:handle/follow", ({ user, args }) => people.follow(user.id, args[0]), communityMember);
  route("POST", "users/:handle/block", ({ user, args }) => people.block(user.id, args[0]), communityMember);
  route("GET", "blocked", ({ user }) => people.blockedList(user.id), communityMember);
  route("POST", "report", ({ user, body }) => people.report(user.id, body), communityMember);
  route("GET", "messages", ({ user }) => people.inbox(user.id), communityMember);
  route("GET", "messages/:handle", ({ user, args }) => people.conversation(user.id, args[0]), communityMember);
  route("POST", "messages/:handle", ({ user, args, body }) => people.send(user.id, args[0], body), communityMember);
  route("POST", "messages/:handle/read", ({ user, args }) => people.markRead(user.id, args[0]), communityMember);
}
