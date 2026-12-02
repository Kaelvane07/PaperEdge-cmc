import { Oops } from "../util.mjs";

export const PLAN_MESSAGE = "This data isn't included in the CoinMarketCap API plan this server uses right now.";

export class PlanError extends Oops {
  constructor(detail = "") {
    super(PLAN_MESSAGE, 503);
    this.plan = true;
    this.detail = detail;
  }
}

export async function getJson(url, headers = {}, redirect = "follow") {
  let res;

  for (const wait of [300, 900, 2000, null]) {
    try {
      res = await fetch(url, {
        redirect,
        headers: { "User-Agent": "Mozilla/5.0", ...headers },
        signal: AbortSignal.timeout(15_000),
      });
      break;
    } catch (err) {
      if (wait === null || err.name === "TimeoutError")
        throw new Oops("Market data is unreachable right now. Retrying.", 502);
      await new Promise((done) => setTimeout(done, wait));
    }
  }
  if (!res.ok) {
    if (res.status === 404) throw new Oops("Market not found", 404);
    const body = await res.json().catch(() => null);
    const detail = body?.status?.error_message ?? "";
    console.error(`[markets] ${res.status} from ${new URL(url).hostname}${detail ? `: ${detail}` : ""}`);
    if ([401, 402, 403].includes(res.status)) throw new PlanError(detail);
    if (res.status === 429) throw new Oops("CoinMarketCap's rate limit was reached. Try again in a minute.", 503);
    throw new Oops("Market data is unavailable right now.", 502);
  }
  return res.json();
}
