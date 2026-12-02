import { useRef, useState } from "react";
import { Pencil } from "lucide-react";
import { DEFAULTS, MAX_FEE_PCT, pctText, useFees, type FeeProduct } from "../lib/fees";
import { Popover } from "./pickers/Popover";

const FIELDS: Record<FeeProduct, [name: string, label: string, hint: string][]> = {
  spot: [["rate", "Trading fee", "Each buy and sell"]],
  perp: [
    ["taker", "Taker", "Market, stop"],
    ["maker", "Maker", "Limit, take profit"],
  ],
  option: [["rate", "Option fee", "Of the coin or stock price"]],
  backtest: [["rate", "Fee per side", "Each entry and exit"]],
};
const TITLE: Record<FeeProduct, string> = {
  spot: "Spot fee",
  perp: "Perp fees",
  option: "Option fee",
  backtest: "Test fee",
};
const NOTE: Record<FeeProduct, string> = {
  spot: "Applies to new orders.",
  perp: "Applies to new orders. Open positions keep their fee.",
  option: "Never more than 10% of the premium. Applies to new orders.",
  backtest: "Used by AI tests, backtests and new replay trades.",
};
const NUMBER = /^\d{0,2}([.,]\d{0,4})?$/;

const parse = (value: string) =>
  value === "" || value === "." || value === "," ? NaN : Number(value.replace(",", "."));

function FeeForm({ product, onDone }: { product: FeeProduct; onDone: () => void }) {
  const { fees, save } = useFees(product);
  const defaults = DEFAULTS[product] as Record<string, number>;
  const [draft, setDraft] = useState(() =>
    Object.fromEntries(Object.entries(fees).map(([name, pct]) => [name, String(pct)])),
  );
  const invalid = Object.values(draft).some((v) => !(parse(v) >= 0 && parse(v) <= MAX_FEE_PCT));
  const atDefault = Object.entries(draft).every(([name, v]) => parse(v) === defaults[name]);

  const commit = () => {
    if (invalid) return;
    save(atDefault ? null : Object.fromEntries(Object.entries(draft).map(([name, v]) => [name, parse(v)])));
    onDone();
  };

  return (
    <div className="fee-form">
      {FIELDS[product].map(([name, label, hint], i) => (
        <label className="fee-field" key={name}>
          <span>
            {label}
            <small>{hint}</small>
            <small>Default {pctText(defaults[name])}</small>
          </span>
          <span className="affix">
            <input
              {...(i === 0 && { "data-autofocus": true })}
              aria-label={`${label} percent`}
              inputMode="decimal"
              autoComplete="off"
              value={draft[name]}
              onFocus={(e) => e.target.select()}
              onChange={(e) => NUMBER.test(e.target.value) && setDraft({ ...draft, [name]: e.target.value })}
              onKeyDown={(e) => {
                if (e.key !== "Enter") return;
                e.preventDefault();
                commit();
              }}
            />
            <span>%</span>
          </span>
        </label>
      ))}
      {invalid ? (
        <div className="tiny neg" role="alert">
          Use 0% to {MAX_FEE_PCT}%.
        </div>
      ) : (
        <div className="fee-note">{NOTE[product]}</div>
      )}
      <div className="popover-actions">
        <button
          type="button"
          className="btn sm ghost"
          disabled={atDefault}
          onClick={() =>
            setDraft(Object.fromEntries(Object.entries(defaults).map(([name, pct]) => [name, String(pct)])))
          }
        >
          Use default
        </button>
        <button type="button" className="btn sm primary" disabled={invalid} onClick={commit}>
          Save
        </button>
      </div>
    </div>
  );
}

export function FeePen({ product }: { product: FeeProduct }) {
  const trigger = useRef<HTMLButtonElement>(null);
  const [open, setOpen] = useState(false);
  const { custom } = useFees(product);
  return (
    <>
      <button
        ref={trigger}
        type="button"
        className="fee-pen"
        title="Edit fee"
        aria-label={`Edit ${TITLE[product].toLowerCase()}`}
        aria-haspopup="dialog"
        aria-expanded={open}
        onClick={() => setOpen(!open)}
      >
        <Pencil size={12} />
      </button>
      {custom && <span className="fee-custom">Edited</span>}
      {open && (
        <Popover anchor={trigger} label={TITLE[product]} minWidth={280} maxWidth={280} onClose={() => setOpen(false)}>
          <FeeForm product={product} onDone={() => setOpen(false)} />
        </Popover>
      )}
    </>
  );
}
