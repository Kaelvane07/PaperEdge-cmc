import { edgeKey, sampleKey } from "../../server/sampleKey.mjs";
import { SCAN_RANGES, analyzeChart } from "../../server/lab/chartScan.mjs";
import type { Bar } from "./api";
import { localGet, localPost } from "./sampleLocal";

export let SAMPLE = import.meta.env.VITE_SAMPLE === "1";

export function switchToSample() {
  SAMPLE = true;
}

const SAMPLE_MISSING = "This part isn't in the sample. Real accounts are coming soon.";
const SAMPLE_READ_ONLY = "This part needs the live app. Real accounts are coming soon.";
const QUIET = /^(alerts\/read|notices\/[^/]+\/read|messages\/[^/]+\/read|account\/consent|logout)$/;

export class SampleError extends Error {
  status: number;
  constructor(message: string, status: number) {
    super(message);
    this.status = status;
  }
}

const files = new Map<string, Promise<unknown>>();

function load(key: string) {
  const known = files.get(key);
  if (known) return known;
  const next = fetch(`/sample/api/${key}.json`)
    .then((res) => (res.ok ? res.json() : null))
    .catch(() => {
      files.delete(key);
      return null;
    });
  files.set(key, next);
  return next;
}

async function file<T>(key: string): Promise<T | null> {
  const known = (await sampleInfo())?.keys;
  if (known && !known.includes(key)) return null;
  const data = await load(key);
  return data === null ? null : (structuredClone(data) as T);
}

export async function sampleGet<T>(path: string): Promise<T | null> {
  return file<T>(sampleKey("GET", path));
}

async function scanLocally(path: string) {
  const q = new URLSearchParams(path.slice("lab/scan?".length));
  const id = q.get("id") ?? "";
  const tf = q.get("tf") ?? "";
  const range = q.get("range") ?? "";
  const ranges = (SCAN_RANGES as Record<string, Record<string, number>>)[tf];
  if (!ranges?.[range]) throw new SampleError("Pick a candle size and a range.", 400);
  const enc = encodeURIComponent(id);
  const bars =
    (await sampleGet<Bar[]>(`candles?id=${enc}&product=spot&tf=${tf}`)) ??
    (await sampleGet<Bar[]>(`candles?id=${enc}&product=perp&tf=${tf}`));
  if (!bars?.length)
    throw new SampleError(
      "This market and candle size aren't in the sample. Try BTC, ETH or SOL on 1h, 4h or 1D.",
      404,
    );
  const quote = await sampleGet<{ asset: { symbol: string; name: string } }>(`quote?id=${enc}&product=spot`);
  const list = bars.slice(-ranges[range]);
  return {
    asset: { id, symbol: quote?.asset.symbol ?? id.replace(/^\w:/, ""), name: quote?.asset.name ?? "" },
    range,
    bars: list,
    ...analyzeChart(list, { tf }),
    at: Date.now(),
  };
}

async function guard<T>(work: () => Promise<T>) {
  try {
    return await work();
  } catch (e) {
    if (e instanceof SampleError) throw e;
    throw new SampleError((e as Error).message, 400);
  }
}

export async function sampleApi<T>(path: string, body?: object): Promise<T> {
  if (!body && path.startsWith("lab/scan?")) {
    try {
      return (await scanLocally(path)) as T;
    } catch (e) {
      if (e instanceof SampleError) throw e;
      throw new SampleError((e as Error).message, 400);
    }
  }
  if (!body) {
    const local = await guard(() => localGet<T>(path, sampleGet));
    if (local !== undefined) return local;
    const data = await sampleGet<T>(path);
    if (data === null) throw new SampleError(SAMPLE_MISSING, 404);
    return data;
  }
  if (QUIET.test(path)) return { ok: true } as T;
  const local = await guard(() => localPost<T>(path, body as Record<string, unknown>, sampleGet));
  if (local !== undefined) return local;
  if (path === "demo/start") return { handle: "demo" } as T;
  if (path === "edge-check") {
    const trades = (body as { trades?: unknown[] }).trades ?? [];
    const data = await file<T>(edgeKey(trades));
    if (data === null)
      throw new SampleError(
        "In the sample, Edge Check runs on the two demo traders with All time selected. Real accounts are coming soon.",
        404,
      );
    return data;
  }
  throw new SampleError(SAMPLE_READ_ONLY, 403);
}

interface SampleInfo {
  recorded: number;
  files: number;
  keys?: string[];
}

let info: Promise<SampleInfo | null> | null = null;
export function sampleInfo() {
  info ??= fetch("/sample/index.json")
    .then((r) => (r.ok ? (r.json() as Promise<SampleInfo>) : null))
    .catch(() => null);
  return info;
}

export interface SampleTurn {
  message: string;
  steps: { id: number; label: string; status: "running" | "done" | "error" }[];
  reply: string;
  tested: unknown[];
  skipped: string[];
  proposals?: unknown[];
}

let lab: Promise<{ recorded: number | null; turns: SampleTurn[] } | null> | null = null;
export function sampleLab() {
  lab ??= fetch("/sample/lab.json")
    .then((r) => (r.ok ? r.json() : null))
    .catch(() => null);
  return lab;
}
