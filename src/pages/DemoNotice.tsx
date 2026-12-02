import type { AppConfig } from "../lib/api";
import { PageHead } from "../components/ui";

export function DemoNotice({ config }: { config: AppConfig }) {
  const sample = !!config.noKey || import.meta.env.VITE_SAMPLE === "1";
  return (
    <article className="legal">
      <PageHead title="Demo notice" sub="Please read this before you use the demo." />
      <p className="legal-lead">
        PaperEdge is an independent project built for the CoinMarketCap "Build with CMC" hackathon. This is a demo with
        practice money. It isn't made, run or endorsed by CoinMarketCap.
      </p>

      <h2>Practice money only</h2>
      <p>
        Every trade, holding and bot here uses practice money. Nothing is bought or sold on any exchange, and no real
        money goes in or out. You must be 18 or older to use the demo.
      </p>

      <h2>Not financial advice</h2>
      <p>
        Nothing in PaperEdge is financial, investment or tax advice. Edge Check results, backtests, chart scans and AI
        answers describe the past and can be wrong. They don't predict what a market will do. Trading real money is high
        risk and you can lose all of it.
      </p>

      <h2>Where the data comes from</h2>
      <p>
        Prices, candles, funding, liquidations, Fear &amp; Greed and the other market data come from the CoinMarketCap
        API.
        {sample
          ? " In this copy they were recorded on one day and don't update, so they aren't current prices."
          : " They can be delayed, and CoinMarketCap averages prices across exchanges, so a real fill would differ."}
      </p>

      <h2>Your data</h2>
      <p>
        {sample
          ? "There are no accounts here. Your trades, holdings, bots and watches are saved only in this browser, and Reset demo deletes them. None of it is uploaded anywhere."
          : "A demo account needs no name, email or password. Its trades, holdings, bots and watches are saved in the database of the server running this copy."}{" "}
        {!sample &&
          config.aiProvider &&
          `Questions you ask the AI backtester are sent to ${config.aiProvider} to answer them. `}
        PaperEdge uses no ads or analytics trackers. Coin logos and currency flags load from CoinMarketCap's and
        GitHub's image servers, which see your IP address like any website you visit.
      </p>

      <h2>No warranty</h2>
      <p>
        The demo is provided as it is, for learning and for the hackathon judging. It may have bugs or stop working, and
        practice results don't carry over to real accounts.
      </p>
    </article>
  );
}
