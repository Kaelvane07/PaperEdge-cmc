import { createLedger } from "./ledger.mjs";
import { createPricing } from "./pricing.mjs";
import { createTrading } from "./trading.mjs";
import { createPortfolio } from "./portfolio.mjs";
import { createEngine } from "./engine.mjs";
import { createAccounts } from "./accounts.mjs";

export function createPaper({ db, market }) {
  const ledger = createLedger(db);
  const { quotesFor, available } = createPricing({ db, market });
  return {
    ...createTrading({ db, market, ledger, available }),
    ...createEngine({ db, market, ledger, quotesFor }),
    portfolio: createPortfolio({ db, quotesFor }),
    accounts: createAccounts({ db }),
  };
}
