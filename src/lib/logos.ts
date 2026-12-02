import { create } from "zustand";
import { ApiError, api } from "./api";

const TV = "https://s3-symbol-logo.tradingview.com/";
const tv = (slug: string) => `${TV}${slug}.svg`;
const cmc = (id: number | string) => `https://s2.coinmarketcap.com/static/img/coins/128x128/${id}.png`;
const flag = (code: string) =>
  `https://hatscripts.github.io/circle-flags/flags/${code === "EU" ? "european_union" : code.toLowerCase()}.svg`;
const fmp = (ticker: string) => `https://financialmodelingprep.com/image-stock/${encodeURIComponent(ticker)}.png`;

const COMPANY: Record<string, string> = {
  NVDA: "nvidia",
  AAPL: "apple",
  MSFT: "microsoft",
  GOOGL: "alphabet",
  GOOG: "alphabet",
  AMZN: "amazon",
  META: "meta-platforms",
  TSLA: "tesla",
  AVGO: "broadcom",
  TSM: "taiwan-semiconductor",
  AMD: "advanced-micro-devices",
  NFLX: "netflix",
  PLTR: "palantir",
  COIN: "coinbase",
  MSTR: "microstrategy",
  HOOD: "robinhood",
  SPY: "spdr-sandp500-etf-tr",
  QQQ: "invesco",
  "BRK-B": "berkshire-hathaway",
  BRKB: "berkshire-hathaway",
  JPM: "jpmorgan-chase",
  V: "visa",
  INTC: "intel",
  CRCL: "circle",
  PYPL: "paypal",
  ORCL: "oracle",
  UBER: "uber",
  DIS: "walt-disney",
  GME: "gamestop",
  MU: "micron-technology",
  ARM: "arm",
  RDDT: "reddit",
  NKE: "nike",
  MCD: "mcdonalds",
  KO: "coca-cola",
  WMT: "walmart",
  "7203.T": "toyota",
  "0700.HK": "tencent",
  TENCENT: "tencent",
  HK0700: "tencent",
  "D05.SI": "dbs",
  OPENAI: "openai",
  SAMSUNG: "samsung",
  "BBCA.JK": "bank-central-asia",
  "BBRI.JK": "bank-rakyat-indonesia",
  "BMRI.JK": "bank-mandiri",
  "ASII.JK": "astra-international",
};

const LISTED_AS: Record<string, string> = {
  SKHYNIX: "000660.KS",
  HYUNDAI: "005380.KS",
  NAVER: "035420.KS",
  HK1810: "1810.HK",
  MEITUAN: "3690.HK",
  KUAISHOU: "1024.HK",
  POPMART: "9992.HK",
  BYD: "1211.HK",
};

const COUNTRY: Record<string, string> = {
  USD: "US",
  EUR: "EU",
  GBP: "GB",
  JPY: "JP",
  AUD: "AU",
  NZD: "NZ",
  CAD: "CA",
  CHF: "CH",
  SGD: "SG",
  IDR: "ID",
  HKD: "HK",
  CNH: "CN",
  CNY: "CN",
  MXN: "MX",
  ZAR: "ZA",
  SEK: "SE",
  NOK: "NO",
  TRY: "TR",
  MYR: "MY",
  INR: "IN",
  KRW: "KR",
  BRL: "BR",
};

const NAMED: [RegExp, string][] = [
  [/^(XAU|GOLD$|GC$|MGC$)/, "metal/gold"],
  [/^(XAG|SILVER$|SI$|SIL$)/, "metal/silver"],
  [/^(XPT|PLATINUM$|PL$)/, "metal/platinum"],
  [/^(XPD|PALLADIUM$|PA$)/, "metal/palladium"],
  [/^(COPPER|XCU|HG$)/, "metal/copper"],
  [/^(NATGAS|XNG|NG$)/, "natural-gas"],
  [/^(USOIL|UKOIL|WTI|BRENT|XTI|XBR|CL$|MCL$|QM$|BZ$|CLUSDT$|BZUSDT$)/, "crude-oil"],
  [/^(NDX|NAS100|NAS$|US100|USTEC|NQ100|NQ$|MNQ$)/, "indices/nasdaq-100"],
  [/^(GSPC|SPX|US500|SP500|ES$|MES$)/, "indices/s-and-p-500"],
  [/^(US30|DJ30|DJI|WS30|YM$|MYM$)/, "indices/dow-30"],
  [/^(RUT$|RTY$|M2K$|US2000)/, "indices/russell-2000"],
  [/^VIX$/, "indices/volatility-s-and-p-500"],
  [/^(N225|JP225|JPN225|NIK)/, "indices/nikkei-225"],
  [/^(HSI$|HK50)/, "indices/hang-seng"],
  [/^(GDAXI|GER30|GER40|DE30|DE40|DAX$)/, "indices/dax"],
  [/^(FTSE$|UK100)/, "country/GB"],
  [/^(JKSE$|IHSG$)/, "country/ID"],
];

type Logo = { single: string[] } | { pair: [string, string] };
interface CoinIds {
  assets: Record<string, number>;
  top: Record<string, number>;
}

function named(symbol: string): Logo | null {
  const root = symbol.replace(/^(M?NQ|M?ES|M?YM|M2K|RTY|M?GC|SI|M?CL|NG|HG)[FGHJKMNQUVXZ]\d{1,4}$/, "$1");
  const hit = NAMED.find(([pattern]) => pattern.test(root));
  return hit ? { single: [hit[1].startsWith("country/") ? flag(hit[1].slice(8)) : tv(hit[1])] } : null;
}

function forex(symbol: string): Logo | null {
  const m = /^([A-Z]{3})([A-Z]{3})$/.exec(symbol);
  return m && COUNTRY[m[1]] && COUNTRY[m[2]] ? { pair: [flag(COUNTRY[m[1]]), flag(COUNTRY[m[2]])] } : null;
}

const stock = (ticker: string): Logo => ({
  single: [...(COMPANY[ticker] ? [tv(COMPANY[ticker])] : []), fmp(LISTED_AS[ticker] ?? ticker)],
});

function coin(symbol: string, id?: number): Logo {
  const fallback = tv(`crypto/XTVC${encodeURIComponent(symbol.replace(/^1000+/, ""))}`);
  return { single: id ? [cmc(id), fallback] : [fallback] };
}

function findLogo(symbol: string, coins: CoinIds, asset?: string): Logo | null {
  if (asset) {
    const ref = asset.slice(2);
    if (asset.startsWith("m:")) return { single: [cmc(ref)] };
    if (asset.startsWith("c:")) return coin(ref, coins.assets[asset]);
    if (asset.startsWith("b:")) {
      const base = ref.replace(/USDT$/, "");
      return forex(base) ?? stock(base);
    }
    if (ref.endsWith("=X")) return forex(ref.length === 5 ? `USD${ref.slice(0, 3)}` : ref.slice(0, -2));
    if (ref.endsWith("=F") || ref.startsWith("^")) return named(ref.replace(/=F$|^\^/g, "")) ?? named(symbol);
    if (/-USD$/.test(ref)) return coin(ref.slice(0, -4), coins.top[ref.slice(0, -4)]);
    return stock(ref);
  }
  const upper = symbol.toUpperCase().trim();
  if (/^[A-Z0-9]{1,6}\.(JK|T|HK|SI|KS|L)$/.test(upper)) return stock(upper);
  const s = upper
    .replace(/\.[A-Z]+$/, "")
    .replace(/[^A-Z0-9]/g, "")
    .replace(/(PERP|USDTM|SWAP)$/, "");
  if (COMPANY[s]) return stock(s);
  const known = named(s) ?? forex(s);
  if (known) return known;
  const quoted = /^([A-Z0-9]{2,})(USDT|USDC|BUSD|FDUSD|USD)$/.exec(s);
  if (quoted) return coin(quoted[1], coins.top[quoted[1]]);
  if (coins.top[s]) return coin(s, coins.top[s]);
  return /^[A-Z]{1,5}$/.test(s) ? stock(s) : null;
}

export function logoFor(symbol: string, coins: CoinIds, brands: boolean, asset?: string): Logo | null {
  const logo = findLogo(symbol, coins, asset);
  if (brands || !logo || "pair" in logo) return logo;
  const open = logo.single.filter(
    (url) => url.startsWith("https://s2.coinmarketcap.com/") || url.includes("circle-flags"),
  );
  return open.length ? { single: open } : null;
}

let requested = false;
export const useCoinIds = create<CoinIds & { load: () => void }>()((set) => ({
  assets: {},
  top: {},
  load: () => {
    if (requested) return;
    requested = true;
    api<CoinIds>("icons")
      .then((ids) => set(ids))
      .catch((e) => {
        if (!(e instanceof ApiError) || e.status === 0 || e.status >= 500) requested = false;
      });
  },
}));
