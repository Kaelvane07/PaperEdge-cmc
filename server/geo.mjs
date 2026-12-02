export const DEFAULT_BLOCKED = ["CU", "IR", "KP", "SY", "CN"];

export const parseCountries = (value) =>
  new Set(
    String(value ?? "")
      .split(",")
      .map((c) => c.trim().toUpperCase())
      .filter((c) => /^[A-Z]{2}$/.test(c)),
  );

export function countryOf(req, trustProxy) {
  if (!trustProxy) return null;
  const c = String(req.headers["cf-ipcountry"] ?? "").toUpperCase();
  return /^[A-Z]{2}$/.test(c) ? c : null;
}

export const BLOCKED_HTML = `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Not available in your region</title><style>body{margin:0;min-height:100vh;display:grid;place-items:center;background:#000;color:#f4f4f5;font:15px/1.5 system-ui,sans-serif;padding:24px}main{max-width:460px}h1{font-size:20px}p{color:#a1a1aa}</style></head><body><main><h1>PaperEdge isn't available in your region</h1><p>We can't offer the service where you are, because of sanctions or local law. If you think this is a mistake, contact us using the address in our Terms.</p></main></body></html>`;
