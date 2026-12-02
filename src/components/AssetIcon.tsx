import { useEffect, useMemo, useState, type ReactNode } from "react";
import { logoFor, useCoinIds } from "../lib/logos";
import { useSession } from "../lib/api";
import { SANS } from "../lib/fonts";

type Coin = { bg: string; fg?: string; glyph: ReactNode };

const T = (txt: string, size = 46, dy = 0) => (
  <text
    x="50"
    y={54 + dy}
    textAnchor="middle"
    dominantBaseline="middle"
    fontFamily={SANS}
    fontWeight="700"
    fontSize={size}
    fill="currentColor"
  >
    {txt}
  </text>
);

const CRYPTO: Record<string, Coin> = {
  BTC: { bg: "#f7931a", fg: "#fff", glyph: T("₿", 56) },
  ETH: {
    bg: "#627eea",
    fg: "#fff",
    glyph: (
      <g fill="currentColor">
        <path d="M50 16 L72 52 L50 64 L28 52 Z" opacity=".95" />
        <path d="M50 69 L72 57 L50 86 L28 57 Z" opacity=".75" />
      </g>
    ),
  },
  SOL: {
    bg: "#0b0b0d",
    fg: "#14f195",
    glyph: (
      <g fill="currentColor">
        <path d="M30 33h40l-8 8H22z" />
        <path d="M30 46h40l-8 8H22z" fill="#9b6dff" />
        <path d="M38 59h40l-8 8H30z" fill="#19c8ff" />
      </g>
    ),
  },
  XRP: { bg: "#23292f", fg: "#fff", glyph: T("X", 44) },
  DOGE: { bg: "#c2a633", fg: "#fff", glyph: T("Ð", 50) },
  BNB: {
    bg: "#f3ba2f",
    fg: "#1a1a1a",
    glyph: (
      <g fill="currentColor" transform="rotate(45 50 50)">
        <rect x="42" y="42" width="16" height="16" rx="2" />
        <rect x="42" y="20" width="16" height="16" rx="2" />
        <rect x="42" y="64" width="16" height="16" rx="2" />
        <rect x="20" y="42" width="16" height="16" rx="2" />
        <rect x="64" y="42" width="16" height="16" rx="2" />
      </g>
    ),
  },
  ADA: { bg: "#0033ad", fg: "#fff", glyph: T("₳", 50) },
  AVAX: { bg: "#e84142", fg: "#fff", glyph: <path d="M50 22 L76 72 H24 Z" fill="currentColor" /> },
  LTC: { bg: "#345d9d", fg: "#fff", glyph: T("Ł", 50) },
  LINK: {
    bg: "#2a5ada",
    fg: "#fff",
    glyph: <path d="M50 22 L74 36 V64 L50 78 L26 64 V36 Z" fill="none" stroke="currentColor" strokeWidth="9" />,
  },
  TON: {
    bg: "#0098ea",
    fg: "#fff",
    glyph: (
      <path
        d="M28 32 H72 L50 74 Z M50 32 V74"
        fill="none"
        stroke="currentColor"
        strokeWidth="7"
        strokeLinejoin="round"
      />
    ),
  },
  PEPE: { bg: "#3d9d3d", fg: "#fff", glyph: T("P", 46) },
  SUI: {
    bg: "#4da2ff",
    fg: "#fff",
    glyph: <path d="M50 20 C62 36 72 48 72 60 A22 22 0 0 1 28 60 C28 48 38 36 50 20 Z" fill="currentColor" />,
  },
  USDT: { bg: "#26a17b", fg: "#fff", glyph: T("₮", 50) },
};

const CCY: Record<string, { bg: string; fg?: string; s: string; size?: number }> = {
  USD: { bg: "#2f7d4f", s: "$" },
  EUR: { bg: "#1f4fbf", s: "€" },
  GBP: { bg: "#7a1f3d", s: "£" },
  JPY: { bg: "#c8102e", s: "¥" },
  AUD: { bg: "#0b6e8a", s: "A$", size: 34 },
  NZD: { bg: "#222", s: "N$", size: 34 },
  CAD: { bg: "#d52b1e", s: "C$", size: 34 },
  CHF: { bg: "#e30613", s: "Fr", size: 36 },
  SGD: { bg: "#ef3340", s: "S$", size: 34 },
  CNH: { bg: "#de2910", s: "¥" },
  MXN: { bg: "#006847", s: "M$", size: 34 },
  ZAR: { bg: "#007a4d", s: "R" },
  SEK: { bg: "#006aa7", s: "kr", size: 36 },
  NOK: { bg: "#ba0c2f", s: "kr", size: 36 },
  TRY: { bg: "#e30a17", s: "₺" },
};

const INDEX: Record<string, { bg: string; fg?: string; s: string }> = {
  NAS: { bg: "#0e6bdc", s: "NDX" },
  US30: { bg: "#1b2a4a", s: "DJI" },
  SPX: { bg: "#b31b1b", s: "SPX" },
  DAX: { bg: "#1a1a1a", s: "DAX" },
  UK100: { bg: "#012169", s: "FTSE" },
  JP225: { bg: "#bc002d", s: "NKY" },
  RTY: { bg: "#5b3fa0", s: "RUT" },
  VIX: { bg: "#3a3a3f", s: "VIX" },
};

type AssetKind =
  | { k: "crypto"; c: Coin }
  | { k: "metal"; metal: "gold" | "silver" }
  | { k: "oil" }
  | { k: "fx"; base: string; quote: string }
  | { k: "index"; i: (typeof INDEX)[string] }
  | { k: "text"; txt: string };

function classify(symbol: string): AssetKind {
  let s = symbol
    .toUpperCase()
    .replace(/\.[A-Z]+$/, "")
    .replace(/[^A-Z0-9]/g, "");
  s = s.replace(/(PERP|USDTM|SWAP)$/, "");

  const fut = s.match(/^(M?NQ|M?ES|M?YM|M2K|RTY|M?GC|SI|SIL|M?CL|QM|NG)([FGHJKMNQUVXZ]\d{1,4})?$/);
  if (fut) {
    const root = fut[1].replace(/^M(?=NQ|ES|YM|GC|CL)/, "");
    if (root === "NQ") return { k: "index", i: INDEX.NAS };
    if (root === "ES") return { k: "index", i: INDEX.SPX };
    if (root === "YM") return { k: "index", i: INDEX.US30 };
    if (root === "RTY" || root === "M2K") return { k: "index", i: INDEX.RTY };
    if (root === "GC") return { k: "metal", metal: "gold" };
    if (root === "SI" || root === "SIL") return { k: "metal", metal: "silver" };
    if (root === "CL" || root === "QM") return { k: "oil" };
  }
  if (/^(XAU|GOLD)/.test(s)) return { k: "metal", metal: "gold" };
  if (/^(XAG|SILVER)/.test(s)) return { k: "metal", metal: "silver" };
  if (/^(USOIL|UKOIL|WTI|BRENT|XTI|XBR|OIL)/.test(s)) return { k: "oil" };
  if (/^(NAS|NDX|US100|USTEC|NQ100)/.test(s)) return { k: "index", i: INDEX.NAS };
  if (/^(US30|DJ30|DJI|WS30|DOW)/.test(s)) return { k: "index", i: INDEX.US30 };
  if (/^(SPX|US500|SP500|SPY)/.test(s)) return { k: "index", i: INDEX.SPX };
  if (/^(GER|DE40|DE30|DAX)/.test(s)) return { k: "index", i: INDEX.DAX };
  if (/^(UK100|FTSE)/.test(s)) return { k: "index", i: INDEX.UK100 };
  if (/^(JP225|JPN225|NIK)/.test(s)) return { k: "index", i: INDEX.JP225 };
  if (/^VIX/.test(s)) return { k: "index", i: INDEX.VIX };
  const cr = Object.keys(CRYPTO)
    .sort((a, b) => b.length - a.length)
    .find(
      (c) =>
        s.startsWith(c) &&
        (s.length === c.length || /^(USDT|USDC|USD|BUSD|FDUSD|BTC|ETH|EUR)$/.test(s.slice(c.length))),
    );
  if (cr) return { k: "crypto", c: CRYPTO[cr] };
  const fx = s.match(/^([A-Z]{3})([A-Z]{3})$/);
  if (fx && CCY[fx[1]] && CCY[fx[2]]) return { k: "fx", base: fx[1], quote: fx[2] };
  return { k: "text", txt: s.slice(0, 4) };
}

function Disc({ bg, fg = "#fff", children, ring }: { bg: string; fg?: string; children: ReactNode; ring?: string }) {
  return (
    <g style={{ color: fg }}>
      <circle cx="50" cy="50" r="48" fill={bg} stroke={ring} strokeWidth={ring ? 4 : 0} />
      {children}
    </g>
  );
}

function DrawnIcon({ symbol, size }: { symbol: string; size: number }) {
  const a = classify(symbol);
  const box = (inner: ReactNode) => (
    <svg
      width={size}
      height={size}
      viewBox="0 0 100 100"
      style={{ flexShrink: 0, display: "block" }}
      aria-label={symbol}
    >
      {inner}
    </svg>
  );

  switch (a.k) {
    case "crypto":
      return box(
        <Disc bg={a.c.bg} fg={a.c.fg}>
          {a.c.glyph}
        </Disc>,
      );
    case "metal": {
      const gold = a.metal === "gold";
      const [bg, bar, top] = gold ? ["#e3b341", "#8a6510", "#ffeaa6"] : ["#c9ccd3", "#5f636c", "#f4f5f7"];

      const ingot = (x: number, y: number) => (
        <g key={`${x}-${y}`}>
          <path d={`M${x} ${y + 15} L${x + 5} ${y} H${x + 25} L${x + 30} ${y + 15} Z`} fill={bar} />
          <path d={`M${x + 5} ${y} H${x + 25} L${x + 23} ${y + 4} H${x + 7} Z`} fill={top} />
        </g>
      );
      return box(
        <Disc bg={bg}>
          <g transform="translate(50 52) scale(1.2) translate(-50 -52)">
            {ingot(18, 53)}
            {ingot(52, 53)}
            {ingot(35, 35)}
          </g>
        </Disc>,
      );
    }
    case "oil":
      return box(
        <Disc bg="#16171a">
          <path d="M50 22 C60 38 68 48 68 60 A18 18 0 0 1 32 60 C32 48 40 38 50 22 Z" fill="#f4f4f5" />
          <path d="M42 60 A8 8 0 0 0 50 68" stroke="#16171a" strokeWidth="4" fill="none" strokeLinecap="round" />
        </Disc>,
      );
    case "index":
      return box(
        <Disc bg={a.i.bg} fg={a.i.fg}>
          {T(a.i.s, a.i.s.length > 3 ? 24 : 28)}
        </Disc>,
      );
    case "fx": {
      const b = CCY[a.base],
        q = CCY[a.quote];
      return (
        <svg
          width={size}
          height={size}
          viewBox="0 0 100 100"
          style={{ flexShrink: 0, display: "block" }}
          aria-label={symbol}
        >
          <g transform="translate(34 34) scale(0.66)" style={{ color: q.fg ?? "#fff" }}>
            <circle cx="50" cy="50" r="48" fill={q.bg} />
            {T(q.s, q.size ?? 48)}
          </g>
          <g transform="scale(0.66)" style={{ color: b.fg ?? "#fff" }}>
            <circle cx="50" cy="50" r="50" fill={b.bg} stroke="var(--panel, #111113)" strokeWidth="6" />
            {T(b.s, b.size ?? 48)}
          </g>
        </svg>
      );
    }
    default:
      return (
        <div className="sym-dot" style={{ width: size, height: size, fontSize: size * 0.31, borderRadius: "50%" }}>
          {a.txt.slice(0, 3)}
        </div>
      );
  }
}

function LogoImage({ sources, fallback }: { sources: string[]; fallback: ReactNode }) {
  const [failed, setFailed] = useState(0);
  const [loaded, setLoaded] = useState(false);
  return (
    <>
      {!loaded && (failed < sources.length ? <span className="bone round logo-bone" /> : fallback)}
      {failed < sources.length && (
        <img
          src={sources[failed]}
          alt=""
          loading="lazy"
          decoding="async"
          crossOrigin="anonymous"
          referrerPolicy="no-referrer"
          className={sources[failed].includes("financialmodelingprep") ? "padded" : ""}
          style={{ opacity: loaded ? 1 : 0 }}
          onLoad={() => setLoaded(true)}
          onError={() => {
            setLoaded(false);
            setFailed(failed + 1);
          }}
        />
      )}
    </>
  );
}

export function AssetIcon({ symbol, asset, size = 32 }: { symbol: string; asset?: string; size?: number }) {
  const { assets, top, load } = useCoinIds();
  useEffect(load, [load]);
  const config = useSession((s) => s.config);
  const ready = useSession((s) => s.ready);
  const logo = useMemo(
    () => logoFor(symbol, { assets, top }, !!config?.logos, asset),
    [symbol, asset, assets, top, config],
  );
  const drawn = <DrawnIcon symbol={symbol} size={size} />;
  if (!ready) return <span className="bone round" style={{ width: size, height: size, flexShrink: 0 }} />;
  if (!logo) return drawn;
  const box = { width: size, height: size };
  if ("pair" in logo) {
    const [base, quote] = logo.pair;
    return (
      <span className="asset-pair" style={box} role="img" aria-label={symbol}>
        <span className="asset-logo quote">
          <LogoImage key={quote} sources={[quote]} fallback={null} />
        </span>
        <span className="asset-logo base">
          <LogoImage key={base} sources={[base]} fallback={null} />
        </span>
      </span>
    );
  }
  return (
    <span className="asset-logo" style={box} role="img" aria-label={symbol}>
      <LogoImage key={logo.single.join()} sources={logo.single} fallback={drawn} />
    </span>
  );
}
