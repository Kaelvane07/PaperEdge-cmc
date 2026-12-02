import { existsSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";

const dist = resolve(import.meta.dirname, "../dist-sample");
if (!existsSync(resolve(dist, "sample/index.json"))) {
  console.error("No recorded sample in the build. Run npm run sample first, then npm run build:sample.");
  process.exit(1);
}

const images = [
  "'self'",
  "data:",
  "blob:",
  "https://s2.coinmarketcap.com",
  "https://hatscripts.github.io",
  "https://s3-symbol-logo.tradingview.com",
  "https://financialmodelingprep.com",
];
const csp = [
  "default-src 'none'",
  "script-src 'self'",
  "style-src 'self' 'unsafe-inline'",
  "font-src 'self' data:",
  `img-src ${images.join(" ")}`,
  "connect-src 'self'",
  "manifest-src 'self'",
  "base-uri 'self'",
  "form-action 'self'",
  "frame-ancestors 'none'",
  "object-src 'none'",
].join("; ");

writeFileSync(
  resolve(dist, "_headers"),
  `/*
  Content-Security-Policy: ${csp}
  X-Content-Type-Options: nosniff
  X-Frame-Options: DENY
  Referrer-Policy: no-referrer
  Permissions-Policy: camera=(), microphone=(), geolocation=(), payment=(), usb=()
  Cross-Origin-Opener-Policy: same-origin

/sample/*
  Cache-Control: public, max-age=300
`,
);
console.log("Sample site ready in dist-sample. Deploy it with: npx wrangler pages deploy dist-sample");
