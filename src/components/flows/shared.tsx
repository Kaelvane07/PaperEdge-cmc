import type { ReactNode } from "react";
import { ArrowLeft } from "lucide-react";

export function Steps({ labels, i }: { labels: string[]; i: number }) {
  return (
    <div>
      <div className="row" style={{ gap: 4 }}>
        {labels.map((l, k) => (
          <div
            key={l}
            style={{
              flex: 1,
              height: 3,
              borderRadius: 2,
              background: k <= i ? "var(--text)" : "var(--line2)",
              transition: "background .2s",
            }}
          />
        ))}
      </div>
      <div className="row between tiny" style={{ marginTop: 8 }}>
        <span className="dim mono">
          STEP {i + 1}/{labels.length}
        </span>
        <span className="muted">{labels[i]}</span>
      </div>
    </div>
  );
}

export function Q({ title, hint, children }: { title: string; hint?: string; children: ReactNode }) {
  return (
    <div className="col" style={{ gap: 14 }}>
      <div>
        <div style={{ fontSize: 20, fontWeight: 600, letterSpacing: "-0.02em" }}>{title}</div>
        {hint && (
          <div className="small muted" style={{ marginTop: 4 }}>
            {hint}
          </div>
        )}
      </div>
      {children}
    </div>
  );
}

export function Choice({
  on,
  onClick,
  children,
  tone,
}: {
  on: boolean;
  onClick: () => void;
  children: ReactNode;
  tone?: "pos" | "neg";
}) {
  const c = tone === "pos" ? "var(--pos)" : tone === "neg" ? "var(--neg)" : "var(--text)";
  return (
    <button
      type="button"
      onClick={onClick}
      style={{
        flex: 1,
        padding: "14px 12px",
        borderRadius: 12,
        cursor: "pointer",
        fontWeight: 600,
        fontSize: 15,
        background: on ? "var(--panel2)" : "var(--bg2)",
        border: `1px solid ${on ? c : "var(--line)"}`,
        color: on ? c : "var(--muted)",
        transition: "all .15s",
      }}
    >
      {children}
    </button>
  );
}

export function Nav({
  step,
  last,
  onBack,
  onNext,
  nextLabel,
  disabled,
  extra,
}: {
  step: number;
  last: boolean;
  onBack: () => void;
  onNext: () => void;
  nextLabel?: string;
  disabled?: boolean;
  extra?: ReactNode;
}) {
  return (
    <>
      {step > 0 ? (
        <button className="btn ghost" onClick={onBack}>
          <ArrowLeft size={15} /> Back
        </button>
      ) : (
        <span />
      )}
      <span className="grow">{extra}</span>
      <button className="btn primary" disabled={disabled} onClick={onNext}>
        {nextLabel ?? (last ? "Done" : "Next")}
      </button>
    </>
  );
}

export const field = (label: string, el: ReactNode, span = 1) => (
  <div className="field" style={{ gridColumn: `span ${span}` }}>
    <label className="label">{label}</label>
    {el}
  </div>
);
