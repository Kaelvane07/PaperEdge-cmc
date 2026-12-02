import type { Side } from "./api";

export type Level = { by: "pct"; value: string } | { by: "price"; value: string };
export type LevelKind = "tp" | "sl";

export function defaultPct(kind: LevelKind, leverage = 1) {
  const stop = Math.min(2, Number((40 / leverage).toFixed(1)));
  return String(kind === "sl" ? stop : stop * 2);
}

const direction = (kind: LevelKind, side: Side) => (kind === "tp" ? 1 : -1) * (side === "long" ? 1 : -1);
const tidy = (n: number) => String(Number(n.toPrecision(7)));

export function levelPrice(level: Level, kind: LevelKind, side: Side, base: number) {
  if (level.by === "price") return level.value;
  const pct = Number(level.value);
  if (!level.value || !Number.isFinite(pct) || !base) return "";
  const price = base * (1 + (direction(kind, side) * pct) / 100);
  return price > 0 ? tidy(price) : "";
}

export function levelPct(level: Level, kind: LevelKind, side: Side, base: number) {
  if (level.by === "pct") return level.value;
  const price = Number(level.value);
  if (!level.value || !Number.isFinite(price) || !base) return "";
  return String(Number(((price / base - 1) * 100 * direction(kind, side)).toFixed(2)));
}
