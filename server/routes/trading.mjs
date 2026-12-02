import { DAY } from "../util.mjs";

export function tradingRoutes({ route, limit, paper, member, holdings }) {
  const acct = (user, pf) => paper.accounts.resolve(user.id, pf);
  route("GET", "portfolio", ({ user, q }) => paper.portfolio(acct(user, q.pf)), member);
  route("GET", "portfolios", ({ user }) => paper.accounts.list(user.id), member);
  route(
    "POST",
    "portfolios",
    ({ user, body }) => {
      limit(`portfolio-new:${user.id}`, 20, DAY);
      return paper.accounts.create(user.id, body);
    },
    member,
  );
  route("GET", "portfolios/:id/trades", ({ user, args }) => paper.accounts.trades(user.id, args[0]), member);
  route(
    "POST",
    "portfolios/:id/rename",
    ({ user, args, body }) => paper.accounts.rename(user.id, args[0], body),
    member,
  );
  route("POST", "portfolios/:id/delete", ({ user, args }) => paper.accounts.remove(user.id, args[0]), member);
  route(
    "POST",
    "orders",
    ({ user, body }) => {
      limit(`orders:${user.id}`, 30);
      return paper.place(acct(user, body.portfolio), body);
    },
    member,
  );
  route(
    "POST",
    "orders/:id/cancel",
    ({ user, args, body }) => paper.cancel(acct(user, body.portfolio), args[0]),
    member,
  );
  route(
    "POST",
    "positions/:id/close",
    ({ user, args, body }) => paper.close(acct(user, body.portfolio), args[0], body.fraction),
    member,
  );
  route(
    "POST",
    "positions/:id/edit",
    ({ user, args, body }) => paper.edit(acct(user, body.portfolio), args[0], body),
    member,
  );
  route("POST", "reset", ({ user, body }) => paper.reset(acct(user, body.portfolio)), member);

  route("GET", "holdings", ({ user }) => holdings.list(user.id), member);
  route(
    "GET",
    "holdings/price",
    ({ user, q }) => {
      limit(`holding-price:${user.id}`, 60);
      return holdings.priceOn(q.id, q.date);
    },
    member,
  );
  route(
    "POST",
    "holdings",
    ({ user, body }) => {
      limit(`holding:${user.id}`, 60);
      return holdings.add(user.id, body);
    },
    member,
  );
  route("POST", "holdings/:id/edit", ({ user, args, body }) => holdings.edit(user.id, args[0], body), member);
  route("POST", "holdings/:id/sell", ({ user, args, body }) => holdings.sell(user.id, args[0], body), member);
  route("POST", "holdings/:id/delete", ({ user, args }) => holdings.remove(user.id, args[0]), member);
}
