export function sampleKey(method, path, body) {
  const text = `${method} ${path}${body === undefined ? "" : ` ${JSON.stringify(body)}`}`;
  let a = 0x811c9dc5;
  let b = 0x9e3779b9;
  for (let i = 0; i < text.length; i++) {
    const c = text.charCodeAt(i);
    a = Math.imul(a ^ c, 0x01000193) >>> 0;
    b = Math.imul(b ^ c, 0x5bd1e995) >>> 0;
  }
  return a.toString(16).padStart(8, "0") + b.toString(16).padStart(8, "0");
}

export function edgeKey(trades) {
  return sampleKey("POST", "edge-check", (trades ?? []).map((t) => JSON.stringify(t)).sort());
}
