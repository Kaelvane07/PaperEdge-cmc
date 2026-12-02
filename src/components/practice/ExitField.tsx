import { money } from "../../lib/format";
import type { Side } from "../../lib/api";
import { levelPct, levelPrice, type Level, type LevelKind } from "../../lib/levels";

interface Props {
  kind: LevelKind;
  side: Side;

  base: number;
  currency: string;
  level: Level | null;
  fallback: string;
  onChange: (level: Level | null) => void;

  outcome?: (price: number) => number;

  warning?: string;
}

const NUMBER = /^\d*\.?\d*$/;

export function ExitField({ kind, side, base, currency, level, fallback, onChange, outcome, warning }: Props) {
  const name = kind === "tp" ? "Take profit" : "Stop loss";
  const price = level ? levelPrice(level, kind, side, base) : "";
  const pct = level ? levelPct(level, kind, side, base) : "";
  const wrong = !!level && (!(Number(price) > 0) || !(Number(pct) > 0));
  const result = level && !wrong ? outcome?.(Number(price)) : undefined;
  const up = (kind === "tp") === (side === "long");

  return (
    <div className={`exit ${kind} ${level ? "" : "off"}`}>
      <div className="exit-head">
        <label className="switch">
          <input
            type="checkbox"
            role="switch"
            checked={!!level}
            onChange={(e) => onChange(e.target.checked ? { by: "pct", value: fallback } : null)}
          />
          <span>{name}</span>
        </label>
        {result !== undefined && (
          <b className={`mono ${result >= 0 ? "pos" : "neg"}`}>{money(result, "USD", { sign: true })}</b>
        )}
      </div>
      {level && (
        <>
          <div className="exit-inputs">
            <label className="affix">
              <input
                aria-label={`${name} price`}
                inputMode="decimal"
                autoComplete="off"
                value={price}
                onChange={(e) => NUMBER.test(e.target.value) && onChange({ by: "price", value: e.target.value })}
              />
              <span>{currency}</span>
            </label>
            <label className="affix pct">
              <span>{up ? "+" : "−"}</span>
              <input
                aria-label={`${name} percent`}
                inputMode="decimal"
                autoComplete="off"
                value={pct}
                onChange={(e) => NUMBER.test(e.target.value) && onChange({ by: "pct", value: e.target.value })}
              />
              <span>%</span>
            </label>
          </div>
          {wrong && (
            <div className="tiny neg">
              {name} must be {up ? "above" : "below"} the price.
            </div>
          )}
          {!wrong && warning && <div className="tiny warn-text">{warning}</div>}
        </>
      )}
    </div>
  );
}
