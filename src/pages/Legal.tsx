import type { ReactNode } from "react";
import { Link, useParams } from "react-router-dom";
import { useSession, type AppConfig } from "../lib/api";
import { PageHead } from "../components/ui";
import { PageSkeleton } from "../components/Skeleton";
import { DemoNotice } from "./DemoNotice";

type Doc = { title: string; short: string; body: (c: AppConfig) => ReactNode };

const operator = (c: AppConfig) => c.operator.name || "[operator legal name]";
const contact = (c: AppConfig) => c.operator.email || "[contact email]";
const place = (c: AppConfig) => `${c.operator.address || "[registered address]"}, ${c.operator.country || "[country]"}`;
const countryNames = (codes: string[]) => {
  const names = new Intl.DisplayNames(["en"], { type: "region" });
  return codes.map((code) => names.of(code) ?? code).join(", ");
};
const doc = (slug: string, label: string) => <Link to={`/legal/${slug}`}>{label}</Link>;

export const DOCS: Record<string, Doc> = {
  terms: {
    title: "Terms of Service",
    short: "Terms",
    body: (c) => (
      <>
        <p className="legal-lead">
          These Terms are an agreement between you and {operator(c)} about using PaperEdge. Please read them. The short
          version: PaperEdge is a practice and education tool, not a broker or adviser; practice money isn't real;
          nothing here is financial advice; be honest and lawful in the community; and you can leave at any time.
        </p>

        <h2>1. Who we are and how to reach us</h2>
        <p>
          PaperEdge is provided by {operator(c)}, {place(c)} ("we", "us"). Contact: {contact(c)}.
          {c.operator.euRep && ` Our representative in the EU: ${c.operator.euRep}.`}
          {c.operator.ukRep && ` Our representative in the UK: ${c.operator.ukRep}.`}
        </p>

        <h2>2. Agreeing to these Terms</h2>
        <p>
          You agree to these Terms, the {doc("community", "Community rules")} and the {doc("ai", "AI notice")} when you
          create an account or use PaperEdge. The {doc("privacy", "Privacy notice")} explains how we use personal data,
          and the {doc("risk", "Risk disclosure")} explains the risks of trading. If we change these Terms in a way that
          matters, we'll show you the changes and ask you to accept them before you continue. If you don't accept, you
          can still export your data and delete your account.
        </p>

        <h2>3. Who can use PaperEdge</h2>
        <ul>
          <li>You must be at least 18 and legally able to enter into this agreement.</li>
          <li>
            You may not use PaperEdge if you are located in, or ordinarily resident in, a country or region where we
            don't offer it, or if you are on a government sanctions list, or act for someone who is.
            {c.availability?.blocked.length
              ? ` We currently don't offer PaperEdge in: ${countryNames(c.availability.blocked)}, or in the Crimea, Donetsk and Luhansk regions of Ukraine.`
              : " We block countries and regions under comprehensive sanctions."}
          </li>
          <li>Don't use a VPN or other tools to get around these limits.</li>
          <li>
            Some features, such as public theses, are only available in some countries
            {c.availability?.theses ? ` (currently: ${countryNames(c.availability.theses)})` : ""}. Using a feature
            where it's offered doesn't mean it's legal where you are; that is your responsibility.
          </li>
          <li>One account per person. Accounts are personal and can't be sold or transferred.</li>
        </ul>

        <h2>4. What PaperEdge is, and what it isn't</h2>
        <p>
          PaperEdge is software for journaling your own trades, learning, simulated ("paper") trading, backtesting
          trading rules on past prices, AI-assisted research, and discussion with other users.
        </p>
        <p>
          PaperEdge is <b>not</b> a broker, exchange, dealer, bank, investment adviser, commodity trading adviser,
          portfolio manager, fund or signal service. We don't take orders for real assets, hold or move your money or
          crypto, connect to a brokerage account, or trade for you. We don't offer copy-trading or automatic trading.
        </p>

        <h2>5. Your account</h2>
        <p>
          New accounts are created with Google sign-in, which confirms your email address. One person, one account:
          don't make accounts for someone else, share an account, or create extra accounts to get around limits,
          rankings or a ban. We may close duplicate or fake accounts. Keep your Google account and any password you set
          secure. You're responsible for what happens under your account; tell us at once if you think someone else has
          used it. Accounts made with a username and password before Google sign-in have no password reset, so link
          Google in Settings or keep that password safe.
        </p>

        <h2>6. Practice money</h2>
        <p>
          Practice money and practice results have no monetary value. They can't be bought, sold, transferred,
          withdrawn, redeemed or exchanged for anything, including prizes. Simulated trading leaves out important parts
          of real trading (see the {doc("risk", "Risk disclosure")}). We may correct practice balances or positions
          affected by a data or software error, and you can reset your practice account at any time.
        </p>

        <h2>7. No financial advice</h2>
        <p>
          Nothing on PaperEdge is personal financial, investment, legal or tax advice, or a recommendation to buy, sell
          or hold anything. That includes AI answers, backtest results, statistics, labels such as "Held up recently",
          automatic trade reviews, theses, rankings, share links and anything other users post. We don't know your
          finances, goals or risk tolerance. Decisions you make with real money are yours. Consider talking to a
          licensed professional where you live.
        </p>

        <h2>8. AI features</h2>
        <p>
          The Backtest page includes an AI research assistant powered by a large language model from our AI provider,
          currently {aiName(c)}. It can look up market data and run backtests for you. It can be wrong, incomplete or
          out of date, and it can't see your account, portfolio or journal. You choose to send each message to that
          provider, and you must not send personal information about yourself or others in it. Use is limited by a
          monthly AI credit, which has no cash value, can't be bought, sold or carried over, and may change. Details are
          in the {doc("ai", "AI notice")}.
        </p>

        <h2>9. Market data and third-party content</h2>
        <p>
          Prices, charts, logos and other market information come from third parties, currently CoinMarketCap. They may
          be delayed, incomplete, wrong or unavailable, and some markets may be added or removed at any time. Right now
          PaperEdge only offers crypto-assets, including tokens that track stocks, ETFs or gold (the RWA tab). A
          tokenized stock is not the stock, and practising with one here is not the same as owning either. You may only
          use market data inside PaperEdge for your own personal use: don't copy, scrape, redistribute or resell it.
          Names and marks belong to their owners and don't imply any endorsement.
        </p>

        <h2>10. Community, theses and messages</h2>
        <ul>
          <li>
            You must follow the {doc("community", "Community rules")}. You are responsible for what you post, and for
            any licence, registration or disclosure the law where you live requires for it.
          </li>
          <li>
            A thesis is public. The entry price is set by our server at the moment you post, and its result is tracked
            automatically. Theses can't be deleted after a short window, so track records stay honest.
          </li>
          <li>
            <b>Paid or sponsored theses are not allowed</b>, and you must disclose whether you hold the asset. Theses
            are limited to established assets and to a few per day.
          </li>
          <li>
            Private messages are private from other users but aren't end-to-end encrypted. See the Privacy notice.
          </li>
        </ul>

        <h2>11. Share links</h2>
        <p>
          You can create a public link to a snapshot of your practice portfolio or a backtest result, with your own
          note. Anyone with the link can see it, and it can be shared anywhere, including on other platforms, where
          copies may remain after you delete it. The numbers come from our server and can't be edited; dollar amounts
          are hidden unless you choose to show them. Your note must follow the Community rules. Shared results are
          simulated or historical, and you must not present them as real trading results or as advice.
        </p>

        <h2>12. Your content</h2>
        <p>
          You keep ownership of what you post. You give us a worldwide, non-exclusive, royalty-free licence to host,
          store, copy, display and distribute it within PaperEdge and through share links you create, only as needed to
          run, secure and improve the service. The licence ends when the content is deleted, except for content already
          shared by others, limited backups, and records we must keep by law. If you send us feedback or ideas, we may
          use them without owing you anything.
        </p>

        <h2>13. What you must not do</h2>
        <ul>
          <li>Break the law, or use PaperEdge for fraud, market manipulation, pump-and-dump schemes or scams.</li>
          <li>Promote financial products or services for payment, or solicit money, investments or account access.</li>
          <li>
            Impersonate anyone, including us or a licensed professional, or pretend to be licensed when you're not.
          </li>
          <li>Access other people's accounts or data, or try to.</li>
          <li>
            Probe, scan, attack, overload or disrupt the service, get around rate or usage limits, or use bots, scrapers
            or other automated access without our written permission.
          </li>
          <li>Reverse engineer the service except where the law allows it.</li>
          <li>Create multiple accounts to get around limits, blocks or suspensions.</li>
          <li>Post illegal content or anything that breaks the Community rules.</li>
        </ul>
        <p>
          Found a security problem? Tell us privately at {contact(c)}. Please don't test it on other people's accounts.
        </p>

        <h2>14. Moderation, suspension and appeals</h2>
        <p>
          We may remove or hide content, limit features, or suspend or close accounts that break these Terms, the
          Community rules or the law, or that put others at risk. When we remove your content we'll tell you what and
          why, unless the law or safety prevents it. You can appeal for free within 6 months; a person will review it.
          How to report and appeal is set out in {doc("notices", "Reports, copyright and appeals")}.
        </p>

        <h2>15. Price</h2>
        <p>
          PaperEdge is free. There are no paid plans, subscriptions or purchases, and practice money is never for sale.
        </p>

        <h2>16. Our service and rights</h2>
        <p>
          PaperEdge, its software, design and content (other than yours and third-party data) belong to us or our
          licensors. We give you a personal, revocable, non-transferable right to use it under these Terms. We may
          change, add or remove features. If we remove something important you've paid for, we'll tell you in advance
          and offer a fair remedy.
        </p>

        <h2>17. Availability</h2>
        <p>
          We use reasonable care and skill, but PaperEdge may be interrupted, slow, inaccurate or unavailable, including
          for maintenance, outages at our providers or data sources, or events outside our control. Keep your own copy
          of anything important: use the export in Settings.
        </p>

        <h2>18. Disclaimers</h2>
        <p>
          As far as the law allows, PaperEdge is provided "as is" and "as available", without promises that it will be
          accurate, complete, uninterrupted or fit for a particular purpose, and we don't guarantee any results from
          using it. Some places don't allow these disclaimers, so they may not all apply to you.
        </p>

        <h2>19. Limits on our responsibility</h2>
        <p>
          As far as the law allows, we aren't responsible for: losses from trading or investment decisions you make;
          reliance on simulated, historical, AI-generated or third-party information; other users' content or conduct;
          indirect or consequential losses, or loss of profits, data or opportunity; or anything we couldn't reasonably
          foresee or control. As far as the law allows, our total responsibility to you for any claim is limited to the
          greater of what you paid us in the 12 months before the claim and USD 100.
        </p>
        <p>
          Nothing in these Terms limits responsibility that can't be limited by law, such as for fraud, or for death or
          personal injury caused by negligence, or your statutory rights as a consumer. If you are a consumer in the EU
          or UK, we're responsible for foreseeable loss caused by our breach of these Terms or failure to use reasonable
          care.
        </p>

        <h2>20. If you cause a claim against us</h2>
        <p>
          If you use PaperEdge for business purposes, or where the law otherwise allows, you agree to cover reasonable
          losses and costs we incur because of a third-party claim arising from your content or your breach of these
          Terms or the law. This doesn't apply to consumers where the law doesn't allow it.
        </p>

        <h2>21. Leaving and closing accounts</h2>
        <p>
          You can delete your account at any time in Settings; it is removed from the live database straight away. We
          may suspend or close an account for a serious or repeated breach, for legal reasons, or to protect others.
          Except in urgent cases or where the law prevents it, we'll explain why and give you reasonable notice and a
          chance to export your data. Sections that by their nature should continue (such as 12, 18 to 20 and 22 to 24)
          do.
        </p>

        <h2>22. Disputes</h2>
        <p>
          Please contact us first at {contact(c)}; most problems can be solved quickly. These Terms are governed by the
          law of {c.operator.country || "[country]"}, but you keep any mandatory consumer protection of the place where
          you live.
        </p>
        <ul>
          <li>
            <b>EU and UK consumers</b> can bring proceedings in the courts where they live, and use an approved
            alternative or out-of-court dispute body.
          </li>
          <li>
            <b>US residents</b>: except for claims in small claims court and requests for injunctions to protect
            intellectual property, any dispute will be resolved by binding individual arbitration administered by the
            American Arbitration Association under its Consumer Arbitration Rules, and not in a class or representative
            action. You can opt out of this arbitration clause by emailing {contact(c)} within 30 days of first
            accepting these Terms, with your username and a clear statement that you opt out.
          </li>
          <li>
            Elsewhere, the courts of {c.operator.country || "[country]"} have jurisdiction, without removing any right
            you have to sue where you live.
          </li>
        </ul>

        <h2>23. Sanctions and export laws</h2>
        <p>
          You must comply with applicable sanctions and export laws. We may block access, end accounts or refuse service
          where those laws require it.
        </p>

        <h2>24. General</h2>
        <p>
          These Terms and the documents they mention are the whole agreement between us about PaperEdge. If a part can't
          be enforced, the rest still applies. If we don't enforce something straight away, we can still do so later.
          You can't transfer these Terms; we may transfer them to a company that takes over PaperEdge, without reducing
          your rights. We aren't responsible for delays caused by events outside our reasonable control. Where the law
          requires a version in your language (for example Indonesian), that version applies; otherwise the English
          version applies.
        </p>
      </>
    ),
  },

  privacy: {
    title: "Privacy Notice",
    short: "Privacy",
    body: (c) => (
      <>
        <p className="legal-lead">
          This notice explains what personal data PaperEdge uses, why, who receives it, how long we keep it, and your
          rights. We don't sell your data, show ads, or use analytics or tracking cookies.
        </p>

        <h2>1. Who is responsible</h2>
        <p>
          {operator(c)}, {place(c)}, is the controller of your personal data. Contact: {contact(c)}.
          {c.operator.euRep && ` EU representative: ${c.operator.euRep}.`}
          {c.operator.ukRep && ` UK representative: ${c.operator.ukRep}.`}
        </p>

        <h2>2. What we use, why, and on what legal basis</h2>
        <div className="table-wrap">
          <table className="table legal-table">
            <thead>
              <tr>
                <th>Data</th>
                <th>Why</th>
                <th>Legal basis (EU/UK)</th>
              </tr>
            </thead>
            <tbody>
              <tr>
                <td>Username, password (stored only as a one-way hash), sign-in sessions</td>
                <td>Your account and keeping it secure</td>
                <td>Contract</td>
              </tr>
              <tr>
                <td>
                  If you use Continue with Google: your Google email address and an account id from our sign-in
                  provider. Never shown to other people.
                </td>
                <td>Logging you in with Google, and contacting you about your account</td>
                <td>Contract</td>
              </tr>
              <tr>
                <td>Which version of the Terms you accepted, and when</td>
                <td>Proof of agreement</td>
                <td>Legal obligation, legitimate interests</td>
              </tr>
              <tr>
                <td>Practice balance, orders, positions, closed trades, strategy names and notes on trades</td>
                <td>The paper trading you ask for</td>
                <td>Contract</td>
              </tr>
              <tr>
                <td>Posts, theses, replies, likes, follows, blocks and private messages</td>
                <td>The community features you choose to use</td>
                <td>Contract</td>
              </tr>
              <tr>
                <td>Share links: the snapshot and your note</td>
                <td>Showing what you choose to share</td>
                <td>Contract</td>
              </tr>
              <tr>
                <td>Reports you send or receive, moderation decisions and notices</td>
                <td>Keeping the community safe, legal duties</td>
                <td>Legitimate interests, legal obligation</td>
              </tr>
              <tr>
                <td>AI messages and answers (see section 5), and a daily count of how many you've sent</td>
                <td>The AI assistant, and fair-use limits</td>
                <td>Contract, your consent to send each message</td>
              </tr>
              <tr>
                <td>IP address and the country it suggests</td>
                <td>Preventing abuse, rate limits, and offering the service only where we're allowed to</td>
                <td>Legitimate interests, legal obligation</td>
              </tr>
            </tbody>
          </table>
        </div>
        <p>
          We don't ask for your real name, email, phone, ID or payment details today, and we don't use your data for
          automated decisions that have legal or similarly significant effects on you.
        </p>

        <h2>3. Data kept only in your browser</h2>
        <p>
          Your journal, imported trades, journal notes, screenshots, journal settings and fee settings stay in your
          browser's storage and aren't uploaded to us. Anyone with access to that browser profile can see them, and
          logging out doesn't erase them. Clear them from your browser, or use Settings.
        </p>

        <h2>4. What other people can see</h2>
        <ul>
          <li>
            Public: your username, join date, posts, theses and their tracked results, replies, follower counts and
            follow lists.
          </li>
          <li>Anyone with the link: share links you create, including your username and note.</li>
          <li>
            Attachments and comments: if you attach a share link to a post, everyone who can see the post sees its
            headline numbers (percentages, never amounts). Comments on share links are public, like replies. You can
            turn comments and attaching off on each post or link, or delete it.
          </li>
          <li>
            Private: your portfolio, orders and trades (unless you share them), messages (only you and the other
            person), blocks and reports.
          </li>
        </ul>

        <h2>5. The AI assistant</h2>
        <p>
          Only if you tick the box and send a message: your message, your earlier messages in that chat, the market and
          timeframe on screen, your fee setting, strategies shown on screen, and the market data and backtest results
          the assistant looks up are sent to our AI provider, currently {aiName(c)}, to produce an answer. Your
          username, password, journal, portfolio and private messages are not sent. The provider processes this for us
          under its business API terms, which don't allow it to train models on this data, and keeps it for a limited
          time (up to 30 days for abuse monitoring) under its own retention policy. If we change provider, we update
          this notice. Our server keeps your conversation only in memory while the answer is being prepared and for up
          to 15 minutes after; your browser keeps the visible chat until you leave the page. Don't include personal
          information in your messages.
        </p>

        <h2>5a. Strategy alerts, Telegram and email</h2>
        <p>
          If you watch a strategy, we store it, the markets you picked and the alerts it raises (the newest 200) with
          your account. If you connect Telegram, we store your Telegram chat id and first name so our bot can message
          you, and Telegram, operated by Telegram Messenger Inc., receives the alert text (market, direction, price and
          strategy name). Disconnect on the Alerts page or send /stop to the bot, and we delete the chat id at once. If
          you turn on email alerts, we send them to the email address your Google sign-in gave us, through our email
          provider (Resend, Inc., in the United States), which receives your address and the alert text. At most 30 a
          day. Turn them off on the Alerts page at any time. Deleting your account deletes all of this.
        </p>

        <h2>6. Who receives data</h2>
        <ul>
          <li>
            Our hosting, security (content delivery and attack protection), database and email providers, who process
            data only on our instructions.
          </li>
          <li>Our AI provider, currently {aiName(c)}, for AI messages you choose to send (section 5).</li>
          <li>Telegram, for alerts, only if you connect it (section 5a).</li>
          <li>Our email provider (Resend), for email alerts, only if you turn them on (section 5a).</li>
          <li>
            If you use Continue with Google: Google, which confirms who you are, and Supabase, Inc., which runs that
            sign-in for us and keeps a login record (your email, name and Google account id) on our instructions. We
            never receive your Google password.
          </li>
          <li>
            Your browser loads coin logos directly from CoinMarketCap (and flag images from GitHub Pages
            {c.logos ? ", plus logos from TradingView and Financial Modeling Prep" : ""}), so those providers receive
            your IP address and browser details. Our server gets market data from CoinMarketCap without sending your
            identity; it fetches prices and history for the coins you open, but never your username or account.
          </li>
          <li>Authorities, courts or others where the law requires, or to protect people's safety or our rights.</li>
          <li>A buyer or successor, if PaperEdge is sold or reorganised, under this notice.</li>
        </ul>

        <h2>7. International transfers</h2>
        <p>
          Our providers may process data outside your country, including in the United States and Singapore. Where the
          law requires, we use safeguards such as the European Commission's standard contractual clauses or the UK
          addendum, and choose providers with appropriate security.
        </p>

        <h2>8. How long we keep data</h2>
        <ul>
          <li>Account, practice and community data: until you delete it or your account.</li>
          <li>
            Sign-in sessions: 14 days. AI conversations on our server: up to 15 minutes. IP addresses for rate limits:
            in memory only, minutes to hours.
          </li>
          <li>
            Moderation records and Terms agreements: as long as needed to handle disputes and meet legal duties, then
            deleted.
          </li>
          <li>Backups: overwritten on a rolling basis; deleted data can remain in backups until then.</li>
        </ul>
        <p>
          Deleting your account removes your data from the live database straight away, including your messages in both
          inboxes and your share links. Copies others made of public content, and links already shared on other
          platforms, aren't under our control.
        </p>

        <h2>9. Your rights</h2>
        <p>
          You can export all your server data and delete your account yourself in Settings. For anything else, email{" "}
          {contact(c)}. We may need to confirm it's you. We won't treat you differently for using your rights.
        </p>
        <ul>
          <li>
            <b>EU, EEA and UK:</b> access, correction, deletion, restriction, portability, objection to processing based
            on legitimate interests, and withdrawal of consent at any time. You can complain to your data protection
            authority. We respond within one month, extendable where the law allows.
          </li>
          <li>
            <b>US states with privacy laws</b> (such as California, Virginia, Colorado and others): know, access,
            correct, delete and port your data, and opt out of sale, sharing for targeted advertising, and profiling. We
            don't sell or share personal data for advertising. You may use an authorised agent and appeal our decision
            by emailing us. We respond within 45 days.
          </li>
          <li>
            <b>Indonesia (UU PDP) and other countries:</b> the rights your local law gives you, which we'll honour on
            request.
          </li>
        </ul>

        <h2>10. Cookies and browser storage</h2>
        <p>
          We use one strictly necessary cookie to keep you signed in, and browser storage for your journal and settings.
          No advertising or analytics cookies, so there's nothing to opt in to. If that changes, we'll ask first.
        </p>

        <h2>11. Security</h2>
        <p>
          Passwords are hashed with a slow, salted function; sessions use secure, HttpOnly cookies; access is restricted
          and abuse is rate-limited. No service is perfectly secure. If a breach is likely to put your rights at risk,
          we'll tell you and the authorities within the deadlines the law sets.
        </p>

        <h2>12. Age</h2>
        <p>PaperEdge is only for adults. If you think a child has an account, tell us and we'll delete it.</p>

        <h2>13. Changes</h2>
        <p>We'll update this notice when what we do changes, and tell you about important changes before they apply.</p>
      </>
    ),
  },

  risk: {
    title: "Risk Disclosure",
    short: "Risk",
    body: () => (
      <>
        <p className="legal-lead">
          PaperEdge lets you practice and test ideas without risking money. Real trading is different, and most people
          who trade leveraged products lose money. Please read this before you act on anything you learn here.
        </p>
        <h2>Trading is high risk</h2>
        <p>
          Crypto-assets, stocks, forex, commodities and derivatives can lose value quickly and unpredictably. They are
          not suitable for everyone. Only risk money you can afford to lose completely, and never borrow to trade.
        </p>
        <h2>Crypto-assets</h2>
        <p>
          Crypto-assets are highly volatile, mostly unregulated, and exposed to hacks, fraud, exchange failures, sudden
          rule changes and the loss of private keys. They may be illegal or restricted where you live. You may not be
          protected by any compensation scheme.
        </p>
        <h2>Tokenized stocks and gold (RWA)</h2>
        <p>
          The RWA tab shows tokens, issued by companies such as xStocks (Backed) and Ondo, that aim to track a stock,
          ETF or gold. Prices are the token's price on CoinMarketCap, not the stock exchange's. Tokens trade around the
          clock, so while the real market is closed their price can drift away from it and jump when it reopens; thin
          tokens can sit above or below the real price for long periods. Holding the real token can depend on the issuer
          and its custodian staying solvent, may not give you shareholder rights, and is often not offered to people in
          some countries, including the United States. Price history only starts when each token launched, so backtests
          on them are short.
        </p>
        <h2>Leverage, perpetual futures and options</h2>
        <p>
          Leverage multiplies both gains and losses: at 10x, a 10% move against you can wipe out your position.
          Perpetual futures charge or pay funding every few hours and can be liquidated after a small move. Bought
          options can expire worthless. Sold (written) options can lose far more than the premium received. In real
          markets, losses can exceed the money in your account.
        </p>
        <h2>The simulator is simplified</h2>
        <ul>
          <li>
            Prices are CoinMarketCap's average across exchanges, not any one exchange's price. They refresh every 1 to 5
            minutes depending on our data plan, and every few seconds for markets with open positions or on screen when
            the live stream is on. Between refreshes, orders use the last price.
          </li>
          <li>
            There is no order book. Market orders fill 0.1% worse than the CoinMarketCap price to stand in for the
            spread, and fills ignore depth, queue position, outages and your own effect on prices.
          </li>
          <li>
            <b>Funding on perpetual futures is an estimate</b>: every 8 hours, positions pay or earn the latest funding
            rate CoinMarketCap reports across perpetual markets, weighted by open interest. Where no rate is available
            it falls back to a fixed 0.01%, paid by longs to shorts. Real venues charge their own rate on their own
            schedule.
          </li>
          <li>Option prices are calculated from recent volatility. They aren't real exchange prices.</li>
          <li>Margin, liquidation, fees, leverage limits and expiry differ from real venues.</li>
          <li>
            Orders checked while the server was off use candles, which can miss moves inside a candle and differ from
            what really happened.
          </li>
          <li>Some simulated products are illegal or unavailable where you live.</li>
        </ul>
        <h2>Backtests and statistics</h2>
        <p>
          Backtests apply rules to past prices with hindsight and simplified fills. Testing many variants will find ones
          that look good by luck ("overfitting"). Labels such as "Held up recently" describe the past only. A small
          number of trades proves little. Daily history goes back years, but hourly and shorter history only covers
          about the last month, so intraday backtests are short and easily misleading. Backtests leave out funding. Past
          and simulated results don't predict or guarantee future results.
        </p>
        <h2>AI answers</h2>
        <p>
          The AI assistant can make mistakes, misread data, or sound confident when it's wrong. It doesn't know your
          situation and isn't a licensed adviser. Check anything important yourself.
        </p>
        <h2>Other people's theses and share links</h2>
        <p>
          Theses, rankings and shared results are not recommendations. Their authors may hold the asset, be wrong, be
          lucky, or be dishonest. Tracked moves exclude fees and don't mean anyone actually traded. Never send money to,
          or follow trading instructions from, someone you met online.
        </p>
        <h2>If trading feels out of control</h2>
        <p>
          Chasing losses, trading to recover money, hiding trades or feeling unable to stop are warning signs of
          gambling harm. Stop, talk to someone you trust, and contact a local gambling or mental health helpline.
        </p>
      </>
    ),
  },

  community: {
    title: "Community Rules",
    short: "Rules",
    body: (c) => (
      <>
        <p className="legal-lead">
          The community is for learning from each other honestly. These rules apply to posts, theses, replies, profiles,
          messages and share-link notes.
        </p>
        <h2>Be honest about what you post</h2>
        <ul>
          <li>Say whether a thesis is education or your personal opinion, and separate facts from opinions.</li>
          <li>Disclose whether you hold, or plan to hold, what you're writing about.</li>
          <li>
            Never promise profit, call anything "risk-free" or "guaranteed", or present simulated results as real.
          </li>
          <li>Don't claim to be licensed or qualified if you're not.</li>
        </ul>
        <h2>No paid promotion and no advice for others</h2>
        <ul>
          <li>
            Don't post about anything you've been paid, rewarded or given free tokens to promote, and don't post
            affiliate, referral or sponsored links.
          </li>
          <li>
            Don't tell specific people what to buy or sell with their money, sell signals or courses, or offer to manage
            anyone's money. Doing that can require a licence, and it isn't allowed here either way.
          </li>
          <li>Theses are limited to established assets, and to a few per day.</li>
        </ul>
        <h2>Attached results and comments</h2>
        <ul>
          <li>
            You can only attach your own portfolio or backtest. Its numbers come from our server, so don't describe them
            as anything other than practice money or past data.
          </li>
          <li>
            Comments on posts, portfolios and backtests follow these rules, are capped per day, and can be reported.
            Authors can turn comments off.
          </li>
        </ul>
        <h2>Never</h2>
        <ul>
          <li>Pump-and-dump, coordinate trading, spread false or misleading information, or manipulate a market.</li>
          <li>Ask for money, investments, passwords, seed phrases, account access or personal details.</li>
          <li>Post scams, malware, phishing links or spam.</li>
          <li>Harass, threaten, bully, dox or impersonate anyone.</li>
          <li>
            Post hate, violent extremism, sexual content, content involving minors, or content encouraging self-harm.
          </li>
          <li>Share others' private information, or work you don't have the right to share.</li>
          <li>Break the law where you or the people you're talking to live.</li>
        </ul>
        <h2>What we do</h2>
        <ul>
          <li>Anyone can use Report on a profile, post, reply, message or share link, and Block to stop contact.</li>
          <li>
            Depending on how serious it is, we may remove content, limit features, or suspend or close accounts. Serious
            harm, scams and illegal content can lead to immediate suspension and, where the law requires, a report to
            the authorities.
          </li>
          <li>When we remove your content, we tell you what and why, and you can appeal (see below).</li>
        </ul>
        <h2>Reports and appeals</h2>
        <p>
          How to report illegal content or copyright infringement, and how to appeal a decision, is in{" "}
          {doc("notices", "Reports, copyright and appeals")}. Questions: {contact(c)}.
        </p>
      </>
    ),
  },

  ai: {
    title: "AI Notice",
    short: "AI",
    body: (c) => (
      <>
        <p className="legal-lead">
          PaperEdge's Ask AI is an AI system. This page explains what it is, what it can and can't do, and what happens
          to what you send it.
        </p>
        <h2>What it is</h2>
        <p>
          Ask AI uses a large language model from our AI provider, currently {aiName(c)}. It answers in plain language
          and can use tools we built: search markets, check current prices, read recent candles, compute statistics over
          price history, and run backtests of trading rules, all on the same CoinMarketCap data as the rest of the app.
          Every result card it produces comes from our backtester, not from the model's imagination, and you can open
          and change its settings.
        </p>
        <h2>What it can't do</h2>
        <ul>
          <li>It can't see your account, portfolio, journal, messages or anyone else's data.</li>
          <li>It can't place trades, move money, or change anything in your account.</li>
          <li>It isn't a licensed adviser and doesn't know your finances, goals or risk tolerance.</li>
          <li>
            It's limited per message (a few tool steps and backtests) and by a monthly AI credit: each answer uses
            credit according to how much work it took, and what's left is shown on screen. It may stop early or give a
            partial answer.
          </li>
        </ul>
        <h2>It can be wrong</h2>
        <p>
          AI can misread data, make up details, or sound confident when it's wrong. Backtests describe the past only.
          Check anything that matters, and never treat an answer as financial advice or a prediction.
        </p>
        <h2>Your data</h2>
        <p>
          Nothing is sent until you tick the box and send a message. What is sent, who receives it and how long it's
          kept is in section 5 of the {doc("privacy", "Privacy notice")}. Don't include personal information in your
          messages.
        </p>
        <h2>Problems</h2>
        <p>
          If an answer is harmful, offensive or clearly wrong, email {contact(c)} with what you asked and when. We
          review reports and adjust the assistant's instructions and limits.
        </p>
      </>
    ),
  },

  notices: {
    title: "Reports, Copyright and Appeals",
    short: "Reports",
    body: (c) => (
      <>
        <p className="legal-lead">
          How to tell us about illegal content or copyright infringement, how we decide, and how to appeal a decision.
        </p>
        <h2>Reporting content</h2>
        <p>
          Signed in: use Report on the profile, post, reply, message or share link. Anyone, signed in or not, can email{" "}
          {contact(c)} with:
        </p>
        <ul>
          <li>the exact link (URL) of the content;</li>
          <li>why you believe it's illegal or breaks our rules, with as much detail as you can;</li>
          <li>your name and email (not required for reports about child sexual abuse material);</li>
          <li>a statement that you believe in good faith that your report is accurate and complete.</li>
        </ul>
        <p>
          We'll confirm we received it, review it promptly and carefully (a person makes the decision), and tell you
          what we decided. Knowingly false or abusive reports may lead to us ignoring your future reports.
        </p>

        <h2>Copyright (including US DMCA notices)</h2>
        <p>
          If you believe content on PaperEdge infringes your copyright, send a notice to our designated agent
          {c.operator.copyrightAgent ? `: ${c.operator.copyrightAgent}` : ` at ${contact(c)}`}, including:
        </p>
        <ol>
          <li>your physical or electronic signature;</li>
          <li>identification of the copyrighted work;</li>
          <li>the link to the material you say infringes it;</li>
          <li>your address, phone number and email;</li>
          <li>
            a statement that you believe in good faith the use isn't authorised by the owner, its agent or the law;
          </li>
          <li>
            a statement, under penalty of perjury, that the notice is accurate and you are the owner or authorised to
            act for them.
          </li>
        </ol>
        <p>
          <b>Counter-notice:</b> if your content was removed and you believe it was a mistake or you have the right to
          use it, send us your signature, the removed content's link, a statement under penalty of perjury that you
          believe it was removed by mistake or misidentification, your name, address and phone number, and your consent
          to the jurisdiction of the federal court for your address (or, outside the US, any place where we may be
          found) and to accept service from the person who sent the notice. We may restore it after 10 to 14 business
          days unless they tell us they've filed a court action.
        </p>
        <p>We close the accounts of repeat infringers in appropriate circumstances.</p>

        <h2>When we act</h2>
        <p>
          If we remove or restrict your content or account, we tell you in the app: what was affected, the reason, and
          the rule or law it broke, unless the law or someone's safety prevents us from saying.
        </p>

        <h2>Appeals</h2>
        <p>
          You can appeal any decision, about your content or about a report you made, for free within 6 months. Email{" "}
          {contact(c)} with the link and why you think we got it wrong. A person who wasn't involved in the original
          decision reviews it, and we tell you the outcome and our reasons without undue delay. In the EU you may also
          use a certified out-of-court dispute settlement body, and anyone can go to court.
        </p>

        <h2>Requests from authorities</h2>
        <p>
          We respond to valid legal orders from authorities where the law requires, disclose only what is necessary, and
          tell the affected person unless the law prevents it.
        </p>
      </>
    ),
  },
};

const aiName = (c: AppConfig) =>
  c.aiProvider === "OpenAI" ? "OpenAI" : c.aiProvider === "Anthropic" ? "Anthropic, PBC" : "OpenAI or Anthropic";

export default function Legal() {
  const { doc: slug = "terms" } = useParams();
  const { config, ready } = useSession();
  if (!ready) return <PageSkeleton />;
  const page = Object.hasOwn(DOCS, slug) ? DOCS[slug] : DOCS.terms;
  const c: AppConfig = config ?? {
    isPublic: false,
    social: true,
    legalVersion: "",
    logos: false,
    operator: { name: "", email: "", address: "", country: "" },
  };
  if (c.demo) return <DemoNotice config={c} />;
  return (
    <article className="legal">
      <PageHead title={page.title} sub={c.legalVersion && `Version ${c.legalVersion}`} />
      <nav className="seg scroll legal-nav" aria-label="Legal documents">
        {Object.entries(DOCS).map(([key, d]) => (
          <Link key={key} to={`/legal/${key}`} className={page === d ? "on" : ""}>
            {d.short}
          </Link>
        ))}
      </nav>
      {page.body(c)}
    </article>
  );
}
