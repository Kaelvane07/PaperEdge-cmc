interface GuideStep {
  target?: string;
  title: string;
  body: string;
  act?: string;
  click?: boolean;
  goto?: string;
  to?: string;
  fill?: { field: string; value: string };
}

const menu = (path: string) => `a[href="#${path}"]`;
const at = (name: string) => `[data-guide="${name}"]`;

export const GUIDES: Record<string, GuideStep[]> = {
  edge: [
    { target: at("edge-verdict"), title: "The verdict", body: "This trader chases big moves. Skill or luck?" },
    { target: at("edge-kpis"), title: "Luck probability", body: "Lower is better. Under 5% is real skill." },
    {
      target: at("trader-steady"),
      title: "Try another trader",
      body: "Same coins, calmer habits.",
      act: "Click Steady",
      click: true,
      goto: "compare",
    },
  ],
  compare: [
    { target: at("edge-verdict"), title: "Steady's verdict", body: "Same coins. A different answer." },
    {
      target: menu("/journal"),
      title: "See the trades",
      body: "Every trade lands in your journal.",
      act: "Click Journal in the menu",
      click: true,
      to: "/journal",
      goto: "journal",
    },
  ],
  journal: [
    { target: at("journal-trades"), title: "Your journal", body: "Every trade: entry, exit and profit." },
    {
      target: menu("/analytics"),
      title: "Find your leaks",
      body: "See what wins and what loses.",
      act: "Click Analytics in the menu",
      click: true,
      to: "/analytics",
      goto: "analytics",
    },
  ],
  analytics: [
    {
      target: at("analytics-time"),
      title: "When do you win?",
      body: "Results by hour and weekday.",
      act: "Click Time",
      click: true,
    },
    { target: at("analytics-tabs"), title: "Every angle", body: "Strategy, coin, mood and more." },
    {
      target: menu("/markets"),
      title: "Your turn to trade",
      body: "Practice money, real prices.",
      act: "Click Markets in the menu",
      click: true,
      to: "/markets",
      goto: "perp",
    },
  ],
  perp: [
    {
      target: 'tr[data-asset="c:ETH"]',
      title: "Pick a coin",
      body: "Live prices from CoinMarketCap.",
      act: "Click ETH",
      click: true,
      to: "/trade-market/c%3AETH",
    },
    {
      target: at("product-perp"),
      title: "Use leverage",
      body: "A perp can win when price rises or falls.",
      act: "Click Perp",
      click: true,
    },
    {
      target: at("side-long"),
      title: "Pick a side",
      body: "Long wins if the price rises.",
      act: "Click Long",
      click: true,
    },
    {
      target: at("place-order"),
      title: "Place the trade",
      body: "Practice money only.",
      act: "Click the green button",
      click: true,
    },
    {
      target: at("position-close"),
      title: "Your open trade",
      body: "Profit, entry and liquidation price, live.",
      act: "Click Close",
      click: true,
    },
    {
      target: at("close-all"),
      title: "Close it all",
      body: "Take the whole position off.",
      act: "Click 100%",
      click: true,
    },
    {
      target: menu("/portfolio"),
      title: "See your account",
      body: "Every trade adds up here.",
      act: "Click Portfolio in the menu",
      click: true,
      to: "/portfolio",
      goto: "portfolio",
    },
  ],
  portfolio: [
    {
      target: at("tab-history"),
      title: "Your history",
      body: "The trade you just closed is here.",
      act: "Click History",
      click: true,
    },
    { target: at("pf-tabs"), title: "Closed trade", body: "Entry, exit and profit, kept for you." },
    {
      target: at("kind-holdings"),
      title: "Your real coins",
      body: "A second kind of portfolio.",
      act: "Click Holdings",
      click: true,
      to: "/portfolio?view=holdings",
      goto: "holdings",
    },
  ],
  holdings: [
    {
      target: at("add-buy"),
      title: "Add a buy",
      body: "Track what you really own.",
      act: "Click Add a buy",
      click: true,
    },
    {
      target: at("buy-coin-sol"),
      title: "Pick a coin",
      body: "Any coin works.",
      act: "Click SOL",
      click: true,
    },
    {
      target: at("buy-date"),
      title: "Pick the date",
      body: "The price fills in with that day's close.",
    },
    {
      target: at("buy-qty"),
      title: "How much?",
      body: "Type a quantity, like 10.",
      fill: { field: "buy-qty", value: "10" },
    },
    {
      target: at("buy-save"),
      title: "Save it",
      body: "That's all it takes.",
      act: "Click Add buy",
      click: true,
    },
    { target: at("holdings-open"), title: "There it is", body: "Value and profit at live prices." },
    {
      target: menu("/backtest"),
      title: "Test an idea",
      body: "Before you risk money on it.",
      act: "Click Test in the menu",
      click: true,
      to: "/backtest",
      goto: "backtest",
    },
  ],
  backtest: [
    {
      target: at("sample-1"),
      title: "Ask the AI",
      body: "It tests ideas on years of real prices.",
      act: "Click Test a 50-day trend strategy",
      click: true,
    },
    { target: at("ai-result"), title: "The result", body: "The strategy vs just holding." },
    {
      target: at("sample-bot"),
      title: "Make it a bot",
      body: "Let it trade for you.",
      act: "Click the bot question",
      click: true,
    },
    {
      target: at("bot-start"),
      title: "Start the bot",
      body: "It trades practice money only.",
      act: "Click Start bot",
      click: true,
    },
    {
      target: at("bot-open"),
      title: "See it run",
      body: "Your bot lives in your portfolio.",
      act: "Click See it in Portfolio",
      click: true,
      to: "/portfolio?tab=bots",
      goto: "bot",
    },
  ],
  bot: [
    { target: at("bot-card"), title: "Your bots", body: "Rules, trades and a log of every action." },
    {
      target: menu("/backtest"),
      title: "Read a chart",
      body: "Spot the pattern before you trade.",
      act: "Click Test in the menu",
      click: true,
      to: "/backtest",
      goto: "scan",
    },
  ],
  scan: [
    {
      target: at("tab-scanner"),
      title: "Chart Scanner",
      body: "Reads real candles for you.",
      act: "Click Chart Scanner",
      click: true,
    },
    {
      target: at("scan-coin-eth"),
      title: "Pick a coin",
      body: "Any coin, stock token or gold.",
      act: "Click ETH",
      click: true,
    },
    {
      target: at("scan-run"),
      title: "Scan it",
      body: "Pattern, levels and outcomes.",
      act: "Click Scan ETH",
      click: true,
    },
    { target: at("scan-report"), title: "The report", body: "The chart now, and what could happen next." },
    { target: at("scan-chart"), title: "On the real chart", body: "Levels and outcomes on real candles." },
    {
      target: menu("/alerts"),
      title: "Never miss a setup",
      body: "Get told when a strategy lines up.",
      act: "Click Alerts in the menu",
      click: true,
      to: "/alerts",
      goto: "alerts",
    },
  ],
  alerts: [
    { target: at("alert-list"), title: "Alerts", body: "Price, stop and target, the moment it lines up." },
    {
      target: menu("/cmc"),
      title: "Behind it all",
      body: "Every number comes from CoinMarketCap.",
      act: "Click CMC data in the menu",
      click: true,
      to: "/cmc",
      goto: "cmc",
    },
  ],
  cmc: [
    {
      target: at("show-response"),
      title: "Real data",
      body: "See exactly what CMC sent.",
      act: "Click Show response",
      click: true,
    },
    { target: at("cmc-response"), title: "Straight from CMC", body: "Real data, not a mock." },
  ],
};
