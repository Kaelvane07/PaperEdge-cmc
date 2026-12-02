import { Play, Plus, X } from "lucide-react";
import { INDICATORS, MAX_RULES, OPERATORS, type Operand, type Rule, type RuleStrategy } from "../../lib/lab";
import { Select } from "../pickers/Select";

export type Draft = Omit<RuleStrategy, "stopPct" | "targetPct" | "maxBars" | "riskPct" | "leverage"> &
  Record<NumberField, string>;
type NumberField = "stopPct" | "targetPct" | "maxBars" | "riskPct" | "leverage";

const FIELDS: [NumberField, string][] = [
  ["stopPct", "Stop loss %"],
  ["targetPct", "Take profit % (0 = off)"],
  ["riskPct", "Risk per trade %"],
  ["leverage", "Max leverage"],
  ["maxBars", "Max candles (0 = off)"],
];
const DEFAULT_NUMBER = 30;
const GROUPS: [string, [string, string][]][] = [
  [
    "Price",
    [
      ["price", "candle close"],
      ["open", "candle open"],
      ["highest", "for breakouts"],
      ["lowest", "for breakdowns"],
    ],
  ],
  [
    "Trend",
    [
      ["sma", "smooth, slower"],
      ["ema", "reacts quicker"],
      ["macd", "momentum of trend"],
      ["macd_signal", "average of MACD"],
    ],
  ],
  [
    "Stretched",
    [
      ["rsi", "0 to 100"],
      ["bb_upper", "unusually high"],
      ["bb_lower", "unusually low"],
    ],
  ],
  [
    "Volume",
    [
      ["volume", "this candle"],
      ["volume_avg", "normal volume"],
    ],
  ],
  ["Sentiment", [["fear_greed", "0 extreme fear to 100 extreme greed, daily"]]],
  ["Fixed", [["value", "type your own"]]],
];
const INDICATOR_OPTIONS = GROUPS.flatMap(([group, items]) =>
  items.map(([value, hint]) => ({ value, hint, group, label: INDICATORS[value].label })),
);
const OPERATOR_OPTIONS = Object.entries(OPERATORS).map(([value, label]) => ({ value, label }));
const NEW_RULE: Rule = { left: { source: "price", n: 0 }, op: "above", right: { source: "sma", n: 50 } };

function periodOptions(key: "from" | "to", current?: string) {
  const thisYear = new Date().getUTCFullYear();
  const years = Array.from({ length: thisYear - 2013 + 1 }, (_, i) => thisYear - i);
  const options = [
    { value: "", label: key === "from" ? "All history" : "Today" },
    ...years
      .filter((y) => (key === "from" ? true : y < thisYear))
      .map((y) =>
        key === "from"
          ? { value: `${y}-01-01`, label: `Start of ${y}` }
          : { value: `${y}-12-31`, label: `End of ${y}` },
      ),
  ];
  if (current && !options.some((o) => o.value === current)) options.splice(1, 0, { value: current, label: current });
  return options;
}

export function toDraft(s: RuleStrategy): Draft {
  return {
    ...s,
    stopPct: String(s.stopPct),
    targetPct: String(s.targetPct),
    maxBars: String(s.maxBars),
    riskPct: String(s.riskPct),
    leverage: String(s.leverage),
  };
}

export function fromDraft({ from, to, ...d }: Draft): RuleStrategy {
  return {
    ...d,
    ...(from && { from }),
    ...(to && { to }),
    stopPct: Number(d.stopPct),
    targetPct: Number(d.targetPct),
    maxBars: Number(d.maxBars),
    riskPct: Number(d.riskPct),
    leverage: Number(d.leverage),
  };
}

function OperandPicker({ value, label, onChange }: { value: Operand; label: string; onChange: (v: Operand) => void }) {
  const hasNumber = value.source === "value" || INDICATORS[value.source].period !== null;
  return (
    <div className={`operand ${hasNumber ? "numbered" : ""}`}>
      <Select
        label={label}
        value={value.source}
        onChange={(source) =>
          onChange({ source, n: INDICATORS[source].period ?? (source === "value" ? DEFAULT_NUMBER : 0) })
        }
        options={INDICATOR_OPTIONS}
      />
      {hasNumber && (
        <input
          className="input mono"
          type="number"
          aria-label={`${label} number`}
          value={Number.isFinite(value.n) ? value.n : ""}
          onChange={(e) => onChange({ ...value, n: e.target.value === "" ? NaN : Number(e.target.value) })}
        />
      )}
    </div>
  );
}

function Rules({
  title,
  join,
  rules,
  min,
  onChange,
}: {
  title: string;
  join: string;
  rules: Rule[];
  min: number;
  onChange: (rules: Rule[]) => void;
}) {
  const update = (i: number, part: Partial<Rule>) => onChange(rules.map((r, j) => (j === i ? { ...r, ...part } : r)));
  return (
    <div className="rules">
      <h4>{title}</h4>
      {rules.map((rule, i) => {
        const name = i ? `${title} (rule ${i + 1})` : title;
        return (
          <div key={i}>
            {i > 0 && <div className="rule-join">{join}</div>}
            <div className="rule">
              <OperandPicker
                label={`${name}: first value`}
                value={rule.left}
                onChange={(left) => update(i, { left })}
              />
              <Select
                label={`${name}: comparison`}
                value={rule.op}
                onChange={(op) => update(i, { op })}
                options={OPERATOR_OPTIONS}
              />
              <OperandPicker
                label={`${name}: second value`}
                value={rule.right}
                onChange={(right) => update(i, { right })}
              />
              {rules.length > min && (
                <button
                  type="button"
                  className="btn icon ghost rule-remove"
                  aria-label="Remove rule"
                  onClick={() => onChange(rules.filter((_, j) => j !== i))}
                >
                  <X size={15} />
                </button>
              )}
            </div>
          </div>
        );
      })}
      {rules.length < MAX_RULES && (
        <button
          type="button"
          className="btn sm self-start"
          onClick={() => onChange([...rules, structuredClone(NEW_RULE)])}
        >
          <Plus size={14} /> Add rule
        </button>
      )}
    </div>
  );
}

export function ConfigEditor({
  draft,
  busy,
  onChange,
  onRun,
  onCancel,
}: {
  draft: Draft;
  busy: boolean;
  onChange: (d: Draft) => void;
  onRun: () => void;
  onCancel: () => void;
}) {
  return (
    <form
      className="config-editor"
      onSubmit={(e) => {
        e.preventDefault();
        onRun();
      }}
    >
      <label>
        <span className="label">Name</span>
        <input
          className="input"
          maxLength={60}
          value={draft.name}
          onChange={(e) => onChange({ ...draft, name: e.target.value })}
        />
      </label>
      <div className="seg fill">
        <button
          type="button"
          className={draft.side === "long" ? "on" : ""}
          onClick={() => onChange({ ...draft, side: "long" })}
        >
          Long, price up
        </button>
        <button
          type="button"
          className={draft.side === "short" ? "on" : ""}
          onClick={() => onChange({ ...draft, side: "short" })}
        >
          Short, price down
        </button>
      </div>
      <Rules
        title="Enter when"
        join="and"
        min={1}
        rules={draft.entry}
        onChange={(entry) => onChange({ ...draft, entry })}
      />
      <Rules title="Exit when" join="or" min={0} rules={draft.exit} onChange={(exit) => onChange({ ...draft, exit })} />
      <div className="risk-fields">
        {FIELDS.map(([key, label]) => (
          <label key={key}>
            <span className="label">{label}</span>
            <input
              className="input mono"
              inputMode="decimal"
              required
              value={draft[key]}
              onChange={(e) => /^\d*\.?\d*$/.test(e.target.value) && onChange({ ...draft, [key]: e.target.value })}
            />
          </label>
        ))}
        {(["from", "to"] as const).map((key) => {
          const label = key === "from" ? "Test from" : "Test until";
          return (
            <label key={key}>
              <span className="label">{label}</span>
              <Select
                label={label}
                value={draft[key] ?? ""}
                options={periodOptions(key, draft[key])}
                onChange={(v) => onChange({ ...draft, [key]: v || undefined })}
              />
            </label>
          );
        })}
      </div>
      <div className="config-actions">
        <button type="button" className="btn ghost" onClick={onCancel}>
          Cancel
        </button>
        <button className="btn primary" disabled={busy}>
          <Play size={15} /> {busy ? "Testing..." : "Test again"}
        </button>
      </div>
      <div className="tiny dim">Runs on this device's server. Doesn't use an AI request.</div>
    </form>
  );
}
